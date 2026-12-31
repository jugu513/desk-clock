# 桌面时钟

放在桌面上的时钟挂件，带计时器和番茄钟。Windows 绿色 exe，双击直接用，不用安装。不联网也能用。

![桌面时钟挂件](docs/screenshots/clock.png)

![计时器](docs/screenshots/timer.png) ![番茄钟](docs/screenshots/pomodoro.png)

![设置](docs/screenshots/settings.png)

## 下载

| 版本 | 文件 | 怎么用 |
|---|---|---|
| 最新版 | [DeskClock_0.1.0_win64_portable.zip](https://github.com/jugu513/desk-clock/releases/latest/download/DeskClock_0.1.0_win64_portable.zip) | 解压，双击 `DeskClock.exe` |

也可以到 [Releases](https://github.com/jugu513/desk-clock/releases) 页面下载，`SHA256SUMS.txt` 里有校验值。

系统要求：Windows 10 / 11。Win11 自带 WebView2，Win10 多数已有；缺失时会提示安装。

## 功能

- 桌面时钟挂件：无边框、透明、置顶、可拖动，记住位置和宽度，多屏与高 DPI 下不跑偏
- 时间 24 / 12 小时，可显示秒、日期、星期、农历；三种样式（卡片 / 简洁数字 / 极简），七种配色（暖纸、米白、暖黄、浅粉、雾蓝、薄荷、深色），透明度、字号可调
- 计时器：时 / 分 / 秒设定，1 / 3 / 5 / 10 / 25 分钟预设，开始 / 暂停 / 继续 / 重置，结束弹系统通知并响提示音
- 番茄钟：默认工作 25 分钟、休息 5 分钟、4 轮，时长和轮数可在设置里改；工作与休息自动切换，切换时通知加提示音，显示当前轮次与剩余时间；可给当前任务命名
- 断点续计：计时器和番茄钟的进度写进 `session.json`，关掉程序再打开，没到点的继续走，已经到点的按结束处理并补通知
- 番茄统计：每天完成的轮数和专注分钟记在 `stats.json`，设置 → 计时 里看今日数据和最近 7 天柱状图，可清空
- 提示音：音量 0-100 可调，可选自定义音频文件（mp3 / wav / ogg / m4a / aac / flac，单个不超过 5 MB）；勿扰时段内只弹通知不响铃，支持跨午夜
- 世界时钟与倒数日：时钟模式下按 IANA 时区显示各地时间，显示距目标日期的天数（0 为今天，过期显示已过天数）
- AI 智能增强：在 设置 → AI 智能增强 用自然语言设置计时器、番茄钟、世界时钟、倒数日或切换模式；AI 智能增强先生成 DSL 计划并复核授权，确认后执行。三档模式：快速（一轮完成）、标准（生成后复核一轮，默认）、精准（多轮复核直到通过）；默认用内置免费模型（讯飞星火 lite），和北风、微信读书个人版共用同一套配置，也可换成自己的 OpenAI 兼容接口；纯文本，不读图片
- 托盘菜单和全局热键：显示 / 隐藏挂件、切换模式、开始 / 暂停、设置、退出
- 开机自启、每日自动备份（保留最近 10 份）、导出 / 导入 zip、数据目录可改、占用统计、清理 WebView 缓存
- 关于页：版本、更新日志、检查更新、收款码、其他作品

## 怎么用

1. 解压后双击 `DeskClock.exe`，桌面上出现时钟挂件。鼠标移上去，右上角出现小按钮：时钟、计时器、番茄钟、设置、隐藏。
2. 拖动挂件任意空白处可以换位置；拖边缘可以改宽度。位置会自动记住。
3. 切到计时器：点预设或填时 / 分 / 秒后点「设定」，再点「开始」。
4. 切到番茄钟：点「开始」进入工作，结束后自动切到休息，休息结束自动进下一轮；「跳过」直接进下一阶段，「重置」回到第 1 轮。时间下方的输入框可以填当前任务，会显示在状态行里；再下面一行是今天的完成轮数和专注分钟。
5. 托盘图标右键：显示 / 隐藏挂件、切换模式、开始 / 暂停、设置、退出。左键单击切换显示 / 隐藏。
6. 默认热键：`Ctrl+Alt+T` 显示 / 隐藏挂件，`Ctrl+Alt+P` 开始 / 暂停番茄钟。可在 设置 → 通用 里改。
7. 设置 → 外观 可以改样式、配色、透明度、字号、24 / 12 小时制、是否显示秒 / 日期 / 星期 / 农历，也可以增删世界时钟（填显示名和 IANA 时区，如 `Asia/Tokyo`，最多 8 个）、设置倒数日（名称 + 日期）。
8. 设置 → 计时 可以改番茄钟时长、轮数、当前任务、通知、提示音、音量、自定义提示音文件、勿扰时段，以及查看和清空番茄统计。
9. 关掉程序时没跑完的计时 / 番茄会记在 `session.json`，下次打开接着走；番茄钟关闭期间到点，打开时会补一条通知并记一次统计。
10. 设置 → AI 智能增强：打开开关，选快速 / 标准 / 精准，点「保存 AI 智能增强设置」；在「智能指令」里输入需求，点「生成计划」查看 DSL 计划和复核结果，确认无误后点「确认执行」。

## 数据在哪里

默认在 `C:\Users\<用户名>\AppData\Roaming\桌面时钟\`：

```text
桌面时钟\
  settings.json     所有设置、挂件位置（含 AI 智能增强配置）
  session.json      未完成的计时 / 番茄进度
  stats.json        每天的番茄轮数和专注分钟
  backups\          每日自动备份 zip，保留最近 10 份
  logs\             启动日志
```

- 数据只在本机，不上传，断网可用。只有关于页点「检查更新」会请求 GitHub Releases API，以及使用 AI 智能增强时把指令和当前状态摘要发给 AI 接口（默认内置星火，可在 设置 → AI 智能增强 换成自己的）；失败不影响其他功能。
- AI 密钥只存在本机 `settings.json`，备份和导出时不会带上密钥；AI 智能增强只做纯文本对话，不读图片。
- 设置里可以改数据文件夹；把文件夹放进网盘就是同步。
- 自定义提示音只存文件路径，不复制音频文件；原文件删了或移走会退回默认提示音。
- 设置 → 数据 可以立即备份、清理旧备份、清理 WebView 缓存、导出全部、导入 zip、看各目录占用。
- 卸载：设置 → 数据 → 卸载桌面时钟，会删除快捷方式和程序本体，再询问是否删除数据。

## 常见问题

见 [docs/FAQ.md](docs/FAQ.md)。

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
