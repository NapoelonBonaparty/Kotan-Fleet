/**
 * Arranque del banco en el navegador: siembra la base falsa y deja una sesión abierta ANTES de
 * que monte React, para que la app se comporte como si alguien ya hubiera entrado.
 * `window.__banco` permite cambiar de persona sin recargar.
 */
import { sembrarTodo } from "./siembra";
import { contador, _limpiar } from "./firestore-falso";
import { _entrarComo, _salir } from "./auth-falso";
import { USUARIOS } from "./siembra";

_limpiar();
const sembrado = sembrarTodo();

const guardado = sessionStorage.getItem("banco-uid") ?? "u-rodrigo";
const quien = USUARIOS.find((u) => u.uid === guardado) ?? USUARIOS[0];
// «nadie» = base sembrada pero SIN sesión abierta, para probar la pantalla de login (paso 64).
if (guardado !== "nadie") _entrarComo(quien.uid, quien.correo);

(window as unknown as Record<string, unknown>).__banco = {
  sembrado,
  usuarios: USUARIOS,
  contador,
  entrarComo(uid: string) {
    sessionStorage.setItem("banco-uid", uid);
    location.reload();
  },
  salir: _salir,
  lecturas: () => contador.lecturas,
  reiniciarContador: () => contador.reiniciar(),
};
console.log("[BANCO] sembrado", sembrado, "· sesión:", quien.nombre, `(${quien.rol})`);
