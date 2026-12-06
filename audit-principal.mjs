/**
 * The tool-call log's stable principal id: what the log keeps in place of a signed-in person's email, so the log and
 * its object-locked copies never hold an address (audit-log.mjs). The id is a keyed hash, HMAC-SHA-256 under a key
 * derived (HKDF-SHA-256) from the Worker secret, of the lowercased address, cut to 20 hex characters: the same person
 * is always the same id, nobody without the secret can turn an id into an address or test a guess, and the operator,
 * who holds the secret and the list of people, maps an id back by computing it (`principalId`).
 */

import { adminEmails } from "./access.mjs";
import { toHex } from "./encoding.mjs";
import { escapeHtml as escape } from "./html.mjs";
import { EMAIL_PATTERN } from "./log.mjs";

const KDF_INFO = "site-runtime audit-log principal id v1";
const ID_PREFIX = "p_";
const ID_HEX = 20;

/** @type {Map<string, Promise<CryptoKey>>} */
const keys = new Map();

/** @param {string} secret */
function hmacKey(secret) {
  let key = keys.get(secret);
  if (!key) {
    key = (async () => {
      const ikm = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        "HKDF",
        false,
        ["deriveBits"],
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: new Uint8Array(0),
          info: new TextEncoder().encode(KDF_INFO),
        },
        ikm,
        256,
      );
      return crypto.subtle.importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, [
        "sign",
      ]);
    })();
    keys.set(secret, key);
    key.catch(() => keys.delete(secret));
  }
  return key;
}

/**
 * The secret the ids are keyed by: `AUDIT_PRINCIPAL_KEY` when the Worker has it (so rotating the signing key does not
 * change every id), else `AUDIT_SIGNING_KEY`.
 * @param {{ AUDIT_PRINCIPAL_KEY?: string, AUDIT_SIGNING_KEY?: string }} env
 * @returns {string}
 */
function principalSecret(env) {
  const secret = env.AUDIT_PRINCIPAL_KEY?.trim() || env.AUDIT_SIGNING_KEY;
  if (typeof secret !== "string" || secret.length < 32)
    throw new Error("AUDIT_SIGNING_KEY is not bound or is shorter than 32 characters");
  return secret;
}

/**
 * The stable id of a person: `p_` and 20 hex characters. The address is trimmed and lowercased first.
 * @param {{ AUDIT_PRINCIPAL_KEY?: string, AUDIT_SIGNING_KEY?: string }} env
 * @param {string} email
 * @returns {Promise<string>}
 */
export async function principalId(env, email) {
  const key = await hmacKey(principalSecret(env));
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(String(email).trim().toLowerCase()),
  );
  return ID_PREFIX + toHex(new Uint8Array(mac)).slice(0, ID_HEX);
}

/**
 * `text` with every email address replaced by its principal id: a caller's audit name (`access:<email>`) becomes
 * `access:p_<id>`. A text with no address is returned as it is.
 * @param {{ AUDIT_PRINCIPAL_KEY?: string, AUDIT_SIGNING_KEY?: string }} env
 * @param {string} text
 * @returns {Promise<string>}
 */
export async function withoutEmails(env, text) {
  const found = [...new Set(text.match(EMAIL_PATTERN) ?? [])];
  let out = text;
  for (const email of found) out = out.split(email).join(await principalId(env, email));
  return out;
}

/**
 * `text` with every email address cut to `[email]`, for text (arguments, results) where the address is not an identity.
 * @param {string} text
 */
export const scrubEmails = (text) => text.replace(EMAIL_PATTERN, "[email]");

/**
 * A log row's caller, with the address its principal id stands for when the page knows it (`access:p_<id>` and an admin).
 * @param {string} caller @param {Map<string, string>} people
 */
export function callerCell(caller, people) {
  const id = /^access:(p_[0-9a-f]+)$/.exec(caller)?.[1];
  const who = id ? people.get(id) : undefined;
  return who ? `${escape(caller)}<br><small>${escape(who)}</small>` : escape(caller);
}

/**
 * The principal ids of the admins and the signed-in person, so the page can name the people the log keeps only as ids.
 * @param {Partial<import("./audit-log.mjs").AuditEnv> & { ADMIN_EMAIL?: string, CO_OWNER_EMAILS?: string }} env @param {string} email
 */
export async function knownPeople(env, email) {
  /** @type {Map<string, string>} */
  const people = new Map();
  try {
    for (const one of new Set([...adminEmails(env), email.trim().toLowerCase()]))
      people.set(await principalId(env, one), one);
  } catch {
    // No key to derive ids from: the log writes nothing either, and the page shows what it has.
  }
  return people;
}
