import { collection, doc, getCountFromServer, getDocs, query, serverTimestamp, Timestamp, where, writeBatch } from "firebase/firestore";

import { COLLECTIONS } from "@/lib/collections";
import { db } from "@/lib/firebase";

/**
 * Datos de prueba: sembrarlos y borrarlos de un jalón (paso 51).
 *
 * ── LA REGLA DE ORO ───────────────────────────────────────────────────────────────────────────
 * TODO documento sembrado lleva `esPrueba: true`. El borrado NO adivina por nombre, por fecha ni
 * por «los últimos que se crearon»: pide exactamente los que traen esa marca. Un dato real jamás
 * la tiene, así que **es imposible que el borrado se lleve algo de verdad** — que es lo único
 * que importa cuando se pone un botón de borrar masivo en una app con datos de un negocio.
 *
 * ── POR QUÉ ES BARATO EN EL PLAN SPARK ────────────────────────────────────────────────────────
 * Sembrar son ~60 escrituras y borrar son 3 consultas filtradas más ~60 borrados. Contra los
 * 20,000 escritos/día del plan Spark, se puede sembrar y borrar unas 160 veces al día. Las
 * consultas de borrado van con `where('esPrueba','==',true)`, así que **solo leen lo sembrado**,
 * no la colección entera.
 *
 * ── QUÉ NO HACE ───────────────────────────────────────────────────────────────────────────────
 * No siembra pagos ni evidencias a propósito: los pagos alimentan el cálculo de cartera vencida
 * y mezclarlos con dinero real, aunque estén marcados, ensucia una cifra que se mira todos los
 * días. Se siembran clientes, vehículos y GPS, que es lo que hace falta para ver la app llena.
 */

/** La marca. Está en un solo lugar para que sembrar y borrar no se puedan desincronizar. */
const CAMPO_MARCA = "esPrueba";

const NOMBRES = [
  "Ana Muñoz Gordillo", "José Pérez López", "María Fernanda Aguilar", "Roberto Cruz Hernández",
  "Guadalupe Sánchez Ruiz", "Miguel Ángel Domínguez", "Patricia Velázquez Mota", "Carlos Alberto Nájera",
];
const EMPRESAS = ["Transportes del Sur SA de CV", "Colectivos Comitán", "Taxis La Frontera", ""];
/** Direcciones reales de Comitán, para que el mapa tenga dónde ponerlas. */
const DIRECCIONES = [
  "1a Avenida Poniente Norte 25, Centro, 30000 Comitán de Domínguez, Chis.",
  "Boulevard Belisario Domínguez 145, 30030 Comitán de Domínguez, Chis.",
  "3a Calle Sur Poniente 40, Centro, 30000 Comitán de Domínguez, Chis.",
  "Carretera Panamericana Km 1245, 30037 Comitán de Domínguez, Chis.",
  "5a Avenida Oriente Sur 88, Barrio San Sebastián, 30020 Comitán de Domínguez, Chis.",
];
/**
 * OJO con `tipoVehiculo`: aquí NO se usa "Van" a propósito, aunque el catálogo ya lo tenga. Ese
 * valor entró en el paso 40 y las reglas de Firestore que lo aceptan **todavía están sin
 * publicar**; sembrar con "Van" fallaría con «permiso denegado» hasta que se publiquen. Los tipos
 * de aquí son los que la base acepta HOY, para que el sembrado sirva desde el primer minuto.
 * Cuando se publiquen las reglas se puede volver a "Van" en las combis, si se quiere.
 */
const UNIDADES: [string, string, string][] = [
  ["Nissan", "Versa", "Taxi"], ["Toyota", "Hiace", "Particular"], ["Chevrolet", "Aveo", "Taxi"],
  ["Foton", "Aumark", "Camion"], ["Volkswagen", "Combi", "Particular"], ["Ford", "Ranger", "Particular"],
  ["Isuzu", "ELF", "Camion"], ["Bajaj", "RE", "Moto"],
];
const MODELOS_GPS = ["Teltonika FMC130", "Coban 403", "Sinotrack ST-901", "Concox GT06N"];

export interface ResumenSiembra {
  clientes: number;
  vehiculos: number;
  gps: number;
}

/**
 * Se lanza cuando se intenta sembrar y ya hay datos de prueba en la base.
 *
 * POR QUÉ: el sembrado genera placas (TST1000…) e IMEIs fijos. Sembrar dos veces duplicaba
 * clientes, vehículos con la misma placa y GPS con el mismo IMEI — en el sitio publicado quedaron
 * triplicados e inflaron los totales de Dashboard, Finanzas y Reportes. Para volver a sembrar hay
 * que borrar primero los de prueba.
 */
export class DatosPruebaYaExistenError extends Error {
  readonly cuantos: number;
  constructor(cuantos: number) {
    super(`Ya hay ${cuantos} registros de prueba. Bórralos primero si quieres volver a sembrar.`);
    this.name = "DatosPruebaYaExistenError";
    this.cuantos = cuantos;
  }
}

/**
 * Siembra un juego coherente: clientes con dirección real de Comitán, sus vehículos, y GPS —
 * unos instalados y otros en stock. Todo enlazado entre sí, para que las pantallas se vean como
 * se verían con datos reales.
 *
 * Solo siembra si NO hay datos de prueba (ver `DatosPruebaYaExistenError`). La revisión vive aquí,
 * no solo en el botón, para que ninguna otra pantalla o script pueda duplicarlos.
 */
export async function sembrarDatosPrueba(cuantosClientes = 6): Promise<ResumenSiembra> {
  const existentes = await contarDatosPrueba();
  if (existentes > 0) throw new DatosPruebaYaExistenError(existentes);

  const lote = writeBatch(db);
  const resumen: ResumenSiembra = { clientes: 0, vehiculos: 0, gps: 0 };

  for (let i = 0; i < cuantosClientes; i++) {
    const clienteRef = doc(collection(db, COLLECTIONS.CLIENTES));
    const empresa = EMPRESAS[i % EMPRESAS.length];
    lote.set(clienteRef, {
      [CAMPO_MARCA]: true,
      nombreCompleto: `[PRUEBA] ${NOMBRES[i % NOMBRES.length]}`,
      empresaRazonSocial: empresa || undefined,
      telefono: `961${String(1000000 + i * 13571).slice(0, 7)}`,
      correo: `prueba${i + 1}@ejemplo.com`,
      direccion: DIRECCIONES[i % DIRECCIONES.length],
      tipoCliente: empresa ? "Empresarial" : "Particular",
      estatus: "Activo",
      fechaRegistro: serverTimestamp(),
    });
    resumen.clientes++;

    // Entre 1 y 3 unidades por cliente: así hay puntos con una sola y puntos con flotilla.
    const cuantasUnidades = (i % 3) + 1;
    for (let v = 0; v < cuantasUnidades; v++) {
      const [marca, modelo, tipo] = UNIDADES[(i + v) % UNIDADES.length];
      const vehiculoRef = doc(collection(db, COLLECTIONS.VEHICULOS));
      // Uno de cada cuatro se deja SIN GPS y uno de cada cinco en taller, para que las capas del
      // mapa y los filtros tengan algo real que mostrar.
      const llevaGps = (i + v) % 4 !== 0;
      const enTaller = (i + v) % 5 === 0;
      const gpsRef = llevaGps ? doc(collection(db, COLLECTIONS.DISPOSITIVOS_GPS)) : null;

      // Estado de cuenta de mentiras pero coherente (paso 53): la unidad factura desde hace
      // `mesesFacturando` meses y debe los últimos `mesesDebe` — así Finanzas se ve con morosos y
      // al-corrientes de verdad sin sembrar un solo documento en `pagos` (que ensuciaría los
      // ingresos del mes, ver la nota de arriba).
      const mesesFacturando = 1 + ((i + v) % 7);
      const mesesDebe = (i + v) % 3;
      const hoyMes = new Date();
      const inicioCobro = new Date(hoyMes.getFullYear(), hoyMes.getMonth() - (mesesFacturando - 1), 1);
      const periodosPagados: string[] = [];
      for (let m = 0; m < mesesFacturando - mesesDebe; m++) {
        const f = new Date(inicioCobro.getFullYear(), inicioCobro.getMonth() + m, 1);
        periodosPagados.push(`${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`);
      }

      lote.set(vehiculoRef, {
        [CAMPO_MARCA]: true,
        placas: `TST${String(1000 + i * 10 + v)}`,
        marca,
        modelo,
        anio: 2016 + ((i + v) % 10),
        color: ["Blanco", "Gris", "Rojo", "Azul"][(i + v) % 4],
        tipoVehiculo: tipo,
        clienteId: clienteRef.id,
        estatus: enTaller ? "En Taller" : "Activo",
        gpsId: gpsRef?.id ?? null,
        cuotaMensual: 350 + ((i + v) % 4) * 50,
        fechaInicioCobro: Timestamp.fromDate(inicioCobro),
        periodosPagados,
        fechaCreacion: serverTimestamp(),
      });
      resumen.vehiculos++;

      if (gpsRef) {
        lote.set(gpsRef, {
          [CAMPO_MARCA]: true,
          imei: `86${String(1000000000000 + i * 1000 + v)}`.slice(0, 15),
          marcaModelo: MODELOS_GPS[(i + v) % MODELOS_GPS.length],
          estatus: "INSTALADO",
          vehiculoId: vehiculoRef.id,
          fechaIngreso: serverTimestamp(),
          fechaInstalacion: serverTimestamp(),
        });
        resumen.gps++;
      }
    }
  }

  // Unos cuantos GPS sueltos en stock, para que Inventario y el alta de instalación tengan qué elegir.
  for (let g = 0; g < 4; g++) {
    lote.set(doc(collection(db, COLLECTIONS.DISPOSITIVOS_GPS)), {
      [CAMPO_MARCA]: true,
      imei: `86999${String(100000000 + g * 7777)}`.slice(0, 15),
      marcaModelo: MODELOS_GPS[g % MODELOS_GPS.length],
      estatus: "EN_STOCK",
      vehiculoId: null,
      fechaIngreso: serverTimestamp(),
    });
    resumen.gps++;
  }

  await lote.commit();
  return resumen;
}

/**
 * Borra TODO lo sembrado y nada más. Se apoya exclusivamente en la marca `esPrueba`, así que un
 * registro real —que nunca la lleva— no puede caer aquí ni por accidente.
 */
export async function borrarDatosPrueba(): Promise<ResumenSiembra> {
  const resumen: ResumenSiembra = { clientes: 0, vehiculos: 0, gps: 0 };
  const colecciones: [string, keyof ResumenSiembra][] = [
    [COLLECTIONS.VEHICULOS, "vehiculos"],
    [COLLECTIONS.DISPOSITIVOS_GPS, "gps"],
    [COLLECTIONS.CLIENTES, "clientes"],
  ];

  for (const [nombre, llave] of colecciones) {
    const snap = await getDocs(query(collection(db, nombre), where(CAMPO_MARCA, "==", true)));
    // writeBatch topa en 500 operaciones — el importador de SIMs (paso 36) ya tropezó con esto.
    for (let i = 0; i < snap.docs.length; i += 400) {
      const lote = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => lote.delete(d.ref));
      await lote.commit();
    }
    resumen[llave] = snap.docs.length;
  }
  return resumen;
}

/**
 * Cuántos documentos de prueba hay ahora mismo, para poder avisar antes de borrar.
 *
 * Con `getCountFromServer` el conteo cuesta 3 lecturas fijas (una por consulta de agregación) en
 * lugar de descargar los ~60 documentos sembrados cada vez que un ADMIN abre Usuarios (paso 53).
 * Necesita servidor: sin conexión falla y el panel simplemente no muestra el número — ya lo
 * maneja con try/catch.
 */
export async function contarDatosPrueba(): Promise<number> {
  const nombres = [COLLECTIONS.CLIENTES, COLLECTIONS.VEHICULOS, COLLECTIONS.DISPOSITIVOS_GPS];
  const conteos = await Promise.all(
    nombres.map(async (n) => (await getCountFromServer(query(collection(db, n), where(CAMPO_MARCA, "==", true)))).data().count),
  );
  return conteos.reduce((suma, n) => suma + n, 0);
}
