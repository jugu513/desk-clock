# 第三方组件

程序使用以下开源组件，按各自协议分发。

## Rust

- Tauri 2（MIT / Apache-2.0）
- tauri-plugin-global-shortcut、tauri-plugin-single-instance、tauri-plugin-opener、tauri-plugin-notification、tauri-plugin-dialog（MIT / Apache-2.0）
- serde、serde_json（MIT / Apache-2.0）
- chrono（MIT / Apache-2.0）
- dirs（MIT / Apache-2.0）
- zip（MIT）
- mslnk（MIT，仅 Windows）

## 前端

- @tauri-apps/api、@tauri-apps/plugin-dialog（MIT / Apache-2.0）
- lunar-typescript（MIT，农历计算）
- Vite、TypeScript（MIT / Apache-2.0，构建工具）

完整依赖清单见 `src-tauri/Cargo.lock` 与 `package-lock.json`。
