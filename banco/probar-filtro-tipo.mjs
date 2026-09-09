/**
 * El recuadro «Flotillas / Emp.» de Clientes y el filtro que aplica al pulsarlo (paso 65).
 *
 * El recuadro cuenta DOS tipos (Flotillero + Empresarial). Antes, al pulsarlo, filtraba solo por
 * «Flotillero»: un padrón con puras empresas mostraba 15 en el recuadro y 0 en la tabla.
 * Esta prueba exige que el número del recuadro y el de «Mostrando N de M» coincidan siempre.
 */
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
let fallos = 0;
const ok = (c, m) => { console.log(`   ${c ? "✓" : "✗"} ${m}`); if (!c) fallos++; };

const pag = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
const errs = [];
pag.on("pageerror", (e) => errs.push(String(e.message).slice(0, 160)));
await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => { sessionStorage.setItem("banco-uid", "u-rodrigo"); localStorage.setItem("kotan-tema", "claro"); });
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2500);
await pag.evaluate(() => { window.history.pushState({}, "", "/clientes"); window.dispatchEvent(new PopStateEvent("popstate")); });
await pag.waitForTimeout(2500);

/** Lee el número de un recuadro por su rótulo. */
const kpi = (rotulo) => pag.evaluate((r) => {
  const b = [...document.querySelectorAll("button")].find((x) => x.innerText.toUpperCase().includes(r));
  return b ? Number(b.innerText.match(/\d+/)?.[0]) : null;
}, rotulo);
const mostrando = () => pag.evaluate(() => {
  const t = document.querySelector("[data-chips-filtros]")?.innerText ?? document.body.innerText;
  const m = t.match(/Mostrando\s+(\d+)\s+de\s+(\d+)/);
  return m ? { n: +m[1], total: +m[2] } : null;
});
const filas = () => pag.evaluate(() => document.querySelectorAll("tbody tr[data-grupo], tbody tr").length);
const chip = () => pag.evaluate(() => document.querySelector("[data-chips-filtros]")?.innerText.replace(/\s+/g, " ").trim() ?? "");

console.log("① Estado inicial del padrón sembrado");
const total = await kpi("TOTAL"), particulares = await kpi("PARTICULARES"), flotillas = await kpi("FLOTILLAS");
console.log(`   total=${total} · particulares=${particulares} · flotillas/emp=${flotillas}`);
ok(total === particulares + flotillas, `los recuadros cuadran: ${particulares} + ${flotillas} = ${total}`);

console.log("\n② Pulsar «Flotillas / Emp.» debe mostrar exactamente ese número");
await pag.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.toUpperCase().includes("FLOTILLAS"))?.click());
await pag.waitForTimeout(1200);
const m2 = await mostrando();
console.log(`   recuadro=${flotillas} · mostrando=${m2?.n} · chip=«${await chip()}» · filas=${await filas()}`);
ok(m2?.n === flotillas, `mostrando ${m2?.n} = recuadro ${flotillas}`);
ok((await filas()) === flotillas, `la tabla pinta ${await filas()} filas`);
ok(!(await pag.evaluate(() => document.body.innerText.includes("No se encontraron clientes"))), "no sale el mensaje de «sin resultados»");
await pag.screenshot({ path: "/tmp/capturas/filtro-flotillas.png", clip: { x: 200, y: 90, width: 1240, height: 620 } });

console.log("\n③ La URL guarda el filtro y el desplegable lo refleja");
const r3 = await pag.evaluate(() => ({
  url: new URL(location.href).searchParams.get("tipo"),
  select: [...document.querySelectorAll("button[role=combobox]")].map((b) => b.innerText.trim()),
}));
console.log(`   url tipo=${r3.url} · selects=${JSON.stringify(r3.select)}`);
ok(r3.url !== null, `el filtro viaja en la URL (tipo=${r3.url})`);
ok(r3.select.some((t) => /flotilla/i.test(t)), "el desplegable de Tipo muestra la opción compuesta");

console.log("\n④ Los tipos sueltos siguen funcionando por separado");
for (const [tipo, esperado] of [["Flotillero", null], ["Empresarial", null], ["Particular", particulares]]) {
  await pag.evaluate((t) => {
    const u = new URL(location.href); u.searchParams.set("tipo", t);
    window.history.pushState({}, "", u); window.dispatchEvent(new PopStateEvent("popstate"));
  }, tipo);
  await pag.waitForTimeout(900);
  const m = await mostrando();
  const f = await filas();
  console.log(`   ${tipo}: mostrando=${m?.n} filas=${f}`);
  ok(m?.n === f, `${tipo}: «Mostrando ${m?.n}» coincide con las ${f} filas pintadas`);
  if (esperado !== null) ok(m?.n === esperado, `${tipo}: ${m?.n} = recuadro ${esperado}`);
}

console.log("\n⑤ Volver a pulsar el recuadro lo apaga");
await pag.evaluate(() => {
  const u = new URL(location.href); u.searchParams.delete("tipo");
  window.history.pushState({}, "", u); window.dispatchEvent(new PopStateEvent("popstate"));
});
await pag.waitForTimeout(800);
await pag.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.toUpperCase().includes("FLOTILLAS"))?.click());
await pag.waitForTimeout(900);
await pag.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.innerText.toUpperCase().includes("FLOTILLAS"))?.click());
await pag.waitForTimeout(900);
const f5 = await filas();
const chip5 = await chip();
console.log(`   filas=${f5} · chip=«${chip5}»`);
ok(f5 === total, `apagado: la tabla vuelve a las ${total} filas`);
ok(!/Tipo:/.test(chip5), "y no queda ningún chip de Tipo puesto (la barra solo dice el total)");

console.log(`\nErrores de página: ${errs.length}`); errs.forEach((e) => console.log("   · " + e));
console.log(fallos === 0 ? "\nTODO OK" : `\n${fallos} FALLOS`);
await nav.close();
process.exit(fallos === 0 && errs.length === 0 ? 0 : 1);
