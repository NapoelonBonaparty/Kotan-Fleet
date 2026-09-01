import { ArrowDownToLine, ArrowUpFromLine, Package } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { CATEGORIA_ARTICULO_LABELS, UNIDAD_ARTICULO_LABELS, type Articulo } from "@/types";

interface TarjetaArticuloProps {
  articulo: Articulo;
  /** Toda la ficha, con historial y el resto de acciones. */
  onAbrir: () => void;
  onEntrada: () => void;
  onSalida: () => void;
}

/**
 * Un consumible en la rejilla.
 *
 * POR QUÉ LA REJILLA ES LA VISTA PRINCIPAL: quien está en el almacén no busca «Arnés universal 6
 * vías», busca *ese arnés*. Una foto se reconoce de un vistazo y un renglón de tabla no. La tabla
 * sigue disponible para cuando lo que se quiere es comparar existencias o revisar ubicaciones.
 *
 * Las dos acciones que se hacen mil veces —sacar y meter material— están en la tarjeta. Todo lo
 * demás (conteo, historial, editar) vive un toque más adentro, en la ficha.
 */
export function TarjetaArticulo({ articulo, onAbrir, onEntrada, onSalida }: TarjetaArticuloProps) {
  const unidad = UNIDAD_ARTICULO_LABELS[articulo.unidad].toLowerCase();
  const agotado = articulo.existencia === 0;
  const bajo = !agotado && articulo.minimo > 0 && articulo.existencia <= articulo.minimo;

  return (
    <div
      className={`group flex flex-col overflow-hidden rounded-2xl border bg-card transition-all hover:shadow-md ${
        agotado ? "border-destructive/30" : bajo ? "border-amber-500/30" : "border-slate-200/90 dark:border-slate-800"
      }`}
    >
      {/* La tarjeta entera abre la ficha. Va como <button> y no como div con onClick para que
          funcione con teclado y la lea un lector de pantalla. */}
      <button
        type="button"
        onClick={onAbrir}
        className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Ver ${articulo.nombre}: ${articulo.existencia} ${unidad}(s)`}
      >
        <div className="relative aspect-square w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
          {articulo.foto ? (
            <img
              src={articulo.foto}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-normal group-hover:scale-[1.03]"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-slate-300 dark:text-slate-700">
              <Package className="h-10 w-10" />
            </span>
          )}

          {(agotado || bajo) && (
            <Badge
              variant={agotado ? "destructive" : "outline"}
              className={`absolute left-2 top-2 h-5 text-[10px] ${
                agotado ? "" : "border-amber-500/40 bg-background/90 text-amber-700 dark:text-amber-400"
              }`}
            >
              {agotado ? "agotado" : "bajo mínimo"}
            </Badge>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-1 p-3">
          <p className="line-clamp-2 text-sm font-semibold leading-snug">{articulo.nombre}</p>
          <p className="text-[11px] text-muted-foreground">
            {CATEGORIA_ARTICULO_LABELS[articulo.categoria]}
            {articulo.ubicacion && ` · ${articulo.ubicacion}`}
          </p>
          <p className="mt-auto pt-1">
            <span className={`text-2xl font-bold ${agotado ? "text-destructive" : bajo ? "text-amber-600" : ""}`}>
              {articulo.existencia}
            </span>{" "}
            <span className="text-[11px] text-muted-foreground">{unidad}(s)</span>
          </p>
        </div>
      </button>

      {/* Sacar y meter material: lo que se hace mil veces al día, a un toque. */}
      <div className="grid grid-cols-2 gap-px border-t border-slate-200/90 bg-slate-200/90 dark:border-slate-800 dark:bg-slate-800">
        <button
          type="button"
          onClick={onSalida}
          disabled={agotado}
          className="flex items-center justify-center gap-1.5 bg-card py-2.5 text-xs font-semibold text-blue-600 transition-colors hover:bg-blue-500/5 disabled:opacity-40 disabled:hover:bg-card dark:text-blue-400"
          aria-label={`Registrar salida de ${articulo.nombre}`}
        >
          <ArrowUpFromLine className="h-4 w-4" />
          Salida
        </button>
        <button
          type="button"
          onClick={onEntrada}
          className="flex items-center justify-center gap-1.5 bg-card py-2.5 text-xs font-semibold text-emerald-600 transition-colors hover:bg-emerald-500/5 dark:text-emerald-400"
          aria-label={`Registrar entrada de ${articulo.nombre}`}
        >
          <ArrowDownToLine className="h-4 w-4" />
          Entrada
        </button>
      </div>
    </div>
  );
}
