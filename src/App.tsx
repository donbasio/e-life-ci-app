import { InterventionPage, InterventionsPage } from './features/interventions/InterventionPages'
import { SupervisionPage } from './features/supervision/SupervisionPage'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { HomeRedirect, Require, RequireAuth } from '@/components/layout/guards'
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage'
import { MyInterventionPage, MyInterventionsPage } from '@/features/inspections/FieldPages'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { ClientPage, ClientsPage } from '@/features/clients/ClientPages'
import { SitePage, SitesPage } from '@/features/sites/SitePages'
import { VaultPage } from '@/features/vault/VaultPage'
import { CatalogPage } from '@/features/catalog/CatalogPage'
import { CreditNotesPage, DocPage, InvoicesPage, QuotesPage } from '@/features/billing/BillingPages'
import { AtAuditPage as AuditPage, AtSettingsPage as SettingsPage, AtUsersPage as UsersPage } from '@/features/admin/AdminPages'

// BrowserRouter : URL propres (app.e-life.ci/sites/…) ; l'hébergement renvoie tout vers index.html (.htaccess)
const router = createBrowserRouter([
  { path: '/connexion', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [{ path: 'nouveau-mot-de-passe', element: <ChangePasswordPage /> }, {
      element: <AppLayout />,
      children: [
        { index: true, element: <HomeRedirect><DashboardPage /></HomeRedirect> },
        {
          element: <Require permission="field.access" />,
          children: [
            { path: 'mes-interventions', element: <MyInterventionsPage /> },
            { path: 'mes-interventions/:id', element: <MyInterventionPage /> }
          ]
        },
        {
          element: <Require permission="team.access" />,
          children: [
            { path: 'clients', element: <ClientsPage /> },
            { path: 'clients/:id', element: <ClientPage /> },
            { path: 'sites', element: <SitesPage /> },
            { path: 'sites/:id', element: <SitePage /> },
            { path: 'catalogue', element: <CatalogPage /> },
            { path: 'interventions', element: <InterventionsPage /> },
            { path: 'interventions/:id', element: <InterventionPage /> },
            { element: <Require permission="vault.access" />, children: [{ path: 'coffre-fort', element: <VaultPage /> }] },
            { element: <Require permission="supervision.access" />, children: [{ path: 'supervision', element: <SupervisionPage /> }] },
            {
              element: <Require permission="billing.access" />,
              children: [
                { path: 'devis', element: <QuotesPage /> },
                { path: 'devis/:id', element: <DocPage kind="quote" key="quote" /> },
                { path: 'factures', element: <InvoicesPage /> },
                { path: 'factures/:id', element: <DocPage kind="invoice" key="invoice" /> },
                { path: 'avoirs', element: <CreditNotesPage /> },
                { path: 'avoirs/:id', element: <DocPage kind="credit" key="credit" /> }
              ]
            },
            {
              path: 'admin',
              element: <Require permission="admin.access" />,
              children: [
                { index: true, element: <Navigate to="utilisateurs" replace /> },
                { path: 'utilisateurs', element: <UsersPage /> },
                { path: 'audit', element: <AuditPage /> },
                { path: 'parametres', element: <SettingsPage /> }
              ]
            },
          ]
        },
        { path: '*', element: <Navigate to="/" replace /> }
      ]
    }]
  }
])

export function App() {
  return <RouterProvider router={router} />
}
