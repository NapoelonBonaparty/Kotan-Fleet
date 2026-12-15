/**
 * FIRESTORE FALSO EN MEMORIA — banco de pruebas del paso 54.
 *
 * No es un mock de los servicios: es un reemplazo del SDK, de modo que el código de KOTAN que se
 * ejecuta contra él es EL REAL, sin una línea modificada. Si una consulta está mal escrita, si un
 * `where` no trae lo que la pantalla espera, o si el estado de cuenta se desincroniza, aquí se ve.
 *
 * Además CUENTA LECTURAS igual que las cobra Firestore: documentos entregados por el servidor.
 * Un listener que ya existe sobre la misma consulta se comparte y no vuelve a cobrar — que es
 * justo la propiedad de la que depende toda la optimización del paso 53.
 */

// ─────────────────────────────────────────────────────────── contador
export const contador = {
  lecturas: 0,
  porConsulta: new Map<string, number>(),
  targets: new Map<string, number>(), // consulta -> cuántos listeners la comparten
  registrar(clave: string, cuantos: number) {
    this.lecturas += cuantos;
    this.porConsulta.set(clave, (this.porConsulta.get(clave) ?? 0) + cuantos);
  },
  reiniciar() {
    this.lecturas = 0;
    this.porConsulta.clear();
  },
};

// ─────────────────────────────────────────────────────────── Timestamp
export class Timestamp {
  constructor(public seconds: number, public nanoseconds: number) {}
  static now() { return Timestamp.fromDate(new Date()); }
  static fromDate(d: Date) { return new Timestamp(Math.floor(d.getTime() / 1000), 0); }
  static fromMillis(ms: number) { return new Timestamp(Math.floor(ms / 1000), 0); }
  toDate() { return new Date(this.seconds * 1000); }
  toMillis() { return this.seconds * 1000; }
  isEqual(o: Timestamp) { return o instanceof Timestamp && o.seconds === this.seconds; }
  valueOf() { return this.seconds; }
}

const CENTINELA_SERVIDOR = { __centinela: "serverTimestamp" } as const;
const CENTINELA_BORRAR = { __centinela: "deleteField" } as const;
export const serverTimestamp = () => CENTINELA_SERVIDOR;
export const deleteField = () => CENTINELA_BORRAR;
export const arrayUnion = (...valores: unknown[]) => ({ __centinela: "arrayUnion", valores });
export const arrayRemove = (...valores: unknown[]) => ({ __centinela: "arrayRemove", valores });
export const increment = (n: number) => ({ __centinela: "increment", n });

// ─────────────────────────────────────────────────────────── almacén
type Doc = Record<string, unknown>;
const almacen = new Map<string, Doc>();   // "coleccion/id" o "col/id/sub/id2"
let contadorIds = 0;
const nuevoId = () => `id${(++contadorIds).toString().padStart(6, "0")}`;

export function _sembrar(ruta: string, datos: Doc) { almacen.set(ruta, resolverCentinelas(ruta, datos)); }
export function _volcado() { return new Map(almacen); }
export function _limpiar() { almacen.clear(); contadorIds = 0; }
export function _contar(coleccion: string) {
  return [...almacen.keys()].filter((k) => k.startsWith(coleccion + "/") && k.split("/").length === 2).length;
}

function resolverCentinelas(ruta: string, datos: Doc): Doc {
  const previo = almacen.get(ruta) ?? {};
  const salida: Doc = { ...datos };
  for (const [k, v] of Object.entries(datos)) {
    const c = v as { __centinela?: string; valores?: unknown[]; n?: number };
    if (c && typeof c === "object" && c.__centinela) {
      if (c.__centinela === "serverTimestamp") salida[k] = Timestamp.now();
      else if (c.__centinela === "deleteField") delete salida[k];
      else if (c.__centinela === "arrayUnion") {
        const base = Array.isArray(previo[k]) ? (previo[k] as unknown[]) : [];
        salida[k] = [...new Set([...base, ...(c.valores ?? [])])];
      } else if (c.__centinela === "arrayRemove") {
        const base = Array.isArray(previo[k]) ? (previo[k] as unknown[]) : [];
        salida[k] = base.filter((x) => !(c.valores ?? []).includes(x));
      } else if (c.__centinela === "increment") {
        salida[k] = ((previo[k] as number) ?? 0) + (c.n ?? 0);
      }
    }
    if (salida[k] === undefined) delete salida[k]; // ignoreUndefinedProperties: true
  }
  return salida;
}

/** Un update de verdad: lo que no viene se conserva, y `deleteField()` quita el campo guardado. */
function actualizar(ruta: string, datos: Doc) {
  const nuevo: Doc = { ...almacen.get(ruta)!, ...resolverCentinelas(ruta, datos) };
  for (const [k, v] of Object.entries(datos)) if (v === CENTINELA_BORRAR) delete nuevo[k];
  almacen.set(ruta, nuevo);
}

// ─────────────────────────────────────────────────────────── referencias
export interface RefDoc { __tipo: "doc"; path: string; id: string; parent: RefCol }
export interface RefCol { __tipo: "col"; path: string; id: string }

export function collection(_db: unknown, ...segmentos: string[]): RefCol {
  const path = segmentos.join("/");
  return { __tipo: "col", path, id: segmentos[segmentos.length - 1] };
}
export function doc(dbOrCol: unknown, ...segmentos: string[]): RefDoc {
  if (dbOrCol && (dbOrCol as RefCol).__tipo === "col") {
    const col = dbOrCol as RefCol;
    const id = segmentos[0] ?? nuevoId();
    return { __tipo: "doc", path: `${col.path}/${id}`, id, parent: col };
  }
  const path = segmentos.join("/");
  const partes = path.split("/");
  return { __tipo: "doc", path, id: partes[partes.length - 1], parent: { __tipo: "col", path: partes.slice(0, -1).join("/"), id: partes[partes.length - 2] } };
}

// ─────────────────────────────────────────────────────────── consultas
interface Restriccion { tipo: "where" | "orderBy" | "limit"; campo?: string; op?: string; valor?: unknown; dir?: string; n?: number }
export interface Consulta { __tipo: "query"; col: RefCol; restricciones: Restriccion[]; clave: string }

export const where = (campo: string, op: string, valor: unknown): Restriccion => ({ tipo: "where", campo, op, valor });
export const orderBy = (campo: string, dir: "asc" | "desc" = "asc"): Restriccion => ({ tipo: "orderBy", campo, dir });
export const limit = (n: number): Restriccion => ({ tipo: "limit", n });

function claveDe(col: RefCol, restricciones: Restriccion[]) {
  return col.path + "|" + restricciones.map((r) =>
    r.tipo === "where" ? `w:${r.campo}${r.op}${JSON.stringify(r.valor instanceof Timestamp ? r.valor.seconds : r.valor)}`
    : r.tipo === "orderBy" ? `o:${r.campo}:${r.dir}` : `l:${r.n}`).join(",");
}

export function query(base: RefCol | Consulta, ...restricciones: Restriccion[]): Consulta {
  const col = (base as Consulta).__tipo === "query" ? (base as Consulta).col : (base as RefCol);
  const previas = (base as Consulta).__tipo === "query" ? (base as Consulta).restricciones : [];
  const todas = [...previas, ...restricciones];
  return { __tipo: "query", col, restricciones: todas, clave: claveDe(col, todas) };
}

function valorDe(d: Doc, campo: string): unknown { return d[campo]; }
function comparar(a: unknown, b: unknown): number {
  const na = a instanceof Timestamp ? a.toMillis() : a;
  const nb = b instanceof Timestamp ? b.toMillis() : b;
  if (na == null && nb == null) return 0;
  if (na == null) return -1;
  if (nb == null) return 1;
  if (typeof na === "number" && typeof nb === "number") return na - nb;
  return String(na).localeCompare(String(nb), "es");
}

function ejecutar(c: Consulta): { id: string; ref: RefDoc; datos: Doc }[] {
  const prefijo = c.col.path + "/";
  let filas = [...almacen.entries()]
    .filter(([k]) => k.startsWith(prefijo) && k.slice(prefijo.length).split("/").length === 1)
    .map(([k, datos]) => ({ id: k.slice(prefijo.length), ref: doc(null, k), datos }));

  for (const r of c.restricciones) {
    if (r.tipo !== "where") continue;
    filas = filas.filter(({ datos }) => {
      const v = valorDe(datos, r.campo!);
      switch (r.op) {
        case "==": return v instanceof Timestamp && r.valor instanceof Timestamp ? v.toMillis() === r.valor.toMillis() : v === r.valor;
        case "!=": return v !== r.valor;
        case ">=": return comparar(v, r.valor) >= 0;
        case ">": return comparar(v, r.valor) > 0;
        case "<=": return comparar(v, r.valor) <= 0;
        case "<": return comparar(v, r.valor) < 0;
        case "in": return Array.isArray(r.valor) && (r.valor as unknown[]).includes(v);
        case "not-in": return Array.isArray(r.valor) && !(r.valor as unknown[]).includes(v);
        case "array-contains": return Array.isArray(v) && v.includes(r.valor);
        case "array-contains-any": return Array.isArray(v) && Array.isArray(r.valor) && (r.valor as unknown[]).some((x) => v.includes(x));
        default: return true;
      }
    });
  }
  // Firestore excluye los documentos SIN el campo de orderBy. Replicarlo importa: es una fuente
  // clásica de "mi documento no aparece" que un mock ingenuo esconde.
  for (const r of c.restricciones) {
    if (r.tipo !== "orderBy") continue;
    filas = filas.filter(({ datos }) => datos[r.campo!] !== undefined);
    filas.sort((a, b) => comparar(valorDe(a.datos, r.campo!), valorDe(b.datos, r.campo!)) * (r.dir === "desc" ? -1 : 1));
  }
  const lim = c.restricciones.find((r) => r.tipo === "limit");
  if (lim) filas = filas.slice(0, lim.n);
  return filas;
}

// ─────────────────────────────────────────────────────────── instantáneas
function instantaneaDoc(id: string, ref: RefDoc, datos: Doc | undefined) {
  return {
    id, ref, exists: () => datos !== undefined, data: () => datos,
    get: (c: string) => datos?.[c],
    metadata: { hasPendingWrites: false, fromCache: false },
  };
}
function instantaneaConsulta(filas: { id: string; ref: RefDoc; datos: Doc }[]) {
  const docs = filas.map((f) => instantaneaDoc(f.id, f.ref, f.datos));
  return { docs, size: docs.length, empty: docs.length === 0, forEach: (fn: (d: unknown) => void) => docs.forEach(fn), metadata: { hasPendingWrites: false, fromCache: false } };
}

// ─────────────────────────────────────────────────────────── listeners
interface Suscriptor { clave: string; consulta?: Consulta; refDoc?: RefDoc; cb: (s: unknown) => void; primeraVez: boolean }
const suscriptores = new Set<Suscriptor>();

export function onSnapshot(objetivo: Consulta | RefDoc, ...resto: unknown[]) {
  const cb = resto.find((r) => typeof r === "function") as (s: unknown) => void;
  const errCb = resto.filter((r) => typeof r === "function")[1] as ((e: unknown) => void) | undefined;
  void errCb;
  const esDoc = (objetivo as RefDoc).__tipo === "doc";
  const clave = esDoc ? (objetivo as RefDoc).path : (objetivo as Consulta).clave;

  const s: Suscriptor = { clave, cb, primeraVez: true, ...(esDoc ? { refDoc: objetivo as RefDoc } : { consulta: objetivo as Consulta }) };
  suscriptores.add(s);
  contador.targets.set(clave, (contador.targets.get(clave) ?? 0) + 1);
  emitirA(s);
  return () => {
    suscriptores.delete(s);
    contador.targets.set(clave, Math.max(0, (contador.targets.get(clave) ?? 1) - 1));
  };
}

function emitirA(s: Suscriptor) {
  if (s.refDoc) {
    if (s.primeraVez) { contador.registrar(s.clave, 1); s.primeraVez = false; }
    s.cb(instantaneaDoc(s.refDoc.id, s.refDoc, almacen.get(s.refDoc.path)));
    return;
  }
  const filas = ejecutar(s.consulta!);
  if (s.primeraVez) {
    // Cobra SOLO si este es el primer listener vivo de esta consulta: si otro ya la tenía
    // abierta, Firestore comparte el target y no re-descarga. Es la propiedad que sostiene el paso 53.
    const compartidos = contador.targets.get(s.clave) ?? 1;
    if (compartidos <= 1) contador.registrar(s.clave, filas.length);
    s.primeraVez = false;
  }
  s.cb(instantaneaConsulta(filas));
}

function notificar(rutasTocadas: string[]) {
  for (const s of suscriptores) {
    if (s.refDoc) { if (rutasTocadas.includes(s.refDoc.path)) s.cb(instantaneaDoc(s.refDoc.id, s.refDoc, almacen.get(s.refDoc.path))); continue; }
    const prefijo = s.consulta!.col.path + "/";
    if (!rutasTocadas.some((r) => r.startsWith(prefijo))) continue;
    // Un cambio entrega solo los documentos modificados: así se cobra en Firestore, y así se ve
    // que navegar por la app con la caché caliente no vuelve a pagar la colección entera.
    contador.registrar(s.consulta!.clave, rutasTocadas.filter((r) => r.startsWith(prefijo)).length);
    s.cb(instantaneaConsulta(ejecutar(s.consulta!)));
  }
}

// ─────────────────────────────────────────────────────────── lecturas puntuales
export async function getDocs(c: Consulta) {
  const filas = ejecutar(c);
  contador.registrar("getDocs:" + c.clave, filas.length);
  return instantaneaConsulta(filas);
}
export const getDocsFromServer = getDocs;
export async function getDoc(r: RefDoc) {
  contador.registrar("getDoc:" + r.path, 1);
  return instantaneaDoc(r.id, r, almacen.get(r.path));
}
export const getDocFromServer = getDoc;
export async function getCountFromServer(c: Consulta) {
  contador.registrar("count:" + c.clave, 1); // agregación = 1 lectura, sin importar cuántos cuente
  return { data: () => ({ count: ejecutar(c).length }) };
}

// ─────────────────────────────────────────────────────────── escrituras
export async function addDoc(col: RefCol, datos: Doc) {
  const ref = doc(col);
  almacen.set(ref.path, resolverCentinelas(ref.path, datos));
  notificar([ref.path]);
  return ref;
}
export async function setDoc(ref: RefDoc, datos: Doc, opciones?: { merge?: boolean }) {
  const base = opciones?.merge ? (almacen.get(ref.path) ?? {}) : {};
  almacen.set(ref.path, { ...base, ...resolverCentinelas(ref.path, datos) });
  notificar([ref.path]);
}
export async function updateDoc(ref: RefDoc, datos: Doc) {
  if (!almacen.has(ref.path)) throw Object.assign(new Error("No document to update: " + ref.path), { code: "not-found" });
  actualizar(ref.path, datos);
  notificar([ref.path]);
}
export async function deleteDoc(ref: RefDoc) { almacen.delete(ref.path); notificar([ref.path]); }

export function writeBatch(_db: unknown) {
  const ops: (() => void)[] = [];
  const tocadas: string[] = [];
  const api = {
    set(ref: RefDoc, datos: Doc, opciones?: { merge?: boolean }) {
      ops.push(() => almacen.set(ref.path, { ...(opciones?.merge ? almacen.get(ref.path) ?? {} : {}), ...resolverCentinelas(ref.path, datos) }));
      tocadas.push(ref.path); return api;
    },
    update(ref: RefDoc, datos: Doc) {
      ops.push(() => {
        if (!almacen.has(ref.path)) throw Object.assign(new Error("No document to update: " + ref.path), { code: "not-found" });
        actualizar(ref.path, datos);
      });
      tocadas.push(ref.path); return api;
    },
    delete(ref: RefDoc) { ops.push(() => almacen.delete(ref.path)); tocadas.push(ref.path); return api; },
    async commit() {
      if (ops.length > 500) throw new Error("writeBatch: máximo 500 operaciones");
      ops.forEach((o) => o());   // atómico: si una truena, se propaga
      notificar(tocadas);
    },
  };
  return api;
}

export async function runTransaction(_db: unknown, fn: (tx: unknown) => Promise<unknown>) {
  const tocadas: string[] = [];
  const tx = {
    async get(ref: RefDoc) { contador.registrar("tx:" + ref.path, 1); return instantaneaDoc(ref.id, ref, almacen.get(ref.path)); },
    set(ref: RefDoc, datos: Doc, o?: { merge?: boolean }) { almacen.set(ref.path, { ...(o?.merge ? almacen.get(ref.path) ?? {} : {}), ...resolverCentinelas(ref.path, datos) }); tocadas.push(ref.path); return tx; },
    update(ref: RefDoc, datos: Doc) {
      if (!almacen.has(ref.path)) throw Object.assign(new Error("No document to update: " + ref.path), { code: "not-found" });
      actualizar(ref.path, datos); tocadas.push(ref.path); return tx;
    },
    delete(ref: RefDoc) { almacen.delete(ref.path); tocadas.push(ref.path); return tx; },
  };
  const r = await fn(tx);
  notificar(tocadas);
  return r;
}

// ─────────────────────────────────────────────────────────── stubs de arranque
export const initializeFirestore = () => ({ __falso: true });
export const getFirestore = initializeFirestore;
export const persistentLocalCache = () => ({});
export const persistentMultipleTabManager = () => ({});
export const enableIndexedDbPersistence = async () => {};
export const connectFirestoreEmulator = () => {};
export const collectionGroup = (_db: unknown, id: string): RefCol => ({ __tipo: "col", path: id, id });
export const documentId = () => "__name__";
export const startAfter = (..._a: unknown[]): Restriccion => ({ tipo: "limit", n: 1e9 });
export const onSnapshotsInSync = () => () => {};
export const waitForPendingWrites = async () => {};
export const FieldValue = {};
export class GeoPoint { constructor(public latitude: number, public longitude: number) {} }
