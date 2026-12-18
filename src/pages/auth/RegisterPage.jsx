import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2 } from 'lucide-react';
import { Button, Card, Input, useToast } from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';
import { registerSchema } from '../../schemas/authSchemas';
import { ShopAILogo } from '../public/PublicLayout';

export default function RegisterPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [errorMsg, setErrorMsg] = useState('');
  const [verificationSent, setVerificationSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(registerSchema) });

  const onSubmit = async (values) => {
    setErrorMsg('');
    try {
      const data = await signUp({
        email: values.email,
        password: values.password,
        fullName: values.fullName,
      });
      if (data?.session) {
        toast.success('Account created', 'Complete your business profile to get started.');
        navigate('/onboarding');
      } else {
        setVerificationSent(true);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Registration failed');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-6">
        <Link to="/" className="inline-block">
          <ShopAILogo />
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-[#0F172A]">Create your ShopAI account</h1>
        <p className="mt-1 text-sm text-[#64748B]">Start managing your retail business in minutes</p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="p-6">
          {verificationSent ? (
            <div className="text-center py-4 space-y-3">
              <CheckCircle2 className="h-10 w-10 text-[#16A34A] mx-auto" />
              <h2 className="text-base font-semibold text-[#0F172A]">Verify your email address</h2>
              <p className="text-sm text-[#64748B]">
                We sent a verification link to your inbox. Confirm your email, then sign in to complete your business setup.
              </p>
              <Link to="/login" className="block pt-2">
                <Button className="w-full">Go to Sign in</Button>
              </Link>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="mb-4 p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <Input
                  label="Full Name"
                  placeholder="Aarav Mehta"
                  error={errors.fullName?.message}
                  {...register('fullName')}
                />
                <Input
                  label="Email Address"
                  type="email"
                  placeholder="aarav@mehtamart.in"
                  error={errors.email?.message}
                  {...register('email')}
                />
                <Input
                  label="Password"
                  type="password"
                  placeholder="Minimum 8 characters"
                  error={errors.password?.message}
                  {...register('password')}
                />
                <Input
                  label="Confirm Password"
                  type="password"
                  placeholder="Re-enter password"
                  error={errors.confirmPassword?.message}
                  {...register('confirmPassword')}
                />
                <Button type="submit" loading={isSubmitting} className="w-full">
                  Create Account
                </Button>
              </form>

              <p className="mt-5 text-center text-xs text-[#64748B]">
                Already have an account?{' '}
                <Link to="/login" className="font-medium text-[#2563EB] hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
