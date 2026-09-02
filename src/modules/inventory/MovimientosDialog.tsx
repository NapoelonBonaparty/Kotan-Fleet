import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History } from "lucide-react";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { CabeceraDialogo } from "@/components/common/Formulario";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { subscribeMovimientos } from "@/services/articuloService";
import { formatFechaHora } from "@/utils/format";
import { TIPO_MOVIMIENTO_LABELS, UNIDAD_ARTICULO_LABELS, type Articulo, type MovimientoInventario } from "@/types";

interface MovimientosDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  articulo: Articulo | null;
}

/** Mismo respaldo que en Dashboard (paso 54): un `tipo` inesperado no debe tumbar el diálogo. */
const ICONO = { ENTRADA: ArrowDownToLine, SALIDA: ArrowUpFromLine, AJUSTE: ClipboardCheck } as const;
const COLOR = {
  ENTRADA: "text-emerald-600 dark:text-emerald-400",
  SALIDA: "text-blue-600 dark:text-blue-400",
  AJUSTE: "text-muted-foreground",
} as const;

/** El libro de un artículo. Es de solo lectura a propósito: un movimiento no se edita ni se borra. */
export function MovimientosDialog({ open, onOpenChange, articulo }: MovimientosDialogProps) {
  const [movimientos, setMovimientos] = useState<MovimientoInventario[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!open || !articulo) return;
    setCargando(true);
    const cancelar = subscribeMovimientos(
      articulo.id,
      (lista) => {
        setMovimientos(lista);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        setCargando(false);
      },
    );
    return cancelar;
  }, [open, articulo]);

  if (!articulo) return null;
  const unidad = UNIDAD_ARTICULO_LABELS[articulo.unidad].toLowerCase();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-xl sm:rounded-3xl sm:p-7">
        <div className="space-y-4">
          <CabeceraDialogo
            icono={History}
            titulo="Movimientos del artículo"
            descripcion={
              <>
                <span className="font-semibold text-foreground">{articulo.nombre}</span> — hay {articulo.existencia} {unidad}(s).
              </>
            }
          />

          {cargando ? (
            <div className="flex justify-center py-10">
              <CargandoKotan />
            </div>
          ) : movimientos.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Este artículo todavía no tiene movimientos registrados.
            </p>
          ) : (
            <ol className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {movimientos.map((m) => {
                const Icono = ICONO[m.tipo] ?? ClipboardCheck;
                const signo = m.tipo === "ENTRADA" ? "+" : m.tipo === "SALIDA" ? "−" : "=";
                return (
                  <li
                    key={m.id}
                    className="flex items-start gap-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/30"
                  >
                    <Icono className={`mt-0.5 h-4 w-4 shrink-0 ${COLOR[m.tipo]}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-sm font-semibold">{TIPO_MOVIMIENTO_LABELS[m.tipo]}</span>
                        <span className={`font-mono text-sm font-bold ${COLOR[m.tipo]}`}>
                          {signo}
                          {m.cantidad}
                        </span>
                        <span className="text-[11px] text-muted-foreground">quedaron {m.existenciaResultante}</span>
                      </div>
                      {m.motivo && <p className="mt-0.5 text-xs text-muted-foreground">{m.motivo}</p>}
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{formatFechaHora(m.fecha)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
