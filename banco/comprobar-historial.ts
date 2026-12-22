/**
 * El historial de un GPS visto desde el equipo y desde la unidad, contra los servicios REALES.
 * Lo que vigila: que una unidad sin GPS siga contando qué equipos trajo, y que la bitácora se lea
 * en español también cuando la unidad ya se eliminó.
 */
import { _sembrar, Timestamp } from "./firestore-falso";

import { crearDispositivoGps, desinstalarGpsDeVehiculo, instalarGpsEnVehiculo, subscribeHistorialGps, traspasarGpsAVehiculo } from "@/services/gpsService";
import { subscribeHistorialDeVehiculo } from "@/services/historialGpsService";
import type { HistorialGpsTraspaso } from "@/types";
import { describirEvento, motivoLegible } from "@/utils/historialGps";
import { ultimoReporte } from "@/utils/monitoreo";

const pausa = () => new Promise((r) => setTimeout(r, 5));

/** Lo primero que entrega una suscripción. */
async function leer(suscribir: (alLlegar: (e: HistorialGpsTraspaso[]) => void) => () => void): Promise<HistorialGpsTraspaso[]> {
  let eventos: HistorialGpsTraspaso[] = [];
  const cancelar = suscribir((e) => (eventos = e));
  await pausa();
  cancelar();
  return eventos;
}

export async function comprobarHistorial(ok: (nombre: string, condicion: boolean, detalle?: string) => void) {
  const [unidadA, unidadB] = ["hist-a", "hist-b"];
  _sembrar(`vehiculos/${unidadA}`, { placas: "AAA111", clienteId: "cli-1", estatus: "Activo", gpsId: null });
  _sembrar(`vehiculos/${unidadB}`, { placas: "BBB222", clienteId: "cli-1", estatus: "Activo", gpsId: null });
  const gpsId = await crearDispositivoGps({ imei: "350000000009999", marcaModelo: "Teltonika FMB920" });
  await pausa();
  await instalarGpsEnVehiculo(gpsId, unidadA);
  await pausa();
  await traspasarGpsAVehiculo(gpsId, unidadB);
  await pausa();

  const vehiculosPorId = new Map([[unidadA, { placas: "AAA111" }], [unidadB, { placas: "BBB222" }]]);
  const dispositivosPorId = new Map([[gpsId, { imei: "350000000009999", marcaModelo: "Teltonika FMB920" }]]);

  const delEquipo = await leer((f) => subscribeHistorialGps(gpsId, f));
  ok("el equipo cuenta alta, instalación y traspaso", delEquipo.length === 3, `trae ${delEquipo.length}`);
  const frases = delEquipo.map((e) => describirEvento(e, { vehiculosPorId }));
  ok("el traspaso dice de qué carro a qué carro", frases.includes("Traspaso de AAA111 a BBB222"), frases.join(" | "));

  const deA = await leer((f) => subscribeHistorialDeVehiculo(unidadA, f));
  const propios = deA.filter((e) => e.gpsId === gpsId).map((e) => describirEvento(e, { vehiculosPorId, dispositivosPorId, unidadId: unidadA }));
  ok("la unidad que se quedó sin GPS conserva su historia", propios.length === 2, propios.join(" | "));
  ok("y dice a dónde se fue el equipo", propios.includes("Su GPS ··9999 (Teltonika FMB920) se pasó a BBB222"), propios.join(" | "));
  ok("ningún movimiento sale repetido", new Set(deA.map((e) => e.id)).size === deA.length);

  await desinstalarGpsDeVehiculo(unidadB);
  await pausa();
  const deB = await leer((f) => subscribeHistorialDeVehiculo(unidadB, f));
  ok("quitar el GPS queda en la historia de la unidad", deB.some((e) => e.gpsId === gpsId && e.vehiculoAnteriorId === unidadB && !e.vehiculoNuevoId));

  const traspaso = delEquipo.find((e) => e.tipoEvento === "TRASPASO_VEHICULO")!;
  ok("una unidad eliminada se dice con palabras, no con un hueco", /ya no está en el sistema/.test(describirEvento(traspaso, { vehiculosPorId: new Map() })));
  ok("mandar a reparación no se lee como «desmontado»", describirEvento({ ...traspaso, tipoEvento: "CAMBIO_GPS_DESMONTE", vehiculoAnteriorId: null, vehiculoNuevoId: null }, { vehiculosPorId }) === "Cambio de estatus");
  ok("el motivo no enseña claves internas", !/EN_REPARACION/.test(motivoLegible("Cambio de estatus a EN_REPARACION")));

  const a = (dia: number, hora: number) => new Date(2026, 11, dia, hora).getTime();
  const reporte = (ms: number | null, ahora: number) => ultimoReporte({ ultimaComunicacion: ms === null ? null : (Timestamp.fromMillis(ms) as never) }, ahora);
  ok("lo de anoche es «Ayer» aunque no hayan pasado 24 horas", reporte(a(20, 20), a(21, 9)).texto === "Ayer");
  ok("7 días todavía no es alarma; 8 sí", reporte(a(14, 9), a(21, 9)).tono === "bien" && reporte(a(13, 9), a(21, 9)).tono === "mal");
  ok("nunca revisado no se cuenta como «dejó de reportar»", reporte(null, a(21, 9)).tono === "pendiente");
}
