/**
 * MOTOR de exportación: es el único archivo que importa jspdf y xlsx, que juntos pesan ~1.2 MB.
 * Nadie lo importa de forma estática — `reportService.ts` lo trae con import() dinámico cuando la
 * persona pulsa Excel o PDF, así que quien nunca exporta nunca lo descarga.
 *
 * Helpers genéricos para exportar tablas a PDF y Excel desde el módulo de Reportes.
 *
 * A propósito no conocen nada del dominio (Vehículos, Clientes, GPS…) — reciben encabezados y
 * filas ya formateadas como texto/número, y solo arman el archivo. Cada pestaña de Reportes
 * decide qué columnas y qué filas exportar (normalmente las mismas que ya se ven filtradas en
 * pantalla, para que "lo que ves es lo que exportas").
 */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

const PIE_REPORTE = "KOTAN Fleet — KOTAN Seguridad Digital";

function conExtension(nombre: string, extension: string): string {
  return nombre.toLowerCase().endsWith(`.${extension}`) ? nombre : `${nombre}.${extension}`;
}

function subtitulo(totalFilas: number): string {
  const fecha = new Date().toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
  return `${PIE_REPORTE} · Generado ${fecha} · ${totalFilas} registro${totalFilas === 1 ? "" : "s"}`;
}

/**
 * Exporta una tabla simple a PDF: título, subtítulo con fecha/conteo, y la tabla con
 * jspdf-autotable (que ya maneja el salto de página solo si la tabla no cabe en una hoja).
 * Usa orientación horizontal cuando hay muchas columnas, para que no queden apretadas.
 */
export function generarPDF(titulo: string, columnas: string[], filas: (string | number)[][], nombreArchivo: string): void {
  const doc = new jsPDF({ orientation: columnas.length > 5 ? "landscape" : "portrait", unit: "mm" });

  doc.setFontSize(14);
  doc.text(titulo, 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(subtitulo(filas.length), 14, 21);

  autoTable(doc, {
    head: [columnas],
    body: filas,
    startY: 26,
    styles: { fontSize: 8, cellPadding: 2.5, overflow: "linebreak" },
    headStyles: { fillColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [246, 247, 249] },
  });

  doc.save(conExtension(nombreArchivo, "pdf"));
}

/** Exporta una tabla simple a un archivo Excel (.xlsx) de una sola hoja, con columnas autoajustadas. */
export function generarExcel(hojaNombre: string, columnas: string[], filas: (string | number)[][], nombreArchivo: string): void {
  const ws = XLSX.utils.aoa_to_sheet([columnas, ...filas]);
  ws["!cols"] = columnas.map((encabezado, i) => {
    const maxLargo = Math.max(encabezado.length, ...filas.map((fila) => String(fila[i] ?? "").length));
    return { wch: Math.min(Math.max(maxLargo + 2, 10), 40) };
  });

  const wb = XLSX.utils.book_new();
  // Excel limita el nombre de hoja a 31 caracteres.
  XLSX.utils.book_append_sheet(wb, ws, hojaNombre.slice(0, 31));
  XLSX.writeFile(wb, conExtension(nombreArchivo, "xlsx"));
}
