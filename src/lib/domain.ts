export type SystemRole = 'super_admin' | 'member';
export type DivisionRole = 'none' | 'division_admin' | 'employee';
export type RoleKey = 'super_admin' | 'division_admin' | 'project_manager' | 'employee';

export interface RoleDefinition {
  key: RoleKey;
  label: string;
  scope: string;
  summary: string;
  rank: number;
}

export const SYSTEM_ROLE_DEFINITIONS: readonly RoleDefinition[] = [
  {
    key: 'super_admin',
    label: 'Super Admin',
    scope: 'Whole organisation',
    summary:
      'Manages divisions, administrators, employees, projects, website content, branding, permissions, reports, and immutable audit logs.',
    rank: 1,
  },
  {
    key: 'division_admin',
    label: 'Division Admin',
    scope: 'Assigned divisions and descendants',
    summary:
      'Manages members, projects, tasks, permitted page content, and division reports within assigned subtrees. Cannot elevate peers or above.',
    rank: 2,
  },
  {
    key: 'project_manager',
    label: 'Project Manager',
    scope: 'Assigned projects only',
    summary:
      'Manages tasks, team members, milestones, deliverables, and progress strictly for assigned projects.',
    rank: 3,
  },
  {
    key: 'employee',
    label: 'Employee',
    scope: 'Own assignments',
    summary:
      'Views assigned projects and tasks, updates task status up to Under Review, comments, uploads files, and edits permitted profile fields.',
    rank: 4,
  },
] as const;

export const RESERVED_DIVISION_SLUGS = new Set([
  'admin',
  'api',
  'login',
  'logout',
  'reset-password',
  'accept-invite',
  'employee',
  'workspace',
  'divisions',
  'about',
  'mission',
  'vision',
  'contact',
  'privacy',
  'terms',
  'settings',
  'reports',
  'files',
  'projects',
  'members',
  'new',
  'edit',
]);

export const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'rssathwik5@gmail.com';

export const MAX_UPLOAD_SIZE_DEFAULT_BYTES = 25 * 1024 * 1024;

export const DEFAULT_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function formatDivisionDisplayName(shortName: string, isTopLevel: boolean): string {
  const cleaned = shortName.trim();
  if (!cleaned) return '';
  if (!isTopLevel) return cleaned;
  return cleaned.startsWith('ProTechT-') ? cleaned : `ProTechT-${cleaned}`;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length >= 3 && normalized.length <= 254 && EMAIL_REGEX.test(normalized);
}

export function slugifySegment(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function validateDivisionSlug(slug: string): { valid: boolean; reason?: string } {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return { valid: false, reason: 'Slug is required.' };
  if (normalized.length > 64) return { valid: false, reason: 'Slug must be 64 characters or fewer.' };
  if (!SLUG_REGEX.test(normalized)) {
    return { valid: false, reason: 'Use lowercase letters, numbers, and single hyphens only.' };
  }
  if (RESERVED_DIVISION_SLUGS.has(normalized)) {
    return { valid: false, reason: `"${normalized}" is a reserved system word.` };
  }
  return { valid: true };
}

export function buildInviteUrl(baseUrl: string, inviteId: string, rawToken: string): string {
  const cleanBase = baseUrl.replace(/\/index\.html\/?$/, '').replace(/\/+$/, '');
  const params = new URLSearchParams({ id: inviteId, token: rawToken });
  return `${cleanBase}/#/accept-invite?${params.toString()}`;
}

export function canAccessRoute(params: {
  isAuthenticated: boolean;
  isActiveUser: boolean;
  systemRole: SystemRole | null;
  hasDivisionAdminRole: boolean;
  requiredArea: 'admin' | 'employee' | 'workspace';
}): { allowed: boolean; reason?: 'unauthenticated' | 'no_account' | 'inactive' | 'forbidden' } {
  if (!params.isAuthenticated) {
    return { allowed: false, reason: 'unauthenticated' };
  }
  if (!params.systemRole) {
    return { allowed: false, reason: 'no_account' };
  }
  if (!params.isActiveUser) {
    return { allowed: false, reason: 'inactive' };
  }
  if (params.requiredArea === 'admin') {
    return params.systemRole === 'super_admin'
      ? { allowed: true }
      : { allowed: false, reason: 'forbidden' };
  }
  if (params.requiredArea === 'workspace') {
    return { allowed: true };
  }
  return { allowed: true };
}

export function canDeactivateOrDemoteSuperAdmin(params: {
  activeSuperAdminCount: number;
  targetIsSuperAdmin: boolean;
  targetIsActive: boolean;
  nextIsSuperAdmin: boolean;
  nextIsActive: boolean;
}): { allowed: boolean; reason?: string } {
  const removesActiveSuperAdmin =
    params.targetIsSuperAdmin &&
    params.targetIsActive &&
    (!params.nextIsSuperAdmin || !params.nextIsActive);

  if (removesActiveSuperAdmin && params.activeSuperAdminCount <= 1) {
    return {
      allowed: false,
      reason: 'ProTechT must always retain at least one active Super Admin.',
    };
  }
  return { allowed: true };
}

export function isInvitationUsable(params: {
  status: 'pending' | 'accepted' | 'revoked';
  expiresAtMs: number;
  nowMs: number;
  invitedEmail: string;
  signedInEmail: string;
  emailVerified: boolean;
}): { usable: boolean; reason?: string } {
  if (!params.emailVerified) {
    return { usable: false, reason: 'Your email address must be verified before accepting an invitation.' };
  }
  if (normalizeEmail(params.invitedEmail) !== normalizeEmail(params.signedInEmail)) {
    return { usable: false, reason: 'Signed-in account email does not match this invitation.' };
  }
  if (params.status === 'accepted') {
    return { usable: false, reason: 'This invitation has already been accepted.' };
  }
  if (params.status === 'revoked') {
    return { usable: false, reason: 'This invitation has been revoked by an administrator.' };
  }
  if (params.expiresAtMs <= params.nowMs) {
    return { usable: false, reason: 'This invitation has expired.' };
  }
  return { usable: true };
}

export function sanitizeDisplayText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}
