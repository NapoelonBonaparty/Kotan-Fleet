import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, type Timestamp, type Unsubscribe } from "firebase/firestore";

import { db } from "@/lib/firebase";
import { compressImageToDataUrl, type CompressedImage } from "@/utils/imageCompression";
import type { Evidencia, TipoEvidencia } from "@/types";

/**
 * Servicio genérico para la subcolección "evidencias" bajo cualquier documento padre
 * (hoy: clientes/{id}/evidencias; pensado para reusarse en vehiculos/mantenimientos más
 * adelante). Guarda la imagen ya comprimida como data URL — ver imageCompression.ts.
 */
function evidenciasRef(parentCollection: string, parentId: string) {
  return collection(db, parentCollection, parentId, "evidencias");
}

export function subscribeEvidencias(
  parentCollection: string,
  parentId: string,
  onData: (evidencias: Evidencia[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const q = query(evidenciasRef(parentCollection, parentId), orderBy("fechaSubida", "desc"));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Evidencia, "id">) }))), onError);
}

async function guardarEvidencia(
  parentCollection: string,
  parentId: string,
  comprimida: CompressedImage,
  tipo: TipoEvidencia,
  opciones?: { nombre?: string; subidoPor?: string | null },
): Promise<void> {
  const nueva: Omit<Evidencia, "id"> = {
    tipo,
    nombre: opciones?.nombre || undefined,
    dataUrl: comprimida.dataUrl,
    contentType: comprimida.contentType,
    tamanioBytes: comprimida.bytes,
    fechaSubida: serverTimestamp() as unknown as Timestamp,
    subidoPor: opciones?.subidoPor ?? null,
  };
  await addDoc(evidenciasRef(parentCollection, parentId), nueva);
}

export async function subirEvidencia(
  parentCollection: string,
  parentId: string,
  file: File,
  tipo: TipoEvidencia,
  opciones?: { nombre?: string; subidoPor?: string | null },
): Promise<void> {
  const comprimida = await compressImageToDataUrl(file);
  await guardarEvidencia(parentCollection, parentId, comprimida, tipo, opciones);
}

/**
 * Igual que subirEvidencia, pero recibe una imagen que ya fue comprimida previamente (ej. la
 * foto de una placa que ya se procesó para OCR) — evita comprimir la misma imagen dos veces.
 */
export async function subirEvidenciaComprimida(
  parentCollection: string,
  parentId: string,
  comprimida: CompressedImage,
  tipo: TipoEvidencia,
  opciones?: { nombre?: string; subidoPor?: string | null },
): Promise<void> {
  await guardarEvidencia(parentCollection, parentId, comprimida, tipo, opciones);
}

export async function eliminarEvidencia(parentCollection: string, parentId: string, evidenciaId: string): Promise<void> {
  await deleteDoc(doc(db, parentCollection, parentId, "evidencias", evidenciaId));
}
