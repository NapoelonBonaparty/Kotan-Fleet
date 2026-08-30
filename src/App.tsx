import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthProvider } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Toaster } from "@/components/ui/sonner";

import Login from "@/modules/auth/Login";
import UsersAdminPage from "@/modules/auth/UsersAdminPage";
import Dashboard from "@/modules/dashboard/Dashboard";
import ClientsPage from "@/modules/clients/ClientsPage";
import VehiclesPage from "@/modules/vehicles/VehiclesPage";
import FleetMapPage from "@/modules/map/FleetMapPage";
import InventoryIntakePage from "@/modules/inventory/InventoryIntakePage";
import MaintenancePage from "@/modules/maintenance/MaintenancePage";
import ReportsPage from "@/modules/reports/ReportsPage";
import FinancePage from "@/modules/finance/FinancePage";

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AuthProvider>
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
          <Toaster />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
