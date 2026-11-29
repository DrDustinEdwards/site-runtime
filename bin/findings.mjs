/** @typedef {{ severity: "error" | "warning" | "notice" | "unmeasured", item: string, url: string, detail: string }} Finding */

/** A finding as a GitHub annotation line, escaped as workflow commands require. @param {Finding} finding */
export function annotation({ severity, item, url, detail }) {
  const data = (/** @type {string} */ s) =>
    s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  const title = data(item).replace(/:/g, "%3A").replace(/,/g, "%2C");
  // What could not be measured is a notice in devkit-live's form, never a pass or a failure.
  if (severity === "unmeasured")
    return `::notice title=${title}::${data(`${url} could not measure: ${detail}`)}`;
  return `::${severity} title=${title}::${data(`${url} ${detail}`)}`;
}

/**
 * Prints each finding and a count line, then exits as devkit-live reads it: 1 for an error, 3 when something could not
 * be measured, else 0.
 * @param {string} name the bin
 * @param {string} scope what was checked, such as "12 pages of https://example.com"
 * @param {Finding[]} findings
 * @returns {never}
 */
export function finish(name, scope, findings) {
  for (const finding of findings) console.log(annotation(finding));
  const errors = findings.filter((f) => f.severity === "error").length;
  const unmeasured = findings.filter((f) => f.severity === "unmeasured").length;
  console.log(
    `${name}: ${scope}; ${errors} errors, ${findings.length - errors - unmeasured} warnings, ${unmeasured} not measured.`,
  );
  process.exit(errors ? 1 : unmeasured ? 3 : 0);
}
