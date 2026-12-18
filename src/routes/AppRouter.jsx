import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useBusiness } from '../contexts/BusinessContext';
import { AppLayout } from '../components/layout/AppLayout';
import { ErrorState } from '../components/common';

// Public Pages
import LandingPage from '../pages/public/LandingPage';
import FeaturesPage from '../pages/public/FeaturesPage';
import PricingPage from '../pages/public/PricingPage';
import AboutPage from '../pages/public/AboutPage';
import ContactPage from '../pages/public/ContactPage';

// Auth & Onboarding
import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage';
import OnboardingWizardPage from '../pages/auth/OnboardingWizardPage';

// App Pages
import DashboardPage from '../pages/dashboard/DashboardPage';
import POSPage from '../pages/pos/POSPage';
import ProductsPage from '../pages/products/ProductsPage';
import ProductDetailsPage from '../pages/products/ProductDetailsPage';
import InventoryPage from '../pages/inventory/InventoryPage';
import PurchasesPage from '../pages/purchases/PurchasesPage';
import SuppliersPage from '../pages/suppliers/SuppliersPage';
import CustomersPage from '../pages/customers/CustomersPage';
import ExpensesPage from '../pages/expenses/ExpensesPage';
import SalesPage from '../pages/sales/SalesPage';
import ReportsPage from '../pages/reports/ReportsPage';
import AIAssistantPage from '../pages/ai/AIAssistantPage';
import NotificationsPage from '../pages/notifications/NotificationsPage';
import StoresPage from '../pages/stores/StoresPage';
import StaffPage from '../pages/staff/StaffPage';
import RolesPage from '../pages/staff/RolesPage';
import BillingPage from '../pages/subscriptions/BillingPage';
import SettingsPage from '../pages/settings/SettingsPage';
import HelpPage from '../pages/settings/HelpPage';
import SuperAdminPage from '../pages/admin/SuperAdminPage';

function FullPageLoader() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 rounded-full border-2 border-[#2563EB] border-t-transparent animate-spin" />
        <p className="text-xs font-medium text-[#64748B]">Loading ShopAI workspace...</p>
      </div>
    </div>
  );
}

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function RequireBusiness({ children }) {
  const { loading, hasOrganization } = useBusiness();
  if (loading) return <FullPageLoader />;
  if (!hasOrganization) return <Navigate to="/onboarding" replace />;
  return children;
}

function RequirePermission({ perm, children }) {
  const { hasPermission } = useBusiness();
  if (perm && !hasPermission(perm)) {
    return (
      <ErrorState
        title="Access Restricted"
        message={`Your role does not include the "${perm}" permission. Contact your business administrator.`}
      />
    );
  }
  return children;
}

function RequireSuperAdmin({ children }) {
  const { user, isSuperAdmin, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!isSuperAdmin) return <Navigate to="/app" replace />;
  return children;
}

export function AppRouter() {
  return (
    <Routes>
      {/* Public Website */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/features" element={<FeaturesPage />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />

      {/* Auth */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* Business Onboarding */}
      <Route
        path="/onboarding"
        element={
          <RequireAuth>
            <OnboardingWizardPage />
          </RequireAuth>
        }
      />

      {/* Super Admin */}
      <Route
        path="/admin"
        element={
          <RequireSuperAdmin>
            <SuperAdminPage />
          </RequireSuperAdmin>
        }
      />

      {/* Authenticated Business Workspace */}
      <Route
        path="/app"
        element={
          <RequireAuth>
            <RequireBusiness>
              <AppLayout />
            </RequireBusiness>
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route
          path="pos"
          element={
            <RequirePermission perm="create_sales">
              <POSPage />
            </RequirePermission>
          }
        />
        <Route
          path="products"
          element={
            <RequirePermission perm="manage_products">
              <ProductsPage />
            </RequirePermission>
          }
        />
        <Route
          path="products/:id"
          element={
            <RequirePermission perm="manage_products">
              <ProductDetailsPage />
            </RequirePermission>
          }
        />
        <Route
          path="inventory"
          element={
            <RequirePermission perm="manage_inventory">
              <InventoryPage />
            </RequirePermission>
          }
        />
        <Route
          path="purchases"
          element={
            <RequirePermission perm="manage_purchases">
              <PurchasesPage />
            </RequirePermission>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequirePermission perm="manage_purchases">
              <SuppliersPage />
            </RequirePermission>
          }
        />
        <Route
          path="customers"
          element={
            <RequirePermission perm="manage_customers">
              <CustomersPage />
            </RequirePermission>
          }
        />
        <Route
          path="expenses"
          element={
            <RequirePermission perm="manage_expenses">
              <ExpensesPage />
            </RequirePermission>
          }
        />
        <Route
          path="sales"
          element={
            <RequirePermission perm="view_sales">
              <SalesPage />
            </RequirePermission>
          }
        />
        <Route
          path="reports"
          element={
            <RequirePermission perm="view_reports">
              <ReportsPage />
            </RequirePermission>
          }
        />
        <Route
          path="ai"
          element={
            <RequirePermission perm="use_ai_assistant">
              <AIAssistantPage />
            </RequirePermission>
          }
        />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route
          path="stores"
          element={
            <RequirePermission perm="manage_stores">
              <StoresPage />
            </RequirePermission>
          }
        />
        <Route
          path="staff"
          element={
            <RequirePermission perm="manage_staff">
              <StaffPage />
            </RequirePermission>
          }
        />
        <Route
          path="roles"
          element={
            <RequirePermission perm="manage_staff">
              <RolesPage />
            </RequirePermission>
          }
        />
        <Route
          path="billing"
          element={
            <RequirePermission perm="manage_subscription">
              <BillingPage />
            </RequirePermission>
          }
        />
        <Route
          path="settings"
          element={
            <RequirePermission perm="manage_settings">
              <SettingsPage />
            </RequirePermission>
          }
        />
        <Route path="help" element={<HelpPage />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
