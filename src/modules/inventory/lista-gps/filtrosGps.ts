import type { DispositivoGps, EstatusGPS } from "@/types";
import { coincideTelefono, incluyeTexto, normalizarTexto } from "@/utils/format";

export type FiltroGps = "Todos" | "EN_STOCK" | "INSTALADO" | "REP_BAJA";

export const FILTROS_GPS: { valor: FiltroGps; etiqueta: string }[] = [
  { valor: "Todos", etiqueta: "Todos" },
  { valor: "EN_STOCK", etiqueta: "En almacén" },
  { valor: "INSTALADO", etiqueta: "Instalados" },
  { valor: "REP_BAJA", etiqueta: "Reparación / baja" },
];

/** En qué filtro cae cada estatus. Cada equipo cae en uno solo, para que las cuentas sumen el total. */
export function grupoDe(estatus: EstatusGPS): Exclude<FiltroGps, "Todos"> {
  return estatus === "EN_STOCK" || estatus === "INSTALADO" ? estatus : "REP_BAJA";
}

/**
 * El filtro que pide la dirección. El Dashboard y los enlaces guardados traen el estatus exacto
 * (`?estatus=EXTRAVIADO`): se llevan al filtro que lo contiene, y lo desconocido a «Todos».
 */
export function filtroDeUrl(valor: string): FiltroGps {
  if (valor === "EN_REPARACION" || valor === "BAJA_DEFECTUOSO" || valor === "EXTRAVIADO") return "REP_BAJA";
  return FILTROS_GPS.find((f) => f.valor === valor)?.valor ?? "Todos";
}

const soloLetrasYNumeros = (texto: string | undefined) => normalizarTexto(texto).replace(/[^a-z0-9]/g, "");

/** ¿Este equipo es el que se busca? «DPR-119-C», «dpr119c» y «DPR 119 C» son las mismas placas. */
export function coincideGps(gps: DispositivoGps, busqueda: string, contexto: { placas?: string; cliente?: string; tecnico?: string }): boolean {
  const consulta = normalizarTexto(busqueda);
  if (!consulta) return true;
  const corrida = soloLetrasYNumeros(consulta);
  return (
    (corrida !== "" && (soloLetrasYNumeros(gps.imei).includes(corrida) || soloLetrasYNumeros(contexto.placas).includes(corrida))) ||
    [contexto.cliente, gps.marcaModelo, gps.numeroSerie, gps.simCarrier, contexto.tecnico].some((campo) => incluyeTexto(campo, consulta)) ||
    // Solo si se escribió un número: «Gasera 3» no debe traer todas las líneas que lleven un 3.
    (/^[\d\s()+-]+$/.test(consulta) && coincideTelefono(gps.simCardNumero, consulta))
  );
}
