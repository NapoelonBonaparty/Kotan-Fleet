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
await pag.locator('a[href="/clientes"]').first().click();
await pag.waitForTimeout(2000);
await pag.getByText("Taxis La Frontera").first().click();
await pag.waitForTimeout(2200);
await pag.getByRole("button", { name: /Ver la unidad CHP-5501-E/ }).click();
await pag.waitForTimeout(1300);

const estado = async (etq) => {
  const r = await pag.evaluate(() => ({
    dialogos: [...document.querySelectorAll('[role="dialog"]')].map((d) => d.innerText.slice(0, 30).replace(/\n/g, " ")),
    panel: !!document.querySelector("[data-panel-detalle]"),
    formulario: [...document.querySelectorAll('[role="dialog"]')].some((d) => /Editar vehículo/.test(d.innerText)),
  }));
  console.log(`${etq}: diálogos=${r.dialogos.length} · panel de unidad=${r.panel} · formulario=${r.formulario}`);
  return r;
};

console.log("① Expediente + panel abiertos");
await estado("   ");

console.log("\n② Clic en «Editar unidad»");
await pag.getByRole("button", { name: /Editar unidad/ }).click();
await pag.waitForTimeout(1500);
const r2 = await estado("   ");
console.log("   expediente sigue detrás=" + (r2.dialogos.length >= 2));
const botonRegresar = await pag.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Regresar al expediente/.test(b.innerText))?.innerText ?? "⚠ NO ESTÁ");
console.log("   botón de cancelar dice: «" + botonRegresar + "»");
await pag.screenshot({ path: "/tmp/capturas/editar-encima.png" });

console.log("\n③ Editar algo y regresar");
await pag.getByRole("button", { name: /^Regresar al expediente$/ }).click();
await pag.waitForTimeout(1300);
const r3 = await estado("   ");
console.log("   " + (r3.panel && !r3.formulario ? "✓ De vuelta en el expediente, con el panel de CHP-5501-E todavía abierto" : "✗ SE PERDIÓ EL LUGAR"));
console.log("   panel muestra: " + await pag.evaluate(() => document.querySelector("[data-panel-detalle] p")?.innerText));

console.log("\n④ Ahora guardando de verdad: editar → cambiar color → Guardar");
await pag.getByRole("button", { name: /Editar unidad/ }).click();
await pag.waitForTimeout(1500);
// La placa sembrada (10 caracteres) no cumple el formato real de 5-8: se corrige a una válida.
const campoPlacas = pag.locator('[role="dialog"]').last().locator('#placas');
await campoPlacas.fill("CHP5501");
await pag.locator('[role="dialog"]').last().getByRole("button", { name: /Guardar/ }).click();
await pag.waitForTimeout(2200);
const r4 = await estado("   ");
console.log("   " + (r4.panel && !r4.formulario ? "✓ Guardó y regresó al expediente con el panel abierto" : "✗ tras guardar se perdió el lugar"));

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
