import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const pag = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
const errs = [];
pag.on("pageerror", (e) => errs.push("EXCEPCIÓN: " + String(e.message).slice(0, 200)));
pag.on("console", (m) => { if (m.type() === "error" && !m.text().includes("ERR_TUNNEL") && !m.text().includes("Maps")) errs.push(m.text().slice(0, 200)); });

await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2500);
await pag.locator('a[href="/finanzas"]').first().click();
await pag.waitForTimeout(2200);

console.log("① Cobrar a un cliente con 3 unidades que deben MESES DISTINTOS");
await pag.getByRole("button", { name: /Cobrar \$3,900/ }).first().click();
await pag.waitForTimeout(1800);
await pag.screenshot({ path: "/tmp/capturas/dialogo-cobro.png" });
const d = await pag.evaluate(() => {
  const dlg = document.querySelector('[role="dialog"]');
  return dlg ? { texto: dlg.innerText, botones: [...dlg.querySelectorAll("button")].map((b) => b.innerText.trim()).filter(Boolean) } : null;
});
console.log("   Diálogo abierto:", !!d);
if (d) {
  console.log("   ── texto ──\n" + d.texto.split("\n").filter(Boolean).map((l) => "   " + l).join("\n").slice(0, 2200));
  console.log("   ── botones ── " + d.botones.join(" | "));
}
console.log("\n② ¿Existe «cobrar todo» cuando los meses NO coinciden?");
const cobrarTodo = await pag.evaluate(() => {
  const dlg = document.querySelector('[role="dialog"]');
  return [...(dlg?.querySelectorAll("button") ?? [])].map((b) => b.innerText.trim()).filter((t) => /cobrar (todo|los)/i.test(t));
});
console.log("   botones de cobro masivo:", cobrarTodo.length ? cobrarTodo : "(ninguno — correcto)");

await pag.keyboard.press("Escape");
await pag.waitForTimeout(900);

console.log("\n③ Historial de pagos: ¿la banda de ventana se ve?");
await pag.getByRole("tab", { name: /Historial/ }).click().catch(() => pag.getByText("Historial de pagos").first().click());
await pag.waitForTimeout(1600);
await pag.screenshot({ path: "/tmp/capturas/historial-pagos.png" });
console.log("   " + (await pag.evaluate(() => document.querySelector("[data-nivel-historial]")?.innerText.replace(/\n/g, " · ") ?? "⚠ SIN BANDA")));

console.log("\n④ «Cargar 12 meses» y «Cargar todo»");
const antes = await pag.evaluate(() => document.querySelectorAll("tbody tr").length);
await pag.getByRole("button", { name: /Cargar 12 meses/ }).click().catch(() => console.log("   ⚠ sin botón 12 meses"));
await pag.waitForTimeout(1800);
const doce = await pag.evaluate(() => ({ filas: document.querySelectorAll("tbody tr").length, banda: document.querySelector("[data-nivel-historial]")?.innerText.replace(/\n/g, " · ") }));
console.log(`   mes en curso: ${antes} filas → 12 meses: ${doce.filas} filas`);
console.log("   " + doce.banda);
await pag.getByRole("button", { name: /Cargar todo/ }).click().catch(() => {});
await pag.waitForTimeout(2000);
const todo = await pag.evaluate(() => ({ filas: document.querySelectorAll("tbody tr").length, banda: document.querySelector("[data-nivel-historial]")?.innerText.replace(/\n/g, " · "), lecturas: window.__banco?.lecturas?.() }));
console.log(`   todo el historial: ${todo.filas} filas · lecturas acumuladas ${todo.lecturas}`);
console.log("   " + todo.banda);
await pag.screenshot({ path: "/tmp/capturas/historial-todo.png" });

console.log("\n⑤ Inicializar el estado de cuenta (el botón del aviso ámbar)");
await pag.getByRole("tab", { name: /Estado de cuenta/ }).click().catch(() => {});
await pag.waitForTimeout(1200);
await pag.getByRole("button", { name: /Inicializar ahora/ }).click();
await pag.waitForTimeout(2500);
await pag.screenshot({ path: "/tmp/capturas/tras-inicializar.png" });
const tras = await pag.evaluate(() => ({
  aviso: !!document.querySelector("[data-aviso-inicializar]"),
  cartera: document.body.innerText.match(/Cartera vencida\s*\n?\s*([^\n]+)/)?.[1] ?? "?",
  toast: document.body.innerText.match(/(Estado de cuenta inicializado[^\n]*|ya estaban al día[^\n]*)/)?.[1] ?? "(sin aviso)",
}));
console.log("   aviso ámbar sigue:", tras.aviso, "· cartera:", tras.cartera);
console.log("   mensaje:", tras.toast);

console.log("\n═══ ERRORES ═══");
console.log(errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)");
await nav.close();
