import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// Los valores reales viven en ".env" (ver ".env.example") y NUNCA se suben al repositorio.
// Mientras no se configuren, la app carga pero las llamadas a Firebase fallarán:
// eso es esperado hasta crear el proyecto en https://console.firebase.google.com
//
// Se exporta (no solo se usa aquí abajo) porque usuarioService.ts la reutiliza para inicializar
// una app secundaria de Firebase al dar de alta un usuario nuevo — createUserWithEmailAndPassword
// firma automáticamente como el usuario recién creado en la instancia de Auth que se le pase, así
// que si se usara la app principal (esta), el Admin que está dando de alta quedaría deslogueado a
// media operación. Ver el comentario en crearUsuarioCompleto() para el detalle completo.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDTxxQOOxsuF8dBM_zYrNbYh6tTckWL8Z4",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "kotan-seguridad.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "kotan-seguridad",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "kotan-seguridad.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "240744232564",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:240744232564:web:52c49e5add7ec742688321",
};

if (!firebaseConfig.apiKey && import.meta.env.DEV) {
  // Aviso visible solo en desarrollo: falta conectar el proyecto real de Firebase.
  console.warn(
    "[KOTAN Fleet] Faltan las variables VITE_FIREBASE_* en tu .env — copia .env.example a .env y llena tus credenciales de Firebase.",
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
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
export const storage = getStorage(app);

export default app;
