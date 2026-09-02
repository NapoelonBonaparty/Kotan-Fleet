import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
import { CORTE_3_MESES } from "@/lib/ventanas";
import { COLLECTIONS } from "@/lib/collections";
import type { EstatusMantenimiento, Mantenimiento, TipoServicioMantenimiento } from "@/types";

export interface MantenimientoFormData {
  vehiculoId: string;
  tipoServicio: TipoServicioMantenimiento;
  tecnicoId?: string | null;
  observaciones?: string;
  estatus: EstatusMantenimiento;
  /** Fecha programada como string "YYYY-MM-DD" (del input type="date"), o null si no se definió. */
  fechaProgramadaStr?: string | null;
  /** Se completan solo al pasar a estatus COMPLETADO — ver MaintenanceFormDialog. */
  gpsAnteriorId?: string | null;
  gpsNuevoId?: string | null;
}

function fechaProgramadaATimestamp(fechaStr?: string | null): Timestamp | null {
  if (!fechaStr) return null;
  // Mediodía local evita que la fecha "se corra" un día por la conversión a UTC.
  return Timestamp.fromDate(new Date(`${fechaStr}T12:00:00`));
}

/**
 * Las consultas de esta colección, EXPORTADAS para que quien las vigile (useEstadoConexion) use
 * literalmente el mismo objeto y Firestore comparta el listener. Después de dos regresiones por
 * consultas "casi iguales" (pasos 51 y 52), la regla es: la consulta se define UNA vez.
 */
export const CONSULTA_MANTENIMIENTOS_COMPLETA = query(collection(db, COLLECTIONS.MANTENIMIENTOS), orderBy("fechaProgramada", "desc"));
/** TODOS los abiertos, sin importar fecha — las alarmas de vencidos y «Mi trabajo» dependen de que no falte NI UNO. Sin orderBy: un solo campo = índice automático; se ordena en memoria. */
export const CONSULTA_MANTENIMIENTOS_ABIERTOS = query(
  collection(db, COLLECTIONS.MANTENIMIENTOS),
  where("estatus", "in", ["PENDIENTE", "EN_PROCESO"]),
);
/** Los últimos 3 meses por fecha programada — la historia reciente que las pantallas sí muestran. Rango + orden sobre el mismo campo = índice automático. */
export const CONSULTA_MANTENIMIENTOS_RECIENTES = query(
  collection(db, COLLECTIONS.MANTENIMIENTOS),
  where("fechaProgramada", ">=", CORTE_3_MESES),
  orderBy("fechaProgramada", "desc"),
);

function ordenaMantenimientos(items: Mantenimiento[]): Mantenimiento[] {
  // Mismo orden que la consulta completa (fecha desc); los sin fecha van al final.
  return [...items].sort((a, b) => (b.fechaProgramada?.toMillis() ?? -1) - (a.fechaProgramada?.toMillis() ?? -1));
}

/**
 * Suscripción COMPLETA a "mantenimientos", sin tope — la escotilla de escape del botón «cargar
 * histórico completo». Ninguna pantalla la abre por defecto (paso 53); el día a día usa
 * `subscribeMantenimientosOperativos`. (Y aquí no puede ir un `limit()`: paso 52 — cortaba
 * exactamente los vencidos que la alarma vigila.)
 */
export function subscribeMantenimientos(onData: (mantenimientos: Mantenimiento[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return onSnapshot(
    CONSULTA_MANTENIMIENTOS_COMPLETA,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Mantenimiento, "id">) }))),
    onError,
  );
}

/**
 * La vista OPERATIVA (paso 53): TODOS los abiertos + los últimos 3 meses de historia, unidos y
 * sin duplicados. Es lo que usan Dashboard, Mantenimientos y «Mi trabajo» por defecto.
 *
 * POR QUÉ DOS CONSULTAS Y NO UNA: los abiertos no pueden depender de una ventana de fechas (un
 * pendiente de hace 8 meses es EXACTAMENTE el que la alarma debe gritar), y la historia no puede
 * ser ilimitada (crece para siempre). Cada consulta usa un solo campo, así que ninguna pide
 * índice compuesto. Solo emite cuando ambas ya respondieron, para no pintar listas a medias.
 */
export function subscribeMantenimientosOperativos(onData: (mantenimientos: Mantenimiento[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const porOrigen: (Map<string, Mantenimiento> | null)[] = [null, null];
  const emitir = () => {
    if (porOrigen.some((m) => m === null)) return;
    const unidos = new Map<string, Mantenimiento>();
    porOrigen.forEach((m) => m?.forEach((v, k) => unidos.set(k, v)));
    onData(ordenaMantenimientos([...unidos.values()]));
  };
  const escucha = (indice: number, consulta: typeof CONSULTA_MANTENIMIENTOS_ABIERTOS) =>
    onSnapshot(
      consulta,
      (snap) => {
        porOrigen[indice] = new Map(snap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<Mantenimiento, "id">) }]));
        emitir();
      },
      onError,
    );
  const cancelas = [escucha(0, CONSULTA_MANTENIMIENTOS_ABIERTOS), escucha(1, CONSULTA_MANTENIMIENTOS_RECIENTES)];
  return () => cancelas.forEach((c) => c());
}

/**
 * El historial de UN vehículo — para su expediente. Lee solo sus documentos (unos cuantos), no
 * la colección entera. Un solo campo = índice automático; el orden se hace en memoria.
 */
export function subscribeMantenimientosDeVehiculo(vehiculoId: string, onData: (mantenimientos: Mantenimiento[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.MANTENIMIENTOS), where("vehiculoId", "==", vehiculoId));
  return onSnapshot(
    q,
    (snap) => onData(ordenaMantenimientos(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Mantenimiento, "id">) })))),
    onError,
  );
}

export async function crearMantenimiento(data: MantenimientoFormData): Promise<string> {
  const nuevo: Omit<Mantenimiento, "id"> = {
    vehiculoId: data.vehiculoId,
    tipoServicio: data.tipoServicio,
    tecnicoId: data.tecnicoId ?? null,
    observaciones: data.observaciones || undefined,
    estatus: data.estatus,
    fechaProgramada: fechaProgramadaATimestamp(data.fechaProgramadaStr),
    gpsAnteriorId: data.gpsAnteriorId ?? null,
    gpsNuevoId: data.gpsNuevoId ?? null,
    fechaRealizada: data.estatus === "COMPLETADO" ? (serverTimestamp() as unknown as Timestamp) : null,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.MANTENIMIENTOS), nuevo);
  return ref.id;
}

/**
 * Actualiza los campos del mantenimiento. `marcandoCompletado` debe ser true solo cuando esta
 * edición es la transición real a COMPLETADO (para timbrar fechaRealizada) — al editar un
 * mantenimiento que ya estaba completado, pasar false para no volver a timbrar la fecha.
 */
export async function actualizarMantenimiento(id: string, data: MantenimientoFormData, marcandoCompletado: boolean): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.MANTENIMIENTOS, id), {
    vehiculoId: data.vehiculoId,
    tipoServicio: data.tipoServicio,
    tecnicoId: data.tecnicoId ?? null,
    observaciones: data.observaciones || undefined,
    estatus: data.estatus,
    fechaProgramada: fechaProgramadaATimestamp(data.fechaProgramadaStr),
    gpsAnteriorId: data.gpsAnteriorId ?? null,
    gpsNuevoId: data.gpsNuevoId ?? null,
    ...(marcandoCompletado ? { fechaRealizada: serverTimestamp() } : {}),
  });
}

/** Elimina un registro de mantenimiento. */
export async function eliminarMantenimiento(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.MANTENIMIENTOS, id));
}
