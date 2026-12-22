/** El buscador y los tres filtros del inventario. */
import { coincideGps, FILTROS_GPS, filtroDeUrl, grupoDe } from "@/modules/inventory/lista-gps/filtrosGps";
import type { DispositivoGps, EstatusGPS } from "@/types";

export function comprobarFiltrosGps(ok: (nombre: string, condicion: boolean, detalle?: string) => void) {
  const gps = { id: "g", imei: "352093089114562", marcaModelo: "Teltonika FMB920", estatus: "INSTALADO", simCardNumero: "9631402400", numeroSerie: "SN-77" } as DispositivoGps;
  const donde = { placas: "DPR119C", cliente: "Gasera Peñón del Sur", tecnico: "Rosa Méndez" };
  const halla = (texto: string) => coincideGps(gps, texto, donde);

  ok("las placas se encuentran con o sin guiones", ["DPR-119-C", "dpr 119 c", "pr119"].every(halla));
  ok("placas guardadas con guiones, también", coincideGps(gps, "dpr119c", { placas: "DPR-119-C" }));
  ok("cliente sin acentos y marca escribiéndola", halla("penon") && halla("teltonika"));
  ok("IMEI completo, sus últimos 4 y pegado con espacios", halla("352093089114562") && halla("4562") && halla("352093 0891 14562"));
  ok("la línea, como la pinta la app", halla("963 140 2400"));
  ok("lo que no es, no aparece", !halla("XYZ999") && !halla("gasera 3"));
  ok("sin escribir nada salen todos", halla("") && halla("   "));

  const estatus: EstatusGPS[] = ["EN_STOCK", "INSTALADO", "EN_REPARACION", "BAJA_DEFECTUOSO", "EXTRAVIADO"];
  ok("todo estatus cae en un filtro que se ve en pantalla", estatus.every((e) => FILTROS_GPS.some((f) => f.valor === grupoDe(e))));
  ok("los enlaces del Dashboard abren el filtro que contiene ese estatus", estatus.every((e) => filtroDeUrl(e) === grupoDe(e)));
  ok("un filtro desconocido en la dirección muestra todos", filtroDeUrl("loquesea") === "Todos" && filtroDeUrl("") === "Todos");
}
