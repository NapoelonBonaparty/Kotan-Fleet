import type { Cliente, Vehiculo } from "@/types";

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
  /**
   * true = este vehículo factura pero su `periodosPagados` todavía no se inicializa (paso 53).
   * En este estado los montos van en CERO y las pantallas muestran «—» con el botón de
   * inicializar — la regla es no enseñar jamás una cifra de dinero inventada.
   */
  sinCalcular: boolean;
}

/**
 * Calcula el estado de cuenta de un vehículo comparando los meses que debería tener pagados —
 * desde `fechaInicioCobro` (o `fechaCreacion` si no se definió) hasta `periodoHoy` — contra los
 * meses que YA están pagados.
 *
 * DE DÓNDE SALEN LOS MESES PAGADOS (paso 53): del propio vehículo (`vehiculo.periodosPagados`),
 * que pagoService mantiene al día en el mismo lote atómico que escribe cada pago. Antes venían de
 * recorrer la colección `pagos` completa — miles de lecturas de Firestore en cada apertura de
 * Finanzas o Dashboard. Ahora la cartera vencida se calcula con CERO lecturas extra: los
 * vehículos ya estaban suscritos.
 *
 * `periodosPagadosOverride` existe para un solo caso: el formulario de pago editando un pago
 * existente necesita el estado de cuenta COMO SI ese pago no existiera (para re-ofrecer sus
 * meses). El que llama arma el set ajustado y lo pasa aquí.
 */
export function estadoCuentaVehiculo(vehiculo: Vehiculo, periodoHoy: string, periodosPagadosOverride?: string[]): EstadoCuentaVehiculo {
  const cuotaMensual = vehiculo.cuotaMensual ?? 0;
  const base = {
    vehiculoId: vehiculo.id,
    cuotaMensual,
    periodoInicio: null as string | null,
    periodosVencidos: [] as string[],
    periodosPagados: [] as string[],
    mesesAtrasados: 0,
    montoAdeudado: 0,
    alCorriente: true,
    sinCalcular: false,
  };
  if (cuotaMensual <= 0) return { ...base, facturable: false, cuotaMensual: 0 };

  const pagados = periodosPagadosOverride ?? vehiculo.periodosPagados;
  // Facturable pero sin inicializar: se declara en vez de inventar. Ver `sinCalcular` arriba.
  if (pagados === undefined) return { ...base, facturable: true, sinCalcular: true };

  const inicioRef = vehiculo.fechaInicioCobro ?? vehiculo.fechaCreacion;
  if (!inicioRef) {
    // fechaCreacion puede llegar null por una fracción de segundo justo después de crear el
    // vehículo (serverTimestamp() todavía sin confirmar por el servidor) — se resuelve solo en
    // el siguiente snapshot, así que aquí solo evitamos que truene mientras tanto.
    return { ...base, facturable: true };
  }
  const periodoInicio = periodoDeFecha(inicioRef.toDate());
  const periodosEsperados = mesesEntre(periodoInicio, periodoHoy);
  const periodosPagadosSet = new Set(pagados);
  const periodosVencidos = periodosEsperados.filter((p) => !periodosPagadosSet.has(p));

  return {
    ...base,
    facturable: true,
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
  /** De los facturables, cuántos siguen sin inicializar (paso 53) — si > 0, el monto del cliente está incompleto. */
  vehiculosSinCalcular: number;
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
    vehiculosSinCalcular: facturables.filter((e) => e.sinCalcular).length,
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
  /** Cuántos vehículos facturables siguen sin inicializar su estado de cuenta (paso 53). Si es
   *  mayor a cero, `totalAdeudado` está incompleto y las pantallas deben mostrar «—» + botón. */
  vehiculosSinCalcular: number;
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
export function calcularResumenFinanzas(clientes: Cliente[], vehiculos: Vehiculo[], periodoHoy: string): ResumenFinanzas {
  const estadosPorVehiculo = new Map<string, EstadoCuentaVehiculo>();
  vehiculos.forEach((v) => estadosPorVehiculo.set(v.id, estadoCuentaVehiculo(v, periodoHoy)));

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
    vehiculosSinCalcular: [...estadosPorVehiculo.values()].filter((e) => e.sinCalcular).length,
    totalAdeudado: filas.reduce((sum, f) => sum + f.resumen.montoAdeudado, 0),
    clientesAtrasados: filas.filter((f) => !f.resumen.alCorriente).length,
    clientesFacturables: filas.length,
    filas,
  };
}
