import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, MessageSquare, Save } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Input, Tabs, statusTone, useToast } from '../../components/common';
import { useAuth } from '../../contexts/AuthContext';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { formatDateTime } from '../../utils/formatters';

export default function NotificationsPage() {
  const { user } = useAuth();
  const { organization } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState('inbox');
  const [prefs, setPrefs] = useState({
    low_stock_alert: true,
    out_of_stock_alert: true,
    new_sale_alert: false,
    purchase_received_alert: true,
    subscription_alert: true,
    whatsapp_enabled: false,
    whatsapp_number: '',
  });

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ['notifications-all', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('organization_id', organization.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: savedPrefs } = useQuery({
    queryKey: ['notif-prefs', organization?.id, user?.id],
    enabled: Boolean(organization?.id && user?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('notification_preferences')
        .select('*')
        .eq('organization_id', organization.id)
        .eq('user_id', user.id)
        .maybeSingle();
      return data;
    },
  });

  useEffect(() => {
    if (savedPrefs) {
      setPrefs({
        low_stock_alert: savedPrefs.low_stock_alert,
        out_of_stock_alert: savedPrefs.out_of_stock_alert,
        new_sale_alert: savedPrefs.new_sale_alert,
        purchase_received_alert: savedPrefs.purchase_received_alert,
        subscription_alert: savedPrefs.subscription_alert,
        whatsapp_enabled: savedPrefs.whatsapp_enabled,
        whatsapp_number: savedPrefs.whatsapp_number || '',
      });
    }
  }, [savedPrefs]);

  const markReadMutation = useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications-all'] });
      queryClient.invalidateQueries({ queryKey: ['unread-notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('organization_id', organization.id)
        .eq('is_read', false);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications-all'] });
      queryClient.invalidateQueries({ queryKey: ['unread-notifications'] });
      toast.success('All notifications marked as read');
    },
  });

  const savePrefsMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('notification_preferences').upsert(
        {
          organization_id: organization.id,
          user_id: user.id,
          ...prefs,
        },
        { onConflict: 'organization_id,user_id' }
      );
      if (error) throw error;
    },
    onSuccess: () => toast.success('Notification preferences saved'),
    onError: (err) => toast.error('Failed to save preferences', err.message),
  });

  const testWhatsappMutation = useMutation({
    mutationFn: async () => {
      if (!prefs.whatsapp_number) throw new Error('Enter a WhatsApp phone number with country code');
      const { data, error } = await supabase.functions.invoke('send-whatsapp-notification', {
        body: {
          organizationId: organization.id,
          toNumber: prefs.whatsapp_number,
          message: `ShopAI Test Alert for ${organization.name}: Your WhatsApp notification channel is connected.`,
        },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (res) => {
      if (res.sent) toast.success('WhatsApp message sent');
      else toast.info('WhatsApp provider status', res.message);
    },
    onError: (err) => toast.error('WhatsApp test failed', err.message),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Notifications & Alerts</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Real-time stock warnings, sales alerts, purchase receipts, and WhatsApp preferences
          </p>
        </div>
        {activeTab === 'inbox' && (
          <Button
            variant="secondary"
            size="sm"
            icon={CheckCheck}
            loading={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            Mark All as Read
          </Button>
        )}
      </div>

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'inbox', label: 'Inbox', count: notifications.filter((n) => !n.is_read).length },
          { id: 'preferences', label: 'Preferences & WhatsApp' },
        ]}
      />

      {activeTab === 'inbox' ? (
        <Card padding="p-0" className="overflow-hidden">
          {isLoading ? (
            <p className="p-6 text-xs text-[#64748B]">Loading notifications...</p>
          ) : notifications.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#64748B]">
              <Bell className="h-7 w-7 mx-auto mb-2 text-[#94A3B8]" />
              No notifications yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex items-start justify-between gap-4 ${
                    !n.is_read ? 'bg-[#EFF6FF]/40' : 'bg-white'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(n.severity)}>{n.type.replace('_', ' ')}</Badge>
                      <span className="text-sm font-semibold text-[#0F172A]">{n.title}</span>
                      {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#2563EB]" />}
                    </div>
                    <p className="text-xs text-[#475569]">{n.message}</p>
                    <p className="text-[11px] text-[#94A3B8]">{formatDateTime(n.created_at)}</p>
                  </div>
                  {!n.is_read && (
                    <Button variant="ghost" size="sm" onClick={() => markReadMutation.mutate(n.id)}>
                      Mark read
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <div className="grid lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader title="In-App Alert Channels" subtitle="Choose which business events notify you" />
            <div className="space-y-3 text-sm">
              {[
                { key: 'low_stock_alert', label: 'Low Stock Alerts' },
                { key: 'out_of_stock_alert', label: 'Out of Stock Alerts' },
                { key: 'new_sale_alert', label: 'New POS Sale Alerts' },
                { key: 'purchase_received_alert', label: 'Purchase Order Received Alerts' },
                { key: 'subscription_alert', label: 'Subscription & Billing Reminders' },
              ].map((item) => (
                <label key={item.key} className="flex items-center justify-between py-1.5 cursor-pointer">
                  <span className="text-[#0F172A]">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={prefs[item.key]}
                    onChange={(e) => setPrefs({ ...prefs, [item.key]: e.target.checked })}
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                </label>
              ))}
            </div>
            <div className="mt-5 pt-4 border-t border-[#E2E8F0]">
              <Button icon={Save} loading={savePrefsMutation.isPending} onClick={() => savePrefsMutation.mutate()}>
                Save Preferences
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="WhatsApp Business Integration"
              subtitle="Delivered securely via Supabase Edge Function (no keys in browser)"
            />
            <div className="space-y-4">
              <label className="flex items-center justify-between text-sm cursor-pointer">
                <span className="font-medium text-[#0F172A]">Enable WhatsApp Alerts</span>
                <input
                  type="checkbox"
                  checked={prefs.whatsapp_enabled}
                  onChange={(e) => setPrefs({ ...prefs, whatsapp_enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-[#CBD5E1]"
                />
              </label>
              <Input
                label="WhatsApp Number (with Country Code)"
                placeholder="919876543210"
                value={prefs.whatsapp_number}
                onChange={(e) => setPrefs({ ...prefs, whatsapp_number: e.target.value })}
              />
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  icon={MessageSquare}
                  loading={testWhatsappMutation.isPending}
                  onClick={() => testWhatsappMutation.mutate()}
                >
                  Send Test Message
                </Button>
                <Button loading={savePrefsMutation.isPending} onClick={() => savePrefsMutation.mutate()}>
                  Save Settings
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
