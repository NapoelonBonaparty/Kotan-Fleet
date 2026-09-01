/**
 * Plantillas de mensajes de WhatsApp (paso 43).
 *
 * Los marcadores se escriben entre llaves y se rellenan con los datos del cliente y de la unidad
 * al momento de abrir el mensaje: {nombre}, {empresa}, {vehiculo}, {placas}, {marca}, {modelo},
 * {anio}. Un marcador sin dato se borra (y no deja doble espacio).
 *
 * Las tres de fábrica viven AQUÍ, en código: así el botón funciona aunque el documento de
 * configuración no exista todavía (o las reglas no estén publicadas). Al editarlas se guardan en
 * `configuracion/plantillas_whatsapp` y esas pasan a mandar para todo el equipo.
 */

export interface PlantillaMensaje {
  id: string;
  /** Cómo se llama el botón («Recordatorio de pago»). */
  titulo: string;
  /** El mensaje, con marcadores {asi}. */
  cuerpo: string;
}

/** Los marcadores que el relleno entiende, para enseñarlos en el editor. */
export const MARCADORES_PLANTILLA = [
  "{nombre}",
  "{empresa}",
  "{vehiculo}",
  "{placas}",
  "{marca}",
  "{modelo}",
  "{anio}",
] as const;

export const PLANTILLAS_DE_FABRICA: PlantillaMensaje[] = [
  {
    id: "pago",
    titulo: "Recordatorio de pago",
    cuerpo:
      "Buenas tardes {nombre}, le saludamos de KOTAN Seguridad Digital. " +
      "Le recordamos el pago del servicio de rastreo de su unidad {vehiculo} (placas {placas}). " +
      "¿Le compartimos los datos para realizarlo?",
  },
  {
    id: "aviso",
    titulo: "Aviso de su unidad",
    cuerpo:
      "Buenas tardes {nombre}, le escribimos de KOTAN Seguridad Digital sobre su unidad " +
      "{vehiculo} con placas {placas}. ¿Tiene un momento para que le comentemos un detalle que detectamos?",
  },
  {
    id: "servicio",
    titulo: "Coordinar servicio",
    cuerpo:
      "Buenas tardes {nombre}, le saludamos de KOTAN Seguridad Digital. " +
      "Queremos coordinar el servicio de su unidad {vehiculo} (placas {placas}). " +
      "¿Qué día y horario le acomodan?",
  },
];

/** Tope de plantillas guardadas: suficientes para el negocio, imposible desbordar el documento. */
export const MAX_PLANTILLAS = 6;
