import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X, AlertTriangle } from 'lucide-react';

const ToastContext = createContext(null);

const ICONS = {
  success: <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />,
  error: <AlertCircle className="h-4 w-4 text-[#DC2626]" />,
  warning: <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />,
  info: <Info className="h-4 w-4 text-[#2563EB]" />,
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, type = 'info', duration = 4000 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, description, type }]);
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss]
  );

  const api = {
    toast,
    success: (title, description) => toast({ title, description, type: 'success' }),
    error: (title, description) => toast({ title, description, type: 'error', duration: 6000 }),
    warning: (title, description) => toast({ title, description, type: 'warning' }),
    info: (title, description) => toast({ title, description, type: 'info' }),
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 p-3.5 bg-white border border-[#E2E8F0] rounded-[12px] shadow-lg"
          >
            <div className="mt-0.5 shrink-0">{ICONS[t.type] || ICONS.info}</div>
            <div className="flex-1 min-w-0">
              {t.title && <p className="text-sm font-medium text-[#0F172A]">{t.title}</p>}
              {t.description && <p className="text-xs text-[#64748B] mt-0.5 break-words">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="text-[#94A3B8] hover:text-[#0F172A] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
