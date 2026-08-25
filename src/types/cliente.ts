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
   * Recorte cuadrado del rostro (ya comprimido, data URL pequeño) tomado de la foto de la INE al
   * escanearla — se usa como avatar del cliente en la tabla y el diálogo. No sustituye la
   * evidencia completa de la INE (esa se guarda aparte, en clientes/{id}/evidencias, tipo "INE").
   */
  fotoPerfilDataUrl?: string;
  tipoCliente: TipoCliente;
  estatus: EstatusCliente;
  fechaCreacion: Timestamp;
}
