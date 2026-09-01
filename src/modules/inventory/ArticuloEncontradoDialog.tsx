import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History, PackageSearch } from "lucide-react";

import { CabeceraDialogo, PieFormulario } from "@/components/common/Formulario";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { CATEGORIA_ARTICULO_LABELS, UNIDAD_ARTICULO_LABELS, type Articulo, type TipoMovimiento } from "@/types";

interface ArticuloEncontradoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  articulo: Articulo | null;
  onMovimiento: (tipo: TipoMovimiento) => void;
  onVerHistorial: () => void;
}

/**
 * Lo que aparece al disparar la pistola sobre un código YA registrado.
 *
 * POR QUÉ no se abre directo la salida: quien está en el almacén con la caja en la mano necesita
 * primero saber **qué** leyó y **cuánto hay** — muchas veces el disparo es justo para eso, para
 * comprobar existencia. Mandarlo directo a un formulario de salida obliga a cancelar para consultar.
 * Aquí se ve la ficha y desde ella se elige qué hacer, sin volver a buscar el artículo en la lista.
 */
export function ArticuloEncontradoDialog({
  open,
  onOpenChange,
  articulo,
  onMovimiento,
  onVerHistorial,
}: ArticuloEncontradoDialogProps) {
  if (!articulo) return null;

  const unidad = UNIDAD_ARTICULO_LABELS[articulo.unidad].toLowerCase();
  const bajo = articulo.minimo > 0 && articulo.existencia <= articulo.minimo;
  const agotado = articulo.existencia === 0;

  const dato = (etiqueta: string, valor: string) => (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{etiqueta}</dt>
      <dd className="text-sm">{valor}</dd>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-lg sm:rounded-3xl sm:p-7"
        // El foco entra en «Salida», que es lo que se hace nueve de cada diez veces tras disparar.
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("enc-salida")?.focus();
        }}
      >
        <div className="space-y-4">
          <CabeceraDialogo
            icono={PackageSearch}
            titulo="Este artículo ya está registrado"
            descripcion={<span className="font-mono">{articulo.codigo}</span>}
          />

          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/30">
            <div className="flex items-start gap-3.5">
              {articulo.foto && (
                <img
                  src={articulo.foto}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-xl border border-slate-200/90 object-cover dark:border-slate-800"
                />
              )}
              <div className="min-w-0 flex-1">
            <p className="text-base font-bold">{articulo.nombre}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span
                className={`text-2xl font-bold ${agotado ? "text-destructive" : bajo ? "text-amber-600" : "text-primary"}`}
              >
                {articulo.existencia}
              </span>
              <span className="text-xs text-muted-foreground">{unidad}(s) en existencia</span>
              {agotado ? (
                <Badge variant="destructive" className="h-5 text-[10px]">
                  agotado
                </Badge>
              ) : (
                bajo && (
                  <Badge variant="outline" className="h-5 border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400">
                    bajo mínimo
                  </Badge>
                )
              )}
            </div>
              </div>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
              {dato("Categoría", CATEGORIA_ARTICULO_LABELS[articulo.categoria])}
              {dato("Ubicación", articulo.ubicacion || "Sin ubicación")}
              {dato("Mínimo", articulo.minimo > 0 ? `${articulo.minimo} ${unidad}(s)` : "Sin alerta")}
              {dato("Costo unitario", articulo.costoUnitario != null ? `$${articulo.costoUnitario}` : "—")}
            </dl>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Button
              id="enc-salida"
              type="button"
              onClick={() => onMovimiento("SALIDA")}
              className="h-11 gap-2 rounded-xl text-xs font-semibold"
              disabled={agotado}
            >
              <ArrowUpFromLine className="h-4 w-4" />
              Registrar salida
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onMovimiento("ENTRADA")}
              className="h-11 gap-2 rounded-xl text-xs font-medium"
            >
              <ArrowDownToLine className="h-4 w-4" />
              Entrada
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onMovimiento("AJUSTE")}
              className="h-11 gap-2 rounded-xl text-xs font-medium"
            >
              <ClipboardCheck className="h-4 w-4" />
              Conteo
            </Button>
          </div>

          {agotado && (
            <p className="text-[11px] text-muted-foreground">
              No hay existencia, así que no se puede registrar una salida. Captura primero una entrada o un conteo.
            </p>
          )}

          <PieFormulario>
            <Button
              type="button"
              variant="outline"
              onClick={onVerHistorial}
              className="h-10 gap-2 rounded-xl px-4 text-xs font-medium"
            >
              <History className="h-4 w-4" />
              Ver movimientos
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-10 rounded-xl px-4 text-xs font-medium"
            >
              Cerrar
            </Button>
          </PieFormulario>
        </div>
      </DialogContent>
    </Dialog>
  );
}
