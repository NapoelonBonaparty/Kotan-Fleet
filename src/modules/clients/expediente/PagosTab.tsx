import { Loader2 } from "lucide-react";
import { useState } from "react";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PANTALLA_ANCHA, useMediaQuery } from "@/hooks/useMediaQuery";
import type { Pago, Vehiculo } from "@/types";
import { etiquetaPeriodo } from "@/utils/facturacion";
import { formatFecha, formatMoneda } from "@/utils/format";
import type { DatosExpediente } from "./useExpedienteCliente";

/** Con años de historia los pagos crecen sin tope (paso 45): se pintan los recientes y un botón trae el resto. */
const PRIMEROS = 50;

/** Las placas que cubre el pago. Un pago puede ser de varias unidades, o de ninguna en particular. */
function Unidades({ pago, vehiculosPorId }: { pago: Pago; vehiculosPorId: Map<string, Vehiculo> }) {
  const placas = pago.vehiculoIds.map((id) => vehiculosPorId.get(id)?.placas ?? "eliminada");
  if (placas.length === 0) return <span className="text-xs text-muted-foreground">General</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1" title={placas.join(", ")}>
      {placas.slice(0, 2).map((p, i) => (
        <span key={pago.vehiculoIds[i]} className="whitespace-nowrap rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-bold">
          {p}
        </span>
      ))}
      {placas.length > 2 && <span className="text-[11px] text-muted-foreground">+{placas.length - 2}</span>}
    </span>
  );
}

/** El mes que paga; si no es mensualidad (instalación, equipo…), de qué fue el cobro. */
function quePaga(pago: Pago): string {
  return pago.periodos?.length ? pago.periodos.map(etiquetaPeriodo).join(", ") : pago.concepto;
}

export function PagosTab({ datos: { cargando, pagos, vehiculosPorId } }: { datos: DatosExpediente }) {
  const [verTodos, setVerTodos] = useState(false);
  const ancha = useMediaQuery(PANTALLA_ANCHA);
  const visibles = verTodos ? pagos : pagos.slice(0, PRIMEROS);

  if (cargando || pagos.length === 0) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border bg-card py-10 text-xs text-muted-foreground">
        {cargando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {cargando ? "Cargando pagos…" : "No hay pagos registrados para este cliente."}
      </div>
    );
  }

  return (
    <div className="overflow-clip rounded-xl border bg-card shadow-sm [&>div]:overflow-visible">
      {ancha ? (
        <Table>
          <TableHeader className="[&_th]:sticky [&_th]:-top-4 [&_th]:z-10 [&_th]:border-b [&_th]:bg-muted [&_th]:text-xs sm:[&_th]:-top-5">
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Unidad</TableHead>
              <TableHead>Mes que paga</TableHead>
              <TableHead>Forma</TableHead>
              <TableHead className="text-right">Monto</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.map((p) => (
              <TableRow key={p.id} className="text-xs hover:bg-muted/30">
                <TableCell className="text-muted-foreground">{formatFecha(p.fechaPago)}</TableCell>
                <TableCell>
                  <Unidades pago={p} vehiculosPorId={vehiculosPorId} />
                </TableCell>
                <TableCell>{quePaga(p)}</TableCell>
                <TableCell>{p.metodoPago}</TableCell>
                <TableCell className="text-right font-mono font-bold">{formatMoneda(p.monto)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <ul className="divide-y">
          {visibles.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <Unidades pago={p} vehiculosPorId={vehiculosPorId} />
                  <span className="text-muted-foreground">{quePaga(p)}</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {formatFecha(p.fechaPago)} · {p.metodoPago}
                </p>
              </div>
              <span className="shrink-0 font-mono text-sm font-bold">{formatMoneda(p.monto)}</span>
            </li>
          ))}
        </ul>
      )}
      {pagos.length > visibles.length && (
        <button
          type="button"
          onClick={() => setVerTodos(true)}
          className="min-h-11 w-full border-t text-center text-xs font-semibold text-primary transition-colors duration-rapida hover:bg-accent"
        >
          Mostrar los {pagos.length - visibles.length} pagos anteriores
        </button>
      )}
    </div>
  );
}
