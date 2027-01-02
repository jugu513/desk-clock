#!/usr/bin/env node
// 自检：版本一致、文件齐全、文档口径。零依赖，离线可跑。
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
const ok = (msg) => console.log(`  ok  ${msg}`);
const bad = (msg) => {
  failed++;
  console.error(`FAIL  ${msg}`);
};
const check = (cond, msg) => (cond ? ok(msg) : bad(msg));

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

// 版本号一致
const pkg = JSON.parse(read("package.json"));
const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
const cargo = read("src-tauri/Cargo.toml");
const cargoVer = (cargo.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
const configVer = (read("src/config.ts").match(/APP_VERSION\s*=\s*"([^"]+)"/) || [])[1];
check(pkg.version === conf.version && conf.version === cargoVer && cargoVer === configVer, `版本号一致 ${pkg.version}`);

// 身份
check(pkg.name === "desk-clock", "包名 desk-clock");
check(conf.identifier === "com.deskclock.app", "identifier 固定");
check(conf.bundle.active === false, "bundle.active = false（绿色 exe）");
check(conf.productName === "桌面时钟", "productName 桌面时钟");
check(read("src/config.ts").includes('GITHUB_REPO = "jugu513/desk-clock"'), "GITHUB_REPO 固定");
check(read("src-tauri/Cargo.toml").includes('name = "DeskClock"'), "exe 名 DeskClock");

// 必备文件
const files = [
  "index.html",
  "src/main.ts",
  "src/widget.ts",
  "src/settings.ts",
  "src/mock.ts",
  "src/lunar.ts",
  "src/sound.ts",
  "src/quiet.ts",
  "src/extra.ts",
  "src-tauri/src/lib.rs",
  "src-tauri/src/ai.rs",
  "src-tauri/src/dsl.rs",
  "src-tauri/src/timer.rs",
  "src-tauri/src/store.rs",
  "src-tauri/src/stats.rs",
  "src-tauri/src/windows.rs",
  "src-tauri/src/tray.rs",
  "src-tauri/src/install.rs",
  "src-tauri/tauri.conf.json",
  "src-tauri/capabilities/default.json",
  "src-tauri/icons/32x32.png",
  "src-tauri/icons/128x128.png",
  "src-tauri/icons/128x128@2x.png",
  "src-tauri/icons/256x256.png",
  "src-tauri/icons/512x512.png",
  "src-tauri/icons/icon.ico",
  "src-tauri/icons/icon.png",
  "README.md",
  "README.en.md",
  "LICENSE",
  "docs/FAQ.md",
  "docs/screenshots/clock.png",
  "docs/screenshots/timer.png",
  "docs/screenshots/pomodoro.png",
  "docs/screenshots/settings.png",
  "assets/support-wechat.png",
  "assets/support-alipay.jpg",
  "THIRD-PARTY-NOTICES.md",
  "dev/make_icons.py",
  "dev/package.py",
  "dev/ui-test.mjs",
];
for (const f of files) check(existsSync(join(root, f)) && statSync(join(root, f)).size > 0, `文件存在 ${f}`);

// README 结构
const readme = read("README.md");
for (const h of ["## 下载", "## 功能", "## 怎么用", "## 数据在哪里", "## 求打赏", "## 许可"]) {
  check(readme.includes(h), `README 有 ${h}`);
}
const readmeEn = read("README.en.md");
for (const h of ["## Download", "## Features", "## Usage", "## Data", "## Tip jar", "## License"]) {
  check(readmeEn.includes(h), `README.en 有 ${h}`);
}

// 下载链接与版本一致
const zipName = `DeskClock_${pkg.version}_win64_portable.zip`;
check(readme.includes(zipName), `README 有 ${zipName}`);
check(readme.includes(`https://github.com/jugu513/desk-clock/releases/latest/download/${zipName}`), "README 下载链接");
check(read("dev/package.py").includes("DeskClock_{version}_win64_portable.zip"), "打包脚本 zip 名");
check(read("dev/package.py").includes('top = "桌面时钟"'), "打包脚本顶层目录 桌面时钟");

// 求打赏文案只出现固定两句
check(readme.includes("如果它帮到你，可以请我喝杯奶茶。"), "README 打赏文案");
check(readmeEn.includes("If it helps, you can buy me a milk tea."), "README.en 打赏文案");
check(readme.includes("support-wechat.png") && readme.includes("support-alipay.jpg"), "README 两张收款码");
check(!/支持作者|赞助|捐赠/.test(readme), "README 不出现「支持作者 / 赞助 / 捐赠」");

// 对外文档不提程序副本
for (const f of ["README.md", "README.en.md", "docs/FAQ.md"]) {
  const t = read(f);
  check(!/程序副本|备份程序本体|LOCALAPPDATA.*Programs|Programs\\桌面时钟|Programs\/桌面时钟|copy of the program/i.test(t), `${f} 不提程序副本`);
}

// AI 智能增强：内置星火免费模型，纯文本；文档写明用法与限制
check(readme.includes("AI 智能增强") && readme.includes("星火"), "README 写明 AI 智能增强");
check(readmeEn.includes("AI 智能增强"), "README.en 写明 AI 智能增强");
check(read("docs/FAQ.md").includes("AI 智能增强"), "FAQ 有 AI 智能增强说明");
const aiRs = read("src-tauri/src/ai.rs");
check(aiRs.includes("https://spark-api-open.xf-yun.com/v1"), "AI 智能增强内置接口是星火");
check(aiRs.includes("BUILTIN_KEY_BYTES"), "AI 智能增强内置密钥存在");
check(read("src-tauri/src/dsl.rs").includes("parse_plan"), "dsl.rs 有 parse_plan");

// 本轮安全与交互修复
const cmdRs = read("src-tauri/src/commands.rs");
const storeRs = read("src-tauri/src/store.rs");
const mockTs = read("src/mock.ts");
const settingsTs = read("src/settings.ts");
check(aiRs.includes("is_builtin") && aiRs.includes("wrap_data"), "ai.rs 有内置接口判定与数据隔离");
check(aiRs.includes("自定义接口地址时必须填写自己的 API 密钥"), "内置密钥只用于内置接口");
check(aiRs.includes("自定义接口地址时请填写模型名"), "自定义接口要求填写模型名");
check(aiRs.includes("为了安全，AI 智能增强接口地址请使用 https://"), "ai.rs 有接口地址安全提示");
check(storeRs.includes("valid_base_url"), "store.rs 校验 AI 接口地址协议");
check(mockTs.includes("为了安全，AI 智能增强接口地址请使用 https://"), "mock 同步 AI 接口协议校验");
check(settingsTs.includes("为了安全，AI 智能增强接口地址请使用 https://"), "settings 保存前校验 AI 接口协议");
check(cmdRs.includes("wrap_data") && cmdRs.includes("以下 <data> 内是用户数据"), "commands.rs 用 wrap_data 隔离用户数据");
check(cmdRs.includes("plan.rounds += choose_rounds"), "类别选择尝试次数计入轮数");
check(read("src/ui.ts").includes("Escape") && settingsTs.includes("Escape"), "设置页模态支持 Esc 关闭");
check(readme.includes("http://localhost 或 http://127.0.0.1"), "README 写明本机 http 调试限制");
check(readmeEn.includes("http://localhost or http://127.0.0.1"), "README.en 写明本机 http 调试限制");
check(read("docs/FAQ.md").includes("<data>") && read("docs/FAQ.md").includes("已经撤回过了"), "FAQ 写明提示词隔离与重复撤回");

// 操作留痕与撤回、类别选项轮询
check(aiRs.includes("choose_with") && aiRs.includes("run_choose"), "ai.rs 有 choose_with / run_choose");
check(aiRs.includes("plan_with_validate") && aiRs.includes("run_plan_checked"), "ai.rs 有 plan_with_validate / run_plan_checked");
check(read("src-tauri/src/commands.rs").includes("ai_history_list") && read("src-tauri/src/commands.rs").includes("ai_history_undo"), "commands.rs 有操作记录命令");
check(read("src-tauri/src/store.rs").includes("ai-history.json"), "store.rs 持久化 ai-history.json");
check(readme.includes("留痕") && readme.includes("撤回") && readme.includes("操作记录"), "README 写了留痕 / 撤回 / 操作记录");
check(readme.includes("ai-history.json"), "README 写了 ai-history.json");
check(readmeEn.includes("ai-history.json") && /undo/i.test(readmeEn), "README.en 写了 ai-history.json 与撤回");
check(read("docs/FAQ.md").includes("操作记录") && read("docs/FAQ.md").includes("撤回") && read("docs/FAQ.md").includes("ai-history.json"), "FAQ 写了操作记录与撤回");
check(read("src/config.ts").includes("操作留痕与撤回"), "更新日志含操作留痕与撤回");
check(read("src/config.ts").includes("界面统一与文案精修"), "更新日志含界面统一与文案精修");

// 共享样式与文案统一
const css = read("src/styles.css");
const faq = read("docs/FAQ.md");
check(css.includes("--radius-sm: 6px") && css.includes("--radius: 10px") && css.includes("--radius-lg: 12px"), "共享圆角变量");
check(css.includes("--shadow-sm") && css.includes("--shadow-modal") && css.includes("--font-mono"), "共享阴影与字体变量");
check(css.includes("Microsoft YaHei UI") && css.includes("PingFang SC") && css.includes("Segoe UI"), "统一字体栈");
check(css.includes(":focus-visible") && css.includes("::-webkit-scrollbar"), "焦点样式与滚动条");
check(settingsTs.includes("快捷指令") && !settingsTs.includes("智能指令"), "设置页使用快捷指令");
check(settingsTs.includes("检查通过") && settingsTs.includes("需确认"), "复核状态文案统一");
check(settingsTs.includes("类别：") && !settingsTs.includes("AI 判定"), "类别显示文案统一");
check(aiRs.includes("AI 智能增强未开启，请先到设置里开启"), "ai.rs 未开启提示统一");
check(cmdRs.includes("AI 智能增强未开启，请先到设置里开启"), "commands.rs 未开启提示统一");
check(mockTs.includes("AI 智能增强未开启，请先到设置里开启"), "mock 未开启提示统一");
check(settingsTs.includes("AI 智能增强未开启，请先到设置里开启"), "settings 未开启提示统一");
check(readme.includes("快捷指令") && readme.includes("检查通过") && !readme.includes("智能指令"), "README 同步快捷指令与检查通过");
check(faq.includes("快捷指令") && !faq.includes("智能指令"), "FAQ 同步快捷指令");

// 新功能文档同步
check(readme.includes("session.json") && readme.includes("stats.json"), "README 写了 session.json 与 stats.json");
check(readmeEn.includes("session.json") && readmeEn.includes("stats.json"), "README.en 写了 session.json 与 stats.json");
check(read("docs/FAQ.md").includes("勿扰时段") && read("docs/FAQ.md").includes("session.json"), "FAQ 写了勿扰时段与断点续计");
check(read("src/config.ts").includes("断点续计") && read("src/config.ts").includes("世界时钟"), "更新日志含新功能条目");

// 其他作品互链
check(readme.includes("https://github.com/jugu513/desk-notes"), "README 有便签贴链接");
check(read("src/config.ts").includes("https://github.com/jugu513/desk-notes"), "关于页有便签贴链接");

// 外部审查共性问题修复
const uiTs = read("src/ui.ts");
const widgetTs = read("src/widget.ts");
const configTs = read("src/config.ts");
check(read("index.html").includes('rel="icon" href="data:,"'), "index.html 内联 favicon");
check(uiTs.includes("setupDialog") && uiTs.includes("aria-labelledby") && uiTs.includes("data-autofocus"), "弹窗共用焦点陷阱与标题关联");
check(uiTs.includes("getClientRects().length > 0"), "焦点陷阱只算可见可聚焦元素");
check(uiTs.includes("shiftKey") && uiTs.includes("focusin"), "弹窗支持 Shift+Tab 与焦点逃逸处理");
check(settingsTs.includes("setupDialog("), "卸载对话框使用共用焦点陷阱");
check(widgetTs.includes('aria-label="时钟模式"') && widgetTs.includes("aria-pressed"), "挂件图标按钮有 aria-label 与 aria-pressed");
check(settingsTs.includes('aria-label="${c.name}"') && settingsTs.includes("aria-pressed"), "设置图标按钮有 aria-label 与 aria-pressed");
check(settingsTs.includes("saveQueue") && settingsTs.includes("saveQueue.then(run, run)"), "设置保存串行队列");
check(
  settingsTs.includes("AbortController") &&
    settingsTs.includes("UPDATE_TIMEOUT_MS = 8000") &&
    settingsTs.includes('RELEASE_URL_PREFIX = "https://github.com/jugu513/desk-clock/"'),
  "检查更新超时与下载链接校验",
);
check(mockTs.includes("自定义接口地址时必须填写自己的 API 密钥") && mockTs.includes("自定义接口地址时请填写模型名"), "mock 自定义接口缺密钥 / 模型报错与 Rust 一致");
check(mockTs.includes("热键不能为空"), "mock 空热键报错与 Rust 一致");
check(mockTs.includes("TextEncoder"), "mock 数据占用按 UTF-8 字节统计");
check(settingsTs.includes("指令已修改，请重新生成计划") && settingsTs.includes("aiPlanInstruction"), "AI 计划指令快照与作废提示");
check(configTs.includes("修改指令即作废旧计划"), "更新日志含本轮修复摘要");

if (failed) {
  console.error(`\n${failed} 项未通过`);
  process.exit(1);
}
console.log("\n全部通过");
