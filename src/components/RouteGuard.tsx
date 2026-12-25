import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { canAccessRoute } from '../lib/domain';
import { AccessDeniedView } from './AccessDeniedView';

interface RouteGuardProps {
  area: 'admin' | 'employee' | 'workspace';
  children: ReactNode;
}

export function RouteGuard({ area, children }: RouteGuardProps) {
  const { authReady, authStatus, profile, memberships, membershipsReady, hasDivisionAdminRole, logout } = useAuth();
  const location = useLocation();

  if (!authReady || authStatus === 'loading') {
    return (
      <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex items-center justify-center p-6">
        <div className="text-sm text-[#AAB2AD]" role="status" aria-live="polite">
          Verifying session and permissions...
        </div>
      </main>
    );
  }

  if (authStatus === 'signed_out') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (authStatus === 'unverified') {
    return (
      <AccessDeniedView
        title="Email verification required"
        description="Your account email address must be verified before accessing ProTechT internal systems. Verify your email, then sign in again."
        onSignOut={() => {
          void logout();
        }}
      />
    );
  }

  if (authStatus === 'no_access') {
    return (
      <AccessDeniedView
        title="No active account record"
        description="Signing in does not automatically grant access to ProTechT. An administrator must invite and provision your account before you can enter."
        onSignOut={() => {
          void logout();
        }}
      />
    );
  }

  if (authStatus === 'inactive') {
    return (
      <AccessDeniedView
        title="Account deactivated"
        description="Your ProTechT account has been deactivated by an administrator. Access to all internal data and workspaces has been revoked."
        onSignOut={() => {
          void logout();
        }}
      />
    );
  }

  if (area === 'workspace' && profile?.systemRole !== 'super_admin' && !membershipsReady) {
    return (
      <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex items-center justify-center p-6">
        <div className="text-sm text-[#AAB2AD]" role="status" aria-live="polite">Loading division access…</div>
      </main>
    );
  }

  if (area === 'workspace' && profile?.systemRole !== 'super_admin') {
    const divisionId = location.pathname.split('/')[2];
    const assigned = memberships.some(
      (membership) => membership.isActive && membership.divisionId === divisionId,
    );
    if (!assigned) {
      return (
        <AccessDeniedView
          title="Division access required"
          description="You need an active membership in this division to open its workspace. Ask a Super Admin to assign you."
          actionLabel="Go to My Dashboard"
          actionTo="/employee/dashboard"
          onSignOut={() => { void logout(); }}
        />
      );
    }
  }

  const decision = canAccessRoute({
    isAuthenticated: true,
    isActiveUser: Boolean(profile?.isActive),
    systemRole: profile?.systemRole ?? null,
    hasDivisionAdminRole,
    requiredArea: area,
  });

  if (!decision.allowed) {
    return (
      <AccessDeniedView
        title="Insufficient permissions"
        description="Your account does not hold permission to access this area. Navigation is restricted to authorised roles."
        actionLabel="Go to My Dashboard"
        actionTo="/employee/dashboard"
        onSignOut={() => {
          void logout();
        }}
      />
    );
  }

  return <>{children}</>;
}
