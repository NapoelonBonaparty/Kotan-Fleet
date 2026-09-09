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
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const errs = [];
const ctx = await nav.newContext({ viewport: { width: 1440, height: 1000 } });
const pag = await ctx.newPage();
pag.on("pageerror", (e) => errs.push("EXCEPCIÓN: " + String(e.message).slice(0, 220)));
pag.on("console", (m) => { if (m.type() === "error" && !/ERR_TUNNEL|Maps/.test(m.text())) errs.push(m.text().slice(0, 200)); });

await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2800);
await pag.locator('a[href="/clientes"]').first().click();
await pag.waitForTimeout(2200);

const filas = () => pag.evaluate(() => [...document.querySelectorAll("tbody tr")].filter((r) => !r.dataset.grupo && r.querySelector("td")?.innerText.trim()).map((r) => r.innerText.split("\n")[0].trim()).filter((t) => t && !/Mostrar|clientes/.test(t)));
const chips = () => pag.evaluate(() => [...document.querySelectorAll("[data-chips-filtros] button")].map((b) => b.innerText.replace(/\n/g, " ").trim()));
const conteo = () => pag.evaluate(() => document.querySelector("[data-chips-filtros] p")?.innerText.replace(/\n/g, " "));

console.log("① Estado inicial");
console.log("   " + await conteo());

console.log("\n② Menú de «Tipo»: ¿trae ordenar Y filtrar, con contadores?");
await pag.getByRole("button", { name: /^Tipo: ordenar o filtrar/ }).click();
await pag.waitForTimeout(900);
const menu = await pag.evaluate(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] [role="presentation"]')].map((i) => i.innerText.replace(/\n/g, " ").trim()).filter(Boolean));
console.log("   " + menu.join(" | "));
await pag.screenshot({ path: "/tmp/capturas/menu-tipo.png" });

console.log("\n③ Filtrar por Empresarial");
await pag.getByRole("menuitem", { name: /Empresarial/ }).click();
await pag.waitForTimeout(1400);
console.log("   " + await conteo());
console.log("   chips: " + (await chips()).join(" · "));
console.log("   aria-sort de Tipo: " + await pag.evaluate(() => [...document.querySelectorAll("th")].find((t) => /Tipo/.test(t.innerText))?.getAttribute("aria-sort")));

console.log("\n④ Ordenar «Flota Asignada» de más a menos");
await pag.getByRole("button", { name: /Flota Asignada: ordenar o filtrar/ }).click();
await pag.waitForTimeout(800);
await pag.getByRole("menuitem", { name: /Más unidades primero/ }).click();
await pag.waitForTimeout(1400);
const unidades = await pag.evaluate(() => [...document.querySelectorAll("tbody tr")].map((r) => r.innerText.match(/(\d+) unidad/)?.[1]).filter(Boolean).map(Number));
console.log("   unidades por fila (debe ir de mayor a menor): " + unidades.join(", "));
console.log("   ¿ordenado?: " + (unidades.every((n, i) => i === 0 || unidades[i - 1] >= n) ? "sí ✓" : "NO ✗"));
console.log("   aria-sort de Flota: " + await pag.evaluate(() => [...document.querySelectorAll("th")].find((t) => /Flota/.test(t.innerText))?.getAttribute("aria-sort")));
console.log("   URL: " + await pag.evaluate(() => location.search));

console.log("\n⑤ Quitar SOLO el chip de Tipo (los demás deben quedarse)");
await pag.getByRole("button", { name: /Quitar el filtro Tipo/ }).click();
await pag.waitForTimeout(1300);
console.log("   " + await conteo());
console.log("   sigue ordenado por flota: " + await pag.evaluate(() => [...document.querySelectorAll("th")].find((t) => /Flota/.test(t.innerText))?.getAttribute("aria-sort")));

console.log("\n⑥ Agrupar por tipo");
await ponerEnUrl(pag, "grupo", "tipo");
await pag.waitForTimeout(1500);
const grupos = await pag.evaluate(() => [...document.querySelectorAll("[data-grupo]")].map((g) => g.innerText.replace(/\n/g, " ").trim()));
console.log("   grupos: " + grupos.join(" | "));
await pag.screenshot({ path: "/tmp/capturas/agrupado.png" });

console.log("\n⑦ Plegar un grupo");
const antesPlegar = (await filas()).length;
await pag.locator("[data-grupo] button").first().click();
await pag.waitForTimeout(1200);
const despues = (await filas()).length;
console.log(`   filas ${antesPlegar} → ${despues} (${antesPlegar > despues ? "plegó ✓" : "no plegó ✗"})`);

console.log("\n⑧ Densidad compacta");
await pag.locator("[data-grupo] button").first().click(); await pag.waitForTimeout(700);
const altoAntes = await pag.evaluate(() => document.querySelector("tbody tr:not([data-grupo])")?.getBoundingClientRect().height);
await ponerEnUrl(pag, "densidad", "compacto");
await pag.waitForTimeout(1200);
const altoDespues = await pag.evaluate(() => document.querySelector("tbody tr:not([data-grupo])")?.getBoundingClientRect().height);
console.log(`   alto de fila ${Math.round(altoAntes)} → ${Math.round(altoDespues)} px`);
await pag.screenshot({ path: "/tmp/capturas/compacto.png" });

console.log("\n⑨ TECLADO: abrir el menú de Estatus y elegir con flechas");
await pag.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^Estatus: ordenar/.test(b.getAttribute("aria-label") ?? ""))?.focus());
await pag.keyboard.press("Enter"); await pag.waitForTimeout(700);
const abierto = await pag.evaluate(() => !!document.querySelector('[role="menu"]'));
await pag.keyboard.press("ArrowDown"); await pag.keyboard.press("ArrowDown"); await pag.keyboard.press("ArrowDown");
const enfocado = await pag.evaluate(() => document.activeElement?.innerText?.replace(/\n/g, " ").trim());
await pag.keyboard.press("Enter"); await pag.waitForTimeout(1300);
console.log(`   menú abrió con Enter: ${abierto} · con flechas llegó a: «${enfocado}»`);
console.log("   " + await conteo());
console.log("   chips: " + (await chips()).join(" · "));

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
