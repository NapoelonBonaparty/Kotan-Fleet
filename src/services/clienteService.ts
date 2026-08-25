import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Unsubscribe,
  type Timestamp,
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
  tipoCliente: TipoCliente;
  estatus: EstatusCliente;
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
  const coords = await resolverCoordenadas(data.direccion);
  const nuevo: Omit<Cliente, "id"> = {
    ...data,
    ...coords,
    fechaCreacion: serverTimestamp() as unknown as Timestamp,
  };
  const ref = await addDoc(collection(db, COLLECTIONS.CLIENTES), nuevo);
  return ref.id;
}

export async function actualizarCliente(id: string, data: ClienteFormData, direccionCambio: boolean): Promise<void> {
  const coords = direccionCambio ? await resolverCoordenadas(data.direccion) : {};
  await updateDoc(doc(db, COLLECTIONS.CLIENTES, id), { ...data, ...coords });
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
