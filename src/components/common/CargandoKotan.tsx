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
            <circle cx="250" cy="250" r="230" fill="#121212" stroke="#00C04B" strokeWidth="28" />
            <path
              d="M 172 225 V 145 C 172 100, 205 68, 250 68 C 295 68, 328 100, 328 145 V 225"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="32"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 145 220 C 145 208, 155 198, 168 198 L 332 198 C 345 198, 355 208, 355 220 C 355 330, 280 405, 250 445 C 220 405, 145 330, 145 220 Z"
              fill="#FFFFFF"
            />
            <path
              d="M 250 275 C 239 275, 231 283.5, 231 294 C 231 301, 235 307, 241 310.5 L 235 352 C 234 356, 237 359, 241 359 L 259 359 C 263 359, 266 356, 265 352 L 259 310.5 C 265 307, 269 301, 269 294 C 269 283.5, 261 275, 250 275 Z"
              fill="#121212"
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
