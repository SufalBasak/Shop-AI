import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Bot, LifeBuoy, Mail } from 'lucide-react';
import { Button, Card } from '../../components/common';

export default function HelpPage() {
  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Help & Support</h1>
        <p className="text-xs text-[#64748B] mt-0.5">Quick guides and support channels for your ShopAI workspace</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Card>
          <BookOpen className="h-5 w-5 text-[#2563EB] mb-3" />
          <h2 className="text-sm font-semibold text-[#0F172A]">POS & Barcode Setup</h2>
          <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
            Connect any USB keyboard-wedge barcode scanner, focus the POS search bar, and scan items—or click "Camera Barcode Scan" on mobile/tablets.
          </p>
        </Card>
        <Card>
          <Bot className="h-5 w-5 text-[#16A34A] mb-3" />
          <h2 className="text-sm font-semibold text-[#0F172A]">ShopAI Assistant</h2>
          <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
            Ask plain-English questions about monthly revenue, low stock, or expenses. Answers are computed strictly from your authorized business data.
          </p>
          <Link to="/app/ai" className="mt-3 inline-block">
            <Button size="sm" variant="secondary">Open AI Assistant</Button>
          </Link>
        </Card>
        <Card>
          <LifeBuoy className="h-5 w-5 text-[#F59E0B] mb-3" />
          <h2 className="text-sm font-semibold text-[#0F172A]">CSV Product Import Format</h2>
          <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
            Include headers: <code>name, sku, barcode, brand, purchase_price, selling_price, tax_percentage, unit, min_stock, stock</code>.
          </p>
        </Card>
        <Card>
          <Mail className="h-5 w-5 text-[#2563EB] mb-3" />
          <h2 className="text-sm font-semibold text-[#0F172A]">Priority Enterprise Support</h2>
          <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
            Email <strong>support@shopai.in</strong> for Razorpay webhook onboarding, WhatsApp templates, or custom plan limits.
          </p>
        </Card>
      </div>
    </div>
  );
}
