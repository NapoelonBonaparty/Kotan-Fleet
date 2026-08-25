# KOTAN Fleet

Plataforma de gestión de flotas, clientes y dispositivos GPS para **KOTAN Seguridad Digital**
(Comitán de Domínguez, Chiapas). Sustituye el control manual en Excel por un sistema centralizado
en tiempo real, con recepción de inventario por pistola escáner.

Ver [`PROJECT_SPEC.md`](./PROJECT_SPEC.md) para el contexto de negocio completo, el modelo de
datos y el plan de trabajo — es el documento que hay que mantener actualizado conforme avanza el
proyecto.

## Requisitos

- Node.js 20 o superior
- Una cuenta de Google para crear el proyecto de Firebase

## 1. Instalar dependencias

```bash
npm install
```

## 2. Conectar tu proyecto de Firebase

La app **no funciona sin esto** — sin un proyecto de Firebase real, la interfaz carga pero el
login y las consultas a la base de datos fallarán.

1. Crea un proyecto en <https://console.firebase.google.com> (por ejemplo `kotan-fleet-app`).
2. Dentro del proyecto, agrega una app **Web** (ícono `</>`) y copia el objeto `firebaseConfig`
   que te muestra.
3. Habilita:
   - **Authentication** → método "Correo electrónico/contraseña".
   - **Cloud Firestore** → crear base de datos (modo producción).
   - **Storage** (opcional por ahora, se usa para evidencias de mantenimiento).
4. Copia `.env.example` a `.env` y pega ahí los valores de `firebaseConfig`:

   ```bash
   cp .env.example .env
   ```

5. (Opcional pero recomendado) Publica las reglas de seguridad ya incluidas en el proyecto:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add        # selecciona tu proyecto y ponle alias "default"
   firebase deploy --only firestore:rules,storage:rules
   ```

## 3. Crear tu primer usuario (ADMIN)

El sistema no tiene registro público — los usuarios los da de alta un Admin (Módulo 1 del spec).
Para poder entrar la primera vez, créate manualmente como ADMIN:

1. En Firebase Console → **Authentication** → **Users** → **Add user**: da de alta tu correo y una
   contraseña.
2. Copia el **UID** que te asigna (aparece en la tabla de usuarios).
3. En **Firestore Database**, crea manualmente la colección `usuarios` con un documento cuyo
   **ID sea ese mismo UID**, con estos campos:

   | Campo | Tipo | Valor |
   |---|---|---|
   | `nombre` | string | Tu nombre |
   | `correo` | string | El mismo correo que diste de alta |
   | `rol` | string | `ADMIN` |
   | `activo` | boolean | `true` |

Con eso ya puedes iniciar sesión en la app con ese correo y contraseña. Desde ahí, el Módulo de
Usuarios (pendiente de construir, ver `PROJECT_SPEC.md`) será donde se den de alta Operadores y
Técnicos sin tener que repetir este paso manual.

## 4. Ejecutar en desarrollo

```bash
npm run dev
```

Abre la URL que te muestra la terminal (por defecto `http://localhost:5173`).

## 5. Compilar para producción

```bash
npm run build    # genera la carpeta dist/
npm run preview  # sirve el build localmente para probarlo
```

Para publicar en Firebase Hosting: `firebase deploy --only hosting` (requiere haber hecho `npm run build` antes).

## Notas

- El paquete `xlsx` (exportación a Excel) tiene una vulnerabilidad conocida y sin parche en el
  registro de npm (ver `npm audit`). Es un riesgo aceptado y común en el ecosistema — solo se usa
  aquí para **generar** reportes desde datos propios de Firestore, no para leer archivos de origen
  desconocido, que es donde ese tipo de vulnerabilidad realmente importa. Si más adelante se agrega
  importación de Excel de terceros, conviene revisar builds oficiales de SheetJS antes de habilitarla.
- Tailwind está fijado en v3 (no v4) a propósito, por estabilidad con el setup de componentes estilo
  shadcn/ui usado en `src/components/ui/`.
