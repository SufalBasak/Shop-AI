import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Shield } from 'lucide-react';
import { Badge, Card, CardHeader, ErrorState, Skeleton, useToast } from '../../components/common';
import { useBusiness } from '../../contexts/BusinessContext';
import { supabase } from '../../integrations/supabase/client';

export default function RolesPage() {
  const { organization } = useBusiness();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selectedRoleId, setSelectedRoleId] = useState(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['roles-matrix', organization?.id],
    enabled: Boolean(organization?.id),
    queryFn: async () => {
      const [rolesRes, permsRes] = await Promise.all([
        supabase
          .from('roles')
          .select('*, role_permissions(permission_id)')
          .eq('organization_id', organization.id)
          .order('created_at'),
        supabase.from('permissions').select('*').order('module'),
      ]);
      if (rolesRes.error) throw rolesRes.error;
      return {
        roles: rolesRes.data || [],
        permissions: permsRes.data || [],
      };
    },
  });

  const togglePermMutation = useMutation({
    mutationFn: async ({ roleId, permissionId, enabled }) => {
      if (enabled) {
        const { error: err } = await supabase
          .from('role_permissions')
          .delete()
          .eq('role_id', roleId)
          .eq('permission_id', permissionId);
        if (err) throw err;
      } else {
        const { error: err } = await supabase
          .from('role_permissions')
          .insert({ role_id: roleId, permission_id: permissionId });
        if (err) throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles-matrix'] });
      toast.success('Permission updated');
    },
    onError: (err) => toast.error('Permission update blocked', err.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (error) return <ErrorState title="Unable to load roles" message={error.message} onRetry={refetch} />;

  const roles = data?.roles || [];
  const permissions = data?.permissions || [];
  const activeRole = roles.find((r) => r.id === selectedRoleId) || roles[0];
  const activePermIds = new Set((activeRole?.role_permissions || []).map((rp) => rp.permission_id));
  const isOwner = activeRole?.slug === 'owner';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Roles & Permissions</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Permissions are enforced at the database layer via PostgreSQL Row Level Security
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-4 p-3 space-y-1">
          {roles.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRoleId(r.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left text-sm cursor-pointer ${
                activeRole?.id === r.id
                  ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold'
                  : 'text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                {r.name}
              </span>
              {r.slug === 'owner' && <Lock className="h-3.5 w-3.5 text-[#64748B]" />}
            </button>
          ))}
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader
            title={activeRole?.name || 'Role Permissions'}
            subtitle={
              isOwner
                ? 'Owner role always retains full permissions and cannot be restricted.'
                : activeRole?.description
            }
          />
          <div className="divide-y divide-[#E2E8F0]">
            {permissions.map((perm) => {
              const checked = isOwner || activePermIds.has(perm.id);
              return (
                <label
                  key={perm.id}
                  className="py-3 flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#0F172A]">{perm.name}</span>
                      <Badge tone="neutral">{perm.module}</Badge>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">{perm.description}</p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={isOwner || togglePermMutation.isPending}
                    checked={checked}
                    onChange={() =>
                      togglePermMutation.mutate({
                        roleId: activeRole.id,
                        permissionId: perm.id,
                        enabled: activePermIds.has(perm.id),
                      })
                    }
                    className="h-4 w-4 rounded border-[#CBD5E1]"
                  />
                </label>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
