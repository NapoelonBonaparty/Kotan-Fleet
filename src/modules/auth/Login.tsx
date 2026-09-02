import { useEffect, useRef, useState, type AnimationEvent, type CSSProperties, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, Loader2, MapPin, Navigation2, Radio, Route, SatelliteDish, ShieldCheck, Truck } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import kotanLogo from "@/assets/logo.svg";

/** Íconos que orbitan el logo central del panel de bienvenida — representan servicios reales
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

/**
 * Traduce el error de Firebase Auth a una frase para la persona (paso 64).
 *
 * `credenciales` dice si el problema fue el correo/contraseña: en ese caso el formulario vacía la
 * contraseña y sacude, como la ventana de entrada de macOS. Firebase, con la protección contra
 * enumeración de cuentas que trae por omisión, responde `auth/invalid-credential` tanto para una
 * contraseña mal como para un correo que no existe — y a propósito el mensaje no distingue: decir
 * «ese correo no existe» le regalaría a un extraño la lista de quién sí tiene cuenta.
 */
function describirError(error: unknown): { texto: string; credenciales: boolean } {
  const codigo = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  switch (codigo) {
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return { texto: "Correo o contraseña incorrectos.", credenciales: true };
    case "auth/too-many-requests":
      return { texto: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.", credenciales: true };
    case "auth/user-disabled":
      return { texto: "Esta cuenta está deshabilitada. Habla con el administrador.", credenciales: false };
    case "auth/network-request-failed":
      return { texto: "Sin conexión. Revisa tu internet e inténtalo de nuevo.", credenciales: false };
    default:
      return { texto: "No se pudo iniciar sesión. Inténtalo de nuevo.", credenciales: false };
  }
}

export default function Login() {
  const { firebaseUser, usuario, login, logout, loading } = useAuth();
  const location = useLocation();
  const [correo, setCorreo] = useState("");
  const [password, setPassword] = useState("");
  const [verPassword, setVerPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** Mensaje bajo los campos. `null` = todo bien (o todavía no se intentó). */
  const [error, setError] = useState<string | null>(null);
  /** Mientras es `true` el formulario lleva la clase de la sacudida; se apaga solo al terminar. */
  const [sacudir, setSacudir] = useState(false);
  const refCorreo = useRef<HTMLInputElement>(null);
  const refPassword = useRef<HTMLInputElement>(null);

  // En escritorio el cursor ya está en el correo al llegar, como en la entrada de macOS. En un
  // teléfono no: enfocar un campo abre el teclado encima de media pantalla sin que nadie lo pida.
  useEffect(() => {
    if (window.matchMedia?.("(pointer: fine)").matches) refCorreo.current?.focus();
  }, []);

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
      <div className="dark flex min-h-pantalla items-center justify-center bg-background px-4 text-foreground">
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
    setError(null);
    try {
      await login(correo, password);
    } catch (err) {
      console.error(err);
      const { texto, credenciales } = describirError(err);
      setError(texto);
      // Contraseña mal: se borra para que el siguiente intento empiece limpio (nadie quiere
      // borrar ocho puntitos a mano) y el foco vuelve al campo para reintentar sin tocar el ratón.
      if (credenciales) setPassword("");
      // La sacudida se apaga y se vuelve a prender en el siguiente cuadro: así un segundo intento
      // fallido también sacude aunque la sacudida anterior no hubiera terminado.
      setSacudir(false);
      requestAnimationFrame(() => setSacudir(true));
      // Los problemas que NO son de credenciales (sin red, cuenta deshabilitada, algo raro) también
      // van al toast, que es más difícil de pasar por alto que una línea bajo el campo.
      if (!credenciales) toast.error("No se pudo iniciar sesión", { description: texto });
      setTimeout(() => refPassword.current?.focus(), 0);
    } finally {
      setSubmitting(false);
    }
  }

  function alTerminarAnimacion(e: AnimationEvent<HTMLFormElement>) {
    if (e.animationName === "sacudida-kotan") setSacudir(false);
  }

  return (
    // "dark" activa la paleta oscura que ya existía en index.css (definida desde el scaffold
    // inicial, con los mismos tonos verdes de KOTAN, pero sin usarse en ningún otro lado de la
    // app) — así el panel del formulario y el panel de marca comparten exactamente el mismo
    // fondo (bg-background) y Card/Input/Label/Button se ven correctos automáticamente, sin
    // sobreescribir colores a mano campo por campo.
    <div className="dark relative grid min-h-pantalla overflow-hidden bg-background text-foreground lg:grid-cols-2">
      {/* Fondo compartido entre las dos mitades (paso 64): un resplandor al centro y dos manchas
          de color muy difuminadas, verde arriba a la izquierda y esmeralda abajo a la derecha,
          para que la pantalla tenga profundidad y no se vea como dos rectángulos pegados. Son
          estáticas a propósito: el desenfoque grande cuesta en GPU y animarlo se sentiría en un
          teléfono modesto. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{ background: "radial-gradient(900px circle at 50% 35%, rgba(0,192,75,0.10), transparent 65%)" }}
        />
        <div className="absolute -left-40 -top-40 h-[560px] w-[560px] rounded-full bg-brand/20 blur-3xl" />
        <div className="absolute -bottom-48 -right-32 h-[600px] w-[600px] rounded-full bg-emerald-700/25 blur-3xl" />
      </div>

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
          className="absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(0,192,75,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(0,192,75,0.5) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="relative z-10 flex flex-col items-center gap-10 px-10 text-center">
          <div className="relative flex h-72 w-72 items-center justify-center" aria-hidden>
            {/* anillos de radar */}
            <span className="absolute h-24 w-24 animate-ping rounded-full bg-brand/20" />
            <span className="absolute h-24 w-24 rounded-full border border-brand/30" />
            <span className="absolute h-40 w-40 rounded-full border border-brand/20" />
            <span className="absolute h-56 w-56 rounded-full border border-brand/10" />

            {/* barrido de radar */}
            <div
              className="absolute h-56 w-56 rounded-full"
              style={{
                background: "conic-gradient(from 0deg, rgba(0,192,75,0.35), transparent 35%)",
                animation: "kotan-sweep 4s linear infinite",
              }}
            />

            {/* Al centro, el logo de KOTAN Fleet tal cual (paso 64): antes había un ícono de escudo
                genérico dentro de un círculo. */}
            <img
              src={kotanLogo}
              alt=""
              className="relative z-10 h-24 w-24 rounded-[22%] shadow-[0_24px_60px_-12px_rgba(0,192,75,0.6)]"
            />

            {ICONOS_ORBITA.map(({ icono: Icono, radio, duracion, delay, reverse }, i) => (
              <div
                key={i}
                className={reverse ? "kotan-orbit-item kotan-reverse" : "kotan-orbit-item"}
                style={{ "--kotan-r": `${radio}px`, animationDuration: `${duracion}s`, animationDelay: `${delay}s` } as CSSProperties}
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full border border-brand/40 bg-card text-brand shadow-sm">
                  <Icono className="h-3.5 w-3.5" />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <h2 className="text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
              Localiza tus unidades <span className="text-brand">en todo momento</span>
            </h2>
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

      {/* Panel del formulario (paso 64): la tarjeta al estilo de la entrada de Apple — el logo
          arriba, un solo grupo de campos apilados con un filete entre ellos, un botón, y nada más.
          Los campos, la validación nativa (`required`), el autocompletado del navegador y la lógica
          de `login` son los mismos de siempre; lo que cambió es el acabado y lo que pasa al fallar. */}
      <div className="relative z-10 flex min-h-pantalla items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px] animate-in fade-in slide-in-from-bottom-3 duration-500">
          {/* Borde degradado: el contenedor de afuera es 1px más grande y lleva un degradado de
              blanco a casi nada; el de adentro lo tapa con su fondo. Así el filo de la tarjeta se
              ve iluminado por arriba y se desvanece hacia abajo, como el cristal de macOS. */}
          <div className="rounded-[28px] bg-gradient-to-b from-white/[0.16] via-white/[0.06] to-white/[0.03] p-px shadow-[0_40px_120px_-30px_rgba(0,0,0,0.85)]">
            <div className="rounded-[27px] bg-[#0b1322]/85 px-6 pb-7 pt-9 backdrop-blur-2xl sm:px-9" data-tarjeta-login="">
              <img
                src={kotanLogo}
                alt="KOTAN Seguridad Digital"
                className="mx-auto h-[76px] w-[76px] rounded-[22%] shadow-[0_18px_40px_-12px_rgba(0,192,75,0.55)]"
              />
              <h1 className="mt-5 text-center text-xl font-bold leading-tight tracking-tight text-white">
                Inicia sesión en KOTAN Fleet
              </h1>
              <p className="mt-1.5 text-center text-sm text-white/55">Plataforma de KOTAN Seguridad Digital</p>

              <form
                onSubmit={handleSubmit}
                onAnimationEnd={alTerminarAnimacion}
                className={cn("mt-7 space-y-4", sacudir && "animate-sacudida-kotan")}
                data-formulario-login=""
              >
                {/* Los dos campos en un solo grupo: un contenedor con el fondo y el borde, y cada
                    campo transparente adentro. El foco y el error se pintan en el grupo entero. */}
                <div
                  className={cn(
                    "overflow-hidden rounded-2xl border bg-white/[0.06] transition-[border-color,box-shadow] duration-200",
                    // Con error, el halo del foco también es rojo: si fuera verde parecería que ya todo está bien.
                    error
                      ? "border-red-400/50 focus-within:border-red-400/70 focus-within:shadow-[0_0_0_4px_rgba(248,113,113,0.16)]"
                      : "border-white/10 focus-within:border-brand/70 focus-within:shadow-[0_0_0_4px_hsl(var(--brand)/0.16)]",
                  )}
                >
                  <div className="relative border-b border-white/10">
                    <Label htmlFor="correo" className="pointer-events-none absolute left-4 top-2.5 text-xs font-medium text-white/50">
                      Correo
                    </Label>
                    <input
                      ref={refCorreo}
                      id="correo"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={correo}
                      onChange={(e) => {
                        setCorreo(e.target.value);
                        if (error) setError(null);
                      }}
                      aria-invalid={error ? true : undefined}
                      placeholder="tucorreo@kotan.mx"
                      className="campo-login h-[58px] w-full bg-transparent px-4 pb-2 pt-6 text-[15px] text-white outline-none transition-colors placeholder:text-white/25 focus:bg-white/[0.03]"
                    />
                  </div>
                  <div className="relative">
                    <Label htmlFor="password" className="pointer-events-none absolute left-4 top-2.5 text-xs font-medium text-white/50">
                      Contraseña
                    </Label>
                    <input
                      ref={refPassword}
                      id="password"
                      type={verPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? "error-login" : undefined}
                      placeholder="••••••••"
                      className="campo-login h-[58px] w-full bg-transparent pb-2 pl-4 pr-14 pt-6 text-[15px] text-white outline-none transition-colors placeholder:text-white/25 focus:bg-white/[0.03]"
                    />
                    <button
                      type="button"
                      onClick={() => setVerPassword((v) => !v)}
                      aria-label={verPassword ? "Ocultar la contraseña" : "Mostrar la contraseña"}
                      aria-pressed={verPassword}
                      className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      {verPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p
                    id="error-login"
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-[13px] leading-snug text-red-300"
                    data-error-login=""
                  >
                    <AlertCircle className="mt-px h-4 w-4 shrink-0" aria-hidden />
                    <span>{error}</span>
                  </p>
                )}

                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-12 w-full rounded-2xl bg-gradient-to-b from-[#22d264] to-[#00a844] text-[15px] font-semibold text-[#03210f] shadow-[0_10px_30px_-10px_rgba(0,192,75,0.7),inset_0_1px_0_rgba(255,255,255,0.35)] transition-[transform,box-shadow,filter] duration-150 hover:brightness-105 hover:shadow-[0_14px_36px_-10px_rgba(0,192,75,0.85),inset_0_1px_0_rgba(255,255,255,0.4)] active:scale-[0.985] disabled:opacity-70"
                >
                  {submitting && <Loader2 className="animate-spin" />}
                  Iniciar sesión
                </Button>
              </form>

              <p className="mt-6 text-center text-[11px] text-white/35">KOTAN Seguridad Digital · Comitán, Chiapas</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
