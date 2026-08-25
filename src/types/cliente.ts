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
  tipoCliente: TipoCliente;
  estatus: EstatusCliente;
  fechaCreacion: Timestamp;
}
