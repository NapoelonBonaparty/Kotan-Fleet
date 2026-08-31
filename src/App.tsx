import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { AuthProvider } from "@/context/AuthContext";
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

/** Lo que se ve mientras el módulo llega. Mismo gesto que el de ProtectedRoute, para que el salto
 *  entre "verificando sesión" y "cargando módulo" no se note. */
function CargandoModulo() {
  return (
    <div className="flex h-full w-full items-center justify-center py-20">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      <span className="sr-only">Cargando módulo…</span>
    </div>
  );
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
              <Route index element={<Dashboard />} />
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
