import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_PAGES === "true" ? "/Kotan-Fleet/" : "/",
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        /* Firebase (auth + firestore) es la mitad de lo que se descarga al abrir la app y no
           cambia cuando cambia el código de KOTAN: en su propio archivo, el navegador lo guarda
           en caché y no lo vuelve a pedir en cada despliegue. Lo mismo con React.
           jspdf y xlsx NO aparecen aquí a propósito: ya salen solos en un chunk aparte porque
           `reportService` los trae con import() dinámico. */
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/firebase") || id.includes("/@firebase")) return "firebase";
          if (id.includes("/react-dom") || id.includes("/react/") || id.includes("/react-router")) return "react";
        },
      },
    },
  },

  server: {
    host: true,
    port: 5173,
  },
});
