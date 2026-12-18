import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Button, Card, CardHeader, Input, Select, useToast } from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { uploadFileToBucket } from '../../services/storageService';

export default function SettingsPage() {
  const { organization, refreshBusiness } = useBusiness();
  const toast = useToast();
  const [logoFile, setLogoFile] = useState(null);
  const [form, setForm] = useState({
    name: '',
    business_email: '',
    phone: '',
    category: 'General Retail',
    currency: 'INR',
    country: 'India',
    state: '',
    city: '',
    address: '',
    gstin: '',
  });

  useEffect(() => {
    if (organization) {
      setForm({
        name: organization.name || '',
        business_email: organization.business_email || '',
        phone: organization.phone || '',
        category: organization.category || 'General Retail',
        currency: organization.currency || 'INR',
        country: organization.country || 'India',
        state: organization.state || '',
        city: organization.city || '',
        address: organization.address || '',
        gstin: organization.gstin || '',
      });
    }
  }, [organization]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      let logoUrl = organization.logo_url;
      if (logoFile) {
        logoUrl = await uploadFileToBucket({
          bucket: 'business-logos',
          folder: organization.id,
          file: logoFile,
        });
      }
      const { error } = await supabase
        .from('organizations')
        .update({ ...form, logo_url: logoUrl })
        .eq('id', organization.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshBusiness();
      toast.success('Business settings updated');
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Business Settings</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Update organization profile, GSTIN, currency, and brand logo
        </p>
      </div>

      <Card>
        <CardHeader title="Organization Profile" />
        <div className="grid sm:grid-cols-2 gap-4">
          <Input
            label="Business Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            label="Business Email"
            value={form.business_email}
            onChange={(e) => setForm({ ...form, business_email: e.target.value })}
          />
          <Input
            label="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <Select
            label="Category"
            options={['Grocery', 'Supermarket', 'Clothing', 'Electronics', 'Pharmacy', 'Wholesale', 'General Retail', 'Other']}
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
          <Select
            label="Currency"
            options={['INR', 'USD', 'EUR', 'GBP', 'AED']}
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
          />
          <Input
            label="GSTIN"
            value={form.gstin}
            onChange={(e) => setForm({ ...form, gstin: e.target.value })}
          />
          <Input
            label="City"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          />
          <Input
            label="State"
            value={form.state}
            onChange={(e) => setForm({ ...form, state: e.target.value })}
          />
        </div>
        <div className="mt-4">
          <Input
            label="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>
        <div className="mt-4">
          <label className="block text-xs font-medium text-[#0F172A] mb-1">Update Business Logo</label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
            className="text-xs text-[#64748B]"
          />
        </div>
        <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex justify-end">
          <Button icon={Save} loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            Save Changes
          </Button>
        </div>
      </Card>
    </div>
  );
}
