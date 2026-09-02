import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const errs = [];

async function abrirExpediente(pag) {
  await pag.goto(BASE, { waitUntil: "load" });
  await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-carmen"));
  await pag.goto(BASE, { waitUntil: "load" });
  await pag.waitForTimeout(2800);
  // En móvil el Sidebar está oculto: se navega por la barra inferior.
  const enlace = pag.locator('nav.fixed a[href="/clientes"]').first();
  if (await enlace.count() > 0 && await enlace.isVisible()) await enlace.click();
  else await pag.locator('a[href="/clientes"]').first().click();
  await pag.waitForTimeout(2000);
  // abrir el expediente del cliente con 3 unidades
  await pag.getByText("Taxis La Frontera").first().click();
  await pag.waitForTimeout(2200);
}

// ─────────── ESCRITORIO ───────────
{
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 950 } });
  const pag = await ctx.newPage();
  pag.on("pageerror", (e) => errs.push("PC: " + String(e.message).slice(0, 200)));
  pag.on("console", (m) => { if (m.type() === "error" && !m.text().includes("ERR_TUNNEL") && !m.text().includes("Maps")) errs.push("PC console: " + m.text().slice(0, 200)); });
  await abrirExpediente(pag);
  const anchoAntes = await pag.evaluate(() => document.querySelector('[role="dialog"]')?.getBoundingClientRect().width);

  console.log("① Tocar las PLACAS abre el panel sin cerrar el expediente");
  await pag.getByRole("button", { name: /Ver la unidad CHP-5501-E/ }).click();
  await pag.waitForTimeout(1400);
  const r1 = await pag.evaluate(() => ({
    panel: !!document.querySelector("[data-panel-detalle]"),
    expedienteSigue: !!document.querySelector('[role="dialog"]'),
    tituloPanel: document.querySelector("[data-panel-detalle]")?.querySelector("p")?.innerText,
    ancho: document.querySelector('[role="dialog"]')?.getBoundingClientRect().width,
    filasVisibles: document.querySelectorAll("[data-fila-unidad]").length,
    seccionArriba: [...document.querySelectorAll("[data-panel-detalle] [data-seccion]")].map((s) => s.dataset.seccion),
  }));
  console.log(`   panel=${r1.panel} · expediente sigue abierto=${r1.expedienteSigue} · título=${r1.tituloPanel}`);
  console.log(`   ancho ventana ${Math.round(anchoAntes)} → ${Math.round(r1.ancho)} px · filas del cliente aún visibles: ${r1.filasVisibles}`);
  console.log(`   secciones: ${r1.seccionArriba.join(", ")}`);
  await pag.screenshot({ path: "/tmp/capturas/panel-pc-resumen.png" });

  console.log("\n② Tocar la CUOTA abre el panel en la sección de cobro");
  await pag.keyboard.press("Escape"); await pag.waitForTimeout(700);
  await pag.getByRole("button", { name: /Ver el cobro de CHP-5501-E/ }).click();
  await pag.waitForTimeout(1600);
  const r2 = await pag.evaluate(() => {
    const cont = document.querySelector("[data-panel-detalle] .overflow-y-auto");
    const cobro = document.querySelector('[data-panel-detalle] [data-seccion="cobro"]');
    return { texto: cobro?.innerText.replace(/\n+/g, " · ").slice(0, 240), visible: cobro && cont ? cobro.getBoundingClientRect().top < cont.getBoundingClientRect().bottom : null };
  });
  console.log(`   sección cobro a la vista: ${r2.visible}`);
  console.log(`   ${r2.texto}`);
  await pag.screenshot({ path: "/tmp/capturas/panel-pc-cobro.png" });

  console.log("\n③ Tocar el GPS → sección equipo");
  await pag.keyboard.press("Escape"); await pag.waitForTimeout(700);
  await pag.getByRole("button", { name: /Ver el equipo GPS de CHP-5501-E/ }).click();
  await pag.waitForTimeout(1500);
  console.log("   " + await pag.evaluate(() => document.querySelector('[data-panel-detalle] [data-seccion="equipo"]')?.innerText.replace(/\n+/g, " · ").slice(0, 200)));

  console.log("\n④ Escape cierra SOLO el panel (el expediente debe seguir)");
  await pag.keyboard.press("Escape");
  await pag.waitForTimeout(900);
  const r4 = await pag.evaluate(() => ({ panel: !!document.querySelector("[data-panel-detalle]"), expediente: !!document.querySelector('[role="dialog"]') }));
  console.log(`   panel cerrado=${!r4.panel} · expediente sigue abierto=${r4.expediente}`);

  console.log("\n⑤ TECLADO: llegar a una unidad y abrirla con Enter");
  const enfocado = await pag.evaluate(async () => {
    const b = [...document.querySelectorAll("button")].find((x) => /Ver la unidad CHP-5502-E/.test(x.getAttribute("aria-label") ?? ""));
    if (!b) return "no encontrado";
    b.focus();
    return document.activeElement === b ? b.getAttribute("aria-label") : "no tomó foco";
  });
  console.log(`   foco en: ${enfocado}`);
  await pag.keyboard.press("Enter");
  await pag.waitForTimeout(1400);
  const r5 = await pag.evaluate(() => ({ panel: !!document.querySelector("[data-panel-detalle]"), foco: document.activeElement?.tagName + " " + (document.activeElement?.className ?? "").slice(0, 30) }));
  console.log(`   Enter abrió el panel: ${r5.panel} · foco ahora en: ${r5.foco}`);
  await pag.keyboard.press("Escape");
  await pag.waitForTimeout(900);
  const r6 = await pag.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
  console.log(`   al cerrar, el foco REGRESÓ a: ${r6}`);
  await ctx.close();
}

// ─────────── MÓVIL ───────────
{
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pag = await ctx.newPage();
  pag.on("pageerror", (e) => errs.push("Móvil: " + String(e.message).slice(0, 200)));
  await abrirExpediente(pag);
  console.log("\n⑥ MÓVIL: el panel cubre y aparece «Regresar»");
  await pag.getByRole("button", { name: /Ver la unidad CHP-5501-E/ }).click();
  await pag.waitForTimeout(1500);
  const m = await pag.evaluate(() => {
    const p = document.querySelector("[data-panel-detalle]");
    const regresar = [...document.querySelectorAll("[data-panel-detalle] button")].find((b) => /Regresar/.test(b.innerText));
    return {
      cubre: p ? p.getBoundingClientRect().width > window.innerWidth * 0.8 : false,
      regresarVisible: regresar ? getComputedStyle(regresar).display !== "none" : false,
      desborda: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    };
  });
  console.log(`   cubre el ancho=${m.cubre} · botón «Regresar» visible=${m.regresarVisible} · desborda horizontal=${m.desborda}`);
  await pag.screenshot({ path: "/tmp/capturas/panel-movil.png" });
  await pag.getByRole("button", { name: /Regresar/ }).click();
  await pag.waitForTimeout(1200);
  const m2 = await pag.evaluate(() => ({ panel: !!document.querySelector("[data-panel-detalle]"), expediente: !!document.querySelector('[role="dialog"]'), filas: document.querySelectorAll("[data-fila-unidad]").length }));
  console.log(`   tras «Regresar»: panel cerrado=${!m2.panel} · expediente sigue=${m2.expediente} · ${m2.filas} unidades a la vista`);
  await ctx.close();
}

await nav.close();
console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
