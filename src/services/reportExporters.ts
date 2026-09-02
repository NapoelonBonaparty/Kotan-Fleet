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
export function generarPDF(
  titulo: string,
  columnas: string[],
  filas: (string | number)[][],
  nombreArchivo: string,
  /**
   * Cifras clave que se imprimen ANTES de la tabla (paso 59). Sin esto, un PDF de 300 renglones
   * obligaba a leerlos todos para saber si la cosa iba bien o mal — que es justo lo que uno
   * quiere saber al abrirlo. Con el resumen arriba, la primera línea ya responde.
   */
  resumen?: { etiqueta: string; valor: string | number }[],
): void {
  const doc = new jsPDF({ orientation: columnas.length > 5 ? "landscape" : "portrait", unit: "mm" });

  doc.setFontSize(14);
  doc.setTextColor(20);
  doc.text(titulo, 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(subtitulo(filas.length), 14, 21);

  let inicioTabla = 26;
  if (resumen?.length) {
    // Una franja de cifras en dos renglones como mucho, para no comerse la primera página.
    const anchoUtil = doc.internal.pageSize.getWidth() - 28;
    const porRenglon = Math.max(1, Math.min(resumen.length, Math.floor(anchoUtil / 45)));
    resumen.forEach((r, i) => {
      const col = i % porRenglon;
      const ren = Math.floor(i / porRenglon);
      const x = 14 + col * (anchoUtil / porRenglon);
      const y = 30 + ren * 11;
      doc.setFontSize(7.5);
      doc.setTextColor(130);
      doc.text(r.etiqueta.toUpperCase(), x, y);
      doc.setFontSize(12);
      doc.setTextColor(20);
      doc.text(String(r.valor), x, y + 5.5);
    });
    inicioTabla = 30 + Math.ceil(resumen.length / porRenglon) * 11 + 3;
    doc.setDrawColor(220);
    doc.line(14, inicioTabla - 3, doc.internal.pageSize.getWidth() - 14, inicioTabla - 3);
  }

  autoTable(doc, {
    head: [columnas],
    body: filas,
    startY: inicioTabla,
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
