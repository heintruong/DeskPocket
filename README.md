# DeskPocket

English · [Tiếng Việt](README.vi.md)

A desk for working with Claude Code. Instead of one long chat, **every task is a card on a canvas**: it holds its own full conversation, and the documents, file changes and follow-up tasks it produces appear as cards next to it. A small pixel character works on each card.

DeskPocket runs on your own computer and uses the Claude Code login you already have. It works with the instructions and tools of whichever project you open.

> **Status:** early version, in daily use with real Claude. The app is in Vietnamese for now; more languages are planned.

## What it does

- **Cards:** ask follow-ups, branch from any answer, split a list into separate cards, stop, retry. Your desk is saved and comes back when you reopen the app; closed cards can be reopened.
- **You stay in control:** permission requests, questions and plans appear on the card, showing exactly what is about to happen.
- **Results on the desk:** documents and HTML pages with version history, and a diff of every file a card changed.
- **Your project's setup:** reads `CLAUDE.md` and project skills, and uses the MCP servers you installed in Claude Code. Servers declared in a project's `.mcp.json` start only after you approve them.
- **Several accounts:** each tab is a separate Claude Code login with its own desk.
- **Also:** attachments, plan mode, system notifications, light and dark themes, and a jazz radio.

## Try it

You need [Node.js](https://nodejs.org) 24 or later. For real work you also need a Claude account; the demo works without one.

**Windows:** download the [latest version](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket.zip), extract it and double-click `DeskPocket.cmd`. It installs what it needs, starts the app and opens your browser. When a new version is released, it asks whether to update the next time you open it.

**macOS, or from a terminal:**

```bash
git clone https://github.com/heintruong/DeskPocket.git
cd DeskPocket
node scripts/start.mjs
```

The app opens at http://localhost:5180. For the demo with made-up data, go to http://localhost:5180/?mock.

**Before you approve a command on Windows:** commands run in PowerShell with your full user rights, without a sandbox. DeskPocket asks before running anything that is not read-only, so read the request carefully in projects you do not know.

## Documentation

The documentation is in Vietnamese: [installation guide](docs/CAI-DAT.md), [architecture and security](docs/ARCHITECTURE.md), [UI specification](docs/UI-SPEC.md), [design](docs/DESIGN.md), [themes](docs/THEMES.md), [characters](docs/CHARACTERS.md). The source layout is in [README.vi.md](README.vi.md#cấu-trúc), and the working rules for contributors and agents are in [AGENTS.md](AGENTS.md).

Run all checks (they never call the real Claude):

```bash
node scripts/test.mjs
```

## Music

Music by **Purrple Cat** ([purrplecat.com](https://purrplecat.com)), streamed unmodified from [jazzplaylist.com](https://jazzplaylist.com/jazz-playlists/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This repository contains no music files.
