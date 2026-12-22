import { ESTATUS_GPS_LABELS, type EstatusGPS } from "@/types";

/** Cómo se nombra cada estatus DENTRO del inventario: ahí el equipo «está en almacén», no «en stock». */
export const ESTATUS_EN_INVENTARIO: Record<EstatusGPS, string> = { ...ESTATUS_GPS_LABELS, EN_STOCK: "En almacén" };
