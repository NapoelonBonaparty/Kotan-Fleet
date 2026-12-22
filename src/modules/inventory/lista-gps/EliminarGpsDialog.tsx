import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { eliminarDispositivoGps } from "@/services/gpsService";
import type { DispositivoGps } from "@/types";

interface EliminarGpsDialogProps {
  /** El equipo que se quiere borrar, o `null` si no hay nada que preguntar. */
  gps: DispositivoGps | null;
  /** Placas del carro que lo trae. Un equipo instalado no se borra. */
  placas?: string;
  onCerrar: () => void;
}

export function EliminarGpsDialog({ gps, placas, onCerrar }: EliminarGpsDialogProps) {
  const [eliminando, setEliminando] = useState(false);
  if (!gps) return null;
  const estaInstalado = Boolean(gps.vehiculoId);

  async function eliminar(equipo: DispositivoGps) {
    setEliminando(true);
    try {
      await eliminarDispositivoGps(equipo);
      toast.success(`GPS ${equipo.imei} eliminado del inventario.`);
      onCerrar();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "No se pudo eliminar el GPS.");
    } finally {
      setEliminando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && !eliminando && onCerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            <span>Eliminar GPS</span>
          </DialogTitle>
          <DialogDescription className="space-y-3 pt-2 text-left">
            <span className="block text-sm text-foreground">
              {estaInstalado ? "Este equipo no se puede eliminar todavía: " : "¿Eliminar el GPS "}
              <span className="font-semibold">{gps.marcaModelo}</span> con IMEI <span className="font-mono font-semibold">{gps.imei}</span>
              {estaInstalado ? "." : "?"}
            </span>
            {estaInstalado ? (
              <span className="block space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Está instalado en <span className="font-mono">{placas ?? "una unidad"}</span>
                </span>
                <span className="block">Primero desmóntalo de la unidad y luego elimínalo.</span>
              </span>
            ) : (
              <span className="block rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                Se borra del inventario para siempre. Esta acción no se puede deshacer.
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 pt-2 sm:gap-0">
          <Button variant="outline" onClick={onCerrar} disabled={eliminando}>
            {estaInstalado ? "Entendido" : "Cancelar"}
          </Button>
          {!estaInstalado && (
            <Button variant="destructive" onClick={() => void eliminar(gps)} disabled={eliminando} className="gap-1.5">
              {eliminando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Eliminar definitivamente
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
