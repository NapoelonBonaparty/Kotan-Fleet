/** Firebase Auth falso: sesión que se cambia desde el banco para simular a cada persona. */
type Usuario = { uid: string; email: string } | null;
let actual: Usuario = null;
const oyentes = new Set<(u: Usuario) => void>();

export function _entrarComo(uid: string, email: string) {
  actual = { uid, email };
  oyentes.forEach((o) => o(actual));
}
export function _salir() { actual = null; oyentes.forEach((o) => o(null)); }

export const getAuth = () => ({ get currentUser() { return actual; } });
export function onAuthStateChanged(_a: unknown, cb: (u: Usuario) => void) {
  oyentes.add(cb);
  queueMicrotask(() => cb(actual));
  return () => oyentes.delete(cb);
}
/** Para probar el login (paso 64): estas contraseñas fallan como fallaría Firebase Auth de verdad
 *  (con `code`, que es lo que lee `describirError` en Login.tsx). Cualquier otra entra. */
const FALLOS: Record<string, string> = {
  incorrecta: "auth/invalid-credential",
  bloqueada: "auth/too-many-requests",
  sinred: "auth/network-request-failed",
};
export async function signInWithEmailAndPassword(_a: unknown, correo: string, password = "") {
  const codigo = FALLOS[password];
  if (codigo) throw Object.assign(new Error(`Firebase: Error (${codigo}).`), { code: codigo });
  const uid = "u-" + correo.split("@")[0];
  _entrarComo(uid, correo);
  return { user: actual };
}
export async function signOut() { _salir(); }
export async function createUserWithEmailAndPassword(_a: unknown, correo: string) {
  return { user: { uid: "u-nuevo-" + Date.now(), email: correo } };
}
export async function sendPasswordResetEmail() {}
export const connectAuthEmulator = () => {};
