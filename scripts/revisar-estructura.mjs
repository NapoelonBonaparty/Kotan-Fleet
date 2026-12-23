// Revisa el orden del proyecto. No necesita instalar nada y sirve también en proyectos viejos:
//   node scripts/revisar-estructura.mjs            revisa; termina en error si algo no pasa
//   node scripts/revisar-estructura.mjs --fijar    anota lo que YA estaba mal (archivos gigantes, carpetas cruzadas): de ahí
//                                                  en adelante solo detiene lo nuevo. Una llave secreta nunca se anota.
// Viene de la plantilla del dueño. Cambia en dos cosas: aquí las funciones viven en src/modules (allá, en src/features) y
// también se anotan las fallas viejas que no son de tamaño.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, posix } from 'node:path';

const AVISO = 500;
const TOPE = 800;
const BASE = 'estructura-base.json';
const CODIGO = /\.(tsx?|jsx?|mjs|cjs|css|scss|html|py|kt|java|dart|rules|vue|svelte|sql)$/i;
// Librerías, pruebas, generados y datos no cuentan; una función del negocio (features/pruebas) sí. Misma expresión que aviso-tamano.cjs.
const NO_CUENTA = /(^|(?<!(^|\/)features)\/)(node_modules|dist|build|vendor|docs|maquetas|videos|output|tmp|_?respaldos?|tests?|pruebas?|e2e|__tests__|coverage|\.claude|generad[oa]s?|_*generated_*)\/|\.(test|spec|min|d|gen)\.|(^|\/)database\.types\.ts$|(^|\/)(prueba|test)[-_.][^/]*$|(^|[/._-])(generad[oa]s?|generated|semillas?|seeds?)[._-][^/]*$|(^|[/._-])datos[._-][^/]*\.(ts|js|mjs|cjs|py|sql)$|-lock\./i;
const LLAVE = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(sk|rk)_live_[0-9A-Za-z]{10,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}|\bsb_secret_[A-Za-z0-9_-]{20,}|\bAKIA(?![0-9A-Z]*EXAMPLE)[0-9A-Z]{16}\b|\bsk-(ant|proj)-[A-Za-z0-9_-]{20,}/;
// «App copy.tsx», «App - copia (2).tsx», «App (1).tsx», «App-old.tsx», «index.antes-de-x.html»: el grupo 1 es el nombre del original
const COPIA = /^(.+?)(?:[\s._-]+(?:copia|copy|backup|respaldo|bak|old|antes-de.*?)(?:[\s._-]*\d+)?(?:\s*\(\d+\))?|\s*\(\d+\))(\.(?:html|tsx?|jsx?|css|vue|svelte))$/i;
const raiz = process.cwd();
const fallas = [];
const avisos = [];

const git = (...a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C' } });
let archivos;
try {
  archivos = [...new Set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean))].filter((f) => statSync(join(raiz, f), { throwIfNoEntry: false })?.isFile());
} catch (e) {
  const queja = String(e.stderr || e.message).trim();
  if (e.code === 'ENOENT') console.error('FALLA: git no está instalado en esta computadora, o no lo encuentro.');
  else if (/not a git repository/.test(queja)) console.error('FALLA: esta carpeta no tiene git. Sin historial no hay respaldo: corra «git init» y haga el primer commit.');
  else console.error(`FALLA: git no quiso leer esta carpeta (el historial puede estar bien; no corra «git init»): ${queja.slice(0, 300)}`);
  process.exit(1);
}
if (!archivos.length) fallas.push('git no ve ningún archivo aquí: la carpeta está vacía, o la ignora un proyecto de más arriba.');
const hay = new Set(archivos);
const leer = (f) => readFileSync(join(raiz, f), 'utf8');
const lineas = (t) => t.split('\n').length - (t.endsWith('\n') ? 1 : 0);
let base = {};
let viejas = [];
try {
  if (existsSync(join(raiz, BASE))) ({ gigantes: base = {}, fallas: viejas = [] } = JSON.parse(leer(BASE).replace(/^\uFEFF/, ''))); // PowerShell agrega una marca (BOM) al principio
} catch {
  fallas.push(`${BASE} está dañado. Corra «node scripts/revisar-estructura.mjs --fijar» para rehacerlo.`);
}
const gigantes = {};

// Una carpeta «respaldos» es respaldo si guarda datos o el duplicado de un archivo del proyecto; con código propio o notas, no
function enCarpetaDeRespaldo(f) {
  const m = /^(.*\/)?_?(?:respaldos?|backup)\/(.+)$/i.exec(f);
  if (!m || /(^|\/)(src|app|functions|features)\//.test(m[1] || '')) return false; // dentro del código es una función del negocio
  if (/\.(csv|xlsx?|json|db|sqlite3?|dump|gz|tar|tgz)$/i.test(f)) return !/(^|\/)(package(-lock)?|tsconfig)\.json$/.test(f);
  if (/\.(md|txt)$/i.test(f)) return false;
  const partes = m[2].split('/'); // «respaldos/lunes/src/App.tsx» también es copia de «src/App.tsx»
  return hay.has((m[1] || '') + m[2]) || partes.some((_, i) => (i === 0 || i < partes.length - 1) && hay.has(partes.slice(i).join('/')));
}

// Contesta «si», «quiza» o nada. Seguro: lo dice la extensión, la carpeta, o el espacio o paréntesis que ponen Windows, la Mac y VS Code.
// «Recibo-copia.tsx» junto a «Recibo.tsx» puede ser la copia del cliente: solo se avisa. «copiar.ts» o «descargar-copia.tsx» pasan.
function esRespaldo(f) {
  const nombre = basename(f);
  const descarga = /(^|\/)(public|static)\//.test(f) && !/respaldo|backup|copia|copy/i.test(nombre); // un .zip que la página ofrece
  if (/\.(bak|old)$/i.test(f) || (/\.(zip|rar|7z)$/i.test(f) && !descarga) || enCarpetaDeRespaldo(f) || /^copia de /i.test(nombre)) return 'si';
  const m = COPIA.exec(nombre);
  if (!m) return '';
  const cola = nombre.slice(m[1].length);
  if (/[\s(]/.test(cola)) return 'si';
  if (!hay.has(f.slice(0, -nombre.length) + m[1] + m[2])) return '';
  return /^[._-]+(copia|copy|respaldo|backup)/i.test(cola) ? 'quiza' : 'si';
}

// PORT=3000 o ZONA=mx no abren nada. Se pide valor inofensivo Y nombre que no suene a clave (PIN=1234 sí es secreto)
const INOFENSIVO = /^(\d{1,5}|true|false|[a-z]{2}([-_][A-Z]{2})?|development|production|test|debug|info|warn|error|localhost|127\.0\.0\.1|America\/\w+)?$/;
const SUENA_A_CLAVE = /PIN|NIP|PASS|PWD|CLAVE|CONTRA|SECRET|TOKEN|KEY|LLAVE|CODIGO|AUTH/i;
function variableInofensiva(l) {
  const m = /^\s*(?:export\s+)?(\w+)\s*=\s*(["']?)(.*?)\2\s*$/.exec(l);
  return !!m && INOFENSIVO.test(m[3]) && (!m[3] || !SUENA_A_CLAVE.test(m[1]));
}

// Un .env que solo trae variables públicas (las que de todos modos viajan en la página) o inofensivas no es un secreto
function envConSecretos(f) {
  if (!/^\.env(\.|$)/.test(basename(f)) || /\.(example|sample|template|ejemplo|dist)$/.test(f)) return false;
  return leer(f).split(/\r?\n/).some((l) => /^\s*[^#\s]/.test(l) && !/^\s*(export\s+)?(VITE_|NEXT_PUBLIC_|PUBLIC_|EXPO_PUBLIC_|NODE_ENV)/.test(l) && !variableInofensiva(l));
}

// Quita los comentarios sin tocar los textos entre comillas (una dirección web también lleva «//»)
const sinComentarios = (t) => t.replace(/(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, (m, c) => (c ? ' ' : m));

function revisarCapas(f, t) {
  const mia = /^src\/(?:modules\/([^/]+)\/|(components|hooks|utils|services|lib|types|context|data)\/)/.exec(f);
  for (const [, de] of sinComentarios(t).matchAll(/(?:from\s*|import\s*\(?\s*|require\s*\(\s*)['"]([^'"]+)['"]/g)) {
    if (!/^src\/(infra|services)\//.test(f) && /^(firebase|@firebase|firebase-admin|@supabase|pg|mysql2?)(\/|$)|\/firebasejs\//.test(de)) fallas.push(`${f}: importa «${de}». Solo src/services habla con la base de datos.`);
    // La ruta de verdad, no su forma escrita: «../caja» puede ser otra función o una subcarpeta propia
    const ruta = de.startsWith('.') ? posix.join(posix.dirname(f), de) : de.replace(/^@\//, 'src/');
    const otra = /^src\/modules\/([^/]+)\/(?!index(?:\.\w+)?$)./.exec(ruta);
    if (mia && otra && otra[1] !== mia[1]) fallas.push(`${f}: ${mia[1] ? `la función «${mia[1]}»` : `«src/${mia[2]}»`} mete mano dentro de «${otra[1]}» (${ruta}). Úsela por su puerta (modules/${otra[1]}/index.ts) o pase lo común a src/components, src/hooks o src/utils.`);
  }
}

function revisarTamano(f, n) {
  if (n > TOPE) gigantes[f] = n;
  // Un gigante anotado que solo cambió de nombre o de carpeta no es uno nuevo
  const antes = base[f] || base[Object.keys(base).find((v) => !hay.has(v) && extname(v) === extname(f) && n <= base[v] && n >= base[v] * 0.9)];
  if (n > TOPE && !antes) fallas.push(`${f}: ${n} líneas; el tope es ${TOPE}. Saque una pieza a su propio archivo.`);
  else if (n > TOPE && n > antes) avisos.push(`${f}: ya era gigante y creció de ${antes} a ${n} líneas.`);
  else if (n > TOPE && !base[f]) avisos.push(`${f}: es un gigante ya anotado que cambió de lugar. Corra --fijar para anotar el nuevo.`);
  else if (n <= TOPE && base[f]) avisos.push(`${f}: ya se arregló (${n} líneas). Corra --fijar para quitarle el permiso de ser gigante.`);
  else if (n > AVISO && n <= TOPE) avisos.push(`${f}: ${n} líneas. Vaya buscando por dónde partirlo.`);
}

for (const f of archivos) {
  // 1. Respaldos dentro del proyecto: para eso está git
  const respaldo = esRespaldo(f);
  if (respaldo === 'quiza') avisos.push(`${f}: está junto a su original. Si es un respaldo, quítelo (git guarda el historial); si la página lo usa, déjelo.`);
  if (respaldo === 'si') fallas.push(`${f}: parece un respaldo. Compruebe que lo bueno ya está en git y entonces quítelo; el historial lo guarda.`);
  const codigo = CODIGO.test(f);
  if (/(^|\/)(node_modules|dist|vendor)\//.test(f) || statSync(join(raiz, f)).size > (codigo ? 20e6 : 1e6)) continue;
  const t = leer(f);
  // 2. Tamaño
  if (codigo && !NO_CUENTA.test(f)) revisarTamano(f, lineas(t));
  // 3. Capas: solo src/infra habla con la base, y una función usa a otra por su puerta (su index.ts), no por dentro
  if (/^src\/.*\.(tsx?|jsx?|mjs|vue|svelte)$/.test(f)) revisarCapas(f, t);
  // 4. Llaves secretas, en cualquier archivo de texto: la de administrador de Firebase viene en un .json
  if (!t.includes('\0') && LLAVE.test(t)) fallas.push(`${f}: trae una llave secreta. Sáquela del proyecto (a .env) y cámbiela: una llave que ya se guardó en git se da por perdida.`);
  else if (envConSecretos(f)) fallas.push(`${f}: git está viendo este archivo de claves. Agréguelo a .gitignore; si ya se subió, quítelo con «git rm --cached» y cambie las claves.`);
}

// 5. Instrucciones para Claude: que existan y que no se vuelvan un diario
const guia = ['CLAUDE.md', '.claude/CLAUDE.md'].find((f) => existsSync(join(raiz, f)));
if (!guia) fallas.push('Falta CLAUDE.md: sin él, cada sesión empieza adivinando cómo se trabaja aquí.');
else if (leer(guia).length > 10000) avisos.push(`${guia}: ${leer(guia).length} caracteres. Pase la historia a docs/historia.md.`);

// Lo que ya estaba mal cuando se puso esta revisión no detiene; lo nuevo sí. Una llave o un .env a la vista detiene siempre
const NUNCA_SE_ANOTA = /llave secreta|archivo de claves|está dañado|git no ve/;
const unicas = [...new Set(fallas)];

if (process.argv.includes('--fijar')) {
  const anotar = unicas.filter((x) => !NUNCA_SE_ANOTA.test(x) && !/ el tope es /.test(x)).sort();
  writeFileSync(join(raiz, BASE), JSON.stringify({ gigantes, fallas: anotar }, null, 2) + '\n');
  for (const x of unicas) if (NUNCA_SE_ANOTA.test(x) && !/está dañado/.test(x)) console.log('OJO, esto no lo arregla --fijar: ' + x);
  console.log(`Anotados ${Object.keys(gigantes).length} archivos gigantes y ${anotar.length} fallas viejas en ${BASE}. De aquí en adelante solo detiene lo nuevo.`);
  process.exit(0);
}
const nuevas = unicas.filter((x) => NUNCA_SE_ANOTA.test(x) || !viejas.includes(x));
for (const x of viejas) if (!unicas.includes(x)) avisos.push(`ya se arregló: «${x}» Corra --fijar para quitarla de la lista.`);
for (const a of avisos) console.log('aviso: ' + a);
for (const x of nuevas) console.error('FALLA: ' + x);
const resumen = `${avisos.length} aviso(s), ${unicas.length - nuevas.length} falla(s) vieja(s) anotada(s)`;
console.log(nuevas.length ? `Estructura: ${nuevas.length} falla(s) nueva(s), ${resumen}` : `Estructura en orden (${archivos.length} archivos, ${resumen})`);
process.exit(nuevas.length ? 1 : 0);
