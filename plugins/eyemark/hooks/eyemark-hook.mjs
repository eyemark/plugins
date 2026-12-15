#!/usr/bin/env node
// Eyemark's hooks for Claude Code (docs/local-first.md, step 3). One script, eight events:
//
//   prompt    UserPromptSubmit. Notes which UI files git already sees as changed, and HEAD: what
//             wasn't the agent's doing in the turn that starts. A typed /eyemark:discovery counts
//             as discovery done; a prompt that asks for a redesign gets a reminder to run it.
//             While the ideas skill's switcher is in a file, each prompt reminds the agent to
//             clear it once the person chooses.
//   screen    PreToolUse on Write, Edit and MultiEdit. A new screen (a page or route file that
//             doesn't exist yet), or most of an existing one rewritten, in a session with no
//             discovery: refused once, asking for a brief first. The same call a second time goes
//             through, so it never traps anyone.
//   discovered  PostToolUse on the Skill tool and Eyemark's get_method. Notes discovery done, and
//             which of Eyemark's skills the session has loaded.
//   edit      PostToolUse on Edit, Write and MultiEdit. A UI file the code checks read goes to
//             check_code through the running @eyemark/mcp server's socket; errors come back to
//             the agent at once. Every UI file edited is noted for the stop check. A file that
//             holds what a task skill covers names it, once a session: a table, the data-views
//             skill unless it's loaded; a form, the design skill's forms guide.
//   bash-start, bash-end  PreToolUse and PostToolUse on Bash. Note when this session's commands
//             ran: a file git finds changed counts as the agent's only if it changed while one did.
//             Another session in the same checkout, a formatter on save or a dev server writing a
//             file isn't this agent's work, and isn't asked about.
//   measured  PostToolUse on Eyemark's measure. Any run that measured is noted, PASS or FAIL: its
//             answer already says what to fix, so asking again for the same change set changes
//             nothing (the noise audit, docs/stop-hook-audit.md). So is a run that couldn't get
//             past the app's sign-in.
//   stop      Stop. Finds in git what changed this turn without the edit hook seeing it (Bash,
//             scripts), and checks it. Errors there, or UI files of this session's project changed
//             since measure last ran: block once per change set, with what to do. The same files
//             with the same content are never asked about twice. When measure can't sign in, it
//             says so once a session instead, and stops asking until a run gets in.
//
// It never fails the agent's turn: anything unexpected (no server running, a timeout, a file it
// can't read) ends in silence. What it reads: the hook's input, its notes, the UI files changed,
// and git's status and reflog. It sends nothing anywhere but the local socket.
//
// What a socket answers goes into the agent's context, and the temp folder can be shared (/tmp on
// Linux), so it trusts only what this user owns and no one else can write, and follows no symlink.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const RUN_DIR = process.env.EYEMARK_RUN_DIR || path.join(os.tmpdir(), "eyemark");
const NOTES = path.join(RUN_DIR, "sessions");
const WINDOWS = process.platform === "win32";
const PIPE = "\\\\.\\pipe\\eyemark-";

// Files that are UI whatever they hold, and scripts that are only when they render or drive a page.
const ALWAYS_UI = /\.(tsx|jsx|css|scss|html|vue|svelte|astro)$/;
const MAYBE_UI = /\.(js|mjs)$/;
// The code checks don't read these: only measure sees them.
const MEASURE_ONLY = /\.(vue|svelte|astro)$/;
// Matched on the path inside the project, never on the folders above it.
const NOT_UI = /(^|\/)(node_modules|dist|build|\.next|out|coverage)\/|\.(test|spec|stories|config)\.[cm]?[jt]sx?$|(^|\/)(tests?|__tests__|scripts)\//;
const RENDERS = /(\breturn|=>)\s*\(?\s*<[A-Za-z>]|\bcreateRoot\s*\(|\bdocument\.(querySelector|getElementById|createElement|body|documentElement)\b|\.innerHTML\s*=|\.classList\.(add|remove|toggle)\s*\(/;

// A new screen, by the routing conventions of the frameworks that have them. Matched on the path
// inside the project, after NOT_UI. Expo's app/ folder can't be told from a Next one, so only
// Next's page files count there.
const SCREEN = [
  /(^|\/)app\/(.+\/)?page\.(tsx|jsx|js|mdx)$/, // Next app router
  /(^|\/)pages\/(?!api\/)(.+\/)?[^_/][^/]*\.(tsx|jsx|js|vue|astro)$/, // Next pages router, Nuxt, Astro
  /(^|\/)routes\/(.+\/)?\+page\.svelte$/, // SvelteKit
  /(^|\/)app\/routes\/([^/]+\/)*[^/]+\.(tsx|jsx)$/, // React Router, Remix
  /(^|\/)src\/routes\/([^-/][^/]*\/)*(?!__root\.)[^-/][^/]*\.(tsx|jsx)$/, // TanStack Router (- marks a file that isn't a route)
];
const isScreen = (rel) => !NOT_UI.test(rel) && !/\.(server|client)\.[jt]sx?$/.test(rel) && SCREEN.some((re) => re.test(rel));
// The skill, or the method by MCP. It was called shape until December 2026.
const DISCOVERY = /^(eyemark:)?(discovery|shape)$/;
// A prompt asking for a screen to be redone, in English or Spanish.
const REDESIGN = /\b(re-?design\w*|revamp\w*|overhaul\w*|rework\w*|from scratch|redise[ñn]\w*|rehac\w*|rehaz\w*|desde cero)\b/i;
// Most of a screen rewritten: at least this share of its lines, in a file at least this long.
const REWRITE_SHARE = 0.5;
const REWRITE_MIN_LINES = 20;

// Task skills the edit hook names when an edited file holds what they cover, so nobody has to
// know their names: a skill of its own, or a guide inside the design skill. Matched on the file's
// text; each is named once a session.
const TABLE = /<(table|thead|Table|DataTable|DataGrid|AgGridReact)\b|\buseReactTable\s*\(|\bColumnDef\b|\bcreateColumnHelper\s*\(|role=["']grid["']/;
const FORM = /<form\b|<Form\b|\buseForm\s*\(|\bFormField\b|\bonSubmit=|\bzodResolver\b/;
const FIELD = /<(input|textarea|select|Input|Textarea|Select|Checkbox|RadioGroup|Switch|Combobox|DatePicker)\b/g;
const TASK_SKILLS = [
  {
    id: "data-views",
    skill: "data-views",
    holds: "a table or a data grid",
    covers: "columns, filters in the URL, the empty, loading and error states, opening and acting on rows",
    test: (text) => TABLE.test(text),
  },
  {
    // A form, or two fields outside a table (a table's checkboxes and search are data-views').
    id: "design/forms",
    skill: "design",
    guide: "guides/forms.md",
    holds: "a form",
    covers: "the questions, labels and hints, choosing controls, when to validate, error messages, submitting and leaving",
    test: (text) => FORM.test(text) || (!TABLE.test(text) && (text.match(FIELD) ?? []).length >= 2),
  },
];

// The mark on the ideas skill's throwaway switcher, and the code check that finds one left in.
const SWITCHER = "data-eyemark-variants";
const SWITCHER_CHECK = "quality/variant-switcher";

const MAX_ERRORS = 8;
const MAX_FILES = 40;
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = Number(process.env.EYEMARK_HOOK_TIMEOUT_MS) || 20000;

const say = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
// A file name is the repository's text, on its way into the agent's context: one line, no controls.
const plain = (s) => String(s).replace(/[\u0000-\u001f\u007f]+/g, " ");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function input() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  return JSON.parse(raw);
}

// ---------------------------------------------------------------------------------------------
// The folder

// This user's own, of the kind expected, and not a link to somewhere else. A folder is also closed
// to everyone else. On Windows the temp folder is already the user's, and there are no such modes.
function ours(file, kind) {
  let st;
  try {
    st = fs.lstatSync(file);
  } catch {
    return false;
  }
  if (!st[kind]()) return false;
  if (WINDOWS) return true;
  return st.uid === process.getuid() && (kind !== "isDirectory" || !(st.mode & 0o077));
}

function ownFolder(dir) {
  try {
    fs.mkdirSync(dir, { mode: 0o700 });
  } catch (e) {
    if (e.code !== "EEXIST") return false;
  }
  return ours(dir, "isDirectory");
}

// This session's notes: the UI files edited and when, when measure last passed, when we last
// asked, what each file was when last checked, and git as the turn began.
const noteFile = (session) => path.join(NOTES, `${String(session).replace(/[^\w.-]/g, "_")}.json`);
function readNotes(session) {
  const empty = { edited: [], editedAt: 0, measuredAt: 0, askedAt: 0, askedSet: "", measuredSet: "", bash: {}, bashRuns: [], blockedAt: 0, blockedToldAt: 0, checked: {}, discoveredAt: 0, discoveryAskedAt: 0, redesignNudgedAt: 0, loaded: {}, named: {}, variants: [] };
  const file = noteFile(session);
  if (!ours(file, "isFile")) return empty;
  try {
    return { ...empty, ...JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch {
    return empty;
  }
}
// A new file renamed over the old: never through a link, never half written.
function writeNotes(session, notes) {
  const next = path.join(NOTES, `.${crypto.randomBytes(8).toString("hex")}.tmp`);
  fs.writeFileSync(next, JSON.stringify(notes), { mode: 0o600, flag: "wx" });
  fs.renameSync(next, noteFile(session));
}

// The running @eyemark/mcp servers, newest first; an entry whose server is gone is removed.
function servers() {
  const out = [];
  for (const f of fs.readdirSync(RUN_DIR)) {
    const pid = Number(/^(\d+)\.json$/.exec(f)?.[1]);
    const entry = path.join(RUN_DIR, f);
    if (!pid || !ours(entry, "isFile")) continue;
    try {
      process.kill(pid, 0);
      // Never an address from the entry where it can be worked out: the socket sits beside it.
      const socket = WINDOWS ? String(JSON.parse(fs.readFileSync(entry, "utf8")).socket) : path.join(RUN_DIR, `${pid}.sock`);
      if (WINDOWS ? !socket.startsWith(PIPE) : !ours(socket, "isSocket")) continue;
      out.push({ socket, at: fs.statSync(entry).mtimeMs });
    } catch (e) {
      if (e.code === "ESRCH") fs.rmSync(entry, { force: true });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

function ask(socket, request, ms) {
  return new Promise((resolve, reject) => {
    const s = net.connect(socket);
    let buf = "";
    const timer = setTimeout(() => {
      s.destroy();
      reject(new Error("timeout"));
    }, ms);
    s.setEncoding("utf8");
    s.on("data", (d) => (buf += d));
    s.on("end", () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(buf));
      } catch (e) {
        reject(e);
      }
    });
    s.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    s.end(`${JSON.stringify(request)}\n`);
  });
}

// check_code's errors, or undefined when no server answered.
async function checkCode(args) {
  const until = Date.now() + TIMEOUT_MS;
  for (const server of servers()) {
    if (Date.now() >= until) break;
    try {
      const out = await ask(server.socket, { tool: "check_code", args }, until - Date.now());
      // The ideas skill's switcher is meant to be there while the person chooses: the review of
      // the pull request reports it, the prompt hook reminds the agent, edits aren't stopped.
      if (Array.isArray(out?.structuredContent?.errors)) return out.structuredContent.errors.filter((e) => e.check !== SWITCHER_CHECK);
    } catch {
      // That one didn't answer: try the next.
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// What counts as UI

const slashes = (p) => p.split(path.sep).join("/");
function real(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

// A file that doesn't exist yet, perhaps in folders that don't either: the real path of the
// nearest folder that does, and the rest as given.
function realNew(p) {
  let dir = p;
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return path.join(real(dir), path.relative(dir, p));
}

// The project a file is in: its git repository, else the session's folder when it holds the file.
function projectOf(file, cwd) {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, ".git"))) return dir;
    if (path.dirname(dir) === dir) break;
  }
  return cwd && file.startsWith(path.join(real(cwd), path.sep)) ? real(cwd) : undefined;
}

// Could be UI, by its path alone.
const candidate = (rel) => (ALWAYS_UI.test(rel) || MAYBE_UI.test(rel)) && !NOT_UI.test(rel);

function isUi(root, rel) {
  if (!candidate(rel)) return false;
  if (ALWAYS_UI.test(rel)) return true;
  try {
    const st = fs.statSync(path.join(root, rel));
    if (!st.isFile() || st.size > MAX_BYTES) return false;
    const code = fs.readFileSync(path.join(root, rel), "utf8").replace(/^\s*(\/\/|\/?\*).*$/gm, "");
    return RENDERS.test(code);
  } catch {
    return false;
  }
}

// What a file is now, to tell whether it changed. Links and anything but a file are left alone.
function fingerprint(file) {
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile()) return undefined;
    return st.size > MAX_BYTES ? `${st.size}:${st.mtimeMs}` : crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// git: what changed in a turn

// Never takes the index's lock from the agent, and never runs a repository's fsmonitor command.
function git(root, ...args) {
  try {
    return execFileSync("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "log.showSignature=false", "-C", root, ...args], {
      encoding: "utf8",
      timeout: 5000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}

function dirty(root) {
  const status = git(root, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames");
  return status?.split("\0").filter(Boolean).map((e) => e.slice(3)).filter(candidate);
}

function snapshot(cwd) {
  const root = cwd && git(cwd, "rev-parse", "--show-toplevel")?.trim();
  if (!root) return undefined;
  const changed = dirty(root);
  if (!changed) return undefined;
  const files = {};
  for (const rel of changed) files[rel] = fingerprint(path.join(root, rel));
  return { root, head: git(root, "rev-parse", "-q", "--verify", "HEAD")?.trim() ?? "", files };
}

// The files in commits made here since `from`. Switches, pulls, merges and rebases bring in other
// people's work: only the reflog's own commits count.
function committed(root, from) {
  const head = git(root, "rev-parse", "-q", "--verify", "HEAD")?.trim() ?? "";
  if (!head || head === from) return [];
  const out = [];
  for (const entry of (git(root, "log", "-g", "-n", "50", "--format=%H%x09%gs", "HEAD", "--") ?? "").split("\n")) {
    const [sha, subject = ""] = entry.split("\t");
    if (!sha || sha === from) break;
    if (!/^commit( \((amend|initial)\))?:/.test(subject)) continue;
    const names = git(root, "diff-tree", "--root", "--no-commit-id", "--name-only", "--no-renames", "-r", "-z", sha, "--");
    out.push(...(names ?? "").split("\0").filter(Boolean));
  }
  return out;
}

// When this session's Bash commands ran since `from`: [start, end] pairs, a command still running
// open-ended. A second of slack each side: file times and clocks are coarse.
function bashWindows(notes, from) {
  const runs = [...(notes.bashRuns ?? []), ...Object.values(notes.bash ?? {}).map((start) => [start, Infinity])];
  return runs.filter(([, end]) => end >= from).map(([start, end]) => [start - 1000, end + 1000]);
}

// The UI files that differ from the turn's start by the agent's doing: changed while one of its
// commands ran. Without `windows` (an older note), any change counts.
function changedSince(base, windows) {
  const { root, head, files } = base;
  const found = new Set(committed(root, head));
  // In the middle of a merge, a rebase or a cherry-pick, what's changed is mostly someone else's.
  const midway = ["MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD"].some((ref) => git(root, "rev-parse", "-q", "--verify", ref));
  if (!midway) for (const rel of dirty(root) ?? []) found.add(rel);
  const out = [];
  for (const rel of found) {
    if (!candidate(rel)) continue;
    const file = path.join(root, rel);
    const now = fingerprint(file);
    if (!now || now === files[rel] || !isUi(root, rel)) continue;
    const at = Math.min(Math.floor(fs.statSync(file).mtimeMs), Date.now());
    if (windows && !windows.some(([from, to]) => at >= from && at <= to)) continue;
    out.push({ rel, file, now, at });
  }
  return out;
}

// Adds what git saw to the notes, dated by each file's own time: a measure run after it counts.
function noteChanges(notes, changes) {
  for (const { file, at } of changes) {
    if (!notes.edited.includes(file)) notes.edited.push(file);
    if (!notes.variants?.includes(file) && holdsSwitcher(file)) (notes.variants ??= []).push(file);
    notes.editedAt = Math.max(notes.editedAt, at);
  }
}

// The change set: each UI file edited, with what it holds now. Asked about once; and a measure run
// on it, pass or fail, means it was measured.
// A file it can't read (gone, or never on this disk) counts by when it was last edited.
function changeSet(files, editedAt) {
  return crypto.createHash("sha1").update(files.map((f) => `${f}\0${fingerprint(f) ?? `unread ${editedAt}`}`).sort().join("\n")).digest("hex");
}

// Inside the session's project: its git repository, or its folder. A subagent's edits in a
// worktree of its own are measured there, not asked of this session.
function inSession(file, cwd) {
  if (!cwd) return true;
  const here = real(cwd);
  const root = git(here, "rev-parse", "--show-toplevel")?.trim();
  return [here, root && real(root)].some((dir) => dir && (file === dir || file.startsWith(`${dir}${path.sep}`)));
}

// ---------------------------------------------------------------------------------------------
// The events

function onPrompt(h) {
  const notes = readNotes(h.session_id);
  // The last turn was interrupted before it could stop: what it changed still counts.
  if (notes.open && notes.base) noteChanges(notes, changedSince(notes.base, notes.base.at ? bashWindows(notes, notes.base.at) : undefined));
  notes.base = snapshot(h.cwd);
  if (notes.base) notes.base.at = Date.now();
  notes.bashRuns = [];
  notes.open = true;
  let nudge;
  if (typeof h.prompt === "string") {
    if (/^\s*\/(eyemark:)?(discovery|shape)\b/.test(h.prompt)) notes.discoveredAt = Date.now();
    else if (REDESIGN.test(h.prompt) && !notes.discoveredAt && !notes.redesignNudgedAt) {
      notes.redesignNudgedAt = Date.now();
      nudge = {
        hookSpecificOutput: {
          hookEventName: "UserPromptSubmit",
          additionalContext:
            "Eyemark: this reads as a redesign. A screen that exists isn't a decision someone made: before changing its structure, run the discovery skill (/eyemark:discovery, or get_method discovery) on it as if it were new, and decide where it lives and how it's built again. If the request is only about how it looks or reads, skip it.",
        },
      };
    }
  }
  // Directions still behind a switcher: this message may be the person's choice.
  notes.variants = (notes.variants ?? []).filter(holdsSwitcher);
  const context = [nudge?.hookSpecificOutput.additionalContext];
  if (notes.variants.length) {
    const from = real(h.cwd || process.cwd());
    const names = notes.variants.map((f) => plain(path.relative(from, f) || f)).join(", ");
    context.push(`Eyemark: the ideas skill's switcher (${SWITCHER}) is still in ${names}. If this message chooses a direction, keep that one, delete the switcher and the directions that weren't chosen, record the choice in the brief under Calls made, and run check_code and measure. If it doesn't, leave them.`);
  }
  writeNotes(h.session_id, notes);
  const text = context.filter(Boolean).join("\n\n");
  if (text) say({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: text } });
}

// The file still holds the ideas skill's switcher.
function holdsSwitcher(file) {
  try {
    const st = fs.statSync(file);
    return st.isFile() && st.size <= MAX_BYTES && fs.readFileSync(file, "utf8").includes(SWITCHER);
  } catch {
    return false;
  }
}

// Lines that carry something: a rewrite is measured on these.
const lines = (text) => String(text).split("\n").map((l) => l.trim()).filter(Boolean);

// How much of an existing screen this call replaces, from 0 to 1.
function replaced(h, file) {
  let text;
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_BYTES) return 0;
    text = fs.readFileSync(file, "utf8");
  } catch {
    return 0;
  }
  const now = lines(text);
  if (now.length < REWRITE_MIN_LINES) return 0;
  const input = h.tool_input;
  if (h.tool_name === "Write") {
    const next = new Set(lines(input.content ?? ""));
    return now.filter((l) => !next.has(l)).length / now.length;
  }
  const edits = h.tool_name === "MultiEdit" ? input.edits ?? [] : [input];
  const gone = edits.reduce((n, e) => {
    const old = typeof e?.old_string === "string" ? e.old_string : "";
    const times = old && e.replace_all ? text.split(old).length - 1 : 1;
    return n + lines(old).length * times;
  }, 0);
  return Math.min(1, gone / now.length);
}

// Before a new screen is written, or most of one rewritten: discovery first, once a session. Small
// changes never get here.
function onScreen(h) {
  if (typeof h.tool_input?.file_path !== "string") return;
  const asked = path.resolve(h.cwd || process.cwd(), h.tool_input.file_path);
  const exists = fs.existsSync(asked);
  if (!exists && h.tool_name !== "Write") return;
  const file = exists ? real(asked) : realNew(asked);
  const root = projectOf(file, h.cwd);
  if (!root) return;
  const rel = slashes(path.relative(root, file));
  if (!isScreen(rel)) return;
  const notes = readNotes(h.session_id);
  if (notes.discoveredAt || notes.discoveryAskedAt) return;
  const share = exists ? replaced(h, file) : 1;
  if (share < REWRITE_SHARE) return;
  notes.discoveryAskedAt = Date.now();
  writeNotes(h.session_id, notes);
  const what = exists
    ? `${plain(rel)} is being mostly rewritten (${Math.round(share * 100)}% of its lines), and no discovery has run this session. A screen that exists isn't a decision someone made: a redesign decides again where it lives and how it's structured, the decisions that are expensive to change later.`
    : `${plain(rel)} is a new screen, and no discovery has run this session. Where it lives and how it's structured are the decisions that are expensive to change later, so make them before writing it.`;
  say({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: [
        `Eyemark: ${what}`,
        "Run the discovery skill (/eyemark:discovery, or get_method discovery) on what the person asked for. Answer what you can yourself, from the repository, its docs and the ticket. Ask the person only what would change where this screen lives or how it's structured and nothing you can read answers: at most two questions. Everything else goes under Open questions with your answer.",
        "Put the brief in the spec or ticket this work comes from, as a section; with neither, in your reply. Then make this change again.",
        `If this isn't a ${exists ? "redesign (a refactor, a move, formatting)" : "new screen (a redirect, a stub, a file moved)"}, say so in one line and make it again: Eyemark asks once a session.`,
      ].join("\n"),
    },
  });
}

function onDiscovered(h) {
  const input = h.tool_input ?? {};
  const name = h.tool_name === "Skill" ? input.skill ?? input.command : input.name;
  if (typeof name !== "string") return;
  const skill = name.trim().replace(/^\//, "");
  const notes = readNotes(h.session_id);
  if (h.tool_name === "Skill") notes.loaded[skill.replace(/^eyemark:/, "")] = Date.now();
  if (DISCOVERY.test(skill)) notes.discoveredAt = Date.now();
  writeNotes(h.session_id, notes);
}

async function onEdit(h) {
  if (typeof h.tool_input?.file_path !== "string") return;
  const file = real(h.tool_input.file_path);
  const root = projectOf(file, h.cwd);
  if (!root) return;
  const rel = slashes(path.relative(root, file));
  if (!isUi(root, rel)) return;
  const notes = readNotes(h.session_id);
  if (inSession(file, h.cwd)) {
    if (!notes.edited.includes(file)) notes.edited.push(file);
    notes.editedAt = Date.now();
  }
  if (!notes.variants?.includes(file) && holdsSwitcher(file)) (notes.variants ??= []).push(file);
  const hint = taskSkill(file, notes);
  writeNotes(h.session_id, notes);
  const quiet = () => hint && say({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: hint } });
  if (MEASURE_ONLY.test(rel)) return quiet();
  const was = fingerprint(file);
  const errors = await checkCode({ files: [file] });
  if (!errors) return quiet();
  // Read again: another hook may have written while check_code ran.
  const latest = readNotes(h.session_id);
  latest.checked[file] = was;
  writeNotes(h.session_id, latest);
  if (!errors.length) return quiet();
  const lines = errors.slice(0, MAX_ERRORS).map((e) => `- ${e.check} line ${e.line}: ${e.message}${e.fix ? ` Fix: ${e.fix}` : ""}`);
  const more = errors.length > MAX_ERRORS ? `\n…and ${errors.length - MAX_ERRORS} more: call check_code on the file to see them.` : "";
  say({
    decision: "block",
    reason: `Eyemark found ${plural(errors.length, "error")} in ${plain(path.basename(file))} (check_code):\n${lines.join("\n")}${more}\nFix ${errors.length === 1 ? "it" : "them"} now; the file is checked again after your next edit.${hint ? `\n\n${hint}` : ""}`,
  });
}

// The task skill this file calls for, named once a session and never when it's loaded; noted in
// `notes`, which the caller writes.
function taskSkill(file, notes) {
  let text;
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_BYTES) return undefined;
    text = fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
  // A skill already loaded isn't named again; a guide still is, once: the index alone doesn't
  // put the guide in front of the agent.
  const match = TASK_SKILLS.find((t) => !(notes.loaded[t.skill] && !t.guide) && !notes.named[t.id] && t.test(text));
  if (!match) return undefined;
  notes.named[match.id] = Date.now();
  const name = plain(path.basename(file));
  if (match.guide) return `Eyemark: ${name} holds ${match.holds}. Load the ${match.skill} skill (/eyemark:${match.skill}) and follow its guide ${match.guide} for this part: ${match.covers}. Eyemark names it once a session.`;
  return `Eyemark: ${name} holds ${match.holds}. Load the ${match.skill} skill (/eyemark:${match.skill}) and follow it for this view: ${match.covers}. Eyemark names it once a session.`;
}

// measure's answer, however Claude Code hands it over: for a tool with structured content, that
// content serialised to a JSON string ("{\"pass\":true,…}"); else the content array of text
// blocks, whose text is the report (a PASS line) or the result as JSON; or the whole MCP result.
// Each is unwrapped into the objects and texts it holds.
function answer(response) {
  const objects = [];
  const texts = [];
  const visit = (v, depth) => {
    if (depth > 3 || v == null) return;
    if (typeof v === "string") {
      const json = safeParse(v);
      if (json && typeof json === "object") return visit(json, depth + 1);
      texts.push(v);
    } else if (Array.isArray(v)) {
      for (const c of v) visit(typeof c?.text === "string" ? c.text : c, depth + 1);
    } else if (typeof v === "object") {
      objects.push(v);
      if (v.structuredContent) visit(v.structuredContent, depth + 1);
      if (v.content) visit(v.content, depth + 1);
    }
  };
  visit(response, 0);
  return { objects, texts };
}
function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function passed({ objects, texts }) {
  return objects.some((o) => o.pass === true) || texts.some((t) => /^PASS\b/m.test(t));
}

// measure couldn't get past the app's sign-in: a gate that sent it to the sign-in page (or a
// session or login that didn't hold), or no saved session or login file where one was named. The
// gate's own words (src/access.ts gateMessage, src/measure-tool.ts signedIn), first sentence.
const SIGN_IN = /sign-in|sign(ed)? (us )?in|\bsession\b|\blog ?in\b|password/i;
// Claude Code puts "Error: " before the text of a tool's error.
const NO_ACCESS = /^(Error: )?(No saved session at|No login file at|storage_state takes|login takes) /;
// Its findings that mean a page wasn't measured at all (src/access.ts, src/measure.ts).
const UNMEASURED = ["access/gate", "measure/route-error"];
function signInBlocked({ objects, texts }) {
  const why = [];
  for (const o of objects) for (const e of Array.isArray(o.errors) ? o.errors : []) if (e?.check === "access/gate" && typeof e.message === "string") why.push(e.message);
  for (const t of texts) {
    if (NO_ACCESS.test(t.trim())) why.push(t.trim().replace(/^Error: /, ""));
    for (const m of t.matchAll(/access\/gate\b[^:\n]*:\s*([^\n]+)/g)) why.push(m[1]);
  }
  const hit = why.find((w) => SIGN_IN.test(w));
  return hit && plain(hit.split(/(?<=\.)\s/)[0]).slice(0, 200);
}

function onMeasured(h) {
  const got = answer(h.tool_response);
  const notes = readNotes(h.session_id);
  const blocked = !passed(got) && signInBlocked(got);
  const ran = got.objects.some((o) => typeof o.pass === "boolean") || got.texts.some((t) => /^(PASS|FAIL)\b/m.test(t));
  // A page that didn't load or was gated wasn't measured: a run like that doesn't count.
  const unmeasured = got.objects.some((o) => Array.isArray(o.errors) && o.errors.some((e) => UNMEASURED.includes(e?.check))) || got.texts.some((t) => UNMEASURED.some((c) => t.includes(`- ${c} `)));
  if (passed(got)) {
    notes.measuredAt = Date.now();
    notes.edited = [];
    notes.measuredSet = "";
  } else if (ran && !blocked && !unmeasured) {
    // It measured and failed: its answer lists what to fix. These changes were measured; an edit
    // after this is a new change set.
    notes.measuredAt = Date.now();
    notes.measuredSet = changeSet(notes.edited, notes.editedAt);
  }
  if (blocked) {
    notes.blockedAt = Date.now();
    notes.blockedWhy = blocked;
  } else if (ran) {
    // It got in and measured: whatever an earlier run said about signing in no longer holds.
    notes.blockedAt = 0;
    delete notes.blockedWhy;
  }
  writeNotes(h.session_id, notes);
}

// A Bash command starts and ends: the window in which a file it changed was changed.
function onBashStart(h) {
  const notes = readNotes(h.session_id);
  notes.bash[String(h.tool_use_id ?? Date.now())] = Date.now();
  writeNotes(h.session_id, notes);
}
function onBashEnd(h) {
  const notes = readNotes(h.session_id);
  const id = String(h.tool_use_id ?? "");
  const now = Date.now();
  // Its start unseen (an older plugin when it began): the window is the moment it ended.
  const start = notes.bash[id] ?? now;
  delete notes.bash[id];
  // A start whose end never came (the session was killed) stops counting after a while.
  for (const [k, at] of Object.entries(notes.bash)) if (at < now - 6 * 3600 * 1000) delete notes.bash[k];
  notes.bashRuns = [...(notes.bashRuns ?? []), [start, now]].slice(-200);
  writeNotes(h.session_id, notes);
}

async function onStop(h) {
  const notes = readNotes(h.session_id);
  const from = notes.base?.at;
  const changes = notes.base ? changedSince(notes.base, from ? bashWindows(notes, from) : undefined) : [];
  noteChanges(notes, changes.filter((c) => inSession(c.file, h.cwd)));

  const reasons = [];
  // Already continuing because of this hook: note what changed, ask nothing.
  if (!h.stop_hook_active) {
    // What changed without the edit hook seeing it as it is now.
    const unseen = changes.filter((c) => !MEASURE_ONLY.test(c.rel) && notes.checked[c.file] !== c.now).slice(0, MAX_FILES);
    const errors = unseen.length ? await checkCode({ root: notes.base.root, files: unseen.map((c) => c.file) }) : undefined;
    if (errors) for (const c of unseen) notes.checked[c.file] = c.now;
    if (errors?.length) {
      const lines = errors.slice(0, MAX_ERRORS).map((e) => `- ${e.check} ${plain(e.file)} line ${e.line}: ${e.message}${e.fix ? ` Fix: ${e.fix}` : ""}`);
      const more = errors.length > MAX_ERRORS ? `\n…and ${errors.length - MAX_ERRORS} more: call check_code on the files to see them.` : "";
      reasons.push(`Eyemark found ${plural(errors.length, "error")} in files changed this turn (check_code):\n${lines.join("\n")}${more}\nFix ${errors.length === 1 ? "it" : "them"}.`);
    }
    // Changed since measure passed, and since we last asked: asked once and nothing edited since
    // says nothing.
    // Once per change set: the same files with the same content, asked about or measured, aren't
    // asked about again however their times moved (a checkout, a stash, a formatter).
    const set = notes.edited.length ? changeSet(notes.edited, notes.editedAt) : "";
    if (set && set !== notes.askedSet && set !== notes.measuredSet && notes.editedAt > Math.max(notes.measuredAt, notes.askedAt)) {
      if (notes.blockedAt > notes.askedAt) {
        // measure ran since we last asked and couldn't sign in: asking again would change nothing.
        // Said once a session; until a run gets in, no more asking.
        if (!notes.blockedToldAt) {
          notes.blockedToldAt = Date.now();
          reasons.push(`Eyemark: measure can't sign in on this server: run \`eyemark login\` once (saves a session for \`$EYEMARK_STORAGE_STATE\`), or say in one line at the end that it didn't run.${notes.blockedWhy ? ` (${notes.blockedWhy})` : ""}`);
        }
      } else {
        notes.askedAt = Date.now();
        notes.askedSet = set;
        const from = real(h.cwd || process.cwd());
        const names = notes.edited.slice(-5).map((f) => plain(path.relative(from, f) || f));
        reasons.push(`Eyemark: UI files changed (${names.join(", ")}${notes.edited.length > 5 ? ", …" : ""}) and measure hasn't run on them. Before saying the work is done: make sure the dev server is running (start it in the background if it isn't), call measure on it with the routes these files touch, and fix every error it reports. If the dev server can't start, say why measure didn't run. Asked once for these changes.`);
      }
    }
  }

  // What was seen is seen: what follows is compared with now.
  if (notes.base) {
    const next = snapshot(notes.base.root);
    notes.base = next && { ...next, at: Date.now() };
  }
  notes.bashRuns = [];
  notes.open = reasons.length > 0;
  writeNotes(h.session_id, notes);
  if (reasons.length) say({ decision: "block", reason: reasons.join("\n\n") });
}

try {
  const h = await input();
  const on = { prompt: onPrompt, screen: onScreen, discovered: onDiscovered, edit: onEdit, "bash-start": onBashStart, "bash-end": onBashEnd, measured: onMeasured, stop: onStop }[process.argv[2]];
  if (on && ownFolder(RUN_DIR) && ownFolder(NOTES)) await on(h);
} catch {
  // Never in the agent's way.
}
