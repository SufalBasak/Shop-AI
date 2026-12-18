import React from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from './Button';

export function ErrorState({ title = 'Failed to load data', message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4 bg-white border border-[#FECACA] rounded-[12px]">
      <div className="h-10 w-10 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center mb-3">
        <AlertCircle className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#0F172A]">{title}</h3>
      {message && <p className="text-xs text-[#64748B] mt-1 max-w-md">{message}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          Try Again
        </Button>
      )}
    </div>
  );
}
