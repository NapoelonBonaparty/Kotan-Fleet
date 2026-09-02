import { cn } from "@/lib/utils";

/**
 * El cargador de la casa: el candado de KOTAN quieto en el centro y ondas que salen de él, como el
 * pulso de un rastreador (paso 48b — elegido entre cuatro propuestas).
 *
 * POR QUÉ ONDAS Y NO UN ANILLO GIRANDO: la primera versión ponía un arco dando vueltas y se sentía
 * genérica, un spinner cualquiera con el logo encajado. El radar dice lo que hace la empresa —
 * rastrear— sin escribirlo, y al ser concéntrico el logo nunca se desplaza ni pierde el centro.
 *
 * POR QUÉ EL LOGO NO DA VUELTAS: un candado de cabeza no se lee, y una marca que voltea cada
 * segundo se ve casera — justo lo contrario de lo que se pidió («que se vea profesional»). El logo
 * respira apenas; el movimiento lo ponen las ondas.
 *
 * POR QUÉ EL SVG VA EN LÍNEA Y NO `<img src={logo}>`: este cargador aparece ANTES que nada (el
 * arranque de la app, cada módulo que carga), y un `<img>` es un viaje más a la red justo cuando
 * todavía no ha llegado nada — se vería el hueco antes que el logo. En línea se pinta al instante.
 *
 * RENDIMIENTO: solo animaciones CSS de `transform`/`opacity`, que el navegador compone en la GPU
 * sin recalcular el diseño. Nada de JavaScript, ningún temporizador, cero dependencias.
 */

/** `caja` es el área total (ondas incluidas); `logo`, el candado al centro. La diferencia entre
 *  las dos es el espacio por donde viajan las ondas. */
const TAMANOS = {
  sm: { caja: "h-11 w-11", logo: "h-7 w-7", onda: "border" },
  md: { caja: "h-16 w-16", logo: "h-10 w-10", onda: "border-2" },
  lg: { caja: "h-24 w-24", logo: "h-14 w-14", onda: "border-2" },
} as const;

interface CargandoKotanProps {
  tamano?: keyof typeof TAMANOS;
  /** Texto bajo el logo. Si se omite, solo va el aviso invisible para lectores de pantalla. */
  texto?: string;
  className?: string;
}

export function CargandoKotan({ tamano = "md", texto, className }: CargandoKotanProps) {
  const t = TAMANOS[tamano];
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2.5", className)} role="status" data-cargando-kotan="">
      <div className={cn("relative flex items-center justify-center", t.caja)}>
        {/* Las tres ondas, desfasadas un tercio del ciclo cada una: siempre hay una saliendo,
            otra a medio camino y otra apagándose, así el pulso se ve continuo y no a tirones.
            `pointer-events-none` porque son decorado y no deben estorbar a nada de abajo. */}
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cn("pointer-events-none absolute inset-0 animate-onda-kotan rounded-full border-primary", t.onda)}
            style={{ animationDelay: `${i * 0.7}s` }}
          />
        ))}
        {/* El logo, quieto y legible, respirando apenas. */}
        <div className={cn("relative", t.logo)}>
          <svg viewBox="0 0 500 500" className="h-full w-full animate-latido-kotan" aria-hidden="true">
            {/* Mismo dibujo que src/assets/logo.svg (paso 64): el ícono verde con el candado-escudo.
                Si cambia el logo, cambia aquí también. Los ids llevan prefijo propio para no chocar
                con otro SVG en línea de la misma página. */}
            <defs>
              <linearGradient id="cargando-kotan-fondo" x1="0" y1="0" x2="0.55" y2="1">
                <stop offset="0" stopColor="#5FE277" />
                <stop offset="0.5" stopColor="#1FBF57" />
                <stop offset="0.82" stopColor="#038C43" />
                <stop offset="1" stopColor="#016B38" />
              </linearGradient>
              <radialGradient id="cargando-kotan-brillo" cx="28%" cy="16%" r="75%">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="500" height="500" rx="106" fill="url(#cargando-kotan-fondo)" />
            <rect width="500" height="500" rx="106" fill="url(#cargando-kotan-brillo)" />
            <path d="M 188.2 215 V 153.9 A 61.8 61.8 0 0 1 311.8 153.9 V 215" fill="none" stroke="#FFFFFF" strokeWidth="25.5" />
            <path
              fill="#FFFFFF"
              fillRule="evenodd"
              d="M 145 225.3 A 20 20 0 0 1 165 205.3 H 335 A 20 20 0 0 1 355 225.3 V 300 C 355 370 275 412 250 416 C 225 412 145 370 145 300 Z M 237.8 299.3 A 25.3 25.3 0 1 1 262.2 299.3 V 334.7 A 12.2 12.2 0 0 1 237.8 334.7 Z"
            />
          </svg>
        </div>
      </div>
      {texto && <p className="text-xs font-medium text-muted-foreground">{texto}</p>}
      <span className="sr-only">{texto ?? "Cargando…"}</span>
    </div>
  );
}

/** Ocupa la pantalla completa. Para el arranque de la app y las pantallas todavía vacías. */
export function CargandoPantalla({ texto }: { texto?: string }) {
  return (
    <div className="flex h-pantalla w-full items-center justify-center bg-background">
      <CargandoKotan tamano="lg" texto={texto} />
    </div>
  );
}

/** Centrado dentro de su sección, con aire arriba y abajo. Para tablas y paneles. */
export function CargandoBloque({ texto, className }: { texto?: string; className?: string }) {
  return <CargandoKotan tamano="md" texto={texto} className={cn("w-full py-10", className)} />;
}
