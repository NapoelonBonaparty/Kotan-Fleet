import type { Timestamp } from "firebase/firestore";
import type { TipoEvidencia } from "./common";

/**
 * Subcolección "evidencias" bajo un documento padre (por ahora: clientes/{id}/evidencias).
 * La imagen se guarda comprimida como data URL directamente en el campo — KOTAN decidió no
 * usar Firebase Storage (requiere plan Blaze) mientras tanto. Ver src/utils/imageCompression.ts
 * para el porqué (límite de 1 MiB por documento de Firestore).
 */
export interface Evidencia {
  id: string;
  tipo: TipoEvidencia;
  nombre?: string;
  /** Imagen comprimida como data URL (ej. "data:image/jpeg;base64,..."). */
  dataUrl: string;
  contentType: string;
  tamanioBytes: number;
  fechaSubida: Timestamp;
  subidoPor?: string | null;
}
