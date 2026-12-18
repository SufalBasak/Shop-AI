import React from 'react';
import { Building2, Lock, Zap } from 'lucide-react';
import { Card } from '../../components/common';
import { PublicLayout } from './PublicLayout';

export default function AboutPage() {
  return (
    <PublicLayout>
      <section className="py-16 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A]">
            Built to give independent retailers enterprise-grade financial control.
          </h1>
          <p className="mt-4 text-base text-[#64748B] leading-relaxed">
            ShopAI was designed for grocery stores, supermarkets, pharmacies, apparel outlets, electronics shops, and wholesalers who outgrow spreadsheets and disconnected billing machines.
          </p>
        </div>

        <div className="mt-12 grid md:grid-cols-3 gap-6">
          <Card>
            <Zap className="h-5 w-5 text-[#2563EB] mb-3" />
            <h2 className="text-base font-semibold text-[#0F172A]">Operational Speed</h2>
            <p className="mt-2 text-sm text-[#64748B]">
              Sub-second POS billing with keyboard-wedge or camera barcode scanning and instant PDF receipts.
            </p>
          </Card>
          <Card>
            <Lock className="h-5 w-5 text-[#16A34A] mb-3" />
            <h2 className="text-base font-semibold text-[#0F172A]">Database Integrity</h2>
            <p className="mt-2 text-sm text-[#64748B]">
              Every inventory movement, invoice, payment, and refund is recorded atomically and remains fully auditable.
            </p>
          </Card>
          <Card>
            <Building2 className="h-5 w-5 text-[#F59E0B] mb-3" />
            <h2 className="text-base font-semibold text-[#0F172A]">Multi-Store Scale</h2>
            <p className="mt-2 text-sm text-[#64748B]">
              Expand from one neighborhood shop to a multi-branch retail operation without migrating software.
            </p>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
}
