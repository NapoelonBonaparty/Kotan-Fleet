import type { Timestamp } from "firebase/firestore";
import type { TipoEvidencia } from "./common";

/**
 * Subcolección "evidencias" bajo un documento padre (clientes/{id}/evidencias,
 * vehiculos/{id}/evidencias). La imagen se guarda comprimida como data URL — KOTAN decidió no
 * usar Firebase Storage. Ver src/utils/imageCompression.ts para el porqué (límite de 1 MiB por
 * documento de Firestore).
 *
 * FORMA NUEVA (fase 2 del overhaul): este documento solo lleva la MINIATURA, y la imagen completa
 * vive en `evidencias/{id}/original/imagen`. La galería pinta cuadros de 64 px, así que antes
 * descargaba hasta 933 KB de base64 por foto para mostrar una miniatura — seis evidencias eran
 * 5.6 MB por abrir un expediente. Ahora la suscripción trae ~10 KB por evidencia y el original se
 * pide solo al ampliar.
 *
 * FORMA LEGADO: los documentos viejos (y los que se guarden mientras las reglas de la subcolección
 * `original` no estén publicadas) traen `dataUrl` aquí mismo. Ambas formas se leen sin problema.
 */
export interface Evidencia {
  id: string;
  tipo: TipoEvidencia;
  nombre?: string;
  /** LEGADO: imagen completa dentro de este documento. Ausente en la forma nueva. */
  dataUrl?: string;
  /** Miniatura de 192x192 para la galería (forma nueva). */
  thumbDataUrl?: string;
  /** true si la imagen completa está en `evidencias/{id}/original/imagen`. */
  tieneOriginal?: boolean;
  contentType: string;
  /** Peso real (decodificado) de la imagen original, para mostrarlo a la persona. */
  tamanioBytes: number;
  fechaSubida: Timestamp;
  subidoPor?: string | null;
}
