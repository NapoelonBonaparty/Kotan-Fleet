import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { FILAS_POR_TANDA, type Paginacion } from "@/hooks/usePaginacion";

interface MostrarMasProps {
  paginacion: Paginacion<unknown>;
  /** Cómo se llama lo que se está listando, en plural. Ej. "vehículos". */
  que: string;
}

interface FilaMostrarMasProps extends MostrarMasProps {
  /** Cuántas columnas tiene la tabla, para que la fila las abarque todas. */
  columnas: number;
}

/**
 * Última fila de una tabla paginada. No aparece si ya se está mostrando todo.
 *
 * «Mostrar todos» existe a propósito aunque vuelva a pintarlo todo: es lo que permite buscar con
 * Ctrl+F o imprimir la lista completa. La advertencia sale solo cuando de verdad va a doler.
 */
export function FilaMostrarMas({ columnas, paginacion, que }: FilaMostrarMasProps) {
  if (!paginacion.hayMas) return null;

  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columnas} className="py-4">
        <MostrarMas paginacion={paginacion} que={que} />
      </TableCell>
    </TableRow>
  );
}

/** Lo mismo sin la fila de tabla, para las listas de tarjetas del celular. */
export function MostrarMas({ paginacion, que }: MostrarMasProps) {
  if (!paginacion.hayMas) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
      <span>
        Mostrando {paginacion.total - paginacion.restantes} de {paginacion.total} {que}.
      </span>
      <Button type="button" variant="outline" size="sm" onClick={paginacion.mostrarMas}>
        <ChevronDown className="h-3.5 w-3.5" />
        Mostrar {Math.min(FILAS_POR_TANDA, paginacion.restantes)} más
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={paginacion.mostrarTodos}
        title={paginacion.restantes > 500 ? "Con esta cantidad de filas la pantalla puede tardar en responder." : undefined}
      >
        Mostrar los {paginacion.total}
      </Button>
    </div>
  );
}
