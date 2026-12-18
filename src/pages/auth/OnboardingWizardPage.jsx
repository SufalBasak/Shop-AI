import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Upload } from 'lucide-react';
import { Button, Card, Input, Select, useToast } from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { onboardingSchema } from '../../schemas/authSchemas';
import { uploadFileToBucket } from '../../services/storageService';
import { ShopAILogo } from '../public/PublicLayout';

const CATEGORIES = [
  'Grocery',
  'Supermarket',
  'Clothing',
  'Electronics',
  'Pharmacy',
  'Wholesale',
  'General Retail',
  'Other',
];

const CURRENCIES = [
  { value: 'INR', label: 'INR (₹) - Indian Rupee' },
  { value: 'USD', label: 'USD ($) - US Dollar' },
  { value: 'EUR', label: 'EUR (€) - Euro' },
  { value: 'GBP', label: 'GBP (£) - British Pound' },
  { value: 'AED', label: 'AED - UAE Dirham' },
];

export default function OnboardingWizardPage() {
  const { user, profile, signOut } = useAuth();
  const { refreshBusiness } = useBusiness();
  const navigate = useNavigate();
  const toast = useToast();
  const [logoFile, setLogoFile] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      ownerName: profile?.full_name || user?.user_metadata?.full_name || '',
      businessEmail: user?.email || '',
      country: 'India',
      currency: 'INR',
      category: 'General Retail',
      storeName: 'Main Store',
    },
  });

  const onSubmit = async (values) => {
    setErrorMsg('');
    try {
      let logoUrl = null;
      if (logoFile) {
        logoUrl = await uploadFileToBucket({
          bucket: 'business-logos',
          folder: user.id,
          file: logoFile,
        });
      }

      const { error } = await supabase.rpc('onboard_business', {
        p_business_name: values.businessName,
        p_owner_name: values.ownerName,
        p_business_email: values.businessEmail,
        p_phone: values.phone,
        p_category: values.category,
        p_country: values.country,
        p_state: values.state,
        p_city: values.city,
        p_address: values.address,
        p_gstin: values.gstin || null,
        p_currency: values.currency,
        p_logo_url: logoUrl,
        p_store_name: values.storeName,
      });

      if (error) throw error;

      await refreshBusiness();
      toast.success('Business workspace created', `${values.businessName} is ready.`);
      navigate('/app');
    } catch (err) {
      setErrorMsg(err.message || 'Onboarding failed');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <ShopAILogo />
          <Button variant="ghost" size="sm" onClick={signOut}>
            Sign out
          </Button>
        </div>

        <Card className="p-6 sm:p-8">
          <div className="flex items-start gap-3 mb-6 pb-5 border-b border-[#E2E8F0]">
            <div className="h-10 w-10 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F172A]">Set up your retail business</h1>
              <p className="text-sm text-[#64748B] mt-0.5">
                This initializes your isolated multi-tenant organization, first store location, and owner permissions.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-5 p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                label="Business Name"
                required
                placeholder="e.g., FreshMart Superstore"
                error={errors.businessName?.message}
                {...register('businessName')}
              />
              <Input
                label="Owner Name"
                required
                placeholder="Your full name"
                error={errors.ownerName?.message}
                {...register('ownerName')}
              />
              <Input
                label="Business Email"
                type="email"
                required
                error={errors.businessEmail?.message}
                {...register('businessEmail')}
              />
              <Input
                label="Phone Number"
                required
                placeholder="+91 98765 43210"
                error={errors.phone?.message}
                {...register('phone')}
              />
              <Select
                label="Business Category"
                required
                options={CATEGORIES}
                error={errors.category?.message}
                {...register('category')}
              />
              <Select
                label="Currency"
                required
                options={CURRENCIES}
                error={errors.currency?.message}
                {...register('currency')}
              />
              <Input
                label="Country"
                required
                error={errors.country?.message}
                {...register('country')}
              />
              <Input
                label="State"
                required
                placeholder="Karnataka"
                error={errors.state?.message}
                {...register('state')}
              />
              <Input
                label="City"
                required
                placeholder="Bengaluru"
                error={errors.city?.message}
                {...register('city')}
              />
              <Input
                label="GSTIN (Optional)"
                placeholder="29ABCDE1234F1Z5"
                error={errors.gstin?.message}
                {...register('gstin')}
              />
            </div>

            <Input
              label="Business Address"
              required
              placeholder="12th Main, Indiranagar, Bengaluru 560038"
              error={errors.address?.message}
              {...register('address')}
            />

            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[#E2E8F0]">
              <Input
                label="First Store Name"
                required
                placeholder="Main Store"
                error={errors.storeName?.message}
                {...register('storeName')}
              />
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#0F172A]">Business Logo (Optional)</label>
                <label className="flex items-center gap-2 h-9 px-3 rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-xs text-[#64748B] cursor-pointer hover:border-[#2563EB]">
                  <Upload className="h-4 w-4 text-[#2563EB]" />
                  <span className="truncate">{logoFile ? logoFile.name : 'Upload PNG/JPG logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>

            <div className="pt-3 flex justify-end">
              <Button type="submit" size="lg" loading={isSubmitting}>
                Launch ShopAI Workspace
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
