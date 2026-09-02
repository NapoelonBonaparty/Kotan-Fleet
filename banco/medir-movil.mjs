import { chromium } from "playwright";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const pag = await ctx.newPage();
await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "u-miguel"));
await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
await pag.waitForTimeout(3000);

// Bajar hasta el final del contenido real
await pag.evaluate(() => { const m = document.querySelector("main"); if (m) m.scrollTop = m.scrollHeight; });
await pag.waitForTimeout(800);
const r = await pag.evaluate(() => {
  const barra = document.querySelector("nav.fixed");
  const bb = barra?.getBoundingClientRect();
  const botones = [...document.querySelectorAll("main button")].map((b) => ({ t: b.innerText.trim().slice(0, 20), r: b.getBoundingClientRect() }));
  const tapados = botones.filter((b) => bb && b.r.bottom > bb.top && b.r.top < bb.bottom);
  const main = document.querySelector("main");
  return {
    barraTop: bb ? Math.round(bb.top) : null, alto: window.innerHeight,
    ultimoBoton: botones.length ? `${botones[botones.length - 1].t} termina en y=${Math.round(botones[botones.length - 1].r.bottom)}` : "ninguno",
    tapados: tapados.map((b) => b.t),
    paddingMain: main ? getComputedStyle(main).paddingBottom : "?",
  };
});
console.log(JSON.stringify(r, null, 2));
await pag.screenshot({ path: "/tmp/capturas/movil-fondo.png" });
await nav.close();
