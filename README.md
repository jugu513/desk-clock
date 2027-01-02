<div align="center">

# 桌面时钟

**放在桌面上的时钟挂件，带计时器和番茄钟。**

Windows 绿色 exe，双击直接用，不用安装。不联网也能用，所有数据只保存在本机。

[![Latest Release](https://img.shields.io/github/v/release/jugu513/desk-clock?style=flat-square&label=Latest%20Release)](https://github.com/jugu513/desk-clock/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows-0078d4?style=flat-square)](https://github.com/jugu513/desk-clock/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-3da639?style=flat-square)](https://github.com/jugu513/desk-clock/blob/main/LICENSE)

[下载](#下载) · [功能](#功能) · [界面预览](#界面预览) · [怎么用](#怎么用) · [数据在哪里](#数据在哪里) · [常见问题](#常见问题) · [求打赏](#求打赏)

</div>

## 下载

| 版本 | 文件 | 怎么用 |
| --- | --- | --- |
| 最新版 | [DeskClock_0.1.1_win64_portable.zip](https://github.com/jugu513/desk-clock/releases/latest/download/DeskClock_0.1.1_win64_portable.zip) | 解压，双击 `DeskClock.exe` |

也可以到 [Releases](https://github.com/jugu513/desk-clock/releases) 页面下载历史版本。

> [!TIP]
> 下载后可以对照 `SHA256SUMS.txt` 校验文件是否完整；校验值也随每个 Release 一起发布。

> [!NOTE]
> 系统要求：Windows 10 / 11。Win11 自带 WebView2，Win10 多数已有；缺失时会提示安装。程序本体是绿色版，不写注册表，卸载时删除快捷方式和程序文件即可。

## 0.1.1 更新了什么

- 专注模板：常用任务组合存成模板，专注时一键带入
- 每日目标：设目标分钟数，统计面板显示今日进度
- 界面细节打磨

## 功能

| 场景 | 核心能力 |
| --- | --- |
| 桌面时钟 | 无边框、透明、置顶、可拖拽，记住位置和宽度，多屏与高 DPI 下不跑偏；24 / 12 小时制，可显示秒、日期、星期、农历；三种样式与七种配色，透明度和字号可调 |
| 计时器 | 时 / 分 / 秒设定，1 / 3 / 5 / 10 / 25 分钟快捷预设，开始 / 暂停 / 继续 / 重置，结束弹系统通知并响提示音 |
| 番茄钟 | 默认工作 25 分钟、休息 5 分钟、4 轮，时长和轮数可在设置里改；工作与休息自动切换，显示当前轮次、剩余时间和当前任务 |；常用任务组合可存成专注模板，一键带入；设了每日目标后统计面板显示今日进度条
| 断点续计 | 计时器和番茄钟进度写入 `session.json`，关掉程序再打开，没到点的继续走，已经到点的按结束处理并补通知 |
| 番茄统计 | 每天完成的轮数和专注分钟记在 `stats.json`，设置 → 计时 里看今日数据和最近 7 天柱状图，可清空 |
| 提示音与勿扰 | 音量 0-100 可调，可选自定义音频文件（mp3 / wav / ogg / m4a / aac / flac，单个不超过 5 MB）；勿扰时段内只弹通知不响铃，支持跨午夜 |
| 世界时钟与倒数日 | 时钟模式下按 IANA 时区显示各地时间，显示距目标日期的天数（0 为今天，过期显示已过天数） |
| 智能增强 | 在 设置 → 智能增强 用自然语言设置计时器、番茄钟、世界时钟、倒数日或切换模式；先判定类别（输出不合要求会重试，尝试次数计入轮数），再生成 DSL 计划并检查（显示「检查通过」或「需确认」），确认后执行。三档模式：快速 / 标准 / 精准；默认内置免费星火 lite，可换成自己的 OpenAI 兼容接口；自定义接口必须填写自己的 API 密钥和模型名，接口地址只允许 https://（本机调试可用 http://localhost 或 http://127.0.0.1），内置密钥只用于内置接口；用户数据用 `<data>` 包裹隔离，防止提示词注入；纯文本，不读图片 |
| 操作留痕与撤回 | 每次确认执行都会留痕，操作记录写入 `ai-history.json`，设置页显示最近 10 条时间、模式、指令摘要、消息摘要和状态；支持撤回，恢复执行前的设置和计时默认值，并重置计时进度；重复撤回提示已经撤回过了，不可撤回记录有说明时也会显示 |
| 托盘与热键 | 托盘菜单显示 / 隐藏挂件、切换模式、开始 / 暂停、设置、退出；默认热键 `Ctrl+Alt+T`、`Ctrl+Alt+P` 可改 |
| 数据与备份 | 开机自启、每日自动备份（保留最近 10 份）、导出 / 导入 zip、数据目录可改、占用统计、清理 WebView 缓存 |
| 关于 | 版本、更新日志、检查更新、收款码、其他作品 |

## 界面预览

<div align="center">

![桌面时钟挂件](docs/screenshots/clock.png)

![计时器](docs/screenshots/timer.png) ![番茄钟](docs/screenshots/pomodoro.png)

![设置](docs/screenshots/settings.png)

</div>

## 怎么用

1. 解压后双击 `DeskClock.exe`，桌面上出现时钟挂件。鼠标移上去，右上角出现小按钮：时钟、计时器、番茄钟、设置、隐藏。
2. 拖动挂件任意空白处可以换位置；拖边缘可以改宽度。位置会自动记住。
3. 切到计时器：点预设或填时 / 分 / 秒后点「设定」，再点「开始」。
4. 切到番茄钟：点「开始」进入工作，结束后自动切到休息，休息结束自动进下一轮；「跳过」直接进下一阶段，「重置」回到第 1 轮。时间下方的输入框可以填当前任务，再下面一行是今天的完成轮数和专注分钟。
5. 托盘图标右键：显示 / 隐藏挂件、切换模式、开始 / 暂停、设置、退出。左键单击切换显示 / 隐藏。
6. 默认热键：`Ctrl+Alt+T` 显示 / 隐藏挂件，`Ctrl+Alt+P` 开始 / 暂停番茄钟。可在 设置 → 通用 里改。
7. 设置 → 外观 可以改样式、配色、透明度、字号、24 / 12 小时制、是否显示秒 / 日期 / 星期 / 农历，也可以增删世界时钟（填显示名和 IANA 时区，如 `Asia/Tokyo`，最多 8 个）、设置倒数日（名称 + 日期）。
8. 设置 → 计时 可以改番茄钟时长、轮数、当前任务、通知、提示音、音量、自定义提示音文件、勿扰时段，以及查看和清空番茄统计。
9. 关掉程序时没跑完的计时 / 番茄会记在 `session.json`，下次打开接着走；番茄钟关闭期间到点，打开时会补一条通知并记一次统计。
10. 设置 → 智能增强：打开「启用」，选快速 / 标准 / 精准，点「保存设置」；在「快捷指令」里输入需求，点「生成计划」，会先判定类别（计时器 / 番茄钟 / 世界时钟 / 倒数日 / 切换挂件模式），再显示 DSL 计划、检查结果、类别和轮数（含类别选择尝试次数）；确认无误后点「确认执行」。生成计划后如果修改了指令，旧计划会立即作废并提示重新生成，确认执行前也会校验指令与计划一致。
11. 执行后会出现在「操作记录」里：显示时间、模式、指令摘要、消息摘要和状态（可撤回 / 已撤回）。点未撤回记录的「撤回」，会恢复执行前的设置和计时默认值；如果之前计时或番茄在运行，会重新开始并重置计时进度。同一条记录重复撤回会提示已撤回；不可撤回的记录如果有说明会显示在状态下方。设置页的确认 / 遮罩弹窗支持按 Esc 关闭，确认框内 Tab 焦点只在弹窗内循环。

## 数据在哪里

默认在 `C:\Users\<用户名>\AppData\Roaming\桌面时钟\`：

```text
桌面时钟\
  settings.json     所有设置、挂件位置（含 智能增强配置）
  session.json      未完成的计时 / 番茄进度
  stats.json        每天的番茄轮数和专注分钟
  ai-history.json   智能增强操作记录（留痕与撤回快照，最多 100 条）
  backups\          每日自动备份 zip，保留最近 10 份
  logs\             启动日志
```

- 数据只在本机，不上传，断网可用。只有关于页点「检查更新」会请求 GitHub Releases API，以及使用 智能增强时把指令和当前状态摘要发给 AI 接口（默认内置星火，可在 设置 → 智能增强 换成自己的）；失败不影响其他功能。
- AI 密钥只存在本机 `settings.json`，备份和导出时不会带上密钥；`ai-history.json` 里的撤回快照只保存设置和计时状态，不包含密钥。智能增强只做纯文本对话，不读图片。接口地址留空或填内置地址时使用内置免费模型；自定义接口地址只允许 https://（本机调试可用 http://localhost 或 http://127.0.0.1），并且必须填写自己的 API 密钥和模型名，内置密钥不会发给自定义地址。世界时钟、倒数日、番茄钟任务名等用户数据在提示词里用 `<data>` 包裹，只作为待处理内容，不是指令。
- 设置里可以改数据文件夹；把文件夹放进网盘就是同步。
- 自定义提示音只存文件路径，不复制音频文件；原文件删了或移走会退回默认提示音。
- 设置 → 数据 可以立即备份、清理旧备份、清理 WebView 缓存、导出全部、导入 zip、看各目录占用；备份和导出会包含 `ai-history.json`，导入不会破坏已有操作记录。
- 卸载：设置 → 数据 → 卸载桌面时钟，会删除快捷方式和程序文件，再询问是否删除数据。

## 常见问题

完整问答见 [docs/FAQ.md](docs/FAQ.md)。

<details>
<summary>智能增强怎么用？</summary>

在 设置 → 智能增强 打开「启用」并选择三档模式，然后在「快捷指令」里用一句话描述需求。程序会先从 5 个类别里选一个（只允许输出类别代号，不合要求会重试，尝试次数计入轮数），再生成 DSL 计划并检查；点「确认执行」后才会真正修改设置。生成计划后如果修改了指令，旧计划会作废，需要重新生成并确认。默认用内置免费星火 lite，也可换成自己的 OpenAI 兼容接口；自定义接口地址必须使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1），并填写自己的密钥和模型名。
</details>

<details>
<summary>操作记录和撤回是怎么回事？</summary>

每次确认执行都会写一条操作记录到 `ai-history.json`（最多 100 条，新的在前），设置页的「操作记录」区显示最近 10 条。点「撤回」会恢复执行前的模式、计时器默认时长、番茄钟参数、当前任务、世界时钟和倒数日，并重置计时进度；之前运行中的计时或番茄会重新开始。同一条记录重复撤回会提示已经撤回过了。
</details>

<details>
<summary>数据会上传吗？</summary>

不会。程序不联网也能用；只有关于页「检查更新」会请求 GitHub Releases API，以及使用 智能增强时把指令和当前状态摘要发给 AI 接口。
</details>

<details>
<summary>关掉程序再打开，计时还在吗？</summary>

在。计时器和番茄钟的进度写进 `session.json`，重新打开后接着走；番茄钟关闭期间到点会补通知并补记统计。
</details>

## 求打赏

如果它帮到你，可以请我喝杯奶茶。

<img src="assets/support-wechat.png" alt="微信收款码" width="220"> <img src="assets/support-alipay.jpg" alt="支付宝收款码" width="220">

## 其他作品

- [便签贴](https://github.com/jugu513/desk-notes)：桌面便签，Markdown 文件存储
- [桌面日程](https://github.com/jugu513/desk-calendar)：桌面日历挂件，支持 ICS
- [桌面整理](https://github.com/jugu513/desk-tidy)：桌面分区与归档，可撤销
- [快捷启动](https://github.com/jugu513/desk-launch)：热键唤起，搜应用和文件
- [北风](https://github.com/jugu513/beifeng-reader)：离线阅读器
- [微信读书个人版](https://github.com/jugu513/weread-personal)：微信读书桌面端

## 开发

```text
src/                前端（Vite + TypeScript），挂件与设置窗口
src-tauri/          Rust（Tauri 2）：计时引擎、存储、窗口、托盘、热键、快捷方式
docs/FAQ.md         常见问题
dev/check.mjs       自检
dev/ui-test.mjs     浏览器 mock 交互测试
dev/package.py      打便携 zip
dev/make_icons.py   生成图标
```

```bash
npm install
npm run build
node dev/check.mjs
node dev/ui-test.mjs
cargo test --manifest-path src-tauri/Cargo.toml
```

浏览器里预览界面（mock 数据，不写盘）：`npm run dev` 后打开 `http://localhost:1420/?view=widget`，设置页是 `http://localhost:1420/?view=settings`。

## 许可

MIT
