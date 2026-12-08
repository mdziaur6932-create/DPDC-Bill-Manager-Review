import React from 'react';
import { HashRouter, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import { I18nContext, I18nProvider } from '@/i18n/I18nContext';
import { en } from '@/i18n/en';
import { ThemeProvider } from './ThemeContext';
import { UserProvider, useCurrentUser } from './UserContext';
import { canRoleAccessRoute } from '@/services/featureGates';
import { ToastProvider } from '@/components/ui';
import { AppShell } from './AppShell';
import { PropertiesPage } from '@/modules/properties/PropertiesPage';
import { MetersPage } from '@/modules/meters/MetersPage';
import { ResidentsPage } from '@/modules/residents/ResidentsPage';
import { ReadingsPage } from '@/modules/readings/ReadingsPage';
import { CalculationsPage } from '@/modules/calculations/CalculationsPage';
import { BillingCyclesPage } from '@/modules/billing/BillingCyclesPage';
import { RechargesPage } from '@/modules/billing/RechargesPage';
import { TariffsPage } from '@/modules/billing/TariffsPage';
import { ChargesPage } from '@/modules/billing/ChargesPage';
import { PaymentsPage } from '@/modules/payments/PaymentsPage';
import { PimListPage } from '@/modules/personal-information/PimListPage';
import { PimEditorPage } from '@/modules/personal-information/PimEditorPage';
import { PimCategoriesPage } from '@/modules/personal-information/PimCategoriesPage';
import { PimAttachmentsPage } from '@/modules/personal-information/PimAttachmentsPage';
import { PimRecycleBinPage } from '@/modules/personal-information/PimRecycleBinPage';
import { PimBackupPage } from '@/modules/personal-information/PimBackupPage';
import { DashboardPage } from '@/modules/dashboard/DashboardPage';
import { ReportsPage } from '@/modules/reports/ReportsPage';
import { SyncCenterPage } from '@/modules/backup/SyncCenterPage';
import { AuditLogsPage } from '@/modules/settings/AuditLogsPage';
import { SettingsPage } from '@/modules/settings/SettingsPage';

export function RoleGuardedRoute({ children }: { children: React.ReactNode }) {
  const { accountMode } = useCurrentUser();
  const i18nCtx = React.useContext(I18nContext);
  const t = i18nCtx?.t ?? en;
  const location = useLocation();
  if (!canRoleAccessRoute(accountMode, location.pathname)) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
      >
        <strong>{t.settings.accessDeniedTitle}</strong> {t.settings.accessDeniedMessage}
      </div>
    );
  }
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/properties" element={<PropertiesPage />} />
        <Route path="/meters" element={<MetersPage />} />
        <Route path="/residents" element={<ResidentsPage />} />
        <Route path="/billing-cycles" element={<BillingCyclesPage />} />
        <Route path="/readings" element={<ReadingsPage />} />
        <Route
          path="/recharges"
          element={
            <RoleGuardedRoute>
              <RechargesPage />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/tariffs"
          element={
            <RoleGuardedRoute>
              <TariffsPage />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/charges"
          element={
            <RoleGuardedRoute>
              <ChargesPage />
            </RoleGuardedRoute>
          }
        />
        <Route path="/calculations" element={<CalculationsPage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/reports" element={<ReportsPage />} />

        {/* Independent Personal Information Manager Routes (Owner/Guest only) */}
        <Route
          path="/pim"
          element={
            <RoleGuardedRoute>
              <PimListPage mode="all" />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/new"
          element={
            <RoleGuardedRoute>
              <PimEditorPage />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/edit/:id"
          element={
            <RoleGuardedRoute>
              <PimEditorPage />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/categories"
          element={
            <RoleGuardedRoute>
              <PimCategoriesPage />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/favourites"
          element={
            <RoleGuardedRoute>
              <PimListPage mode="favourites" />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/pinned"
          element={
            <RoleGuardedRoute>
              <PimListPage mode="pinned" />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/recent"
          element={
            <RoleGuardedRoute>
              <PimListPage mode="recent" />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/attachments"
          element={
            <RoleGuardedRoute>
              <PimAttachmentsPage />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/recycle-bin"
          element={
            <RoleGuardedRoute>
              <PimRecycleBinPage />
            </RoleGuardedRoute>
          }
        />
        <Route
          path="/pim/backup"
          element={
            <RoleGuardedRoute>
              <PimBackupPage />
            </RoleGuardedRoute>
          }
        />

        {/* System Routes */}
        <Route path="/sync" element={<SyncCenterPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <ToastProvider>
          <UserProvider>
            <HashRouter>
              <AppRoutes />
            </HashRouter>
          </UserProvider>
        </ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
