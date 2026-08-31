import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";

import { db, esPermisoDenegado } from "@/lib/firebase";
import { compressImageToDataUrl, generarMiniatura, MINIATURA_EVIDENCIA, type CompressedImage } from "@/utils/imageCompression";
import type { Evidencia, TipoEvidencia } from "@/types";

/**
 * Servicio genérico para la subcolección "evidencias" bajo cualquier documento padre
 * (clientes/{id}/evidencias, vehiculos/{id}/evidencias). Guarda la imagen ya comprimida como data
 * URL — ver imageCompression.ts.
 *
 * FASE 2 DEL OVERHAUL — la imagen completa salió del documento que lee la galería:
 *   - `evidencias/{id}`                 → miniatura de 192x192 (~10 KB) + metadatos
 *   - `evidencias/{id}/original/imagen` → la imagen completa (hasta ~700 KB de base64)
 * La galería pinta cuadros de 64 px; con la forma vieja descargaba la imagen completa de cada
 * evidencia solo para eso. El original se pide ahora al ampliar, que es cuando de verdad se ve.
 * Ver types/evidencia.ts. Los documentos viejos con `dataUrl` adentro se siguen leyendo igual.
 */
const SUB_ORIGINAL = "original";
const DOC_IMAGEN = "imagen";

function evidenciasRef(parentCollection: string, parentId: string) {
  return collection(db, parentCollection, parentId, "evidencias");
}

function evidenciaRef(parentCollection: string, parentId: string, evidenciaId: string) {
  return doc(db, parentCollection, parentId, "evidencias", evidenciaId);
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
  const miniatura = await generarMiniatura(comprimida.dataUrl, MINIATURA_EVIDENCIA);

  // El id se genera en el cliente para poder escribir el documento y su original en un solo batch:
  // así nunca queda una evidencia anunciando un original que no se escribió.
  const ref = doc(evidenciasRef(parentCollection, parentId));
  const metadatos = {
    tipo,
    nombre: opciones?.nombre || undefined,
    thumbDataUrl: miniatura.dataUrl,
    contentType: comprimida.contentType,
    tamanioBytes: comprimida.bytes,
    fechaSubida: serverTimestamp() as unknown as Timestamp,
    subidoPor: opciones?.subidoPor ?? null,
  };

  try {
    const batch = writeBatch(db);
    batch.set(ref, { ...metadatos, tieneOriginal: true });
    batch.set(doc(ref, SUB_ORIGINAL, DOC_IMAGEN), { dataUrl: comprimida.dataUrl, contentType: comprimida.contentType });
    await batch.commit();
  } catch (error) {
    if (!esPermisoDenegado(error)) throw error;
    // Las reglas de la subcolección `original` todavía no están publicadas: se guarda con la forma
    // vieja (imagen completa en el mismo documento) para no romper la subida. Sigue funcionando
    // todo; solo se pierde el ahorro de descarga hasta que se publiquen las reglas.
    console.warn("[KOTAN Fleet] Reglas de evidencias/{id}/original no publicadas: la imagen se guardó dentro del documento de la evidencia.");
    await setDoc(ref, { ...metadatos, dataUrl: comprimida.dataUrl, tieneOriginal: false });
  }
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

/**
 * Imagen completa de una evidencia, para el diálogo de ampliar. Cuesta UNA lectura y solo cuando
 * alguien abre la foto. En documentos legado la imagen ya viene en el propio documento y no se lee
 * nada.
 */
export async function obtenerOriginalEvidencia(
  parentCollection: string,
  parentId: string,
  evidencia: Evidencia,
): Promise<string | null> {
  if (evidencia.dataUrl) return evidencia.dataUrl;
  const snap = await getDoc(doc(evidenciaRef(parentCollection, parentId, evidencia.id), SUB_ORIGINAL, DOC_IMAGEN));
  if (!snap.exists()) return null;
  const dato = snap.data() as { dataUrl?: string };
  return dato.dataUrl ?? null;
}

export async function eliminarEvidencia(parentCollection: string, parentId: string, evidenciaId: string): Promise<void> {
  const ref = evidenciaRef(parentCollection, parentId, evidenciaId);
  // Firestore no borra subcolecciones en cascada. Se borra primero el original; si eso falla, se
  // borra igual la evidencia — dejar un original huérfano es preferible a un botón de eliminar que
  // no elimina.
  try {
    await deleteDoc(doc(ref, SUB_ORIGINAL, DOC_IMAGEN));
  } catch (error) {
    console.error("No se pudo borrar el original de la evidencia:", error);
  }
  await deleteDoc(ref);
}
