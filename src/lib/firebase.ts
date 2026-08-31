import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// Los valores reales viven en ".env" (ver ".env.example") y NUNCA se suben al repositorio.
// En el build de GitHub Pages llegan desde los "secrets" del repositorio (ver
// .github/workflows/deploy.yml). NO hay valores de respaldo escritos aquí a propósito: antes sí
// los había, y eso significaba que (a) las credenciales quedaban dentro del bundle publicado, y
// (b) el aviso de "faltan variables" de abajo era inalcanzable, porque el respaldo hacía que
// nunca faltaran. Si algún día la app arranca sin .env, es mejor que falle ruidosamente aquí que
// que funcione en silencio con credenciales quemadas en el código.
//
// Se exporta (no solo se usa aquí abajo) porque usuarioService.ts la reutiliza para inicializar
// una app secundaria de Firebase al dar de alta un usuario nuevo — createUserWithEmailAndPassword
// firma automáticamente como el usuario recién creado en la instancia de Auth que se le pase, así
// que si se usara la app principal (esta), el Admin que está dando de alta quedaría deslogueado a
// media operación. Ver el comentario en crearUsuarioCompleto() para el detalle completo.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  // Ahora sí alcanzable (antes los valores de respaldo lo volvían imposible). Se avisa en
  // consola en cualquier entorno, no solo en desarrollo: si esto pasa en el sitio publicado,
  // significa que faltan los "secrets" del repositorio y hay que revisarlos en GitHub →
  // Settings → Secrets and variables → Actions.
  console.error(
    "[KOTAN Fleet] Faltan las variables VITE_FIREBASE_* — en local: copia .env.example a .env y llena tus credenciales. " +
      "En el sitio publicado: revisa los secrets del repositorio en GitHub (Settings → Secrets and variables → Actions).",
  );
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
// ignoreUndefinedProperties: en TODA la app, cuando un campo opcional viene vacío se arma como
// `campo: valorOTrim() || undefined` (ver ClientFormDialog, vehiculoService, pagoService,
// mantenimientoService, evidenciaService) — la intención siempre fue "omite este campo si no hay
// valor". Sin esta opción, el SDK de Firestore lanza "Unsupported field value: undefined" en
// cuanto CUALQUIERA de esos campos llega vacío, y como initializeFirestore() se creó DESPUÉS de
// que ese patrón ya estaba esparcido por el código, nadie lo notó hasta que falló en producción.
// Con esta opción, Firestore simplemente omite esos campos del documento — el comportamiento que
// el código ya asumía. Ver PROJECT_SPEC.md para el detalle completo de este bug.
//
// localCache: sin esto, el SDK usa caché EN MEMORIA, así que cada F5 vuelve a descargar (y a
// facturar) todas las colecciones desde cero. Con caché persistente en IndexedDB, una recarga
// sirve desde disco y solo pide al servidor lo que cambió — que es la diferencia entre caber o no
// caber en las 50,000 lecturas/día del plan Spark cuando la base tenga los datos reales.
// persistentMultipleTabManager permite tener varias pestañas de KOTAN Fleet abiertas a la vez
// (sin él, solo la primera pestaña obtiene persistencia y las demás se degradan). Si IndexedDB no
// está disponible —modo incógnito, navegador viejo— el SDK avisa en consola y sigue funcionando
// con caché en memoria: se pierde la optimización, nunca los datos.
export const db = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const storage = getStorage(app);

export default app;

/**
 * true si el error viene de las reglas de seguridad de Firestore.
 * Se usa para distinguir "esta ruta todavía no está permitida por las reglas publicadas" de un
 * fallo real de red o de datos, y así poder degradar a un camino alterno en vez de romperle el
 * flujo a la persona. Ver clienteService.setFotoPerfilCliente y evidenciaService.guardarEvidencia.
 */
export function esPermisoDenegado(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "permission-denied";
}
