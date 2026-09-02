import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const errs = [];
const pag = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
pag.on("pageerror", (e) => errs.push("EXCEPCIÓN: " + String(e.message).slice(0, 200)));
pag.on("console", (m) => { if (m.type() === "error" && !/ERR_TUNNEL|Maps/.test(m.text())) errs.push(m.text().slice(0, 180)); });

await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2800);
await pag.locator('a[href="/vehiculos"]').first().click();
await pag.waitForTimeout(2400);

const barra = () => pag.evaluate(() => document.querySelector("[data-chips-filtros]")?.innerText.replace(/\n/g, " · "));
const ariaSort = (t) => pag.evaluate((titulo) => [...document.querySelectorAll("th")].find((x) => x.innerText.includes(titulo))?.getAttribute("aria-sort"), t);

console.log("① Estado inicial");
console.log("   " + await barra());
console.log("   cabeceras con menú: " + await pag.evaluate(() => [...document.querySelectorAll("th button")].map((b) => b.innerText.trim().split("\n")[0]).join(" · ")));

console.log("\n② Menú de «Vehículo y Tipo»: orden + filtros con contadores");
await pag.getByRole("button", { name: /Vehículo y Tipo: ordenar o filtrar/ }).click();
await pag.waitForTimeout(900);
console.log("   " + await pag.evaluate(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] [role="presentation"]')].map((i) => i.innerText.replace(/\n/g, " ").trim()).filter(Boolean).join(" | ")));

console.log("\n③ Filtrar a Taxi");
await pag.getByRole("menuitem", { name: /Taxi/ }).click();
await pag.waitForTimeout(1300);
console.log("   " + await barra());

console.log("\n④ Ordenar Cuota de mayor a menor");
await pag.getByRole("button", { name: /Cuota Mensual: ordenar o filtrar/ }).click();
await pag.waitForTimeout(800);
await pag.getByRole("menuitem", { name: /De mayor a menor/ }).click();
await pag.waitForTimeout(1300);
const cuotas = await pag.evaluate(() => [...document.querySelectorAll("tbody tr")].map((r) => r.innerText.match(/\$([\d,]+)\.00/)?.[1]).filter(Boolean).map((x) => Number(x.replace(",", ""))));
console.log("   cuotas: " + cuotas.join(", "));
console.log("   ¿de mayor a menor?: " + (cuotas.every((n, i) => i === 0 || cuotas[i - 1] >= n) ? "sí ✓" : "NO ✗"));
console.log("   aria-sort Cuota: " + await ariaSort("Cuota"));
console.log("   URL: " + await pag.evaluate(() => location.search));

console.log("\n⑤ Filtro de GPS con contadores");
await pag.getByRole("button", { name: /Rastreador GPS: ordenar o filtrar/ }).click();
await pag.waitForTimeout(900);
console.log("   " + await pag.evaluate(() => [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((i) => i.innerText.replace(/\n/g, " ").trim()).join(" | ")));
await pag.getByRole("menuitem", { name: /Sin rastreador/ }).click();
await pag.waitForTimeout(1300);
console.log("   " + await barra());

console.log("\n⑥ Quitar solo el chip de Tipo");
await pag.getByRole("button", { name: /Quitar el filtro Tipo/ }).click();
await pag.waitForTimeout(1200);
console.log("   " + await barra());
console.log("   sigue ordenado por cuota: " + await ariaSort("Cuota"));
await pag.screenshot({ path: "/tmp/capturas/vehiculos-filtros.png" });

console.log("\n⑦ Teclado");
await pag.evaluate(() => [...document.querySelectorAll("th button")].find((b) => /Estatus: ordenar/.test(b.getAttribute("aria-label") ?? ""))?.focus());
await pag.keyboard.press("Enter"); await pag.waitForTimeout(700);
const abrio = await pag.evaluate(() => !!document.querySelector('[role="menu"]'));
await pag.keyboard.press("ArrowDown"); await pag.keyboard.press("ArrowDown"); await pag.keyboard.press("ArrowDown"); await pag.keyboard.press("ArrowDown");
const donde = await pag.evaluate(() => document.activeElement?.innerText?.replace(/\n/g, " ").trim());
await pag.keyboard.press("Enter"); await pag.waitForTimeout(1200);
console.log(`   abrió con Enter: ${abrio} · llegó a «${donde}»`);
console.log("   " + await barra());

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
