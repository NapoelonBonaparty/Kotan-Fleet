import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });

// ── técnico ──
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const pag = await ctx.newPage();
const errs = [];
pag.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-miguel"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForTimeout(3000);

console.log("① Dónde aterriza el técnico:", await pag.evaluate(() => location.pathname));
await pag.screenshot({ path: "/tmp/capturas/movil-tecnico-inicio.png", fullPage: true });
console.log("── lo que ve ──");
console.log((await pag.evaluate(() => document.body.innerText)).split("\n").filter(Boolean).map((l) => "   " + l).join("\n").slice(0, 1600));

console.log("\n② ¿Puede entrar a Finanzas escribiendo la URL?");
await pag.evaluate(() => { window.history.pushState({}, "", "/finanzas"); window.dispatchEvent(new PopStateEvent("popstate")); });
await pag.waitForTimeout(1800);
const tras = await pag.evaluate(() => ({ url: location.pathname, texto: document.body.innerText.slice(0, 400) }));
console.log("   url tras intentar /finanzas:", tras.url);
console.log("   " + (tras.url === "/finanzas" ? "⚠ ENTRÓ" : "🔒 lo mandó a " + tras.url));

console.log("\n③ Móvil: ¿se desborda algo horizontalmente?");
await pag.evaluate(() => { window.history.pushState({}, "", "/mantenimientos"); window.dispatchEvent(new PopStateEvent("popstate")); });
await pag.waitForTimeout(2000);
const desborde = await pag.evaluate(() => ({
  scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
  culpables: [...document.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 2)
    .slice(0, 5).map((e) => e.tagName + "." + String(e.className).slice(0, 60)),
}));
console.log(`   ancho documento ${desborde.scrollW} vs pantalla ${desborde.clientW}${desborde.scrollW > desborde.clientW + 2 ? "  ⚠ DESBORDA" : "  ✓ cabe"}`);
if (desborde.culpables.length) console.log("   elementos fuera:", desborde.culpables.join(" | "));
await pag.screenshot({ path: "/tmp/capturas/movil-mantenimientos.png", fullPage: true });

console.log("\n④ Objetivos táctiles menores a 44px (guía de accesibilidad)");
const chicos = await pag.evaluate(() => [...document.querySelectorAll("button, a[href]")]
  .map((e) => ({ t: (e.innerText || e.getAttribute("aria-label") || "").trim().slice(0, 30), r: e.getBoundingClientRect() }))
  .filter((x) => x.r.width > 0 && (x.r.height < 44 || x.r.width < 44))
  .slice(0, 8).map((x) => `${x.t || "(sin texto)"} ${Math.round(x.r.width)}×${Math.round(x.r.height)}`));
console.log(chicos.length ? chicos.map((c) => "   ⚠ " + c).join("\n") : "   ✓ todos ≥44px");

console.log("\n⑤ Contraste de texto secundario");
const contraste = await pag.evaluate(() => {
  const muted = document.querySelector(".text-muted-foreground");
  if (!muted) return "no encontrado";
  const cs = getComputedStyle(muted);
  return `color ${cs.color} sobre ${getComputedStyle(document.body).backgroundColor}`;
});
console.log("   " + contraste);

console.log("\n═══ ERRORES ═══\n" + (errs.length ? [...new Set(errs)].join("\n") : "  (ninguno)"));
await nav.close();
