import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const raiz = path.resolve(import.meta.dirname, "..");

/** La app REAL, con Firebase reemplazado por el falso. Nada del código de KOTAN cambia. */
export default defineConfig({
  root: raiz,
  plugins: [react()],
  resolve: {
    alias: {
      "firebase/firestore": path.join(raiz, "banco/firestore-falso.ts"),
      "firebase/auth": path.join(raiz, "banco/auth-falso.ts"),
      "firebase/storage": path.join(raiz, "banco/storage-falso.ts"),
      "firebase/app": path.join(raiz, "banco/firebase-falso.ts"),
      "@/lib/firebase": path.join(raiz, "banco/firebase-falso.ts"),
      "@": path.join(raiz, "src"),
    },
  },
  server: { port: 5678, host: "127.0.0.1", strictPort: true },
});
