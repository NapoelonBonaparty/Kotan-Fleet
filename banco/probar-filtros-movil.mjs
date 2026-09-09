import { chromium } from "playwright";

/** Agrupar y densidad viven en la URL desde el paso 57 (los botones se quitaron de la barra). */
async function ponerEnUrl(pag, clave, valor) {
  await pag.evaluate(([c, v]) => {
    const u = new URL(location.href);
    if (v) u.searchParams.set(c, v); else u.searchParams.delete(c);
    window.history.pushState({}, "", u);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [clave, valor]);
}
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const pag = await ctx.newPage();
const errs = [];
pag.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
await pag.waitForTimeout(2800);
await pag.locator('nav.fixed a[href="/clientes"]').first().click();
await pag.waitForTimeout(2200);

console.log("① ¿Desborda algo horizontalmente en 390px?");
const d = await pag.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
console.log(`   documento ${d.scroll} vs pantalla ${d.client} → ${d.scroll > d.client + 2 ? "⚠ DESBORDA" : "✓ cabe"}`);

console.log("\n② Objetivos táctiles de la barra nueva");
const t = await pag.evaluate(() => [...document.querySelectorAll("[data-chips-filtros] button, th button")]
  .map((b) => ({ t: (b.getAttribute("aria-label") ?? b.innerText).replace(/\n/g, " ").trim().slice(0, 30), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) }))
  .filter((x) => x.w > 0));
t.slice(0, 8).forEach((x) => console.log(`   ${x.h < 32 ? "⚠" : "✓"} ${x.t.padEnd(32)} ${x.w}×${x.h}`));

console.log("\n③ Abrir el menú de una cabecera con el dedo");
const cab = pag.locator("th button").first();
await cab.click();
await pag.waitForTimeout(900);
const abierto = await pag.evaluate(() => !!document.querySelector('[role="menu"]'));
console.log(`   menú abre en móvil: ${abierto}`);
await pag.screenshot({ path: "/tmp/capturas/filtros-movil.png", fullPage: false });
await pag.keyboard.press("Escape"); await pag.waitForTimeout(600);

console.log("\n④ Agrupar y compactar en móvil");
await ponerEnUrl(pag, "grupo", "tipo");
await pag.waitForTimeout(1200);
await ponerEnUrl(pag, "densidad", "compacto");
await pag.waitForTimeout(1200);
const g = await pag.evaluate(() => ({ grupos: document.querySelectorAll("[data-grupo]").length, filas: document.querySelectorAll("tbody tr:not([data-grupo])").length, desborda: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2 }));
console.log(`   grupos=${g.grupos} filas=${g.filas} desborda=${g.desborda}`);
await pag.screenshot({ path: "/tmp/capturas/filtros-movil-agrupado.png", fullPage: false });
console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
