import { ArrowDown, ArrowUp, Check, ChevronDown, Filter } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * Cabecera de columna que ordena Y filtra desde un solo menú (paso 56).
 *
 * ── QUÉ PROBLEMA RESUELVE ────────────────────────────────────────────────────────────────────
 * Con pocos clientes la lista se recorre con la vista. Con muchos, no: hay que poder decir
 * «primero los que más unidades tienen» o «solo los empresariales» donde se está mirando. Antes
 * los filtros vivían todos arriba, lejos de la columna a la que se refieren, y NINGUNA tabla del
 * sistema se podía ordenar.
 *
 * ── POR QUÉ UN MENÚ Y NO «UN TOQUE ORDENA» ───────────────────────────────────────────────────
 * Un toque que ordena es cómodo pero solo hace una cosa, y deja el filtro en otro lado. Un menú
 * por cabecera es UN gesto que se aprende una vez y sirve en todas las columnas: arriba el orden,
 * abajo los filtros que apliquen. Además Radix ya trae el manejo correcto de teclado —flechas,
 * Home/End, escribir para buscar, Escape para cerrar— que reimplementar a mano sale mal.
 *
 * ── ACCESIBILIDAD ────────────────────────────────────────────────────────────────────────────
 * - `aria-sort` va en el `<th>` (no en el botón): es el atributo que un lector de pantalla lee
 *   para anunciar «ordenado ascendente» al recorrer la tabla.
 * - El botón dice en voz alta qué hace y en qué estado está, con `aria-label` completo:
 *   «Flota Asignada: ordenar o filtrar. Ordenado de más a menos. Filtrando: Con vehículos.»
 * - El estado se ve SIN depender del color: flecha para el orden, embudo para el filtro.
 */

export type DireccionOrden = "asc" | "desc";

export interface OpcionFiltroCabecera {
  valor: string;
  etiqueta: string;
  /** Cuántos quedarían con esta opción, contando los DEMÁS filtros pero no el de esta columna. */
  cuantos?: number;
}

interface CabeceraTablaProps {
  titulo: string;
  className?: string;
  /** Clave de orden de esta columna. Sin esto la columna no ofrece ordenar. */
  claveOrden?: string;
  /** La clave que está ordenando ahora mismo, y hacia dónde. */
  ordenActivo?: { clave: string; direccion: DireccionOrden } | null;
  onOrdenar?: (clave: string, direccion: DireccionOrden) => void;
  /**
   * Textos del orden. Se personalizan por columna porque «A → Z» no significa nada en una de
   * números: en Flota se lee «Menos unidades primero», en Estatus «Activos primero». Por eso los
   * iconos son flechas neutras y no las de alfabeto (paso 56).
   */
  etiquetaAsc?: string;
  etiquetaDesc?: string;
  /** Opciones de filtro de esta columna. `valorFiltro` es el elegido ("Todos" = sin filtrar). */
  opcionesFiltro?: OpcionFiltroCabecera[];
  valorFiltro?: string;
  onFiltrar?: (valor: string) => void;
  etiquetaFiltro?: string;
}

export function CabeceraTabla({
  titulo,
  className,
  claveOrden,
  ordenActivo,
  onOrdenar,
  etiquetaAsc = "A → Z",
  etiquetaDesc = "Z → A",
  opcionesFiltro,
  valorFiltro = "Todos",
  onFiltrar,
  etiquetaFiltro = "Mostrar",
}: CabeceraTablaProps) {
  const puedeOrdenar = !!claveOrden && !!onOrdenar;
  const puedeFiltrar = !!opcionesFiltro?.length && !!onFiltrar;

  // Columna sin nada que ofrecer: se queda como cabecera normal, sin fingir que es un botón.
  if (!puedeOrdenar && !puedeFiltrar) return <TableHead className={className}>{titulo}</TableHead>;

  const ordenando = puedeOrdenar && ordenActivo?.clave === claveOrden ? ordenActivo.direccion : null;
  const filtrando = puedeFiltrar && valorFiltro !== "Todos";
  const etiquetaDelFiltro = opcionesFiltro?.find((o) => o.valor === valorFiltro)?.etiqueta;

  return (
    <TableHead
      className={cn("p-0", className)}
      // aria-sort va en el <th>: es lo que anuncia el lector de pantalla al recorrer la tabla.
      aria-sort={ordenando ? (ordenando === "asc" ? "ascending" : "descending") : "none"}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={[
              `${titulo}: ordenar o filtrar.`,
              ordenando ? `Ordenado ${ordenando === "asc" ? etiquetaAsc : etiquetaDesc}.` : null,
              filtrando ? `Filtrando: ${etiquetaDelFiltro}.` : null,
            ]
              .filter(Boolean)
              .join(" ")}
            className={cn(
              "flex min-h-11 w-full items-center gap-1 rounded-md px-2 text-left text-sm font-medium transition-colors",
              "hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              ordenando || filtrando ? "text-primary" : "text-muted-foreground",
              className?.includes("text-right") && "justify-end",
            )}
          >
            <span className="truncate">{titulo}</span>
            {/* Señales de estado que NO dependen del color. */}
            {ordenando === "asc" && <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden />}
            {ordenando === "desc" && <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden />}
            {filtrando && <Filter className="h-3 w-3 shrink-0 fill-current" aria-hidden />}
            {!ordenando && !filtrando && <ChevronDown className="h-3 w-3 shrink-0 opacity-40" aria-hidden />}
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" className="w-56">
          {puedeOrdenar && (
            <>
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">Ordenar</DropdownMenuLabel>
              {(["asc", "desc"] as const).map((dir) => (
                <DropdownMenuItem key={dir} onSelect={() => onOrdenar!(claveOrden!, dir)} className="gap-2 text-xs">
                  <Check className={cn("h-3.5 w-3.5 shrink-0", ordenando === dir ? "opacity-100" : "opacity-0")} />
                  {dir === "asc" ? etiquetaAsc : etiquetaDesc}
                </DropdownMenuItem>
              ))}
            </>
          )}

          {puedeOrdenar && puedeFiltrar && <DropdownMenuSeparator />}

          {puedeFiltrar && (
            <>
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">{etiquetaFiltro}</DropdownMenuLabel>
              {opcionesFiltro!.map((o) => (
                <DropdownMenuItem
                  key={o.valor}
                  onSelect={() => onFiltrar!(o.valor)}
                  // Una opción que dejaría la lista vacía se puede elegir igual (a veces eso ES la
                  // respuesta: «¿quién no tiene vehículos?» → ninguno), pero se ve apagada.
                  className={cn("gap-2 text-xs", o.cuantos === 0 && "opacity-50")}
                >
                  <Check className={cn("h-3.5 w-3.5 shrink-0", valorFiltro === o.valor ? "opacity-100" : "opacity-0")} />
                  <span className="flex-1 truncate">{o.etiqueta}</span>
                  {o.cuantos !== undefined && <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{o.cuantos}</span>}
                </DropdownMenuItem>
              ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </TableHead>
  );
}
