/** Reemplazo de src/lib/firebase.ts en el banco: misma forma, sin red. */
export const db = { __falso: true };
export const auth = { currentUser: null };
export const storage = { __falso: true };
export const firebaseConfig = { projectId: "banco-kotan" };
export default { name: "banco" };
export function esPermisoDenegado(error: unknown): boolean {
  return (error as { code?: string })?.code === "permission-denied";
}

// firebase/app también entra por aquí en el banco (usuarioService crea una app secundaria para
// dar de alta usuarios sin tumbar la sesión del admin).
export const initializeApp = (_c?: unknown, _n?: string) => ({ name: _n ?? "banco" });
export const deleteApp = async () => {};
export const getApp = () => ({ name: "banco" });
export const getApps = () => [{ name: "banco" }];
