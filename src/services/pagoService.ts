import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc, type Unsubscribe } from "firebase/firestore";

import { db } from "@/lib/firebase";
import { COLLECTIONS } from "@/lib/collections";
import type { ConceptoPago, MetodoPago, Pago } from "@/types";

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

/** Suscripción en tiempo real a la colección "pagos", más recientes primero. */
export function subscribePagos(onData: (pagos: Pago[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.PAGOS), orderBy("fechaPago", "desc"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Pago, "id">) }))), onError);
}

export async function registrarPago(data: PagoFormData, registradoPorUid: string): Promise<string> {
  const nuevo: Omit<Pago, "id"> = {
    clienteId: data.clienteId,
    vehiculoIds: data.vehiculoIds,
    concepto: data.concepto,
    periodos: data.concepto === "Mensualidad" ? data.periodos : [],
    monto: data.monto,
    metodoPago: data.metodoPago,
    fechaPago: fechaPagoATimestamp(data.fechaPagoStr),
    referencia: data.referencia?.trim() || undefined,
    notas: data.notas?.trim() || undefined,
    registradoPorUid,
    creadoEn: serverTimestamp() as unknown as Timestamp,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.PAGOS), nuevo);
  return ref.id;
}

/** Corrige un pago ya registrado (typo en el monto, período equivocado, etc.) — no cambia quién ni cuándo se registró originalmente. */
export async function actualizarPago(id: string, data: PagoFormData): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.PAGOS, id), {
    clienteId: data.clienteId,
    vehiculoIds: data.vehiculoIds,
    concepto: data.concepto,
    periodos: data.concepto === "Mensualidad" ? data.periodos : [],
    monto: data.monto,
    metodoPago: data.metodoPago,
    fechaPago: fechaPagoATimestamp(data.fechaPagoStr),
    referencia: data.referencia?.trim() || undefined,
    notas: data.notas?.trim() || undefined,
  });
}

/** Elimina un pago registrado. */
export async function eliminarPago(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.PAGOS, id));
}
