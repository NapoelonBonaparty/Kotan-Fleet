import { readFileSync } from "node:fs";

import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { apagar, baseDe, deja, NADIE, PERSONAS, prender, reponerPersonas, sembrar, uidDe, type Persona } from "./apoyo.ts";
import { COLECCIONES } from "./colecciones.ts";

beforeAll(prender);
beforeEach(reponerPersonas);
afterAll(apagar);

/** Las rutas que abre firestore.rules, con {} en lugar de cada documento. */
function rutasDeLasReglas(): string[] {
  const texto = readFileSync("firestore.rules", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  const pila: string[] = [];
  const rutas: string[] = [];
  for (const [parte, ruta] of texto.matchAll(/match\s+(\/\S+)\s*\{|\{|\}/g)) {
    if (parte === "}") pila.pop();
    else {
      pila.push(ruta ?? "");
      if (ruta) rutas.push(pila.join(""));
    }
  }
  return rutas
    .map((r) => r.replace("/databases/{database}/documents", ""))
    .filter((r) => r && !/^\/\{\w+=\*\*\}$/.test(r)) // un «todo lo demás» lo cubre la prueba de la colección inventada
    .map((r) => r.slice(1).replace(/\{[^}]*\}/g, "{}"));
}

/** Prueba a las seis personas a la vez, cada una sobre su propio documento para que no se estorben. */
async function quienesPueden(ruta: string, datos: object | null, intentar: (db: Firestore, ruta: string) => Promise<unknown>) {
  const rutaDe = (p: Persona) => `${ruta}-${datos ? "hecho" : "nuevo"}-${PERSONAS.indexOf(p)}`;
  if (datos) await sembrar(Object.fromEntries(PERSONAS.map((p) => [rutaDe(p), datos])));
  const respuestas = await Promise.all(PERSONAS.map((p) => deja(intentar(baseDe(p), rutaDe(p)))));
  return PERSONAS.filter((_, i) => respuestas[i]);
}

it("toda colección de firestore.rules tiene su renglón en colecciones.ts, y al revés", () => {
  expect(rutasDeLasReglas().sort()).toEqual(Object.keys(COLECCIONES).sort());
});

describe.each(Object.entries(COLECCIONES))("%s", (llave, c) => {
  const ruta = llave.replaceAll("{}", "d1");

  it("leer", async () => {
    expect(await quienesPueden(ruta, c.datos, (db, r) => getDoc(doc(db, r)))).toEqual(c.leer);
    expect(await quienesPueden(ruta, c.datos, (db, r) => getDocs(collection(db, r.slice(0, r.lastIndexOf("/")))))).toEqual(c.leer);
  });
  it("crear", async () => {
    expect(await quienesPueden(ruta, null, (db, r) => setDoc(doc(db, r), c.datos))).toEqual(c.crear);
  });
  it("cambiar", async () => {
    expect(await quienesPueden(ruta, c.datos, (db, r) => updateDoc(doc(db, r), c.cambio))).toEqual(c.cambiar);
  });
  it("borrar", async () => {
    expect(await quienesPueden(ruta, c.datos, (db, r) => deleteDoc(doc(db, r)))).toEqual(c.borrar);
  });
});

it("una colección que nadie previó está cerrada para todos", async () => {
  const [ruta, datos] = ["coleccion_inventada/d1", { a: 1 }];
  expect(await quienesPueden(ruta, datos, (db, r) => getDoc(doc(db, r)))).toEqual(NADIE);
  expect(await quienesPueden(ruta, datos, (db, r) => setDoc(doc(db, r), { a: 2 }))).toEqual(NADIE);
});

describe("la cuenta propia", () => {
  const mia = (cambio: object, de: Persona = "técnico") => deja(updateDoc(doc(baseDe("técnico"), `usuarios/${uidDe(de)}`), cambio));

  it("cada quien sella su propio último acceso", async () => expect(await mia({ ultimoLogin: 1 })).toBe(true));
  it("nadie sella el de otro", async () => expect(await mia({ ultimoLogin: 1 }, "cabina")).toBe(false));
  it("nadie se sube de puesto", async () => expect(await mia({ rol: "ADMIN" })).toBe(false));
  it("ni escondiéndolo junto al último acceso", async () => expect(await mia({ ultimoLogin: 1, rol: "ADMIN" })).toBe(false));
  it("nadie se abre módulos solo", async () => expect(await mia({ modulosPermitidos: ["FINANZAS"] })).toBe(false));
  it("quien está de baja no se reactiva", async () => {
    expect(await deja(updateDoc(doc(baseDe("dado de baja"), `usuarios/${uidDe("dado de baja")}`), { activo: true }))).toBe(false);
  });
});

/** Cambios que se niegan aunque la persona sí pueda cambiar otras cosas de ese documento. */
const CAMBIOS_NEGADOS: [string, Persona, string, Record<string, unknown>][] = [
  ["el técnico no toca la cuota", "técnico", "vehiculos/{}", { cuotaMensual: 0 }],
  ["el técnico no toca desde cuándo se cobra", "técnico", "vehiculos/{}", { fechaInicioCobro: null }],
  ["el técnico no marca meses como pagados", "técnico", "vehiculos/{}", { periodosPagados: ["2026-12"] }],
  ["el técnico no cambia de dueño una unidad", "técnico", "vehiculos/{}", { clienteId: "c2" }],
  ["una cuota no puede ser texto", "admin", "vehiculos/{}", { cuotaMensual: "300" }],
  ["una cuota no puede ser negativa", "admin", "vehiculos/{}", { cuotaMensual: -1 }],
  ["un pago no puede quedar en cero", "admin", "pagos/{}", { monto: 0 }],
  ["un pago no puede ser texto", "admin", "pagos/{}", { monto: "300" }],
  ["no hay roles inventados", "admin", "usuarios/{}", { rol: "JEFE" }],
  ["un cliente no lleva estatus inventado", "admin", "clientes/{}", { estatus: "Otro" }],
  ["el técnico no cambia el costo de un artículo", "técnico", "articulos/{}", { costoUnitario: 1 }],
  ["la existencia no baja de cero", "técnico", "articulos/{}", { existencia: -1 }],
  ["el técnico no cambia el costo de una línea", "técnico", "lineas_sim/{}", { costoMensual: 1 }],
  ["un GPS no lleva estatus inventado", "admin", "dispositivos_gps/{}", { estatus: "PERDIDO" }],
  ["una orden no lleva estatus inventado", "admin", "mantenimientos/{}", { estatus: "LISTO" }],
];

it.each(CAMBIOS_NEGADOS)("%s", async (_que, persona, llave, cambio) => {
  const ruta = llave.replaceAll("{}", "d1");
  await sembrar({ [ruta]: COLECCIONES[llave].datos });
  expect(await deja(updateDoc(doc(baseDe(persona), ruta), cambio))).toBe(false);
});

/** Altas que se niegan hasta al administrador, porque el dato viene mal. */
const ALTAS_NEGADAS: [string, string, Record<string, unknown>][] = [
  ["un pago negativo", "pagos/{}", { monto: -300 }],
  ["un pago sin cliente", "pagos/{}", { clienteId: "" }],
  ["un usuario con rol inventado", "usuarios/{}", { rol: "JEFE" }],
  ["un cliente sin nombre", "clientes/{}", { nombreCompleto: "" }],
  ["una unidad con cuota de texto", "vehiculos/{}", { cuotaMensual: "300" }],
  ["un artículo que nace con existencia, sin movimiento que la explique", "articulos/{}", { existencia: 5 }],
  ["un movimiento de inventario negativo", "movimientos_inventario/{}", { cantidad: -1 }],
  ["una línea con compañía inventada", "lineas_sim/{}", { carrier: "Otra" }],
  ["un GPS sin IMEI", "dispositivos_gps/{}", { imei: "" }],
  ["un evento de historial sin GPS", "historial_gps_traspasos/{}", { gpsId: "" }],
  ["una orden sin unidad", "mantenimientos/{}", { vehiculoId: "" }],
];

it.each(ALTAS_NEGADAS)("no se da de alta %s", async (_que, llave, mal) => {
  const ruta = llave.replaceAll("{}", "nuevo");
  expect(await deja(setDoc(doc(baseDe("admin"), ruta), { ...COLECCIONES[llave].datos, ...mal }))).toBe(false);
});
