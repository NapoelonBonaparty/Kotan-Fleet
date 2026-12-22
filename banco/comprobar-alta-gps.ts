/** El alta de equipos: que el IMEI repetido diga dónde está y que ninguno nazca sin historia. */
import { _sembrar, _volcado } from "./firestore-falso";

import { buscarImeiRegistrado, crearDispositivoGps, instalarGpsEnVehiculo } from "@/services/gpsService";
import { conLimite, SinRespuesta } from "@/utils/conLimite";

export async function comprobarAltaGps(ok: (nombre: string, condicion: boolean, detalle?: string) => void) {
  const imei = "350000000007777";
  ok("un IMEI nuevo está libre", (await buscarImeiRegistrado(imei)) === null);

  const id = await crearDispositivoGps({ imei: ` ${imei} `, marcaModelo: "Coban TK303G" });
  const altas = [..._volcado().entries()].filter(([ruta, d]) => ruta.startsWith("historial_gps_traspasos/") && (d as { gpsId?: string }).gpsId === id);
  ok("cada alta deja su evento en la bitácora", altas.length === 1 && (altas[0][1] as { tipoEvento?: string }).tipoEvento === "ALTA_INVENTARIO");

  const enAlmacen = await buscarImeiRegistrado(imei);
  ok("repetido en almacén: lo encuentra, sin placas", enAlmacen?.gps.id === id && enAlmacen.placas === null);
  ok("editar el mismo equipo no se cuenta como repetido", (await buscarImeiRegistrado(imei, id)) === null);

  _sembrar("vehiculos/alta-x", { placas: "XYZ987", clienteId: "cli-1", estatus: "Activo", gpsId: null });
  await instalarGpsEnVehiculo(id, "alta-x");
  ok("repetido e instalado: dice en qué placas", (await buscarImeiRegistrado(imei))?.placas === "XYZ987");

  const colgada = await conLimite(new Promise(() => {}), 10).catch((e: unknown) => e);
  ok("una escritura sin respuesta no deja el formulario girando", colgada instanceof SinRespuesta);
}
