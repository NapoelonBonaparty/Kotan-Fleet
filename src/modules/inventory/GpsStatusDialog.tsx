import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Wrench } from "lucide-react";
import { toast } from "sonner";

import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { cambiarEstatusGps } from "@/services/gpsService";
import { ESTATUS_GPS_LABELS, type DispositivoGps, type EstatusGPS } from "@/types";

interface GpsStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gps: DispositivoGps | null;
  onSuccess?: () => void;
}

const ESTATUS_DISPONIBLES: { value: EstatusGPS; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "EN_STOCK", label: "En stock (Disponible en almacén)", icon: CheckCircle2 },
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
      toast.success(`Estatus del GPS actualizado a "${ESTATUS_GPS_LABELS[nuevoEstatus]}".`);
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cambiar Estatus del GPS</DialogTitle>
          <DialogDescription>
            Actualiza la condición operativa del equipo <span className="font-mono font-semibold text-foreground">{gps.imei}</span> ({gps.marcaModelo}).
          </DialogDescription>
        </DialogHeader>

        {gps.vehiculoId ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
            <p className="font-semibold">Equipo instalado actualmente</p>
            <p className="text-xs mt-1">
              Este GPS está asignado a un vehículo. Si necesitas cambiarlo de estatus a almacén o taller, realiza el desmonte desde la sección de Vehículos o Mantenimiento.
            </p>
          </div>
        ) : (
          <form onSubmit={handleCambiarEstatus} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="nuevoEstatus" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Nuevo Estatus
              </Label>
              <Select value={nuevoEstatus} onValueChange={(v) => setNuevoEstatus(v as EstatusGPS)}>
                <SelectTrigger id="nuevoEstatus">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ESTATUS_DISPONIBLES.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="motivo-cambio" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Motivo / Observaciones
              </Label>
              <Textarea
                id="motivo-cambio"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ej. Antena rota, falla de reporte, ingresado para mantenimiento preventivo..."
                rows={3}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando}>
                Cancelar
              </Button>
              <Button type="submit" disabled={guardando}>
                {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Actualizar Estatus
              </Button>
            </DialogFooter>
          </form>
        )}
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
