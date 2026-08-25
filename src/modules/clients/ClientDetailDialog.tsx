import type { ComponentType } from "react";
import { Calendar, IdCard, ImagePlus, Mail, MapPin, Pencil, Phone, UserRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { COLLECTIONS } from "@/lib/collections";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { formatFecha } from "@/utils/format";
import type { Cliente, TipoCliente } from "@/types";

const GRUPOS_EVIDENCIAS_CLIENTE: GrupoEvidencia[] = [
  { tipo: "INE", etiqueta: "INE", icono: IdCard },
  { tipo: "Vehiculo", etiqueta: "Vehículo / otras fotos", icono: ImagePlus },
];

const TIPO_LABEL: Record<TipoCliente, string> = {
  Particular: "Particular",
  Flotillero: "Flotillero",
  Empresarial: "Empresarial",
};

interface ClientDetailDialogProps {
  cliente: Cliente | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditar: (cliente: Cliente) => void;
}

/**
 * "Expediente" del cliente — vista de solo lectura con toda la información capturada (contacto,
 * CURP/fecha de nacimiento si se conocen, dirección) más sus evidencias (incluida la foto de la
 * INE completa, no solo el recorte de rostro que se usa como avatar). Se abre desde el
 * ícono/avatar de la columna Nombre en ClientsPage.
 *
 * No duplica el formulario de edición: reusa EvidenciasSection tal cual (con su nuevo lightbox de
 * click-para-ampliar), así que dar click en la miniatura de INE aquí mismo muestra la foto
 * completa, y subir/eliminar evidencias también sigue funcionando desde este diálogo.
 */
export function ClientDetailDialog({ cliente, open, onOpenChange, onEditar }: ClientDetailDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        {cliente && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border bg-muted">
                  {cliente.fotoPerfilDataUrl ? (
                    <img src={cliente.fotoPerfilDataUrl} alt={cliente.nombreCompleto} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <UserRound className="h-6 w-6" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate">{cliente.nombreCompleto}</DialogTitle>
                  <DialogDescription className="truncate">
                    {cliente.empresaRazonSocial ? `${cliente.empresaRazonSocial} — ` : ""}Expediente del cliente
                  </DialogDescription>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary">{TIPO_LABEL[cliente.tipoCliente]}</Badge>
                    <Badge variant={cliente.estatus === "Activo" ? "success" : "secondary"}>{cliente.estatus}</Badge>
                  </div>
                </div>
              </div>
            </DialogHeader>

            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-2">
              <Campo etiqueta="Teléfono" valor={cliente.telefono} icono={Phone} />
              <Campo etiqueta="Correo" valor={cliente.correo} icono={Mail} />
              <Campo etiqueta="RFC" valor={cliente.rfc} icono={IdCard} />
              <Campo etiqueta="CURP" valor={cliente.curp} icono={IdCard} />
              <Campo etiqueta="Fecha de nacimiento" valor={formatFecha(cliente.fechaNacimiento)} icono={Calendar} />
              <Campo etiqueta="Cliente desde" valor={formatFecha(cliente.fechaCreacion)} icono={Calendar} />
              <Campo etiqueta="Dirección" valor={cliente.direccion} icono={MapPin} className="sm:col-span-2" />
            </dl>

            <EvidenciasSection parentCollection={COLLECTIONS.CLIENTES} parentId={cliente.id} grupos={GRUPOS_EVIDENCIAS_CLIENTE} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
              <Button type="button" onClick={() => onEditar(cliente)}>
                <Pencil className="h-4 w-4" />
                Editar cliente
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Campo({
  etiqueta,
  valor,
  icono: Icono,
  className,
}: {
  etiqueta: string;
  valor?: string;
  icono: ComponentType<{ className?: string }>;
  className?: string;
}) {
  return (
    <div className={className}>
      <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icono className="h-3.5 w-3.5" />
        {etiqueta}
      </dt>
      <dd className="mt-0.5 text-sm">{valor || "—"}</dd>
    </div>
  );
}
