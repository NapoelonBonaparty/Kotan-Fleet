import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Loader2, Save } from "lucide-react";
import { toast } from "sonner";

import { propsInvalido } from "@/components/common/CampoError";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  CAMPO_ERROR_CLS,
  PieFormulario,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { useAuth } from "@/context/AuthContext";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { registrarMovimiento } from "@/services/articuloService";
import { TIPO_MOVIMIENTO_LABELS, UNIDAD_ARTICULO_LABELS, type Articulo, type TipoMovimiento } from "@/types";

interface MovimientoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  articulo: Articulo | null;
  tipo: TipoMovimiento;
  onDone?: () => void;
}

const ICONO: Record<TipoMovimiento, typeof ArrowDownToLine> = {
  ENTRADA: ArrowDownToLine,
  SALIDA: ArrowUpFromLine,
  AJUSTE: ClipboardCheck,
};

const AYUDA: Record<TipoMovimiento, string> = {
  ENTRADA: "Lo que llega al almacén: una compra, una devolución de campo.",
  SALIDA: "Lo que se va: material que se llevó una instalación o un servicio.",
  AJUSTE: "Lo que de verdad hay tras contarlo. Sustituye la cantidad, no la suma ni la resta.",
};

export function MovimientoDialog({ open, onOpenChange, articulo, tipo, onDone }: MovimientoDialogProps) {
  const { firebaseUser } = useAuth();
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const { errores, mostrar, limpiar, limpiarTodos } = useErroresCampo<"cantidad">();

  useEffect(() => {
    if (!open) return;
    setCantidad("");
    setMotivo("");
    limpiarTodos();
  }, [open, limpiarTodos]);

  if (!articulo) return null;

  const unidad = UNIDAD_ARTICULO_LABELS[articulo.unidad].toLowerCase();

  /** Con cuánto quedaría el artículo. Se muestra ANTES de guardar para que nadie se lleve sorpresas. */
  const n = Number(cantidad);
  const valida = cantidad !== "" && Number.isFinite(n) && n >= 0;
  const resultante = !valida ? null : tipo === "ENTRADA" ? articulo.existencia + n : tipo === "SALIDA" ? articulo.existencia - n : n;
  const dejaNegativo = resultante != null && resultante < 0;

  async function handleGuardar(e: React.FormEvent) {
    e.preventDefault();
    if (!articulo) return;
    if (!valida || (tipo !== "AJUSTE" && n === 0)) {
      mostrar({ cantidad: "Escribe una cantidad mayor que cero." });
      return;
    }
    if (dejaNegativo) {
      mostrar({ cantidad: `Solo quedan ${articulo.existencia}. No se puede sacar más de lo que hay.` });
      return;
    }

    setGuardando(true);
    try {
      const quedan = await registrarMovimiento(articulo.id, articulo.nombre, tipo, n, motivo, firebaseUser?.uid ?? null);
      toast.success(`${TIPO_MOVIMIENTO_LABELS[tipo]} registrada. Quedan ${quedan} ${unidad}(s).`);
      onOpenChange(false);
      onDone?.();
    } catch (error) {
      console.error(error);
      toast.error(mensajeErrorFirestore(error, "registrar el movimiento"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-lg sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("mov-cantidad")?.focus();
        }}
      >
        <form onSubmit={handleGuardar} className="space-y-4" noValidate>
          <CabeceraDialogo
            icono={ICONO[tipo]}
            titulo={TIPO_MOVIMIENTO_LABELS[tipo]}
            descripcion={
              <>
                <span className="font-semibold text-foreground">{articulo.nombre}</span> — hay {articulo.existencia} {unidad}(s).
              </>
            }
          />

          <CampoFormulario
            etiqueta={tipo === "AJUSTE" ? `Cantidad contada (${unidad}s)` : `Cantidad (${unidad}s)`}
            htmlFor="mov-cantidad"
            obligatorio
            error={errores.cantidad}
            ayuda={AYUDA[tipo]}
          >
            <Input
              id="mov-cantidad"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={cantidad}
              onChange={(e) => {
                limpiar("cantidad");
                setCantidad(e.target.value);
              }}
              className={cn(CAMPO_CLS, "text-base font-semibold", (errores.cantidad || dejaNegativo) && CAMPO_ERROR_CLS)}
              {...propsInvalido("cantidad", errores.cantidad)}
            />
          </CampoFormulario>

          {resultante != null && !dejaNegativo && (
            <p
              role="status"
              className="rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2 text-xs font-medium text-primary"
            >
              Después de guardar quedarán <span className="font-bold">{resultante}</span> {unidad}(s).
            </p>
          )}

          <CampoFormulario etiqueta="Motivo" htmlFor="mov-motivo" ayuda="Queda en el historial y no se puede editar después.">
            <Textarea
              id="mov-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={2}
              placeholder={tipo === "SALIDA" ? "Ej. Instalación placas ABC-123" : "Ej. Compra a proveedor"}
              autoComplete="off"
              className={CAMPO_CLS}
            />
          </CampoFormulario>

          <PieFormulario>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={guardando}
              className="h-10 rounded-xl px-4 text-xs font-medium"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={guardando || dejaNegativo}
              className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold"
            >
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Registrar
            </Button>
          </PieFormulario>
        </form>
      </DialogContent>
    </Dialog>
  );
}
