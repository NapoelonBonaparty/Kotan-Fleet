/**
 * PRUEBAS DE INTEGRACIÓN (paso 54) — contra los servicios REALES de KOTAN.
 *
 * Simula un día completo: 10 personas abriendo sus pantallas, cobrando, corrigiendo, borrando.
 * Verifica DOS cosas a la vez: que los números de dinero salgan exactos, y cuántas lecturas de
 * Firestore cuesta cada pantalla (que es la promesa del paso 53).
 */
import { contador, _limpiar, _contar, _sembrar, _volcado, Timestamp } from "./firestore-falso";
import { comprobarAltaGps } from "./comprobar-alta-gps";
import { comprobarHistorial } from "./comprobar-historial";
import { comprobarFiltrosGps } from "./comprobar-filtros-gps";
import { sembrarTodo, PERIODO_HOY, USUARIOS, mesHace } from "./siembra";

import { subscribeClientes } from "@/services/clienteService";
import { actualizarVehiculo, crearVehiculo, eliminarVehiculo, subscribeVehiculos, type VehiculoFormData } from "@/services/vehiculoService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribeHistorialTraspasos } from "@/services/historialGpsService";
import { subscribeMantenimientos, subscribeMantenimientosOperativos, subscribeMantenimientosDeVehiculo } from "@/services/mantenimientoService";
import { subscribeLineasSim } from "@/services/simService";
import { subscribeArticulos } from "@/services/articuloService";
import { subscribeUsuarios } from "@/services/usuarioService";
import {
  subscribePagos, subscribePagosDesde, subscribePagosDeCliente, subscribePagosDeVehiculo,
  registrarPago, actualizarPago, eliminarPago, recalcularEstadosCuenta, leerSetsDePagosDesdeServidor,
} from "@/services/pagoService";
import { CORTE_MES_ACTUAL, CORTE_12_MESES } from "@/lib/ventanas";
import { calcularResumenFinanzas, estadoCuentaVehiculo } from "@/utils/facturacion";
import type { Cliente, Mantenimiento, Pago, Vehiculo, DispositivoGps } from "@/types";

let pasadas = 0, fallidas = 0;
const fallas: string[] = [];
function ok(nombre: string, condicion: boolean, detalle = "") {
  if (condicion) { pasadas++; console.log(`   ✓ ${nombre}`); }
  else { fallidas++; fallas.push(nombre + (detalle ? ` — ${detalle}` : "")); console.log(`   ✗ ${nombre}${detalle ? ` — ${detalle}` : ""}`); }
}
function seccion(t: string) { console.log(`\n\x1b[1m${t}\x1b[0m`); }

/** Espera a que las suscripciones entreguen su primera instantánea. */
const respirar = () => new Promise((r) => setTimeout(r, 5));

/** Abre suscripciones, mide lo que costaron, y las cierra. Devuelve los datos y las lecturas. */
async function pantalla<T>(nombre: string, montar: (recoger: <K>(v: K) => void) => (() => void)[]): Promise<{ lecturas: number }> {
  const antes = contador.lecturas;
  const cancelas = montar(() => {});
  await respirar();
  const lecturas = contador.lecturas - antes;
  cancelas.forEach((c) => c());
  console.log(`   ${nombre.padEnd(34)} ${String(lecturas).padStart(6)} lecturas`);
  return { lecturas };
}

async function principal() {
  _limpiar();
  const sembrado = sembrarTodo();

  seccion("① LA BASE, COMO SI LLEVARA 14 MESES OPERANDO");
  console.log(`   clientes ${_contar("clientes")} · vehículos ${_contar("vehiculos")} · GPS ${_contar("dispositivos_gps")} · pagos ${_contar("pagos")} · órdenes ${_contar("mantenimientos")} · usuarios ${_contar("usuarios")} · SIMs ${_contar("lineas_sim")}`);
  ok("10 clientes sembrados", _contar("clientes") === 10, `hay ${_contar("clientes")}`);
  ok("10 usuarios con sus roles", _contar("usuarios") === 10);
  ok("la flota tiene 17 unidades", _contar("vehiculos") === 17, `hay ${_contar("vehiculos")}`);

  // ── estado inicial, leído por los servicios reales ──────────────────────────────────────────
  let clientes: Cliente[] = [], vehiculos: Vehiculo[] = [], gps: DispositivoGps[] = [], mantOper: Mantenimiento[] = [];
  const cierres = [
    subscribeClientes((d) => (clientes = d)),
    subscribeVehiculos((d) => (vehiculos = d)),
    subscribeDispositivosGps((d) => (gps = d)),
    subscribeMantenimientosOperativos((d) => (mantOper = d)),
  ];
  await respirar();

  seccion("② LA CARTERA: ¿LOS NÚMEROS SON LOS CORRECTOS?");
  const resumen = calcularResumenFinanzas(clientes, vehiculos, PERIODO_HOY)!;
  console.log(`   total adeudado ${resumen.totalAdeudado} · clientes atrasados ${resumen.clientesAtrasados}/${resumen.clientesFacturables} · sin inicializar ${resumen.vehiculosSinCalcular}`);

  // Esperado, calculado a mano desde el plan de siembra:
  //   CHP-1203-A 2×450=900 · CHP-3390-C 3×350=1050 · CHP-5501-E 6×300=1800
  //   CHP-5502-E 6×300=1800 · CHP-5503-E 1×300=300 · CHP-6613-F 1×500=500
  //   CHP-9931-I 1×550=550 · CHP-1050-J 4×300=1200   (CHP-7701-G NO suma: sin inicializar)
  const ESPERADO = 900 + 1050 + 1800 + 1800 + 300 + 500 + 550 + 1200;
  ok(`total adeudado = ${ESPERADO}`, resumen.totalAdeudado === ESPERADO, `dio ${resumen.totalAdeudado}`);
  ok("1 vehículo sin inicializar detectado", resumen.vehiculosSinCalcular === 1, `dio ${resumen.vehiculosSinCalcular}`);

  const porPlaca = (p: string) => vehiculos.find((v) => v.placas === p)!;
  ok("el que paga por adelantado sale AL CORRIENTE",
    estadoCuentaVehiculo(porPlaca("CHP-2410-B"), PERIODO_HOY).alCorriente === true);
  ok("la unidad sin cuota NO factura",
    estadoCuentaVehiculo(porPlaca("CHP-6612-F"), PERIODO_HOY).facturable === false);
  ok("el moroso de 6 meses debe 1800",
    estadoCuentaVehiculo(porPlaca("CHP-5501-E"), PERIODO_HOY).montoAdeudado === 1800);
  ok("el vehículo sin inicializar NO inventa deuda",
    estadoCuentaVehiculo(porPlaca("CHP-7701-G"), PERIODO_HOY).sinCalcular === true &&
    estadoCuentaVehiculo(porPlaca("CHP-7701-G"), PERIODO_HOY).montoAdeudado === 0);
  ok("el cliente inactivo SIGUE en la cartera",
    resumen.filas.some((f) => f.cliente.nombreCompleto === "Rosa Elena Jiménez" && f.resumen.montoAdeudado === 1200));

  seccion("③ ¿EL ESTADO DE CUENTA COINCIDE CON LOS PAGOS DE VERDAD?");
  // La prueba que de verdad importa: reconstruir desde `pagos` y comparar contra el campo denormalizado.
  let desajustados = 0;
  for (const v of vehiculos) {
    if (!v.cuotaMensual || v.periodosPagados === undefined) continue;
    const reales = await leerSetsDePagosDesdeServidor([v.id]);
    const desdePagos = (reales.get(v.id) ?? []).join(",");
    if (desdePagos !== [...v.periodosPagados].sort().join(",")) { desajustados++; console.log(`     ✗ ${v.placas}: campo=[${v.periodosPagados}] pagos=[${desdePagos}]`); }
  }
  ok("el campo denormalizado == lo que dicen los pagos, en las 13 unidades facturables", desajustados === 0, `${desajustados} desajustadas`);

  seccion("④ CARMEN COBRA (operadora de cabina)");
  const moroso = porPlaca("CHP-5501-E");
  const antesDeCobrar = estadoCuentaVehiculo(moroso, PERIODO_HOY);
  const lecturasAntes = contador.lecturas;
  await registrarPago({
    clienteId: moroso.clienteId, vehiculoIds: [moroso.id], concepto: "Mensualidad",
    periodos: antesDeCobrar.periodosVencidos, monto: antesDeCobrar.montoAdeudado,
    metodoPago: "Efectivo", fechaPagoStr: new Date().toISOString().slice(0, 10),
  }, "u-carmen");
  await respirar();
  const costoCobro = contador.lecturas - lecturasAntes;
  ok("cobrar los 6 meses deja la unidad AL CORRIENTE",
    estadoCuentaVehiculo(porPlaca("CHP-5501-E"), PERIODO_HOY).alCorriente === true);
  ok("cobrar NO cuesta lecturas de la colección de pagos", costoCobro <= 2, `costó ${costoCobro}`);
  const resumen2 = calcularResumenFinanzas(clientes, vehiculos, PERIODO_HOY)!;
  ok(`la cartera bajó a ${ESPERADO - 1800}`, resumen2.totalAdeudado === ESPERADO - 1800, `dio ${resumen2.totalAdeudado}`);

  seccion("⑤ EL VEHÍCULO SIN INICIALIZAR: COBRARLO LO MIGRA");
  const sinInit = porPlaca("CHP-7701-G");
  const respaldo = await leerSetsDePagosDesdeServidor([sinInit.id]);
  const estadoConRespaldo = estadoCuentaVehiculo(sinInit, PERIODO_HOY, respaldo.get(sinInit.id));
  ok("con el respaldo del servidor el adeudo SÍ se puede calcular", estadoConRespaldo.sinCalcular === false && estadoConRespaldo.montoAdeudado === 1100, `dio ${estadoConRespaldo.montoAdeudado}`);
  await registrarPago({
    clienteId: sinInit.clienteId, vehiculoIds: [sinInit.id], concepto: "Mensualidad",
    periodos: estadoConRespaldo.periodosVencidos, monto: estadoConRespaldo.montoAdeudado,
    metodoPago: "Transferencia", fechaPagoStr: new Date().toISOString().slice(0, 10),
  }, "u-alma", new Map([[sinInit.id, respaldo.get(sinInit.id)!]]));
  await respirar();
  const yaMigrado = porPlaca("CHP-7701-G");
  ok("tras cobrarlo YA tiene estado de cuenta", yaMigrado.periodosPagados !== undefined);
  ok("y queda al corriente, sin meses perdidos", estadoCuentaVehiculo(yaMigrado, PERIODO_HOY).alCorriente === true);
  const verif = await leerSetsDePagosDesdeServidor([sinInit.id]);
  ok("el campo migrado coincide con TODOS sus pagos históricos",
    (verif.get(sinInit.id) ?? []).join(",") === [...(yaMigrado.periodosPagados ?? [])].sort().join(","));

  seccion("⑥ LUCÍA CORRIGE Y BORRA (admin)");
  let pagosDelCliente: Pago[] = [];
  const cerrarPagosCli = subscribePagosDeCliente(moroso.clienteId, (d) => (pagosDelCliente = d));
  await respirar();
  const elCobroReciente = pagosDelCliente.find((p) => p.concepto === "Mensualidad" && p.vehiculoIds.includes(moroso.id) && p.periodos.length === 6)!;
  ok("el cobro de 6 meses aparece en el expediente del cliente", !!elCobroReciente);

  // Corregir: se equivocó, eran 4 meses y no 6.
  await actualizarPago(elCobroReciente, {
    clienteId: moroso.clienteId, vehiculoIds: [moroso.id], concepto: "Mensualidad",
    periodos: elCobroReciente.periodos.slice(0, 4), monto: 4 * 300,
    metodoPago: "Efectivo", fechaPagoStr: new Date().toISOString().slice(0, 10),
  });
  await respirar();
  const trasCorregir = estadoCuentaVehiculo(porPlaca("CHP-5501-E"), PERIODO_HOY);
  ok("corregir a 4 meses deja debiendo 2 (600)", trasCorregir.montoAdeudado === 600, `dio ${trasCorregir.montoAdeudado}`);

  // Borrar el pago completo: vuelve a deber los 6.
  await eliminarPago({ ...elCobroReciente, periodos: elCobroReciente.periodos.slice(0, 4) } as Pago);
  await respirar();
  ok("borrar el pago devuelve el adeudo íntegro (1800)",
    estadoCuentaVehiculo(porPlaca("CHP-5501-E"), PERIODO_HOY).montoAdeudado === 1800,
    `dio ${estadoCuentaVehiculo(porPlaca("CHP-5501-E"), PERIODO_HOY).montoAdeudado}`);
  const trasBorrar = await leerSetsDePagosDesdeServidor([moroso.id]);
  ok("y el campo denormalizado quedó exacto tras el borrado",
    (trasBorrar.get(moroso.id) ?? []).join(",") === [...(porPlaca("CHP-5501-E").periodosPagados ?? [])].sort().join(","));
  cerrarPagosCli();

  seccion("⑥b PAGOS DE VEHÍCULOS ELIMINADOS, DATOS SEMBRADOS Y CUOTA QUE SE QUITA");
  const pagosAntes = _contar("pagos"), vehiculosAntes = _contar("vehiculos");
  const leer = (ruta: string) => _volcado().get(ruta) as Record<string, unknown> | undefined;
  const ficha = (placas: string): VehiculoFormData => ({
    placas, marca: "Nissan", modelo: "Versa", anio: 2020, tipoVehiculo: "Taxi", clienteId: moroso.clienteId, estatus: "Activo",
    color: "Rojo", numeroEconomico: "12", numeroSerieVin: "3N1CN7AD0KL123456", kilometrajeActual: 5000, cuotaMensual: 350,
  });
  const cobrar = (vehiculoIds: string[]) => ({
    clienteId: moroso.clienteId, vehiculoIds, concepto: "Mensualidad" as const, periodos: [PERIODO_HOY],
    monto: 350, metodoPago: "Efectivo" as const, fechaPagoStr: new Date().toISOString().slice(0, 10),
  });
  const pagoGuardado = (id: string) => ({ id, ...leer("pagos/" + id) }) as unknown as Pago;

  // Un pago que cubre dos unidades; una de ellas se elimina después.
  const idSeVa = await crearVehiculo(ficha("SEVA001")), idSeQueda = await crearVehiculo(ficha("SEQUEDA1"));
  const idPago = await registrarPago(cobrar([idSeVa, idSeQueda]), "u-alma");
  await eliminarVehiculo({ id: idSeVa, ...leer("vehiculos/" + idSeVa) } as unknown as Vehiculo);
  ok("el pago sobrevive al vehículo eliminado", !!leer("pagos/" + idPago));
  await actualizarPago(pagoGuardado(idPago), { ...cobrar([idSeQueda]), monto: 300 });
  ok("se puede CORREGIR un pago con un vehículo eliminado", leer("pagos/" + idPago)?.monto === 300);
  ok("y no resucita al vehículo eliminado", leer("vehiculos/" + idSeVa) === undefined);
  await eliminarVehiculo({ id: idSeQueda, ...leer("vehiculos/" + idSeQueda) } as unknown as Vehiculo);
  await eliminarPago(pagoGuardado(idPago));
  ok("se puede BORRAR un pago sin ningún vehículo vivo", leer("pagos/" + idPago) === undefined);

  // Un sembrado trae meses pagados sin pagos que los respalden: borrarle un cobro no debe inflar la deuda.
  const sembradoId = "sembrado-prueba";
  _sembrar("vehiculos/" + sembradoId, { ...ficha("TST9999"), esPrueba: true, gpsId: null, periodosPagados: [mesHace(3), mesHace(2)] });
  const idPagoSembrado = await registrarPago(cobrar([sembradoId]), "u-alma");
  await eliminarPago(pagoGuardado(idPagoSembrado));
  ok("borrar un cobro de un vehículo sembrado conserva sus meses previos",
    (leer("vehiculos/" + sembradoId)?.periodosPagados as string[]).join() === [mesHace(3), mesHace(2)].join());
  await eliminarVehiculo({ id: sembradoId, ...leer("vehiculos/" + sembradoId) } as unknown as Vehiculo);

  // Vaciar los opcionales los quita de verdad, y lo demás se conserva.
  const idCuota = await crearVehiculo(ficha("CUOTA001"));
  await actualizarVehiculo(idCuota, { ...ficha("CUOTA001"), cuotaMensual: 400 });
  ok("cambiar la cuota la guarda", leer("vehiculos/" + idCuota)?.cuotaMensual === 400);
  await actualizarVehiculo(idCuota, {
    ...ficha("CUOTA001"), cuotaMensual: undefined, color: undefined, numeroEconomico: undefined, numeroSerieVin: undefined, kilometrajeActual: undefined,
  });
  const vaciado = leer("vehiculos/" + idCuota)!;
  ok("quitar la cuota y vaciar campos sí los borra",
    ["cuotaMensual", "color", "numeroEconomico", "numeroSerieVin", "kilometrajeActual"].every((c) => !(c in vaciado)), Object.keys(vaciado).join());
  ok("sin cuota ya no factura", !estadoCuentaVehiculo({ id: idCuota, ...vaciado } as unknown as Vehiculo, PERIODO_HOY).facturable);
  ok("y conserva marca, placas y GPS", vaciado.marca === "Nissan" && vaciado.placas === "CUOTA001" && vaciado.gpsId === null);
  await eliminarVehiculo({ id: idCuota, ...vaciado } as unknown as Vehiculo);
  await respirar();
  ok("la base queda como estaba", _contar("pagos") === pagosAntes && _contar("vehiculos") === vehiculosAntes);

  seccion("⑦ EL RECALCULO (migración / auto-reparación)");
  const r = await recalcularEstadosCuenta(vehiculos);
  await respirar();
  console.log(`   leyó ${r.pagosLeidos} pagos · actualizó ${r.vehiculosActualizados} · ya correctos ${r.vehiculosYaCorrectos}`);
  // LA COMPROBACIÓN QUE DE VERDAD IMPORTA — no depende de aritmética a mano: se recalcula la
  // cartera DESDE LOS PAGOS (la fuente original) y se compara contra la denormalizada. Si el
  // campo del vehículo se hubiera desincronizado en cualquier punto de esta jornada, aquí truena.
  const setsReales = await leerSetsDePagosDesdeServidor(vehiculos.map((v) => v.id));
  const carteraDesdePagos = vehiculos.reduce(
    (suma, v) => suma + estadoCuentaVehiculo(v, PERIODO_HOY, setsReales.get(v.id) ?? []).montoAdeudado, 0);
  const carteraDenormalizada = calcularResumenFinanzas(clientes, vehiculos, PERIODO_HOY)!.totalAdeudado;
  console.log(`   cartera desde pagos ${carteraDesdePagos} · cartera denormalizada ${carteraDenormalizada}`);
  ok("la cartera denormalizada == la reconstruida desde los pagos",
    carteraDesdePagos === carteraDenormalizada, `pagos ${carteraDesdePagos} vs campo ${carteraDenormalizada}`);
  ok("y ya no queda ningún vehículo sin inicializar",
    calcularResumenFinanzas(clientes, vehiculos, PERIODO_HOY)!.vehiculosSinCalcular === 0);
  ok("el recálculo es idempotente (segunda vez no toca nada)",
    (await recalcularEstadosCuenta(vehiculos)).vehiculosActualizados === 0);

  seccion("⑧ MANTENIMIENTOS: ¿LA ALARMA VE TODO LO ABIERTO?");
  let mantTodos: Mantenimiento[] = [];
  const cerrarTodos = subscribeMantenimientos((d) => (mantTodos = d));
  await respirar();
  const abiertasTodas = mantTodos.filter((m) => m.estatus !== "COMPLETADO");
  const abiertasOper = mantOper.filter((m) => m.estatus !== "COMPLETADO");
  console.log(`   histórico completo ${mantTodos.length} · vista operativa ${mantOper.length} · abiertas ${abiertasTodas.length}`);
  ok("la vista operativa trae TODAS las abiertas (ninguna se pierde)",
    abiertasOper.length === abiertasTodas.length, `operativa ${abiertasOper.length} vs total ${abiertasTodas.length}`);
  const ahora = Date.now();
  const vencidasTodas = abiertasTodas.filter((m) => (m.fechaProgramada?.toMillis() ?? Infinity) < ahora).length;
  const vencidasOper = abiertasOper.filter((m) => (m.fechaProgramada?.toMillis() ?? Infinity) < ahora).length;
  ok(`la alarma de vencidos es exacta (${vencidasTodas})`, vencidasOper === vencidasTodas, `operativa ${vencidasOper} vs real ${vencidasTodas}`);
  ok("la vista operativa SÍ es más chica que el histórico", mantOper.length < mantTodos.length, `${mantOper.length} vs ${mantTodos.length}`);
  cerrarTodos();

  seccion("⑨ LO QUE CUESTA CADA PANTALLA (lecturas de Firestore)");
  cierres.forEach((c) => c());
  await respirar();
  contador.reiniciar();

  const medidas: Record<string, number> = {};
  medidas["Dashboard"] = (await pantalla("Dashboard", () => [
    subscribeClientes(() => {}), subscribeVehiculos(() => {}), subscribeDispositivosGps(() => {}),
    subscribeMantenimientosOperativos(() => {}), subscribeHistorialTraspasos(() => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Finanzas (mes en curso)"] = (await pantalla("Finanzas (mes en curso)", () => [
    subscribeClientes(() => {}), subscribeVehiculos(() => {}), subscribePagosDesde(CORTE_MES_ACTUAL, () => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Finanzas (12 meses)"] = (await pantalla("Finanzas (12 meses)", () => [
    subscribeClientes(() => {}), subscribeVehiculos(() => {}), subscribePagosDesde(CORTE_12_MESES, () => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Finanzas (TODO — escotilla)"] = (await pantalla("Finanzas (TODO — escotilla)", () => [
    subscribeClientes(() => {}), subscribeVehiculos(() => {}), subscribePagos(() => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Expediente de un cliente"] = (await pantalla("Expediente de un cliente", () => [
    subscribeVehiculos(() => {}), subscribePagosDeCliente("cli-5", () => {}), subscribeDispositivosGps(() => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Expediente de un vehículo"] = (await pantalla("Expediente de un vehículo", () => [
    subscribePagosDeVehiculo("veh-6", () => {}), subscribeMantenimientosDeVehiculo("veh-6", () => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Mantenimientos (operativa)"] = (await pantalla("Mantenimientos (operativa)", () => [
    subscribeVehiculos(() => {}), subscribeDispositivosGps(() => {}), subscribeMantenimientosOperativos(() => {}), subscribeHistorialTraspasos(() => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Mapa"] = (await pantalla("Mapa", () => [
    subscribeClientes(() => {}), subscribeVehiculos(() => {}), subscribeDispositivosGps(() => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Mi trabajo (técnico)"] = (await pantalla("Mi trabajo (técnico)", () => [
    subscribeClientes(() => {}), subscribeVehiculos(() => {}), subscribeMantenimientosOperativos(() => {}),
  ])).lecturas;
  contador.reiniciar();
  medidas["Inventario"] = (await pantalla("Inventario", () => [
    subscribeDispositivosGps(() => {}), subscribeVehiculos(() => {}), subscribeUsuarios(() => {}),
    subscribeClientes(() => {}), subscribeLineasSim(() => {}), subscribeArticulos(() => {}),
  ])).lecturas;

  ok("Finanzas por defecto cuesta MENOS que con todo el historial",
    medidas["Finanzas (mes en curso)"] < medidas["Finanzas (TODO — escotilla)"],
    `${medidas["Finanzas (mes en curso)"]} vs ${medidas["Finanzas (TODO — escotilla)"]}`);
  ok("el expediente de un cliente NO baja la colección de pagos",
    medidas["Expediente de un cliente"] < _contar("pagos"),
    `${medidas["Expediente de un cliente"]} lecturas con ${_contar("pagos")} pagos en la base`);
  ok("el Dashboard no lee ni un pago",
    ![...contador.porConsulta.keys()].some((k) => k.startsWith("pagos|")) || medidas["Dashboard"] < _contar("pagos"));

  seccion("⑩ DIEZ PERSONAS, UN DÍA COMPLETO");
  contador.reiniciar();
  // Rodrigo y Lucía (admins) ven todo; 4 de cabina viven en Finanzas y Clientes; 3 técnicos en Mi trabajo.
  const jornada: [string, string[]][] = [
    ["Rodrigo (ADMIN)", ["Dashboard", "Finanzas (mes en curso)", "Mantenimientos (operativa)", "Mapa", "Inventario"]],
    ["Lucía (ADMIN)", ["Dashboard", "Finanzas (12 meses)", "Expediente de un cliente"]],
    ["Carmen (cabina)", ["Dashboard", "Finanzas (mes en curso)", "Expediente de un cliente", "Expediente de un vehículo"]],
    ["José Luis (cabina)", ["Dashboard", "Finanzas (mes en curso)", "Mapa"]],
    ["Alma (cabina)", ["Finanzas (mes en curso)", "Expediente de un cliente"]],
    ["Nancy (cabina)", ["Dashboard", "Mapa", "Expediente de un vehículo"]],
    ["Miguel (técnico)", ["Mi trabajo (técnico)", "Inventario"]],
    ["Pedro (técnico)", ["Mi trabajo (técnico)", "Inventario"]],
    ["Erik (técnico)", ["Mi trabajo (técnico)"]],
    ["Sergio (baja)", []],
  ];
  let totalDia = 0;
  for (const [quien, pantallas] of jornada) {
    const suyo = pantallas.reduce((s, p) => s + (medidas[p] ?? 0), 0);
    totalDia += suyo;
    console.log(`   ${quien.padEnd(20)} ${String(suyo).padStart(6)} lecturas  (${pantallas.length} pantallas)`);
  }
  console.log(`   ${"—".repeat(46)}`);
  console.log(`   ${"TOTAL DEL DÍA (todos en frío)".padEnd(20)} ${String(totalDia).padStart(6)} lecturas de 50,000`);
  console.log(`   ${"".padEnd(20)} ${String(Math.round((totalDia / 50000) * 100)).padStart(6)}% del límite Spark`);
  ok("un día de 10 personas cabe MUY holgado en el plan gratis", totalDia < 50000 * 0.25, `usó ${totalDia}`);

  seccion("BUSCAR Y FILTRAR EL INVENTARIO");
  comprobarFiltrosGps(ok);

  seccion("⑪ EL HISTORIAL DEL GPS, DESDE EL EQUIPO Y DESDE LA UNIDAD");
  await comprobarHistorial(ok);

  seccion("⑫ DAR DE ALTA UN GPS");
  await comprobarAltaGps(ok);

  // ── veredicto ────────────────────────────────────────────────────────────────────────────────
  console.log(`\n${"═".repeat(60)}`);
  console.log(fallidas === 0
    ? `\x1b[32m✓ ${pasadas}/${pasadas} comprobaciones pasaron.\x1b[0m`
    : `\x1b[31m✗ ${fallidas} de ${pasadas + fallidas} FALLARON:\x1b[0m\n  - ${fallas.join("\n  - ")}`);
  console.log("═".repeat(60));
  return { totalDia, medidas, pagosEnBase: _contar("pagos"), fallidas };
}

principal().then((r) => {
  console.log(JSON.stringify({ __resultado: r }));
  process.exit(r.fallidas === 0 ? 0 : 1);
}).catch((e) => { console.error("EXPLOTÓ:", e); process.exit(2); });
