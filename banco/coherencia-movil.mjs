import { chromium } from "playwright";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const pag = await ctx.newPage();
const errs = [];
pag.on("pageerror", (e) => errs.push(String(e.message).slice(0, 160)));
await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
await pag.waitForTimeout(2800);
for (const [ruta, nombre] of [["/clientes","Clientes"],["/vehiculos","Vehículos"],["/mantenimientos","Mantenimientos"],["/inventario","Inventario"]]) {
  await pag.evaluate((r) => { window.history.pushState({}, "", r); window.dispatchEvent(new PopStateEvent("popstate")); }, ruta);
  await pag.waitForTimeout(2200);
  const r = await pag.evaluate(() => ({
    desborda: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    chicos: [...document.querySelectorAll("th button")].filter((b) => b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().height < 44).length,
    menus: [...document.querySelectorAll("th button")].filter((b) => b.getBoundingClientRect().width > 0).length,
    barra: document.querySelector("[data-chips-filtros]")?.innerText.replace(/\n/g, " ").trim(),
  }));
  console.log(`${nombre.padEnd(15)} desborda=${r.desborda ? "⚠ SÍ" : "no"} · menús visibles=${r.menus} · bajo 44px=${r.chicos} · «${r.barra}»`);
}
console.log("errores: " + (errs.length ? [...new Set(errs)].join(" | ") : "ninguno"));
await nav.close();
