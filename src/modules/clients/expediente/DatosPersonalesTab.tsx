import { Check, Copy, IdCard, ImagePlus, MapPin, Navigation, Pencil, UserRound } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { COLLECTIONS } from "@/lib/collections";
import { EvidenciasSection, type GrupoEvidencia } from "@/modules/clients/EvidenciasSection";
import { avatarInmediato, obtenerFotoPerfilCliente } from "@/services/clienteService";
import type { Cliente } from "@/types";
import { formatearTelefono, formatFecha } from "@/utils/format";

const GRUPOS_EVIDENCIAS_CLIENTE: GrupoEvidencia[] = [
  { tipo: "INE", etiqueta: "Credencial INE / Identificación", icono: IdCard },
  { tipo: "Vehiculo", etiqueta: "Vehículos / Documentación adicional", icono: ImagePlus },
];

function calcularEdad(nacimiento: Date): string {
  const hoy = new Date();
  let edad = hoy.getFullYear() - nacimiento.getFullYear();
  const mes = hoy.getMonth() - nacimiento.getMonth();
  if (mes < 0 || (mes === 0 && hoy.getDate() < nacimiento.getDate())) edad--;
  return edad > 0 ? ` (${edad} años)` : "";
}

function Campo({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{etiqueta}</p>
      <div className="mt-0.5 flex items-center gap-1.5 break-words text-sm font-medium">{children}</div>
    </div>
  );
}

/** Un dato que se copia para pegarlo en otro trámite: RFC, CURP y el identificador del expediente. */
function Copiable({ valor, nombre }: { valor?: string; nombre: string }) {
  const [copiado, setCopiado] = useState(false);
  if (!valor) return <span className="text-muted-foreground">—</span>;
  return (
    <>
      <span className="break-all font-mono">{valor}</span>
      <button
        type="button"
        aria-label={`Copiar ${nombre}`}
        className="area-tactil shrink-0 p-0.5 text-muted-foreground transition-colors hover:text-foreground"
        onClick={() => {
          void navigator.clipboard.writeText(valor);
          setCopiado(true);
          toast.success(`${nombre} copiado al portapapeles.`);
          setTimeout(() => setCopiado(false), 2000);
        }}
      >
        {copiado ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </>
  );
}

interface DatosPersonalesTabProps {
  cliente: Cliente;
  onEditar: () => void;
  onVerEnMapa: () => void;
}

/**
 * Lo personal del cliente, todo junto y solo aquí. La foto completa y las evidencias (INE) viven en
 * subcolecciones que se leen al montar esta pieza, así que mientras nadie abra la pestaña ni
 * siquiera se descargan.
 */
export function DatosPersonalesTab({ cliente, onEditar, onVerEnMapa }: DatosPersonalesTabProps) {
  const [fotoCompleta, setFotoCompleta] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    void obtenerFotoPerfilCliente(cliente).then((url) => {
      if (vigente) setFotoCompleta(url);
    });
    return () => {
      vigente = false;
    };
  }, [cliente]);
  // Mientras llega la original se ve la miniatura, para que nunca haya un hueco.
  const foto = fotoCompleta ?? avatarInmediato(cliente);
  const nacimiento = cliente.fechaNacimiento?.toDate?.();

  return (
    <div className="space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted">
          {foto ? (
            <img src={foto} alt={`Foto de ${cliente.nombreCompleto}`} className="h-full w-full object-cover" />
          ) : (
            <UserRound className="h-10 w-10 text-muted-foreground/60" />
          )}
        </div>
        <div className="grid flex-1 gap-x-5 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <Campo etiqueta="Nombre completo">{cliente.nombreCompleto}</Campo>
          <Campo etiqueta="Teléfono / WhatsApp">
            <span className="font-mono">{formatearTelefono(cliente.telefono)}</span>
          </Campo>
          <Campo etiqueta="Correo">
            {cliente.correo ? (
              <a href={`mailto:${cliente.correo}`} className="break-all hover:underline">
                {cliente.correo}
              </a>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </Campo>
          <Campo etiqueta="RFC">
            <Copiable valor={cliente.rfc} nombre="RFC" />
          </Campo>
          <Campo etiqueta="CURP">
            <Copiable valor={cliente.curp} nombre="CURP" />
          </Campo>
          <Campo etiqueta="Fecha de nacimiento">
            {nacimiento ? `${formatFecha(cliente.fechaNacimiento)}${calcularEdad(nacimiento)}` : <span className="text-muted-foreground">—</span>}
          </Campo>
          <Campo etiqueta="Cliente desde">{formatFecha(cliente.fechaCreacion)}</Campo>
          <Campo etiqueta="ID del expediente">
            <Copiable valor={cliente.id} nombre="ID del expediente" />
          </Campo>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 text-primary" />
          Dirección
        </p>
        <p className="text-sm font-medium leading-relaxed">
          {cliente.direccion || <span className="italic text-muted-foreground">Sin dirección registrada</span>}
        </p>
        {/* El botón solo aparece si el cliente ESTÁ ubicado, y lleva a él, no al mapa genérico. */}
        {cliente.lat != null && cliente.lng != null ? (
          <Button type="button" variant="outline" size="sm" className="h-10 lg:h-8" onClick={onVerEnMapa}>
            <Navigation className="text-primary" />
            Ver en mapa
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            {cliente.direccion ? "Todavía no aparece en el mapa: falta ubicar su dirección." : "Para que aparezca en el mapa hay que capturar su dirección."}
          </p>
        )}
      </div>

      <EvidenciasSection
        parentCollection={COLLECTIONS.CLIENTES}
        parentId={cliente.id}
        grupos={GRUPOS_EVIDENCIAS_CLIENTE}
        titulo="INE y evidencias"
        descripcion="Toca una foto para verla completa."
      />

      <Button type="button" variant="outline" size="sm" className="h-10 lg:h-8" onClick={onEditar}>
        <Pencil className="text-primary" />
        Editar datos personales
      </Button>
    </div>
  );
}
