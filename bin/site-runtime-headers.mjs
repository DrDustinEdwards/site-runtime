#!/usr/bin/env node
/**
 * Writes a site's `_headers` file from its registry entry:
 *
 *   site-runtime-headers --site <id> --out public/_headers [--header "tdm-reservation: 1"]...
 *
 * The file is staticHeaders(entry).file (./static-site): the buildSecurityHeaders({ site }) set, each `--header` the
 * site adds, charset=utf-8 and CORP per static type, the page policy (`assets.policy`) and the path rules
 * (`assets.paths`). Exit 0 when written, 2 on bad arguments or an unknown id.
 */

import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { siteEntry } from "../sites-values.mjs";
import { staticHeaders } from "../static-site.mjs";

try {
  const { values } = parseArgs({
    options: {
      site: { type: "string" },
      out: { type: "string" },
      header: { type: "string", multiple: true },
    },
  });
  if (!values.site || !values.out) throw new Error("--site and --out are required");
  /** @type {Record<string, string>} */
  const headers = {};
  for (const line of values.header ?? []) {
    const at = line.indexOf(":");
    if (at < 1) throw new Error(`--header ${JSON.stringify(line)} is not "Name: value"`);
    headers[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  writeFileSync(values.out, staticHeaders(siteEntry(values.site), { headers }).file);
} catch (error) {
  console.error(
    `${error instanceof Error ? error.message : error}\nusage: site-runtime-headers --site <id> --out <file> [--header "Name: value"]...`,
  );
  process.exit(2);
}
