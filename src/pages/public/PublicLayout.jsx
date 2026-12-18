import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Button } from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';

export function ShopAILogo({ className = '' }) {
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <div className="h-8 w-8 rounded-[9px] bg-[#2563EB] flex items-center justify-center shadow-xs">
        <svg className="h-4.5 w-4.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M12 2L20 6.5V17.5L12 22L4 17.5V6.5L12 2Z" strokeLinejoin="round" />
          <path d="M12 12L20 6.5M12 12V22M12 12L4 6.5" strokeLinejoin="round" />
        </svg>
      </div>
      <span className="font-bold text-lg tracking-tight text-[#0F172A]">ShopAI</span>
    </div>
  );
}

export function PublicNavbar() {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { to: '/features', label: 'Features' },
    { to: '/pricing', label: 'Pricing' },
    { to: '/about', label: 'About' },
    { to: '/contact', label: 'Contact' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-[#E2E8F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link to="/" className="shrink-0">
          <ShopAILogo />
        </Link>

        <nav className="hidden md:flex items-center gap-7">
          {navLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `text-sm font-medium transition-colors ${
                  isActive ? 'text-[#2563EB]' : 'text-[#64748B] hover:text-[#0F172A]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <Link to="/app">
              <Button size="md">Open Dashboard</Button>
            </Link>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost" size="md">
                  Sign in
                </Button>
              </Link>
              <Link to="/register">
                <Button size="md">Get Started</Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden p-2 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2E8F0] bg-white px-4 py-4 space-y-3">
          {navLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className="block py-1.5 text-sm font-medium text-[#0F172A]"
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-[#E2E8F0] flex flex-col gap-2">
            {user ? (
              <Link to="/app" onClick={() => setMobileOpen(false)}>
                <Button className="w-full">Open Dashboard</Button>
              </Link>
            ) : (
              <>
                <Link to="/login" onClick={() => setMobileOpen(false)}>
                  <Button variant="secondary" className="w-full">
                    Sign in
                  </Button>
                </Link>
                <Link to="/register" onClick={() => setMobileOpen(false)}>
                  <Button className="w-full">Get Started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="bg-white border-t border-[#E2E8F0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          <div className="col-span-2 md:col-span-1">
            <ShopAILogo />
            <p className="mt-3 text-xs text-[#64748B] leading-relaxed">
              Multi-tenant retail ERP, POS billing, inventory ledger, and AI business intelligence built for modern retail businesses.
            </p>
          </div>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A] mb-3">Product</h4>
            <ul className="space-y-2 text-sm text-[#64748B]">
              <li><Link to="/features" className="hover:text-[#0F172A]">POS & Billing</Link></li>
              <li><Link to="/features" className="hover:text-[#0F172A]">Inventory Ledger</Link></li>
              <li><Link to="/features" className="hover:text-[#0F172A]">Multi-Store Control</Link></li>
              <li><Link to="/pricing" className="hover:text-[#0F172A]">Pricing Plans</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A] mb-3">Company</h4>
            <ul className="space-y-2 text-sm text-[#64748B]">
              <li><Link to="/about" className="hover:text-[#0F172A]">About ShopAI</Link></li>
              <li><Link to="/contact" className="hover:text-[#0F172A]">Contact Sales</Link></li>
              <li><Link to="/login" className="hover:text-[#0F172A]">Customer Portal</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A] mb-3">Industries</h4>
            <ul className="space-y-2 text-sm text-[#64748B]">
              <li>Grocery & Supermarkets</li>
              <li>Apparel & Footwear</li>
              <li>Electronics & Pharmacies</li>
              <li>Wholesale Distributors</li>
            </ul>
          </div>
        </div>
        <div className="mt-10 pt-6 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <p>© {new Date().getFullYear()} ShopAI Technologies. All rights reserved.</p>
          <p>Enterprise Multi-Tenant Retail Management Platform</p>
        </div>
      </div>
    </footer>
  );
}

export function PublicLayout({ children }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <PublicNavbar />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
