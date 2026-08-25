import type { Timestamp } from "firebase/firestore";

/** Formatea un Timestamp de Firestore como fecha corta en español ("25 ago 2026"). Ausente -> "—". */
export function formatFecha(ts?: Timestamp | null): string {
  if (!ts) return "—";
  return ts.toDate().toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" });
}

/** Igual que formatFecha, pero además incluye la hora ("25 ago 2026, 3:45 p.m."). Ausente -> "—". */
export function formatFechaHora(ts?: Timestamp | null): string {
  if (!ts) return "—";
  return ts.toDate().toLocaleString("es-MX", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Formatea un número como moneda MXN ("$1,250.00"). Usado en todo el módulo de Finanzas. */
export function formatMoneda(monto: number): string {
  return monto.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
}
