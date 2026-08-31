import { AlertTriangle, ArrowRight, UserSearch } from "lucide-react";

import { CabeceraDialogo, PieFormulario } from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatearTelefono } from "@/utils/format";
import type { Cliente } from "@/types";

interface PosibleDuplicadoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parecidos: Cliente[];
  /** Abrir el expediente de uno de ellos, encima de este diálogo y del formulario. */
  onVerCliente?: (cliente: Cliente) => void;
  onCrearDeTodasFormas: () => void;
  cargando?: boolean;
}

/**
 * El aviso de posible cliente repetido.
 *
 * POR QUÉ NO ES EL `ConfirmDialog` genérico: aquí cada coincidencia tiene que ser **pulsable** para
 * ir a ver de quién se trata, y los botones del genérico viven dentro de un `DialogDescription`, que
 * es un `<p>` — meterle botones dentro es HTML inválido. Además el flujo es de tres salidas, no de
 * dos: ver al parecido, crear de todas formas, o volver a revisar lo capturado.
 *
 * Ver a un parecido NO cierra el formulario: el expediente se abre encima y, al cerrarlo, todo lo
 * que se estaba capturando sigue ahí.
 */
export function PosibleDuplicadoDialog({
  open,
  onOpenChange,
  parecidos,
  onVerCliente,
  onCrearDeTodasFormas,
  cargando,
}: PosibleDuplicadoDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-lg sm:rounded-3xl sm:p-7">
        <div className="space-y-4">
          <CabeceraDialogo
            icono={UserSearch}
            titulo="¿Ya existe este cliente?"
            descripcion={
              parecidos.length === 1
                ? "Hay un registro con el mismo teléfono, correo o CURP."
                : `Hay ${parecidos.length} registros con el mismo teléfono, correo o CURP.`
            }
          />

          <ul className="space-y-2">
            {parecidos.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onVerCliente?.(c)}
                  disabled={!onVerCliente}
                  className="group flex w-full items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 text-left transition-all hover:border-primary/40 hover:bg-primary/5 disabled:cursor-default disabled:hover:border-slate-200/90 disabled:hover:bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/30"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{c.nombreCompleto}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatearTelefono(c.telefono)}
                      {c.correo && ` · ${c.correo}`}
                      {c.curp && ` · ${c.curp}`}
                    </p>
                  </div>
                  {onVerCliente && (
                    <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground group-hover:text-primary">
                      Ver expediente
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>

          <div className="flex gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Puede ser la misma persona capturada dos veces, o puede que compartan el teléfono de la casa o del negocio. Si
              revisas un expediente, este formulario se queda como lo dejaste.
            </p>
          </div>

          <PieFormulario>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={cargando}
              className="h-10 rounded-xl px-4 text-xs font-medium"
            >
              Mejor reviso
            </Button>
            <Button
              type="button"
              onClick={onCrearDeTodasFormas}
              disabled={cargando}
              className="h-10 rounded-xl px-5 text-xs font-semibold"
            >
              Crear de todas formas
            </Button>
          </PieFormulario>
        </div>
      </DialogContent>
    </Dialog>
  );
}
