import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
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
import { geocodeDireccion } from "@/services/geocodingService";
import type { Cliente, EstatusCliente, TipoCliente } from "@/types";

export interface ClienteFormData {
  nombreCompleto: string;
  empresaRazonSocial?: string;
  rfc?: string;
  telefono: string;
  correo?: string;
  direccion?: string;
  curp?: string;
  /** "YYYY-MM-DD" del input type="date", capturado a mano o autocompletado al escanear la INE. */
  fechaNacimientoStr?: string;
  tipoCliente: TipoCliente;
  estatus: EstatusCliente;
}

function fechaNacimientoATimestamp(fechaStr?: string): Timestamp | null {
  if (!fechaStr) return null;
  // Mediodía local evita que la fecha "se corra" un día por la conversión a UTC (mismo patrón que
  // fechaInicioCobroATimestamp en vehiculoService.ts / mantenimientoService.ts).
  return Timestamp.fromDate(new Date(`${fechaStr}T12:00:00`));
}

/** Suscripción en tiempo real a la colección "clientes", ordenada por nombre. */
export function subscribeClientes(onData: (clientes: Cliente[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.CLIENTES), orderBy("nombreCompleto"));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Cliente, "id">) }))),
    onError,
  );
}

/**
 * Intenta geocodificar la dirección; si falla (o no hay API key/red), no bloquea el guardado
 * del cliente — solo se queda sin lat/lng y se marca geocodeFallido para reintentar después.
 */
async function resolverCoordenadas(direccion: string | undefined): Promise<Pick<Cliente, "lat" | "lng" | "geocodeFallido">> {
  if (!direccion?.trim()) return { geocodeFallido: false };
  try {
    const resultado = await geocodeDireccion(direccion);
    return resultado ? { lat: resultado.lat, lng: resultado.lng, geocodeFallido: false } : { geocodeFallido: true };
  } catch (error) {
    console.error("Error geocodificando dirección del cliente:", error);
    return { geocodeFallido: true };
  }
}

export async function crearCliente(data: ClienteFormData): Promise<string> {
  const { fechaNacimientoStr, ...resto } = data;
  const coords = await resolverCoordenadas(data.direccion);
  const nuevo: Omit<Cliente, "id"> = {
    ...resto,
    ...coords,
    fechaNacimiento: fechaNacimientoATimestamp(fechaNacimientoStr),
    fechaCreacion: serverTimestamp() as unknown as Timestamp,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.CLIENTES), nuevo);
  return ref.id;
}

export async function actualizarCliente(id: string, data: ClienteFormData, direccionCambio: boolean): Promise<void> {
  const { fechaNacimientoStr, ...resto } = data;
  const coords = direccionCambio ? await resolverCoordenadas(data.direccion) : {};
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, id), {
    ...resto,
    ...coords,
    fechaNacimiento: fechaNacimientoATimestamp(fechaNacimientoStr),
  });
}

/**
 * Guarda (o borra, pasando null) el avatar del cliente — el recorte de rostro que sale de
 * escanear su INE (ver ineOcrService.ts). Separado de actualizarCliente porque se llama en un
 * momento distinto del flujo (justo después de escanear, no al enviar el formulario principal) —
 * mismo criterio que setEstatusCliente.
 */
export async function setFotoPerfilCliente(id: string, fotoPerfilDataUrl: string | null): Promise<void> {
  // deleteField() explícito para el caso null — con ignoreUndefinedProperties activo (ver
  // src/lib/firebase.ts), un simple `undefined` aquí no borraría el campo, solo se omitiría del
  // update y dejaría la foto vieja intacta.
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, id), { fotoPerfilDataUrl: fotoPerfilDataUrl ?? deleteField() });
}

/** Reintenta geocodificar un cliente que quedó sin lat/lng (dirección incompleta, falla de red, etc). */
export async function reintentarGeocodificacion(cliente: Cliente): Promise<boolean> {
  if (!cliente.direccion?.trim()) return false;
  const coords = await resolverCoordenadas(cliente.direccion);
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, cliente.id), { ...coords });
  return !coords.geocodeFallido;
}

export async function setEstatusCliente(id: string, estatus: EstatusCliente): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, id), { estatus });
}

/** Borra un cliente. Llamar solo cuando ya se confirmó que no tiene vehículos asociados. */
export async function eliminarCliente(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.CLIENTES, id));
}
