import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Lo que está filtrando ahora mismo, quitable de uno en uno (paso 56).
 *
 * ── QUÉ PROBLEMA RESUELVE ────────────────────────────────────────────────────────────────────
 * Con cuatro filtros repartidos entre desplegables y cabeceras, es fácil no acordarse de cuál
 * quedó puesto — y entonces la lista "no encuentra" a alguien que sí existe. Antes solo había
 * «limpiar filtros», que borra TODO: para soltar uno había que rehacer los otros tres.
 *
 * Cada chip dice qué columna y qué valor, y su ✕ suelta SOLO ese. El conteo de arriba («12 de
 * 47») es la otra mitad de la respuesta: dice cuánto se está escondiendo.
 */
export interface ChipFiltro {
  /** De qué es el filtro: «Tipo», «Estatus»… */
  campo: string;
  /** El valor elegido, tal como se lee. */
  valor: string;
  onQuitar: () => void;
}

interface ChipsFiltrosProps {
  chips: ChipFiltro[];
  mostrados: number;
  total: number;
  onLimpiarTodo: () => void;
  /** Singular de lo que se está listando: «cliente», «vehículo», «orden». */
  sustantivo?: string;
  /** Plural, cuando no es simplemente +«s». «orden» → «órdenes», no «ordens». */
  plural?: string;
  className?: string;
}

export function ChipsFiltros({ chips, mostrados, total, onLimpiarTodo, sustantivo = "cliente", plural, className }: ChipsFiltrosProps) {
  const hayFiltros = chips.length > 0;
  const palabra = total === 1 ? sustantivo : (plural ?? `${sustantivo}s`);

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-chips-filtros="">
      {/* El conteo se muestra SIEMPRE, con o sin filtros: saber cuántos hay en total es la
          primera pregunta cuando la lista crece. `aria-live` lo anuncia al filtrar. */}
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {hayFiltros ? (
          <>
            Mostrando <span className="font-semibold text-foreground">{mostrados}</span> de {total} {palabra}
          </>
        ) : (
          <>
            <span className="font-semibold text-foreground">{total}</span> {palabra}
          </>
        )}
      </p>

      {chips.map((c) => (
        <button
          key={`${c.campo}:${c.valor}`}
          type="button"
          onClick={c.onQuitar}
          aria-label={`Quitar el filtro ${c.campo}: ${c.valor}`}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:border-primary/60 hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="text-primary/70">{c.campo}:</span>
          <span className="font-semibold">{c.valor}</span>
          <X className="h-3 w-3 shrink-0" aria-hidden />
        </button>
      ))}

      {chips.length > 1 && (
        <Button type="button" variant="ghost" size="sm" onClick={onLimpiarTodo} className="h-8 px-2 text-[11px] text-muted-foreground">
          Limpiar todo
        </Button>
      )}
    </div>
  );
}
