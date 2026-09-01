import { doc, getDoc, setDoc } from "firebase/firestore";

import { COLLECTIONS } from "@/lib/collections";
import { db } from "@/lib/firebase";
import {
  MAX_PLANTILLAS,
  PLANTILLAS_DE_FABRICA,
  type PlantillaMensaje,
} from "@/types/plantillaMensaje";

/**
 * Las plantillas de WhatsApp viven en UN solo documento: `configuracion/plantillas_whatsapp`.
 * Una lectura al abrir el diálogo, una escritura al guardar — no hace falta colección ni
 * suscripción para media docena de textos que cambian una vez al mes.
 */
const DOC_ID = "plantillas_whatsapp";

function ref() {
  return doc(db, COLLECTIONS.CONFIGURACION, DOC_ID);
}

/** Deja solo plantillas bien formadas; si no sobrevive ninguna, no hay documento que valga. */
function sanear(crudas: unknown): PlantillaMensaje[] {
  if (!Array.isArray(crudas)) return [];
  return crudas
    .filter(
      (p): p is PlantillaMensaje =>
        !!p &&
        typeof (p as PlantillaMensaje).id === "string" &&
        typeof (p as PlantillaMensaje).titulo === "string" &&
        typeof (p as PlantillaMensaje).cuerpo === "string" &&
        (p as PlantillaMensaje).titulo.trim() !== "" &&
        (p as PlantillaMensaje).cuerpo.trim() !== "",
    )
    .slice(0, MAX_PLANTILLAS);
}

/**
 * Las plantillas vigentes: las guardadas por el equipo o, si no hay documento (o no se pudo
 * leer), las tres de fábrica. Este camino NUNCA lanza: el botón de WhatsApp tiene que servir
 * aunque las reglas de la colección de configuración no estén publicadas todavía.
 */
export async function obtenerPlantillasMensaje(): Promise<{ plantillas: PlantillaMensaje[]; deFabrica: boolean }> {
  try {
    const snap = await getDoc(ref());
    const guardadas = snap.exists() ? sanear((snap.data() as { plantillas?: unknown }).plantillas) : [];
    if (guardadas.length > 0) return { plantillas: guardadas, deFabrica: false };
  } catch (error) {
    console.error("No se pudieron leer las plantillas guardadas; se usan las de fábrica.", error);
  }
  return { plantillas: PLANTILLAS_DE_FABRICA, deFabrica: true };
}

/** Guarda la lista completa (reemplaza). Aquí SÍ se lanza el error, para que el editor lo diga. */
export async function guardarPlantillasMensaje(plantillas: PlantillaMensaje[]): Promise<void> {
  const limpias = sanear(plantillas).map((p) => ({
    id: p.id,
    titulo: p.titulo.trim(),
    cuerpo: p.cuerpo.trim(),
  }));
  if (limpias.length === 0) throw new Error("Debe quedar al menos una plantilla con título y mensaje.");
  await setDoc(ref(), { plantillas: limpias });
}
