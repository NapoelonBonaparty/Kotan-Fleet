import { chromium } from "playwright";

const BASE = "http://127.0.0.1:5678/banco.html";
const errores = [], vacias = [], hallazgos = [];

const PERSONAS = [
  { uid: "u-rodrigo", nombre: "Rodrigo", rol: "ADMIN" },
  { uid: "u-carmen", nombre: "Carmen", rol: "CABINA" },
  { uid: "u-miguel", nombre: "Miguel", rol: "TECNICO" },
];
const RUTAS = [
  ["/", "dashboard"], ["/clientes", "clientes"], ["/vehiculos", "vehiculos"], ["/mapa", "mapa"],
  ["/inventario", "inventario"], ["/mantenimientos", "mantenimientos"], ["/finanzas", "finanzas"],
  ["/reportes", "reportes"], ["/mi-trabajo", "mitrabajo"], ["/usuarios", "usuarios"],
];

const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });

for (const p of PERSONAS) {
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 950 } });
  const pag = await ctx.newPage();
  pag.on("console", (m) => {
    const t = m.text();
    if (m.type() !== "error" || t.includes("ERR_TUNNEL") || t.includes("favicon") || t.includes("Google Maps") || t.includes("net::ERR")) return;
    errores.push(`[${p.nombre}] ${t.slice(0, 250)}`);
  });
  pag.on("pageerror", (e) => errores.push(`[${p.nombre}] EXCEPCIÓN: ${String(e.message).slice(0, 250)}`));

  await pag.goto(BASE, { waitUntil: "load" });
  await pag.evaluate((uid) => sessionStorage.setItem("banco-uid", uid), p.uid);
  await pag.goto(BASE, { waitUntil: "load" });
  await pag.waitForTimeout(3000);

  // Qué módulos ve en el menú (permisos por rol)
  const menu = await pag.evaluate(() => [...document.querySelectorAll("nav a, aside a")].map((a) => a.textContent.trim()).filter(Boolean));
  console.log(`\n\x1b[1m${p.nombre} (${p.rol})\x1b[0m — menú: ${[...new Set(menu)].join(" · ")}`);

  for (const [ruta, slug] of RUTAS) {
    await pag.evaluate(() => { window.__banco?.reiniciarContador?.(); });
    // navegación real del router
    const link = pag.locator(`a[href="${ruta}"]`).first();
    if (await link.count() > 0) { await link.click({ timeout: 4000 }).catch(() => {}); }
    else { await pag.goto(BASE.replace("banco.html", "") + "banco.html", { waitUntil: "domcontentloaded" }); await pag.evaluate((r) => window.history.pushState({}, "", r), ruta); }
    await pag.waitForTimeout(2200);

    const info = await pag.evaluate(() => ({
      texto: document.body.innerText,
      url: location.pathname,
      lecturas: window.__banco?.lecturas?.() ?? -1,
      filas: document.querySelectorAll("tbody tr").length,
      botones: document.querySelectorAll("button").length,
      cargando: /Cargando|cargando…/.test(document.body.innerText),
      denegado: /no tienes acceso|sin permiso|no autorizado/i.test(document.body.innerText),
    }));
    const cuerpo = info.texto.length;
    if (cuerpo < 200) vacias.push(`[${p.nombre}] ${ruta}`);
    if (info.cargando) hallazgos.push(`[${p.nombre}] ${ruta} seguía diciendo «Cargando» tras 2.2 s`);
    await pag.screenshot({ path: `/tmp/capturas/${p.rol}-${slug}.png` });
    console.log(`  ${ruta.padEnd(16)} url=${info.url.padEnd(16)} lecturas=${String(info.lecturas).padStart(4)} filas=${String(info.filas).padStart(3)} texto=${String(cuerpo).padStart(5)}${info.denegado ? "  🔒 sin acceso" : ""}${info.cargando ? "  ⏳" : ""}`);
  }
  await ctx.close();
}
await nav.close();

console.log("\n═══ ERRORES DE CONSOLA ═══");
console.log(errores.length ? [...new Set(errores)].join("\n") : "  (ninguno)");
console.log("\n═══ PANTALLAS EN BLANCO ═══");
console.log(vacias.length ? vacias.join("\n") : "  (ninguna)");
console.log("\n═══ OTROS HALLAZGOS ═══");
console.log(hallazgos.length ? [...new Set(hallazgos)].join("\n") : "  (ninguno)");
