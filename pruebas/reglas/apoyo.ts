import { readFileSync } from "node:fs";

import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, writeBatch, type Firestore } from "firebase/firestore";

/** Las seis personas que pueden tocar la puerta de la base. Las tres últimas son el equipo activo. */
export const PERSONAS = ["sin sesión", "sin perfil", "dado de baja", "técnico", "cabina", "admin"] as const;
export type Persona = (typeof PERSONAS)[number];

export const NADIE: Persona[] = [];
export const SOLO_ADMIN: Persona[] = ["admin"];
export const OFICINA: Persona[] = ["cabina", "admin"];
export const EQUIPO: Persona[] = ["técnico", "cabina", "admin"];

const PERFILES: Partial<Record<Persona, { rol: string; activo: boolean }>> = {
  // Con rol de ADMIN a propósito: lo único que lo detiene es estar dado de baja
  "dado de baja": { rol: "ADMIN", activo: false },
  "técnico": { rol: "TECNICO", activo: true },
  cabina: { rol: "OPERADOR_CABINA", activo: true },
  admin: { rol: "ADMIN", activo: true },
};

export const uidDe = (p: Persona) => `u-${PERSONAS.indexOf(p)}`;

let entorno: RulesTestEnvironment;

export async function prender() {
  const direccion = process.env.FIRESTORE_EMULATOR_HOST;
  if (!direccion) throw new Error("Falta el emulador. Corra «npm run pruebas:reglas», no «vitest» solo.");
  const [host, puerto] = direccion.split(":");
  // «demo-» hace imposible que esto llegue a la base real
  entorno = await initializeTestEnvironment({
    projectId: "demo-kotan",
    firestore: { host, port: Number(puerto), rules: readFileSync("firestore.rules", "utf8") },
  });
  await entorno.clearFirestore();
}

export const apagar = () => entorno?.cleanup();

/** Escribe sin pasar por las reglas: sirve para preparar el escenario, no para probarlo. */
export async function sembrar(documentos: Record<string, object>) {
  await entorno.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore() as unknown as Firestore;
    const lote = writeBatch(db);
    for (const [ruta, datos] of Object.entries(documentos)) lote.set(doc(db, ruta), datos);
    await lote.commit();
  });
}

/** Deja a las personas como al principio, por si la prueba anterior logró cambiarle algo a alguna. */
export const reponerPersonas = () => sembrar(Object.fromEntries(
  Object.entries(PERFILES).map(([persona, perfil]) =>
    [`usuarios/${uidDe(persona as Persona)}`, { nombre: persona, correo: "prueba@example.com", ...perfil }]),
));

export function baseDe(persona: Persona): Firestore {
  const contexto = persona === "sin sesión" ? entorno.unauthenticatedContext() : entorno.authenticatedContext(uidDe(persona));
  return contexto.firestore() as unknown as Firestore;
}

/** true si las reglas lo dejaron, false si lo negaron. Cualquier otro error truena: no se confunde con un «no». */
export async function deja(intento: Promise<unknown>): Promise<boolean> {
  try {
    await intento;
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === "permission-denied") return false;
    throw error;
  }
}
