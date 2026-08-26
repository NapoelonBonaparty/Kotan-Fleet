import { useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import kotanLogo from "@/assets/logo.svg";

export default function Login() {
  const { firebaseUser, usuario, login, logout, loading } = useAuth();
  const location = useLocation();
  const [correo, setCorreo] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Sesión de Firebase Auth válida Y con perfil activo en Firestore: entra a la app.
  // OJO: antes esto solo revisaba "firebaseUser", sin esperar a "usuario". Si el login
  // tenía éxito pero el documento /usuarios/{uid} no existía o Firestore lo bloqueaba
  // (reglas no desplegadas), esto redirigía a "/" — y ProtectedRoute, al no encontrar
  // "usuario", regresaba aquí mismo — un loop infinito de redirecciones que dejaba la
  // pantalla en blanco. Por eso ahora también se exige "usuario?.activo".
  if (!loading && firebaseUser && usuario?.activo) {
    const from = (location.state as { from?: string } | null)?.from ?? "/";
    return <Navigate to={from} replace />;
  }

  // Hay sesión de Firebase Auth pero SIN perfil activo en Firestore: no hay a dónde
  // redirigir (evita el loop de arriba), así que se explica el problema aquí mismo.
  if (!loading && firebaseUser && !usuario?.activo) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
        <Card className="w-full max-w-sm">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-destructive text-destructive-foreground">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl">Cuenta sin acceso</CardTitle>
            <CardDescription>Tu correo inició sesión, pero no tiene un perfil activo en KOTAN Fleet todavía.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Revisa en Firebase Console → Firestore que exista un documento en la colección{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">usuarios</code>, con ID igual a tu UID de
              Authentication, y con el campo <code className="rounded bg-muted px-1 py-0.5 text-xs">activo</code> en{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">true</code> (tipo booleano). También confirma que
              publicaste <code className="rounded bg-muted px-1 py-0.5 text-xs">firestore.rules</code> — si la base de
              datos sigue en modo producción sin reglas propias, bloquea esta lectura.
            </p>
            <Button variant="outline" className="w-full" onClick={() => logout()}>
              Cerrar sesión e intentar de nuevo
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(correo, password);
    } catch (error) {
      console.error(error);
      toast.error("No se pudo iniciar sesión", {
        description: "Verifica tu correo y contraseña e intenta de nuevo.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-14 w-14 items-center justify-center">
            <img
              src={kotanLogo}
              alt="KOTAN Seguridad Digital"
              className="h-14 w-14 object-contain rounded-full shadow-md ring-2 ring-[#00C04B]/50"
            />
          </div>
          <CardTitle className="text-xl font-bold">KOTAN Fleet</CardTitle>
          <CardDescription>KOTAN Seguridad Digital</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="correo">Correo</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="correo"
                  type="email"
                  autoComplete="email"
                  required
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  placeholder="tucorreo@kotan.mx"
                  className="pl-9"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Contraseña</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="pl-9"
                />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Iniciar sesión
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
