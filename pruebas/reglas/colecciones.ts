import { Timestamp } from "firebase/firestore";

import { EQUIPO, NADIE, OFICINA, SOLO_ADMIN, type Persona } from "./apoyo.ts";

/** Quién puede hacer qué. Es la copia legible de firestore.rules: si las dos no dicen lo mismo, la prueba sale en rojo. */
export interface Coleccion {
  /** Datos completos y correctos: si alguien no puede crear, es por quién es y no por lo que mandó. */
  datos: Record<string, unknown>;
  /** Un cambio válido, el más chico que hace la aplicación. */
  cambio: Record<string, unknown>;
  leer: Persona[];
  crear: Persona[];
  cambiar: Persona[];
  borrar: Persona[];
}

const hoy = Timestamp.fromDate(new Date("2026-12-01T12:00:00Z"));
const foto = { datos: { tipo: "OTRO", contentType: "image/jpeg", tamanioBytes: 10 }, cambio: { nombre: "otra" } };
const todo = (quienes: Persona[]) => ({ leer: quienes, crear: quienes, cambiar: quienes, borrar: quienes });
const lee = (leer: Persona[], escribe: Persona[]) => ({ ...todo(escribe), leer });

/** La llave es la ruta tal como está en firestore.rules, con {} en lugar del nombre de cada documento. */
export const COLECCIONES: Record<string, Coleccion> = {
  // Permisos
  "usuarios/{}": {
    datos: { nombre: "Ana", correo: "ana@example.com", rol: "TECNICO", activo: true },
    cambio: { rol: "OPERADOR_CABINA" },
    leer: EQUIPO, crear: SOLO_ADMIN, cambiar: SOLO_ADMIN, borrar: NADIE,
  },

  // Dinero
  "pagos/{}": {
    datos: { clienteId: "c1", monto: 300, vehiculoIds: ["v1"], periodos: ["2026-12"], concepto: "Mensualidad", metodoPago: "Efectivo", fechaPago: hoy },
    cambio: { monto: 350 },
    ...lee(EQUIPO, OFICINA),
  },
  "pagos/{}/evidencias/{}": { ...foto, ...lee(EQUIPO, OFICINA) },
  "pagos/{}/evidencias/{}/original/{}": { ...foto, ...lee(EQUIPO, OFICINA) },
  "vehiculos/{}": {
    datos: { placas: "ABC123", marca: "Nissan", modelo: "Versa", clienteId: "c1", anio: 2020, estatus: "Activo", tipoVehiculo: "Taxi", gpsId: null, cuotaMensual: 300, fechaInicioCobro: hoy },
    cambio: { kilometrajeActual: 1000 },
    leer: EQUIPO, crear: OFICINA, cambiar: EQUIPO, borrar: OFICINA,
  },
  "vehiculos/{}/evidencias/{}": { ...foto, ...todo(EQUIPO) },
  "vehiculos/{}/evidencias/{}/original/{}": { ...foto, ...todo(EQUIPO) },

  // Datos personales
  "clientes/{}": {
    datos: { nombreCompleto: "Persona de prueba", estatus: "Activo", tipoCliente: "Particular", telefono: "0000000000" },
    cambio: { estatus: "Inactivo" },
    ...lee(EQUIPO, OFICINA),
  },
  "clientes/{}/evidencias/{}": { ...foto, ...todo(OFICINA) },
  "clientes/{}/evidencias/{}/original/{}": { ...foto, ...todo(OFICINA) },
  "clientes/{}/perfil/{}": { ...foto, ...todo(OFICINA) },

  // Inventario y operación
  "articulos/{}": {
    datos: { nombre: "Cable", categoria: "CABLE", unidad: "METRO", existencia: 0, minimo: 5, activo: true },
    cambio: { existencia: 3 },
    leer: EQUIPO, crear: OFICINA, cambiar: EQUIPO, borrar: OFICINA,
  },
  "movimientos_inventario/{}": {
    datos: { articuloId: "a1", tipo: "SALIDA", cantidad: 1, existenciaResultante: 2 },
    cambio: { cantidad: 9 },
    leer: EQUIPO, crear: EQUIPO, cambiar: NADIE, borrar: NADIE,
  },
  "lineas_sim/{}": {
    datos: { numero: "0000000000", carrier: "Telcel", estatus: "EN_STOCK", gpsId: null, costoMensual: 50 },
    cambio: { estatus: "ASIGNADA", gpsId: "g1" },
    leer: EQUIPO, crear: OFICINA, cambiar: EQUIPO, borrar: OFICINA,
  },
  "dispositivos_gps/{}": { datos: { imei: "350000000000001", estatus: "EN_STOCK" }, cambio: { estatus: "INSTALADO" }, ...todo(EQUIPO) },
  "historial_gps_traspasos/{}": {
    datos: { gpsId: "g1", tipoEvento: "INSTALACION" },
    cambio: { tipoEvento: "DESMONTE" },
    leer: EQUIPO, crear: EQUIPO, cambiar: NADIE, borrar: NADIE,
  },
  "mantenimientos/{}": { datos: { vehiculoId: "v1", estatus: "PENDIENTE" }, cambio: { estatus: "COMPLETADO" }, ...todo(EQUIPO) },
  "mantenimientos/{}/evidencias/{}": { ...foto, ...todo(EQUIPO) },
  "mantenimientos/{}/evidencias/{}/original/{}": { ...foto, ...todo(EQUIPO) },
  "configuracion/{}": { datos: { texto: "Hola" }, cambio: { texto: "Adiós" }, ...lee(EQUIPO, OFICINA) },
};
