import { useEffect, useMemo, useState } from "react";
import { FolderOpen, Loader2, Mail, MapPin, Pencil, Phone, Plus, Search, UserRound } from "lucide-react";
import { toast } from "sonner";

import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClientDetailDialog } from "@/modules/clients/ClientDetailDialog";
import { ClientFormDialog } from "@/modules/clients/ClientFormDialog";
import { setEstatusCliente, subscribeClientes } from "@/services/clienteService";
import type { Cliente, EstatusCliente, TipoCliente } from "@/types";

const TIPO_BADGE: Record<TipoCliente, string> = {
  Particular: "Particular",
  Flotillero: "Flotillero",
  Empresarial: "Empresarial",
};

type FiltroEstatus = "Todos" | EstatusCliente;

export default function ClientsPage() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstatus, setFiltroEstatus] = useState<FiltroEstatus>("Activo");
  const [dialogAbierto, setDialogAbierto] = useState(false);
  const [clienteEditando, setClienteEditando] = useState<Cliente | null>(null);
  const [clienteViendoDetalle, setClienteViendoDetalle] = useState<Cliente | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeClientes(
      (data) => {
        setClientes(data);
        setCargando(false);
      },
      (error) => {
        console.error(error);
        toast.error("No se pudo cargar la lista de clientes.");
        setCargando(false);
      },
    );
    return unsubscribe;
  }, []);

  const clientesFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return clientes.filter((c) => {
      if (filtroEstatus !== "Todos" && c.estatus !== filtroEstatus) return false;
      if (!texto) return true;
      return (
        c.nombreCompleto.toLowerCase().includes(texto) ||
        c.telefono.includes(texto) ||
        (c.rfc ?? "").toLowerCase().includes(texto) ||
        (c.correo ?? "").toLowerCase().includes(texto) ||
        (c.empresaRazonSocial ?? "").toLowerCase().includes(texto)
      );
    });
  }, [clientes, busqueda, filtroEstatus]);

  function abrirNuevo() {
    setClienteEditando(null);
    setDialogAbierto(true);
  }

  function abrirEditar(cliente: Cliente) {
    setClienteEditando(cliente);
    setDialogAbierto(true);
  }

  function abrirDetalle(cliente: Cliente) {
    setClienteViendoDetalle(cliente);
  }

  async function toggleEstatus(cliente: Cliente) {
    const nuevo: EstatusCliente = cliente.estatus === "Activo" ? "Inactivo" : "Activo";
    try {
      await setEstatusCliente(cliente.id, nuevo);
      toast.success(nuevo === "Activo" ? "Cliente reactivado." : "Cliente desactivado.");
    } catch (error) {
      console.error(error);
      toast.error("No se pudo actualizar el estatus del cliente.");
    }
  }

  return (
    <PageContainer
      title="Clientes"
      description="Particulares, flotillas y empresas dadas de alta en KOTAN."
      actions={
        <Button size="sm" onClick={abrirNuevo}>
          <Plus className="h-4 w-4" />
          Nuevo cliente
        </Button>
      }
    >
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative sm:max-w-sm sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre, teléfono, RFC o correo…"
                className="pl-9"
              />
            </div>
            <Select value={filtroEstatus} onValueChange={(v) => setFiltroEstatus(v as FiltroEstatus)}>
              <SelectTrigger className="sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Activo">Activos</SelectItem>
                <SelectItem value="Inactivo">Inactivos</SelectItem>
                <SelectItem value="Todos">Todos</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Dirección</TableHead>
                  <TableHead>Estatus</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargando && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                    </TableCell>
                  </TableRow>
                )}
                {!cargando && clientesFiltrados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      {busqueda ? "No hay clientes que coincidan con la búsqueda." : "Aún no hay clientes registrados."}
                    </TableCell>
                  </TableRow>
                )}
                {!cargando &&
                  clientesFiltrados.map((cliente) => (
                    <TableRow key={cliente.id}>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => abrirDetalle(cliente)}
                          title="Ver expediente del cliente"
                          className="-m-1 flex cursor-pointer items-center gap-2.5 rounded-md p-1 text-left transition-colors hover:bg-accent"
                        >
                          <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full border bg-muted">
                            {cliente.fotoPerfilDataUrl ? (
                              <img
                                src={cliente.fotoPerfilDataUrl}
                                alt={cliente.nombreCompleto}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                <UserRound className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="font-medium">{cliente.nombreCompleto}</div>
                            {cliente.empresaRazonSocial && (
                              <div className="text-xs text-muted-foreground">{cliente.empresaRazonSocial}</div>
                            )}
                          </div>
                        </button>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{TIPO_BADGE[cliente.tipoCliente]}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <Phone className="h-3.5 w-3.5" /> {cliente.telefono}
                        </div>
                        {cliente.correo && (
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <Mail className="h-3.5 w-3.5" /> {cliente.correo}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[220px] text-sm text-muted-foreground">
                        {cliente.direccion ? (
                          <div className="flex items-start gap-1.5">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span className="line-clamp-2">{cliente.direccion}</span>
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <button onClick={() => toggleEstatus(cliente)} className="cursor-pointer">
                          <Badge variant={cliente.estatus === "Activo" ? "success" : "secondary"}>{cliente.estatus}</Badge>
                        </button>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs gap-1.5 text-primary hover:bg-primary/10"
                            onClick={() => abrirDetalle(cliente)}
                            title="Ver expediente del cliente"
                          >
                            <FolderOpen className="h-4 w-4" />
                            <span className="hidden sm:inline">Expediente</span>
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => abrirEditar(cliente)} title="Editar">
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Editar</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <ClientFormDialog open={dialogAbierto} onOpenChange={setDialogAbierto} cliente={clienteEditando} />
      <ClientDetailDialog
        cliente={clienteViendoDetalle}
        open={!!clienteViendoDetalle}
        onOpenChange={(open) => !open && setClienteViendoDetalle(null)}
        onEditar={(cliente) => {
          setClienteViendoDetalle(null);
          abrirEditar(cliente);
        }}
      />
    </PageContainer>
  );
}
