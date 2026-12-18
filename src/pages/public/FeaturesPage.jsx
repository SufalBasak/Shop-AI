import React from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Bot,
  Package,
  ShoppingCart,
  Truck,
  Users,
} from 'lucide-react';
import { Button, Card } from '../../components/common';
import { PublicLayout } from './PublicLayout';

const FEATURE_GROUPS = [
  {
    icon: ShoppingCart,
    title: 'Point of Sale (POS)',
    points: [
      'USB & camera barcode scanning with instant item lookup',
      'Product variants (size, color, unit) and item-level discounts',
      'Cash, UPI, Card, and Bank Transfer payment recording',
      'Idempotent atomic checkout prevents double-billing & overselling',
    ],
  },
  {
    icon: Package,
    title: 'Inventory & Multi-Store Transfers',
    points: [
      'Immutable stock movement ledger for every unit change',
      'Low-stock & out-of-stock real-time alerts',
      'Inter-store stock transfers with source/destination tracking',
      'Bulk CSV product import and structured export',
    ],
  },
  {
    icon: Truck,
    title: 'Purchases & Suppliers',
    points: [
      'Draft, ordered, received, and cancelled PO lifecycle',
      'One-click PO receipt automatically increments store stock',
      'Supplier directory with GSTIN & payable balance tracking',
      'Complete purchase history per vendor',
    ],
  },
  {
    icon: Users,
    title: 'Customers & Expenses',
    points: [
      'Customer CRM with order counts, total spend & credit dues',
      'Expense ledger across Rent, Salary, Electricity, Marketing, and more',
      'Receipt attachment uploads to Supabase Storage',
      'Monthly expense breakdown & trend visualization',
    ],
  },
  {
    icon: BarChart3,
    title: 'Reports & Financial Clarity',
    points: [
      'Daily, weekly, monthly, and annual sales summaries',
      'COGS-based gross profit calculation (never conflating revenue with profit)',
      'Inventory valuation & category performance reports',
      'One-click CSV and PDF exports',
    ],
  },
  {
    icon: Bot,
    title: 'ShopAI Assistant & Security',
    points: [
      'Read-only LLM queries grounded in real database data via Edge Functions',
      '6 built-in RBAC roles with store-level access restrictions',
      'PostgreSQL Row Level Security across all 28+ tables',
      'Razorpay verified subscriptions & WhatsApp notification hooks',
    ],
  },
];

export default function FeaturesPage() {
  return (
    <PublicLayout>
      <section className="bg-white border-b border-[#E2E8F0] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center max-w-3xl">
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A]">
            Enterprise Retail Capabilities Built for Speed & Accuracy
          </h1>
          <p className="mt-4 text-base text-[#64748B]">
            Every module in ShopAI is engineered on a normalized multi-tenant database with real-time stock integrity.
          </p>
        </div>
      </section>

      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURE_GROUPS.map((group) => {
            const Icon = group.icon;
            return (
              <Card key={group.title}>
                <div className="h-10 w-10 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-4">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-base font-semibold text-[#0F172A]">{group.title}</h2>
                <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
                  {group.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB] mt-2 shrink-0" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>

        <div className="mt-14 p-8 rounded-[14px] bg-white border border-[#E2E8F0] flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <h3 className="text-xl font-bold text-[#0F172A]">Ready to modernize your retail operations?</h3>
            <p className="text-sm text-[#64748B] mt-1">Set up your business and first store in under two minutes.</p>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/pricing">
              <Button variant="secondary">View Pricing</Button>
            </Link>
            <Link to="/register">
              <Button>Get Started Free</Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
