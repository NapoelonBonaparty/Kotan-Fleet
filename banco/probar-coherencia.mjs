import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const errs = [];
const pag = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
pag.on("pageerror", (e) => errs.push("EXCEPCIÓN: " + String(e.message).slice(0, 200)));
pag.on("console", (m) => { if (m.type() === "error" && !/ERR_TUNNEL|Maps/.test(m.text())) errs.push(m.text().slice(0, 180)); });

await pag.goto(BASE, { waitUntil: "load" });
// Con un ADMIN, que es quien ve los cuatro módulos. Antes entraba como «u-carmen»; desde que la
// siembra le recorta permisos a propósito (para que su ficha tenga taches), su menú solo trae
// cuatro enlaces y la prueba se quedaba esperando el de Mantenimientos, que ella no ve.
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-rodrigo"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2800);

const MODULOS = [
  ["/clientes", "Clientes"],
  ["/vehiculos", "Vehículos"],
  ["/mantenimientos", "Mantenimientos"],
  ["/inventario", "Inventario"],
];

for (const [ruta, nombre] of MODULOS) {
  await pag.locator(`a[href="${ruta}"]`).first().click();
  await pag.waitForTimeout(2400);
  const r = await pag.evaluate(() => ({
    barra: document.querySelector("[data-chips-filtros]")?.innerText.replace(/\n/g, " ").trim() ?? "⚠ SIN CHIPS",
    menus: [...document.querySelectorAll("th button")].map((b) => b.innerText.trim().split("\n")[0]).filter(Boolean),
    sinMenu: [...document.querySelectorAll("th")].filter((t) => !t.querySelector("button") && t.innerText.trim()).map((t) => t.innerText.trim()),
    ariaSort: [...document.querySelectorAll("th[aria-sort]")].length,
  }));
  console.log(`\n\x1b[1m${nombre}\x1b[0m`);
  console.log(`   conteo: ${r.barra}`);
  console.log(`   con menú (${r.menus.length}): ${r.menus.join(" · ")}`);
  console.log(`   sin menú: ${r.sinMenu.join(" · ") || "(ninguna)"}`);
  console.log(`   th con aria-sort: ${r.ariaSort}`);
}

console.log("\n\x1b[1m═══ PRUEBA FUNCIONAL EN CADA MÓDULO ═══\x1b[0m");
for (const [ruta, nombre] of MODULOS) {
  await pag.locator(`a[href="${ruta}"]`).first().click();
  await pag.waitForTimeout(2000);
  const primerMenu = pag.locator("th button").first();
  const etiqueta = await primerMenu.getAttribute("aria-label");
  await primerMenu.click();
  await pag.waitForTimeout(800);
  const items = await pag.evaluate(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((i) => i.innerText.replace(/\n/g, " ").trim()));
  // elegir la primera opción de orden
  await pag.getByRole("menuitem").first().click();
  await pag.waitForTimeout(1300);
  const tras = await pag.evaluate(() => ({ sort: [...document.querySelectorAll("th[aria-sort]")].map((t) => t.getAttribute("aria-sort")).filter((v) => v !== "none"), url: location.search }));
  console.log(`   ${nombre.padEnd(15)} «${etiqueta?.split(":")[0]}» → ${items.length} opciones · aria-sort=${tras.sort.join(",") || "none"} · URL=${tras.url}`);
}

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
