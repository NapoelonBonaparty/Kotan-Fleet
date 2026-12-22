import { History, Loader2, Radio } from "lucide-react";
import { Fragment, useState } from "react";

import { BadgeEstatus } from "@/components/common/BadgeEstatus";
import { EtiquetaUltimoReporte } from "@/components/common/EtiquetaUltimoReporte";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PANTALLA_ANCHA, useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import type { SeccionUnidad } from "@/modules/clients/PanelUnidad";
import type { EstatusVehiculo, Vehiculo } from "@/types";
import { formatearTelefono, formatMoneda } from "@/utils/format";
import { textoDebe } from "./adeudo";
import { HistorialUnidad } from "./HistorialUnidad";
import type { DatosExpediente, UnidadExpediente } from "./useExpedienteCliente";

const TONO: Record<EstatusVehiculo, "activo" | "atencion" | "inactivo"> = { Activo: "activo", "En Taller": "atencion", Inactivo: "inactivo" };

/** Cada dato que lleva a algún lado es un `<button>` de verdad (paso 55): recibe foco y responde a Enter. */
const ENLACE = "rounded text-left transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface UnidadesTabProps {
  datos: DatosExpediente;
  unidadEnPanel: string | null;
  /** Abre la ficha lateral de la unidad en la sección pedida, y recuerda desde qué botón. */
  onAbrirPanel: (vehiculoId: string, seccion: SeccionUnidad, origen: HTMLElement) => void;
  onCambiarGps?: (vehiculo: Vehiculo) => void;
  onEditarVehiculo?: (vehiculo: Vehiculo) => void;
}

/** La primera pestaña: las unidades del cliente, qué GPS trae cada una y dónde ha estado ese equipo. */
export function UnidadesTab({ datos, unidadEnPanel, onAbrirPanel, onCambiarGps, onEditarVehiculo }: UnidadesTabProps) {
  const { cargando, unidades, ahora, vehiculosPorId, dispositivosPorId } = datos;
  /** De qué unidad está abierto el historial. Una a la vez: con 25 unidades, varias abiertas pierden a cualquiera. */
  const [abierta, setAbierta] = useState<string | null>(null);
  const ancha = useMediaQuery(PANTALLA_ANCHA);

  if (cargando || unidades.length === 0) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border bg-card py-10 text-xs text-muted-foreground">
        {cargando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {cargando ? "Cargando unidades…" : "Este cliente aún no tiene vehículos registrados."}
      </div>
    );
  }

  const piezas = (u: UnidadExpediente) => {
    const { vehiculo: v, gps, cuenta } = u;
    const estaAbierta = abierta === v.id;
    const idHistorial = `historial-${v.id}`;
    const debe = textoDebe(cuenta);
    return {
      estaAbierta,
      debe,
      placas: (
        <button
          type="button"
          onClick={(e) => onAbrirPanel(v.id, "resumen", e.currentTarget)}
          aria-label={`Ver la unidad ${v.placas}`}
          // En celular el área para el dedo es de 44 px, pero la placa se sigue viendo del tamaño de una placa.
          className={cn(ENLACE, "-my-2 flex min-h-11 items-center hover:bg-transparent lg:my-0 lg:min-h-0")}
        >
          <span className="whitespace-nowrap rounded border bg-muted px-2 py-1 font-mono text-xs font-bold">{v.placas}</span>
        </button>
      ),
      reporte: gps ? <EtiquetaUltimoReporte gps={gps} ahora={ahora} /> : <span className="text-xs text-muted-foreground">Sin GPS</span>,
      estatus: <BadgeEstatus texto={v.estatus} tono={TONO[v.estatus] ?? "inactivo"} conPunto={false} />,
      botonHistorial: (
        <Button
          type="button"
          size="sm"
          variant={estaAbierta ? "default" : "outline"}
          aria-expanded={estaAbierta}
          aria-controls={estaAbierta ? idHistorial : undefined}
          aria-label={`Historial de ${v.placas}`}
          onClick={() => setAbierta(estaAbierta ? null : v.id)}
          className="h-11 lg:h-8"
        >
          <History />
          Historial
        </Button>
      ),
      historial: estaAbierta && (
        <HistorialUnidad
          id={idHistorial}
          unidad={u}
          vehiculosPorId={vehiculosPorId}
          dispositivosPorId={dispositivosPorId}
          onCambiarGps={onCambiarGps}
          onEditar={onEditarVehiculo}
        />
      ),
    };
  };

  if (!ancha) {
    return (
      <ul className="divide-y rounded-xl border bg-card shadow-sm">
        {unidades.map((u) => {
          const p = piezas(u);
          const { vehiculo: v, gps } = u;
          return (
            <li key={v.id} data-fila-unidad={v.id} className={cn("space-y-1.5 p-3", p.estaAbierta && "bg-primary/5")}>
              <div className="flex items-center justify-between gap-2">
                {p.placas}
                {p.estatus}
              </div>
              <p className="text-sm font-semibold">
                {v.marca} {v.modelo} {v.anio}
                {v.numeroEconomico && <span className="font-normal text-muted-foreground"> · #{v.numeroEconomico}</span>}
              </p>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={(e) => onAbrirPanel(v.id, "equipo", e.currentTarget)}
                  aria-label={gps ? `Ver el equipo GPS de ${v.placas}, IMEI ${gps.imei}` : `${v.placas} no tiene GPS — ver detalle`}
                  className={cn(ENLACE, "-mx-1 flex min-h-11 min-w-0 items-center gap-1.5 px-1 text-xs")}
                >
                  <Radio className={cn("h-3.5 w-3.5 shrink-0", gps ? "text-primary" : "text-muted-foreground")} />
                  {gps ? (
                    <span className="truncate">
                      <span className="font-mono font-semibold">··{gps.imei.slice(-4)}</span> {gps.marcaModelo}
                    </span>
                  ) : (
                    <span className="italic text-muted-foreground">Sin GPS instalado</span>
                  )}
                </button>
                {gps && p.reporte}
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={(e) => onAbrirPanel(v.id, "cobro", e.currentTarget)}
                  aria-label={v.cuotaMensual ? `Ver el cobro de ${v.placas}, cuota ${formatMoneda(v.cuotaMensual)} al mes` : `${v.placas} no tiene cuota configurada — ver detalle`}
                  className={cn(ENLACE, "-mx-1 min-h-11 px-1 text-xs text-muted-foreground")}
                >
                  {v.cuotaMensual ? `${formatMoneda(v.cuotaMensual)} al mes` : "Sin cuota"}
                  {p.debe && <b className="text-destructive"> · {p.debe}</b>}
                </button>
                {p.botonHistorial}
              </div>
              {p.historial && <div className="border-t pt-3">{p.historial}</div>}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    // `overflow-clip` y no `overflow-hidden`: recorta las esquinas sin volverse un área de scroll, y así
    // el encabezado pegajoso se pega al expediente. Con 25 unidades se sigue viendo qué es cada columna.
    <div className="overflow-clip rounded-xl border bg-card shadow-sm [&>div]:overflow-visible">
      <Table>
        <TableHeader className="[&_th]:sticky [&_th]:-top-4 [&_th]:z-10 [&_th]:border-b [&_th]:bg-muted [&_th]:text-xs sm:[&_th]:-top-5">
          <TableRow>
            <TableHead>Placas</TableHead>
            <TableHead>Vehículo</TableHead>
            <TableHead>GPS instalado</TableHead>
            <TableHead>Último reporte</TableHead>
            <TableHead>Cuota</TableHead>
            <TableHead>Estatus</TableHead>
            <TableHead>
              <span className="sr-only">Historial</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {unidades.map((u) => {
            const p = piezas(u);
            const { vehiculo: v, gps } = u;
            return (
              <Fragment key={v.id}>
                <TableRow
                  data-fila-unidad={v.id}
                  className={cn("hover:bg-muted/30", (p.estaAbierta || unidadEnPanel === v.id) && "bg-primary/5", p.estaAbierta && "border-b-0")}
                >
                  <TableCell>{p.placas}</TableCell>
                  <TableCell className="text-xs font-medium">
                    {v.marca} {v.modelo} <span className="font-normal text-muted-foreground">{v.anio}</span>
                    {v.numeroEconomico && <span className="font-normal text-muted-foreground"> · #{v.numeroEconomico}</span>}
                  </TableCell>
                  <TableCell className="text-xs">
                    <button
                      type="button"
                      onClick={(e) => onAbrirPanel(v.id, "equipo", e.currentTarget)}
                      aria-label={gps ? `Ver el equipo GPS de ${v.placas}, IMEI ${gps.imei}` : `${v.placas} no tiene GPS — ver detalle`}
                      className={cn(ENLACE, "-mx-1 px-1 py-0.5")}
                    >
                      {gps ? (
                        <>
                          <span className="flex items-center gap-1.5 text-primary">
                            <Radio className="h-3 w-3 shrink-0" />
                            <span className="font-mono font-semibold">{gps.imei}</span>
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {gps.marcaModelo}
                            {gps.simCardNumero && ` · ${gps.simCarrier ?? ""} ${formatearTelefono(gps.simCardNumero)}`}
                          </span>
                        </>
                      ) : (
                        <span className="italic text-muted-foreground">Sin GPS</span>
                      )}
                    </button>
                  </TableCell>
                  <TableCell>{p.reporte}</TableCell>
                  <TableCell className="text-xs">
                    <button
                      type="button"
                      onClick={(e) => onAbrirPanel(v.id, "cobro", e.currentTarget)}
                      aria-label={v.cuotaMensual ? `Ver el cobro de ${v.placas}, cuota ${formatMoneda(v.cuotaMensual)} al mes` : `${v.placas} no tiene cuota configurada — ver detalle`}
                      className={cn(ENLACE, "-mx-1 px-1 py-0.5")}
                    >
                      <span className="font-mono font-medium">{v.cuotaMensual ? formatMoneda(v.cuotaMensual) : "—"}</span>
                      {p.debe && <span className="block text-[11px] font-semibold text-destructive">{p.debe}</span>}
                    </button>
                  </TableCell>
                  <TableCell>{p.estatus}</TableCell>
                  <TableCell className="text-right">{p.botonHistorial}</TableCell>
                </TableRow>
                {p.historial && (
                  <TableRow className="bg-muted/20 hover:bg-muted/20">
                    <TableCell colSpan={7} className="p-4">
                      {p.historial}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
