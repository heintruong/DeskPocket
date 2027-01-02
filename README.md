<p align="center"><img src="assets/icon.svg" width="112" alt=""></p>

<h1 align="center">DeskPocket</h1>

<p align="center"><b>A desk for working with Claude Code.</b><br>Every task is a card on a canvas, not another scroll through one long chat.</p>

<p align="center">
  <a href="https://github.com/heintruong/DeskPocket/releases/latest"><img src="https://img.shields.io/github/v/release/heintruong/DeskPocket?color=6E77EE" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS-4573C9" alt="Windows, macOS">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="README.vi.md">Tiếng Việt</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/desk-dark.webp">
  <img src="docs/images/desk-light.webp" alt="A DeskPocket desk: a to-do list split into cards. One card is done with its file changes beside it, another is asking for permission to edit a file.">
</picture>

Each card holds its own full conversation. The documents, file changes and follow-up tasks it produces appear as cards next to it, and a small pixel character works on each one. DeskPocket runs on your own computer with the Claude Code login you already have.

> [!NOTE]
> Early version, in daily use with real Claude. The app is in Vietnamese for now; more languages are planned. The screenshots show the built-in demo.

## Quick start

For real work you need a Claude account; the demo works without one.

**Windows:** [download the latest version](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-windows-x64.zip), extract it and double-click `DeskPocket.cmd`. Nothing else to install: the app starts in the background and opens your browser, then downloads Claude Code (about 170 MB) the first time. New versions are offered on the desk, and nothing is downloaded until you agree.

**macOS (Apple silicon):** [download the latest version](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-macos-arm64.zip), open it, drag **DeskPocket** to Applications and double-click it. The first time it is blocked because the file came from the internet: open **System Settings → Privacy & Security** and choose **Open Anyway**.

**Linux (x64):** [download the latest version](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket-linux-x64.zip), extract it and run `./DeskPocket.sh`. Claude Code's sandbox also needs `bubblewrap` and `socat`, and one more step on Ubuntu: [details](docs/CAI-DAT.md#thêm-cho-linux) (in Vietnamese).

**Other machines** (Intel Macs, other ARM chips): install [Node.js](https://nodejs.org) 24 or later, [download this version](https://github.com/heintruong/DeskPocket/releases/latest/download/DeskPocket.zip), extract it and double-click `DeskPocket.command`, or run `./DeskPocket.command` in a terminal. It installs what it needs and runs in that window.

**From a terminal, with Git and Node.js 24 or later:**

```bash
git clone https://github.com/heintruong/DeskPocket.git
cd DeskPocket
node scripts/start.mjs
```

The app opens at http://localhost:5180. **Just looking?** Go to http://localhost:5180/?mock for the demo with made-up data.

> [!WARNING]
> On Windows, commands run in PowerShell with your full user rights, without a sandbox. DeskPocket only asks before commands that look dangerous (deleting data, reading private values) and runs the rest, so be careful with projects you do not know.

## Features

<table>
<tr>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/decisions-dark.webp">
  <img src="docs/images/decisions-light.webp" alt="Two cards waiting for you: a plan to approve and a question with options.">
</picture>

**You stay in control.** Permission requests, questions and plans appear on the card, showing exactly what is about to happen. DeskPocket only asks when something looks dangerous: deleting data, reading private values, writing outside the project, and editing files unless you chose to accept edits. On macOS and Linux, commands start in a sandbox. Want no questions at all? Pick "Bypass permissions" for that card.

</td>
<td width="50%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/results-dark.webp">
  <img src="docs/images/results-light.webp" alt="A finished card with the HTML page it made shown as a card beside it.">
</picture>

**Results on the desk.** Documents and HTML pages with version history, and a diff of every file a card changed. Images, PDFs, video and audio a card makes open right in the app; anything else can be shown in its folder.

</td>
</tr>
</table>

- **Work in parallel:** ask follow-ups, branch from any answer, split a list into separate cards, stop, retry. Two jobs in the same git repo? Turn on **Bản riêng** (own copy) and the second one works in its own git worktree; one click brings its changes back to your folder, uncommitted. Edits to different parts of the same file are merged; if both sides changed the same lines, nothing is touched and the card names the file.
- **Nothing gets lost:** your desk is saved and comes back when you reopen the app; closed cards can be read, searched by what was said in them, and reopened. Claude Code deletes conversations after 30 days; DeskPocket keeps those of the cards still on the desk or in the closed list ([limits](docs/CAI-DAT.md), in Vietnamese).
- **Continue any Claude Code session:** bring a session you started in the terminal or the Claude desktop app onto the desk as a card and keep asking there. The card is a copy that branches off, so the original session stays as it is.
- **A tidy desk:** gather related work into a named frame, fold it into a small pile when you don't need it, sort it by name. One button puts the whole desk in a grid, by name or by creation time, with undo. Find any card by typing a few words (`/` or `⌘/Ctrl + F`), accents optional.
- **Your project's setup:** reads `CLAUDE.md` and skills, the project's and your own (`~/.claude`), plus the skills and commands of the plugins you enabled in Claude Code (not their hooks, MCP servers or programs). It honors the `permissions.deny` rules in the project's `.claude/settings.json` and `.claude/settings.local.json` and in your own `~/.claude/settings.json`, and uses the MCP servers you installed in Claude Code. Servers declared in a project's `.mcp.json` start only after you approve them. Installed tools just work: only tools whose name says they delete something ask first.
- **Several accounts:** each tab is a separate Claude Code login with its own desk, and shows how much of that plan's limits is used and when they reset.
- **Your desk on your phone:** on a phone the desk becomes a list; start work, answer permission requests and open any card in full. Off by default, see [below](#use-it-from-your-phone).
- **Watch browser tests:** when Claude tests in your Chrome or Edge, the tab is mirrored live on a card; expand it to click and type. Off by default, needs the [extension](docs/CAI-DAT.md) in `extension/`.
- **Close the page, work goes on:** running work keeps going with no page open, and your computer notifies you when something needs you, fails or finishes (turn it on in Settings).
- **Stuck work frees itself:** 15 minutes of silence from Claude, or 60 from a running tool, and the step is interrupted so Claude can find another way; on a long run Claude is told every 30 minutes to check it is still on track.
- **Also:** `/compact`, `/clear` and `/rewind` inside a card, attachments, plan mode, system notifications, light and dark themes, and a jazz radio.

## Use it from your phone

DeskPocket opens itself inside a private, encrypted network such as [Tailscale](https://tailscale.com/download), never on plain Wi-Fi. With an HTTPS address of your own, it can also be reached there.

1. Install Tailscale on this computer and on the phone, signed in to the same account.
2. In DeskPocket, open **Cài đặt → Kết nối** (Settings → Connection) and turn on the switch.
3. Press **Thêm thiết bị** (Add device) and scan the code with the phone's camera. A code works once, for 5 minutes.

HTTPS is optional; the same page explains how to add it. Point the proxy at the port shown on that page, never at DeskPocket's main port (5180): the main port does not ask for a device key.

A public domain lets the whole internet knock on that port: only the device key and the 5-minute code stand between a stranger and running commands on your computer. Keep it behind a private network, or add a sign-in at the proxy.

On a machine with no browser, start the daemon with `--remote-https <address>` and `--pair` (prints the pairing link in the terminal at startup). `--remote-https` opens only the HTTPS way in, not an address on the private network.

> [!WARNING]
> A device you add can do everything you can do at this computer, including running commands. Add only your own devices, and remove a lost one on the same page.

## How it works

```mermaid
flowchart TB
  A["Browser<br>cards on a canvas"] <-->|localhost, or your private network if you turn it on| B["DeskPocket daemon<br>Node.js"]
  B <-->|Claude Agent SDK| C["Claude Code<br>one session per card"]
  C --> D["Your project<br>files, commands, MCP"]
  B --> E[("~/.deskpocket<br>saved desks")]
```

The interface is plain HTML, CSS and JavaScript with no build step. The daemon runs on your machine and keeps your desks there.

## Documentation

The documentation is in Vietnamese.

| Guide | What is inside |
|---|---|
| [Installation guide](docs/CAI-DAT.md) | Install, first run, updates, troubleshooting |
| [Architecture and security](docs/ARCHITECTURE.md) | System design, protocol, localhost protections |
| [UI specification](docs/UI-SPEC.md) | Card types, rules and the `desk` API |
| [Design](docs/DESIGN.md) | Layout, components, motion and wording |
| [Themes](docs/THEMES.md) · [Characters](docs/CHARACTERS.md) | Make your own look and pixel characters |

## Development

The source layout is in [README.vi.md](README.vi.md#cấu-trúc), and the working rules for contributors and agents are in [AGENTS.md](AGENTS.md). Run all checks (they never call the real Claude):

```bash
node scripts/test.mjs
```

## Music

Music by **Purrple Cat** ([purrplecat.com](https://purrplecat.com)), streamed unmodified from [jazzplaylist.com](https://jazzplaylist.com/jazz-playlists/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This repository contains no music files.
