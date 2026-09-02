import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const ctx = await nav.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const pag = await ctx.newPage();
const errs = [];
pag.on("pageerror", (e) => errs.push("EXCEPCIÓN: " + String(e.message).slice(0, 220)));
pag.on("console", (m) => { if (m.type() === "error" && !/ERR_TUNNEL|Maps/.test(m.text())) errs.push(m.text().slice(0, 180)); });

await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2800);
await pag.locator('a[href="/reportes"]').first().click();
await pag.waitForTimeout(3000);

console.log("① Pestañas de reportes");
console.log("   " + await pag.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => t.innerText.trim()).join(" · ")));

console.log("\n② Pestaña «Sin monitoreo»");
await pag.getByRole("tab", { name: /Sin monitoreo/ }).click();
await pag.waitForTimeout(1800);
const r = await pag.evaluate(() => ({
  resumen: [...document.querySelectorAll("[data-resumen-reporte] > div")].map((d) => d.innerText.replace(/\n/g, "=")),
  filas: document.querySelectorAll("tbody tr").length,
  descripcion: document.querySelector("[data-resumen-reporte]")?.previousElementSibling?.innerText?.slice(0, 120),
}));
console.log("   resumen: " + r.resumen.join(" · "));
console.log("   filas: " + r.filas);
const motivos = await pag.evaluate(() => [...document.querySelectorAll("tbody tr")].map((t) => t.innerText.split("\t").slice(0,3).join(" | ")).slice(0, 8));
motivos.forEach((m) => console.log("     " + m.replace(/\n/g, " | ")));
await pag.screenshot({ path: "/tmp/capturas/reportes-monitoreo.png" });

console.log("\n③ Descargar el PDF");
const [descarga] = await Promise.all([
  pag.waitForEvent("download", { timeout: 60000 }),
  pag.getByRole("button", { name: /PDF/ }).first().click(),
]);
const ruta = "/tmp/descargas/" + descarga.suggestedFilename();
await descarga.saveAs(ruta);
console.log("   archivo: " + descarga.suggestedFilename());

console.log("\n④ Resúmenes en las demás pestañas");
for (const t of ["Vehículos", "Clientes", "Inventario", "Mantenimientos", "Historial", "Pagos"]) {
  const tab = pag.getByRole("tab", { name: new RegExp(t) }).first();
  if (await tab.count() === 0) { console.log(`   ${t.padEnd(16)} (sin pestaña)`); continue; }
  await tab.click();
  await pag.waitForTimeout(1400);
  const s = await pag.evaluate(() => [...document.querySelectorAll("[data-resumen-reporte] > div")].map((d) => d.innerText.replace(/\n/g, "=")).join(" · "));
  console.log(`   ${t.padEnd(16)} ${s || "⚠ SIN RESUMEN"}`);
}

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
