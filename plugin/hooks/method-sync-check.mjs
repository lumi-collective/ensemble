#!/usr/bin/env node
// SessionStart hook: gives the method hot core of the profile (_hook-io.mjs hotCore) and says where the method folder
// is. The plugin is the one route for the hot core: a start file (~/.claude/CLAUDE.md, CLAUDE.md, .claude/CLAUDE.md or
// CLAUDE.local.md in the project folder or one above it, else AGENTS.md there) that still holds a direct `@…/CLAUDE.hot.md` line gets one
// warning naming it, since that copy loads besides the plugin's. With the profile `off` the plugin gives none, so an
// own copy through an import line is the documented way, and no warning comes. The root comes from CLAUDE_PROJECT_DIR
// or the cwd's git toplevel, never from this file's own location. Fail-silent.
//
// It also checks the plugin copy the session runs ($CLAUDE_PLUGIN_ROOT) against the MANIFEST.json the publish wrote
// into it (_manifest.mjs): a listed file missing or changed is DAMAGED (files not listed are ignored: the harness adds
// its own). Silent without the variable and without a manifest (an older build).
//
// And it names, to the user, an ensemble file that exists but that every hook skips (_hook-io.mjs inspectEnsembleFile),
// since a typo there would quietly loosen a setting, each guard that is switched off, since an off guard is silent, and
// a start file that imports the hot core too, since that loads it twice.
//
// Once per version after an update, it gives the update notice: the version's section of the release notes.
import {
  emitAdditionalContext, emitSystemMessage, ensembleFileStates, exitDrained, findChangelog, findMethodDir, guardsOff, hookSetting, hotCore,
  named, NODE_MIN_MAJOR, nodeTooOld, NOTICE_STAMP, profileSetting, readPayload, unnamed, updateNoticeDue,
} from "./_hook-io.mjs";
import { resolveProjectRoot } from "./_resolve.mjs";
import { mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";

if (hookSetting(import.meta.url) === "off") await exitDrained();

const IMPORT_LINE = /^@(\S+CLAUDE\.hot(?:\.light)?\.md)\s*$/m;
const IMPORT_FILES = ["CLAUDE.md", join(".claude", "CLAUDE.md"), "CLAUDE.local.md"];
// Claude Code reads AGENTS.md instead while none of the three exists (code.claude.com/docs/en/memory).
const AGENTS_FILES = ["AGENTS.md", join(".claude", "AGENTS.md")];

const payload = await readPayload();
if (payload?.hook_event_name !== "SessionStart") process.exit(0);

let drift = "";
try {
  // Imported here, so a damaged copy that lost this module still runs the hot-core checks below.
  const { MANIFEST, readManifest, verifyManifest } = await import("./_manifest.mjs");
  const loadedDir = process.env.CLAUDE_PLUGIN_ROOT;
  const loaded = loadedDir ? readManifest(loadedDir) : null;
  const bad = loaded ? verifyManifest(loadedDir, loaded) : [];
  if (bad.length) {
    drift =
      `plugin DAMAGED — the loaded copy at ${loadedDir} does not match its ${MANIFEST}: ` +
      `${bad.slice(0, 8).join(", ")}${bad.length > 8 ? ` and ${bad.length - 8} more` : ""}. ` +
      "A hook may be missing or altered this session; publishing again (or reinstalling the plugin) restores the copy.";
  }
} catch {
  /* fail-silent */
}

// The lines for the user: each skipped ensemble file (once, by real path: in the home folder the project's file is the
// user's), the guards that are off, with what switched them off, and each start file that loads the hot core a second
// time.
const forUser = [];
try {
  const seen = new Set();
  for (const f of ensembleFileStates().filter((s) => s.problem)) {
    let real = f.path;
    try {
      real = realpathSync(f.path);
    } catch {
      /* a link to nowhere: by its path */
    }
    if (seen.has(real)) continue;
    seen.add(real);
    forUser.push(`${f.path} is skipped: ${f.problem}. Its settings do not apply until it is fixed.`);
  }
  const off = guardsOff();
  if (off.length) forUser.push(`guards switched off: ${off.map((g) => `${g.hook} (by ${g.by})`).join(", ")}.`);
} catch {
  /* fail-silent */
}

// The notices for the model, and the lines for the user, in one output.
const finish = (context) => {
  if (context.length) emitAdditionalContext("SessionStart", context, forUser);
  else if (forUser.length) emitSystemMessage(forUser);
  process.exit(0);
};

// The hot core first and as it is, then the folder line; each notice after them names this hook. Not on resume: the
// copy given at startup is still in the history, and Claude Code would add a second one (measured on 2.1.323); a fork
// carries the history too. The whole output stays under the ~10 000 characters Claude Code passes in full.
const context = [];
try {
  if (!["resume", "fork"].includes(payload?.source)) {
    const { profile, core, pathLine } = hotCore();
    if (core) context.push(unnamed(core));
    if (pathLine) context.push(pathLine);
    if (core) {
      const read = (p) => {
        try {
          return readFileSync(p, "utf8");
        } catch {
          return null;
        }
      };
      const root = resolveProjectRoot({ cwd: payload?.cwd });
      const userFile = join(homedir(), ".claude", "CLAUDE.md");
      // Claude Code loads these from the project folder and every folder above it. The user's own file is not one of
      // them when the home folder is above the project: it does not keep AGENTS.md from loading.
      const dirs = root ? [root] : [];
      while (dirs.length && dirname(dirs[0]) !== dirs[0]) dirs.unshift(dirname(dirs[0]));
      const inDirs = (names) => dirs.flatMap((d) => names.map((n) => join(d, n))).filter((f) => f !== userFile);
      const project = inDirs(IMPORT_FILES).some((f) => read(f) !== null) ? inDirs(IMPORT_FILES) : inDirs(AGENTS_FILES);
      for (const file of new Set([userFile, ...project])) {
        const spec = IMPORT_LINE.exec(read(file) ?? "")?.[1];
        const name = file === userFile ? "~/.claude/CLAUDE.md" : relative(root, file);
        if (spec) {
          context.push(
            `hot core loads twice — ${name} imports \`${spec}\`, and this plugin gives the hot core too (profile ` +
              `${profile}). Tell the user once: delete that line, or set the profile to off to keep it as their own copy.`,
          );
          forUser.push(`hot core loads twice: ${name} imports \`${spec}\`. Delete that line, or set the profile to off to keep it as your own copy.`);
        }
      }
    }
  }
} catch {
  /* fail-silent */
}

// The whole model text stays under this many characters.
const CONTEXT_MAX = 9500;
const resumed = ["resume", "fork"].includes(payload?.source);

// The version's `## <version>` section of the release notes, up to the next one, or "".
const sectionOf = (text, version) => {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${version}`);
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start, end < 0 ? undefined : end).join("\n").trim();
};

// The update notice, once per version: one line to the user, and to the model the version's section of the release
// notes, cut to the room the other notices leave. Not on resume or fork, so a resumed session does not use it up, and
// not with the profile off; neither writes the stamp. The stamp, in CLAUDE_PLUGIN_DATA (per user, kept across
// updates), holds the last version it was given for. It is written first: a notice it cannot record is not given at
// all, instead of at every start.
const updateNotice = (rest) => {
  const dataDir = process.env.CLAUDE_PLUGIN_DATA;
  const methodDir = findMethodDir();
  if (resumed || !dataDir || !methodDir || profileSetting() === "off") return "";
  const current = readFileSync(join(methodDir, "VERSION"), "utf8").trim();
  const stampFile = join(dataDir, NOTICE_STAMP);
  let stamp = null;
  try {
    stamp = readFileSync(stampFile, "utf8").trim() || null;
  } catch {
    /* no stamp yet */
  }
  if (!current || stamp === current) return "";
  mkdirSync(dataDir, { recursive: true });
  const tmp = `${stampFile}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, `${current}\n`);
    renameSync(tmp, stampFile);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {
      /* never written */
    }
    throw e;
  }
  if (!updateNoticeDue(stamp, current)) return "";
  const log = findChangelog();
  const versions = `ensemble ${stamp ? `${stamp} → ` : ""}${current}`;
  forUser.push(log ? `${versions}. What changed: ${log.path}` : `${versions}.`);
  const section = log ? sectionOf(log.text, current) : "";
  if (!section) return "";
  const head =
    `${versions}: tell the user once, in a few lines, what in these release notes changes their work, the changes ` +
    "that break something first.\n\n";
  const tail = `\n\n(cut here: the rest is in ${log.path}.)`;
  const room = CONTEXT_MAX - (rest.length ? named(rest).length + 2 : 0) - named("").length - head.length;
  if (section.length < room) return head + section;
  const keep = section.slice(0, Math.max(0, room - tail.length));
  const cut = keep.lastIndexOf("\n");
  return cut > 0 ? `${head}${keep.slice(0, cut).trimEnd()}${tail}` : "";
};

// Below the supported Node.js, one line each to the user and the model (24.0 to 24.7 only lose spec wildcards, which
// the README states). A missing Node starts no hook at all: the README and the setup check cover that.
let runtime = "";
if (!resumed && nodeTooOld(process.versions.node)) {
  const found = `Node.js ${process.versions.node} runs the hooks, and they need Node.js ${NODE_MIN_MAJOR} or later`;
  forUser.push(`${found}. Install a newer Node.js: see Install in the ensemble README.`);
  runtime = `${found}. Tell the user once to install Node.js ${NODE_MIN_MAJOR} or later, as the Install section of the ensemble README says.`;
}

const rest = [...context, drift, runtime].filter(Boolean);
let notice = "";
try {
  notice = updateNotice(rest);
} catch {
  /* fail-silent: no stamp, no notice */
}

finish([...rest, notice].filter(Boolean));
