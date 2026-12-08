// _manifest.mjs — the plugin's content manifest: a sha256 for every file of the plugin tree, written by the release
// export into the mirror's plugin tree and checked at session start by method-sync-check.mjs,
// so a stale or damaged plugin copy shows. The one implementation of the hashing.
//   node _manifest.mjs write <plugin-dir> snapshot|mirror   writes <plugin-dir>/MANIFEST.json (version from
//                                                           .claude-plugin/plugin.json; source = which tree it is:
//                                                           the export writes mirror, snapshot is kept for
//                                                           older copies)
//   node _manifest.mjs verify <plugin-dir>   exit 0 when every listed file matches, 1 with the paths otherwise
// Shape: {version, source, digest, files: {"<relpath>": {"sha256": "<hex>"}}}; source says which publish wrote it, as
// the two trees differed by design; digest = sha256 over the sorted
// `<sha256>  <relpath>` lines. The hash sits one level down because a `"<…secret…>": "<hex>"` pair is a gitleaks
// generic-api-key hit, and the mirror export scans with gitleaks. Pure-local, zero-dependency.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const MANIFEST = "MANIFEST.json";
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

export function digestOf(files) {
  return sha256(Object.keys(files).sort().map((p) => `${files[p].sha256}  ${p}\n`).join(""));
}

// Every regular file under dir except the manifest itself, as sorted "/"-separated relative paths.
function walk(dir, prefix = "") {
  const out = [];
  for (const e of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, rel));
    else if (e.isFile() && rel !== MANIFEST) out.push(rel);
  }
  return out.sort();
}

export const SOURCES = ["snapshot", "mirror"];

export function buildManifest(dir, source) {
  if (!SOURCES.includes(source)) throw new Error(`buildManifest: source must be one of ${SOURCES.join(", ")}`);
  const files = {};
  for (const rel of walk(dir)) files[rel] = { sha256: sha256(readFileSync(join(dir, rel))) };
  const { version } = JSON.parse(readFileSync(join(dir, ".claude-plugin", "plugin.json"), "utf8"));
  return { version, source, digest: digestOf(files), files };
}

// The parsed manifest of a plugin dir, or null when it has none (a build from before the manifest) or it is unreadable.
export function readManifest(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, MANIFEST), "utf8"));
  } catch {
    return null;
  }
}

// The listed files that are missing or changed, as "<relpath> (missing|changed)"; files not listed are ignored,
// because the harness may add its own to a cache copy. A digest that does not match the list counts too.
export function verifyManifest(dir, manifest) {
  const files = manifest?.files ?? {};
  const bad = [];
  for (const [rel, entry] of Object.entries(files)) {
    let got = null;
    try {
      got = sha256(readFileSync(join(dir, rel)));
    } catch {
      /* missing */
    }
    if (got !== entry?.sha256) bad.push(`${rel} (${got === null ? "missing" : "changed"})`);
  }
  if (manifest?.digest !== digestOf(files)) bad.push(`${MANIFEST} (digest does not match its list)`);
  return bad;
}

let main = false;
try {
  main = realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
} catch {
  /* imported, not run */
}
if (main) {
  const [cmd, dir, source] = process.argv.slice(2);
  if (cmd === "write" && dir && SOURCES.includes(source)) {
    writeFileSync(join(dir, MANIFEST), `${JSON.stringify(buildManifest(dir, source), null, 2)}\n`);
  } else if (cmd === "verify" && dir) {
    const m = readManifest(dir);
    const bad = m ? verifyManifest(dir, m) : [`${MANIFEST} (missing or unreadable)`];
    if (bad.length) {
      console.error(`✗ ${dir}:\n  ${bad.join("\n  ")}`);
      process.exit(1);
    }
    console.log(`✓ ${dir}: ${Object.keys(m.files).length} files match ${MANIFEST} (${m.version})`);
  } else {
    console.error("usage: node _manifest.mjs write <plugin-dir> snapshot|mirror | verify <plugin-dir>");
    process.exit(2);
  }
}
