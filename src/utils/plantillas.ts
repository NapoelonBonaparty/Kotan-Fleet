import type { Cliente, Vehiculo } from "@/types";

/** Rellena los marcadores y deja el texto presentable aunque falte algún dato. */
export function rellenarPlantilla(cuerpo: string, cliente: Cliente, vehiculo?: Vehiculo | null): string {
  const valores: Record<string, string> = {
    "{nombre}": cliente.nombreCompleto ?? "",
    "{empresa}": cliente.empresaRazonSocial ?? "",
    "{vehiculo}": vehiculo ? `${vehiculo.marca} ${vehiculo.modelo}`.trim() : "",
    "{placas}": vehiculo?.placas ?? "",
    "{marca}": vehiculo?.marca ?? "",
    "{modelo}": vehiculo?.modelo ?? "",
    "{anio}": vehiculo?.anio ? String(vehiculo.anio) : "",
  };
  let texto = cuerpo;
  for (const [marcador, valor] of Object.entries(valores)) texto = texto.split(marcador).join(valor);
  return texto
    .replace(/\(\s*placas\s*\)/gi, "") // «(placas )» huérfano cuando no hay unidad
    .replace(/\(\s*\)/g, "") // paréntesis que quedaron vacíos
    .replace(/[ \t]{2,}/g, " ") // dobles espacios de los marcadores vacíos
    .replace(/ +([,.;:!?])/g, "$1")
    .trim();
}
