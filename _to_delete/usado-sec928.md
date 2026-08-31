
---

## 9.28 · La línea del diálogo, el resplandor del botón y la pastilla que se desliza (Paso 29)

Tres peticiones seguidas, todas de aspecto, **ninguna dependencia nueva**.

### 1. «Esas líneas que salen cuando agregamos cualquier cosa nueva»

`DialogContent` es a la vez la tarjeta redondeada **y** el elemento que hace scroll
(`overflow-y-auto`). En Windows, Chrome pinta ahí una barra clásica de 15 px con pista gris: esa
franja corre de arriba abajo por dentro de la tarjeta, **corta las esquinas redondeadas** y deja una
línea vertical junto al contenido. Salía en los nueve diálogos, siempre que el formulario no cabía
de una — o sea, casi siempre.

Arreglo: `scrollbar-width: thin` y `scrollbar-color: <pulgar> transparent` en `index.css`. La pista
transparente es el objetivo: sin ella no hay franja, la esquina vuelve a verse redonda y la línea
desaparece. Queda un pulgar de ~9 px, todavía agarrable con el ratón.

**A propósito NO se usó `::-webkit-scrollbar`:** en cuanto se declara una de esas reglas, Chrome deja
de usar la barra superpuesta de macOS y la vuelve fija, robándole ancho al contenido en un sistema
donde hoy no lo hace. Las propiedades estándar solo cambian el aspecto.

### 2. Resplandor en el botón principal

Rodrigo pegó un componente `tubelight-navbar` de un registro de shadcn. **No se instaló**, por tres
razones: usa `next/link` y esto es Vite + React Router; pide `framer-motion`, ~110 kB nuevos justo
después de que la fase 9 bajara la descarga inicial de 644 a ~326 kB; y es un menú, no un botón. El
efecto en sí es CSS y no necesita nada de eso. Preguntado dónde lo quería, eligió **solo el botón
principal de cada pantalla**.

El variante `default` de `button.tsx` («Guardar», «Crear cliente», «Registrar GPS») ahora lleva halo
verde —más marcado al pasar el ratón, hundido al presionar—, una barrita de luz sobre el borde
superior y `active:scale-[0.985]`. Contorno, secundario y destructivo **no** brillan: si brillaran
todos, no destacaría ninguno. Ni el fondo ni el texto cambian, así que los contrastes de la fase 10
siguen valiendo.

**El error que costó una vuelta.** El resplandor se escribió primero como valor arbitrario:
`shadow-[0_2px_12px_-1px_hsl(var(--brand)/0.55),0_0_0_1px_hsl(var(--brand)/0.14)]`. Compila, pasa
`tsc`, pasa `build`… **y la clase no se genera**: Tailwind lee el `/` como el separador de opacidad y
descarta el candidato, sin avisar. Rodrigo lo notó antes que yo — «no veo los cambios». Ahora son
tres tokens con nombre en `tailwind.config.js` (`resplandor`, `resplandor-fuerte`,
`resplandor-hundido`), igual que se hizo en la fase 9 con la tinta de las sombras.

**Lección, y va repetida:** que el build pase no prueba que la clase exista. Hay que buscarla en el
CSS compilado. Una captura tampoco basta — yo di por bueno un halo que en realidad era el borde
antialiaseado.

El color sale de `--brand` (el `#00C04B` exacto) y no de `--primary`, que en tema claro es el verde
oscuro accesible y sobre blanco daba un halo grisáceo en vez de luz. Los `<Button>` de «Nuevo
cliente» y «Nuevo vehículo» traían una `shadow-sm` propia que por `tailwind-merge` le ganaba a la del
variante: se les quitó.

### 3. La pastilla que se desliza entre pestañas

Antes la pastilla blanca desaparecía de una pestaña y aparecía en la otra. Ahora **viaja**, y cambia
de ancho cuando las pestañas no miden lo mismo. Va en `components/ui/tabs.tsx`, así que salió de una
vez en las **seis** pantallas con pestañas: Finanzas, Recepción de inventario, Mantenimiento,
Reportes y los expedientes de cliente y de vehículo.

- Es un `<span>` colocado con `transform`; sus medidas se escriben como **variables CSS directamente
  en el nodo**. Sin estado de React: cambiar de pestaña no vuelve a renderizar el árbol.
- Se mide con diferencia de `getBoundingClientRect()` y no con `offsetLeft`, para que dé igual el
  relleno de la lista o que esté desplazada — los expedientes la hacen scrollear.
- Un `MutationObserver` sigue el `data-state` de Radix y también `childList`/`characterData`: la
  pestaña de inventario lleva contador («(1)» pasa a «(12)») y al crecer el texto hay que reajustar.
  Un `ResizeObserver` cubre el giro del teléfono y el salto de rejilla en `sm:`.
- El deslizamiento es transición de CSS, así que `prefers-reduced-motion` lo deja instantáneo solo.
- **Red de seguridad:** el botón activo conserva su fondo propio y solo se apaga cuando `tabs.tsx`
  marca `data-medida` en la lista. Si el JS no corriera, la pestaña activa se seguiría viendo.

Radix sigue mandando: él marca el estado, él maneja flechas y foco. Aquí solo se mide.

### Verificación

- `tsc --noEmit`: **0 errores** en contenedor y equipo. `build` ✓. `oxlint`: **27 avisos, ninguno
  nuevo** — la pastilla no usa estado, que es lo que habría disparado otro `set-state-in-effect`.
- **Buscadas en el CSS compilado**, no solo en pantalla: `.shadow-resplandor` y sus dos variantes
  existen; las siete clases `before:*` de la barrita existen; las reglas de `scrollbar-*` y de
  `data-medida` existen.
- **Sombra medida, no mirada:** en reposo `rgba(0,192,75,0.55) 0 2px 12px -1px`; con el ratón encima
  `rgba(0,192,75,0.75) 0 6px 22px -2px`. En oscuro, `rgb(0,214,84)`.
- **Pastilla, en navegador real:** las flechas del teclado siguen cambiando de pestaña y la pastilla
  las sigue; el botón activo queda transparente y sin sombra; la pastilla se reajusta al crecer el
  texto; no intercepta clics. En la lista de rejilla va de `x=4px` a `x=224px`; en la de ancho
  automático, de `4px/110px` a `114px/235px` — o sea que el ancho también se anima.

### Nota

La barra de desplazamiento no se pudo ver aquí: el Chromium sin cabeza del contenedor usa siempre
barras superpuestas de 0 px y no hay bandera que lo cambie. El diagnóstico sí está confirmado (sale
de que el mismo elemento sea la tarjeta redondeada y el contenedor con scroll), pero el antes/después
solo se comprueba en Windows.

**Al actualizar: `tailwind.config.js` cambió, y eso el HMR de Vite no lo recoge.** Hay que reiniciar
`npm run dev` o el resplandor no aparecerá aunque el código esté bien.
