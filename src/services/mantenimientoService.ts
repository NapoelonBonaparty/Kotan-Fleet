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
  type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/lib/firebase";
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

/** Suscripción en tiempo real a la colección "mantenimientos". */
export function subscribeMantenimientos(onData: (mantenimientos: Mantenimiento[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.MANTENIMIENTOS), orderBy("fechaProgramada", "desc"));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Mantenimiento, "id">) }))),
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
