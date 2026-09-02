/**
 * Siembra del banco (paso 54): la base como si KOTAN llevara ~14 meses operando en Comitán.
 *
 * No son datos bonitos: están elegidos para que aparezcan los casos que ROMPEN cosas —
 * el que paga por adelantado, el que se puso al corriente de golpe, el vehículo sin cuota, la
 * orden vencida de hace meses, el vehículo cuyo estado de cuenta nunca se inicializó.
 */
import { _sembrar, Timestamp } from "./firestore-falso";

const HOY = new Date();
const mesDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const haceMeses = (n: number) => new Date(HOY.getFullYear(), HOY.getMonth() - n, 15);
const mesHace = (n: number) => mesDe(haceMeses(n));
const ts = (d: Date) => Timestamp.fromDate(d);
export const PERIODO_HOY = mesDe(HOY);

export const USUARIOS = [
  { uid: "u-rodrigo", nombre: "Rodrigo Figueroa", rol: "ADMIN", correo: "rodrigo@kotan.mx" },
  { uid: "u-lucia", nombre: "Lucía Ramos", rol: "ADMIN", correo: "lucia@kotan.mx" },
  { uid: "u-carmen", nombre: "Carmen Toledo", rol: "OPERADOR_CABINA", correo: "carmen@kotan.mx" },
  { uid: "u-jose", nombre: "José Luis Mandujano", rol: "OPERADOR_CABINA", correo: "joseluis@kotan.mx" },
  { uid: "u-alma", nombre: "Alma Delia Pérez", rol: "OPERADOR_CABINA", correo: "alma@kotan.mx" },
  { uid: "u-miguel", nombre: "Miguel Ángel Cruz", rol: "TECNICO", correo: "miguel@kotan.mx" },
  { uid: "u-pedro", nombre: "Pedro Gómez Vázquez", rol: "TECNICO", correo: "pedro@kotan.mx" },
  { uid: "u-erik", nombre: "Erik Solís", rol: "TECNICO", correo: "erik@kotan.mx" },
  { uid: "u-nancy", nombre: "Nancy Ovando", rol: "OPERADOR_CABINA", correo: "nancy@kotan.mx" },
  { uid: "u-baja", nombre: "Sergio Aguilar (baja)", rol: "TECNICO", correo: "sergio@kotan.mx", activo: false },
] as const;

interface PlanUnidad {
  placas: string; marca: string; modelo: string; anio: number; tipo: string; color: string;
  /** Desde hace cuántos meses factura. */ desde: number;
  /** Cuánto cobra al mes. 0 = no factura (caso real: unidades viejas sin cuota). */ cuota: number;
  /** Cuántos meses debe HOY (contando hacia atrás desde el mes en curso). */ debe: number;
  /** Meses pagados POR ADELANTADO más allá del mes en curso. */ adelanta?: number;
  /** true = el vehículo nunca inicializó su estado de cuenta (anterior al paso 53). */ sinInicializar?: boolean;
  taller?: boolean; sinGps?: boolean;
}

interface PlanCliente { nombre: string; empresa?: string; tipo: string; tel: string; dir: string; unidades: PlanUnidad[] }

const DIR = [
  "1a Avenida Poniente Norte 25, Centro, Comitán de Domínguez, Chis.",
  "Boulevard Belisario Domínguez 145, Comitán de Domínguez, Chis.",
  "3a Calle Sur Poniente 40, Centro, Comitán de Domínguez, Chis.",
  "Carretera Panamericana Km 1245, Comitán de Domínguez, Chis.",
  "5a Avenida Oriente Sur 88, Barrio San Sebastián, Comitán de Domínguez, Chis.",
  "Av. Central Norte 12, Barrio Guadalupe, Comitán de Domínguez, Chis.",
  "7a Calle Norte Poniente 33, Comitán de Domínguez, Chis.",
  "Libramiento Norte 500, Comitán de Domínguez, Chis.",
  "2a Avenida Sur Oriente 61, Centro, Comitán de Domínguez, Chis.",
  "Carretera a Tzimol Km 3, Comitán de Domínguez, Chis.",
];

export const CLIENTES: PlanCliente[] = [
  { nombre: "Transportes del Sur SA de CV", empresa: "Transportes del Sur SA de CV", tipo: "Empresarial", tel: "9631120045", dir: DIR[0], unidades: [
    { placas: "CHP-1201-A", marca: "Toyota", modelo: "Hiace", anio: 2021, tipo: "Van", color: "Blanco", desde: 14, cuota: 450, debe: 0 },
    { placas: "CHP-1202-A", marca: "Toyota", modelo: "Hiace", anio: 2021, tipo: "Van", color: "Blanco", desde: 14, cuota: 450, debe: 0 },
    { placas: "CHP-1203-A", marca: "Nissan", modelo: "Urvan", anio: 2019, tipo: "Van", color: "Gris", desde: 12, cuota: 450, debe: 2 },
  ]},
  // El que paga por adelantado: mató al limit() por fechaPago en el paso 52.
  { nombre: "Colectivos Comitán", empresa: "Ruta 4 Colectivos Comitán", tipo: "Flotillero", tel: "9631455512", dir: DIR[1], unidades: [
    { placas: "CHP-2410-B", marca: "Volkswagen", modelo: "Combi", anio: 2016, tipo: "Van", color: "Rojo", desde: 14, cuota: 400, debe: 0, adelanta: 4 },
    { placas: "CHP-2411-B", marca: "Volkswagen", modelo: "Combi", anio: 2017, tipo: "Van", color: "Rojo", desde: 14, cuota: 400, debe: 0, adelanta: 4 },
  ]},
  { nombre: "Ana Muñoz Gordillo", tipo: "Particular", tel: "9631002233", dir: DIR[2], unidades: [
    { placas: "CHP-3390-C", marca: "Nissan", modelo: "Versa", anio: 2020, tipo: "Taxi", color: "Blanco", desde: 9, cuota: 350, debe: 3 },
  ]},
  { nombre: "José Pérez López", tipo: "Particular", tel: "9631778899", dir: DIR[3], unidades: [
    { placas: "CHP-4455-D", marca: "Chevrolet", modelo: "Aveo", anio: 2018, tipo: "Taxi", color: "Blanco", desde: 11, cuota: 350, debe: 0, taller: true },
  ]},
  // Moroso fuerte: 6 meses. El caso que la cartera tiene que gritar.
  { nombre: "Taxis La Frontera", empresa: "Sitio Taxis La Frontera", tipo: "Flotillero", tel: "9631330077", dir: DIR[4], unidades: [
    { placas: "CHP-5501-E", marca: "Nissan", modelo: "Tsuru", anio: 2015, tipo: "Taxi", color: "Blanco", desde: 14, cuota: 300, debe: 6 },
    { placas: "CHP-5502-E", marca: "Nissan", modelo: "Versa", anio: 2019, tipo: "Taxi", color: "Blanco", desde: 14, cuota: 300, debe: 6 },
    { placas: "CHP-5503-E", marca: "Nissan", modelo: "Versa", anio: 2019, tipo: "Taxi", color: "Blanco", desde: 8, cuota: 300, debe: 1, sinGps: true },
  ]},
  // Unidad vieja SIN cuota: no debe aparecer nunca en Finanzas.
  { nombre: "Guadalupe Sánchez Ruiz", tipo: "Particular", tel: "9631546677", dir: DIR[5], unidades: [
    { placas: "CHP-6612-F", marca: "Ford", modelo: "Ranger", anio: 2014, tipo: "Particular", color: "Azul", desde: 14, cuota: 0, debe: 0 },
    { placas: "CHP-6613-F", marca: "Ford", modelo: "F-150", anio: 2022, tipo: "Particular", color: "Negro", desde: 6, cuota: 500, debe: 1 },
  ]},
  // EL CASO CLAVE: vehículo sin `periodosPagados` — anterior al paso 53.
  { nombre: "Miguel Ángel Domínguez", tipo: "Particular", tel: "9631889900", dir: DIR[6], unidades: [
    { placas: "CHP-7701-G", marca: "Isuzu", modelo: "ELF", anio: 2017, tipo: "Camion", color: "Blanco", desde: 13, cuota: 550, debe: 2, sinInicializar: true },
  ]},
  { nombre: "Patricia Velázquez Mota", tipo: "Particular", tel: "9631223344", dir: DIR[7], unidades: [
    { placas: "CHP-8820-H", marca: "Bajaj", modelo: "RE", anio: 2023, tipo: "Moto", color: "Amarillo", desde: 4, cuota: 250, debe: 0 },
  ]},
  { nombre: "Carlos Alberto Nájera", tipo: "Particular", tel: "9631667788", dir: DIR[8], unidades: [
    { placas: "CHP-9931-I", marca: "Foton", modelo: "Aumark", anio: 2020, tipo: "Camion", color: "Blanco", desde: 10, cuota: 550, debe: 1, taller: true },
    { placas: "CHP-9932-I", marca: "Foton", modelo: "Aumark", anio: 2020, tipo: "Camion", color: "Blanco", desde: 10, cuota: 550, debe: 0 },
  ]},
  // Cliente inactivo con adeudo histórico: no debe desaparecer de la cartera.
  { nombre: "Rosa Elena Jiménez", tipo: "Particular", tel: "9631445566", dir: DIR[9], unidades: [
    { placas: "CHP-1050-J", marca: "Chevrolet", modelo: "Spark", anio: 2016, tipo: "Particular", color: "Gris", desde: 14, cuota: 300, debe: 4, sinGps: true },
  ]},
];

export interface Sembrado { clienteIds: string[]; vehiculoIds: string[]; pagos: number; gps: number; mantenimientos: number }

export function sembrarTodo(): Sembrado {
  const salida: Sembrado = { clienteIds: [], vehiculoIds: [], pagos: 0, gps: 0, mantenimientos: 0 };

  // Un PNG de 1×1 en verde KOTAN: no importa cómo se vea, importa probar el camino con foto
  // y el camino sin foto (paso 60).
  const FOTO_DEMO =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  USUARIOS.forEach((u, i) => _sembrar(`usuarios/${u.uid}`, {
    nombre: u.nombre, correo: u.correo, rol: u.rol,
    activo: (u as { activo?: boolean }).activo ?? true,
    ultimoLogin: ts(haceMeses(0)),
    ...(i % 3 === 0 ? { fotoPerfilThumbUrl: FOTO_DEMO } : {}),
    // A dos personas se les recortan módulos, para que la ficha tenga taches que mostrar.
    ...(i === 2 ? { modulosPermitidos: ["clientes", "vehiculos", "finanzas"] } : {}),
    ...(i === 3 ? { modulosPermitidos: ["clientes", "mapa"] } : {}),
  }));

  let nUnidad = 0, nGps = 0, nPago = 0, nMant = 0;

  CLIENTES.forEach((c, ci) => {
    const clienteId = `cli-${ci + 1}`;
    salida.clienteIds.push(clienteId);
    _sembrar(`clientes/${clienteId}`, {
      nombreCompleto: c.nombre,
      empresaRazonSocial: c.empresa,
      telefono: c.tel, correo: `contacto${ci + 1}@ejemplo.mx`,
      direccion: c.dir, tipoCliente: c.tipo,
      estatus: ci === 9 ? "Inactivo" : "Activo",
      fechaRegistro: ts(haceMeses(14 - ci)),
    });

    c.unidades.forEach((u) => {
      const vehiculoId = `veh-${++nUnidad}`;
      salida.vehiculoIds.push(vehiculoId);
      const inicio = haceMeses(u.desde);
      const inicioMes = new Date(inicio.getFullYear(), inicio.getMonth(), 1);

      // Meses que DEBERÍA tener pagados hoy, menos los que debe, más los adelantados.
      const pagados: string[] = [];
      const totalMeses = u.desde + 1 + (u.adelanta ?? 0);
      for (let m = 0; m < totalMeses - u.debe; m++) {
        pagados.push(mesDe(new Date(inicioMes.getFullYear(), inicioMes.getMonth() + m, 1)));
      }

      let gpsId: string | null = null;
      if (!u.sinGps) {
        gpsId = `gps-${++nGps}`;
        _sembrar(`dispositivos_gps/${gpsId}`, {
          imei: `8635${String(100000000000 + nGps * 137).slice(0, 11)}`,
          marcaModelo: ["Teltonika FMC130", "Coban 403", "Sinotrack ST-901", "Concox GT06N"][nGps % 4],
          estatus: "INSTALADO", vehiculoId,
          fechaIngreso: ts(haceMeses(u.desde + 1)), fechaInstalacion: ts(inicio),
          // Última comunicación CAPTURADA (paso 59): la mayoría al día, algunos con días de
          // retraso, y uno de cada cinco sin revisar nunca — para que el reporte de monitoreo
          // tenga los tres casos que sabe distinguir.
          ...(nGps % 5 === 0
            ? {}
            : { ultimaComunicacion: Timestamp.fromDate(new Date(HOY.getTime() - (nGps % 4 === 0 ? 9 : nGps % 3 === 0 ? 4 : 0) * 86400000)) }),
        });
        salida.gps++;
      }

      _sembrar(`vehiculos/${vehiculoId}`, {
        placas: u.placas, marca: u.marca, modelo: u.modelo, anio: u.anio, color: u.color,
        tipoVehiculo: u.tipo, clienteId, estatus: u.taller ? "En Taller" : "Activo",
        gpsId,
        ...(u.cuota > 0 ? { cuotaMensual: u.cuota, fechaInicioCobro: ts(inicioMes) } : {}),
        // El caso sin inicializar: a propósito NO se escribe periodosPagados.
        ...(u.cuota > 0 && !u.sinInicializar ? { periodosPagados: pagados } : {}),
        fechaCreacion: ts(inicio),
      });

      // Los PAGOS que respaldan esos meses. Se agrupan de a 1–3 meses por cobro, como en la vida
      // real, e incluyen un "catch-up" (varios meses de golpe) y el prepago anual.
      if (u.cuota > 0) {
        let i = 0;
        while (i < pagados.length) {
          const cuantos = u.adelanta && i + 4 >= pagados.length ? pagados.length - i : Math.min(1 + (i % 3), pagados.length - i);
          const grupo = pagados.slice(i, i + cuantos);
          // La fecha del cobro: el mes del PRIMER período que cubre (el prepago se paga al inicio).
          const [anio, mes] = grupo[0].split("-").map(Number);
          _sembrar(`pagos/pago-${++nPago}`, {
            clienteId, vehiculoIds: [vehiculoId], concepto: "Mensualidad", periodos: grupo,
            monto: u.cuota * grupo.length,
            metodoPago: (["Efectivo", "Transferencia", "Depósito", "Tarjeta"] as const)[nPago % 4],
            fechaPago: ts(new Date(anio, mes - 1, 5 + (nPago % 20))),
            referencia: nPago % 3 === 0 ? `REF-${1000 + nPago}` : undefined,
            registradoPorUid: USUARIOS[nPago % 5].uid,
            creadoEn: ts(new Date(anio, mes - 1, 5)),
          });
          salida.pagos++;
          i += cuantos;
        }
        // Un cobro de instalación al inicio (concepto distinto: NO debe abonar a mensualidades).
        _sembrar(`pagos/pago-${++nPago}`, {
          clienteId, vehiculoIds: [vehiculoId], concepto: "Instalación", periodos: [],
          monto: 1200, metodoPago: "Efectivo", fechaPago: ts(inicio),
          registradoPorUid: "u-rodrigo", creadoEn: ts(inicio),
        });
        salida.pagos++;
      }

      // Órdenes de mantenimiento: la instalación original, alguna preventiva, y —clave— órdenes
      // ABIERTAS y VENCIDAS de hace meses, que son las que un tope por fecha se tragaría.
      _sembrar(`mantenimientos/man-${++nMant}`, {
        vehiculoId, tipoServicio: "INSTALACION_NUEVA", estatus: "COMPLETADO",
        tecnicoId: USUARIOS[5 + (nMant % 3)].uid, gpsNuevoId: gpsId,
        fechaProgramada: ts(inicio), fechaRealizada: ts(inicio),
        observaciones: "Instalación inicial y prueba de plataforma.",
      });
      salida.mantenimientos++;
      if (nUnidad % 3 === 0) {
        _sembrar(`mantenimientos/man-${++nMant}`, {
          vehiculoId, tipoServicio: "REVISION_PREVENTIVA", estatus: "PENDIENTE",
          tecnicoId: USUARIOS[5 + (nMant % 3)].uid,
          fechaProgramada: ts(haceMeses(5)),   // VENCIDA hace 5 meses
          observaciones: "Revisión semestral — el cliente no ha llevado la unidad.",
        });
        salida.mantenimientos++;
      }
      if (nUnidad % 4 === 0) {
        _sembrar(`mantenimientos/man-${++nMant}`, {
          vehiculoId, tipoServicio: "FALLA_CABLEADO_CORTE", estatus: "EN_PROCESO",
          tecnicoId: "u-miguel", fechaProgramada: ts(haceMeses(0)),
          observaciones: "Reporta que el equipo no manda posición desde el lunes.",
        });
        salida.mantenimientos++;
      }
    });
  });

  // GPS en stock y equipos en reparación, para Inventario y el alta de instalación.
  for (let g = 0; g < 6; g++) {
    _sembrar(`dispositivos_gps/stock-${g + 1}`, {
      imei: `8699${String(910000000 + g * 7777)}`,
      marcaModelo: ["Teltonika FMC130", "Coban 403", "Sinotrack ST-901", "Concox GT06N"][g % 4],
      estatus: g < 4 ? "EN_STOCK" : "EN_REPARACION", vehiculoId: null,
      fechaIngreso: ts(haceMeses(2)),
    });
    salida.gps++;
  }
  for (let s = 0; s < 8; s++) {
    _sembrar(`lineas_sim/sim-${s + 1}`, {
      numero: `96311${String(10000 + s * 37)}`, iccid: `8952140000${String(100000 + s)}`,
      operador: ["Telcel", "AT&T", "Movistar"][s % 3], estatus: s < 5 ? "ASIGNADA" : "DISPONIBLE",
      fechaAlta: ts(haceMeses(6)),
    });
  }
  for (let a = 0; a < 5; a++) {
    _sembrar(`articulos/art-${a + 1}`, {
      nombre: ["Cable de corte", "Relevador 12V", "Fusible 10A", "Cinta aislante", "Antena GPS"][a],
      codigo: `ART-${100 + a}`, existencia: 12 + a * 5, minimo: 5, unidad: "pieza",
    });
  }
  // Traspasos de GPS (bitácora)
  for (let t = 0; t < 12; t++) {
    _sembrar(`historial_gps_traspasos/tr-${t + 1}`, {
      gpsId: `gps-${(t % 8) + 1}`, vehiculoId: `veh-${(t % 10) + 1}`,
      tipoEvento: (["INSTALACION", "CAMBIO_GPS_DESMONTE", "TRASPASO_VEHICULO", "ALTA_INVENTARIO", "BAJA"] as const)[t % 5],
      usuarioId: USUARIOS[5 + (t % 3)].uid, fechaEvento: ts(haceMeses(t % 10)),
    });
  }

  return salida;
}

export { mesHace, haceMeses, mesDe };
