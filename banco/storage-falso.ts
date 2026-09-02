/** Firebase Storage falso: guarda en memoria y devuelve una URL de datos. */
const archivos = new Map<string, string>();
export const getStorage = () => ({ __falso: true });
export const ref = (_s: unknown, ruta: string) => ({ fullPath: ruta });
export async function uploadBytes(r: { fullPath: string }, _datos: unknown) {
  archivos.set(r.fullPath, "data:image/png;base64,iVBORw0KGgo=");
  return { ref: r };
}
export const uploadString = uploadBytes;
export async function getDownloadURL(r: { fullPath: string }) {
  return archivos.get(r.fullPath) ?? "data:image/png;base64,iVBORw0KGgo=";
}
export async function deleteObject() {}
export const connectStorageEmulator = () => {};
