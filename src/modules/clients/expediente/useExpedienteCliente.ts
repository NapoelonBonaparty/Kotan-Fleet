import { useEffect, useMemo, useState } from "react";

import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribePagosDeCliente } from "@/services/pagoService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import type { DispositivoGps, Pago, Vehiculo } from "@/types";
import { estadoCuentaCliente, estadoCuentaVehiculo, periodoDeFecha, type EstadoCuentaCliente, type EstadoCuentaVehiculo } from "@/utils/facturacion";

/** Una unidad del cliente con lo que se muestra de ella: su equipo y su cobro. */
export interface UnidadExpediente {
  vehiculo: Vehiculo;
  gps: DispositivoGps | null;
  /** El adeudo sale de `vehiculo.periodosPagados`, la MISMA fuente que Finanzas y el Dashboard, para
   *  que las tres pantallas no puedan decir cifras distintas (paso 53). */
  cuenta: EstadoCuentaVehiculo;
}

export interface DatosExpediente {
  /** Mientras no llega todo, el expediente NO puede afirmar «no tiene vehículos» ni «debe $0». */
  cargando: boolean;
  fallo: boolean;
  /** El reloj se captura cuando llegan los datos y no en el render, por la regla de pureza. */
  ahora: number;
  periodoHoy: string;
  unidades: UnidadExpediente[];
  pagos: Pago[];
  cuentaCliente: EstadoCuentaCliente | null;
  /** Toda la flota, no solo la del cliente: el historial nombra unidades de otros dueños. */
  vehiculosPorId: Map<string, Vehiculo>;
  dispositivosPorId: Map<string, DispositivoGps>;
}

type Fuente = "vehiculos" | "pagos" | "gps";
const FUENTES: Fuente[] = ["vehiculos", "pagos", "gps"];

/** Todo lo que el expediente lee en vivo del cliente, ya cruzado. */
export function useExpedienteCliente(clienteId: string | null): DatosExpediente {
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [listas, setListas] = useState<{ de: string | null; fuentes: Fuente[] }>({ de: null, fuentes: [] });
  const [fallo, setFallo] = useState(false);
  const [ahora, setAhora] = useState(0);

  useEffect(() => {
    if (!clienteId) return;
    const llego = (fuente: Fuente) => {
      setAhora(Date.now());
      setListas((prev) => {
        const fuentes = prev.de === clienteId ? prev.fuentes : [];
        return fuentes.includes(fuente) ? prev : { de: clienteId, fuentes: [...fuentes, fuente] };
      });
    };
    const alFallar = (error: unknown) => {
      console.error(error);
      setFallo(true);
    };
    const cancelar = [
      subscribeVehiculos((d) => (setVehiculos(d), llego("vehiculos")), alFallar),
      // Paso 53: consulta POR CLIENTE — antes se bajaba la colección completa para filtrar en memoria.
      subscribePagosDeCliente(clienteId, (d) => (setPagos(d), llego("pagos")), alFallar),
      subscribeDispositivosGps((d) => (setDispositivos(d), llego("gps")), alFallar),
    ];
    return () => {
      cancelar.forEach((c) => c());
      setListas({ de: null, fuentes: [] });
      setFallo(false);
    };
  }, [clienteId]);

  const cargando = listas.de !== clienteId || listas.fuentes.length < FUENTES.length;
  const periodoHoy = periodoDeFecha(new Date(ahora));

  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const dispositivosPorId = useMemo(() => new Map(dispositivos.map((d) => [d.id, d])), [dispositivos]);

  const unidades = useMemo(
    () =>
      cargando
        ? []
        : vehiculos
            .filter((v) => v.clienteId === clienteId)
            .map((vehiculo) => ({
              vehiculo,
              gps: vehiculo.gpsId ? (dispositivosPorId.get(vehiculo.gpsId) ?? null) : null,
              cuenta: estadoCuentaVehiculo(vehiculo, periodoHoy),
            })),
    [cargando, vehiculos, clienteId, dispositivosPorId, periodoHoy],
  );

  const cuentaCliente = useMemo(
    () => (cargando || !clienteId ? null : estadoCuentaCliente(clienteId, unidades.map((u) => u.cuenta))),
    [cargando, clienteId, unidades],
  );

  return { cargando, fallo, ahora, periodoHoy, unidades, pagos: cargando ? [] : pagos, cuentaCliente, vehiculosPorId, dispositivosPorId };
}
