import { useEffect, useState } from "react";
import { Edit3, Save } from "lucide-react";

import { CampoError, propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCierreSeguro } from "@/hooks/useCierreSeguro";
import { useErroresCampo } from "@/hooks/useErroresCampo";
import { MARCAS_GPS, type MarcaGPS } from "@/types";

interface BatchRowEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: { id: number; imei: string; marca: string } | null;
  onSave: (id: number, newImei: string, newMarca: string) => void;
}

export function BatchRowEditDialog({ open, onOpenChange, row, onSave }: BatchRowEditDialogProps) {
  const [imei, setImei] = useState("");
  const [marcaSelect, setMarcaSelect] = useState<MarcaGPS>("Coban");
  const [modeloDetalle, setModeloDetalle] = useState("");
  const { errores, mostrar, limpiar } = useErroresCampo<"edit-batch-imei">();

  useEffect(() => {
    if (!open || !row) return;
    setImei(row.imei);

    const matchMarca = MARCAS_GPS.find((m) => row.marca.toLowerCase().startsWith(m.toLowerCase()));
    if (matchMarca) {
      setMarcaSelect(matchMarca);
      const sub = row.marca.slice(matchMarca.length).trim().replace(/^[-/:]\s*/, "");
      setModeloDetalle(sub);
    } else {
      setMarcaSelect("Otro");
      setModeloDetalle(row.marca);
    }
  }, [open, row]);

  /** La marca final que se guardaría con los valores actuales. Se calcula aparte de handleSubmit
   *  para poder compararla con la original y saber si de verdad hay algo sin guardar. */
  function componerMarca(): string {
    if (marcaSelect === "Otro") return modeloDetalle.trim() || "Otro";
    return modeloDetalle.trim() ? `${marcaSelect} ${modeloDetalle.trim()}` : (marcaSelect as string);
  }

  const hayCambios = !!row && (imei.trim() !== row.imei || componerMarca() !== row.marca);
  const guarda = useCierreSeguro(hayCambios, onOpenChange);

  if (!row) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!row) return;
    // Sin esto se podía "aplicar" con el campo vacío y la fila del lote se quedaba sin IMEI.
    if (!imei.trim()) {
      mostrar({ "edit-batch-imei": "Escribe el IMEI o identificador." });
      return;
    }
    onSave(row.id, imei.trim(), componerMarca());
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={guarda.alCambiarApertura}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Edit3 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle>Editar Lectura de Lote</DialogTitle>
              <DialogDescription>Corrige el código escaneado o asigna una marca/modelo específica.</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="edit-batch-imei" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              IMEI / Identificador
            </Label>
            <Input
              id="edit-batch-imei"
              value={imei}
              onChange={(e) => {
                limpiar("edit-batch-imei");
                setImei(e.target.value);
              }}
              className="font-mono"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              {...propsInvalido("edit-batch-imei", errores["edit-batch-imei"])}
            />
            <CampoError campo="edit-batch-imei" mensaje={errores["edit-batch-imei"]} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="loteMarca" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Marca
              </Label>
              <Select value={marcaSelect} onValueChange={(v) => setMarcaSelect(v as MarcaGPS)}>
                <SelectTrigger id="loteMarca">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MARCAS_GPS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-batch-model" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Modelo / Detalle
              </Label>
              <Input
                id="edit-batch-model"
                value={modeloDetalle}
                onChange={(e) => setModeloDetalle(e.target.value)}
                placeholder="Ej. TK-303G"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!imei.trim()}>
              <Save className="h-4 w-4" />
              Aplicar a la fila
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      <ConfirmarDescarte
        open={guarda.confirmandoDescarte}
        onOpenChange={guarda.setConfirmandoDescarte}
        onDescartar={guarda.descartar}
        que="la corrección de esta lectura"
      />
    </Dialog>
  );
}
