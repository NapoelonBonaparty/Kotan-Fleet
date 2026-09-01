// Tipos compartidos del dominio KOTAN Fleet.
// erasableSyntaxOnly está activo en tsconfig, por lo que usamos "union types"
// de strings en vez de "enum" de TypeScript (los enum generan código en runtime).

export type TipoCliente = "Particular" | "Flotillero" | "Empresarial";
export type EstatusCliente = "Activo" | "Inactivo";

export type TipoVehiculo = "Taxi" | "Particular" | "Camion" | "Van" | "Moto" | "Otro";

/**
 * Los cinco tipos, en un solo lugar. Antes cada pantalla tenía su propia lista: el formulario usaba
 * los valores correctos, pero el filtro de VehiclesPage ofrecía "Sedán", "SUV", "Pickup", "Van",
 * "Tractocamión" y "Remolque" — ocho opciones que no existen en los datos, así que vaciaban la
 * tabla. Un `as FiltroTipo` había apagado el error que TypeScript sí habría atrapado.
 */
export const TIPOS_VEHICULO: TipoVehiculo[] = ["Taxi", "Particular", "Camion", "Van", "Moto", "Otro"];

/** Cómo se escribe cada tipo en pantalla. El valor guardado en Firestore NO cambia.
 *  «Van» (paso 40): las combis de colectivo y las vans de reparto caían en «Otro» — y son medio
 *  parque vehicular de Chiapas. OJO: el valor nuevo también se agregó a la lista blanca de
 *  `vehiculoValido()` en firestore.rules; hasta republicar las reglas, registrar una Van da
 *  «permiso denegado» (falla cerrado, no rompe nada). */
export const TIPO_VEHICULO_LABELS: Record<TipoVehiculo, string> = {
  Taxi: "Taxi",
  Particular: "Particular",
  Camion: "Camión",
  Van: "Van / Combi",
  Moto: "Motocicleta",
  Otro: "Otro",
};
export type EstatusVehiculo = "Activo" | "Inactivo" | "En Taller";

/** Estatus del ciclo de vida de un dispositivo GPS. */
export type EstatusGPS = "EN_STOCK" | "INSTALADO" | "EN_REPARACION" | "BAJA_DEFECTUOSO" | "EXTRAVIADO";

export const ESTATUS_GPS_LABELS: Record<EstatusGPS, string> = {
  EN_STOCK: "En stock",
  INSTALADO: "Instalado",
  EN_REPARACION: "En reparación",
  BAJA_DEFECTUOSO: "Baja / defectuoso",
  EXTRAVIADO: "Extraviado",
};

export type MarcaGPS = "Coban" | "Teltonika" | "Sinotrack" | "Concox" | "Otro";

export const MARCAS_GPS: MarcaGPS[] = ["Coban", "Teltonika", "Sinotrack", "Concox", "Otro"];

export const CARRIERS_SIM = ["Telcel", "AT&T", "Movistar", "Otro"] as const;
export type SimCarrier = (typeof CARRIERS_SIM)[number];

export type TipoEventoGPS =
  | "ALTA_INVENTARIO"
  | "INSTALACION"
  | "CAMBIO_GPS_DESMONTE"
  | "TRASPASO_VEHICULO"
  | "BAJA";

export const TIPO_EVENTO_GPS_LABELS: Record<TipoEventoGPS, string> = {
  ALTA_INVENTARIO: "Alta de inventario",
  INSTALACION: "Instalación",
  CAMBIO_GPS_DESMONTE: "Desmonte",
  TRASPASO_VEHICULO: "Traspaso a otro vehículo",
  BAJA: "Baja",
};

export type TipoServicioMantenimiento =
  | "INSTALACION_NUEVA"
  | "REVISION_PREVENTIVA"
  | "CAMBIO_GPS"
  | "FALLA_CABLEADO_CORTE"
  | "DESMONTE";

export const TIPO_SERVICIO_MANTENIMIENTO_LABELS: Record<TipoServicioMantenimiento, string> = {
  INSTALACION_NUEVA: "Instalación nueva",
  REVISION_PREVENTIVA: "Revisión preventiva",
  CAMBIO_GPS: "Cambio de GPS",
  FALLA_CABLEADO_CORTE: "Falla / cableado cortado",
  DESMONTE: "Desmonte",
};

export type EstatusMantenimiento = "PENDIENTE" | "EN_PROCESO" | "COMPLETADO";

export const ESTATUS_MANTENIMIENTO_LABELS: Record<EstatusMantenimiento, string> = {
  PENDIENTE: "Pendiente",
  EN_PROCESO: "En proceso",
  COMPLETADO: "Completado",
};

/** Tipo de evidencia fotográfica adjunta a un cliente, vehículo o mantenimiento (subcolección "evidencias"). */
export type TipoEvidencia = "INE" | "Placa" | "Vehiculo" | "Trabajo" | "Comprobante" | "Otro";

/** Roles del sistema (RBAC). Ver firestore.rules para cómo se aplican. */
export type RolUsuario = "ADMIN" | "OPERADOR_CABINA" | "TECNICO";

export const ROL_LABELS: Record<RolUsuario, string> = {
  ADMIN: "SuperAdmin",
  OPERADOR_CABINA: "Operador de cabina",
  TECNICO: "Técnico instalador",
};

/**
 * Módulos de navegación que se pueden activar/desactivar por persona, independientemente del rol
 * (módulo de Usuarios, sección 9.7 de PROJECT_SPEC.md). El rol sigue siendo lo único que decide
 * permisos de ESCRITURA a nivel de datos (ver firestore.rules, sin cambios) — esta lista solo
 * controla qué aparece en el Sidebar y qué rutas puede abrir cada quien.
 *
 * "usuarios" no está en esta lista a propósito: ese módulo siempre depende solo de
 * `rol === "ADMIN"` (ver ProtectedRoute/Sidebar), nunca es personalizable — así ningún Admin
 * puede, ni por accidente, darle a alguien más acceso a administrar cuentas ajenas.
 */
export type ModuloApp = "clientes" | "vehiculos" | "mapa" | "inventario" | "mantenimientos" | "reportes" | "finanzas";

export const MODULOS_APP: ModuloApp[] = ["clientes", "vehiculos", "mapa", "inventario", "mantenimientos", "reportes", "finanzas"];

export const MODULO_LABELS: Record<ModuloApp, string> = {
  clientes: "Clientes",
  vehiculos: "Vehículos",
  mapa: "Mapa de flota",
  inventario: "Inventario GPS",
  mantenimientos: "Mantenimientos",
  reportes: "Reportes",
  finanzas: "Finanzas",
};

/**
 * Módulos que ve cada rol por defecto. Se usa para (a) precargar las casillas al crear una cuenta
 * nueva (el Admin las puede ajustar antes de guardar) y (b) como respaldo en tiempo real para
 * cuentas que ya existían antes de que se guardara `modulosPermitidos` en su documento — ver
 * `src/utils/permisos.ts`.
 */
export const MODULOS_POR_DEFECTO_ROL: Record<RolUsuario, ModuloApp[]> = {
  ADMIN: ["clientes", "vehiculos", "mapa", "inventario", "mantenimientos", "reportes", "finanzas"],
  OPERADOR_CABINA: ["clientes", "vehiculos", "mapa", "inventario", "mantenimientos", "reportes", "finanzas"],
  TECNICO: ["inventario", "mantenimientos"],
};

/** Forma en que el cliente entregó el pago. */
export type MetodoPago = "Efectivo" | "Transferencia" | "Tarjeta" | "Depósito" | "Otro";

export const METODOS_PAGO: MetodoPago[] = ["Efectivo", "Transferencia", "Tarjeta", "Depósito", "Otro"];

export const METODO_PAGO_LABELS: Record<MetodoPago, string> = {
  Efectivo: "Efectivo",
  Transferencia: "Transferencia",
  Tarjeta: "Tarjeta",
  Depósito: "Depósito bancario",
  Otro: "Otro",
};

/** Qué cubre el pago. "Mensualidad" es el único concepto que usa el campo `periodos` de Pago. */
export type ConceptoPago = "Mensualidad" | "Instalación" | "Reparación" | "Otro";

export const CONCEPTOS_PAGO: ConceptoPago[] = ["Mensualidad", "Instalación", "Reparación", "Otro"];

export const CONCEPTO_PAGO_LABELS: Record<ConceptoPago, string> = {
  Mensualidad: "Mensualidad de monitoreo",
  Instalación: "Instalación",
  Reparación: "Reparación",
  Otro: "Otro",
};
