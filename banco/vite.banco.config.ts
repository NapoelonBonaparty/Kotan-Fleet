import path from "node:path";
import { defineConfig } from "vite";

/** Config del banco: la app tal cual, pero con Firebase reemplazado por el falso en memoria. */
const raiz = path.resolve(import.meta.dirname, "..");
export const aliasBanco = {
  "firebase/firestore": path.join(raiz, "banco/firestore-falso.ts"),
  "firebase/auth": path.join(raiz, "banco/auth-falso.ts"),
  "firebase/storage": path.join(raiz, "banco/storage-falso.ts"),
  "firebase/app": path.join(raiz, "banco/firebase-falso.ts"),
  "@/lib/firebase": path.join(raiz, "banco/firebase-falso.ts"),
  "@": path.join(raiz, "src"),
};

export default defineConfig({
  resolve: { alias: aliasBanco },
  build: {
    ssr: true,
    outDir: "banco/dist",
    emptyOutDir: false,
    rollupOptions: { input: path.join(raiz, "banco/integracion.ts"), output: { entryFileNames: "integracion.mjs" } },
    target: "node20",
    minify: false,
  },
});
