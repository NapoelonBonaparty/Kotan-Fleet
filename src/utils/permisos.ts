import { MODULOS_POR_DEFECTO_ROL, type ModuloApp, type Usuario } from "@/types";

/**
 * Módulos efectivos de un usuario: los que tiene guardados en `modulosPermitidos`, o si nunca se
 * le asignaron (cuentas creadas antes de que existiera esta función, o el documento que se lee a
 * medio guardar), los que le tocan por defecto según su rol. Nunca leer `usuario.modulosPermitidos`
 * directamente para decidir acceso — siempre pasar por aquí.
 */
export function modulosDeUsuario(usuario: Pick<Usuario, "rol" | "modulosPermitidos">): ModuloApp[] {
  return usuario.modulosPermitidos ?? MODULOS_POR_DEFECTO_ROL[usuario.rol];
}

/** true si el usuario puede ver/entrar al módulo indicado (Sidebar + rutas protegidas). */
export function tieneAccesoModulo(usuario: Pick<Usuario, "rol" | "modulosPermitidos">, modulo: ModuloApp): boolean {
  return modulosDeUsuario(usuario).includes(modulo);
}
