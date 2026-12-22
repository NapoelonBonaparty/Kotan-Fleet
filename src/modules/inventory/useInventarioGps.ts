import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribeUsuarios } from "@/services/usuarioService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import type { DispositivoGps, Usuario, Vehiculo } from "@/types";

/** Lo que la pestaña de GPS lee en vivo. Vive en la página para no recargarlo al cambiar de pestaña. */
export function useInventarioGps() {
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const cancelar = [
      subscribeDispositivosGps(
        (data) => {
          setDispositivos(data);
          setCargando(false);
        },
        (error) => {
          console.error(error);
          toast.error("No se pudo sincronizar el inventario de GPS.");
          setCargando(false);
        },
      ),
      subscribeVehiculos(setVehiculos, console.error),
      subscribeUsuarios(setUsuarios, console.error),
    ];
    return () => cancelar.forEach((c) => c());
  }, []);

  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const usuariosPorId = useMemo(() => new Map(usuarios.map((u) => [u.uid, u])), [usuarios]);

  return { dispositivos, vehiculos, cargando, vehiculosPorId, usuariosPorId };
}

export type InventarioGps = ReturnType<typeof useInventarioGps>;

export interface EstadoFormularioGps {
  abierto: boolean;
  /** El equipo que se edita, o `null` si es un alta. */
  gps: DispositivoGps | null;
}
