import type { EstadoCuentaVehiculo } from "@/utils/facturacion";
import type { UnidadExpediente } from "./useExpedienteCliente";

const mesCorto = (periodo: string) => {
  const [anio, mes] = periodo.split("-").map(Number);
  return new Date(anio, mes - 1, 1).toLocaleDateString("es-MX", { month: "short" }).replace(".", "");
};

/** «debe nov y dic» · «debe 6 meses». Los nombres solo cuando son pocos: seis meses ya no se leen. */
export function textoDebe(cuenta: EstadoCuentaVehiculo): string | null {
  if (cuenta.alCorriente || cuenta.sinCalcular) return null;
  const meses = cuenta.periodosVencidos;
  return meses.length <= 2 ? `debe ${meses.map(mesCorto).join(" y ")}` : `debe ${meses.length} meses`;
}

/** El renglón debajo del monto: quién debe, si es una; cuántas, si son varias. */
export function resumenAdeudo(unidades: UnidadExpediente[]): string {
  const deudoras = unidades.filter((u) => textoDebe(u.cuenta));
  if (deudoras.length === 1) return `${deudoras[0].vehiculo.placas} ${textoDebe(deudoras[0].cuenta)}`;
  const peor = Math.max(...deudoras.map((u) => u.cuenta.mesesAtrasados));
  return `${deudoras.length} unidades deben, hasta ${peor} ${peor === 1 ? "mes" : "meses"}`;
}
