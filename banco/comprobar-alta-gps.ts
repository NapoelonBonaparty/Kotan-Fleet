/** El alta de equipos: que el IMEI repetido diga dónde está y que ninguno nazca sin historia. */
import { _sembrar, _volcado } from "./firestore-falso";

import { buscarImeiRegistrado, crearDispositivoGps, instalarGpsEnVehiculo } from "@/services/gpsService";
import { conLimite, SinRespuesta } from "@/utils/conLimite";
import { crearFiltroDeLecturas, quitarImeiColado } from "@/utils/lecturaPistola";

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

  // La pistola dispara mientras se guarda el anterior, y el guardado termina a media lectura.
  const segundo = "862222222210002";
  for (const terminaEn of [1, 7, 14, 15]) {
    const filtro = crearFiltroDeLecturas();
    const entraron = [...segundo, "Enter"].filter((tecla, i) => !filtro.ignorar(tecla, i * 20, i < terminaEn));
    const tercero = [...imei, "Enter"].filter((tecla, i) => !filtro.ignorar(tecla, 330 + i * 20, false));
    ok(`disparo cortado en la tecla ${terminaEn}: no deja un pedazo de IMEI`, entraron.length === 0 && filtro.huboPerdida(), entraron.join(""));
    ok("…y el siguiente disparo entra completo", tercero.join("") === `${imei}Enter`, tercero.join(""));
  }
  const libre = crearFiltroDeLecturas();
  ok("sin estar guardando, no se ignora nada", [...segundo, "Enter"].every((tecla, i) => !libre.ignorar(tecla, i * 20, false)) && !libre.huboPerdida());
  ok("un IMEI leído en «Modelo» no se guarda como modelo", quitarImeiColado(`TK303G${segundo}`) === "TK303G" && quitarImeiColado("FMB920") === null);

  const colgada = await conLimite(new Promise(() => {}), 10).catch((e: unknown) => e);
  ok("una escritura sin respuesta no deja el formulario girando", colgada instanceof SinRespuesta);
}
