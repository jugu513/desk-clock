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

// 操作留痕与撤回、严格选项轮询
check(aiRs.includes("choose_with") && aiRs.includes("run_choose"), "ai.rs 有 choose_with / run_choose");
check(aiRs.includes("plan_with_validate") && aiRs.includes("run_plan_checked"), "ai.rs 有 plan_with_validate / run_plan_checked");
check(read("src-tauri/src/commands.rs").includes("ai_history_list") && read("src-tauri/src/commands.rs").includes("ai_history_undo"), "commands.rs 有操作记录命令");
check(read("src-tauri/src/store.rs").includes("ai-history.json"), "store.rs 持久化 ai-history.json");
check(readme.includes("留痕") && readme.includes("撤回") && readme.includes("操作记录"), "README 写了留痕 / 撤回 / 操作记录");
check(readme.includes("ai-history.json"), "README 写了 ai-history.json");
check(readmeEn.includes("ai-history.json") && /undo/i.test(readmeEn), "README.en 写了 ai-history.json 与撤回");
check(read("docs/FAQ.md").includes("操作记录") && read("docs/FAQ.md").includes("撤回") && read("docs/FAQ.md").includes("ai-history.json"), "FAQ 写了操作记录与撤回");
check(read("src/config.ts").includes("操作留痕与撤回"), "更新日志含操作留痕与撤回");

// 新功能文档同步
check(readme.includes("session.json") && readme.includes("stats.json"), "README 写了 session.json 与 stats.json");
check(readmeEn.includes("session.json") && readmeEn.includes("stats.json"), "README.en 写了 session.json 与 stats.json");
check(read("docs/FAQ.md").includes("勿扰时段") && read("docs/FAQ.md").includes("session.json"), "FAQ 写了勿扰时段与断点续计");
check(read("src/config.ts").includes("断点续计") && read("src/config.ts").includes("世界时钟"), "更新日志含新功能条目");

// 其他作品互链
check(readme.includes("https://github.com/jugu513/desk-notes"), "README 有便签贴链接");
check(read("src/config.ts").includes("https://github.com/jugu513/desk-notes"), "关于页有便签贴链接");

if (failed) {
  console.error(`\n${failed} 项未通过`);
  process.exit(1);
}
console.log("\n全部通过");
