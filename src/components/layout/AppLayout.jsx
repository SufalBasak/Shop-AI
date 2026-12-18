import React, { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  CreditCard,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { Dropdown, DropdownItem } from '../common';
import { ShopAILogo } from '../../pages/public/PublicLayout';

export function AppLayout() {
  const { user, profile, isSuperAdmin, signOut } = useAuth();
  const { organization, role, stores, currentStore, switchStore, hasPermission } = useBusiness();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const navigate = useNavigate();

  const { data: unreadNotifications = [] } = useQuery({
    queryKey: ['unread-notifications', organization?.id],
    enabled: Boolean(organization?.id),
    refetchInterval: 30000,
    queryFn: async () => {
      const { data } = await supabase
        .from('notifications')
        .select('id, title, message, severity, created_at')
        .eq('organization_id', organization.id)
        .eq('is_read', false)
        .order('created_at', { ascending: false })
        .limit(5);
      return data || [];
    },
  });

  const sections = useMemo(
    () => [
      {
        title: 'Operations',
        items: [
          { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true, perm: 'view_dashboard' },
          { to: '/app/pos', label: 'POS Billing', icon: ShoppingCart, perm: 'create_sales' },
          { to: '/app/products', label: 'Products', icon: Package, perm: 'manage_products' },
          { to: '/app/inventory', label: 'Inventory', icon: Store, perm: 'manage_inventory' },
          { to: '/app/purchases', label: 'Purchases', icon: Truck, perm: 'manage_purchases' },
          { to: '/app/suppliers', label: 'Suppliers', icon: Building2, perm: 'manage_purchases' },
          { to: '/app/customers', label: 'Customers', icon: Users, perm: 'manage_customers' },
          { to: '/app/expenses', label: 'Expenses', icon: Wallet, perm: 'manage_expenses' },
          { to: '/app/sales', label: 'Sales & Invoices', icon: Receipt, perm: 'view_sales' },
          { to: '/app/reports', label: 'Reports & Analytics', icon: BarChart3, perm: 'view_reports' },
          { to: '/app/ai', label: 'AI Assistant', icon: Bot, perm: 'use_ai_assistant' },
          { to: '/app/notifications', label: 'Notifications', icon: Bell },
        ],
      },
      {
        title: 'Business Management',
        items: [
          { to: '/app/stores', label: 'Stores', icon: Building2, perm: 'manage_stores' },
          { to: '/app/staff', label: 'Staff', icon: UserCheck, perm: 'manage_staff' },
          { to: '/app/roles', label: 'Roles & Permissions', icon: Shield, perm: 'manage_staff' },
        ],
      },
      {
        title: 'Account',
        items: [
          { to: '/app/billing', label: 'Subscription & Billing', icon: CreditCard, perm: 'manage_subscription' },
          { to: '/app/settings', label: 'Settings', icon: Settings, perm: 'manage_settings' },
          { to: '/app/help', label: 'Help & Support', icon: HelpCircle },
        ],
      },
    ],
    []
  );

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!quickSearch.trim()) return;
    navigate(`/app/products?q=${encodeURIComponent(quickSearch.trim())}`);
    setQuickSearch('');
  };

  const renderNavContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] shrink-0">
        <Link to="/app" className="flex items-center gap-2.5 min-w-0">
          {organization?.logo_url ? (
            <img
              src={organization.logo_url}
              alt={organization.name}
              className="h-8 w-8 rounded-lg object-cover border border-[#E2E8F0]"
            />
          ) : (
            <ShopAILogo />
          )}
          {organization?.logo_url && (
            <span className="font-bold text-sm text-[#0F172A] truncate">{organization.name}</span>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {sections.map((section) => {
          const visibleItems = section.items.filter((i) => !i.perm || hasPermission(i.perm));
          if (visibleItems.length === 0) return null;
          return (
            <div key={section.title}>
              <p className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                {section.title}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between px-2.5 py-2 rounded-[9px] text-[13px] font-medium transition-colors ${
                          isActive
                            ? 'bg-[#EFF6FF] text-[#2563EB]'
                            : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.to === '/app/notifications' && unreadNotifications.length > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-[#DC2626] text-white">
                          {unreadNotifications.length}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}

        {isSuperAdmin && (
          <div>
            <p className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Platform
            </p>
            <NavLink
              to="/admin"
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-[9px] text-[13px] font-medium text-[#1D4ED8] bg-[#EFF6FF]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Super Admin Panel</span>
            </NavLink>
          </div>
        )}
      </div>

      <div className="p-3 border-t border-[#E2E8F0] bg-[#F8FAFC] shrink-0">
        <div className="px-2 py-1.5">
          <p className="text-xs font-semibold text-[#0F172A] truncate">{organization?.name}</p>
          <p className="text-[11px] text-[#64748B] truncate">
            {role?.name || 'Member'} • {organization?.category}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-white border-r border-[#E2E8F0] shrink-0 sticky top-0 h-screen">
        {renderNavContent()}
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#0F172A]/40" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-[#E2E8F0] z-10">
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form onSubmit={handleSearchSubmit} className="relative hidden sm:block w-full max-w-xs">
              <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search products, SKUs, barcodes..."
                className="w-full h-9 pl-9 pr-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Store Selector */}
            {stores.length > 0 && (
              <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[10px] px-2.5 h-9">
                <Store className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                <select
                  value={currentStore?.id || ''}
                  onChange={(e) => switchStore(e.target.value)}
                  className="bg-transparent text-xs font-medium text-[#0F172A] focus:outline-none cursor-pointer max-w-[140px]"
                  aria-label="Select Store"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Notifications Dropdown */}
            <Dropdown
              trigger={
                <button
                  type="button"
                  className="relative h-9 w-9 rounded-[10px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] flex items-center justify-center text-[#475569] cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications.length > 0 && (
                    <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-semibold flex items-center justify-center">
                      {unreadNotifications.length}
                    </span>
                  )}
                </button>
              }
            >
              <div className="px-3.5 py-2 border-b border-[#E2E8F0] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A]">Notifications</span>
                <Link to="/app/notifications" className="text-[11px] text-[#2563EB] hover:underline">
                  View all
                </Link>
              </div>
              {unreadNotifications.length === 0 ? (
                <div className="px-3.5 py-4 text-xs text-[#64748B] text-center">No unread alerts</div>
              ) : (
                <div className="max-w-64 divide-y divide-[#E2E8F0]">
                  {unreadNotifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => navigate('/app/notifications')}
                      className="px-3.5 py-2.5 hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <p className="text-xs font-medium text-[#0F172A] truncate">{n.title}</p>
                      <p className="text-[11px] text-[#64748B] line-clamp-2 mt-0.5">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </Dropdown>

            {/* Help */}
            <button
              type="button"
              onClick={() => navigate('/app/help')}
              title="Help & Support"
              className="hidden sm:flex h-9 w-9 rounded-[10px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] items-center justify-center text-[#475569] cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            {/* User Profile Dropdown */}
            <Dropdown
              trigger={
                <button
                  type="button"
                  className="flex items-center gap-2 h-9 pl-2 pr-3 rounded-[10px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <div className="h-6 w-6 rounded-full bg-[#2563EB] text-white text-xs font-semibold flex items-center justify-center">
                    {(profile?.full_name || user?.email || 'U')[0].toUpperCase()}
                  </div>
                  <span className="hidden md:inline text-xs font-medium text-[#0F172A] max-w-[110px] truncate">
                    {profile?.full_name || user?.email}
                  </span>
                </button>
              }
            >
              <div className="px-3.5 py-2 border-b border-[#E2E8F0]">
                <p className="text-xs font-semibold text-[#0F172A] truncate">{profile?.full_name || 'User'}</p>
                <p className="text-[11px] text-[#64748B] truncate">{user?.email}</p>
              </div>
              <DropdownItem icon={Settings} onClick={() => navigate('/app/settings')}>
                Business Settings
              </DropdownItem>
              <DropdownItem icon={FileText} onClick={() => navigate('/app/billing')}>
                Subscription
              </DropdownItem>
              {isSuperAdmin && (
                <DropdownItem icon={ShieldCheck} onClick={() => navigate('/admin')}>
                  Super Admin Panel
                </DropdownItem>
              )}
              <div className="border-t border-[#E2E8F0] my-1" />
              <DropdownItem icon={LogOut} danger onClick={signOut}>
                Sign out
              </DropdownItem>
            </Dropdown>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
