
---

## 9.27 · Un solo lenguaje de formulario para los nueve diálogos (Paso 28)

**Petición:** «arreglemos todos los menús de editar para que se vean más como el segundo menú, o sea
que se vean más consistentes y correctos, fáciles de navegar y autocompletados donde se pueda».
El «segundo menú» era el alta de clientes, rediseñada en el paso 12.

### Qué existía

El alta de clientes había quedado muy por encima del resto: cabecera con insignia, etiquetas en
versalitas, ícono a la izquierda de cada campo, secciones agrupadas y un pie con «Limpiar
formulario». Pero **todo eso vivía dentro de ese archivo**: un `FieldInput` local, dos constantes
`CAMPO_CLS`/`CAMPO_ERROR_CLS` locales y una cabecera escrita a mano. Los otros ocho diálogos seguían
con el aspecto del andamiaje de shadcn: `DialogHeader` pelón, `<Label>` gris, campos sin ícono y un
`DialogFooter` con dos botones.

### Qué se hizo

**`src/components/common/Formulario.tsx`** (nuevo) es esa receta escrita una sola vez:

| Pieza | Qué resuelve |
|---|---|
| `CabeceraDialogo` | insignia + título + descripción + acción opcional a la derecha |
| `CampoFormulario` | etiqueta en versalitas, asterisco de obligatorio, ícono, texto de ayuda y mensaje de error |
| `SeccionFormulario` | `<fieldset>` con fondo tenue para agrupar campos relacionados |
| `PieFormulario` | lo neutro a la izquierda, lo que avanza a la derecha |
| `CAMPO_CLS`, `CAMPO_CON_ICONO_CLS`, `CAMPO_ERROR_CLS`, `SELECT_CLS` | el aspecto de los controles |

Los **nueve** diálogos usan ahora esas piezas: Cliente, GPS, Vehículo, Usuario, Pago, Mantenimiento,
Estatus de GPS, Editar fila de lote y Asignar GPS. El de clientes también: su `FieldInput` local pasó
a ser un envoltorio de tres líneas sobre `CampoFormulario` y sus dos constantes se borraron a favor
de las compartidas (eran idénticas; `duration-200` y `duration-normal` son el mismo valor). Así el día
que cambie el criterio, cambia en un archivo y no en nueve.

**Nada de esto toca validaciones, `id`s, nombres de campo ni lógica de guardado.** Es presentación.
Los errores por campo siguen siendo los de la fase 7 (`useErroresCampo` + `propsInvalido`).

### Tres cosas que solo se vieron al medirlas

1. **`[&_input]:pl-10` nunca llegó al DOM.** El hueco para el ícono se había escrito como variante
   arbitraria de Tailwind y, medido en el navegador, el `padding-left` seguía siendo 12 px: el ícono
   quedaba encima del texto. Se cambió por una clase CSS de verdad, `.campo-con-icono`, que además le
   gana por orden de capa al `px-3` del componente `Input`.
2. **Cuatro clases de Tailwind que no existen.** `h-5.5`, `h-4.5`, `px-4.5`, `p-4.5`: la escala de
   espaciado por defecto no tiene medios puntos arriba de `3.5`, así que esas cuatro declaraciones no
   generaban ninguna regla. Estaban desde el paso 12 sin hacer nada. Corregidas a valores que existen.
3. **La cabecera en el celular.** Título y acción competían por el mismo renglón: en 390 px «Nuevo
   cliente» se partía en dos y su descripción en seis. Ahora la acción baja a su propio renglón en
   móvil y vuelve a la derecha en `sm+`, con el `padding` que la mantiene fuera de la ✕ de 44 px.

### Autocompletado

«Autocompletados donde se pueda» tenía una trampa: en estos formularios **quien captura no es el
titular de los datos**. El autocompletado del navegador ofrecía el nombre, el teléfono y el correo
**del operador** para meterlos en el expediente de un cliente o en la cuenta de un compañero, y basta
un ENTER para aceptarlo. Eso no es autocompletar, es contaminar el padrón. Entonces:

- `autoComplete="off"` en los **7** campos del cliente y en nombre/correo del alta de usuarios (la
  contraseña ya tenía `new-password`, que sí es lo correcto ahí).
- Lo que sí ayuda de verdad: `<datalist>` con **12** colores frecuentes en el campo «Color» del
  vehículo —sigue admitiendo cualquier texto, pero evita «gris», «Gris» y «GRIS» conviviendo—,
  `autoCapitalize="characters"` + `spellCheck={false}` en RFC, CURP, placas y VIN, que se guardan en
  mayúsculas, e `inputMode` numérico o decimal en los **4** campos de cifras, para que el celular
  abra el teclado de números.
- Marca y modelo de vehículo ya se autocompletaban con catálogo desde antes, y el VIN de 17
  caracteres ya rellena marca/modelo/año. No había nada que agregar ahí.

### Un error de fecha que apareció de paso

`MaintenanceFormDialog` abría con la fecha de **`new Date().toISOString()`**, que es UTC. En Comitán
(UTC−6) eso significa que **de las 18:00 en adelante el formulario proponía la fecha de mañana**.
`hoyISO()` existe desde el paso 9 justo para esto y ya lo usaban Pagos y Vehículos; ahora también
Mantenimiento. Las otras cuatro lecturas de `toISOString()` del proyecto **no** tienen el problema:
leen `Timestamp`s que se escriben a mediodía local a propósito, y a mediodía el día en UTC es el
mismo.

### Verificación

- `tsc --noEmit`: **0 errores**, en el contenedor y en la copia del equipo. `npm run build`: ✓.
  `oxlint`: **27 avisos, los mismos de antes, ninguno nuevo**.
- **27 aserciones en navegador real**, sobre los diálogos rediseñados: que las etiquetas siguen
  enfocando su campo al hacer clic (que es lo que prueba que `id`/`htmlFor` no se rompieron), que el
  IMEI de lote en blanco sigue apagando el botón, que `aria-invalid` y `aria-describedby` siguen
  apuntando al mensaje de error, que «Traspasar» sigue apagado hasta elegir destino, que el hueco del
  ícono mide 40 px y que el color sigue siendo texto libre pese al `datalist`.
- Capturas a **1280 px y 390 px** de los nueve diálogos, más una en **modo oscuro**, y recorrido de
  tabulación: el foco entra en el primer campo, recorre el formulario y vuelve al principio sin salir
  del diálogo.

### Lo que quedó fuera a propósito

`IneScanButton.tsx` está **distinto** entre la copia del equipo (la del último commit) y la del
contenedor (una versión posterior, sin los `props` `variant`/`showDescription` y con el botón de
ancho completo). No se tocó: las dos funcionan, no es parte de este paso y no puedo determinar cuál
es la buena sin preguntar.
