import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserCheck, UserPlus, UserX } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Input,
  Modal,
  Select,
  statusTone,
  useToast,
} from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';
import { formatDate } from '../../utils/formatters';

export default function StaffPage() {
  const { organization, stores, subscription } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [form, setForm] = useState({
    email: '',
    full_name: '',
    role_id: '',
    all_stores: true,
    store_ids: [],
  });

  const { data: staff = [], isLoading, error, refetch } = useQuery({
    queryKey: ['staff-members', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('organization_members')
        .select('*, role:roles(id, name, slug), profile:profiles(full_name, email)')
        .eq('organization_id', organization.id)
        .order('created_at');
      if (err) throw err;
      return data || [];
    },
  });

  const { data: roles = [] } = useQuery({
    queryKey: ['org-roles', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('roles')
        .select('*')
        .eq('organization_id', organization.id)
        .neq('slug', 'owner')
        .order('name');
      return data || [];
    },
  });

  const inviteMutation = useMutation({
    mutationFn: async () => {
      const maxStaff = subscription?.plan?.max_staff ?? 2;
      if (staff.filter((s) => s.is_active).length >= maxStaff) {
        throw new Error(`Staff limit (${maxStaff}) reached on your current plan.`);
      }
      if (!form.email.trim() || !form.role_id) throw new Error('Email and role are required');

      const { error: err } = await supabase.rpc('invite_staff_member', {
        p_org_id: organization.id,
        p_email: form.email.trim(),
        p_full_name: form.full_name.trim(),
        p_role_id: form.role_id,
        p_all_stores: form.all_stores,
        p_store_ids: form.all_stores ? [] : form.store_ids,
      });
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff-members'] });
      toast.success('Staff member added', 'They will gain access automatically upon signing in with that email.');
      setInviteOpen(false);
      setForm({ email: '', full_name: '', role_id: '', all_stores: true, store_ids: [] });
    },
    onError: (err) => toast.error('Invite failed', err.message),
  });

  const toggleAccessMutation = useMutation({
    mutationFn: async (member) => {
      if (member.role?.slug === 'owner') throw new Error('Cannot disable the organization owner');
      const { error: err } = await supabase
        .from('organization_members')
        .update({
          is_active: !member.is_active,
          status: !member.is_active ? 'active' : 'disabled',
        })
        .eq('id', member.id);
      if (err) throw err;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff-members'] });
      toast.success('Staff access updated');
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  if (error) return <ErrorState title="Unable to load staff" message={error.message} onRetry={refetch} />;

  const columns = [
    {
      key: 'name',
      label: 'Staff Member',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F172A]">
            {r.profile?.full_name || r.full_name || r.invited_email}
          </p>
          <p className="text-xs text-[#64748B]">{r.profile?.email || r.invited_email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role',
      render: (r) => <Badge tone="brand">{r.role?.name}</Badge>,
    },
    {
      key: 'all_stores',
      label: 'Store Access',
      render: (r) => (r.all_stores ? 'All Stores' : 'Assigned Stores'),
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
    },
    {
      key: 'created_at',
      label: 'Added',
      render: (r) => formatDate(r.created_at),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) =>
        r.role?.slug !== 'owner' && (
          <Button
            size="sm"
            variant={r.is_active ? 'secondary' : 'primary'}
            icon={r.is_active ? UserX : UserCheck}
            onClick={() => toggleAccessMutation.mutate(r)}
          >
            {r.is_active ? 'Disable' : 'Enable'}
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Staff Management</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Invite employees, assign roles, and restrict store access
          </p>
        </div>
        <Button size="sm" icon={UserPlus} onClick={() => setInviteOpen(true)}>
          Invite Staff
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={staff}
        loading={isLoading}
        searchPlaceholder="Search staff by name or email..."
        searchKeys={['full_name', 'invited_email', 'role.name']}
      />

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Staff Member"
        subtitle="If they already have a ShopAI account, access is granted immediately."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button loading={inviteMutation.isPending} onClick={() => inviteMutation.mutate()}>
              Send Invite
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Full Name"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder="Priya Nair"
          />
          <Input
            label="Email Address"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="priya@store.in"
          />
          <Select
            label="Role"
            required
            placeholder="Select role"
            value={form.role_id}
            onChange={(e) => setForm({ ...form, role_id: e.target.value })}
            options={roles.map((r) => ({ value: r.id, label: r.name }))}
          />
          <label className="flex items-center gap-2 text-xs font-medium text-[#0F172A] pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={form.all_stores}
              onChange={(e) => setForm({ ...form, all_stores: e.target.checked })}
            />
            Access all stores in this organization
          </label>
          {!form.all_stores && (
            <div className="space-y-1.5 border border-[#E2E8F0] rounded-lg p-2.5 bg-[#F8FAFC]">
              <p className="text-xs font-medium text-[#64748B]">Select assigned stores:</p>
              {stores.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-xs text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={form.store_ids.includes(s.id)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...form.store_ids, s.id]
                        : form.store_ids.filter((id) => id !== s.id);
                      setForm({ ...form, store_ids: next });
                    }}
                  />
                  {s.name} ({s.code})
                </label>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
