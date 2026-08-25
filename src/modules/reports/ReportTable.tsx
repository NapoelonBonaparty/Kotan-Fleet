import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface ReportTableProps {
  /** Encabezados de columna — se usan tanto para la tabla en pantalla como para el archivo exportado. */
  columnas: string[];
  /** Filas ya formateadas como texto/número — "lo que ves es lo que exportas". */
  filas: (string | number)[][];
  cargando: boolean;
  vacioMensaje: string;
  onExportarPDF: () => void;
  onExportarExcel: () => void;
}

/**
 * Tabla de solo lectura + botones de exportación, compartida por todas las pestañas de Reportes.
 * No sabe nada del dominio: cada pestaña ya le manda las columnas/filas formateadas y filtradas.
 */
export function ReportTable({ columnas, filas, cargando, vacioMensaje, onExportarPDF, onExportarExcel }: ReportTableProps) {
  const sinDatos = !cargando && filas.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {cargando ? "Cargando…" : `${filas.length} registro${filas.length === 1 ? "" : "s"} con los filtros actuales.`}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onExportarExcel} disabled={cargando || sinDatos}>
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </Button>
          <Button variant="outline" size="sm" onClick={onExportarPDF} disabled={cargando || sinDatos}>
            <FileText className="h-4 w-4" />
            PDF
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              {columnas.map((columna) => (
                <TableHead key={columna} className="whitespace-nowrap">
                  {columna}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando && (
              <TableRow>
                <TableCell colSpan={columnas.length} className="py-10 text-center text-sm text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {sinDatos && (
              <TableRow>
                <TableCell colSpan={columnas.length} className="py-10 text-center text-sm text-muted-foreground">
                  {vacioMensaje}
                </TableCell>
              </TableRow>
            )}
            {!cargando &&
              filas.map((fila, i) => (
                <TableRow key={i}>
                  {fila.map((valor, j) => (
                    <TableCell key={j} className="whitespace-nowrap text-sm">
                      {valor}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
