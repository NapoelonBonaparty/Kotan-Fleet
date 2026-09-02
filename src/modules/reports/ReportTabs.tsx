import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ReportTable } from "@/modules/reports/ReportTable";
import { exportarExcel, exportarPDF, nombreConFecha } from "@/services/reportService";
import {
  CONCEPTO_PAGO_LABELS,
  CONCEPTOS_PAGO,
  ESTATUS_GPS_LABELS,
  ESTATUS_MANTENIMIENTO_LABELS,
  METODO_PAGO_LABELS,
  TIPO_EVENTO_GPS_LABELS,
  TIPO_SERVICIO_MANTENIMIENTO_LABELS,
  type Cliente,
  type ConceptoPago,
  type DispositivoGps,
  type EstatusCliente,
  type EstatusGPS,
  type EstatusMantenimiento,
  type EstatusVehiculo,
  type HistorialGpsTraspaso,
  type Mantenimiento,
  type Pago,
  type TipoEventoGPS,
  type Usuario,
  type Vehiculo,
} from "@/types";
import { calcularResumenFinanzas, etiquetaPeriodo } from "@/utils/facturacion";
import { calcularSinMonitoreo, type GravedadMonitoreo } from "@/utils/monitoreo";
import { coincideTelefono, formatFecha, formatMoneda, incluyeTexto, normalizarTexto } from "@/utils/format";

// ---------- Vehículos ----------

const COLUMNAS_VEHICULOS = ["Placas", "Marca", "Modelo", "Año", "Tipo", "Cliente", "GPS", "Estatus"];

interface VehiculosReportTabProps {
  vehiculos: Vehiculo[];
  clientesPorId: Map<string, Cliente>;
  dispositivosPorId: Map<string, DispositivoGps>;
  cargando: boolean;
}

export function VehiculosReportTab({ vehiculos, clientesPorId, dispositivosPorId, cargando }: VehiculosReportTabProps) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<"Todos" | EstatusVehiculo>("Todos");

  const filtrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return vehiculos.filter((v) => {
      if (filtroEstatus !== "Todos" && v.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      const cliente = clientesPorId.get(v.clienteId);
      return (
        incluyeTexto(v.placas, texto) ||
        incluyeTexto(v.marca, texto) ||
        incluyeTexto(v.modelo, texto) ||
        incluyeTexto((v.numeroEconomico ?? ""), texto) ||
        incluyeTexto((cliente?.nombreCompleto ?? ""), texto)
      );
    });
  }, [vehiculos, busqueda, filtroEstatus, clientesPorId]);

  const filas = useMemo(
    () =>
      filtrados.map((v) => {
        const cliente = clientesPorId.get(v.clienteId);
        const gps = v.gpsId ? dispositivosPorId.get(v.gpsId) : null;
        return [v.placas, v.marca, v.modelo, v.anio, v.tipoVehiculo, cliente?.nombreCompleto ?? "—", gps ? gps.imei : "Sin GPS", v.estatus];
      }),
    [filtrados, clientesPorId, dispositivosPorId],
  );

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por placa, marca, modelo o cliente…"
              className="pl-9"
            />
          </div>
          <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as "Todos" | EstatusVehiculo)}>
            <SelectTrigger className="sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todos">Todos</SelectItem>
              <SelectItem value="Activo">Activos</SelectItem>
              <SelectItem value="Inactivo">Inactivos</SelectItem>
              <SelectItem value="En Taller">En taller</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <ReportTable
          columnas={COLUMNAS_VEHICULOS}
          filas={filas}
          cargando={cargando}
          descripcion="El padrón de unidades: qué hay, de quién es cada una y si trae rastreador."
          resumen={[
            { etiqueta: "Unidades listadas", valor: filtrados.length },
            { etiqueta: "Activas", valor: filtrados.filter((v) => v.estatus === "Activo").length },
            { etiqueta: "En taller", valor: filtrados.filter((v) => v.estatus === "En Taller").length, alerta: true },
            { etiqueta: "Sin rastreador", valor: filtrados.filter((v) => !v.gpsId).length, alerta: true },
          ]}
          vacioMensaje="No hay vehículos que coincidan con los filtros."
          onExportarPDF={() =>
            exportarPDF("Reporte de vehículos", COLUMNAS_VEHICULOS, filas, nombreConFecha("vehiculos"), [
              { etiqueta: "Unidades listadas", valor: filtrados.length },
              { etiqueta: "Activas", valor: filtrados.filter((v) => v.estatus === "Activo").length },
              { etiqueta: "En taller", valor: filtrados.filter((v) => v.estatus === "En Taller").length },
              { etiqueta: "Sin rastreador", valor: filtrados.filter((v) => !v.gpsId).length },
            ])
          }
          onExportarExcel={() => exportarExcel("Vehículos", COLUMNAS_VEHICULOS, filas, nombreConFecha("vehiculos"))}
        />
      </CardContent>
    </Card>
  );
}

// ---------- Clientes ----------

const COLUMNAS_CLIENTES = ["Nombre", "Empresa / Razón social", "RFC", "Teléfono", "Correo", "Tipo", "Vehículos", "Estatus"];

interface ClientesReportTabProps {
  clientes: Cliente[];
  vehiculos: Vehiculo[];
  cargando: boolean;
}

export function ClientesReportTab({ clientes, vehiculos, cargando }: ClientesReportTabProps) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<"Todos" | EstatusCliente>("Todos");

  const vehiculosPorCliente = useMemo(() => {
    const conteo = new Map<string, number>();
    vehiculos.forEach((v) => conteo.set(v.clienteId, (conteo.get(v.clienteId) ?? 0) + 1));
    return conteo;
  }, [vehiculos]);

  const filtrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return clientes.filter((c) => {
      if (filtroEstatus !== "Todos" && c.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      return (
        incluyeTexto(c.nombreCompleto, texto) ||
        incluyeTexto((c.empresaRazonSocial ?? ""), texto) ||
        coincideTelefono(c.telefono, busqueda) ||
        incluyeTexto((c.correo ?? ""), texto)
      );
    });
  }, [clientes, busqueda, filtroEstatus]);

  const filas = useMemo(
    () =>
      filtrados.map((c) => [
        c.nombreCompleto,
        c.empresaRazonSocial ?? "—",
        c.rfc ?? "—",
        c.telefono,
        c.correo ?? "—",
        c.tipoCliente,
        vehiculosPorCliente.get(c.id) ?? 0,
        c.estatus,
      ]),
    [filtrados, vehiculosPorCliente],
  );

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por nombre, empresa, teléfono o correo…"
              className="pl-9"
            />
          </div>
          <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as "Todos" | EstatusCliente)}>
            <SelectTrigger className="sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todos">Todos</SelectItem>
              <SelectItem value="Activo">Activos</SelectItem>
              <SelectItem value="Inactivo">Inactivos</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <ReportTable
          columnas={COLUMNAS_CLIENTES}
          filas={filas}
          cargando={cargando}
          descripcion="El padrón de clientes y cuántas unidades tiene cada uno."
          resumen={[
            { etiqueta: "Clientes listados", valor: filtrados.length },
            { etiqueta: "Activos", valor: filtrados.filter((c) => c.estatus === "Activo").length },
            { etiqueta: "Con unidades", valor: filtrados.filter((c) => vehiculos.some((v) => v.clienteId === c.id)).length },
            { etiqueta: "Sin unidades", valor: filtrados.filter((c) => !vehiculos.some((v) => v.clienteId === c.id)).length, alerta: true },
          ]}
          vacioMensaje="No hay clientes que coincidan con los filtros."
          onExportarPDF={() => exportarPDF("Reporte de clientes", COLUMNAS_CLIENTES, filas, nombreConFecha("clientes"))}
          onExportarExcel={() => exportarExcel("Clientes", COLUMNAS_CLIENTES, filas, nombreConFecha("clientes"))}
        />
      </CardContent>
    </Card>
  );
}

// ---------- Inventario GPS ----------

const COLUMNAS_INVENTARIO = ["IMEI", "Marca / Modelo", "SIM", "Vehículo asignado", "Ingreso", "Estatus"];
const ESTATUS_GPS_ORDEN: EstatusGPS[] = ["EN_STOCK", "INSTALADO", "EN_REPARACION", "BAJA_DEFECTUOSO", "EXTRAVIADO"];

interface InventarioReportTabProps {
  dispositivos: DispositivoGps[];
  vehiculosPorId: Map<string, Vehiculo>;
  cargando: boolean;
}

export function InventarioReportTab({ dispositivos, vehiculosPorId, cargando }: InventarioReportTabProps) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<"Todos" | EstatusGPS>("Todos");

  const filtrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return dispositivos.filter((d) => {
      if (filtroEstatus !== "Todos" && d.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      return (
        incluyeTexto(d.imei, texto) ||
        incluyeTexto(d.marcaModelo, texto) ||
        incluyeTexto((d.simCardNumero ?? ""), texto)
      );
    });
  }, [dispositivos, busqueda, filtroEstatus]);

  const filas = useMemo(
    () =>
      filtrados.map((d) => {
        const vehiculo = d.vehiculoId ? vehiculosPorId.get(d.vehiculoId) : null;
        const sim = d.simCardNumero ? `${d.simCardNumero}${d.simCarrier ? ` (${d.simCarrier})` : ""}` : "—";
        return [d.imei, d.marcaModelo, sim, vehiculo?.placas ?? "—", formatFecha(d.fechaIngreso), ESTATUS_GPS_LABELS[d.estatus]];
      }),
    [filtrados, vehiculosPorId],
  );

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por IMEI, marca/modelo o SIM…"
              className="pl-9"
            />
          </div>
          <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as "Todos" | EstatusGPS)}>
            <SelectTrigger className="sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todos">Todos</SelectItem>
              {ESTATUS_GPS_ORDEN.map((estatus) => (
                <SelectItem key={estatus} value={estatus}>
                  {ESTATUS_GPS_LABELS[estatus]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <ReportTable
          columnas={COLUMNAS_INVENTARIO}
          filas={filas}
          cargando={cargando}
          descripcion="El inventario de rastreadores: dónde está cada equipo y en qué estado."
          resumen={[
            { etiqueta: "Equipos listados", valor: filtrados.length },
            { etiqueta: "Instalados", valor: filtrados.filter((d) => d.estatus === "INSTALADO").length },
            { etiqueta: "En stock", valor: filtrados.filter((d) => d.estatus === "EN_STOCK").length },
            {
              etiqueta: "Fuera de servicio",
              valor: filtrados.filter((d) => d.estatus === "EN_REPARACION" || d.estatus === "BAJA_DEFECTUOSO" || d.estatus === "EXTRAVIADO").length,
              alerta: true,
            },
          ]}
          vacioMensaje="No hay dispositivos GPS que coincidan con los filtros."
          onExportarPDF={() => exportarPDF("Reporte de inventario GPS", COLUMNAS_INVENTARIO, filas, nombreConFecha("inventario_gps"))}
          onExportarExcel={() => exportarExcel("Inventario GPS", COLUMNAS_INVENTARIO, filas, nombreConFecha("inventario_gps"))}
        />
      </CardContent>
    </Card>
  );
}

// ---------- Mantenimientos ----------

const COLUMNAS_MANTENIMIENTOS = ["Vehículo", "Servicio", "Técnico", "Programado", "Realizado", "Estatus", "Observaciones"];

interface MantenimientosReportTabProps {
  mantenimientos: Mantenimiento[];
  vehiculosPorId: Map<string, Vehiculo>;
  tecnicosPorId: Map<string, Usuario>;
  cargando: boolean;
}

export function MantenimientosReportTab({ mantenimientos, vehiculosPorId, tecnicosPorId, cargando }: MantenimientosReportTabProps) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<"Todos" | EstatusMantenimiento>("Todos");

  const filtrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return mantenimientos.filter((m) => {
      if (filtroEstatus !== "Todos" && m.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      const vehiculo = vehiculosPorId.get(m.vehiculoId);
      const tecnico = m.tecnicoId ? tecnicosPorId.get(m.tecnicoId) : null;
      return (
        incluyeTexto((vehiculo?.placas ?? ""), texto) ||
        incluyeTexto(TIPO_SERVICIO_MANTENIMIENTO_LABELS[m.tipoServicio], texto) ||
        incluyeTexto((tecnico?.nombre ?? ""), texto) ||
        incluyeTexto((m.observaciones ?? ""), texto)
      );
    });
  }, [mantenimientos, busqueda, filtroEstatus, vehiculosPorId, tecnicosPorId]);

  const filas = useMemo(
    () =>
      filtrados.map((m) => {
        const vehiculo = vehiculosPorId.get(m.vehiculoId);
        const tecnico = m.tecnicoId ? tecnicosPorId.get(m.tecnicoId) : null;
        return [
          vehiculo?.placas ?? "—",
          TIPO_SERVICIO_MANTENIMIENTO_LABELS[m.tipoServicio],
          tecnico?.nombre ?? "Sin asignar",
          formatFecha(m.fechaProgramada),
          formatFecha(m.fechaRealizada),
          ESTATUS_MANTENIMIENTO_LABELS[m.estatus],
          m.observaciones ?? "—",
        ];
      }),
    [filtrados, vehiculosPorId, tecnicosPorId],
  );

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por placa, servicio o técnico…"
              className="pl-9"
            />
          </div>
          <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as "Todos" | EstatusMantenimiento)}>
            <SelectTrigger className="sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todos">Todos</SelectItem>
              <SelectItem value="PENDIENTE">Pendientes</SelectItem>
              <SelectItem value="EN_PROCESO">En proceso</SelectItem>
              <SelectItem value="COMPLETADO">Completados</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <ReportTable
          columnas={COLUMNAS_MANTENIMIENTOS}
          filas={filas}
          cargando={cargando}
          descripcion="Las órdenes de trabajo: qué se hizo, quién lo hizo y qué sigue pendiente."
          resumen={[
            { etiqueta: "Órdenes listadas", valor: filtrados.length },
            { etiqueta: "Completadas", valor: filtrados.filter((m) => m.estatus === "COMPLETADO").length },
            { etiqueta: "En proceso", valor: filtrados.filter((m) => m.estatus === "EN_PROCESO").length },
            { etiqueta: "Pendientes", valor: filtrados.filter((m) => m.estatus === "PENDIENTE").length, alerta: true },
          ]}
          vacioMensaje="No hay mantenimientos que coincidan con los filtros."
          onExportarPDF={() => exportarPDF("Reporte de mantenimientos", COLUMNAS_MANTENIMIENTOS, filas, nombreConFecha("mantenimientos"))}
          onExportarExcel={() => exportarExcel("Mantenimientos", COLUMNAS_MANTENIMIENTOS, filas, nombreConFecha("mantenimientos"))}
        />
      </CardContent>
    </Card>
  );
}

// ---------- Historial de traspasos GPS ----------

const COLUMNAS_HISTORIAL = ["Fecha", "Evento", "IMEI", "Vehículo anterior", "Vehículo nuevo", "Técnico", "Motivo"];
const TIPO_EVENTO_ORDEN: TipoEventoGPS[] = ["ALTA_INVENTARIO", "INSTALACION", "CAMBIO_GPS_DESMONTE", "TRASPASO_VEHICULO", "BAJA"];

interface HistorialReportTabProps {
  historial: HistorialGpsTraspaso[];
  vehiculosPorId: Map<string, Vehiculo>;
  tecnicosPorId: Map<string, Usuario>;
  cargando: boolean;
}

export function HistorialReportTab({ historial, vehiculosPorId, tecnicosPorId, cargando }: HistorialReportTabProps) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroEvento, setFiltroEvento] = useState<"Todos" | TipoEventoGPS>("Todos");

  const filtrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return historial.filter((h) => {
      if (filtroEvento !== "Todos" && h.tipoEvento !== filtroEvento) return false;
      if (!texto) return true;
      return incluyeTexto(h.imei, texto) || incluyeTexto((h.motivo ?? ""), texto);
    });
  }, [historial, busqueda, filtroEvento]);

  const filas = useMemo(
    () =>
      filtrados.map((h) => [
        formatFecha(h.fechaEvento),
        TIPO_EVENTO_GPS_LABELS[h.tipoEvento],
        h.imei,
        h.vehiculoAnteriorId ? (vehiculosPorId.get(h.vehiculoAnteriorId)?.placas ?? "—") : "—",
        h.vehiculoNuevoId ? (vehiculosPorId.get(h.vehiculoNuevoId)?.placas ?? "—") : "—",
        h.tecnicoId ? (tecnicosPorId.get(h.tecnicoId)?.nombre ?? "—") : "—",
        h.motivo || "—",
      ]),
    [filtrados, vehiculosPorId, tecnicosPorId],
  );

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <p className="text-xs text-muted-foreground">
          Bitácora de instalaciones, desmontes y traspasos de GPS — muestra los últimos {historial.length} eventos registrados.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por IMEI o motivo…"
              className="pl-9"
            />
          </div>
          <Select value={filtroEvento} onValueChange={(v) => setFiltroEvento(v as "Todos" | TipoEventoGPS)}>
            <SelectTrigger className="sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todos">Todos los eventos</SelectItem>
              {TIPO_EVENTO_ORDEN.map((evento) => (
                <SelectItem key={evento} value={evento}>
                  {TIPO_EVENTO_GPS_LABELS[evento]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <ReportTable
          columnas={COLUMNAS_HISTORIAL}
          filas={filas}
          cargando={cargando}
          descripcion="La bitácora de los equipos: altas, instalaciones, desmontes y traspasos entre unidades."
          resumen={[
            { etiqueta: "Eventos listados", valor: filtrados.length },
            { etiqueta: "Instalaciones", valor: filtrados.filter((h) => h.tipoEvento === "INSTALACION").length },
            { etiqueta: "Desmontes / cambios", valor: filtrados.filter((h) => h.tipoEvento === "CAMBIO_GPS_DESMONTE").length },
            { etiqueta: "Traspasos", valor: filtrados.filter((h) => h.tipoEvento === "TRASPASO_VEHICULO").length },
          ]}
          vacioMensaje="No hay eventos que coincidan con los filtros."
          onExportarPDF={() => exportarPDF("Historial de traspasos GPS", COLUMNAS_HISTORIAL, filas, nombreConFecha("historial_gps"))}
          onExportarExcel={() => exportarExcel("Historial GPS", COLUMNAS_HISTORIAL, filas, nombreConFecha("historial_gps"))}
        />
      </CardContent>
    </Card>
  );
}

// ---------- Pagos ----------

const COLUMNAS_PAGOS = ["Fecha", "Cliente", "Vehículo(s)", "Concepto", "Período(s)", "Monto", "Método", "Referencia"];

interface PagosReportTabProps {
  pagos: Pago[];
  clientesPorId: Map<string, Cliente>;
  vehiculosPorId: Map<string, Vehiculo>;
  cargando: boolean;
}

/** Ledger de cobros — complementa el "Estado de cuenta" del módulo de Finanzas, que no se exporta aquí (ver PROJECT_SPEC.md sección 9.8). */
export function PagosReportTab({ pagos, clientesPorId, vehiculosPorId, cargando }: PagosReportTabProps) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroConcepto, setFiltroConcepto] = useState<"Todos" | ConceptoPago>("Todos");

  const filtrados = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return pagos.filter((p) => {
      if (filtroConcepto !== "Todos" && p.concepto !== filtroConcepto) return false;
      if (!texto) return true;
      const cliente = clientesPorId.get(p.clienteId);
      return (
        incluyeTexto((cliente?.nombreCompleto ?? ""), texto) ||
        incluyeTexto((p.referencia ?? ""), texto) ||
        p.vehiculoIds.some((id) => incluyeTexto((vehiculosPorId.get(id)?.placas ?? ""), texto))
      );
    });
  }, [pagos, busqueda, filtroConcepto, clientesPorId, vehiculosPorId]);

  const filas = useMemo(
    () =>
      filtrados.map((p) => {
        const cliente = clientesPorId.get(p.clienteId);
        const placas = p.vehiculoIds.map((id) => vehiculosPorId.get(id)?.placas ?? "—").join(", ");
        return [
          formatFecha(p.fechaPago),
          cliente?.nombreCompleto ?? "—",
          placas || "General",
          CONCEPTO_PAGO_LABELS[p.concepto],
          p.periodos.map(etiquetaPeriodo).join(", ") || "—",
          formatMoneda(p.monto),
          METODO_PAGO_LABELS[p.metodoPago],
          p.referencia || "—",
        ];
      }),
    [filtrados, clientesPorId, vehiculosPorId],
  );

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por cliente, placa o referencia…"
              className="pl-9"
            />
          </div>
          <Select value={filtroConcepto} onValueChange={(v) => setFiltroConcepto(v as "Todos" | ConceptoPago)}>
            <SelectTrigger className="sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todos">Todos los conceptos</SelectItem>
              {CONCEPTOS_PAGO.map((c) => (
                <SelectItem key={c} value={c}>
                  {CONCEPTO_PAGO_LABELS[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <ReportTable
          columnas={COLUMNAS_PAGOS}
          filas={filas}
          cargando={cargando}
          descripcion="Los cobros registrados: quién pagó, cuánto, cuándo y por qué concepto."
          resumen={[
            { etiqueta: "Cobros listados", valor: filtrados.length },
            { etiqueta: "Total cobrado", valor: formatMoneda(filtrados.reduce((suma, pg) => suma + pg.monto, 0)) },
            { etiqueta: "Mensualidades", valor: filtrados.filter((pg) => pg.concepto === "Mensualidad").length },
            { etiqueta: "Otros conceptos", valor: filtrados.filter((pg) => pg.concepto !== "Mensualidad").length },
          ]}
          vacioMensaje="No hay pagos que coincidan con los filtros."
          onExportarPDF={() => exportarPDF("Reporte de pagos", COLUMNAS_PAGOS, filas, nombreConFecha("pagos"))}
          onExportarExcel={() => exportarExcel("Pagos", COLUMNAS_PAGOS, filas, nombreConFecha("pagos"))}
        />
      </CardContent>
    </Card>
  );
}

// ---------- Estado de cuenta ----------

const COLUMNAS_ESTADO_CUENTA = [
  "Cliente",
  "Empresa",
  "Unidades",
  "Estatus",
  "Meses de atraso",
  "Adeudo",
  "Detalle por unidad",
];

interface EstadoCuentaReportTabProps {
  clientes: Cliente[];
  vehiculos: Vehiculo[];
  /** "YYYY-MM" de hoy. Se calcula fuera del render (ver la nota de pureza en facturacion.ts). */
  periodoHoy: string | null;
  cargando: boolean;
}

/**
 * El estado de cuenta, imprimible.
 *
 * Hasta ahora Reportes solo exportaba la bitácora cruda de pagos: quién pagó qué y cuándo. Lo que
 * de verdad se le manda a un cliente o se lleva a una junta —quién debe, cuántos meses y qué
 * unidades— solo existía dentro de la pantalla de Finanzas, sin forma de imprimirlo ni enviarlo.
 *
 * No recalcula nada por su cuenta: usa el mismo `calcularResumenFinanzas` que el Dashboard y
 * Finanzas, así que los tres números siempre cuadran entre sí. Desde el paso 53 ese cálculo sale
 * del `periodosPagados` de cada vehículo — esta pestaña ya no necesita la colección de pagos.
 */
export function EstadoCuentaReportTab({ clientes, vehiculos, periodoHoy, cargando }: EstadoCuentaReportTabProps) {
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<"Todos" | "Atrasados" | "Al corriente">("Atrasados");

  const resumen = useMemo(
    () => (periodoHoy ? calcularResumenFinanzas(clientes, vehiculos, periodoHoy) : null),
    [clientes, vehiculos, periodoHoy],
  );

  const filtradas = useMemo(() => {
    const texto = normalizarTexto(busqueda);
    return (resumen?.filas ?? [])
      .filter((f) => {
        if (filtro === "Atrasados" && f.resumen.alCorriente) return false;
        if (filtro === "Al corriente" && !f.resumen.alCorriente) return false;
        if (!texto) return true;
        return incluyeTexto(f.cliente.nombreCompleto, texto) || incluyeTexto(f.cliente.empresaRazonSocial ?? "", texto);
      })
      .slice()
      // Mismo orden que en Finanzas: primero quien más debe, y los que están al día hasta abajo.
      .sort((a, b) => {
        if (a.resumen.alCorriente !== b.resumen.alCorriente) return a.resumen.alCorriente ? 1 : -1;
        return b.resumen.montoAdeudado - a.resumen.montoAdeudado;
      });
  }, [resumen, busqueda, filtro]);

  const filas = useMemo(
    () =>
      filtradas.map((f) => {
        const detalle = f.vehiculos
          .filter(({ estado }) => estado.facturable && estado.mesesAtrasados > 0)
          .map(({ vehiculo, estado }) => `${vehiculo.placas}: ${estado.periodosVencidos.map(etiquetaPeriodo).join(", ")}`)
          .join(" | ");
        return [
          f.cliente.nombreCompleto,
          f.cliente.empresaRazonSocial ?? "—",
          f.resumen.vehiculosFacturables,
          f.resumen.alCorriente ? "Al corriente" : "Atrasado",
          f.resumen.alCorriente ? "—" : f.resumen.mesesAtrasoMax,
          formatMoneda(f.resumen.montoAdeudado),
          detalle || "—",
        ];
      }),
    [filtradas],
  );

  const totalAdeudado = useMemo(() => filtradas.reduce((sum, f) => sum + f.resumen.montoAdeudado, 0), [filtradas]);

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              data-busqueda="" title="Atajo: tecla /" placeholder="Buscar por cliente o empresa…"
              className="pl-9"
            />
          </div>
          <Select value={filtro} onValueChange={(v) => setFiltro(v as "Todos" | "Atrasados" | "Al corriente")}>
            <SelectTrigger className="sm:w-48" aria-label="Filtrar el estado de cuenta">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Atrasados">Solo atrasados</SelectItem>
              <SelectItem value="Al corriente">Solo al corriente</SelectItem>
              <SelectItem value="Todos">Todos</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {!cargando && filas.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Suma de lo que se debe con los filtros actuales: <span className="font-semibold text-foreground">{formatMoneda(totalAdeudado)}</span>
          </p>
        )}

        <ReportTable
          columnas={COLUMNAS_ESTADO_CUENTA}
          filas={filas}
          cargando={cargando || !periodoHoy}
          vacioMensaje={
            filtro === "Atrasados"
              ? "Nadie está atrasado con los filtros actuales."
              : "No hay clientes que coincidan con los filtros."
          }
          onExportarPDF={() => exportarPDF("Estado de cuenta", COLUMNAS_ESTADO_CUENTA, filas, nombreConFecha("estado_de_cuenta"))}
          onExportarExcel={() => exportarExcel("Estado de cuenta", COLUMNAS_ESTADO_CUENTA, filas, nombreConFecha("estado_de_cuenta"))}
        />
      </CardContent>
    </Card>
  );
}

// ══════════════════════════════════════════════════════════════════════════════════════════════
// UNIDADES SIN MONITOREO (paso 59)
// ══════════════════════════════════════════════════════════════════════════════════════════════

interface MonitoreoReportTabProps {
  vehiculos: Vehiculo[];
  dispositivos: DispositivoGps[];
  clientes: Cliente[];
  /** "Ahora" en milisegundos, capturado fuera del render (ver la nota de pureza en facturacion.ts). */
  ahora: number;
  cargando: boolean;
}

/**
 * El reporte que responde «¿qué unidades NO estoy viendo?» — y el que se imprime para la junta.
 *
 * ⚠ LO QUE ESTE REPORTE **NO** ES: KOTAN Fleet no recibe posiciones de los GPS. «Sin reportar
 * hace N días» sale de `ultimaComunicacion`, un campo que alguien CAPTURA revisando la plataforma
 * de rastreo (botón «Reportó hoy» en Inventario). Lo que sí sale solo de la base —equipo en
 * reparación, extraviado, unidad sin rastreador, enlace roto— va marcado como deducido. La
 * columna «Origen» dice cuál es cuál en pantalla y en el PDF, para que nadie confunda «el equipo
 * dejó de reportar» con «nadie ha ido a revisarlo».
 */
export function MonitoreoReportTab({ vehiculos, dispositivos, clientes, ahora, cargando }: MonitoreoReportTabProps) {
  const [gravedad, setGravedad] = useState<"Todas" | GravedadMonitoreo>("Todas");
  const [umbral, setUmbral] = useState(3);

  const analisis = useMemo(
    () => calcularSinMonitoreo(vehiculos, dispositivos, clientes, ahora, umbral),
    [vehiculos, dispositivos, clientes, ahora, umbral],
  );

  const filtradas = useMemo(
    () => (gravedad === "Todas" ? analisis.filas : analisis.filas.filter((f) => f.gravedad === gravedad)),
    [analisis, gravedad],
  );

  const columnas = ["Gravedad", "Motivo", "Origen", "Días", "Placas", "Cliente", "Equipo", "IMEI", "Detalle"];
  const filas = useMemo(
    () =>
      filtradas.map((f) => [
        ETIQUETA_GRAVEDAD[f.gravedad],
        f.motivo,
        f.origen === "capturado" ? "Capturado" : "Deducido",
        f.diasSinReportar ?? "—",
        f.placas,
        f.cliente,
        f.equipo,
        f.imei,
        f.detalle,
      ]),
    [filtradas],
  );

  const resumen = [
    { etiqueta: "Unidades vigentes", valor: analisis.totalUnidades },
    { etiqueta: "Monitoreadas", valor: analisis.monitoreadas },
    { etiqueta: "Críticas", valor: analisis.criticos, alerta: true },
    { etiqueta: "Requieren atención", valor: analisis.atencion, alerta: true },
    { etiqueta: "Avisos", valor: analisis.avisos },
    { etiqueta: "Nunca revisadas", valor: analisis.nuncaRevisados, alerta: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={gravedad} onValueChange={(v) => setGravedad(v as typeof gravedad)}>
          <SelectTrigger className="w-full text-xs sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Todas">Toda la gravedad</SelectItem>
            <SelectItem value="critico">Solo críticas</SelectItem>
            <SelectItem value="atencion">Solo las de atención</SelectItem>
            <SelectItem value="aviso">Solo avisos</SelectItem>
          </SelectContent>
        </Select>
        <Select value={String(umbral)} onValueChange={(v) => setUmbral(Number(v))}>
          <SelectTrigger className="w-full text-xs sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="1">Sin reportar desde 1 día</SelectItem>
            <SelectItem value="3">Sin reportar desde 3 días</SelectItem>
            <SelectItem value="7">Sin reportar desde 7 días</SelectItem>
            <SelectItem value="15">Sin reportar desde 15 días</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <ReportTable
        columnas={columnas}
        filas={filas}
        cargando={cargando}
        resumen={resumen}
        descripcion={
          "Unidades activas que no se están viendo. «Días sin reportar» sale de la última revisión CAPTURADA a mano en Inventario " +
          "(KOTAN Fleet no recibe posiciones de los GPS); lo demás —equipo en reparación, extraviado, unidad sin rastreador o enlace roto— " +
          "lo deduce el sistema de sus propios datos. La columna «Origen» dice cuál es cuál."
        }
        vacioMensaje={
          gravedad === "Todas"
            ? "Todas las unidades activas están monitoreadas y con su equipo en orden."
            : "No hay unidades en ese nivel de gravedad."
        }
        onExportarPDF={() => exportarPDF("Unidades sin monitoreo", columnas, filas, nombreConFecha("sin_monitoreo"), resumen)}
        onExportarExcel={() => exportarExcel("Sin monitoreo", columnas, filas, nombreConFecha("sin_monitoreo"))}
      />
    </div>
  );
}

const ETIQUETA_GRAVEDAD: Record<GravedadMonitoreo, string> = {
  critico: "Crítico",
  atencion: "Atención",
  aviso: "Aviso",
};
