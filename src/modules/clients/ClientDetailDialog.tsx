import { useMemo, useRef, useState } from "react";
import { AlertTriangle, Car, CheckCircle2, IdCard, Pencil, Trash2, UserPlus, Wallet } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { MensajeWhatsAppDialog } from "@/components/common/MensajeWhatsAppDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CabeceraExpediente } from "@/modules/clients/expediente/CabeceraExpediente";
import { DatosPersonalesTab } from "@/modules/clients/expediente/DatosPersonalesTab";
import { PagosTab } from "@/modules/clients/expediente/PagosTab";
import { ResumenUnidades } from "@/modules/clients/expediente/ResumenUnidades";
import { UnidadesTab } from "@/modules/clients/expediente/UnidadesTab";
import { useExpedienteCliente } from "@/modules/clients/expediente/useExpedienteCliente";
import { PanelUnidad, type SeccionUnidad } from "@/modules/clients/PanelUnidad";
import { GpsAssignDialog } from "@/modules/vehicles/GpsAssignDialog";
import type { Cliente, Vehiculo } from "@/types";

interface ClientDetailDialogProps {
  cliente: Cliente | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditar: (cliente: Cliente) => void;
  onEliminar?: (cliente: Cliente) => void;
  /** Abrir el registro de un pago para este cliente, desde donde se ve el adeudo. */
  onRegistrarPago?: (cliente: Cliente) => void;
  /**
   * Abrir el expediente COMPLETO de una unidad, en el módulo de Vehículos. Desde el paso 55 ya no
   * es lo que pasa al tocar la fila —eso abre el panel lateral, sin salirse del expediente— sino
   * el botón «Expediente completo» del panel, para cuando de verdad se quiere ir allá.
   */
  onVerVehiculo?: (vehiculo: Vehiculo) => void;
  /** Editar una unidad sin cerrar el expediente del cliente (paso 55). */
  onEditarVehiculo?: (vehiculo: Vehiculo) => void;
  /** Se apila POR ENCIMA del formulario de alta (ver un parecido sin perder lo capturado).
   *  Va por z-index explícito y no por el orden del DOM, que es demasiado frágil. */
  porEncima?: boolean;
  /** Acaba de crearse: muestra la barra temporal con «Registrar otro» y «Editar». */
  recienCreado?: boolean;
  onRegistrarOtro?: () => void;
}

/**
 * El expediente del cliente: primero sus unidades y sus GPS, luego sus pagos, y lo personal hasta el
 * final, en su propia pestaña (encargo del 21 de diciembre de 2026). Aquí solo se arma; cada pestaña es
 * un archivo de `expediente/`.
 */
export function ClientDetailDialog({ cliente, ...resto }: ClientDetailDialogProps) {
  // `key`: pasar de un cliente a otro empieza de cero. Sin eso la pestaña, la unidad abierta y el
  // «mostrar todos los pagos» de uno se quedaban pegados en el siguiente.
  return cliente ? <Expediente key={cliente.id} cliente={cliente} {...resto} /> : null;
}

function Expediente({
  cliente,
  open,
  onOpenChange,
  onEditar,
  onEliminar,
  onRegistrarPago,
  onVerVehiculo,
  onEditarVehiculo,
  porEncima,
  recienCreado,
  onRegistrarOtro,
}: ClientDetailDialogProps & { cliente: Cliente }) {
  const navigate = useNavigate();
  const datos = useExpedienteCliente(open ? cliente.id : null);
  const { unidades, cargando, fallo } = datos;
  /** Diálogo de WhatsApp con plantillas (paso 43). */
  const [mensajeAbierto, setMensajeAbierto] = useState(false);

  /** La unidad abierta en el panel lateral (paso 55) y por qué puerta se entró. `origenPanel` guarda
   *  el botón que lo abrió, para devolverle el foco al cerrar. */
  const [panel, setPanel] = useState<{ vehiculoId: string; seccion: SeccionUnidad } | null>(null);
  const origenPanel = useRef<HTMLElement | null>(null);
  const unidadEnPanel = unidades.find((u) => u.vehiculo.id === panel?.vehiculoId);

  /** Se guarda el id y no la unidad: así el diálogo ve el GPS que trae AHORA, no el de cuando se abrió. */
  const [cambiandoGpsDe, setCambiandoGpsDe] = useState<string | null>(null);
  const unidadCambiandoGps = unidades.find((u) => u.vehiculo.id === cambiandoGpsDe);
  /** A dónde se puede traspasar: unidades sin GPS de cualquier dueño, primero las de este cliente. */
  const vehiculosDestino = useMemo(
    () =>
      cambiandoGpsDe
        ? [...datos.vehiculosPorId.values()]
            .filter((v) => !v.gpsId && v.id !== cambiandoGpsDe && v.estatus !== "Inactivo")
            .sort((a, b) => Number(b.clienteId === cliente.id) - Number(a.clienteId === cliente.id))
            .map((v) => ({
              id: v.id,
              etiqueta: `${v.placas} — ${v.marca} ${v.modelo} · ${v.clienteId === cliente.id ? "de este cliente" : "de otro cliente"}`,
            }))
        : [],
    [cambiandoGpsDe, datos.vehiculosPorId, cliente.id],
  );

  const cuenta = (n: number) => (cargando ? "" : ` (${n})`);
  const pestana = "h-10 min-w-0 px-2 text-[13px] sm:h-9 sm:px-4 sm:text-sm";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-h-pantalla max-w-6xl outline-none flex-col gap-0 overflow-hidden border p-0 shadow-2xl transition-[max-width] duration-normal ease-out",
          // Con el panel abierto la ventana crece en vez de encoger la tabla (paso 55).
          unidadEnPanel && "max-w-[92rem]",
          porEncima && "z-popover",
        )}
        classNameFondo={porEncima ? "z-modal" : undefined}
        // El foco entra a la ventana y no a su primer botón, que es WhatsApp: un Enter de más lo abría.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        <DialogHeader className="border-b bg-card px-4 py-3.5 pr-14 sm:px-5 sm:pr-16">
          <DialogTitle className="text-sm font-semibold sm:text-base">Expediente del cliente</DialogTitle>
          <DialogDescription className="sr-only">Unidades, equipos GPS, pagos y datos personales de {cliente.nombreCompleto}.</DialogDescription>
        </DialogHeader>

        {/* Barra temporal del alta recién hecha: los dos caminos que siguen de verdad son seguir
            capturando gente, o corregir algo de lo que se acaba de escribir. */}
        {recienCreado && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/20 bg-primary/5 px-4 py-2.5 duration-normal ease-out animate-in fade-in slide-in-from-top-1 sm:px-5">
            <p className="flex items-center gap-2 text-xs font-semibold text-primary">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Cliente registrado. Aquí está su expediente.
            </p>
            <div className="flex items-center gap-2">
              {onRegistrarOtro && (
                <Button size="sm" variant="outline" onClick={onRegistrarOtro}>
                  <UserPlus />
                  Registrar otro
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => onEditar(cliente)}>
                <Pencil />
                Editar
              </Button>
            </div>
          </div>
        )}

        {/* Cuerpo + panel lateral (paso 55). `relative` ancla el panel cuando cubre en móvil. */}
        <div className="relative flex min-h-0 flex-1">
          <div className="min-w-0 flex-1 space-y-3 overflow-y-auto bg-muted/10 p-3 sm:space-y-4 sm:p-5">
            <CabeceraExpediente
              cliente={cliente}
              datos={datos}
              onWhatsApp={() => setMensajeAbierto(true)}
              onRegistrarPago={onRegistrarPago && (() => onRegistrarPago(cliente))}
            />
            {fallo ? (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                No se pudieron cargar las unidades y los pagos. Revisa tu internet y vuelve a abrir el expediente.
              </p>
            ) : (
              <ResumenUnidades datos={datos} />
            )}

            <Tabs defaultValue="unidades">
              <TabsList className="grid h-auto w-full grid-cols-[1.15fr_0.85fr_1.35fr] sm:inline-flex sm:w-auto">
                <TabsTrigger value="unidades" className={pestana}>
                  <Car className="hidden h-4 w-4 sm:block" />
                  <span>
                    Unidades<span className="hidden sm:inline"> y GPS</span>
                    {cuenta(unidades.length)}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="pagos" className={pestana}>
                  <Wallet className="hidden h-4 w-4 sm:block" />
                  <span>
                    Pagos<span className="hidden sm:inline">{cuenta(datos.pagos.length)}</span>
                  </span>
                </TabsTrigger>
                <TabsTrigger value="personales" className={pestana}>
                  <IdCard className="hidden h-4 w-4 sm:block" />
                  <span>Datos personales</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="unidades" className="mt-3 sm:mt-4">
                {!fallo && (
                  <UnidadesTab
                    datos={datos}
                    unidadEnPanel={panel?.vehiculoId ?? null}
                    onAbrirPanel={(vehiculoId, seccion, origen) => {
                      origenPanel.current = origen;
                      setPanel({ vehiculoId, seccion });
                    }}
                    // Encima del formulario de alta el diálogo del GPS quedaría tapado: ahí no se ofrece.
                    onCambiarGps={porEncima ? undefined : (v) => setCambiandoGpsDe(v.id)}
                    onEditarVehiculo={onEditarVehiculo}
                  />
                )}
              </TabsContent>
              <TabsContent value="pagos" className="mt-3 sm:mt-4">
                {!fallo && <PagosTab datos={datos} />}
              </TabsContent>
              <TabsContent value="personales" className="mt-3 sm:mt-4">
                <DatosPersonalesTab
                  cliente={cliente}
                  onEditar={() => onEditar(cliente)}
                  onVerEnMapa={() => {
                    onOpenChange(false);
                    navigate(`/mapa?cliente=${cliente.id}`);
                  }}
                />
              </TabsContent>
            </Tabs>
          </div>

          <PanelUnidad
            vehiculo={unidadEnPanel?.vehiculo ?? null}
            gps={unidadEnPanel?.gps ?? null}
            seccion={panel?.seccion ?? "resumen"}
            periodoHoy={cargando ? null : datos.periodoHoy}
            origenRef={origenPanel}
            onCerrar={() => setPanel(null)}
            onEditar={onEditarVehiculo}
            onExpedienteCompleto={onVerVehiculo}
          />
        </div>

        {/* En MÓVIL el pie se esconde mientras el panel de una unidad cubre la pantalla (paso 55):
            estos botones son del CLIENTE y encima del detalle de un vehículo confunden. */}
        <div className={cn("flex-wrap items-center justify-between gap-2 border-t bg-card p-3 sm:px-5", unidadEnPanel ? "hidden lg:flex" : "flex")}>
          <Button type="button" variant="outline" size="sm" className="h-10 lg:h-8" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
          <div className="flex items-center gap-2">
            {onEliminar && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onEliminar(cliente)}
                className="h-10 text-muted-foreground hover:bg-destructive/10 hover:text-destructive lg:h-8"
              >
                <Trash2 />
                Eliminar
              </Button>
            )}
            <Button type="button" size="sm" className="h-10 lg:h-8" onClick={() => onEditar(cliente)}>
              <Pencil />
              Editar cliente
            </Button>
          </div>
        </div>
      </DialogContent>

      {/* Los dos se apilan encima del expediente, sin cerrarlo. */}
      <MensajeWhatsAppDialog open={mensajeAbierto} onOpenChange={setMensajeAbierto} cliente={cliente} vehiculos={unidades.map((u) => u.vehiculo)} />
      <GpsAssignDialog
        open={!!unidadCambiandoGps}
        onOpenChange={(abierto) => !abierto && setCambiandoGpsDe(null)}
        vehiculo={unidadCambiandoGps?.vehiculo ?? null}
        gpsInstalado={unidadCambiandoGps?.gps ?? null}
        vehiculosDestino={vehiculosDestino}
      />
    </Dialog>
  );
}
