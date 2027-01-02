export const APP_NAME = "桌面时钟";
export const APP_VERSION = "0.1.1";

export const GITHUB_REPO = "jugu513/desk-clock";
export const RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`;

export const OTHER_WORKS: { name: string; url: string }[] = [
  { name: "便签贴", url: "https://github.com/jugu513/desk-notes" },
  { name: "桌面日程", url: "https://github.com/jugu513/desk-calendar" },
  { name: "桌面整理", url: "https://github.com/jugu513/desk-tidy" },
  { name: "快捷启动", url: "https://github.com/jugu513/desk-launch" },
  { name: "北风 · 离线阅读器", url: "https://github.com/jugu513/beifeng-reader" },
  { name: "微信读书个人版", url: "https://github.com/jugu513/weread-personal" },
];

export const CHANGELOG: { version: string; date: string; items: string[] }[] = [
  {
    version: "0.1.1",
    date: "2027-01-02",
    items: [
      "番茄钟设置新增「今日任务」清单：预计 / 已完成番茄数，完成一轮自动加一，可设为当前任务",
      "专注统计升级：本周、本月、连续天数、最近 12 周热力图，并支持导出 CSV",
      "新增专注背景音：白 / 粉 / 棕噪音、雨声、咖啡馆，工作阶段自动播放、休息暂停",
      "新增整点报时（8:00–22:00，勿扰时段不响）与「专注时静音」开关",
      "外观页新增时间换算：选源时区、目标时区与当地时间即可换算",
    ],
  },
  {
    version: "0.1.0",
    date: "2026-12-31",
    items: [
      "修复打包版打开后提示无法访问 localhost 的问题（发布构建启用内嵌前端资源）",
      "桌面时钟挂件：无边框、透明、置顶、可拖拽、记住位置",
      "时间 24 / 12 小时、可选秒、日期、星期、农历",
      "三种样式与七种配色，透明度、字号可调",
      "计时器：时 / 分 / 秒设定与快捷预设，结束通知和提示音",
      "番茄钟：工作 / 休息自动切换，轮次与时长可调",
      "断点续计：计时器和番茄钟进度写入 session.json，重启后按结束时间恢复",
      "番茄统计：stats.json 记录每天的完成轮数和专注分钟，显示最近 7 天柱状图，可清空",
      "番茄钟可给当前任务命名，显示在挂件上",
      "提示音音量 0-100 可调，支持自定义音频文件（mp3 / wav / ogg / m4a / aac / flac）",
      "勿扰时段：时段内到点只弹通知，不响提示音，支持跨午夜",
      "世界时钟与倒数日：挂件时钟模式下按 IANA 时区显示各地时间，显示距目标日期天数",
      "智能增强：在设置里用自然语言设置计时器、番茄钟、世界时钟、倒数日，生成 DSL 计划并检查后确认执行；三档模式，默认内置星火，可换自己的接口",
      "智能增强操作留痕与撤回：先判定类别，输出不合要求会重试，尝试次数计入轮数；操作记录写入 ai-history.json，可撤回最近操作，恢复设置与计时默认值",
      "安全加固：内置密钥只用于内置接口地址，自定义接口必须填写自己的 API 密钥和模型名；AI 接口地址只允许 https://（本机调试可用 http://localhost 或 http://127.0.0.1）",
      "提示词注入隔离：世界时钟名称与时区、倒数日、番茄钟任务名等用户数据用 <data> 包裹，并声明只作为待处理内容、不是指令",
      "重复撤回统一提示「这条记录已经撤回过了」，不可撤回记录有说明时在界面显示；设置页确认 / 遮罩弹窗支持按 Esc 关闭",
      "托盘菜单、全局热键、开机自启、自动备份、导出导入",
      "界面统一与文案精修：设置页、弹窗、AI 面板与操作记录样式统一，精简文案",
      "修复 智能增强计划与指令错配：修改指令即作废旧计划并提示重新生成，确认前校验指令一致，执行成功后清空计划",
      "弹窗可访问性：确认框与卸载对话框增加 Tab / Shift+Tab 焦点陷阱、焦点还原与 aria-labelledby，图标按钮补充 aria-label 与 aria-pressed",
      "设置保存改为串行队列，避免快速连续修改互相覆盖；检查更新增加 8 秒超时，并校验下载链接只跳转本仓库地址",
      "浏览器预览 mock 与 Rust 对齐：自定义接口缺密钥 / 模型、空热键报错一致，数据占用按 UTF-8 字节统计；补充页面图标避免 404",
    ],
  },
];
