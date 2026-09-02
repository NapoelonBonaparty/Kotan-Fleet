import { useEffect, useId, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Panel de detalle que se abre AL LADO de lo que ya estás viendo (paso 55).
 *
 * ── QUÉ PROBLEMA RESUELVE ────────────────────────────────────────────────────────────────────
 * En el expediente de un cliente, tocar una unidad CERRABA el expediente y navegaba a otro
 * módulo (`expediente.cerrar()` + `navigate("/vehiculos?…")`). Para volver al cliente había que
 * regresar a Clientes y buscarlo otra vez. Mirar tres unidades costaba seis viajes.
 *
 * ── POR QUÉ NO ES OTRO DIÁLOGO ENCIMA ────────────────────────────────────────────────────────
 * Un `<Dialog>` anidado sería modal: atraparía el foco y volvería inerte el expediente de abajo
 * — se vería, pero no se podría usar, y en la práctica tapa lo que uno quiere seguir mirando.
 * Este panel es una REGIÓN dentro del mismo diálogo, así que hay UN solo ámbito de foco, cero
 * peleas de `z-index`, y en escritorio la lista de la izquierda sigue viva: se puede seguir
 * recorriendo mientras el panel muestra la unidad.
 *
 * ── CÓMO SE COMPORTA ─────────────────────────────────────────────────────────────────────────
 * - Escritorio (≥1024px): columna fija a la derecha, la ventana se ensancha para hacerle lugar.
 * - Móvil/tableta: cubre el contenido con un botón «Regresar» arriba — el gesto que la gente
 *   espera en un teléfono. La ventana de abajo NO se cierra: al regresar sigues donde estabas.
 *
 * ── ACCESIBILIDAD ────────────────────────────────────────────────────────────────────────────
 * - `role="region"` con `aria-labelledby` apuntando al título: un lector de pantalla anuncia
 *   qué se abrió, sin fingir que es un diálogo (no lo es: no atrapa el foco).
 * - Al abrir mueve el foco al encabezado del panel, y al cerrar lo REGRESA al elemento que lo
 *   abrió (`origenRef`) — sin eso el foco cae al `<body>` y con teclado te quedas en la nada.
 * - Escape cierra SOLO el panel. Se registra en captura y detiene la propagación, para que el
 *   diálogo de abajo no se cierre también: una tecla, una capa.
 */
export interface PanelDetalleProps {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  subtitulo?: string;
  /** Se le devuelve el foco al cerrar. Sin esto el foco se pierde y el teclado queda huérfano. */
  origenRef?: React.RefObject<HTMLElement | null>;
  children: ReactNode;
  /** Acciones del pie (editar, abrir expediente completo…). */
  acciones?: ReactNode;
  className?: string;
}

export function PanelDetalle({ abierto, onCerrar, titulo, subtitulo, origenRef, children, acciones, className }: PanelDetalleProps) {
  const idTitulo = useId();
  const region = useRef<HTMLElement>(null);

  /**
   * Escape cierra SOLO esta capa.
   *
   * ⚠ VA EN `window` Y EN CAPTURA, no en `document` (medido en el paso 55, no supuesto). Radix
   * registra su cierre de diálogo en `document`; con el listener también en `document` el suyo
   * corría PRIMERO —lo montó antes— y una sola tecla Escape cerraba el panel **y el expediente
   * completo**. El recorrido de captura empieza en `window` y de ahí baja a `document`, así que
   * escuchar arriba gana sin depender del orden en que se montó cada cosa.
   *
   * `stopImmediatePropagation` además evita que otro oyente de la MISMA capa (los atajos
   * globales) reaccione al mismo Escape.
   */
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      e.stopPropagation();
      e.preventDefault();
      onCerrar();
    };
    window.addEventListener("keydown", alTeclear, true);
    return () => window.removeEventListener("keydown", alTeclear, true);
  }, [abierto, onCerrar]);

  /**
   * Foco al abrir, y de vuelta al origen al cerrar.
   *
   * ⚠ EL REGRESO VA EN LA LIMPIEZA DEL EFECTO, no en una rama `else` (corregido en el paso 55
   * tras medirlo). Quien usa este panel lo DESMONTA para cerrarlo —`if (!vehiculo) return null`—
   * en vez de pasarle `abierto=false`, así que la rama del cierre nunca corría y el foco se
   * quedaba en el aire: con teclado, cerrar el panel te dejaba en la nada. La limpieza corre en
   * los dos casos, cerrar y desmontar.
   */
  useEffect(() => {
    if (!abierto) return;
    // Se captura el origen AL ABRIR, no al cerrar: si para entonces el ref ya apunta a otro botón
    // (porque se abrió otra unidad), el foco regresaría al equivocado.
    const origen = origenRef?.current;
    const t = setTimeout(() => region.current?.focus(), 30);
    return () => {
      clearTimeout(t);
      origen?.focus?.();
    };
  }, [abierto, origenRef]);

  if (!abierto) return null;

  return (
    <aside
      ref={region}
      role="region"
      tabIndex={-1}
      aria-labelledby={idTitulo}
      data-panel-detalle=""
      className={cn(
        // Móvil: cubre el contenido. Escritorio: columna propia que empuja, no tapa.
        "absolute inset-0 z-10 flex flex-col bg-background focus:outline-none lg:static lg:z-auto lg:w-[400px] lg:shrink-0 lg:border-l",
        "animate-in duration-normal ease-out slide-in-from-bottom-4 lg:slide-in-from-bottom-0 lg:slide-in-from-right-4",
        className,
      )}
    >
      <div className="flex items-start gap-2 border-b bg-card/80 p-3 backdrop-blur-md sm:p-4">
        {/* «Regresar» solo en móvil: es el gesto esperado ahí. En escritorio estorbaría, porque
            lo de atrás nunca se tapó. */}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCerrar}
          className="-ml-1 h-11 shrink-0 gap-1.5 px-2 text-xs font-semibold lg:hidden"
        >
          <ArrowLeft className="h-4 w-4" />
          Regresar
        </Button>

        <div className="min-w-0 flex-1">
          <p id={idTitulo} className="truncate font-mono text-sm font-bold leading-tight sm:text-base">
            {titulo}
          </p>
          {subtitulo && <p className="truncate text-xs text-muted-foreground">{subtitulo}</p>}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onCerrar}
          aria-label="Cerrar el detalle"
          className="hidden h-9 w-9 shrink-0 lg:inline-flex"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">{children}</div>

      {acciones && <div className="flex flex-wrap items-center gap-2 border-t bg-card/80 p-3 backdrop-blur-md">{acciones}</div>}
    </aside>
  );
}

/** Un renglón de dato dentro del panel. Existe para que las tres secciones se vean iguales. */
export function DatoPanel({ etiqueta, children, resaltado }: { etiqueta: string; children: ReactNode; resaltado?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed py-2 last:border-0">
      <span className="shrink-0 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{etiqueta}</span>
      <span className={cn("min-w-0 text-right text-sm", resaltado ? "font-semibold text-foreground" : "text-foreground")}>{children}</span>
    </div>
  );
}

/** Título de sección dentro del panel, con ancla para poder abrirlo directo en esa parte. */
export function SeccionPanel({ id, icono, titulo, children }: { id: string; icono: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <section data-seccion={id} className="scroll-mt-2">
      <h3 className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        {icono}
        {titulo}
      </h3>
      <div className="rounded-xl border bg-card px-3">{children}</div>
    </section>
  );
}
