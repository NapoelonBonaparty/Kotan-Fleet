import { useEffect, useState } from "react";
import { Edit3, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

  if (!row) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!row) return;

    let finalMarca = marcaSelect as string;
    if (marcaSelect === "Otro") {
      finalMarca = modeloDetalle.trim() || "Otro";
    } else if (modeloDetalle.trim()) {
      finalMarca = `${marcaSelect} ${modeloDetalle.trim()}`;
    }

    onSave(row.id, imei.trim(), finalMarca);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-batch-imei" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              IMEI / Identificador
            </Label>
            <Input
              id="edit-batch-imei"
              value={imei}
              onChange={(e) => setImei(e.target.value)}
              className="font-mono"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Marca</Label>
              <Select value={marcaSelect} onValueChange={(v) => setMarcaSelect(v as MarcaGPS)}>
                <SelectTrigger>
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
            <Button type="submit">
              <Save className="h-4 w-4" />
              Aplicar a la fila
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
