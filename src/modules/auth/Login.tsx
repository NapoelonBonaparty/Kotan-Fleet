import { useState, type CSSProperties, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Loader2, Lock, Mail, MapPin, Navigation2, Radio, Route, SatelliteDish, ShieldCheck, Truck } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import kotanLogo from "@/assets/logo.svg";

/** Íconos que orbitan el escudo central del panel de bienvenida — representan servicios reales
 *  de KOTAN (rastreo satelital, ubicación, flotilla, geocercas/rutas, alertas, control remoto),
 *  no íconos genéricos de stack de desarrollo. Inspirado en el patrón visual de un bloque de
 *  login animado que mandó el usuario (órbitas + ripple alrededor de un panel oscuro) — se tomó
 *  el PATRÓN, no sus íconos (JS/React/Figma, de un stack de desarrollo web, no aplican a una
 *  empresa de GPS/seguridad vehicular) ni su copy en inglés. */
const ICONOS_ORBITA: { icono: typeof ShieldCheck; radio: number; duracion: number; delay: number; reverse?: boolean }[] = [
  { icono: SatelliteDish, radio: 108, duracion: 16, delay: 0 },
  { icono: MapPin, radio: 108, duracion: 16, delay: -5.3 },
  { icono: Truck, radio: 108, duracion: 16, delay: -10.6 },
  { icono: Route, radio: 156, duracion: 22, delay: 0, reverse: true },
  { icono: Radio, radio: 156, duracion: 22, delay: -11, reverse: true },
  { icono: Navigation2, radio: 66, duracion: 12, delay: 0 },
];

/** Servicios reales de KOTAN (rastreo GPS, geocercas, corte de motor remoto, reportes de
 *  flotilla — ver kotan.mx), redactados aquí con palabras propias, no copiados de su copy. */
const CHIPS_SERVICIO = ["Rastreo satelital 24/7", "Geocercas y alertas", "Corte de motor remoto", "Reportes de flotilla"];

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
      <div className="dark flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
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
    // "dark" activa la paleta oscura que ya existía en index.css (definida desde el scaffold
    // inicial, con los mismos tonos verdes de KOTAN, pero sin usarse en ningún otro lado de la
    // app) — así el panel del formulario y el panel de marca comparten exactamente el mismo
    // fondo (bg-background) y Card/Input/Label/Button se ven correctos automáticamente, sin
    // sobreescribir colores a mano campo por campo.
    <div className="dark relative grid min-h-screen overflow-hidden bg-background text-foreground lg:grid-cols-2">
      {/* Resplandor de fondo compartido entre las dos mitades, para que no se vean como dos
          rectángulos pegados sino como una sola composición */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0"
        style={{ background: "radial-gradient(900px circle at 50% 35%, rgba(0,192,75,0.10), transparent 65%)" }}
      />

      {/* Panel de marca — oculto en móvil (el formulario ya funcionaba bien solo, no hace falta
          arriesgar esa vista). Solo visual: nada aquí lee ni escribe estado del formulario. */}
      <div className="relative z-10 hidden flex-col items-center justify-center overflow-hidden lg:flex">
        <style>{`
          @keyframes kotan-orbit {
            from { transform: rotate(0deg) translateX(var(--kotan-r)) rotate(0deg); }
            to   { transform: rotate(360deg) translateX(var(--kotan-r)) rotate(-360deg); }
          }
          @keyframes kotan-orbit-reverse {
            from { transform: rotate(0deg) translateX(var(--kotan-r)) rotate(0deg); }
            to   { transform: rotate(-360deg) translateX(var(--kotan-r)) rotate(360deg); }
          }
          @keyframes kotan-sweep {
            from { transform: rotate(0deg); }
            to   { transform: rotate(360deg); }
          }
          .kotan-orbit-item {
            position: absolute;
            top: 50%;
            left: 50%;
            margin: -14px;
            animation-name: kotan-orbit;
            animation-timing-function: linear;
            animation-iteration-count: infinite;
          }
          .kotan-orbit-item.kotan-reverse {
            animation-name: kotan-orbit-reverse;
          }
        `}</style>

        {/* Fondo tipo mapa/radar, muy sutil */}
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.15]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(0,192,75,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(0,192,75,0.5) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="relative z-10 flex flex-col items-center gap-10 px-10 text-center">
          <div className="relative flex h-72 w-72 items-center justify-center" aria-hidden>
            {/* anillos de radar */}
            <span className="absolute h-24 w-24 animate-ping rounded-full bg-[#00C04B]/20" />
            <span className="absolute h-24 w-24 rounded-full border border-[#00C04B]/30" />
            <span className="absolute h-40 w-40 rounded-full border border-[#00C04B]/20" />
            <span className="absolute h-56 w-56 rounded-full border border-[#00C04B]/10" />

            {/* barrido de radar */}
            <div
              className="absolute h-56 w-56 rounded-full"
              style={{
                background: "conic-gradient(from 0deg, rgba(0,192,75,0.35), transparent 35%)",
                animation: "kotan-sweep 4s linear infinite",
              }}
            />

            {/* escudo central — mismas formas/colores que el logo real de KOTAN */}
            <div className="relative z-10 flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#00C04B] bg-card shadow-[0_0_40px_rgba(0,192,75,0.35)]">
              <ShieldCheck className="h-10 w-10 text-[#00C04B]" />
            </div>

            {ICONOS_ORBITA.map(({ icono: Icono, radio, duracion, delay, reverse }, i) => (
              <div
                key={i}
                className={reverse ? "kotan-orbit-item kotan-reverse" : "kotan-orbit-item"}
                style={{ "--kotan-r": `${radio}px`, animationDuration: `${duracion}s`, animationDelay: `${delay}s` } as CSSProperties}
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#00C04B]/40 bg-card text-[#00C04B] shadow-sm">
                  <Icono className="h-3.5 w-3.5" />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl font-bold leading-tight text-white sm:text-4xl">
              Localiza tus unidades <span className="text-[#00C04B]">en todo momento</span>
            </h1>
            <p className="mx-auto max-w-xs text-sm text-white/70">
              Rastreo GPS, alertas y control remoto de tu flotilla, sin importar la hora.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {CHIPS_SERVICIO.map((chip) => (
              <span key={chip} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/80">
                {chip}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Panel del formulario — mismo Card, mismos campos, misma lógica de siempre. Sin fondo
          propio: comparte el bg-background del contenedor para que no se note ninguna costura
          entre esta mitad y la del radar. */}
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4">
        <Card className="w-full max-w-sm bg-white/[0.04] shadow-2xl backdrop-blur-xl">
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
    </div>
  );
}
