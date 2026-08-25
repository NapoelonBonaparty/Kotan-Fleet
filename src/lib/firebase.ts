import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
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
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey && import.meta.env.DEV) {
  // Aviso visible solo en desarrollo: falta conectar el proyecto real de Firebase.
  console.warn(
    "[KOTAN Fleet] Faltan las variables VITE_FIREBASE_* en tu .env — copia .env.example a .env y llena tus credenciales de Firebase.",
  );
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;
