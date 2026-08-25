import type { Timestamp } from "firebase/firestore";
import type { ModuloApp, RolUsuario } from "./common";

/** Colección Firestore: "usuarios". El id del documento es el uid de Firebase Auth. */
export interface Usuario {
  uid: string;
  nombre: string;
  correo: string;
  rol: RolUsuario;
  activo: boolean;
  /**
   * Módulos visibles para esta persona en el Sidebar (además del Dashboard, siempre visible, y de
   * Usuarios, que depende solo del rol). Si no está definido — cuentas creadas antes de que
   * existiera esta función — se usa `MODULOS_POR_DEFECTO_ROL[rol]` como respaldo; ver
   * `src/utils/permisos.ts`, nunca leer este campo directamente para decidir acceso.
   */
  modulosPermitidos?: ModuloApp[];
  ultimoLogin?: Timestamp | null;
}
