import "./styles.css";
import { getRoute } from "./env";
import { mountWidget } from "./widget";
import { mountSettings } from "./settings";

async function main(): Promise<void> {
  const root = document.getElementById("app")!;
  const route = getRoute();
  document.documentElement.classList.add(`view-${route.view}`);
  if (route.view === "settings") {
    await mountSettings(root, route.label);
  } else {
    await mountWidget(root, route.label);
  }
}

main().catch((err) => {
  console.error(err);
  const root = document.getElementById("app");
  if (root) {
    root.innerHTML = `<div style="padding:24px;font-family:sans-serif"><h2>启动出错</h2><pre style="white-space:pre-wrap">${String(err)}</pre></div>`;
  }
});
