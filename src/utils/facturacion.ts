import type { Cliente, Pago, Vehiculo } from "@/types";

/**
 * Lógica de facturación/atrasos del módulo de Finanzas — todo puramente derivado a partir de
 * clientes/vehiculos/pagos ya cargados, sin llamar Date.now()/new Date() internamente (por eso
 * varias funciones reciben `periodoHoy` ya calculado). Igual que `horaCorte` en Dashboard.tsx: el
 * "ahora" se captura en un efecto/callback y se guarda en estado, nunca directamente dentro de un
 * useMemo — así estas funciones se pueden usar libremente dentro de useMemo sin romper la regla de
 * pureza del render (oxlint react/purity).
 */

/** "YYYY-MM" a partir de un Date, en hora local. */
export function periodoDeFecha(fecha: Date): string {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}`;
}

/** Todos los períodos "YYYY-MM" desde `inicio` hasta `fin`, ambos incluidos (orden ascendente). Si inicio > fin, regresa []. */
export function mesesEntre(inicio: string, fin: string): string[] {
  if (inicio > fin) return [];
  const [anioIni, mesIni] = inicio.split("-").map(Number);
  const [anioFin, mesFin] = fin.split("-").map(Number);
  const periodos: string[] = [];
  let anio = anioIni;
  let mes = mesIni;
  while (anio < anioFin || (anio === anioFin && mes <= mesFin)) {
    periodos.push(`${anio}-${String(mes).padStart(2, "0")}`);
    mes += 1;
    if (mes > 12) {
      mes = 1;
      anio += 1;
    }
  }
  return periodos;
}

/** Etiqueta legible de un período "YYYY-MM", ej. "ago 2026". */
export function etiquetaPeriodo(periodo: string): string {
  const [anio, mes] = periodo.split("-").map(Number);
  return new Date(anio, mes - 1, 1).toLocaleDateString("es-MX", { month: "short", year: "numeric" });
}

export interface EstadoCuentaVehiculo {
  vehiculoId: string;
  /** false si el vehículo no tiene cuota configurada — no genera atrasos, no aparece en Finanzas. */
  facturable: boolean;
  cuotaMensual: number;
  periodoInicio: string | null;
  periodosVencidos: string[];
  periodosPagados: string[];
  mesesAtrasados: number;
  montoAdeudado: number;
  alCorriente: boolean;
}

/**
 * Calcula el estado de cuenta de un vehículo comparando los meses que debería tener pagados —
 * desde `fechaInicioCobro` (o `fechaCreacion` si no se definió) hasta `periodoHoy` — contra los
 * períodos que sí tienen un pago tipo "Mensualidad" registrado. `pagosDelVehiculo` debe venir ya
 * filtrado a los pagos de ESTE vehículo (ver `calcularResumenFinanzas` para cómo se agrupa).
 */
export function estadoCuentaVehiculo(vehiculo: Vehiculo, pagosDelVehiculo: Pago[], periodoHoy: string): EstadoCuentaVehiculo {
  const cuotaMensual = vehiculo.cuotaMensual ?? 0;
  if (cuotaMensual <= 0) {
    return {
      vehiculoId: vehiculo.id,
      facturable: false,
      cuotaMensual: 0,
      periodoInicio: null,
      periodosVencidos: [],
      periodosPagados: [],
      mesesAtrasados: 0,
      montoAdeudado: 0,
      alCorriente: true,
    };
  }

  const inicioRef = vehiculo.fechaInicioCobro ?? vehiculo.fechaCreacion;
  if (!inicioRef) {
    // fechaCreacion puede llegar null por una fracción de segundo justo después de crear el
    // vehículo (serverTimestamp() todavía sin confirmar por el servidor) — se resuelve solo en
    // el siguiente snapshot, así que aquí solo evitamos que truene mientras tanto.
    return {
      vehiculoId: vehiculo.id,
      facturable: true,
      cuotaMensual,
      periodoInicio: null,
      periodosVencidos: [],
      periodosPagados: [],
      mesesAtrasados: 0,
      montoAdeudado: 0,
      alCorriente: true,
    };
  }
  const periodoInicio = periodoDeFecha(inicioRef.toDate());
  const periodosEsperados = mesesEntre(periodoInicio, periodoHoy);
  const periodosPagadosSet = new Set(pagosDelVehiculo.flatMap((p) => (p.concepto === "Mensualidad" ? p.periodos : [])));
  const periodosVencidos = periodosEsperados.filter((p) => !periodosPagadosSet.has(p));

  return {
    vehiculoId: vehiculo.id,
    facturable: true,
    cuotaMensual,
    periodoInicio,
    periodosVencidos,
    periodosPagados: periodosEsperados.filter((p) => periodosPagadosSet.has(p)),
    mesesAtrasados: periodosVencidos.length,
    montoAdeudado: periodosVencidos.length * cuotaMensual,
    alCorriente: periodosVencidos.length === 0,
  };
}

export interface EstadoCuentaCliente {
  clienteId: string;
  vehiculosFacturables: number;
  montoAdeudado: number;
  mesesAtrasoMax: number;
  alCorriente: boolean;
}

/** Agrega los estados de cuenta de los vehículos de un cliente (los no facturables no cuentan). */
export function estadoCuentaCliente(clienteId: string, estadosVehiculos: EstadoCuentaVehiculo[]): EstadoCuentaCliente {
  const facturables = estadosVehiculos.filter((e) => e.facturable);
  return {
    clienteId,
    vehiculosFacturables: facturables.length,
    montoAdeudado: facturables.reduce((sum, e) => sum + e.montoAdeudado, 0),
    mesesAtrasoMax: facturables.reduce((max, e) => Math.max(max, e.mesesAtrasados), 0),
    alCorriente: facturables.every((e) => e.alCorriente),
  };
}

export interface FilaEstadoCuenta {
  cliente: Cliente;
  resumen: EstadoCuentaCliente;
  vehiculos: { vehiculo: Vehiculo; estado: EstadoCuentaVehiculo }[];
}

export interface ResumenFinanzas {
  totalAdeudado: number;
  clientesAtrasados: number;
  clientesFacturables: number;
  /** Un renglón por cliente con al menos un vehículo facturable — los que no facturan nada no aparecen. */
  filas: FilaEstadoCuenta[];
}

/**
 * Punto de entrada único para "quién debe qué" — lo usan tanto el Dashboard (KPI de cartera
 * vencida) como el módulo de Finanzas (tabla de estado de cuenta), para no mantener la misma
 * lógica de agrupación cliente→vehículos→pagos en dos lados.
 */
export function calcularResumenFinanzas(clientes: Cliente[], vehiculos: Vehiculo[], pagos: Pago[], periodoHoy: string): ResumenFinanzas {
  const pagosPorVehiculoId = new Map<string, Pago[]>();
  pagos.forEach((p) => p.vehiculoIds.forEach((vId) => pagosPorVehiculoId.set(vId, [...(pagosPorVehiculoId.get(vId) ?? []), p])));

  const estadosPorVehiculo = new Map<string, EstadoCuentaVehiculo>();
  vehiculos.forEach((v) => estadosPorVehiculo.set(v.id, estadoCuentaVehiculo(v, pagosPorVehiculoId.get(v.id) ?? [], periodoHoy)));

  const vehiculosPorClienteId = new Map<string, Vehiculo[]>();
  vehiculos.forEach((v) => vehiculosPorClienteId.set(v.clienteId, [...(vehiculosPorClienteId.get(v.clienteId) ?? []), v]));

  const filas: FilaEstadoCuenta[] = clientes
    .map((cliente) => {
      const vehiculosConEstado = (vehiculosPorClienteId.get(cliente.id) ?? [])
        .map((vehiculo) => {
          const estado = estadosPorVehiculo.get(vehiculo.id);
          return estado ? { vehiculo, estado } : null;
        })
        .filter((v): v is { vehiculo: Vehiculo; estado: EstadoCuentaVehiculo } => !!v);
      const resumen = estadoCuentaCliente(
        cliente.id,
        vehiculosConEstado.map((v) => v.estado),
      );
      return { cliente, resumen, vehiculos: vehiculosConEstado };
    })
    .filter((fila) => fila.resumen.vehiculosFacturables > 0);

  return {
    totalAdeudado: filas.reduce((sum, f) => sum + f.resumen.montoAdeudado, 0),
    clientesAtrasados: filas.filter((f) => !f.resumen.alCorriente).length,
    clientesFacturables: filas.length,
    filas,
  };
}
