import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { EquipoDeTanda } from "@/modules/inventory/alta-gps/TandaRegistrada";
import { ESTATUS_EN_INVENTARIO } from "@/modules/inventory/estatusGps";
import { actualizarDispositivoGps, buscarImeiRegistrado, crearDispositivoGps } from "@/services/gpsService";
import { asignarSimAGps, liberarSimDeGps } from "@/services/simService";
import type { DispositivoGps, EstatusGPS } from "@/types";
import { conLimite, SinRespuesta } from "@/utils/conLimite";
import { mensajeErrorFirestore } from "@/utils/erroresFirestore";
import { crearFiltroDeLecturas } from "@/utils/lecturaPistola";
import { isValidImei } from "@/utils/validators";

const ESPERA_MS = 8_000;

export interface DatosFormularioGps {
  imei: string;
  marcaModelo: string;
  numeroSerie: string;
  simId: string;
  estatus: EstatusGPS;
  tecnicoId: string;
}

/**
 * Guardar un GPS —nuevo o editado— y llevar la cuenta de la tanda.
 *
 * La regla de los mensajes: decir siempre si el equipo quedó guardado o no. Frente a una caja de
 * cuarenta, «ocurrió un error» obliga a revisar la lista entera.
 */
export function useGuardarGps(gps: DispositivoGps | null) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tanda, setTanda] = useState<EquipoDeTanda[]>([]);
  /** Ref y no solo estado: dos Enter seguidos de la pistola llegan antes de que React repinte. */
  const enVuelo = useRef(false);
  const [lecturas] = useState(crearFiltroDeLecturas);

  // En la ventana y no en el campo: al guardar desde «Modelo» o con el ratón, el foco está en otro lado.
  useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!lecturas.ignorar(e.key, e.timeStamp, enVuelo.current)) return;
      e.preventDefault();
      e.stopPropagation();
    }
    window.addEventListener("keydown", alTeclear, true);
    return () => window.removeEventListener("keydown", alTeclear, true);
  }, [lecturas]);

  /** «si» también cuando quedó guardado en el aparato y todavía le falta subir. */
  async function guardar(datos: DatosFormularioGps): Promise<"si" | "no" | "ocupado"> {
    if (enVuelo.current) return "ocupado";
    const imei = datos.imei.trim();
    const anteriores = tanda.length > 0 ? ` ${tanda.length === 1 ? "El anterior sí quedó" : `Los ${tanda.length} de esta tanda sí quedaron`}.` : "";

    const motivo = !imei
      ? "Escanea o escribe el IMEI."
      : !isValidImei(imei)
        ? "Ese código no parece un IMEI: debe tener de 8 a 20 letras o números, sin espacios."
        : tanda.some((t) => t.imei === imei)
          ? `${imei} ya lo registraste en esta tanda.`
          : !navigator.onLine
            ? `Sin internet: este equipo NO se guardó.${anteriores} Inténtalo cuando vuelva la señal.`
            : null;
    if (motivo) {
      setError(motivo);
      return "no";
    }

    enVuelo.current = true;
    setGuardando(true);
    setError(null);
    try {
      const repetido = await conLimite(buscarImeiRegistrado(imei, gps?.id), ESPERA_MS);
      if (repetido) {
        setError(`${imei} ya está registrado (${repetido.placas ? `Instalado en ${repetido.placas}` : ESTATUS_EN_INVENTARIO[repetido.gps.estatus]}).`);
        return "no";
      }
      if (gps) await editar(gps, { ...datos, imei });
      else await registrar({ ...datos, imei });
      return "si";
    } catch (e) {
      console.error(e);
      setError(
        e instanceof SinRespuesta
          ? `El internet no respondió: este equipo NO se guardó.${anteriores} Inténtalo otra vez.`
          : `${mensajeErrorFirestore(e, "guardar el GPS")}${anteriores}`,
      );
      return "no";
    } finally {
      enVuelo.current = false;
      setGuardando(false);
    }
  }

  async function registrar({ imei, marcaModelo, numeroSerie, simId, tecnicoId }: DatosFormularioGps) {
    const alta = crearDispositivoGps({ imei, marcaModelo, numeroSerie, tecnicoResponsableId: tecnicoId || null });
    try {
      const id = await conLimite(alta, ESPERA_MS);
      if (simId) await ponerLinea(id, simId, imei);
      setTanda((t) => [{ imei, porSubir: false }, ...t]);
      toast.success(`GPS ${imei} registrado en almacén.`);
    } catch (e) {
      if (!(e instanceof SinRespuesta)) throw e;
      // Se fue la señal a medio guardar. El alta ya está en la cola del aparato y sube sola: decir que
      // falló haría que la persona lo capturara dos veces.
      setTanda((t) => [{ imei, porSubir: true }, ...t]);
      toast.warning(`Se fue la señal. ${imei} quedó guardado en este aparato y subirá solo: no lo captures otra vez.`);
      void alta
        .then(async (id) => {
          setTanda((t) => t.map((x) => (x.imei === imei ? { ...x, porSubir: false } : x)));
          if (simId) await ponerLinea(id, simId, imei);
        })
        .catch((fallo) => {
          console.error(fallo);
          setTanda((t) => t.filter((x) => x.imei !== imei));
          toast.error(`${imei} no se pudo registrar. Captúralo de nuevo.`, { duration: Infinity });
        });
    }
  }

  /** El equipo ya quedó registrado; si la línea falla se dice eso, y no que falló el alta. */
  async function ponerLinea(gpsId: string, simId: string, imei: string) {
    try {
      await conLimite(asignarSimAGps(simId, gpsId), ESPERA_MS);
    } catch (e) {
      console.error(e);
      toast.warning(`El GPS ${imei} sí quedó registrado, pero sin su línea. Edítalo para ponérsela.`, { duration: 10_000 });
    }
  }

  return { guardando, error, tanda, limpiarError: () => setError(null), guardar, huboLecturaPerdida: lecturas.huboPerdida };
}

async function editar(gps: DispositivoGps, { imei, marcaModelo, numeroSerie, simId, estatus, tecnicoId }: DatosFormularioGps) {
  try {
    await conLimite(
      actualizarDispositivoGps(gps.id, {
        imei,
        marcaModelo,
        numeroSerie: numeroSerie.trim() || undefined,
        // El estatus no se cambia a mano mientras está puesto en un carro.
        estatus: gps.vehiculoId ? gps.estatus : estatus,
        tecnicoResponsableId: tecnicoId || null,
      }),
      ESPERA_MS,
    );
  } catch (e) {
    if (!(e instanceof SinRespuesta)) throw e;
    toast.warning(`Se fue la señal. Los cambios de ${imei} quedaron en este aparato y subirán solos; revisa su línea SIM cuando vuelva.`);
    return;
  }
  // `asignarSimAGps` y `liberarSimDeGps` escriben equipo y línea en una transacción; son el único
  // lugar que sabe hacerlo bien, por eso va aparte y después.
  const anterior = gps.simId ?? "";
  if (simId !== anterior) {
    try {
      if (anterior) await conLimite(liberarSimDeGps(anterior), ESPERA_MS);
      if (simId) await conLimite(asignarSimAGps(simId, gps.id), ESPERA_MS);
    } catch (e) {
      console.error(e);
      toast.warning(`Los datos del equipo sí se guardaron, pero su línea no: ${e instanceof Error ? e.message : "intenta otra vez"}`, { duration: 10_000 });
      return;
    }
  }
  toast.success("Dispositivo GPS actualizado correctamente.");
}
