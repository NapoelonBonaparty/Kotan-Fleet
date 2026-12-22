import { CheckCircle2, Copy, Ellipsis, History, Loader2, Pencil, Trash2, Wrench } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { DispositivoGps } from "@/types";

export interface AccionesDeGps {
  onHistorial: (gps: DispositivoGps) => void;
  onEditar: (gps: DispositivoGps) => void;
  onEstatus: (gps: DispositivoGps) => void;
  onReporto: (gps: DispositivoGps) => void;
  onEliminar: (gps: DispositivoGps) => void;
  /** Equipo al que se le está anotando «Reportó hoy». */
  marcandoId: string | null;
}

async function copiarImei(imei: string) {
  try {
    await navigator.clipboard.writeText(imei);
    toast.success(`IMEI ${imei} copiado.`);
  } catch {
    toast.error("No se pudo copiar. Selecciónalo y cópialo a mano.");
  }
}

const ITEM = "min-h-11 lg:min-h-9";

/** «Historial» a la vista en cada equipo —es lo que más se busca—; lo demás, detrás de los tres puntos. */
export function AccionesGps({ gps, acciones }: { gps: DispositivoGps; acciones: AccionesDeGps }) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Button type="button" variant="outline" size="sm" className="h-11 lg:h-8" onClick={() => acciones.onHistorial(gps)} aria-label={`Historial del GPS ${gps.imei}`}>
        <History />
        Historial
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 lg:h-8 lg:w-8" aria-label={`Más opciones del GPS ${gps.imei}`}>
            {acciones.marcandoId === gps.id ? <Loader2 className="animate-spin" /> : <Ellipsis />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem className={ITEM} onClick={() => acciones.onEditar(gps)}>
            <Pencil className="mr-2 h-4 w-4" />
            Editar
          </DropdownMenuItem>
          <DropdownMenuItem className={ITEM} onClick={() => acciones.onEstatus(gps)}>
            <Wrench className="mr-2 h-4 w-4" />
            Cambiar estatus
          </DropdownMenuItem>
          {gps.estatus === "INSTALADO" && (
            <DropdownMenuItem className={ITEM} disabled={acciones.marcandoId === gps.id} onClick={() => acciones.onReporto(gps)}>
              <CheckCircle2 className="mr-2 h-4 w-4" />
              Reportó hoy
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className={ITEM} onClick={() => void copiarImei(gps.imei)}>
            <Copy className="mr-2 h-4 w-4" />
            Copiar IMEI
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className={`${ITEM} text-destructive focus:text-destructive`} onClick={() => acciones.onEliminar(gps)}>
            <Trash2 className="mr-2 h-4 w-4" />
            Eliminar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
