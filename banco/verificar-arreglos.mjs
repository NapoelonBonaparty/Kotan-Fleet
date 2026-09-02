import { chromium } from "playwright";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });

for (const [uid, quien, espera] of [["u-miguel","Miguel (TECNICO)","Inicio+2"], ["u-carmen","Carmen (CABINA)","Inicio+3 de oficina"]]) {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pag = await ctx.newPage();
  await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
  await pag.evaluate((u) => sessionStorage.setItem("banco-uid", u), uid);
  await pag.goto("http://127.0.0.1:5678/banco.html", { waitUntil: "load" });
  await pag.waitForTimeout(3000);
  const barra = await pag.evaluate(() => [...document.querySelectorAll("nav.fixed a, nav.fixed button")].map((e) => e.innerText.trim().split("\n").pop()).filter(Boolean));
  console.log(`\n${quien}\n  barra inferior: ${barra.join(" · ")}`);
  // ¿toda pestaña lleva a algún lado?
  const rotas = [];
  for (const href of await pag.evaluate(() => [...document.querySelectorAll("nav.fixed a")].map((a) => a.getAttribute("href")))) {
    await pag.locator(`nav.fixed a[href="${href}"]`).first().click().catch(() => {});
    await pag.waitForTimeout(1300);
    const destino = await pag.evaluate(() => location.pathname);
    if (destino !== href) rotas.push(`${href} → rebotó a ${destino}`);
  }
  console.log(`  pestañas que rebotan: ${rotas.length ? rotas.join(", ") : "ninguna ✓"}`);
  if (uid === "u-miguel") {
    await pag.locator('nav.fixed a[href="/"]').first().click(); await pag.waitForTimeout(1800);
    const v = await pag.evaluate(() => ({ vencidas: document.querySelectorAll("[data-vencida]").length, total: document.querySelectorAll("[data-orden]").length }));
    console.log(`  órdenes marcadas «Vencida»: ${v.vencidas} de ${v.total}`);
    await pag.screenshot({ path: "/tmp/capturas/movil-tecnico-arreglado.png" });
  }
  await ctx.close();
}
await nav.close();
