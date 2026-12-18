import React, { useState } from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import { Button, Card, Input, Textarea, useToast } from '../../components/common';
import { PublicLayout } from './PublicLayout';

export default function ContactPage() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', company: '', message: '' });
  const [sent, setSent] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.message) {
      toast.error('Please fill in all required fields');
      return;
    }
    setSent(true);
    toast.success('Inquiry received', 'Our enterprise team will respond within 1 business day.');
    setForm({ name: '', email: '', company: '', message: '' });
  };

  return (
    <PublicLayout>
      <section className="py-16 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-2 gap-10">
          <div>
            <h1 className="text-3xl font-bold text-[#0F172A]">Talk with the ShopAI team</h1>
            <p className="mt-3 text-sm sm:text-base text-[#64748B]">
              Need multi-store onboarding, custom Enterprise limits, or WhatsApp Business API setup assistance? Reach out directly.
            </p>

            <div className="mt-8 space-y-4 text-sm text-[#0F172A]">
              <div className="flex items-center gap-3">
                <Mail className="h-4.5 w-4.5 text-[#2563EB]" />
                <span>support@shopai.in</span>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="h-4.5 w-4.5 text-[#2563EB]" />
                <span>+91 80 4123 9800</span>
              </div>
              <div className="flex items-center gap-3">
                <MapPin className="h-4.5 w-4.5 text-[#2563EB]" />
                <span>Bengaluru, Karnataka, India</span>
              </div>
            </div>
          </div>

          <Card>
            <h2 className="text-base font-semibold text-[#0F172A] mb-4">Send us a message</h2>
            {sent ? (
              <div className="p-4 rounded-[10px] bg-[#F0FDF4] border border-[#BBF7D0] text-sm text-[#16A34A]">
                Thank you for contacting ShopAI! Our team has logged your inquiry and will reply shortly.
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                  label="Full Name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Rohan Sharma"
                />
                <Input
                  label="Work Email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="rohan@retailmart.in"
                />
                <Input
                  label="Business Name"
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                  placeholder="Sharma Supermart"
                />
                <Textarea
                  label="How can we help?"
                  required
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  placeholder="Tell us about your stores, catalog size, and requirements..."
                />
                <Button type="submit" className="w-full">
                  Send Message
                </Button>
              </form>
            )}
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
}
