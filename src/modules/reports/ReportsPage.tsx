import { useEffect, useMemo, useState } from "react";
import { Car, CreditCard, History, Radio, Receipt, Users, Wrench, SatelliteDish } from "lucide-react";
import { toast } from "sonner";

import { PageContainer } from "@/components/layout/PageContainer";
import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ClientesReportTab,
  EstadoCuentaReportTab,
  HistorialReportTab,
  InventarioReportTab,
  MantenimientosReportTab,
  MonitoreoReportTab,
  PagosReportTab,
  VehiculosReportTab,
} from "@/modules/reports/ReportTabs";
import { subscribeClientes } from "@/services/clienteService";
import { subscribeDispositivosGps } from "@/services/gpsService";
import { subscribeHistorialTraspasos } from "@/services/historialGpsService";
import { subscribeMantenimientos, subscribeMantenimientosOperativos } from "@/services/mantenimientoService";
import { subscribePagos, subscribePagosDesde } from "@/services/pagoService";
import { CORTE_12_MESES } from "@/lib/ventanas";
import { listarStaffActivo } from "@/services/usuarioService";
import { subscribeVehiculos } from "@/services/vehiculoService";
import type { Cliente, DispositivoGps, HistorialGpsTraspaso, Mantenimiento, Pago, Usuario, Vehiculo } from "@/types";
import { periodoDeFecha } from "@/utils/facturacion";

/**
 * Módulo de Reportes: exportación a PDF/Excel de las colecciones principales más el estado de
 * cuenta, cada una en su
 * propia pestaña con búsqueda/filtro — "lo que ves filtrado es lo que se exporta" (ver
 * ReportTable.tsx y reportService.ts). Todas las suscripciones viven aquí arriba y se pasan como
 * props a cada pestaña, para no repetir 5 veces la misma lectura de Firestore.
 */
/** Aviso de ventana (paso 53): dice qué parte del histórico está cargada y ofrece traerlo todo. */
function BandaHistorial({ texto, completo, onCargarTodo }: { texto: string; completo: boolean; onCargarTodo: () => void }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2" data-banda-historial="">
      <p className="min-w-0 flex-1 text-xs text-muted-foreground">
        {completo ? (
          <>Mostrando <span className="font-semibold text-foreground">todo el histórico</span>. El reporte exporta lo que ves.</>
        ) : (
          <>Mostrando <span className="font-semibold text-foreground">{texto}</span>. El reporte exporta lo que ves — para el histórico completo usa el botón.</>
        )}
      </p>
      {!completo && (
        <Button variant="outline" size="sm" className="h-8 rounded-lg text-xs" onClick={onCargarTodo}>
          Cargar todo el histórico
        </Button>
      )}
    </div>
  );
}

export default function ReportsPage() {
  // La pestaña activa vive en la URL. Antes era `defaultValue` (no controlado): al ir a otro
  // módulo y volver, o al recargar, siempre se regresaba a la primera pestaña.
  const [pestana, setPestana] = useFiltroEnUrl<string>("tab", "vehiculos");

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [dispositivos, setDispositivos] = useState<DispositivoGps[]>([]);
  const [mantenimientos, setMantenimientos] = useState<Mantenimiento[]>([]);
  const [historial, setHistorial] = useState<HistorialGpsTraspaso[]>([]);
  const [tecnicos, setTecnicos] = useState<Usuario[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  // "Hoy" en formato "YYYY-MM". Se fija al llegar la primera instantánea de pagos y nunca dentro
  // de un useMemo — misma razón que en Finanzas (ver la nota de pureza en facturacion.ts).
  const [periodoHoy, setPeriodoHoy] = useState<string | null>(null);
  /**
   * Paso 53: por defecto los reportes cargan 12 meses de pagos y la vista operativa de
   * mantenimientos (abiertos + 3 meses). El botón «cargar todo» de cada pestaña trae el resto —
   * un reporte de TODO el histórico se paga solo cuando de verdad se exporta, no en cada visita.
   */
  const [todoElHistorial, setTodoElHistorial] = useState(false);
  /** "Ahora" para el reporte de monitoreo. Se fija al llegar los datos, nunca en el render
   *  (misma regla de pureza que en facturacion.ts). */
  const [ahora, setAhora] = useState(0);

  const [cargado, setCargado] = useState({
    clientes: false,
    vehiculos: false,
    dispositivos: false,
    mantenimientos: false,
    historial: false,
    pagos: false,
  });
  const cargando = !Object.values(cargado).every(Boolean);

  useEffect(() => {
    function marcarCargado(clave: keyof typeof cargado) {
      setCargado((actual) => (actual[clave] ? actual : { ...actual, [clave]: true }));
    }
    function manejarError(nombre: string) {
      return (error: unknown) => {
        console.error(error);
        toast.error(`No se pudo cargar ${nombre} para el reporte.`);
      };
    }

    const unsubClientes = subscribeClientes((data) => {
      setClientes(data);
      marcarCargado("clientes");
    }, manejarError("los clientes"));
    const unsubVehiculos = subscribeVehiculos((data) => {
      setVehiculos(data);
      marcarCargado("vehiculos");
    }, manejarError("los vehículos"));
    const unsubDispositivos = subscribeDispositivosGps((data) => {
      setDispositivos(data);
      setAhora(Date.now());
      marcarCargado("dispositivos");
    }, manejarError("el inventario de GPS"));
    const suscribirMantenimientos = todoElHistorial ? subscribeMantenimientos : subscribeMantenimientosOperativos;
    const unsubMantenimientos = suscribirMantenimientos((data) => {
      setMantenimientos(data);
      marcarCargado("mantenimientos");
    }, manejarError("los mantenimientos"));
    const unsubHistorial = subscribeHistorialTraspasos((data) => {
      setHistorial(data);
      marcarCargado("historial");
    }, manejarError("el historial de traspasos"));
    const alLlegarPagos = (data: Pago[]) => {
      setPagos(data);
      setPeriodoHoy(periodoDeFecha(new Date()));
      marcarCargado("pagos");
    };
    // El corte de 12 meses viene de lib/ventanas.ts — la MISMA consulta que puede tener abierta
    // Finanzas, así que Firestore comparte el listener en vez de duplicar la descarga.
    const unsubPagos = todoElHistorial
      ? subscribePagos(alLlegarPagos, manejarError("los pagos"))
      : subscribePagosDesde(CORTE_12_MESES, alLlegarPagos, manejarError("los pagos"));
    listarStaffActivo()
      .then(setTecnicos)
      .catch((error) => console.error(error));

    return () => {
      unsubClientes();
      unsubVehiculos();
      unsubDispositivos();
      unsubMantenimientos();
      unsubHistorial();
      unsubPagos();
    };
  }, [todoElHistorial]);

  const clientesPorId = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);
  const vehiculosPorId = useMemo(() => new Map(vehiculos.map((v) => [v.id, v])), [vehiculos]);
  const dispositivosPorId = useMemo(() => new Map(dispositivos.map((d) => [d.id, d])), [dispositivos]);
  const tecnicosPorId = useMemo(() => new Map(tecnicos.map((t) => [t.uid, t])), [tecnicos]);

  return (
    <PageContainer title="Reportes" description="Qué está pasando en cada área, con las cifras clave arriba — y todo exportable a PDF y Excel.">
      <Tabs value={pestana} onValueChange={setPestana}>
        <div className="overflow-x-auto pt-3 pb-1">
          <TabsList className="w-max min-w-full sm:w-fit sm:min-w-0">
          {/* Primera a propósito (paso 59): «¿qué no estoy viendo?» es la pregunta que se hace
              todos los días; el padrón de vehículos se consulta mucho menos. */}
          <TabsTrigger value="monitoreo">
            <SatelliteDish className="h-3.5 w-3.5" />
            Sin monitoreo
          </TabsTrigger>
          <TabsTrigger value="vehiculos">
            <Car className="h-3.5 w-3.5" />
            Vehículos
          </TabsTrigger>
          <TabsTrigger value="clientes">
            <Users className="h-3.5 w-3.5" />
            Clientes
          </TabsTrigger>
          <TabsTrigger value="inventario">
            <Radio className="h-3.5 w-3.5" />
            Inventario GPS
          </TabsTrigger>
          <TabsTrigger value="mantenimientos">
            <Wrench className="h-3.5 w-3.5" />
            Mantenimientos
          </TabsTrigger>
          <TabsTrigger value="historial">
            <History className="h-3.5 w-3.5" />
            Historial de traspasos
          </TabsTrigger>
          <TabsTrigger value="pagos">
            <CreditCard className="h-3.5 w-3.5" />
            Pagos
          </TabsTrigger>
          <TabsTrigger value="estado-cuenta">
            <Receipt className="h-3.5 w-3.5" />
            Estado de cuenta
          </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="monitoreo">
          <MonitoreoReportTab
            vehiculos={vehiculos}
            dispositivos={dispositivos}
            clientes={clientes}
            ahora={ahora}
            cargando={cargando}
          />
        </TabsContent>

        <TabsContent value="vehiculos">
          <VehiculosReportTab vehiculos={vehiculos} clientesPorId={clientesPorId} dispositivosPorId={dispositivosPorId} cargando={cargando} />
        </TabsContent>

        <TabsContent value="clientes">
          <ClientesReportTab clientes={clientes} vehiculos={vehiculos} cargando={cargando} />
        </TabsContent>

        <TabsContent value="inventario">
          <InventarioReportTab dispositivos={dispositivos} vehiculosPorId={vehiculosPorId} cargando={cargando} />
        </TabsContent>

        <TabsContent value="mantenimientos">
          <BandaHistorial texto="órdenes abiertas + últimos 3 meses" completo={todoElHistorial} onCargarTodo={() => setTodoElHistorial(true)} />
          <MantenimientosReportTab
            mantenimientos={mantenimientos}
            vehiculosPorId={vehiculosPorId}
            tecnicosPorId={tecnicosPorId}
            cargando={cargando}
          />
        </TabsContent>

        <TabsContent value="historial">
          <HistorialReportTab historial={historial} vehiculosPorId={vehiculosPorId} tecnicosPorId={tecnicosPorId} cargando={cargando} />
        </TabsContent>

        <TabsContent value="pagos">
          <BandaHistorial texto="los últimos 12 meses de pagos" completo={todoElHistorial} onCargarTodo={() => setTodoElHistorial(true)} />
          <PagosReportTab pagos={pagos} clientesPorId={clientesPorId} vehiculosPorId={vehiculosPorId} cargando={cargando} />
        </TabsContent>

        <TabsContent value="estado-cuenta">
          {/* Paso 53: el estado de cuenta sale de vehiculo.periodosPagados — ya no necesita pagos. */}
          <EstadoCuentaReportTab clientes={clientes} vehiculos={vehiculos} periodoHoy={periodoHoy} cargando={cargando} />
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
