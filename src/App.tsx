import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { CargandoKotan } from "@/components/common/CargandoKotan";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Toaster } from "@/components/ui/sonner";

// Login se importa de forma normal: es la primera pantalla y pedirla en un segundo viaje solo
// retrasaría lo único que se va a ver.
import Login from "@/modules/auth/Login";

// Los nueve módulos se cargan cuando se entra a ellos. Antes las nueve páginas —con sus diálogos,
// el mapa de Google y las librerías de exportación colgando— viajaban en el bundle inicial.
const Dashboard = lazy(() => import("@/modules/dashboard/Dashboard"));
const ClientsPage = lazy(() => import("@/modules/clients/ClientsPage"));
const VehiclesPage = lazy(() => import("@/modules/vehicles/VehiclesPage"));
const FleetMapPage = lazy(() => import("@/modules/map/FleetMapPage"));
const InventoryIntakePage = lazy(() => import("@/modules/inventory/InventoryIntakePage"));
const MaintenancePage = lazy(() => import("@/modules/maintenance/MaintenancePage"));
const ReportsPage = lazy(() => import("@/modules/reports/ReportsPage"));
const FinancePage = lazy(() => import("@/modules/finance/FinancePage"));
const UsersAdminPage = lazy(() => import("@/modules/auth/UsersAdminPage"));
const MiTrabajoPage = lazy(() => import("@/modules/field/MiTrabajoPage"));

/** Lo que se ve mientras el módulo llega.
 *
 *  EL SALTO QUE HABÍA (paso 48b): «verificando sesión» pinta el cargador centrado en la VENTANA
 *  completa; en cuanto la sesión resuelve aparece el armazón (menú lateral + barra superior) y este
 *  otro cargador vive DENTRO del panel — más abajo, más a la derecha. El logo brincaba de un punto
 *  al otro a media carga. Además `py-20` lo empujaba: sumaba 80px arriba y abajo al centrado.
 *
 *  Ahora ocupa el alto disponible y se centra en él, sin relleno que lo desplace: el logo se queda
 *  donde está y solo cambia el texto. */
function CargandoModulo() {
  return (
    <div className="flex min-h-[70vh] w-full items-center justify-center">
      <CargandoKotan tamano="lg" texto="Cargando módulo…" />
    </div>
  );
}

/** Qué se ve al entrar a la raíz. El TECNICO va a su lista de órdenes; los demás, al tablero. */
function InicioSegunRol() {
  const { usuario, loading } = useAuth();
  if (loading) return <CargandoModulo />;
  return usuario?.rol === "TECNICO" ? <MiTrabajoPage /> : <Dashboard />;
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AuthProvider>
          <Suspense fallback={<CargandoModulo />}>
            <Routes>
            <Route path="/login" element={<Login />} />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* La raíz depende de quién entra (paso 49): el instalador ve SUS órdenes, no el
                  tablero del negocio. Antes el Dashboard no filtraba por rol y un técnico veía
                  cartera vencida, cobros del mes y clientes activos — información que no le toca
                  y que además no le sirve para trabajar. */}
              <Route index element={<InicioSegunRol />} />
              <Route
                path="mi-trabajo"
                element={
                  <ProtectedRoute modulo="mantenimientos">
                    <MiTrabajoPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="clientes"
                element={
                  <ProtectedRoute modulo="clientes">
                    <ClientsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="vehiculos"
                element={
                  <ProtectedRoute modulo="vehiculos">
                    <VehiclesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="mapa"
                element={
                  <ProtectedRoute modulo="mapa">
                    <FleetMapPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="inventario"
                element={
                  <ProtectedRoute modulo="inventario">
                    <InventoryIntakePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="mantenimientos"
                element={
                  <ProtectedRoute modulo="mantenimientos">
                    <MaintenancePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="reportes"
                element={
                  <ProtectedRoute modulo="reportes">
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="finanzas"
                element={
                  <ProtectedRoute modulo="finanzas">
                    <FinancePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="usuarios"
                element={
                  <ProtectedRoute allowedRoles={["ADMIN"]}>
                    <UsersAdminPage />
                  </ProtectedRoute>
                }
              />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <Toaster />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
