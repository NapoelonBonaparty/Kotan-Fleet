import { IdCard, ImagePlus, Radio } from "lucide-react";

import type { GrupoEvidencia } from "@/modules/clients/EvidenciasSection";

/**
 * Los grupos de fotos de un vehículo, en UN solo lugar.
 *
 * POR QUÉ: estaban definidos dos veces —en el alta y en el expediente— y no coincidían. El alta solo
 * ofrecía «Placa» y «Fotos del vehículo»; el expediente ofrecía además «Instalación de GPS», que es
 * justo la evidencia que sube el instalador cuando termina un trabajo. O sea que la foto más
 * importante del oficio no se podía subir desde donde se registra la unidad. Con una sola definición
 * eso no vuelve a pasar, y las etiquetas dicen lo mismo en las dos pantallas.
 */
export const GRUPOS_EVIDENCIAS_VEHICULO: GrupoEvidencia[] = [
  { tipo: "Vehiculo", etiqueta: "Fotos de la unidad", icono: ImagePlus },
  { tipo: "Placa", etiqueta: "Placas / matrícula", icono: IdCard },
  { tipo: "Trabajo", etiqueta: "Evidencia de la instalación", icono: Radio },
];
