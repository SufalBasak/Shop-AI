import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Building2,
  Check,
  ChevronDown,
  Layers,
  Package,
  Play,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Button, Card, Modal } from '../../components/common';
import { PublicLayout } from './PublicLayout';

const CORE_FEATURES = [
  {
    icon: ShoppingCart,
    title: 'Fast POS Billing',
    description: 'Barcode scanning, variant selection, GST invoicing, split payments, and instant PDF receipts.',
  },
  {
    icon: Package,
    title: 'Immutable Inventory Ledger',
    description: 'Real-time stock tracking across stores with full movement history for sales, purchases, and transfers.',
  },
  {
    icon: Building2,
    title: 'Multi-Store Operations',
    description: 'Manage branches from one unified console with store-specific staff permissions and stock transfers.',
  },
  {
    icon: Bot,
    title: 'ShopAI Business Assistant',
    description: 'Ask natural language questions grounded strictly in your real database sales, costs, and stock.',
  },
  {
    icon: BarChart3,
    title: 'Accurate Profit Analytics',
    description: 'Separate revenue from gross profit using real COGS and expense records with CSV and PDF exports.',
  },
  {
    icon: ShieldCheck,
    title: 'Enterprise RBAC & Audit',
    description: 'Row-level multi-tenant isolation, role-based permissions, and complete financial audit trails.',
  },
];

const INDUSTRIES = [
  { name: 'Grocery & Supermarkets', detail: 'High-speed barcode checkout, unit weights, and low-stock alerts.' },
  { name: 'Clothing & Apparel', detail: 'Size & color variants, seasonal markdowns, and multi-branch transfers.' },
  { name: 'Electronics & Mobile', detail: 'SKU tracking, GST invoices, supplier POs, and warranty-ready bills.' },
  { name: 'Pharmacies & Wellness', detail: 'Fast billing, stock minimums, and supplier purchase tracking.' },
  { name: 'Wholesale & Distribution', detail: 'Customer credit balances, bulk purchases, and margin visibility.' },
  { name: 'Multi-Outlet Retail', detail: 'Centralized catalog with store-level pricing and staff controls.' },
];

const PRICING_TIERS = [
  {
    name: 'Free',
    price: '₹0',
    period: '/month',
    desc: 'Get started with digital POS billing and catalog tracking.',
    features: ['1 Store location', 'Up to 100 products', 'POS billing & PDF invoices', '10 AI assistant queries/mo'],
    cta: 'Start Free',
    popular: false,
  },
  {
    name: 'Starter',
    price: '₹999',
    period: '/month',
    desc: 'Complete inventory ledger and supplier workflows for growing shops.',
    features: ['1 Store location', 'Up to 1,500 products', 'Inventory ledger & POs', '100 AI assistant queries/mo'],
    cta: 'Choose Starter',
    popular: false,
  },
  {
    name: 'Growth',
    price: '₹2,499',
    period: '/month',
    desc: 'Multi-store control, staff RBAC, and deep profit intelligence.',
    features: ['Up to 3 Stores', 'Up to 10,000 products', 'Staff roles & store access', '500 AI assistant queries/mo'],
    cta: 'Start Growth',
    popular: true,
  },
  {
    name: 'Business',
    price: '₹5,999',
    period: '/month',
    desc: 'Scale retail chains with WhatsApp alerts and high-volume AI.',
    features: ['Up to 15 Stores', 'Up to 100,000 products', 'Inter-store transfers', 'WhatsApp & 2,500 AI queries/mo'],
    cta: 'Choose Business',
    popular: false,
  },
];

const FAQS = [
  {
    q: 'Is each business completely isolated in ShopAI?',
    a: 'Yes. ShopAI enforces multi-tenant isolation at the PostgreSQL database layer using Row Level Security (RLS), ensuring one business can never view or modify another business’s records.',
  },
  {
    q: 'Does ShopAI support GST billing and Indian payment methods?',
    a: 'Yes. You can configure GSTIN per business or store, item-level tax percentages, and record Cash, UPI, Card, or Bank Transfer payments on every invoice.',
  },
  {
    q: 'How does the AI Business Assistant work?',
    a: 'ShopAI Assistant connects through a secure backend Edge Function to query your verified sales, inventory, and expense records—never inventing numbers or exposing API keys.',
  },
  {
    q: 'Can I manage multiple retail branches and restrict staff per store?',
    a: 'Yes. You can create multiple stores, transfer stock between them, and assign cashiers or managers to specific stores with granular permissions.',
  },
];

export default function LandingPage() {
  const [demoOpen, setDemoOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-20 lg:pt-24 lg:pb-24">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-medium text-[#1D4ED8] mb-6">
              <Store className="h-3.5 w-3.5" />
              Enterprise Multi-Tenant Retail SaaS
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-bold tracking-tight text-[#0F172A] leading-[1.12]">
              Run Your Entire Retail Business Smarter with ShopAI.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#64748B] leading-relaxed max-w-2xl mx-auto">
              Unify POS billing, immutable inventory ledgers, supplier purchases, GST invoicing, multi-store staff controls, and AI-powered analytics in one clean enterprise platform.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link to="/register">
                <Button size="lg" className="px-6">
                  Get Started <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Button variant="secondary" size="lg" icon={Play} onClick={() => setDemoOpen(true)}>
                Watch Demo
              </Button>
            </div>
          </div>

          {/* Dashboard UI Preview (Architectural Showcase) */}
          <div className="mt-14 max-w-5xl mx-auto">
            <div className="rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:p-4 shadow-sm">
              <div className="rounded-[10px] border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#E2E8F0]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#E2E8F0]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#E2E8F0]" />
                    <span className="ml-3 text-xs font-medium text-[#64748B]">ShopAI Workspace — Main Branch</span>
                  </div>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2563EB]">
                    Live Architecture Preview
                  </span>
                </div>
                <div className="p-5 grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-[#E2E8F0]">
                  {[
                    { label: 'POS Checkout', value: 'Barcode & GST', sub: 'Atomic stock deduction' },
                    { label: 'Stock Ledger', value: 'Immutable', sub: 'Full audit movement log' },
                    { label: 'Multi-Store', value: 'Branch Sync', sub: 'Store-level RBAC access' },
                    { label: 'ShopAI Copilot', value: 'Verified Data', sub: 'Real-time SQL insights' },
                  ].map((item) => (
                    <div key={item.label} className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC]">
                      <p className="text-xs text-[#64748B]">{item.label}</p>
                      <p className="text-base font-semibold text-[#0F172A] mt-1">{item.value}</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">{item.sub}</p>
                    </div>
                  ))}
                </div>
                <div className="p-5 grid md:grid-cols-3 gap-4 text-left">
                  <div className="md:col-span-2 p-4 rounded-[10px] border border-[#E2E8F0] bg-white">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold text-[#0F172A]">Workflow Architecture</span>
                      <span className="text-xs text-[#2563EB] font-medium">End-to-End Traceability</span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                        <Receipt className="h-4 w-4 text-[#2563EB] mb-1.5" />
                        <p className="font-medium text-[#0F172A]">1. Purchase Order</p>
                        <p className="text-[#64748B] mt-0.5">Receive stock from suppliers into store inventory.</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                        <ShoppingCart className="h-4 w-4 text-[#16A34A] mb-1.5" />
                        <p className="font-medium text-[#0F172A]">2. POS Billing</p>
                        <p className="text-[#64748B] mt-0.5">Generate sequential GST invoices & record payments.</p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                        <TrendingUp className="h-4 w-4 text-[#F59E0B] mb-1.5" />
                        <p className="font-medium text-[#0F172A]">3. Profit Reports</p>
                        <p className="text-[#64748B] mt-0.5">True COGS gross profit & expense breakdown.</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                        <Bot className="h-4 w-4 text-[#2563EB]" /> ShopAI Assistant
                      </div>
                      <p className="text-xs text-[#64748B] mt-2">
                        “Which products are below minimum stock and what were my top categories this month?”
                      </p>
                    </div>
                    <Link to="/register" className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline">
                      Create your workspace <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Features */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">
            Everything retail operators need in one system
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[#64748B]">
            Built with strict database integrity so your stock counts, tax calculations, and financial reports stay accurate as you scale.
          </p>
        </div>

        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {CORE_FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <Card key={feat.title} className="hover:border-[#CBD5E1] transition-colors">
                <div className="h-9 w-9 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-4">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <h3 className="text-base font-semibold text-[#0F172A]">{feat.title}</h3>
                <p className="mt-1.5 text-sm text-[#64748B] leading-relaxed">{feat.description}</p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Industry Solutions */}
      <section className="py-20 bg-white border-y border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">Built for every retail vertical</h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#64748B]">
              From single-counter kirana stores to multi-city retail chains and wholesale depots.
            </p>
          </div>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {INDUSTRIES.map((ind) => (
              <div key={ind.name} className="p-5 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC]">
                <h3 className="text-sm font-semibold text-[#0F172A]">{ind.name}</h3>
                <p className="mt-1.5 text-sm text-[#64748B]">{ind.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">
              Zero silent deletions. Zero stock mismatches.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#64748B] leading-relaxed">
              Unlike basic billing tools that overwrite numbers, ShopAI runs every checkout, return, adjustment, and purchase receipt through atomic database transactions.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                'Atomic POS checkout prevents overselling and duplicate invoice submissions',
                'Every stock change writes to an immutable inventory movement ledger',
                'Role-based access control enforced in PostgreSQL RLS policies',
                'Instant CSV & PDF exports for GST accountants and audits',
              ].map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm text-[#0F172A]">
                  <Check className="h-4 w-4 text-[#16A34A] mt-0.5 shrink-0" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Card>
              <Layers className="h-5 w-5 text-[#2563EB] mb-3" />
              <p className="text-2xl font-bold text-[#0F172A]">28 Tables</p>
              <p className="text-xs text-[#64748B] mt-1">Normalized multi-tenant retail ERP schema</p>
            </Card>
            <Card>
              <ShieldCheck className="h-5 w-5 text-[#16A34A] mb-3" />
              <p className="text-2xl font-bold text-[#0F172A]">100% RLS</p>
              <p className="text-xs text-[#64748B] mt-1">Strict tenant & store isolation at DB level</p>
            </Card>
            <Card>
              <Users className="h-5 w-5 text-[#2563EB] mb-3" />
              <p className="text-2xl font-bold text-[#0F172A]">6 Roles</p>
              <p className="text-xs text-[#64748B] mt-1">Owner, Admin, Manager, Cashier, Inventory, Accountant</p>
            </Card>
            <Card>
              <Bot className="h-5 w-5 text-[#F59E0B] mb-3" />
              <p className="text-2xl font-bold text-[#0F172A]">Read-Only AI</p>
              <p className="text-xs text-[#64748B] mt-1">Grounded in live verified business records</p>
            </Card>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="py-20 bg-white border-y border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">Transparent pricing for every stage</h2>
            <p className="mt-2 text-sm sm:text-base text-[#64748B]">
              Start free and upgrade anytime via Razorpay as your stores and catalog expand.
            </p>
          </div>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PRICING_TIERS.map((tier) => (
              <Card
                key={tier.name}
                className={`flex flex-col justify-between ${
                  tier.popular ? 'border-[#2563EB] ring-1 ring-[#2563EB]' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-[#0F172A]">{tier.name}</h3>
                    {tier.popular && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2563EB]">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl font-bold text-[#0F172A]">{tier.price}</span>
                    <span className="text-xs text-[#64748B]">{tier.period}</span>
                  </div>
                  <p className="mt-2 text-xs text-[#64748B]">{tier.desc}</p>
                  <ul className="mt-5 space-y-2.5">
                    {tier.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-xs text-[#0F172A]">
                        <Check className="h-3.5 w-3.5 text-[#16A34A] mt-0.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link to="/register" className="mt-6 block">
                  <Button variant={tier.popular ? 'primary' : 'secondary'} className="w-full">
                    {tier.cta}
                  </Button>
                </Link>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-20 max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] text-center">Frequently asked questions</h2>
        <div className="mt-8 space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="bg-white border border-[#E2E8F0] rounded-[12px] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer"
                >
                  <span className="text-sm font-semibold text-[#0F172A]">{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#64748B] transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && <div className="px-5 pb-4 text-sm text-[#64748B] leading-relaxed">{item.a}</div>}
              </div>
            );
          })}
        </div>
      </section>

      <Modal
        open={demoOpen}
        onClose={() => setDemoOpen(false)}
        title="ShopAI Interactive Walkthrough"
        subtitle="Explore how ShopAI connects POS, Inventory, Purchases, and AI Analytics"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDemoOpen(false)}>
              Close
            </Button>
            <Link to="/register" onClick={() => setDemoOpen(false)}>
              <Button>Create Free Account</Button>
            </Link>
          </>
        }
      >
        <div className="space-y-4 text-sm text-[#475569]">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <p className="font-semibold text-[#0F172A]">Step 1: Onboard Business & Store</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Register via Supabase Auth, complete the 1-minute business onboarding wizard, and automatically initialize your Main Store and RBAC roles.
              </p>
            </div>
            <div className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <p className="font-semibold text-[#0F172A]">Step 2: Add Products & Receive Stock</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Import products via CSV or create them with barcode/SKU/variants, then receive supplier purchase orders into your immutable inventory ledger.
              </p>
            </div>
            <div className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <p className="font-semibold text-[#0F172A]">Step 3: Fast POS Checkout</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Scan barcodes, apply customer discounts, select UPI/Cash/Card, generate sequential GST invoices, and print or export PDF receipts.
              </p>
            </div>
            <div className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC]">
              <p className="font-semibold text-[#0F172A]">Step 4: Ask ShopAI Assistant</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Query your live store metrics in plain English to spot low-stock risks, compare monthly revenue, and track expenses.
              </p>
            </div>
          </div>
        </div>
      </Modal>
    </PublicLayout>
  );
}
