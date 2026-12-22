# Hoja del encargo · Expediente del cliente e Inventario (comentarios de Kotan, 2026-12-21)

Maquetas: `maquetas.html` (en esta misma carpeta; ábrala en el navegador). Esta carpeta no se publica
(Firebase sirve solo `dist/`).

## Qué pidió Kotan y para qué
Que el expediente y el inventario se entiendan a la primera, para usarlos a diario.
1. **Expediente del cliente:** primero los vehículos, su GPS y lo del negocio; los datos personales, en
   una pestaña «Datos personales».
2. **Inventario:** quitar «Alta masiva». Se quedan GPS, Líneas SIM y Consumibles. Más simple.
3. **Historial del GPS:** en qué carros ha estado cada equipo (respuesta del dueño, 2026-12-21). **No**
   es el recorrido en el mapa: KOTAN Fleet no recibe la ubicación (ver `src/types/gps.ts`).

**Opción escogida por el dueño (2026-12-22): A en las dos.** Expediente: «A · Pestañas, con el
negocio primero». Inventario: «A · Tres pestañas limpias». Las opciones B y C de la maqueta NO se
construyen.

## Decisiones tomadas (las puede cambiar el dueño)
- Nombre, tipo, estatus, WhatsApp y Llamar se quedan en la cabecera: sirven para operar.
- A «Datos personales» se van: CURP, RFC, fecha de nacimiento, correo, dirección (con «Ver en
  mapa»), foto, INE y evidencias.
- El adeudo se sigue viendo en la cabecera (dato del negocio).
- El historial que se abre desde una unidad es el **del GPS que trae** (reusa
  `subscribeHistorialGps`). Si la unidad no trae GPS, muestra los eventos donde aparece esa unidad
  (consultas por `vehiculoNuevoId` y `vehiculoAnteriorId`, solo igualdad, sin índice nuevo).
- Desaparece «Alta masiva». «Nuevo GPS» conserva el escáner (pistola y cámara) y gana «Guardar y
  registrar otro», que deja el modelo y la línea puestos y regresa el cursor al IMEI.
- En el inventario: «Historial» pasa a ser un botón visible en cada GPS; las cinco tarjetas se
  convierten en tres filtros con su cuenta; se quita el filtro por marca (se busca escribiéndola).

## Fuera de este encargo
- Quién puede ver los datos personales. Hoy los técnicos pueden **leer** el documento del cliente
  (CURP incluida); está anotado en `firestore.rules` como un hueco conocido. Cerrarlo es otro
  encargo: pide una proyección pública del cliente.
- El interior de Líneas SIM y de Consumibles.
- Conectar la plataforma de rastreo (recorrido en el mapa).
- Los pendientes de la revisión anterior (placas con guiones, etc.).

## Casos raros a cuidar
- Unidad sin GPS (en taller) · GPS sin historial (dados de alta antes de la bitácora) · cliente con
  25 o más unidades · cliente sin dirección · IMEI repetido en «Guardar y registrar otro» · sin
  internet a media tanda · un enlace viejo `/inventario?tab=masivo` (debe caer en GPS, no en blanco).

## Entregas, en orden (cada una es un commit que se puede regresar solo)
1. **Historial reutilizable:** sacar la línea de tiempo de `GpsHistoryDialog` a una pieza propia.
   *Compruebo:* Inventario → Historial de un GPS instalado muestra lo mismo que hoy.
2. **Expediente:** pestañas Unidades y GPS / Pagos / Datos personales; partir `ClientDetailDialog.tsx`
   (1,040 renglones; el tope es 800) en piezas por pestaña. *Compruebo:* entro como Atención, abro un
   cliente con un carro en taller: veo primero sus unidades; «Historial» abre dónde ha estado su GPS;
   la CURP solo aparece en «Datos personales». En el celular, la pestaña se ve completa.
3. **Quitar Alta masiva** y «Guardar y registrar otro». *Compruebo:* registro 3 IMEI seguidos sin
   cerrar; el 4.º repetido me avisa «ya está registrado (Instalado en …)»; `?tab=masivo` cae en GPS.
4. **Inventario simple:** tres filtros, un buscador, «Historial» visible. *Compruebo:* en el celular,
   busco unas placas y abro el historial de un toque.

**Cómo se comprueba al final:** `npm run build` + `npm run lint` (el proyecto no tiene
`verificar`), el banco (`banco/`) y el emulador, con clics en computadora y en celular.
**Cómo se regresa:** `git revert` del commit de la entrega; no se tocan datos ni reglas.
