import { useEffect, useState } from "react";
import { Barcode, Edit3, Save, Tag } from "lucide-react";

import { propsInvalido } from "@/components/common/CampoError";
import { ConfirmarDescarte } from "@/components/common/ConfirmarDescarte";
import {
  CabeceraDialogo,
  CampoFormulario,
  CAMPO_CLS,
  CAMPO_CON_ICONO_CLS,
  CAMPO_ERROR_CLS,
  PieFormulario,
  SELECT_CLS,
} from "@/components/common/Formulario";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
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
      <DialogContent
        className="w-[96vw] max-h-[96vh] overflow-y-auto rounded-2xl border-slate-200/90 p-6 shadow-2xl dark:border-slate-800 sm:max-w-lg sm:rounded-3xl sm:p-7"
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          document.getElementById("edit-batch-imei")?.focus();
        }}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <CabeceraDialogo
            icono={Edit3}
            titulo="Editar lectura de lote"
            descripcion="Corrige el código escaneado o asigna una marca/modelo específica."
          />

          <CampoFormulario
            etiqueta="IMEI / Identificador"
            htmlFor="edit-batch-imei"
            icono={Barcode}
            obligatorio
            error={errores["edit-batch-imei"]}
          >
            <Input
              id="edit-batch-imei"
              value={imei}
              onChange={(e) => {
                limpiar("edit-batch-imei");
                setImei(e.target.value);
              }}
              className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS, "font-mono", errores["edit-batch-imei"] && CAMPO_ERROR_CLS)}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              {...propsInvalido("edit-batch-imei", errores["edit-batch-imei"])}
            />
          </CampoFormulario>

          <div className="grid gap-3 sm:grid-cols-2">
            <CampoFormulario etiqueta="Marca" htmlFor="loteMarca">
              <Select value={marcaSelect} onValueChange={(v) => setMarcaSelect(v as MarcaGPS)}>
                <SelectTrigger id="loteMarca" className={SELECT_CLS}>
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
            </CampoFormulario>

            <CampoFormulario etiqueta="Modelo / Detalle" htmlFor="edit-batch-model" icono={Tag}>
              <Input
                id="edit-batch-model"
                value={modeloDetalle}
                onChange={(e) => setModeloDetalle(e.target.value)}
                placeholder="Ej. TK-303G"
                autoComplete="off"
                className={cn(CAMPO_CLS, CAMPO_CON_ICONO_CLS)}
              />
            </CampoFormulario>
          </div>

          <PieFormulario>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-10 rounded-xl px-4 text-xs font-medium"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={!imei.trim()}
              className="h-10 gap-2 rounded-xl px-5 text-xs font-semibold"
            >
              <Save className="h-4 w-4" />
              Aplicar a la fila
            </Button>
          </PieFormulario>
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
