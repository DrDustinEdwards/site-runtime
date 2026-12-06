import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { test } from "node:test";

// What a consumer depends on: a package a published module imports is either a dependency (always installed) or an
// optional peer (installed by a site that uses that subpath, never demanded of one that does not), and the root export
// needs neither. A new import without one of the two would break a site at runtime, or ask every site to install it.

const root = new URL("..", import.meta.url).pathname;
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const declared = new Set([
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
]);
const dev = new Set(Object.keys(pkg.devDependencies ?? {}));

/** The package a bare specifier names, or null for a relative, node: or cloudflare: one. */
const packageOf = (spec) =>
  /^(\.|node:|cloudflare:)/.test(spec)
    ? null
    : spec
        .split("/")
        .slice(0, spec.startsWith("@") ? 2 : 1)
        .join("/");

/** Every package a file imports, following its relative imports (a directory is its files). */
function importsOf(path, seen = new Set()) {
  const out = new Set();
  if (seen.has(path) || !existsSync(path)) return out;
  seen.add(path);
  if (statSync(path).isDirectory()) {
    for (const entry of readdirSync(path))
      if (entry.endsWith(".mjs") || statSync(join(path, entry)).isDirectory())
        for (const p of importsOf(join(path, entry), seen)) out.add(p);
    return out;
  }
  const source = readFileSync(path, "utf8");
  for (const [, spec] of source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
    const name = packageOf(spec);
    if (name) out.add(name);
    else if (spec.startsWith(".")) {
      let target = normalize(join(dirname(path), spec));
      if (existsSync(target) && statSync(target).isDirectory()) target = join(target, "index.mjs");
      for (const p of importsOf(target, seen)) out.add(p);
    }
  }
  return out;
}

const targets = Object.entries(pkg.exports).map(([name, t]) => [
  name,
  join(root, typeof t === "string" ? t : t.default),
]);

test("every package an export imports is a dependency or a declared optional peer", () => {
  for (const [name, file] of targets)
    for (const used of importsOf(file))
      if (dev.has(used) || declared.has(used))
        assert.ok(
          declared.has(used),
          `${name} imports ${used}, which package.json does not declare`,
        );
});

test("a peer is optional, a dev dependency too, and the root export imports no package", () => {
  for (const name of Object.keys(pkg.peerDependencies ?? {})) {
    assert.equal(pkg.peerDependenciesMeta?.[name]?.optional, true, `${name} is a required peer`);
    assert.ok(dev.has(name), `${name} is a peer the tests do not install`);
  }
  assert.deepEqual(
    [...importsOf(join(root, "index.mjs"))].filter((p) => declared.has(p)),
    [],
  );
});
