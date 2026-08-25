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
import { etiquetaPeriodo } from "@/utils/facturacion";
import { formatFecha, formatMoneda } from "@/utils/format";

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
    const texto = busqueda.trim().toLowerCase();
    return vehiculos.filter((v) => {
      if (filtroEstatus !== "Todos" && v.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      const cliente = clientesPorId.get(v.clienteId);
      return (
        v.placas.toLowerCase().includes(texto) ||
        v.marca.toLowerCase().includes(texto) ||
        v.modelo.toLowerCase().includes(texto) ||
        (v.numeroEconomico ?? "").toLowerCase().includes(texto) ||
        (cliente?.nombreCompleto ?? "").toLowerCase().includes(texto)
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
              placeholder="Buscar por placa, marca, modelo o cliente…"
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
          vacioMensaje="No hay vehículos que coincidan con los filtros."
          onExportarPDF={() => exportarPDF("Reporte de vehículos", COLUMNAS_VEHICULOS, filas, nombreConFecha("vehiculos"))}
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
    const texto = busqueda.trim().toLowerCase();
    return clientes.filter((c) => {
      if (filtroEstatus !== "Todos" && c.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      return (
        c.nombreCompleto.toLowerCase().includes(texto) ||
        (c.empresaRazonSocial ?? "").toLowerCase().includes(texto) ||
        c.telefono.toLowerCase().includes(texto) ||
        (c.correo ?? "").toLowerCase().includes(texto)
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
              placeholder="Buscar por nombre, empresa, teléfono o correo…"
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
    const texto = busqueda.trim().toLowerCase();
    return dispositivos.filter((d) => {
      if (filtroEstatus !== "Todos" && d.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      return (
        d.imei.toLowerCase().includes(texto) ||
        d.marcaModelo.toLowerCase().includes(texto) ||
        (d.simCardNumero ?? "").toLowerCase().includes(texto)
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
              placeholder="Buscar por IMEI, marca/modelo o SIM…"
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
    const texto = busqueda.trim().toLowerCase();
    return mantenimientos.filter((m) => {
      if (filtroEstatus !== "Todos" && m.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      const vehiculo = vehiculosPorId.get(m.vehiculoId);
      const tecnico = m.tecnicoId ? tecnicosPorId.get(m.tecnicoId) : null;
      return (
        (vehiculo?.placas ?? "").toLowerCase().includes(texto) ||
        TIPO_SERVICIO_MANTENIMIENTO_LABELS[m.tipoServicio].toLowerCase().includes(texto) ||
        (tecnico?.nombre ?? "").toLowerCase().includes(texto) ||
        (m.observaciones ?? "").toLowerCase().includes(texto)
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
              placeholder="Buscar por placa, servicio o técnico…"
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
    const texto = busqueda.trim().toLowerCase();
    return historial.filter((h) => {
      if (filtroEvento !== "Todos" && h.tipoEvento !== filtroEvento) return false;
      if (!texto) return true;
      return h.imei.toLowerCase().includes(texto) || (h.motivo ?? "").toLowerCase().includes(texto);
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
              placeholder="Buscar por IMEI o motivo…"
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
    const texto = busqueda.trim().toLowerCase();
    return pagos.filter((p) => {
      if (filtroConcepto !== "Todos" && p.concepto !== filtroConcepto) return false;
      if (!texto) return true;
      const cliente = clientesPorId.get(p.clienteId);
      return (
        (cliente?.nombreCompleto ?? "").toLowerCase().includes(texto) ||
        (p.referencia ?? "").toLowerCase().includes(texto) ||
        p.vehiculoIds.some((id) => (vehiculosPorId.get(id)?.placas ?? "").toLowerCase().includes(texto))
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
              placeholder="Buscar por cliente, placa o referencia…"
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
          vacioMensaje="No hay pagos que coincidan con los filtros."
          onExportarPDF={() => exportarPDF("Reporte de pagos", COLUMNAS_PAGOS, filas, nombreConFecha("pagos"))}
          onExportarExcel={() => exportarExcel("Pagos", COLUMNAS_PAGOS, filas, nombreConFecha("pagos"))}
        />
      </CardContent>
    </Card>
  );
}
