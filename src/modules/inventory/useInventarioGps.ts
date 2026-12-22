import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { subscribeClientes } from "@/services/clienteService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribeUsuarios } from "@/services/usuarioService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import type { DispositivoGps, Usuario, Vehiculo } from "@/types";

/** Lo que la pestaña de GPS lee en vivo. Vive en la página para no recargarlo al cambiar de pestaña. */
export function useInventarioGps() {
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[] | null>(null);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  /** Solo el nombre: el inventario no necesita —ni guarda— lo demás del cliente. */
  const [nombreClientePorId, setNombreClientePorId] = useState<Map<string, string>>(new Map());
  const [cargando, setCargando] = useState(true);
  /** Se fija al llegar datos y no al pintar: «Hace 9 días» no puede cambiar a media lista. */
  const [ahora, setAhora] = useState(0);

  useEffect(() => {
    const cancelar = [
      subscribeDispositivosGps(
        (data) => {
          setDispositivos(data);
          setAhora(Date.now());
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
      subscribeClientes((clientes) => setNombreClientePorId(new Map(clientes.map((c) => [c.id, c.nombreCompleto]))), console.error),
    ];
    return () => cancelar.forEach((c) => c());
  }, []);

  const vehiculosPorId = useMemo(() => new Map((vehiculos ?? []).map((v) => [v.id, v])), [vehiculos]);
  const usuariosPorId = useMemo(() => new Map(usuarios.map((u) => [u.uid, u])), [usuarios]);

  return { dispositivos, cargando, ahora, vehiculosListos: vehiculos !== null, vehiculosPorId, usuariosPorId, nombreClientePorId };
}

export type InventarioGps = ReturnType<typeof useInventarioGps>;

export interface EstadoFormularioGps {
  abierto: boolean;
  /** El equipo que se edita, o `null` si es un alta. */
  gps: DispositivoGps | null;
}
