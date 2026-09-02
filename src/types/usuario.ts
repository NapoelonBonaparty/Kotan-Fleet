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
  /**
   * Foto de perfil, ya reducida a 96×96 (~4 KB) y guardada como data URL (paso 60).
   *
   * POR QUÉ VA AQUÍ Y NO EN UNA SUBCOLECCIÓN, a diferencia de la de clientes: `usuarios` son
   * decenas, no miles, así que 4 KB por persona no mueve la aguja — y meterla en una subcolección
   * obligaría a publicar reglas nuevas, que es justo lo que hoy está atorado. `usuarioValido()`
   * no restringe qué campos se escriben, así que esto funciona con las reglas YA publicadas.
   *
   * Tampoco se guarda el recorte grande: para un avatar de menú y una tabla, 96 px basta.
   */
  fotoPerfilThumbUrl?: string;
}
