import type { Timestamp } from "firebase/firestore";
import type { EstatusCliente, TipoCliente } from "./common";

/** Colección Firestore: "clientes". */
export interface Cliente {
  id: string;
  nombreCompleto: string;
  empresaRazonSocial?: string;
  rfc?: string;
  telefono: string;
  correo?: string;
  direccion?: string;
  /** Coordenadas geocodificadas de "direccion" (mapa de flota). Ausentes si aún no se geocodifica. */
  lat?: number;
  lng?: number;
  /** true si la geocodificación de "direccion" falló (dirección incompleta/no encontrada). */
  geocodeFallido?: boolean;
  /**
   * CURP de la persona. Se puede capturar a mano o autocompletar escaneando su INE (ver
   * src/services/ineOcrService.ts) — en ambos casos queda editable, nunca es de solo lectura.
   */
  curp?: string;
  fechaNacimiento?: Timestamp | null;
  /**
   * LEGADO (documentos creados antes de la fase 2 del overhaul). Recorte cuadrado del rostro de
   * 320x320 guardado dentro de este mismo documento — unos 46 KB de base64 por cliente, que la
   * suscripción de la lista descargaba para TODOS los clientes aunque solo se vieran 20 avatares.
   * Ya no se escribe: la foto completa vive ahora en la subcolección `clientes/{id}/perfil/foto`
   * y aquí solo queda la miniatura. Se sigue LEYENDO para no romper los registros viejos, y el
   * primer guardado de foto de un cliente viejo lo migra solo.
   */
  fotoPerfilDataUrl?: string;
  /**
   * Miniatura de 96x96 (~4 KB) del avatar. Es lo único que necesita la tabla de clientes, que la
   * pinta a 36 px. Vive en el documento padre a propósito: cargarla desde la subcolección
   * costaría una lectura de Firestore por fila.
   */
  fotoPerfilThumbUrl?: string;
  /**
   * true si existe `clientes/{id}/perfil/foto`. Permite filtrar "con INE / sin INE" sin traer
   * ninguna imagen. En documentos legado puede venir ausente: usar `tieneFoto ?? !!fotoPerfilDataUrl`.
   */
  tieneFoto?: boolean;
  tipoCliente: TipoCliente;
  estatus: EstatusCliente;
  fechaCreacion: Timestamp;
}
