import { useMemo } from 'react';
import { isDemoMode } from '../utils/authToken';

/**
 * Effective workspace permissions for the current user.
 * Mirrors backend checks: demo + super admin + workspace account owner bypass.
 */
export function useWorkspacePermissions(user, workspaceId, workspace) {
  return useMemo(() => {
    const allowAll = () => true;

    if (isDemoMode()) {
      return { permissions: [], role: null, can: allowAll, canAny: () => true };
    }

    if (user?.is_super_admin) {
      return { permissions: [], role: 'super_admin', can: allowAll, canAny: () => true };
    }

    const wsId = workspaceId || workspace?.id;
    const membership = user?.memberships?.find(
      (m) => wsId && String(m.workspace?.id) === String(wsId),
    );
    const permissions = membership?.permissions || [];
    const isAccountOwner = workspace && user && String(workspace.owner_id) === String(user.id);
    const canBilling = user?.memberships?.some((m) => (m.permissions || []).includes('billing.read')
      || (m.permissions || []).includes('billing.write'));
    const canUsage = user?.memberships?.some((m) => (m.permissions || []).includes('usage.read'));

    if (!wsId) {
      const can = (key) => {
        if (key === 'billing.read' || key === 'billing.write') return canBilling;
        if (key === 'usage.read') return canUsage;
        return false;
      };
      return { permissions: [], role: null, can, canAny: (...keys) => keys.some(can) };
    }

    const can = (key) => isAccountOwner || permissions.includes(key);
    const canAny = (...keys) => keys.some(can);

    return {
      permissions,
      role: membership?.role ?? null,
      can,
      canAny,
    };
  }, [user, workspaceId, workspace]);
}
