import { useState } from "react";
import { Package, Plus, Radio, Smartphone } from "lucide-react";

import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFiltroEnUrl } from "@/hooks/useUrlEstado";
import { ConsumiblesSection } from "@/modules/inventory/ConsumiblesSection";
import { GpsSection } from "@/modules/inventory/GpsSection";
import { SimsSection } from "@/modules/inventory/SimsSection";
import { useInventarioGps, type EstadoFormularioGps } from "@/modules/inventory/useInventarioGps";

const PESTANAS = ["inventario", "sims", "consumibles"];

export default function InventoryIntakePage() {
  const [pestanaUrl, setPestana] = useFiltroEnUrl<string>("tab", "inventario");
  // Un enlace viejo (`?tab=masivo`) o mal copiado cae en GPS, no en una página en blanco.
  const pestana = PESTANAS.includes(pestanaUrl) ? pestanaUrl : "inventario";

  const datos = useInventarioGps();
  /** El formulario de GPS lo abren el botón de arriba (nuevo) y cada renglón de la lista (editar). */
  const [formulario, setFormulario] = useState<EstadoFormularioGps>({ abierto: false, gps: null });
  const nuevoGps = () => setFormulario({ abierto: true, gps: null });

  return (
    <PageContainer
      title="Inventario"
      description="Equipos GPS, líneas SIM y consumibles."
      actions={
        pestana === "inventario" && (
          <Button size="sm" onClick={nuevoGps} className="h-10 gap-1.5 lg:h-8">
            <Plus className="h-4 w-4" />
            <span>Nuevo GPS</span>
          </Button>
        )
      }
    >
      <Tabs value={pestana} onValueChange={setPestana} className="space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-3 sm:inline-flex sm:w-auto">
          <TabsTrigger value="inventario" className="h-10 gap-1.5 px-2 sm:h-8 sm:px-4">
            <Radio className="hidden h-4 w-4 shrink-0 min-[420px]:block" />
            <span>GPS{!datos.cargando && ` (${datos.dispositivos.length})`}</span>
          </TabsTrigger>
          <TabsTrigger value="sims" className="h-10 gap-1.5 px-2 sm:h-8 sm:px-4">
            <Smartphone className="hidden h-4 w-4 shrink-0 min-[420px]:block" />
            <span>Líneas SIM</span>
          </TabsTrigger>
          <TabsTrigger value="consumibles" className="h-10 gap-1.5 px-2 sm:h-8 sm:px-4">
            <Package className="hidden h-4 w-4 shrink-0 min-[420px]:block" />
            <span>Consumibles</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="inventario" className="space-y-4">
          <GpsSection
            datos={datos}
            formulario={formulario}
            onFormulario={setFormulario}
            accionesSinEquipos={
              <Button size="sm" onClick={nuevoGps}>
                <Plus className="mr-1 h-4 w-4" />
                Registrar primer GPS
              </Button>
            }
          />
        </TabsContent>

        {/* Consumibles: modelo por CANTIDAD, no por pieza serializada (ver types/articulo.ts). */}
        <TabsContent value="consumibles" className="space-y-4">
          <ConsumiblesSection />
        </TabsContent>

        {/* Líneas SIM: los chips aparte del equipo, porque una línea sobrevive al rastreador (types/sim.ts). */}
        <TabsContent value="sims" className="space-y-4">
          <SimsSection />
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
