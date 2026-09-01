/** Nombres de las colecciones de Firestore. Centralizados para evitar strings sueltos. */
export const COLLECTIONS = {
  CLIENTES: "clientes",
  VEHICULOS: "vehiculos",
  DISPOSITIVOS_GPS: "dispositivos_gps",
  HISTORIAL_GPS_TRASPASOS: "historial_gps_traspasos",
  MANTENIMIENTOS: "mantenimientos",
  USUARIOS: "usuarios",
  PAGOS: "pagos",
  ARTICULOS: "articulos",
  MOVIMIENTOS_INVENTARIO: "movimientos_inventario",
  LINEAS_SIM: "lineas_sim",
  /** Documentos sueltos de configuración compartida (hoy: las plantillas de WhatsApp). */
  CONFIGURACION: "configuracion",
} as const;
