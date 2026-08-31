import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User as FirebaseUser } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";

import { auth, db } from "@/lib/firebase";
import { sellarUltimoLogin } from "@/services/usuarioService";
import { COLLECTIONS } from "@/lib/collections";
import type { Usuario } from "@/types";

interface AuthContextValue {
  /** Usuario de Firebase Auth (identidad). Null si no hay sesión iniciada. */
  firebaseUser: FirebaseUser | null;
  /** Perfil en Firestore (nombre, rol, activo). Null mientras carga o si no existe el documento. */
  usuario: Usuario | null;
  /** true mientras se resuelve la sesión inicial o el perfil de Firestore. */
  loading: boolean;
  login: (correo: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);

  // 1) Escucha el estado de sesión de Firebase Auth.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthLoading(false);
      if (!fbUser) {
        setUsuario(null);
        setProfileLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  // 2) Con sesión activa, suscribe en tiempo real al perfil /usuarios/{uid} (nombre, rol, activo).
  //    Usar onSnapshot (no un solo getDoc) permite que un cambio de rol o una baja de cuenta
  //    por un Admin se reflejen sin que el usuario tenga que volver a iniciar sesión.
  useEffect(() => {
    if (!firebaseUser) return;

    setProfileLoading(true);
    const ref = doc(db, COLLECTIONS.USUARIOS, firebaseUser.uid);
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        setUsuario(snap.exists() ? ({ uid: snap.id, ...(snap.data() as Omit<Usuario, "uid">) }) : null);
        setProfileLoading(false);
      },
      () => {
        setUsuario(null);
        setProfileLoading(false);
      },
    );
    return unsubscribe;
  }, [firebaseUser]);

  async function login(correo: string, password: string) {
    const credencial = await signInWithEmailAndPassword(auth, correo, password);
    // Sella el último acceso sin esperarlo: es un dato informativo para la tabla de Usuarios y
    // jamás debe demorar ni impedir la entrada. Ver `sellarUltimoLogin`.
    sellarUltimoLogin(credencial.user.uid);
  }

  async function logout() {
    await signOut(auth);
  }

  const loading = authLoading || (!!firebaseUser && profileLoading);

  return (
    <AuthContext.Provider value={{ firebaseUser, usuario, loading, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}
