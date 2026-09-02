import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const errs = [];
const pag = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
pag.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => { sessionStorage.setItem("banco-uid", "u-rodrigo"); localStorage.removeItem("kotan-menu-colapsado"); });
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(2800);

console.log("① El botón vive ARRIBA, junto a la marca, y ya no hay texto al pie");
const r1 = await pag.evaluate(() => {
  const btn = [...document.querySelectorAll("aside button")].find((b) => /Encoger el menú/.test(b.getAttribute("aria-label") ?? ""));
  const marca = btn?.closest("div");
  return {
    existe: !!btn,
    junto: !!marca && /KOTAN Fleet/.test(marca.innerText),
    soloIcono: btn ? btn.innerText.trim() === "" : null,
    y: btn ? Math.round(btn.getBoundingClientRect().top) : null,
    textoViejo: /Encoger menú/.test(document.querySelector("aside")?.innerText ?? ""),
  };
});
console.log(`   existe=${r1.existe} · junto a la marca=${r1.junto} · solo icono=${r1.soloIcono} · y=${r1.y}px · texto viejo al pie=${r1.textoViejo}`);
await pag.screenshot({ path: "/tmp/capturas/menu-boton-arriba.png", clip: { x: 0, y: 0, width: 280, height: 400 } });

console.log("\n② Encoger: marca y botón apilados, todo sigue funcionando");
await pag.getByRole("button", { name: /Encoger el menú/ }).click();
await pag.waitForTimeout(900);
const r2 = await pag.evaluate(() => ({
  ancho: Math.round(document.querySelector("aside")?.getBoundingClientRect().width ?? 0),
  botonVisible: !![...document.querySelectorAll("aside button")].find((b) => /Ampliar el menú/.test(b.getAttribute("aria-label") ?? "")),
  logoVisible: !!document.querySelector('aside img[alt*="KOTAN"]'),
}));
console.log(`   ancho=${r2.ancho}px · botón de ampliar visible=${r2.botonVisible} · logo sigue=${r2.logoVisible}`);
await pag.screenshot({ path: "/tmp/capturas/menu-boton-colapsado.png", clip: { x: 0, y: 0, width: 120, height: 400 } });

console.log("\n③ Ampliar de nuevo y revisar el cajón móvil (no debe traer el botón)");
await pag.getByRole("button", { name: /Ampliar el menú/ }).click();
await pag.waitForTimeout(700);
await pag.setViewportSize({ width: 390, height: 844 });
await pag.waitForTimeout(900);
await pag.locator("nav.fixed button").last().click(); // «Más»
await pag.waitForTimeout(1100);
const r3 = await pag.evaluate(() => {
  const cajon = document.querySelector('[role="dialog"]');
  return {
    abierto: !!cajon,
    tieneBoton: !!cajon && [...cajon.querySelectorAll("button")].some((b) => /Encoger|Ampliar/.test(b.getAttribute("aria-label") ?? "")),
    marca: !!cajon && /KOTAN Fleet/.test(cajon.textContent ?? ""),
  };
});
console.log(`   cajón abierto=${r3.abierto} · marca completa=${r3.marca} · botón de encoger dentro=${r3.tieneBoton} ${r3.tieneBoton ? "⚠ NO DEBERÍA" : "✓"}`);

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
