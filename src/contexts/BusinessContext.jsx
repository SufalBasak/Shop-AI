import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../integrations/supabase/client';
import { useAuth } from './AuthContext';

const BusinessContext = createContext(null);

export function BusinessProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const [memberships, setMemberships] = useState([]);
  const [activeOrgId, setActiveOrgId] = useState(() => localStorage.getItem('shopai_org_id') || null);
  const [activeStoreId, setActiveStoreId] = useState(() => localStorage.getItem('shopai_store_id') || null);
  const [stores, setStores] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadBusinessContext = useCallback(async () => {
    if (!user || !isSupabaseConfigured) {
      setMemberships([]);
      setStores([]);
      setSubscription(null);
      setPermissions([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data: memberRows, error } = await supabase
        .from('organization_members')
        .select(`
          id, organization_id, role_id, is_active, all_stores, status,
          organization:organizations(*),
          role:roles(id, name, slug),
          member_stores:organization_member_stores(store_id)
        `)
        .eq('user_id', user.id)
        .eq('is_active', true)
        .eq('status', 'active');

      if (error) throw error;

      const validMemberships = (memberRows || []).filter((m) => m.organization);
      setMemberships(validMemberships);

      if (validMemberships.length === 0) {
        setStores([]);
        setSubscription(null);
        setPermissions([]);
        setLoading(false);
        return;
      }

      const selectedMembership =
        validMemberships.find((m) => m.organization_id === activeOrgId) || validMemberships[0];

      const orgId = selectedMembership.organization_id;
      if (orgId !== activeOrgId) {
        setActiveOrgId(orgId);
        localStorage.setItem('shopai_org_id', orgId);
      }

      // Fetch role permissions, stores, and subscription in parallel
      const [permRes, storeRes, subRes] = await Promise.all([
        supabase
          .from('role_permissions')
          .select('permission:permissions(code)')
          .eq('role_id', selectedMembership.role_id),
        supabase
          .from('stores')
          .select('*')
          .eq('organization_id', orgId)
          .eq('is_active', true)
          .order('is_default', { ascending: false })
          .order('created_at', { ascending: true }),
        supabase
          .from('subscriptions')
          .select('*, plan:subscription_plans(*)')
          .eq('organization_id', orgId)
          .maybeSingle(),
      ]);

      const permCodes = (permRes.data || []).map((rp) => rp.permission?.code).filter(Boolean);
      setPermissions(permCodes);
      setSubscription(subRes.data || null);

      const allOrgStores = storeRes.data || [];
      const assignedIds = (selectedMembership.member_stores || []).map((ms) => ms.store_id);
      const accessibleStores = selectedMembership.all_stores
        ? allOrgStores
        : allOrgStores.filter((s) => assignedIds.includes(s.id));

      setStores(accessibleStores);

      if (accessibleStores.length > 0) {
        const chosenStore = accessibleStores.find((s) => s.id === activeStoreId) || accessibleStores[0];
        if (chosenStore.id !== activeStoreId) {
          setActiveStoreId(chosenStore.id);
          localStorage.setItem('shopai_store_id', chosenStore.id);
        }
      } else {
        setActiveStoreId(null);
      }
    } catch (err) {
      console.error('Error loading business context:', err);
    } finally {
      setLoading(false);
    }
  }, [user, activeOrgId, activeStoreId]);

  useEffect(() => {
    if (!authLoading) {
      loadBusinessContext();
    }
  }, [authLoading, loadBusinessContext]);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.organization_id === activeOrgId) || memberships[0] || null,
    [memberships, activeOrgId]
  );

  const organization = activeMembership?.organization || null;
  const role = activeMembership?.role || null;
  const currentStore = useMemo(
    () => stores.find((s) => s.id === activeStoreId) || stores[0] || null,
    [stores, activeStoreId]
  );

  const switchOrganization = (orgId) => {
    setActiveOrgId(orgId);
    localStorage.setItem('shopai_org_id', orgId);
    setActiveStoreId(null);
    localStorage.removeItem('shopai_store_id');
  };

  const switchStore = (storeId) => {
    setActiveStoreId(storeId);
    localStorage.setItem('shopai_store_id', storeId);
  };

  const hasPermission = useCallback(
    (permCode) => {
      if (!activeMembership) return false;
      if (role?.slug === 'owner') return true;
      return permissions.includes(permCode);
    },
    [activeMembership, role, permissions]
  );

  return (
    <BusinessContext.Provider
      value={{
        memberships,
        activeMembership,
        organization,
        role,
        stores,
        currentStore,
        subscription,
        permissions,
        hasPermission,
        switchOrganization,
        switchStore,
        refreshBusiness: loadBusinessContext,
        loading: authLoading || loading,
        hasOrganization: Boolean(organization),
        currency: organization?.currency || 'INR',
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  const ctx = useContext(BusinessContext);
  if (!ctx) throw new Error('useBusiness must be used within BusinessProvider');
  return ctx;
}
