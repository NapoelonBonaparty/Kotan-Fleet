import { useEffect, useRef } from "react";
import { Car, ExternalLink, Pencil, Radio, Wallet } from "lucide-react";

import { DatoPanel, PanelDetalle, SeccionPanel } from "@/components/common/PanelDetalle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DispositivoGps, Vehiculo } from "@/types";
import { ESTATUS_GPS_LABELS } from "@/types";
import { estadoCuentaVehiculo, etiquetaPeriodo } from "@/utils/facturacion";
import { formatFecha, formatMoneda } from "@/utils/format";

/** Por dónde se abrió el panel — decide a qué sección se hace scroll (paso 55). */
export type SeccionUnidad = "resumen" | "equipo" | "cobro";

interface PanelUnidadProps {
  vehiculo: Vehiculo | null;
  gps: DispositivoGps | null;
  seccion: SeccionUnidad;
  onCerrar: () => void;
  origenRef?: React.RefObject<HTMLElement | null>;
  /** "YYYY-MM" de hoy, calculado fuera del render (ver la nota de pureza en facturacion.ts). */
  periodoHoy: string | null;
  onEditar?: (vehiculo: Vehiculo) => void;
  /** Abre el expediente completo de la unidad (el de siempre, en el módulo de Vehículos). */
  onExpedienteCompleto?: (vehiculo: Vehiculo) => void;
}

/**
 * El detalle de UNA unidad, al lado del expediente del cliente (paso 55).
 *
 * Tres puertas de entrada, un solo panel: tocar las placas abre el resumen, tocar el GPS abre el
 * equipo, tocar la cuota abre el cobro. La sección pedida se trae a la vista con `scrollIntoView`
 * en lugar de esconder las otras — así nunca se pierde el contexto de que hay más abajo, que es
 * justamente lo que se estaba arreglando.
 *
 * El adeudo NO se recalcula aquí: sale de `estadoCuentaVehiculo`, la misma función que usan
 * Finanzas y el Dashboard, para que las tres pantallas no puedan decir cifras distintas.
 */
export function PanelUnidad({ vehiculo, gps, seccion, onCerrar, origenRef, periodoHoy, onEditar, onExpedienteCompleto }: PanelUnidadProps) {
  const cuerpo = useRef<HTMLDivElement>(null);

  // Traer a la vista la sección por la que se entró.
  useEffect(() => {
    if (!vehiculo || seccion === "resumen") return;
    const t = setTimeout(() => {
      cuerpo.current?.querySelector(`[data-seccion="${seccion}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 120);
    return () => clearTimeout(t);
  }, [vehiculo, seccion]);

  if (!vehiculo) return null;

  const estado = periodoHoy ? estadoCuentaVehiculo(vehiculo, periodoHoy) : null;

  return (
    <PanelDetalle
      abierto
      onCerrar={onCerrar}
      origenRef={origenRef}
      titulo={vehiculo.placas}
      subtitulo={`${vehiculo.marca} ${vehiculo.modelo} ${vehiculo.anio}`}
      acciones={
        <>
          {onEditar && (
            <Button type="button" size="sm" onClick={() => onEditar(vehiculo)} className="h-10 flex-1 gap-1.5 text-xs">
              <Pencil className="h-3.5 w-3.5" />
              Editar unidad
            </Button>
          )}
          {onExpedienteCompleto && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onExpedienteCompleto(vehiculo)}
              className="h-10 gap-1.5 text-xs"
              title="Abre el expediente completo en el módulo de Vehículos (sale de este expediente)"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Expediente completo
            </Button>
          )}
        </>
      }
    >
      <div ref={cuerpo} className="space-y-4">
        <SeccionPanel id="resumen" icono={<Car className="h-3.5 w-3.5" />} titulo="La unidad">
          <DatoPanel etiqueta="Estatus">
            <Badge variant={vehiculo.estatus === "Activo" ? "success" : vehiculo.estatus === "En Taller" ? "warning" : "secondary"}>
              {vehiculo.estatus}
            </Badge>
          </DatoPanel>
          <DatoPanel etiqueta="Tipo">{vehiculo.tipoVehiculo}</DatoPanel>
          <DatoPanel etiqueta="Color">{vehiculo.color || "—"}</DatoPanel>
          {vehiculo.numeroEconomico && <DatoPanel etiqueta="N.º económico">{vehiculo.numeroEconomico}</DatoPanel>}
          {vehiculo.numeroSerieVin && (
            <DatoPanel etiqueta="VIN">
              <span className="break-all font-mono text-xs">{vehiculo.numeroSerieVin}</span>
            </DatoPanel>
          )}
          {vehiculo.kilometrajeActual !== undefined && (
            <DatoPanel etiqueta="Kilometraje">{vehiculo.kilometrajeActual.toLocaleString("es-MX")} km</DatoPanel>
          )}
          <DatoPanel etiqueta="Dada de alta">{formatFecha(vehiculo.fechaCreacion)}</DatoPanel>
        </SeccionPanel>

        <SeccionPanel id="equipo" icono={<Radio className="h-3.5 w-3.5" />} titulo="El equipo GPS">
          {gps ? (
            <>
              <DatoPanel etiqueta="IMEI" resaltado>
                <span className="break-all font-mono text-xs">{gps.imei}</span>
              </DatoPanel>
              <DatoPanel etiqueta="Modelo">{gps.marcaModelo || "—"}</DatoPanel>
              <DatoPanel etiqueta="Estatus">
                <Badge variant={gps.estatus === "INSTALADO" ? "success" : "secondary"}>{ESTATUS_GPS_LABELS[gps.estatus] ?? gps.estatus}</Badge>
              </DatoPanel>
              {gps.fechaInstalacion && <DatoPanel etiqueta="Instalado el">{formatFecha(gps.fechaInstalacion)}</DatoPanel>}
            </>
          ) : (
            <div className="py-3 text-center">
              <p className="text-sm font-medium">Sin GPS instalado</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Esta unidad no tiene rastreador asignado. Se asigna desde el expediente de la unidad o al cerrar una instalación en campo.
              </p>
            </div>
          )}
        </SeccionPanel>

        <SeccionPanel id="cobro" icono={<Wallet className="h-3.5 w-3.5" />} titulo="El cobro">
          {!vehiculo.cuotaMensual ? (
            <div className="py-3 text-center">
              <p className="text-sm font-medium">No se factura</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Sin cuota mensual configurada: esta unidad no genera adeudo ni aparece en Finanzas.
              </p>
            </div>
          ) : (
            <>
              <DatoPanel etiqueta="Cuota mensual" resaltado>
                <span className="font-mono">{formatMoneda(vehiculo.cuotaMensual)}</span>
              </DatoPanel>
              {vehiculo.fechaInicioCobro && <DatoPanel etiqueta="Cobra desde">{formatFecha(vehiculo.fechaInicioCobro)}</DatoPanel>}
              {estado?.sinCalcular ? (
                // Nunca una cifra inventada: misma regla que en Finanzas (paso 53).
                <DatoPanel etiqueta="Adeudo">
                  <span className="text-xs text-muted-foreground">Sin calcular — inicialízalo en Finanzas</span>
                </DatoPanel>
              ) : estado ? (
                <>
                  <DatoPanel etiqueta="Estado">
                    <Badge variant={estado.alCorriente ? "success" : "warning"}>
                      {estado.alCorriente ? "Al corriente" : `${estado.mesesAtrasados} mes${estado.mesesAtrasados === 1 ? "" : "es"} de atraso`}
                    </Badge>
                  </DatoPanel>
                  {!estado.alCorriente && (
                    <>
                      <DatoPanel etiqueta="Adeudo" resaltado>
                        <span className="font-mono text-warning">{formatMoneda(estado.montoAdeudado)}</span>
                      </DatoPanel>
                      <DatoPanel etiqueta="Meses que debe">
                        <span className="text-xs">{estado.periodosVencidos.map(etiquetaPeriodo).join(", ")}</span>
                      </DatoPanel>
                    </>
                  )}
                  <DatoPanel etiqueta="Meses pagados">{estado.periodosPagados.length}</DatoPanel>
                </>
              ) : null}
            </>
          )}
        </SeccionPanel>
      </div>
    </PanelDetalle>
  );
}
