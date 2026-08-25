/** Nombres de las colecciones de Firestore. Centralizados para evitar strings sueltos. */
export const COLLECTIONS = {
  CLIENTES: "clientes",
  VEHICULOS: "vehiculos",
  DISPOSITIVOS_GPS: "dispositivos_gps",
  HISTORIAL_GPS_TRASPASOS: "historial_gps_traspasos",
  MANTENIMIENTOS: "mantenimientos",
  USUARIOS: "usuarios",
  PAGOS: "pagos",
} as const;
