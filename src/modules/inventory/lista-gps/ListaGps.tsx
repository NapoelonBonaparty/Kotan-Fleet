import { CabeceraTabla, type DireccionOrden } from "@/components/common/CabeceraTabla";
import { EtiquetaUltimoReporte } from "@/components/common/EtiquetaUltimoReporte";
import { FilaMostrarMas, MostrarMas } from "@/components/common/FilaMostrarMas";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PANTALLA_ANCHA, useMediaQuery } from "@/hooks/useMediaQuery";
import { usePaginacion } from "@/hooks/usePaginacion";
import { AccionesGps, type AccionesDeGps } from "@/modules/inventory/lista-gps/AccionesGps";
import { DondeEsta } from "@/modules/inventory/lista-gps/DondeEsta";
import type { InventarioGps } from "@/modules/inventory/useInventarioGps";
import { ESTATUS_GPS_LABELS, type DispositivoGps, type EstatusGPS } from "@/types";

const TONO: Record<EstatusGPS, "success" | "default" | "warning" | "destructive" | "secondary"> = {
  EN_STOCK: "success",
  INSTALADO: "default",
  EN_REPARACION: "warning",
  BAJA_DEFECTUOSO: "destructive",
  EXTRAVIADO: "secondary",
};

interface ListaGpsProps {
  equipos: DispositivoGps[];
  datos: InventarioGps;
  acciones: AccionesDeGps;
  orden: { clave: string; direccion: DireccionOrden } | null;
  onOrdenar: (clave: string, direccion: DireccionOrden) => void;
}

/** Los equipos: tabla en computadora, tarjetas en celular. */
export function ListaGps({ equipos, datos, acciones, orden, onOrdenar }: ListaGpsProps) {
  const ancha = useMediaQuery(PANTALLA_ANCHA);
  /** Se pintan por tandas: la lista completa son decenas de miles de nodos. */
  const paginacion = usePaginacion(equipos);

  const estatus = (gps: DispositivoGps) => (
    <Badge variant={TONO[gps.estatus]} className="shrink-0 whitespace-nowrap">
      {gps.estatus === "EN_STOCK" ? "En almacén" : ESTATUS_GPS_LABELS[gps.estatus]}
    </Badge>
  );
  /** Solo tiene sentido en un equipo puesto en un carro. */
  const reporte = (gps: DispositivoGps) => gps.estatus === "INSTALADO" && <EtiquetaUltimoReporte gps={gps} ahora={datos.ahora} />;

  if (!ancha) {
    return (
      <div className="rounded-xl border bg-card shadow-sm">
        <ul className="divide-y">
          {paginacion.visibles.map((gps) => (
            <li key={gps.id} data-gps={gps.id} className="space-y-1 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-all font-mono text-sm font-bold">{gps.imei}</span>
                {estatus(gps)}
              </div>
              <p className="text-xs text-muted-foreground">{gps.marcaModelo}</p>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <DondeEsta gps={gps} datos={datos} />
                {reporte(gps)}
              </div>
              <AccionesGps gps={gps} acciones={acciones} />
            </li>
          ))}
        </ul>
        {paginacion.hayMas && (
          <div className="border-t p-4">
            <MostrarMas paginacion={paginacion} que="equipos" />
          </div>
        )}
      </div>
    );
  }

  const cabecera = { ordenActivo: orden, onOrdenar };
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40">
            <CabeceraTabla titulo="IMEI" claveOrden="imei" {...cabecera} />
            <CabeceraTabla titulo="Modelo" claveOrden="modelo" {...cabecera} />
            <CabeceraTabla titulo="Estatus" claveOrden="estatus" {...cabecera} />
            <TableHead>Dónde está</TableHead>
            <TableHead>Último reporte</TableHead>
            <TableHead className="text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginacion.visibles.map((gps) => (
            <TableRow key={gps.id} data-gps={gps.id} className="hover:bg-muted/30">
              <TableCell className="font-mono text-sm font-bold tracking-tight">{gps.imei}</TableCell>
              <TableCell className="text-sm">{gps.marcaModelo}</TableCell>
              <TableCell>{estatus(gps)}</TableCell>
              <TableCell className="max-w-72">
                <DondeEsta gps={gps} datos={datos} />
              </TableCell>
              <TableCell>{reporte(gps) || <span className="text-muted-foreground">—</span>}</TableCell>
              <TableCell>
                <AccionesGps gps={gps} acciones={acciones} />
              </TableCell>
            </TableRow>
          ))}
          <FilaMostrarMas columnas={6} paginacion={paginacion} que="equipos" />
        </TableBody>
      </Table>
    </div>
  );
}
