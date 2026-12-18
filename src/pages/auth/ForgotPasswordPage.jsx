import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2 } from 'lucide-react';
import { Button, Card, Input } from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';
import { forgotPasswordSchema } from '../../schemas/authSchemas';
import { ShopAILogo } from '../public/PublicLayout';

export default function ForgotPasswordPage() {
  const { resetPasswordForEmail } = useAuth();
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async ({ email }) => {
    setErrorMsg('');
    try {
      await resetPasswordForEmail(email);
      setSent(true);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to send reset email');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-6">
        <Link to="/" className="inline-block">
          <ShopAILogo />
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-[#0F172A]">Reset your password</h1>
        <p className="mt-1 text-sm text-[#64748B]">Enter your email to receive a password reset link</p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="p-6">
          {sent ? (
            <div className="text-center py-3 space-y-3">
              <CheckCircle2 className="h-9 w-9 text-[#16A34A] mx-auto" />
              <p className="text-sm text-[#0F172A] font-medium">Reset link sent</p>
              <p className="text-xs text-[#64748B]">Check your inbox and follow the link to set a new password.</p>
              <Link to="/login" className="block pt-2">
                <Button variant="secondary" className="w-full">Back to Sign in</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
                  {errorMsg}
                </div>
              )}
              <Input
                label="Email Address"
                type="email"
                placeholder="you@business.com"
                error={errors.email?.message}
                {...register('email')}
              />
              <Button type="submit" loading={isSubmitting} className="w-full">
                Send Reset Link
              </Button>
              <p className="text-center text-xs text-[#64748B]">
                <Link to="/login" className="text-[#2563EB] hover:underline">
                  Return to Sign in
                </Link>
              </p>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
