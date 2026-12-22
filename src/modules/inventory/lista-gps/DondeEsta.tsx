import { Package, Wrench } from "lucide-react";

import type { InventarioGps } from "@/modules/inventory/useInventarioGps";
import type { DispositivoGps } from "@/types";

/** Dónde está físicamente el equipo: en un carro (placas y cliente), en almacén o fuera de servicio. */
export function DondeEsta({ gps, datos }: { gps: DispositivoGps; datos: InventarioGps }) {
  if (gps.vehiculoId) {
    const vehiculo = datos.vehiculosPorId.get(gps.vehiculoId);
    if (!vehiculo) {
      // Mientras cargan (o si fallaron) no se afirma que la unidad no existe.
      return <span className="text-xs text-muted-foreground">{datos.vehiculosListos ? "Su unidad ya no está registrada" : "…"}</span>;
    }
    const cliente = datos.nombreClientePorId.get(vehiculo.clienteId);
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 whitespace-nowrap rounded border bg-muted px-1.5 py-0.5 font-mono text-xs font-bold">{vehiculo.placas}</span>
        {cliente && (
          <span className="truncate text-xs text-muted-foreground" title={cliente}>
            {cliente}
          </span>
        )}
      </span>
    );
  }
  if (gps.estatus === "EN_STOCK" || gps.estatus === "EN_REPARACION") {
    const Icono = gps.estatus === "EN_STOCK" ? Package : Wrench;
    return (
      <span className="flex items-center gap-1.5 text-xs">
        <Icono className="h-3.5 w-3.5 text-muted-foreground" />
        {gps.estatus === "EN_STOCK" ? "Almacén" : "Reparación"}
      </span>
    );
  }
  return (
    <span className="text-xs text-muted-foreground">
      {gps.estatus === "EXTRAVIADO" ? "No se sabe" : gps.estatus === "BAJA_DEFECTUOSO" ? "Dado de baja" : "Sin unidad"}
    </span>
  );
}
