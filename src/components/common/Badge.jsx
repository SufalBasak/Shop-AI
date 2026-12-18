import React from 'react';

const TONES = {
  neutral: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
  brand: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  success: 'bg-[#F0FDF4] text-[#16A34A] border-[#BBF7D0]',
  warning: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
};

export function Badge({ children, tone = 'neutral', className = '' }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        TONES[tone] || TONES.neutral
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function statusTone(status) {
  const s = String(status || '').toLowerCase();
  if (['paid', 'active', 'received', 'completed', 'verified', 'processed'].includes(s)) return 'success';
  if (['partially_paid', 'partially_received', 'ordered', 'trialing', 'pending', 'warning'].includes(s)) return 'warning';
  if (['unpaid', 'cancelled', 'refunded', 'expired', 'disabled', 'failed', 'danger'].includes(s)) return 'danger';
  if (['draft', 'invited'].includes(s)) return 'brand';
  return 'neutral';
}
