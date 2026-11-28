# Eyemark for Claude Code

A senior designer in your coding agent.

- **Before a new screen or a redesign**, when the agent is about to create a page or route file, or rewrite most of one, and no discovery has run this session, it's stopped once and asked for a short brief first (the `discovery` skill): where the screen lives and how it's built are the decisions that cost most to change later, and a screen that exists isn't one someone necessarily made. It answers what it can from the repository and asks you at most two questions. Small changes to screens that exist are never stopped; asking for a redesign in your message gets it a reminder.
- **After an edit to a UI file**, Eyemark's code checks run on that file and their errors go straight back to the agent: focus styles, field sizes, labels, transitions, icon buttons, copy.
- **Before the agent says it's done**, it's asked once to measure the pages it changed on your dev server, in a real browser at desktop and phone width. In a git repository, UI files it changed with shell commands are found and checked then too.
- **The skills:** `discovery` before building, `critique` after, `fix`, and `research`. `ideas` builds two or three directions for an open call in your running page, behind a small switcher only you see in development, and removes it all once you pick one. `design` holds a guide for each kind of part people build, starting with forms, and `data-views` covers tables and lists of records. When the agent edits a file that holds a form or a table, the hook names the right one once, so you don't need to know they exist.
- **When Eyemark misses something** you can see on a screen, `/eyemark:missed` and what you saw, in your words. It adds where on the screen, shows you what it will send, and sends it to the Eyemark team.

Your code and your dev server stay on your machine.

## Install

In Claude Code:

```
/plugin marketplace add eyemark/plugins
/plugin install eyemark@eyemark
```

Then enter your Eyemark token, if Claude Code didn't ask for it during the install:

```
/plugin configure eyemark@eyemark
```

It's kept in your system's credential store. Restart Claude Code once it's set. Needs Node 22 or later.

Nothing in the plugin list says the token is missing. Without it, the local server (`measure`) and the skills still load; the principles, `plan_feature` and reviews appear once it's set.

In the Claude desktop app: Settings, then Plugins. Scroll past the connectors to Other plugins, open Eyemark, open its Settings tab, paste the token in Eyemark token, and save. It's kept on that computer and used by new sessions there, not SSH, WSL or cloud ones, so start a new session after.

From a shell, without the token showing: `read -rs T && printf '{"token":"%s"}' "$T" | claude plugin configure eyemark@eyemark --values-stdin; unset T`

Plugins from this marketplace don't update on their own unless you turn that on: `/plugin`, then Marketplaces, eyemark, and enable auto-update. The checks themselves always come from Eyemark up to date, with nothing to install.

What the hooks don't see: shell edits outside a git repository, to files git ignores, or in a worktree the agent moved to in the middle of a turn. The code checks don't read Vue, Svelte or Astro files; `measure` covers those.

Keep your dev server running while you build: the code checks work without it, the rendered checks need it.

If you added Eyemark before with `claude mcp add eyemark …`, remove that entry (`claude mcp remove eyemark`): the plugin runs the same server.

The `code` command (`npx @eyemark/mcp code`, for a baseline or `--only`) needs no token of its own while a Claude Code session with the plugin is open: it borrows the engine from the plugin's server, and the token stays there.
