import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const pag = await ctx.newPage();
await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2800);
await pag.locator('nav.fixed a[href="/clientes"]').first().click();
await pag.waitForTimeout(2000);
await pag.getByText("Taxis La Frontera").first().click();
await pag.waitForTimeout(2200);

console.log("① Objetivos táctiles de los botones NUEVOS de la tabla");
const t = await pag.evaluate(() => [...document.querySelectorAll("[data-fila-unidad] button")]
  .map((b) => ({ et: (b.getAttribute("aria-label") ?? "").slice(0, 34), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) })));
t.slice(0, 6).forEach((x) => console.log(`   ${x.h < 44 ? "⚠" : "✓"} ${x.et.padEnd(36)} ${x.w}×${x.h}`));

console.log("\n② Con el panel abierto, ¿se esconde el pie del cliente?");
await pag.getByRole("button", { name: /Ver la unidad CHP-5501-E/ }).click();
await pag.waitForTimeout(1500);
const r = await pag.evaluate(() => {
  const pies = [...document.querySelectorAll('[role="dialog"] > div')].map((d) => ({ txt: d.innerText.slice(0, 40).replace(/\n/g, " "), vis: getComputedStyle(d).display !== "none" }));
  const panel = document.querySelector("[data-panel-detalle]");
  return { pies: pies.filter((p) => /Cerrar Expediente|Editar cliente/.test(p.txt)), altoPanel: panel ? Math.round(panel.getBoundingClientRect().height) : 0, ventana: window.innerHeight };
});
console.log(`   pie del cliente visible: ${r.pies.map((p) => p.vis).join(", ") || "(no está)"} · alto del panel ${r.altoPanel} de ${r.ventana}px`);
await pag.screenshot({ path: "/tmp/capturas/panel-movil-2.png" });
await nav.close();
