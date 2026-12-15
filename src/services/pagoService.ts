import {
  arrayUnion,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import type { ConceptoPago, MetodoPago, Pago, Vehiculo } from "@/types";

/**
 * Pagos + estado de cuenta denormalizado (paso 53).
 *
 * ── LA IDEA ──────────────────────────────────────────────────────────────────────────────────
 * La cartera vencida ya NO se calcula recorriendo la colección `pagos` (que crece para siempre:
 * a 300 cobros/mes son miles de lecturas en cada apertura de Finanzas o Dashboard). Cada
 * vehículo lleva su lista `periodosPagados: ["2026-07", ...]`, mantenida AQUÍ, en el mismo lote
 * atómico que escribe el pago. Finanzas y Dashboard leen vehículos — que ya estaban suscritos —
 * y la cartera sale con CERO lecturas extra. En el plan Spark esa es la diferencia entre
 * desbordar el límite diario y no acercarse.
 *
 * ── POR QUÉ ES CORRECTO ──────────────────────────────────────────────────────────────────────
 * El formulario de pago valida que un mes no se cobre dos veces para el mismo vehículo
 * (`periodosYaCobrados` en PaymentFormDialog). Con esa invariante, `arrayUnion` al registrar es
 * el inverso exacto de recalcular al corregir/borrar, y la lista del vehículo es igual al set
 * que antes se armaba leyendo todos los pagos. `recalcularEstadosCuenta` reconstruye todo desde
 * el servidor cuando haga falta (migración inicial o auto-reparación).
 *
 * ── LA REGLA DE ORO DE ESTE ARCHIVO ──────────────────────────────────────────────────────────
 * REGISTRAR debe funcionar sin conexión (cobra la oficina, pero también el celular en campo):
 * usa transformaciones (`arrayUnion`) que Firestore encola y aplica solo. CORREGIR y BORRAR son
 * acciones raras de oficina y piden conexión: reconstruyen la lista desde el servidor
 * (`getDocsFromServer`) ANTES de escribir nada, porque para reescribir la verdad primero hay que
 * leerla — un recálculo desde una caché a medias grabaría meses pagados de menos y la app
 * cobraría de más. Si no hay señal, fallan claro y no escriben NADA.
 */

export interface PagoFormData {
  clienteId: string;
  vehiculoIds: string[];
  concepto: ConceptoPago;
  /** Solo se guarda cuando concepto === "Mensualidad"; para cualquier otro concepto se ignora. */
  periodos: string[];
  monto: number;
  metodoPago: MetodoPago;
  /** "YYYY-MM-DD" del input type="date". */
  fechaPagoStr: string;
  referencia?: string;
  notas?: string;
}

function fechaPagoATimestamp(fechaStr: string): Timestamp {
  // Mediodía local evita que la fecha "se corra" un día por la conversión a UTC (mismo patrón que mantenimientoService.ts).
  return Timestamp.fromDate(new Date(`${fechaStr}T12:00:00`));
}

// ─────────────────────────────────────────────────────────────────── suscripciones

/**
 * TODOS los pagos, sin tope. Es la escotilla de escape — el botón «cargar todo el historial» de
 * Finanzas y Reportes — y se paga su costo completo SOLO cuando alguien la pide. Ninguna
 * pantalla la abre por defecto. (Y aquí no puede ir un `limit()`: paso 52, deuda fantasma.)
 */
export function subscribePagos(onData: (pagos: Pago[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.PAGOS), orderBy("fechaPago", "desc"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Pago, "id">) }))), onError);
}

/**
 * Los pagos con `fechaPago` desde `corte` — la ventana por defecto de Finanzas y Reportes.
 *
 * OJO: pásale SIEMPRE uno de los cortes de `lib/ventanas.ts`, nunca un `Timestamp.now()` propio:
 * los cortes compartidos hacen que todas las pantallas pidan la MISMA consulta y Firestore
 * comparta un solo listener. Rango + orden sobre el mismo campo = índice automático, sin
 * configurar nada.
 *
 * Esta ventana alimenta SOLO vistas (tabla de historial, KPI de ingresos del mes, «cobros
 * recientes» del cliente). La cartera vencida NUNCA sale de aquí — sale de
 * `vehiculo.periodosPagados` — así que recortar la ventana no puede inventar deuda.
 */
export function subscribePagosDesde(corte: Timestamp, onData: (pagos: Pago[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.PAGOS), where("fechaPago", ">=", corte), orderBy("fechaPago", "desc"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Pago, "id">) }))), onError);
}

/** Ordena en memoria por fecha de pago, más reciente primero (las consultas por entidad no traen orderBy para no pedir índice compuesto). */
function ordenaPorFechaDesc(pagos: Pago[]): Pago[] {
  return [...pagos].sort((a, b) => (b.fechaPago?.toMillis() ?? 0) - (a.fechaPago?.toMillis() ?? 0));
}

/**
 * Los pagos de UN cliente — para su expediente. Lee exactamente los documentos de ese cliente
 * (decenas), no la colección entera (miles). `where` de un solo campo = índice automático; el
 * orden se hace en memoria.
 */
export function subscribePagosDeCliente(clienteId: string, onData: (pagos: Pago[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.PAGOS), where("clienteId", "==", clienteId));
  return onSnapshot(
    q,
    (snap) => onData(ordenaPorFechaDesc(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Pago, "id">) })))),
    onError,
  );
}

/** Los pagos que incluyen a UN vehículo — para su expediente. Mismo razonamiento que por cliente. */
export function subscribePagosDeVehiculo(vehiculoId: string, onData: (pagos: Pago[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.PAGOS), where("vehiculoIds", "array-contains", vehiculoId));
  return onSnapshot(
    q,
    (snap) => onData(ordenaPorFechaDesc(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Pago, "id">) })))),
    onError,
  );
}

// ─────────────────────────────────────────────────────────────────── escrituras

function documentoDePago(data: PagoFormData, registradoPorUid?: string) {
  return {
    clienteId: data.clienteId,
    vehiculoIds: data.vehiculoIds,
    concepto: data.concepto,
    periodos: data.concepto === "Mensualidad" ? data.periodos : [],
    monto: data.monto,
    metodoPago: data.metodoPago,
    fechaPago: fechaPagoATimestamp(data.fechaPagoStr),
    referencia: data.referencia?.trim() || undefined,
    notas: data.notas?.trim() || undefined,
    ...(registradoPorUid ? { registradoPorUid, creadoEn: serverTimestamp() } : {}),
  };
}

/**
 * Registra el pago Y abona sus meses al `periodosPagados` de cada vehículo, en UN lote atómico.
 *
 * `setsAbsolutos` cubre el caso del vehículo todavía sin inicializar: el formulario ya calculó
 * su lista completa (leyó los pagos del cliente desde el servidor) y aquí se graba entera en
 * lugar de hacer `arrayUnion` sobre un campo que no existe — que dejaría una lista a medias
 * fingiendo estar completa. Así, cobrar un vehículo viejo lo migra de paso.
 *
 * Sin conexión el lote se encola y se aplica solo al volver la señal (persistentLocalCache);
 * la interfaz ve el cambio al instante desde la caché local.
 */
export async function registrarPago(data: PagoFormData, registradoPorUid: string, setsAbsolutos?: Map<string, string[]>): Promise<string> {
  const lote = writeBatch(db);
  const pagoRef = doc(collection(db, COLLECTIONS.PAGOS));
  lote.set(pagoRef, documentoDePago(data, registradoPorUid));

  if (data.concepto === "Mensualidad" && data.periodos.length > 0) {
    for (const vehiculoId of data.vehiculoIds) {
      const ref = doc(db, COLLECTIONS.VEHICULOS, vehiculoId);
      const setCompleto = setsAbsolutos?.get(vehiculoId);
      if (setCompleto) {
        lote.update(ref, { periodosPagados: [...new Set([...setCompleto, ...data.periodos])].sort() });
      } else {
        lote.update(ref, { periodosPagados: arrayUnion(...data.periodos) });
      }
    }
  }

  await lote.commit();
  return pagoRef.id;
}

/**
 * Reconstruye, LEYENDO DEL SERVIDOR, la lista de meses pagados de cada vehículo dado —
 * opcionalmente como si `pagoIdExcluido` no existiera (para corregir/borrar ese pago). Falla si
 * no hay conexión, a propósito: ver la regla de oro del archivo.
 */
async function setsDesdeServidor(vehiculoIds: string[], pagoIdExcluido?: string): Promise<Map<string, string[]>> {
  const unicos = [...new Set(vehiculoIds)];
  const sets = new Map<string, string[]>();
  await Promise.all(
    unicos.map(async (vehiculoId) => {
      const snap = await getDocsFromServer(query(collection(db, COLLECTIONS.PAGOS), where("vehiculoIds", "array-contains", vehiculoId)));
      const meses = new Set<string>();
      snap.docs.forEach((d) => {
        if (d.id === pagoIdExcluido) return;
        const p = d.data() as Omit<Pago, "id">;
        if (p.concepto === "Mensualidad") p.periodos.forEach((m) => meses.add(m));
      });
      sets.set(vehiculoId, [...meses].sort());
    }),
  );
  return sets;
}

/**
 * Versión pública de `setsDesdeServidor`, sin exclusión: el formulario de pago la usa para el
 * vehículo que todavía no tiene `periodosPagados` (anterior al paso 53) — lee SUS pagos del
 * servidor, muestra el adeudo real, y al cobrar se graba la lista completa (el cobro lo migra).
 */
export async function leerSetsDePagosDesdeServidor(vehiculoIds: string[]): Promise<Map<string, string[]>> {
  return setsDesdeServidor(vehiculoIds);
}

/**
 * El estado de cuenta de cada vehículo COMO SI `pago` no existiera — la base para corregirlo o
 * borrarlo. Lee del servidor, así que falla sin conexión (ver la regla de oro del archivo).
 *
 * Solo devuelve los vehículos que TODAVÍA EXISTEN. Un pago sobrevive a su vehículo a propósito (es
 * dinero que sí entró), pero escribirle el estado de cuenta a un vehículo eliminado hace que
 * Firestore rechace el lote COMPLETO: el pago quedaba imposible de borrar o corregir.
 */
async function estadosSinElPago(vehiculoIds: string[], pago: Pago): Promise<Map<string, string[]>> {
  const unicos = [...new Set(vehiculoIds)];
  const [sets, vehiculos] = await Promise.all([
    setsDesdeServidor(unicos, pago.id),
    Promise.all(unicos.map((id) => getDocFromServer(doc(db, COLLECTIONS.VEHICULOS, id)))),
  ]);

  const estados = new Map<string, string[]>();
  vehiculos.forEach((snap, i) => {
    if (!snap.exists()) return;
    const id = unicos[i];
    const meses = new Set(sets.get(id) ?? []);
    const v = snap.data() as Omit<Vehiculo, "id"> & { esPrueba?: boolean };
    // Los SEMBRADOS traen meses pagados sin un pago que los respalde (datosPruebaService):
    // reconstruirlos desde `pagos` les inventaría deuda. A esos solo se les quitan los de este pago.
    if (v.esPrueba === true) {
      const delPago = new Set(pago.concepto === "Mensualidad" ? pago.periodos : []);
      (v.periodosPagados ?? []).filter((m) => !delPago.has(m)).forEach((m) => meses.add(m));
    }
    estados.set(id, [...meses].sort());
  });
  return estados;
}

function errorDeConexion(accion: string): Error {
  return new Error(
    `Para ${accion} se necesita conexión: hay que releer los pagos del servidor para dejar el estado de cuenta exacto. Revisa tu señal e inténtalo de nuevo — no se cambió nada.`,
  );
}

/**
 * Corrige un pago ya registrado (typo en el monto, período equivocado, etc.) — no cambia quién
 * ni cuándo se registró originalmente. Recalcula el estado de cuenta de TODOS los vehículos
 * afectados (los que tenía el pago y los que tendrá) desde el servidor, y escribe pago + listas
 * en un solo lote atómico. Los vehículos ya eliminados se saltan. Pide conexión.
 */
export async function actualizarPago(pagoAnterior: Pago, data: PagoFormData): Promise<void> {
  const afectados = [...new Set([...pagoAnterior.vehiculoIds, ...data.vehiculoIds])];
  let sets: Map<string, string[]>;
  try {
    sets = await estadosSinElPago(afectados, pagoAnterior);
  } catch (error) {
    console.error("No se pudieron releer los pagos para corregir:", error);
    throw errorDeConexion("corregir un pago");
  }

  const lote = writeBatch(db);
  lote.update(doc(db, COLLECTIONS.PAGOS, pagoAnterior.id), documentoDePago(data));
  for (const [vehiculoId, base] of sets) {
    const conNuevo =
      data.concepto === "Mensualidad" && data.vehiculoIds.includes(vehiculoId)
        ? [...new Set([...base, ...data.periodos])].sort()
        : base;
    lote.update(doc(db, COLLECTIONS.VEHICULOS, vehiculoId), { periodosPagados: conNuevo });
  }
  await lote.commit();
}

/**
 * Elimina un pago y le quita sus meses al estado de cuenta de sus vehículos — recalculando desde
 * el servidor, en un lote atómico con el borrado. Los vehículos ya eliminados se saltan. Pide
 * conexión.
 */
export async function eliminarPago(pago: Pago): Promise<void> {
  let sets: Map<string, string[]>;
  try {
    sets = await estadosSinElPago(pago.vehiculoIds, pago);
  } catch (error) {
    console.error("No se pudieron releer los pagos para eliminar:", error);
    throw errorDeConexion("eliminar un pago");
  }

  const lote = writeBatch(db);
  lote.delete(doc(db, COLLECTIONS.PAGOS, pago.id));
  for (const [vehiculoId, meses] of sets) {
    lote.update(doc(db, COLLECTIONS.VEHICULOS, vehiculoId), { periodosPagados: meses });
  }
  await lote.commit();
}

// ─────────────────────────────────────────────────────────────────── migración / auto-reparación

export interface ResultadoRecalculo {
  pagosLeidos: number;
  vehiculosActualizados: number;
  vehiculosYaCorrectos: number;
}

/**
 * Reconstruye `periodosPagados` de TODOS los vehículos leyendo la colección `pagos` completa
 * DESDE EL SERVIDOR. Es dos cosas a la vez:
 *
 * 1. La migración inicial: los vehículos anteriores al paso 53 no traen el campo, y hasta
 *    correr esto las pantallas muestran «—» en lugar de cifras (nunca números inventados).
 * 2. El auto-reparador: si algún día la lista se desincronizara de los pagos (edición manual en
 *    la consola de Firebase, un bug futuro), un clic la deja exacta otra vez.
 *
 * Cuesta una lectura por pago + una escritura por vehículo desajustado — se paga solo cuando un
 * ADMIN lo pide, no en el uso diario. Solo escribe los vehículos cuya lista realmente cambió.
 */
export async function recalcularEstadosCuenta(vehiculos: Vehiculo[]): Promise<ResultadoRecalculo> {
  let snap;
  try {
    snap = await getDocsFromServer(query(collection(db, COLLECTIONS.PAGOS)));
  } catch (error) {
    console.error("No se pudieron leer los pagos para recalcular:", error);
    throw errorDeConexion("recalcular los estados de cuenta");
  }

  const porVehiculo = new Map<string, Set<string>>();
  snap.docs.forEach((d) => {
    const p = d.data() as Omit<Pago, "id">;
    if (p.concepto !== "Mensualidad") return;
    p.vehiculoIds.forEach((vId) => {
      const meses = porVehiculo.get(vId) ?? new Set<string>();
      p.periodos.forEach((m) => meses.add(m));
      porVehiculo.set(vId, meses);
    });
  });

  const resultado: ResultadoRecalculo = { pagosLeidos: snap.size, vehiculosActualizados: 0, vehiculosYaCorrectos: 0 };
  const pendientes: { id: string; meses: string[] }[] = [];
  for (const v of vehiculos) {
    // Los vehículos SEMBRADOS traen un estado de cuenta sintético sin pagos que lo respalden
    // (datosPruebaService): recalcularlos los convertiría en morosos falsos. Se saltan.
    if ((v as Vehiculo & { esPrueba?: boolean }).esPrueba === true) {
      resultado.vehiculosYaCorrectos++;
      continue;
    }
    const meses = [...(porVehiculo.get(v.id) ?? new Set<string>())].sort();
    const actual = v.periodosPagados;
    if (actual !== undefined && actual.length === meses.length && [...actual].sort().every((m, i) => m === meses[i])) {
      resultado.vehiculosYaCorrectos++;
      continue;
    }
    pendientes.push({ id: v.id, meses });
  }

  // writeBatch topa en 500 operaciones — mismo cuidado que el importador de SIMs (paso 36).
  for (let i = 0; i < pendientes.length; i += 400) {
    const lote = writeBatch(db);
    pendientes.slice(i, i + 400).forEach(({ id, meses }) => lote.update(doc(db, COLLECTIONS.VEHICULOS, id), { periodosPagados: meses }));
    await lote.commit();
  }
  resultado.vehiculosActualizados = pendientes.length;
  return resultado;
}
