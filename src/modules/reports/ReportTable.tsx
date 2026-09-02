import { useState } from "react";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FilaMostrarMas } from "@/components/common/FilaMostrarMas";
import { usePaginacion } from "@/hooks/usePaginacion";

interface ReportTableProps {
  /** Encabezados de columna — se usan tanto para la tabla en pantalla como para el archivo exportado. */
  columnas: string[];
  /** Filas ya formateadas como texto/número — "lo que ves es lo que exportas". */
  filas: (string | number)[][];
  cargando: boolean;
  vacioMensaje: string;
  /**
   * Cifras que resumen esta sección (paso 59). Se pintan arriba de la tabla Y viajan al PDF, así
   * que quien abre el archivo entiende de qué va sin leer 300 renglones. Cada pestaña decide
   * cuáles son las suyas: en Vehículos «cuántos sin GPS», en Pagos «cuánto se cobró», etc.
   */
  resumen?: { etiqueta: string; valor: string | number; alerta?: boolean }[];
  /** Una línea que explica qué contiene esta sección — el «de qué va esto» que faltaba. */
  descripcion?: string;
  /** Puede tardar: el motor de exportación (jspdf/xlsx) se descarga en el primer clic. */
  onExportarPDF: () => void | Promise<void>;
  onExportarExcel: () => void | Promise<void>;
}

/**
 * Tabla de solo lectura + botones de exportación, compartida por todas las pestañas de Reportes.
 * No sabe nada del dominio: cada pestaña ya le manda las columnas/filas formateadas y filtradas.
 */
export function ReportTable({ columnas, filas, cargando, vacioMensaje, resumen, descripcion, onExportarPDF, onExportarExcel }: ReportTableProps) {
  const sinDatos = !cargando && filas.length === 0;
  /** Reportes puede traer 3,000 filas; se pintan por tandas. La exportación usa SIEMPRE `filas`
   *  completo, no lo visible: «lo que ves es lo que exportas» se refiere a los filtros, no a la
   *  cantidad que quepa en pantalla. */
  const paginacion = usePaginacion(filas);
  /** Cuál de los dos botones está trabajando. El primer clic además descarga ~1.2 MB de librería,
   *  así que sin señal parecía que no había pasado nada. */
  const [exportando, setExportando] = useState<"excel" | "pdf" | null>(null);

  async function exportar(cual: "excel" | "pdf", accion: () => void | Promise<void>) {
    if (exportando) return;
    setExportando(cual);
    try {
      await accion();
    } catch (error) {
      console.error(error);
      toast.error("No se pudo generar el archivo. Intenta de nuevo.");
    } finally {
      setExportando(null);
    }
  }

  return (
    <div className="space-y-4">
      {descripcion && <p className="text-xs text-muted-foreground">{descripcion}</p>}

      {/* Las cifras de la sección, antes de la tabla. Es lo que responde «¿cómo vamos?» sin
          tener que leer los renglones (paso 59). */}
      {resumen && resumen.length > 0 && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" data-resumen-reporte="">
          {resumen.map((r) => (
            <div
              key={r.etiqueta}
              className={cn(
                "rounded-xl border bg-card px-3 py-2",
                r.alerta && Number(r.valor) > 0 && "border-warning/50 bg-warning/5",
              )}
            >
              <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{r.etiqueta}</dt>
              <dd className={cn("mt-0.5 text-lg font-bold tabular-nums", r.alerta && Number(r.valor) > 0 && "text-warning")}>
                {r.valor}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {cargando ? "Cargando…" : `${filas.length} registro${filas.length === 1 ? "" : "s"} con los filtros actuales.`}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void exportar("excel", onExportarExcel)}
            disabled={cargando || sinDatos || exportando !== null}
          >
            {exportando === "excel" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void exportar("pdf", onExportarPDF)}
            disabled={cargando || sinDatos || exportando !== null}
          >
            {exportando === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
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
                  <CargandoKotan tamano="sm" />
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
              paginacion.visibles.map((fila, i) => (
                <TableRow key={i}>
                  {fila.map((valor, j) => (
                    <TableCell key={j} className="text-sm">
                      {valor}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            <FilaMostrarMas columnas={columnas.length} paginacion={paginacion} que="registros" />
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
