/**
 * Login estilo Apple (paso 64): logo, tarjeta, sacudida y borrado de contraseña.
 * Carga la app REAL (index.html, sin sesión sembrada) con Firebase falso: la contraseña
 * «incorrecta» falla como auth/invalid-credential; cualquier otra entra.
 */
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:5678/banco.html";
const nav = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const errs = [];
let fallos = 0;
const ok = (cond, msg) => { console.log(`   ${cond ? "✓" : "✗"} ${msg}`); if (!cond) fallos++; };

const pag = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
pag.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
// Se ignoran dos ruidos esperados: las fuentes de Google (bloqueadas en este entorno) y el
// `console.error(err)` que el propio Login registra al fallar (comportamiento de siempre).
const esperado = (t) => /ERR_TUNNEL_CONNECTION_FAILED|Firebase: Error \(auth\//.test(t);
pag.on("console", (m) => { if (m.type() === "error" && !esperado(m.text())) errs.push("console: " + m.text().slice(0, 200)); });
await pag.goto(BASE, { waitUntil: "load" });
await pag.evaluate(() => sessionStorage.setItem("banco-uid", "nadie"));
await pag.goto(BASE, { waitUntil: "load" });
await pag.waitForSelector("[data-tarjeta-login]", { timeout: 15000 });
await pag.waitForTimeout(900);

console.log("① Escritorio: logo, tarjeta y foco inicial");
const r1 = await pag.evaluate(() => {
  const img = document.querySelector('[data-tarjeta-login] img[alt*="KOTAN"]');
  // En dev Vite mete el SVG como data-URI, así que se busca por el MISMO src que el de la tarjeta.
  const logoIzq = [...document.querySelectorAll("img")].find((i) => i !== img && i.src === img?.src);
  const rectIzq = logoIzq?.getBoundingClientRect();
  return {
    logo: !!img && img.complete && img.naturalWidth > 0,
    logoPanel: !!logoIzq && logoIzq.complete && rectIzq.width >= 90 && rectIzq.right < window.innerWidth / 2,
    titulo: document.querySelector("h1")?.textContent,
    focoEnCorreo: document.activeElement?.id === "correo",
    ancho: Math.round(document.querySelector("[data-tarjeta-login]").getBoundingClientRect().width),
    scrollX: document.documentElement.scrollWidth <= window.innerWidth,
  };
});
ok(r1.logo, `logo en la tarjeta cargó (${r1.logo})`);
ok(r1.logoPanel, `logo en el panel de marca cargó (${r1.logoPanel})`);
ok(r1.titulo === "Inicia sesión en KOTAN Fleet", `título: «${r1.titulo}»`);
ok(r1.focoEnCorreo, `el cursor arranca en el correo (${r1.focoEnCorreo})`);
ok(r1.scrollX, `sin scroll horizontal`);
await pag.screenshot({ path: "/tmp/capturas/login-escritorio.png" });

console.log("\n② Contraseña incorrecta: sacude, avisa, borra la contraseña y devuelve el foco");
await pag.fill("#correo", "rodrigo@kotan.mx");
await pag.fill("#password", "incorrecta");
await pag.click('button[type="submit"]');
await pag.waitForSelector("[data-error-login]", { timeout: 5000 });
const enSacudida = await pag.evaluate(() => document.querySelector("[data-formulario-login]").classList.contains("animate-sacudida-kotan"));
await pag.waitForTimeout(120);
await pag.screenshot({ path: "/tmp/capturas/login-sacudida.png", clip: { x: 720, y: 0, width: 720, height: 1000 } });
await pag.waitForTimeout(700);
const r2 = await pag.evaluate(() => ({
  mensaje: document.querySelector("[data-error-login]")?.textContent?.trim(),
  password: document.querySelector("#password").value,
  correo: document.querySelector("#correo").value,
  foco: document.activeElement?.id,
  yaNoSacude: !document.querySelector("[data-formulario-login]").classList.contains("animate-sacudida-kotan"),
  invalid: document.querySelector("#password").getAttribute("aria-invalid"),
  describedby: document.querySelector("#password").getAttribute("aria-describedby"),
  toasts: document.querySelectorAll("[data-sonner-toast]").length,
}));
ok(enSacudida, `la clase de sacudida se puso al fallar (${enSacudida})`);
ok(r2.yaNoSacude, `y se quitó sola al terminar la animación (${r2.yaNoSacude})`);
ok(r2.mensaje === "Correo o contraseña incorrectos.", `mensaje: «${r2.mensaje}»`);
ok(r2.password === "", `la contraseña quedó vacía («${r2.password}»)`);
ok(r2.correo === "rodrigo@kotan.mx", `el correo se conserva («${r2.correo}»)`);
ok(r2.foco === "password", `el foco volvió a la contraseña (${r2.foco})`);
ok(r2.invalid === "true" && r2.describedby === "error-login", `aria-invalid=${r2.invalid} · aria-describedby=${r2.describedby}`);
ok(r2.toasts === 0, `sin toast para un error de credenciales (toasts=${r2.toasts})`);

console.log("\n③ Segundo fallo seguido vuelve a sacudir; escribir borra el aviso");
await pag.fill("#password", "incorrecta");
await pag.click('button[type="submit"]');
await pag.waitForTimeout(60);
const sacude2 = await pag.evaluate(() => document.querySelector("[data-formulario-login]").classList.contains("animate-sacudida-kotan"));
ok(sacude2, `segunda sacudida (${sacude2})`);
await pag.waitForTimeout(700);
await pag.type("#password", "a");
const r3 = await pag.evaluate(() => ({ error: !!document.querySelector("[data-error-login]"), borde: document.querySelector("#password").closest(".rounded-2xl").className.includes("border-red") }));
ok(!r3.error && !r3.borde, `al escribir se limpia el aviso y el borde rojo (error=${r3.error}, rojo=${r3.borde})`);

console.log("\n④ Sin red: aviso bajo el campo + toast, y la contraseña NO se borra");
await pag.fill("#password", "sinred");
await pag.click('button[type="submit"]');
await pag.waitForSelector("[data-error-login]", { timeout: 5000 });
await pag.waitForTimeout(400);
const r4 = await pag.evaluate(() => ({
  mensaje: document.querySelector("[data-error-login]")?.textContent?.trim(),
  password: document.querySelector("#password").value,
  toasts: document.querySelectorAll("[data-sonner-toast]").length,
}));
ok(/Sin conexión/.test(r4.mensaje ?? ""), `mensaje: «${r4.mensaje}»`);
ok(r4.password === "sinred", `la contraseña se conserva («${r4.password}»)`);
ok(r4.toasts === 1, `toast presente (toasts=${r4.toasts})`);

console.log("\n⑤ Ojo: mostrar/ocultar la contraseña");
await pag.click('button[aria-label="Mostrar la contraseña"]');
const tipo1 = await pag.evaluate(() => document.querySelector("#password").type);
await pag.click('button[aria-label="Ocultar la contraseña"]');
const tipo2 = await pag.evaluate(() => document.querySelector("#password").type);
ok(tipo1 === "text" && tipo2 === "password", `type pasa a ${tipo1} y regresa a ${tipo2}`);

console.log("\n⑥ Contraseña correcta: entra a la app");
await pag.fill("#password", "correcta");
await pag.keyboard.press("Enter");
await pag.waitForSelector("aside", { timeout: 15000 });
await pag.waitForTimeout(1200);
const r6 = await pag.evaluate(() => ({
  ruta: location.pathname,
  login: !!document.querySelector("[data-tarjeta-login]"),
  logoMenu: !!document.querySelector('aside img[alt*="KOTAN"]'),
  logoRedondo: (document.querySelector('aside img[alt*="KOTAN"]')?.className ?? "").includes("rounded-full"),
}));
ok(r6.ruta === "/" && !r6.login, `redirigió a ${r6.ruta} y ya no hay tarjeta de login`);
ok(r6.logoMenu && !r6.logoRedondo, `el menú lleva el logo nuevo sin recorte circular`);
await pag.screenshot({ path: "/tmp/capturas/menu-logo-nuevo.png", clip: { x: 0, y: 0, width: 300, height: 220 } });
await pag.close();

console.log("\n⑦ Móvil 390×844: tarjeta completa, sin scroll horizontal, y la sacudida también");
const mov = await nav.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
mov.on("pageerror", (e) => errs.push(String(e.message).slice(0, 200)));
await mov.goto(BASE, { waitUntil: "load" });
await mov.evaluate(() => sessionStorage.setItem("banco-uid", "nadie"));
await mov.goto(BASE, { waitUntil: "load" });
await mov.waitForSelector("[data-tarjeta-login]", { timeout: 15000 });
await mov.waitForTimeout(900);
const r7 = await mov.evaluate(() => {
  const t = document.querySelector("[data-tarjeta-login]").getBoundingClientRect();
  return {
    dentro: t.left >= 0 && t.right <= window.innerWidth && t.top >= 0 && t.bottom <= window.innerHeight,
    ancho: Math.round(t.width), alto: Math.round(t.height),
    scrollX: document.documentElement.scrollWidth <= window.innerWidth,
    sinFoco: document.activeElement?.id !== "correo",
    ojo: (() => { const b = document.querySelector('button[aria-label="Mostrar la contraseña"]').getBoundingClientRect(); return Math.round(Math.min(b.width, b.height)); })(),
  };
});
ok(r7.dentro && r7.scrollX, `tarjeta ${r7.ancho}×${r7.alto} dentro de la pantalla, sin scroll horizontal`);
ok(r7.sinFoco, `en móvil no se abre el teclado solo (foco en correo=${!r7.sinFoco})`);
ok(r7.ojo >= 40, `botón del ojo ${r7.ojo}px (≥40)`);
await mov.screenshot({ path: "/tmp/capturas/login-movil.png" });
await mov.fill("#correo", "ana@kotan.mx");
await mov.fill("#password", "incorrecta");
await mov.click('button[type="submit"]');
await mov.waitForSelector("[data-error-login]", { timeout: 5000 });
await mov.waitForTimeout(800);
const r7b = await mov.evaluate(() => ({ password: document.querySelector("#password").value, mensaje: !!document.querySelector("[data-error-login]") }));
ok(r7b.password === "" && r7b.mensaje, `móvil: contraseña borrada y aviso visible`);
await mov.screenshot({ path: "/tmp/capturas/login-movil-error.png" });

console.log(`\nErrores de consola/página: ${errs.length}`);
errs.forEach((e) => console.log("   · " + e));
console.log(fallos === 0 ? "\nTODO OK" : `\n${fallos} FALLOS`);
await nav.close();
process.exit(fallos === 0 && errs.length === 0 ? 0 : 1);
