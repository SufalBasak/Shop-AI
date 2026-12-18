import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Button, Card } from '../../components/common';
import { PublicLayout } from './PublicLayout';

const PLANS = [
  {
    code: 'free',
    name: 'Free',
    monthly: 0,
    yearly: 0,
    desc: 'For solo retailers starting digital billing.',
    features: ['1 Store location', 'Up to 100 products', 'Up to 2 staff accounts', '10 AI queries / month', 'Basic POS & PDF invoices'],
  },
  {
    code: 'starter',
    name: 'Starter',
    monthly: 999,
    yearly: 9990,
    desc: 'For growing single-store businesses.',
    features: ['1 Store location', 'Up to 1,500 products', 'Up to 5 staff accounts', '100 AI queries / month', 'Inventory ledger & POs'],
  },
  {
    code: 'growth',
    name: 'Growth',
    monthly: 2499,
    yearly: 24990,
    popular: true,
    desc: 'For multi-branch teams needing RBAC & deep analytics.',
    features: ['Up to 3 Store locations', 'Up to 10,000 products', 'Up to 15 staff accounts', '500 AI queries / month', 'Profit & GST reports'],
  },
  {
    code: 'business',
    name: 'Business',
    monthly: 5999,
    yearly: 59990,
    desc: 'For multi-store retail chains & wholesalers.',
    features: ['Up to 15 Store locations', 'Up to 100,000 products', 'Up to 75 staff accounts', '2,500 AI queries / month', 'WhatsApp Business alerts'],
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    monthly: 14999,
    yearly: 149990,
    desc: 'Custom scale, integrations & priority SLA.',
    features: ['Unlimited stores & SKUs', 'Up to 999 staff accounts', '25,000 AI queries / month', 'Custom integrations', 'Dedicated onboarding'],
  },
];

export default function PricingPage() {
  const [yearly, setYearly] = useState(false);

  return (
    <PublicLayout>
      <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A]">Simple, predictable SaaS pricing</h1>
          <p className="mt-3 text-base text-[#64748B]">
            All plans include multi-tenant PostgreSQL isolation, GST-ready invoicing, and secure Razorpay billing.
          </p>

          <div className="mt-6 inline-flex items-center p-1 rounded-[10px] bg-white border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setYearly(false)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                !yearly ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setYearly(true)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                yearly ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
              }`}
            >
              Yearly (Save ~17%)
            </button>
          </div>
        </div>

        <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-5 gap-5">
          {PLANS.map((p) => {
            const price = yearly ? p.yearly : p.monthly;
            return (
              <Card
                key={p.code}
                className={`flex flex-col justify-between ${
                  p.popular ? 'border-[#2563EB] ring-1 ring-[#2563EB]' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#0F172A]">{p.name}</h2>
                    {p.popular && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2563EB]">
                        POPULAR
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-[#0F172A]">
                      ₹{price.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-[#64748B]">{yearly ? '/yr' : '/mo'}</span>
                  </div>
                  <p className="mt-2 text-xs text-[#64748B]">{p.desc}</p>
                  <ul className="mt-5 space-y-2.5">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-xs text-[#0F172A]">
                        <Check className="h-3.5 w-3.5 text-[#16A34A] mt-0.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link to="/register" className="mt-6 block">
                  <Button variant={p.popular ? 'primary' : 'secondary'} className="w-full" size="sm">
                    Get Started
                  </Button>
                </Link>
              </Card>
            );
          })}
        </div>
      </section>
    </PublicLayout>
  );
}
