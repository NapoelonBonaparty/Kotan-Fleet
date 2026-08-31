import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { tieneAccesoModulo } from "@/utils/permisos";
import type { ModuloApp, RolUsuario } from "@/types";

interface ProtectedRouteProps {
  children: ReactNode;
  /** Si se define, solo estos roles pueden ver la ruta; los demás son redirigidos al dashboard.
   *  Para módulos personalizables por usuario (Clientes, Vehículos, etc.) usar `modulo` en vez de
   *  esto — `allowedRoles` es para gates que SIEMPRE dependen del rol y nunca son ajustables por
   *  un Admin (ej. Usuarios, que solo ve ADMIN). */
  allowedRoles?: RolUsuario[];
  /** Si se define, solo lo ven las personas con este módulo en `modulosPermitidos` (ver
   *  src/utils/permisos.ts) — es el gate que sí puede ajustar un Admin por persona, desde el
   *  módulo de Usuarios. */
  modulo?: ModuloApp;
}

export function ProtectedRoute({ children, allowedRoles, modulo }: ProtectedRouteProps) {
  const { firebaseUser, usuario, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex h-pantalla w-full items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!usuario || !usuario.activo) {
    return <Navigate to="/login" replace state={{ error: "cuenta-inactiva" }} />;
  }

  if (allowedRoles && !allowedRoles.includes(usuario.rol)) {
    return <Navigate to="/" replace />;
  }

  if (modulo && !tieneAccesoModulo(usuario, modulo)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
