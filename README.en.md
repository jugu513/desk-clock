# DeskClock

A desktop clock widget with a timer and a pomodoro timer. Portable Windows exe, no installer, works offline.

![Clock widget](docs/screenshots/clock.png)

![Timer](docs/screenshots/timer.png) ![Pomodoro](docs/screenshots/pomodoro.png)

![Settings](docs/screenshots/settings.png)

## Download

| Version | File | How |
|---|---|---|
| Latest | [DeskClock_0.1.0_win64_portable.zip](https://github.com/jugu513/desk-clock/releases/latest/download/DeskClock_0.1.0_win64_portable.zip) | Unzip, double-click `DeskClock.exe` |

Also available on [Releases](https://github.com/jugu513/desk-clock/releases). `SHA256SUMS.txt` contains the checksum.

Requires Windows 10 / 11 with WebView2 (built into Windows 11, present on most Windows 10).

## Features

- Borderless, transparent, always-on-top clock widget; draggable, remembers position and width, handles multiple monitors and high DPI
- 24 / 12-hour time, optional seconds, date, weekday, lunar date; three styles (card / plain / minimal), seven color schemes, adjustable opacity and font size
- Timer: hour / minute / second input, 1 / 3 / 5 / 10 / 25 minute presets, start / pause / resume / reset, Windows notification and sound at the end
- Pomodoro: 25 min work / 5 min break / 4 rounds by default, configurable; switches between work and break automatically, shows current round and remaining time; name the current task
- Resume across restarts: timer and pomodoro progress is written to `session.json`; unfinished runs continue after restart, runs that already ended are finished and notify once
- Pomodoro stats: completed rounds and focus minutes per day in `stats.json`; today's numbers and a 7-day bar chart in Settings → Timer; can be cleared
- Sound: volume 0-100, optional custom audio file (mp3 / wav / ogg / m4a / aac / flac, max 5 MB); quiet hours only show notifications, no sound, midnight-crossing ranges supported
- World clocks and countdown: show other time zones (IANA names) and days until a date in clock mode (0 = today, past dates show days elapsed)
- AI 智能增强: use natural language in Settings → AI 智能增强 to set the timer, pomodoro, world clocks, countdown or switch modes; it produces a DSL plan, reviews and authorizes it, and runs only after you confirm. Three modes: fast (one round), standard (one review round, default), precise (multi-round review until approved). Defaults to the built-in Spark lite model (shared config with Beifeng and WeRead Personal) and can use your own OpenAI-compatible endpoint; plain text only, no images
- Tray menu and global hotkeys: show / hide widget, switch mode, start / pause, settings, quit
- Start with Windows, daily backup (keep 10), zip export / import, movable data folder, disk usage, clear WebView cache
- About page: version, changelog, update check, tip jar QR codes, other projects

## Usage

1. Unzip and double-click `DeskClock.exe`. Hover over the widget to reveal buttons at the top right: clock, timer, pomodoro, settings, hide.
2. Drag any empty area to move the widget; drag the edge to change width. Position is saved.
3. Timer: pick a preset or enter hours / minutes / seconds, click 设定 (set), then 开始 (start).
4. Pomodoro: click 开始 (start). Work and break switch automatically; 跳过 (skip) moves to the next phase, 重置 (reset) returns to round 1. The input under the time names the current task; the line below shows today's rounds and focus minutes.
5. Tray menu: show / hide, switch mode, start / pause, settings, quit. Left click toggles visibility.
6. Default hotkeys: `Ctrl+Alt+T` show / hide widget, `Ctrl+Alt+P` start / pause pomodoro. Change them in Settings → General.
7. Settings → Appearance: style, color, opacity, font size, 24 / 12-hour format, seconds / date / weekday / lunar toggles, world clocks (label + IANA time zone, up to 8) and countdown (label + date). Settings → Timer: pomodoro durations, rounds, current task, notifications, sound, volume, custom sound file, quiet hours, and pomodoro stats.
8. Unfinished timer / pomodoro runs are saved to `session.json` on exit and resumed on the next start. If a run ended while the app was closed, it is finished and one notification is shown on startup.
9. Settings → AI 智能增强: toggle it on, pick fast / standard / precise and save; type an instruction in the smart command box, click generate plan to see the DSL plan and review, then confirm to run.

## Data

Default: `C:\Users\<user>\AppData\Roaming\桌面时钟\`:

```text
桌面时钟\
  settings.json     all settings and widget position (including AI 智能增强 config)
  session.json      unfinished timer / pomodoro progress
  stats.json        pomodoro rounds and focus minutes per day
  backups\          daily backup zips, keep the latest 10
  logs\             startup log
```

Nothing leaves your machine except the update check on the About page (GitHub Releases API) and AI 智能增强 requests, which send your instruction and a short state summary to the AI endpoint (built-in Spark by default, or your own). The AI key is stored only in local `settings.json` and is excluded from backups and exports; AI 智能增强 is plain text only and does not read images. Change the data folder in Settings → Data. Export / import zip, manual backup, cache cleanup and usage stats are on the same page. A custom sound keeps only the file path, not a copy; if the file is moved or deleted, the default sound is used.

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
