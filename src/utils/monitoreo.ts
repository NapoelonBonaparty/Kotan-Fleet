import type { Cliente, DispositivoGps, Vehiculo } from "@/types";

/**
 * ¿Qué unidades NO están siendo monitoreadas ahora mismo? (paso 59)
 *
 * ── LA HONESTIDAD DE ESTE ARCHIVO ────────────────────────────────────────────────────────────
 * KOTAN Fleet **no recibe telemetría**. No hay integración con la plataforma de rastreo, así que
 * «no reporta» NO se puede deducir de una posición que no llegó. Este cálculo se apoya en dos
 * cosas y las distingue siempre:
 *
 *   1. Lo que alguien CAPTURÓ: `gps.ultimaComunicacion`, que se llena a mano revisando la
 *      plataforma. De ahí salen «sin reportar hace N días» y «nunca se ha revisado».
 *   2. Lo que la base YA SABE sola: estatus del equipo, estatus del vehículo, y si el enlace
 *      GPS↔vehículo es coherente. Esto no depende de que nadie capture nada.
 *
 * Mezclar las dos cosas sin decirlo sería vender como «el equipo dejó de reportar» algo que en
 * realidad es «nadie ha ido a revisarlo». Por eso cada renglón lleva su motivo escrito.
 *
 * Puro y sin `Date.now()` dentro: recibe `ahora` ya calculado, igual que facturacion.ts, para que
 * se pueda usar dentro de un useMemo sin romper la pureza del render.
 */

export type GravedadMonitoreo = "critico" | "atencion" | "aviso";

export interface FilaSinMonitoreo {
  gravedad: GravedadMonitoreo;
  /** Qué le pasa, en palabras que se leen en el PDF tal cual. */
  motivo: string;
  /** De dónde sale el dato: capturado por alguien, o deducido de la base. */
  origen: "capturado" | "deducido";
  placas: string;
  cliente: string;
  imei: string;
  equipo: string;
  /** Días sin reportar cuando se pudo calcular; null cuando no aplica. */
  diasSinReportar: number | null;
  detalle: string;
}

export interface ResumenMonitoreo {
  filas: FilaSinMonitoreo[];
  /** Unidades que NO están dadas de baja — incluye las que están en taller, que también se esperan monitoreadas. */
  totalUnidades: number;
  monitoreadas: number;
  criticos: number;
  atencion: number;
  avisos: number;
  /** Cuántos equipos instalados nunca han tenido una revisión capturada. */
  nuncaRevisados: number;
  /** Cuántos sí tienen fecha capturada — mide qué tan confiable es la mitad "capturada". */
  conFechaCapturada: number;
}

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * @param umbralDias A partir de cuántos días sin reportar se considera un problema.
 *                   3 por defecto: menos genera ruido con equipos que solo estuvieron apagados.
 */
export function calcularSinMonitoreo(
  vehiculos: Vehiculo[],
  dispositivos: DispositivoGps[],
  clientes: Cliente[],
  ahora: number,
  umbralDias = 3,
): ResumenMonitoreo {
  const clientePorId = new Map(clientes.map((c) => [c.id, c]));
  const gpsPorId = new Map(dispositivos.map((d) => [d.id, d]));
  const vehiculoPorId = new Map(vehiculos.map((v) => [v.id, v]));
  const filas: FilaSinMonitoreo[] = [];

  const nombreCliente = (clienteId?: string) =>
    (clienteId && clientePorId.get(clienteId)?.nombreCompleto) || "—";

  let nuncaRevisados = 0;
  let conFechaCapturada = 0;
  const conProblema = new Set<string>();

  // ── 1. Desde el vehículo: es la unidad la que se monitorea, no el aparato ──────────────────
  for (const v of vehiculos) {
    if (v.estatus === "Inactivo") continue; // dado de baja: no se espera que reporte
    const gps = v.gpsId ? gpsPorId.get(v.gpsId) : null;
    const base = { placas: v.placas, cliente: nombreCliente(v.clienteId), equipo: gps?.marcaModelo ?? "—", imei: gps?.imei ?? "—" };

    if (!v.gpsId) {
      conProblema.add(v.id);
      filas.push({ ...base, gravedad: "critico", origen: "deducido", motivo: "Sin rastreador instalado",
        diasSinReportar: null, detalle: "La unidad está activa pero no tiene equipo asignado." });
      continue;
    }
    if (!gps) {
      conProblema.add(v.id);
      filas.push({ ...base, gravedad: "critico", origen: "deducido", motivo: "Enlace roto",
        diasSinReportar: null, detalle: `El vehículo apunta al equipo ${v.gpsId}, que ya no existe en el inventario.` });
      continue;
    }
    if (gps.estatus !== "INSTALADO") {
      conProblema.add(v.id);
      filas.push({ ...base, gravedad: "critico", origen: "deducido", motivo: "Enlace inconsistente",
        diasSinReportar: null, detalle: `El vehículo lo tiene asignado, pero el equipo está marcado como ${gps.estatus.replace(/_/g, " ").toLowerCase()}.` });
      continue;
    }

    // Enlace sano: ahora sí, ¿cuándo se revisó por última vez?
    if (!gps.ultimaComunicacion) {
      nuncaRevisados++;
      conProblema.add(v.id);
      filas.push({ ...base, gravedad: "aviso", origen: "capturado", motivo: "Nunca se ha revisado",
        diasSinReportar: null, detalle: "Nadie ha registrado si este equipo reporta. Revísalo en la plataforma y marca «Reportó hoy»." });
    } else {
      conFechaCapturada++;
      const dias = Math.floor((ahora - gps.ultimaComunicacion.toMillis()) / DIA_MS);
      if (dias >= umbralDias) {
        conProblema.add(v.id);
        filas.push({ ...base, gravedad: dias >= umbralDias * 3 ? "critico" : "atencion", origen: "capturado",
          motivo: `Sin reportar hace ${dias} día${dias === 1 ? "" : "s"}`, diasSinReportar: dias,
          detalle: `Última posición registrada el ${gps.ultimaComunicacion.toDate().toLocaleDateString("es-MX", { dateStyle: "medium" })}.` });
      }
    }

    // El taller se reporta aunque el equipo esté sano: la unidad no está en la calle.
    if (v.estatus === "En Taller") {
      conProblema.add(v.id);
      filas.push({ ...base, gravedad: "aviso", origen: "deducido", motivo: "Unidad en taller",
        diasSinReportar: null, detalle: "El vehículo está en taller; su recorrido no es el habitual." });
    }
  }

  // ── 2. Desde el inventario: equipos fuera de servicio, con o sin vehículo ──────────────────
  const FUERA_DE_SERVICIO: Partial<Record<DispositivoGps["estatus"], { motivo: string; gravedad: GravedadMonitoreo }>> = {
    EN_REPARACION: { motivo: "Equipo en reparación", gravedad: "atencion" },
    BAJA_DEFECTUOSO: { motivo: "Equipo dado de baja por falla", gravedad: "atencion" },
    EXTRAVIADO: { motivo: "Equipo extraviado", gravedad: "critico" },
  };
  for (const d of dispositivos) {
    const caso = FUERA_DE_SERVICIO[d.estatus];
    if (!caso) continue;
    const v = d.vehiculoId ? vehiculoPorId.get(d.vehiculoId) : null;
    filas.push({
      gravedad: caso.gravedad, origen: "deducido", motivo: caso.motivo,
      placas: v?.placas ?? "(sin unidad)", cliente: nombreCliente(v?.clienteId),
      imei: d.imei, equipo: d.marcaModelo,
      diasSinReportar: null,
      detalle: v ? `Estaba en ${v.placas}.` : "No está asignado a ninguna unidad.",
    });
  }

  // Primero lo crítico, y dentro de cada nivel, lo que lleva más días sin reportar.
  const orden: Record<GravedadMonitoreo, number> = { critico: 0, atencion: 1, aviso: 2 };
  filas.sort(
    (a, b) => orden[a.gravedad] - orden[b.gravedad] || (b.diasSinReportar ?? -1) - (a.diasSinReportar ?? -1) || a.placas.localeCompare(b.placas, "es"),
  );

  const activos = vehiculos.filter((v) => v.estatus !== "Inactivo");
  return {
    filas,
    totalUnidades: activos.length,
    monitoreadas: activos.length - conProblema.size,
    criticos: filas.filter((f) => f.gravedad === "critico").length,
    atencion: filas.filter((f) => f.gravedad === "atencion").length,
    avisos: filas.filter((f) => f.gravedad === "aviso").length,
    nuncaRevisados,
    conFechaCapturada,
  };
}

/** A partir de más de estos días sin reporte, la pantalla lo marca en rojo. */
export const DIAS_SIN_REPORTAR = 7;

export interface UltimoReporte {
  /** `null` = nadie lo ha revisado nunca, que NO es lo mismo que «dejó de reportar». */
  dias: number | null;
  texto: string;
  tono: "bien" | "mal" | "pendiente";
}

/**
 * «Hoy», «Ayer», «Hace 9 días» o «Sin revisar», a partir de lo que alguien CAPTURÓ con «Reportó hoy».
 * Cuenta días de calendario y no bloques de 24 horas: lo marcado ayer a las 8 de la noche es «ayer»
 * aunque hoy a las 9 de la mañana solo hayan pasado 13 horas.
 */
export function ultimoReporte(gps: Pick<DispositivoGps, "ultimaComunicacion">, ahora: number): UltimoReporte {
  if (!gps.ultimaComunicacion) return { dias: null, texto: "Sin revisar", tono: "pendiente" };
  const medianoche = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  // `round` y no `floor`: los días del cambio de horario duran 23 o 25 horas.
  const dias = Math.max(0, Math.round((medianoche(ahora) - medianoche(gps.ultimaComunicacion.toMillis())) / DIA_MS));
  const texto = dias === 0 ? "Hoy" : dias === 1 ? "Ayer" : `Hace ${dias} días`;
  return { dias, texto, tono: dias > DIAS_SIN_REPORTAR ? "mal" : "bien" };
}
