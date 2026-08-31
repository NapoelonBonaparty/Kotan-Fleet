
---

## 9.28 · La línea del diálogo, el resplandor del botón principal y la pastilla que se desliza (Paso 29)

Tres peticiones seguidas de Rodrigo, todas de aspecto, todas sin una sola dependencia nueva.

### 1. «Esas líneas que salen cuando agregamos cualquier cosa nueva»

**Qué era.** `DialogContent` es a la vez la tarjeta redondeada **y** el elemento que hace scroll
(`overflow-y-auto`). En Windows, Chrome pinta ahí una barra clásica de 15 px con pista gris: esa
franja corre de arriba abajo por dentro de la tarjeta, **corta las esquinas redondeadas** y deja una
línea vertical junto al contenido. Aparecía en los nueve diálogos, siempre que el formulario no cabía
de una — o sea, casi siempre.

**Qué se hizo.** `scrollbar-width: thin` y `scrollbar-color: <pulgar> transparent` en `index.css`.
La pista transparente era el objetivo: sin ella no hay franja, la esquina redondeada vuelve a verse y
la línea desaparece. Queda un pulgar de ~9 px en forma de pastilla, todavía agarrable con el ratón.

**Por qué NO con `::-webkit-scrollbar`.** En cuanto se declara una de esas reglas, Chrome deja de usar
la barra superpuesta de macOS y la vuelve fija, robándole ancho al contenido en un sistema donde hoy
no lo hace. `scrollbar-width`/`scrollbar-color` son estándar, solo cambian el aspecto y respetan el
modo de cada sistema. Aplica a toda la app, no solo a los diálogos.

### 2. Resplandor en el botón principal

Rodrigo pegó un componente `tubelight-navbar` de un registro de shadcn. **No se instaló**, por tres
razones concretas: usa `next/link` y esto es Vite + React Router; pide `framer-motion`, una
dependencia nueva de ~110 kB justo después de que la fase 9 bajara la descarga inicial de 644 a
~326 kB; y es un menú, no un botón. El efecto en sí —la luz— es CSS y no necesita nada de eso.

Se le preguntó dónde lo quería y eligió **solo el botón principal de cada pantalla**. Así que el
variante `default` de `button.tsx` (el de «Guardar», «Crear cliente», «Registrar GPS») ahora lleva:

- un halo verde bajo el botón, más marcado al pasar el ratón y hundido al presionar;
- una barrita de luz sobre el borde superior, con un degradado que se desvanece a los lados;
- `active:scale-[0.985]`, el mismo gesto que ya usaban otros botones del proyecto.

El color del halo sale de **`--brand`** (el `#00C04B` exacto) y no de `--primary`: en tema claro
`--primary` es el verde oscuro accesible y sobre blanco daba un halo grisáceo en vez de luz.
`--brand` está justamente reservado para decoración. **Ni el fondo ni el texto del botón cambian**,
así que los contrastes medidos en la fase 10 siguen valiendo tal cual.

Los `<Button>` de «Nuevo cliente» y «Nuevo vehículo» traían una `shadow-sm` propia que, por
`tailwind-merge`, le ganaba a la del variante y les habría apagado el resplandor: se les quitó.
Contorno, secundario y destructivo **no** brillan — si brillaran todos, no destacaría ninguno.

### 3. La pastilla que se desliza entre pestañas

Antes, al cambiar de pestaña, la pastilla blanca desaparecía de una y aparecía en la otra. Ahora
**viaja**, y también cambia de ancho cuando las pestañas no miden lo mismo. Está en
`components/ui/tabs.tsx`, así que salió de una vez en las **seis** pantallas con pestañas: Finanzas,
Recepción de inventario, Mantenimiento, Reportes y los expedientes de cliente y de vehículo.

Cómo, y por qué así:

- La pastilla es un `<span>` colocado con `transform`, y sus medidas se escriben como **variables CSS
  directamente en el nodo**. Sin estado de React: cambiar de pestaña no vuelve a renderizar el árbol,
  así que cuesta lo mismo que antes.
- Se mide con diferencia de `getBoundingClientRect()` y no con `offsetLeft`, para que dé igual el
  relleno de la lista o que esté desplazada horizontalmente — los expedientes la hacen scrollear.
- Un `MutationObserver` sigue el `data-state` que cambia Radix, y también `childList`/`characterData`:
  la pestaña de inventario lleva un contador («(1)» pasa a «(12)») y al crecer el texto la pastilla
  tiene que reajustarse. Un `ResizeObserver` cubre el giro del teléfono y el salto de rejilla en `sm:`.
- El deslizamiento es una transición de CSS, así que `prefers-reduced-motion` —que ya apaga las
  transiciones en `index.css`— la deja instantánea sin preguntar nada aquí.
- **Red de seguridad:** el botón activo conserva su propio fondo, y solo se apaga cuando `tabs.tsx`
  marca `data-medida` en la lista. Si el JS no llegara a correr, la pestaña activa se seguiría viendo.
  Nunca hay un instante sin indicador.

Radix sigue mandando: él marca el estado, él maneja flechas y foco. Aquí solo se mide.

### Verificación

- `tsc --noEmit`: **0 errores** en el contenedor y en la copia del equipo. `npm run build`: ✓.
  `oxlint`: **27 avisos, ninguno nuevo** — la pastilla no usa estado, que es lo que habría disparado
  otro `set-state-in-effect`.
- **Pruebas de la pastilla en navegador real:** las flechas del teclado siguen cambiando de pestaña y
  la pastilla las sigue; el botón activo queda transparente y sin sombra propia (o sea, `data-medida`
  se puso); la pastilla se reajusta sola al crecer el texto de una pestaña; y no intercepta clics.
  Medidas exactas: en la lista de rejilla va de `x=4px` a `x=224px` con ancho fijo de 220; en la de
  ancho automático va de `4px/110px` a `114px/235px`, o sea que el ancho también se anima.
- Capturas del resplandor en reposo y con el ratón encima, en tema claro y oscuro, y una captura a
  mitad de la transición de la pastilla —90 ms de 200— donde se ve atrapada entre las dos pestañas.

### Nota

La barra de desplazamiento no se pudo ver aquí: el Chromium sin cabeza del contenedor usa siempre
barras superpuestas de 0 px y no hay bandera que lo cambie, así que el antes/después de esa línea
solo se comprueba en la máquina de Rodrigo. El diagnóstico sí está confirmado: sale de que el mismo
elemento sea la tarjeta redondeada y el contenedor con scroll.
