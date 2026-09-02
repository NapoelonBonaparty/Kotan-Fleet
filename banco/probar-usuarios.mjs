import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const errs = [];
const pag = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
pag.on("pageerror", (e) => errs.push("EXCEPCIÓN: " + String(e.message).slice(0, 200)));
pag.on("console", (m) => { if (m.type() === "error" && !/ERR_TUNNEL|Maps/.test(m.text())) errs.push(m.text().slice(0, 180)); });

await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-rodrigo"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2800);

console.log("① MENÚ LATERAL — ancho normal");
const a0 = await pag.evaluate(() => ({ ancho: Math.round(document.querySelector("aside")?.getBoundingClientRect().width ?? 0), textos: [...document.querySelectorAll("aside nav a span")].length }));
console.log(`   ancho=${a0.ancho}px · etiquetas de texto=${a0.textos}`);
await pag.screenshot({ path: "/tmp/capturas/menu-ancho.png", clip: { x: 0, y: 0, width: 300, height: 1000 } });

console.log("\n② Encoger el menú");
await pag.getByRole("button", { name: /Encoger el menú/ }).click();
await pag.waitForTimeout(900);
const a1 = await pag.evaluate(() => ({
  ancho: Math.round(document.querySelector("aside")?.getBoundingClientRect().width ?? 0),
  textos: [...document.querySelectorAll("aside nav a span")].length,
  conEtiqueta: [...document.querySelectorAll("aside nav a")].filter((a) => a.getAttribute("aria-label")).length,
  total: document.querySelectorAll("aside nav a").length,
}));
console.log(`   ancho=${a1.ancho}px · etiquetas visibles=${a1.textos} · enlaces con aria-label=${a1.conEtiqueta}/${a1.total}`);
await pag.screenshot({ path: "/tmp/capturas/menu-encogido.png", clip: { x: 0, y: 0, width: 300, height: 1000 } });

console.log("\n③ ¿Se recuerda al recargar?");
await pag.goto(BASE, { waitUntil: "load" });  // goto y no reload: el banco re-siembra la sesión falsa
await pag.waitForTimeout(2800);
console.log("   ancho tras recargar: " + await pag.evaluate(() => Math.round(document.querySelector("aside")?.getBoundingClientRect().width ?? 0)) + "px");
await pag.getByRole("button", { name: /Ampliar el menú/ }).click();
await pag.waitForTimeout(800);
console.log("   tras ampliar: " + await pag.evaluate(() => Math.round(document.querySelector("aside")?.getBoundingClientRect().width ?? 0)) + "px");

console.log("\n④ USUARIOS — tabla");
await pag.locator('a[href="/usuarios"]').first().click();
await pag.waitForTimeout(2400);
const t = await pag.evaluate(() => ({
  filas: document.querySelectorAll("tbody tr").length,
  conFoto: [...document.querySelectorAll("tbody tr img")].length,
  modulos: [...document.querySelectorAll("tbody tr")].map((r) => r.innerText.match(/(\d+) de (\d+)\s*módulos/)?.[0]).filter(Boolean).slice(0, 5),
}));
console.log(`   filas=${t.filas} · con foto=${t.conFoto}`);
console.log("   módulos: " + t.modulos.join(" · "));
await pag.screenshot({ path: "/tmp/capturas/usuarios-tabla.png" });

console.log("\n⑤ Abrir la ficha de alguien con módulos recortados");
await pag.getByRole("button", { name: /módulos\. Ver cuáles/ }).nth(2).click();
await pag.waitForTimeout(1500);
const f = await pag.evaluate(() => {
  const p = document.querySelector("[data-panel-detalle]");
  if (!p) return null;
  const acceso = p.querySelector('[data-seccion="acceso"]');
  return { titulo: p.querySelector("p")?.innerText, acceso: acceso?.innerText.replace(/\n+/g, " | ") };
});
console.log("   " + (f ? `${f.titulo}\n   ${f.acceso}` : "⚠ no abrió"));
await pag.screenshot({ path: "/tmp/capturas/usuarios-ficha.png" });

console.log("\n⑥ Escape cierra solo la ficha");
await pag.keyboard.press("Escape");
await pag.waitForTimeout(900);
console.log("   ficha cerrada=" + await pag.evaluate(() => !document.querySelector("[data-panel-detalle]")) + " · tabla sigue=" + await pag.evaluate(() => document.querySelectorAll("tbody tr").length > 0));

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
