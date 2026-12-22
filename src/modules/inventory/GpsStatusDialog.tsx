import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Save, Wrench } from "lucide-react";
import { toast } from "sonner";

import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { CabeceraDialogo, CampoFormulario, CAMPO_CLS, PieFormulario, SELECT_CLS } from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { ESTATUS_EN_INVENTARIO } from "@/modules/inventory/estatusGps";
import { cambiarEstatusGps } from "@/services/gpsService";
import type { DispositivoGps, EstatusGPS } from "@/types";

interface GpsStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gps: DispositivoGps | null;
  onSuccess?: () => void;
}

const ESTATUS_DISPONIBLES: { value: EstatusGPS; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "EN_STOCK", label: "En almacén (listo para instalar)", icon: CheckCircle2 },
  { value: "EN_REPARACION", label: "En reparación (Taller / Revisión)", icon: Wrench },
  { value: "BAJA_DEFECTUOSO", label: "Baja / Defectuoso (Descartado)", icon: AlertTriangle },
  { value: "EXTRAVIADO", label: "Extraviado / No localizado", icon: AlertTriangle },
];

export function GpsStatusDialog({ open, onOpenChange, gps, onSuccess }: GpsStatusDialogProps) {
  const { firebaseUser } = useAuth();
  const [nuevoEstatus, setNuevoEstatus] = useState<EstatusGPS>("EN_STOCK");
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!open || !gps) return;
    setNuevoEstatus(gps.estatus === "INSTALADO" ? "EN_STOCK" : gps.estatus);
    setMotivo("");
  }, [open, gps]);

  /** No hace falta un flag: el estado inicial es una función pura del GPS, así que se compara. */
  const estatusInicial: EstatusGPS | null = gps ? (gps.estatus === "INSTALADO" ? "EN_STOCK" : gps.estatus) : null;
  const hayCambios = !!gps && (nuevoEstatus !== estatusInicial || motivo.trim() !== "");
  const guarda = useCierreSeguro(hayCambios && !guardando, onOpenChange);

  if (!gps) return null;

  async function handleCambiarEstatus(e: React.FormEvent) {
    e.preventDefault();
    if (!gps) return;

    if (gps.vehiculoId && nuevoEstatus !== "INSTALADO") {
      toast.error("Este GPS está instalado en un vehículo. Para cambiar su estatus debes desmontarlo primero desde Vehículos.");
      return;
    }

    setGuardando(true);
    try {
      await cambiarEstatusGps(gps.id, gps.imei, nuevoEstatus, {
        motivo: motivo.trim() || undefined,
        tecnicoId: firebaseUser?.uid,
      });
      toast.success(`Estatus del GPS actualizado a "${ESTATUS_EN_INVENTARIO[nuevoEstatus]}".`);
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo actualizar el estatus.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-lg sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById(gps?.vehiculoId ? "cerrar-estatus" : "nuevoEstatus")?.focus();
        }}
      >
        <div className="space-y-4">
          <CabeceraDialogo
            icono={RefreshCw}
            titulo="Cambiar estatus del GPS"
            descripcion={
              <>
                Equipo <span className="font-mono font-semibold text-foreground">{gps.imei}</span> ({gps.marcaModelo}).
              </>
            }
          />

          {gps.vehiculoId ? (
            <>
              <div className="flex gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">Equipo instalado actualmente</p>
                  <p className="text-xs">
                    Este GPS está asignado a un vehículo. Si necesitas cambiarlo de estatus a almacén o taller, realiza el
                    desmonte desde la sección de Vehículos o Mantenimiento.
                  </p>
                </div>
              </div>

              <PieFormulario>
                <Button
                  id="cerrar-estatus"
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="h-10 rounded-xl px-4 text-xs font-medium"
                >
                  Entendido
                </Button>
              </PieFormulario>
            </>
          ) : (
            <form onSubmit={handleCambiarEstatus} className="space-y-4" noValidate>
              <CampoFormulario
                etiqueta="Nuevo estatus"
                htmlFor="nuevoEstatus"
                obligatorio
                ayuda="El estatus decide si el equipo aparece como disponible para instalarse."
              >
                <Select value={nuevoEstatus} onValueChange={(v) => setNuevoEstatus(v as EstatusGPS)}>
                  <SelectTrigger id="nuevoEstatus" className={SELECT_CLS}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ESTATUS_DISPONIBLES.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        <span className="flex items-center gap-2">
                          <opt.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                          {opt.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CampoFormulario>

              <CampoFormulario
                etiqueta="Motivo / Observaciones"
                htmlFor="motivo-cambio"
                ayuda="Queda guardado en la bitácora del equipo, que no se puede editar después."
              >
                <Textarea
                  id="motivo-cambio"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej. Antena rota, falla de reporte, ingresado para mantenimiento preventivo..."
                  rows={3}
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
                <Button type="submit" disabled={guardando} className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold">
                  {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Actualizar estatus
                </Button>
              </PieFormulario>
            </form>
          )}
        </div>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="el cambio de estatus y su motivo"
      />
    </Dialog>
  );
}
