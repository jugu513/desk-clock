<div align="center">

# DeskClock

**A desktop clock widget with a timer and a pomodoro timer.**

Portable Windows exe, no installer, works offline. All data stays on your machine.

[![Latest Release](https://img.shields.io/github/v/release/jugu513/desk-clock?style=flat-square&label=Latest%20Release)](https://github.com/jugu513/desk-clock/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows-0078d4?style=flat-square)](https://github.com/jugu513/desk-clock/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-3da639?style=flat-square)](https://github.com/jugu513/desk-clock/blob/main/LICENSE)

[Download](#download) · [Features](#features) · [Screenshots](#screenshots) · [Usage](#usage) · [Data](#data) · [Tip jar](#tip-jar)

</div>

## Download

| Version | File | How |
| --- | --- | --- |
| Latest | [DeskClock_0.1.1_win64_portable.zip](https://github.com/jugu513/desk-clock/releases/latest/download/DeskClock_0.1.1_win64_portable.zip) | Unzip, double-click `DeskClock.exe` |

Also available on [Releases](https://github.com/jugu513/desk-clock/releases).

> [!TIP]
> Verify the download against `SHA256SUMS.txt`; the checksum is published with each release.

> [!NOTE]
> Requires Windows 10 / 11 with WebView2 (built into Windows 11, present on most Windows 10). Portable green build: no registry entries, just delete the shortcuts and program files to remove it.

## What's new in 0.1.1

- Focus templates: save frequent task combos, one click to load
- Daily goal: set target minutes, see today's progress in stats
- UI polish

## Features

| Scenario | Capabilities |
| --- | --- |
| Desktop clock | Borderless, transparent, always-on-top widget; draggable, remembers position and width, handles multiple monitors and high DPI; 24 / 12-hour time, optional seconds, date, weekday, lunar date; three styles and seven color schemes, adjustable opacity and font size |
| Timer | Hour / minute / second input, 1 / 3 / 5 / 10 / 25 minute presets, start / pause / resume / reset, Windows notification and sound at the end |
| Pomodoro | 25 min work / 5 min break / 4 rounds by default, configurable; automatic work / break switching, current round, remaining time and task name; save frequent task combos as focus templates; a daily goal shows today progress in the stats panel |
| Resume across restarts | Timer and pomodoro progress is written to `session.json`; unfinished runs continue after restart, finished runs notify once |
| Pomodoro stats | Completed rounds and focus minutes per day in `stats.json`; today's numbers and a 7-day bar chart in Settings → Timer; can be cleared |
| Sound and quiet hours | Volume 0-100, optional custom audio file (mp3 / wav / ogg / m4a / aac / flac, max 5 MB); quiet hours only show notifications, no sound, midnight-crossing ranges supported |
| World clocks and countdown | Show other time zones (IANA names) and days until a date in clock mode (0 = today, past dates show days elapsed) |
| Smart Enhancement | Use natural language in Settings → Smart Enhancement to set the timer, pomodoro, world clocks, countdown or switch modes; choose a category first (invalid output is retried, attempts count toward rounds), then generate and check a DSL plan (shown as 检查通过 / 需确认) before you confirm and run. Three modes: fast / standard / precise; built-in free Spark lite model by default, or your own OpenAI-compatible endpoint; custom endpoints must use https:// (local debugging may use http://localhost or http://127.0.0.1) and require your own API key and model, the built-in key is only sent to the built-in endpoint; user data is wrapped in `<data>` to prevent prompt injection; plain text only, no images |
| Action history and undo | Every confirmed run is recorded in `ai-history.json`; Settings shows the latest 10 entries with time, mode, instruction summary, message summary and status. Undo restores previous settings and timer defaults, resets timer progress, and restarts runs that were active; repeated undo reports that the entry was already undone, and non-undoable entries show their note when present |
| Tray and hotkeys | Tray menu: show / hide, switch mode, start / pause, settings, quit; default hotkeys `Ctrl+Alt+T` and `Ctrl+Alt+P`, configurable |
| Data and backup | Start with Windows, daily backup (keep 10), zip export / import, movable data folder, disk usage, clear WebView cache |
| About | Version, changelog, update check, tip jar QR codes, other projects |

## Screenshots

<div align="center">

![Clock widget](docs/screenshots/clock.png)

![Timer](docs/screenshots/timer.png) ![Pomodoro](docs/screenshots/pomodoro.png)

![Settings](docs/screenshots/settings.png)

</div>

## Usage

1. Unzip and double-click `DeskClock.exe`. Hover over the widget to reveal buttons at the top right: clock, timer, pomodoro, settings, hide.
2. Drag any empty area to move the widget; drag the edge to change width. Position is saved.
3. Timer: pick a preset or enter hours / minutes / seconds, click 设定 (set), then 开始 (start).
4. Pomodoro: click 开始 (start). Work and break switch automatically; 跳过 (skip) moves to the next phase, 重置 (reset) returns to round 1. The input under the time names the current task; the line below shows today's rounds and focus minutes.
5. Tray menu: show / hide, switch mode, start / pause, settings, quit. Left click toggles visibility.
6. Default hotkeys: `Ctrl+Alt+T` show / hide widget, `Ctrl+Alt+P` start / pause pomodoro. Change them in Settings → General.
7. Settings → Appearance: style, color, opacity, font size, 24 / 12-hour format, seconds / date / weekday / lunar toggles, world clocks (label + IANA time zone, up to 8) and countdown (label + date). Settings → Timer: pomodoro durations, rounds, current task, notifications, sound, volume, custom sound file, quiet hours, and pomodoro stats.
8. Unfinished timer / pomodoro runs are saved to `session.json` on exit and resumed on the next start. If a run ended while the app was closed, it is finished and one notification is shown on startup.
9. Settings → Smart Enhancement: toggle 启用, pick fast / standard / precise and save; type an instruction in 快捷指令, click generate plan to see the chosen category, DSL plan, check result and rounds (including category choice attempts), then confirm to run. Editing the instruction after a plan is generated invalidates the old plan, so generate again before confirming. Confirmed runs appear under action history and can be undone; repeated undo reports that the entry was already undone. Modal dialogs in Settings close with Esc and keep Tab focus inside the dialog. Custom endpoints must use https:// (local debugging may use http://localhost or http://127.0.0.1) and require your own API key and model; the built-in key is only used for the built-in endpoint. User data such as world clock names, countdown labels and the pomodoro task is wrapped in `<data>` as content, not instructions.

## Data

Default: `C:\Users\<user>\AppData\Roaming\桌面时钟\`:

```text
桌面时钟\
  settings.json     all settings and widget position (including Smart Enhancement config)
  session.json      unfinished timer / pomodoro progress
  stats.json        pomodoro rounds and focus minutes per day
  ai-history.json   AI action history and undo snapshots (max 100 entries)
  backups\          daily backup zips, keep the latest 10
  logs\             startup log
```

Nothing leaves your machine except the update check on the About page (GitHub Releases API) and Smart Enhancement requests, which send your instruction and a short state summary to the AI endpoint (built-in Spark by default, or your own). The AI key is stored only in local `settings.json` and is excluded from backups and exports; `ai-history.json` undo snapshots contain only settings and timer state, never the key. Smart Enhancement is plain text only and does not read images. An empty endpoint or the built-in endpoint uses the built-in free model; custom endpoints must use https:// (local debugging may use http://localhost or http://127.0.0.1) and require your own API key and model, and the built-in key is never sent to a custom endpoint. User data in prompts is wrapped in `<data>` and treated as content only, not instructions. Backups and exports include `ai-history.json`; importing does not overwrite existing history. Change the data folder in Settings → Data. Export / import zip, manual backup, cache cleanup and usage stats are on the same page. A custom sound keeps only the file path, not a copy; if the file is moved or deleted, the default sound is used.

## Tip jar

If it helps, you can buy me a milk tea.

<img src="assets/support-wechat.png" alt="WeChat QR" width="220"> <img src="assets/support-alipay.jpg" alt="Alipay QR" width="220">

## Other projects

- [NoteStick](https://github.com/jugu513/desk-notes): desktop sticky notes in Markdown
- [desk-calendar](https://github.com/jugu513/desk-calendar): desktop calendar widget with ICS
- [desk-tidy](https://github.com/jugu513/desk-tidy): desktop zones and archiving, undoable
- [desk-launch](https://github.com/jugu513/desk-launch): hotkey launcher
- [beifeng-reader](https://github.com/jugu513/beifeng-reader): offline ebook reader
- [weread-personal](https://github.com/jugu513/weread-personal): WeRead desktop client

## License

MIT
