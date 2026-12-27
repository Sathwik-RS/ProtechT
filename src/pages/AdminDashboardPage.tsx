import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FolderKanban,
  FolderTree,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { BrandMark } from '../components/BrandMark';
import { ProfileIdentityCard } from '../components/ProfileIdentityCard';
import { StaffProfile, useAuth } from '../contexts/AuthContext';
import { generateDocumentId, generateSecureToken, sha256Hex } from '../lib/crypto';
import {
  buildInviteUrl,
  canDeactivateOrDemoteSuperAdmin,
  isValidEmailAddress,
  normalizeEmail,
  RoleDefinition,
  sanitizeDisplayText,
  SYSTEM_ROLE_DEFINITIONS,
  SystemRole,
  formatDivisionDisplayName,
  slugifySegment,
  validateDivisionSlug,
} from '../lib/domain';
import {
  db,
  extractFirestoreErrorMessage,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';

type AdminTab = 'overview' | 'divisions' | 'projects' | 'accounts' | 'invitations' | 'roles' | 'audit' | 'settings';

interface DivisionRow {
  id: string;
  name: string;
  slug: string;
  slugPath: string;
  shortDescription: string;
  description: string;
  focusAreas: string[];
  parentDivisionId: string | null;
  ancestorIds: string[];
  isActive: boolean;
  isPublished: boolean;
  archivedAt?: Timestamp | null;
}

interface MembershipRow {
  id: string;
  userId: string;
  divisionId: string;
  ancestorIds: string[];
  role: 'division_admin' | 'project_manager' | 'employee';
  isActive: boolean;
  assignedBy: string;
  createdAt?: Timestamp | null;
}

interface AdminProjectRow {
  id: string;
  title: string;
  description: string;
  divisionId: string;
  progress: number;
}

interface PublicProjectRow {
  id: string;
  projectId: string;
  divisionId: string;
  title: string;
  summary: string;
  isPublished: boolean;
}

interface InvitationRow {
  id: string;
  email: string;
  displayName: string;
  systemRole: 'member';
  divisionRole: 'none' | 'division_admin' | 'employee';
  divisionIds: string[];
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  expiresAt?: Timestamp | null;
  createdAt?: Timestamp | null;
}

interface AuditLogRow {
  id: string;
  category: string;
  action: string;
  actorUid: string;
  actorEmail?: string;
  summary: string;
  createdAt?: Timestamp | null;
}

interface OrgSettingsDoc {
  brandName: string;
  contactEmail?: string;
  maxUploadSizeBytes: number;
  allowedMimeTypes: string[];
  storageConfigured: boolean;
  emailSendingConfigured: boolean;
}

function formatTimestamp(ts?: Timestamp | null): string {
  if (!ts) return 'Pending';
  try {
    return ts.toDate().toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function AdminDashboardPage() {
  const { profile, firebaseUser, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [users, setUsers] = useState<StaffProfile[]>([]);
  const [divisions, setDivisions] = useState<DivisionRow[]>([]);
  const [divisionMemberships, setDivisionMemberships] = useState<MembershipRow[]>([]);
  const [projects, setProjects] = useState<AdminProjectRow[]>([]);
  const [publicProjects, setPublicProjects] = useState<PublicProjectRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([...SYSTEM_ROLE_DEFINITIONS]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [orgSettings, setOrgSettings] = useState<OrgSettingsDoc | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [auditCategory, setAuditCategory] = useState<string>('all');

  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Invitation form state
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteDivisionRole, setInviteDivisionRole] = useState<'none' | 'employee' | 'division_admin'>('none');
  const [inviteExpiryDays, setInviteExpiryDays] = useState(7);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [lastCreatedLink, setLastCreatedLink] = useState<{ email: string; url: string } | null>(
    null,
  );
  const [copied, setCopied] = useState(false);

  const [divisionName, setDivisionName] = useState('');
  const [divisionSlug, setDivisionSlug] = useState('');
  const [divisionSlugEdited, setDivisionSlugEdited] = useState(false);
  const [divisionParentId, setDivisionParentId] = useState('');
  const [divisionSummary, setDivisionSummary] = useState('');
  const [divisionFocusAreas, setDivisionFocusAreas] = useState('');
  const [divisionPublished, setDivisionPublished] = useState(true);
  const [creatingDivision, setCreatingDivision] = useState(false);
  const [assignmentUserId, setAssignmentUserId] = useState('');
  const [assignmentDivisionId, setAssignmentDivisionId] = useState('');
  const [assignmentRole, setAssignmentRole] = useState<'employee' | 'project_manager' | 'division_admin'>('employee');
  const [savingAssignment, setSavingAssignment] = useState(false);

  // Profile form state
  const [myDisplayName, setMyDisplayName] = useState(profile?.displayName || '');
  const [myGender, setMyGender] = useState(profile?.gender || '');
  const [myBloodGroup, setMyBloodGroup] = useState(profile?.bloodGroup || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    document.title = 'Super Admin · ProTechT';
  }, []);

  useEffect(() => {
    if (profile) {
      setMyDisplayName(profile.displayName || '');
      setMyGender(profile.gender || '');
      setMyBloodGroup(profile.bloodGroup || '');
    }
  }, [profile]);

  // Live Firestore listeners (Super Admin verified by RouteGuard & Security Rules)
  useEffect(() => {
    if (!firebaseUser) return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(100)),
      (snap) => {
        setUsers(snap.docs.map((d) => ({ ...d.data(), uid: d.data().uid || d.id }) as StaffProfile));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users');
      },
    );

    const unsubDivisions = onSnapshot(
      query(collection(db, 'divisions'), limit(200)),
      (snap) => {
        setDivisions(snap.docs.map((d) => {
          const data = d.data() as Omit<DivisionRow, 'id'>;
          return {
            id: d.id,
            ...data,
            ancestorIds: Array.isArray(data.ancestorIds)
              ? data.ancestorIds.filter((item): item is string => typeof item === 'string')
              : [],
          };
        }));
        const legacyDocs = snap.docs.filter((divisionDoc) => !Object.prototype.hasOwnProperty.call(divisionDoc.data(), 'archivedAt'));
        if (legacyDocs.length) {
          const migration = writeBatch(db);
          legacyDocs.forEach((divisionDoc) => migration.update(divisionDoc.ref, {
            archivedAt: null,
            updatedAt: serverTimestamp(),
          }));
          void migration.commit().catch((error) => console.error('Unable to initialise division archive status:', error));
        }
      },
      (err) => console.error('Divisions listener error:', err.message),
    );
    const unsubMemberships = onSnapshot(
      query(collection(db, 'memberships'), limit(300)),
      (snap) => setDivisionMemberships(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MembershipRow, 'id'>) }))),
      (err) => console.error('Division memberships listener error:', err.message),
    );
    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), limit(300)),
      (snap) => setProjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminProjectRow, 'id'>) }))),
      (err) => console.error('Admin projects listener error:', err.message),
    );
    const unsubPublicProjects = onSnapshot(
      query(collection(db, 'publicProjects'), limit(300)),
      (snap) => setPublicProjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicProjectRow, 'id'>) }))),
      (err) => console.error('Admin public project listener error:', err.message),
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'invitations'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setInvitations(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvitationRow, 'id'>) })),
        );
      },
      (err) => {
        console.error('Invitations listener error:', err.message);
      },
    );

    const unsubRoles = onSnapshot(
      query(collection(db, 'roleDefinitions'), orderBy('rank', 'asc'), limit(20)),
      (snap) => {
        if (!snap.empty) {
          setRoles(snap.docs.map((d) => d.data() as RoleDefinition));
        }
      },
      () => {
        // Fallback already populated from SYSTEM_ROLE_DEFINITIONS
      },
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setAuditLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRow, 'id'>) })),
        );
      },
      (err) => {
        console.error('Audit logs listener error:', err.message);
      },
    );

    const unsubSettings = onSnapshot(
      doc(db, 'organisationSettings', 'default'),
      (snap) => {
        if (snap.exists()) {
          setOrgSettings(snap.data() as OrgSettingsDoc);
        }
      },
      () => {
        // ignore if not yet created
      },
    );

    return () => {
      unsubUsers();
      unsubDivisions();
      unsubMemberships();
      unsubProjects();
      unsubPublicProjects();
      unsubInvites();
      unsubRoles();
      unsubLogs();
      unsubSettings();
    };
  }, [firebaseUser]);

  const handleAssignDivisionRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !assignmentUserId || !assignmentDivisionId) return;
    const target = users.find((user) => user.uid === assignmentUserId);
    const division = divisions.find((item) => item.id === assignmentDivisionId);
    if (!target?.isActive || !division) {
      setFeedback({ kind: 'error', text: 'Choose an active account and an active division.' });
      return;
    }
    setSavingAssignment(true);
    setFeedback(null);
    try {
      const membershipId = `${target.uid}_${division.id}`;
      const batch = writeBatch(db);
      const membershipRef = doc(db, 'memberships', membershipId);
      const membershipSnapshot = await getDoc(membershipRef);
      const existing = membershipSnapshot.exists()
        ? ({ id: membershipSnapshot.id, ...(membershipSnapshot.data() as Omit<MembershipRow, 'id'>) } as MembershipRow)
        : null;
      const membershipData = {
        userId: target.uid,
        divisionId: division.id,
        ancestorIds: Array.isArray(division.ancestorIds)
          ? division.ancestorIds.filter((item): item is string => typeof item === 'string')
          : [],
        displayName: target.displayName,
        email: target.email,
        role: assignmentRole,
        isActive: true,
        assignedBy: existing?.assignedBy && /^[a-zA-Z0-9_-]{1,128}$/.test(existing.assignedBy)
          ? existing.assignedBy
          : firebaseUser.uid,
        createdAt: existing?.createdAt instanceof Timestamp ? existing.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      // Replace legacy membership records with the current validated shape.
      // This also removes deprecated fields that would otherwise fail rules.
      batch.set(membershipRef, membershipData);
      await batch.commit();
      setFeedback({ kind: 'success', text: `${target.displayName} is now ${assignmentRole.replace('_', ' ')} in ${division.name}.` });
      const auditBatch = writeBatch(db);
      auditBatch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'division',
        action: existing ? 'DIVISION_MEMBERSHIP_UPDATED' : 'DIVISION_MEMBER_ASSIGNED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'membership',
        targetId: membershipId,
        summary: `Assigned ${target.email} as ${assignmentRole.replace('_', ' ')} in ${division.name}.`,
        createdAt: serverTimestamp(),
      });
      void auditBatch.commit().catch((error) => console.error('Membership saved, but audit logging failed:', error));
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    } finally {
      setSavingAssignment(false);
    }
  };

  const handleCreateDivision = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFeedback(null);
    const cleanName = sanitizeDisplayText(divisionName, 80);
    const slug = slugifySegment(divisionSlug || divisionName);
    const validation = validateDivisionSlug(slug);
    if (!cleanName) {
      setFeedback({ kind: 'error', text: 'Enter a division name.' });
      return;
    }
    if (!validation.valid) {
      setFeedback({ kind: 'error', text: validation.reason || 'Enter a valid division slug.' });
      return;
    }
    const parent = divisionParentId ? divisions.find((item) => item.id === divisionParentId) : null;
    if (divisionParentId && !parent) {
      setFeedback({ kind: 'error', text: 'The selected parent division no longer exists.' });
      return;
    }
    const slugPath = parent ? `${parent.slugPath}/${slug}` : slug;
    const slugKey = `slug_${await sha256Hex(slugPath)}`;
    if (divisions.some((item) => item.slugPath === slugPath)) {
      setFeedback({ kind: 'error', text: 'A division already uses this slug under the selected parent.' });
      return;
    }
    if (slugPath.length > 512) {
      setFeedback({ kind: 'error', text: 'This division path is too long.' });
      return;
    }

    setCreatingDivision(true);
    try {
      const divisionId = generateDocumentId('div');
      const now = serverTimestamp();
      const focusAreas = divisionFocusAreas.split(',').map((value) => sanitizeDisplayText(value, 80)).filter(Boolean).slice(0, 12);
      const batch = writeBatch(db);
      batch.set(doc(db, 'divisions', divisionId), {
        name: cleanName,
        slug,
        slugPath,
        shortDescription: sanitizeDisplayText(divisionSummary, 280),
        description: '',
        focusAreas,
        parentDivisionId: parent?.id || null,
        ancestorIds: parent ? [...parent.ancestorIds, parent.id].slice(-10) : [],
        isActive: true,
        isPublished: divisionPublished,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      batch.set(doc(db, 'slugs', slugKey), {
        divisionId,
        parentDivisionId: parent?.id || null,
        slug,
        slugPath,
        createdAt: now,
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'division',
        action: 'DIVISION_CREATED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'division',
        targetId: divisionId,
        summary: `Created ${parent ? `${parent.name} / ` : 'ProTechT-'}${cleanName} (${slugPath}).`,
        createdAt: now,
      });
      await batch.commit();
      setDivisionName('');
      setDivisionSlug('');
      setDivisionSlugEdited(false);
      setDivisionParentId('');
      setDivisionSummary('');
      setDivisionFocusAreas('');
      setDivisionPublished(true);
      setFeedback({ kind: 'success', text: `Division ${cleanName} created.` });
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    } finally {
      setCreatingDivision(false);
    }
  };

  const handleToggleDivisionPublished = async (division: DivisionRow) => {
    if (!firebaseUser) return;
    const publish = !division.isPublished;
    setFeedback(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'divisions', division.id), {
        isPublished: publish,
        isActive: true,
        archivedAt: null,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'division',
        action: publish ? 'DIVISION_PUBLISHED' : 'DIVISION_UNPUBLISHED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'division',
        targetId: division.id,
        summary: `${publish ? 'Published' : 'Unpublished'} division ${division.name}.`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback({ kind: 'success', text: `${division.name} ${publish ? 'published on' : 'removed from'} the landing page.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    }
  };

  const activeSuperAdminCount = useMemo(
    () => users.filter((u) => u.systemRole === 'super_admin' && u.isActive).length,
    [users],
  );

  const pendingInvitationsCount = useMemo(
    () => invitations.filter((i) => i.status === 'pending').length,
    [invitations],
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userFilter === 'active' && !u.isActive) return false;
      if (userFilter === 'inactive' && u.isActive) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.jobTitle || '').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userFilter]);

  const filteredLogs = useMemo(() => {
    if (auditCategory === 'all') return auditLogs;
    return auditLogs.filter((l) => l.category === auditCategory);
  }, [auditLogs, auditCategory]);

  const handleToggleUserActive = async (target: StaffProfile) => {
    if (!firebaseUser) return;
    setFeedback(null);
    const nextIsActive = !target.isActive;
    const guard = canDeactivateOrDemoteSuperAdmin({
      activeSuperAdminCount,
      targetIsSuperAdmin: target.systemRole === 'super_admin',
      targetIsActive: target.isActive,
      nextIsSuperAdmin: target.systemRole === 'super_admin',
      nextIsActive,
    });

    if (!guard.allowed) {
      setFeedback({ kind: 'error', text: guard.reason || 'Action not permitted.' });
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', target.uid), {
        isActive: nextIsActive,
        sessionRevokedAt: nextIsActive ? null : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'account',
        action: nextIsActive ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'user',
        targetId: target.uid,
        summary: `${nextIsActive ? 'Activated' : 'Deactivated'} account ${target.email}.`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback({
        kind: 'success',
        text: `${target.displayName} has been ${nextIsActive ? 'reactivated' : 'deactivated'}.`,
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    }
  };

  const handleChangeSystemRole = async (target: StaffProfile, nextRole: SystemRole) => {
    if (!firebaseUser || target.systemRole === nextRole) return;
    setFeedback(null);
    const guard = canDeactivateOrDemoteSuperAdmin({
      activeSuperAdminCount,
      targetIsSuperAdmin: target.systemRole === 'super_admin',
      targetIsActive: target.isActive,
      nextIsSuperAdmin: nextRole === 'super_admin',
      nextIsActive: target.isActive,
    });
    if (!guard.allowed) {
      setFeedback({ kind: 'error', text: guard.reason || 'Action not permitted.' });
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', target.uid), {
        systemRole: nextRole,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'role',
        action: 'SYSTEM_ROLE_CHANGED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'user',
        targetId: target.uid,
        summary: `Changed system role for ${target.email} to ${nextRole}.`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback({
        kind: 'success',
        text: `Updated role for ${target.displayName} to ${nextRole === 'super_admin' ? 'Super Admin' : 'Member'}.`,
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    }
  };

  const handleCreateInvitation = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFeedback(null);

    const normalizedEmail = normalizeEmail(inviteEmail);
    const cleanName = sanitizeDisplayText(inviteName, 120);
    if (!cleanName) {
      setFeedback({ kind: 'error', text: 'Enter the invitee full name.' });
      return;
    }
    if (!isValidEmailAddress(normalizedEmail)) {
      setFeedback({ kind: 'error', text: 'Enter a valid email address.' });
      return;
    }

    setCreatingInvite(true);
    try {
      const inviteId = generateDocumentId('inv');
      const rawToken = generateSecureToken(32);
      const tokenHash = await sha256Hex(rawToken);
      const expiresAt = Timestamp.fromMillis(Date.now() + inviteExpiryDays * 86_400_000);

      const batch = writeBatch(db);
      batch.set(doc(db, 'invitations', inviteId), {
        email: normalizedEmail,
        displayName: cleanName,
        systemRole: 'member',
        divisionRole: inviteDivisionRole,
        divisionIds: [],
        tokenHash,
        status: 'pending',
        invitedBy: firebaseUser.uid,
        expiresAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'invitation',
        action: 'INVITATION_CREATED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'invitation',
        targetId: inviteId,
        summary: `Issued invitation for ${normalizedEmail} (expires in ${inviteExpiryDays} days).`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      const url = buildInviteUrl(
        `${window.location.origin}${window.location.pathname}`,
        inviteId,
        rawToken,
      );
      setLastCreatedLink({ email: normalizedEmail, url });
      setCopied(false);
      setInviteName('');
      setInviteEmail('');
      setFeedback({
        kind: 'success',
        text: 'Invitation created. Copy the one-time setup link below to share with the invitee.',
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvitation = async (invite: InvitationRow) => {
    if (!firebaseUser || invite.status !== 'pending') return;
    setFeedback(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'invitations', invite.id), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'invitation',
        action: 'INVITATION_REVOKED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'invitation',
        targetId: invite.id,
        summary: `Revoked pending invitation for ${invite.email}.`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback({ kind: 'success', text: `Revoked invitation for ${invite.email}.` });
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    }
  };

  const handleCopyLink = async () => {
    if (!lastCreatedLink) return;
    try {
      await navigator.clipboard.writeText(lastCreatedLink.url);
      setCopied(true);
    } catch {
      setFeedback({
        kind: 'error',
        text: 'Clipboard access denied. Select and copy the link manually.',
      });
    }
  };

  const handleSaveMyProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFeedback(null);
    const cleanName = sanitizeDisplayText(myDisplayName, 120);
    if (!cleanName) {
      setFeedback({ kind: 'error', text: 'Display name cannot be empty.' });
      return;
    }

    setSavingProfile(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', firebaseUser.uid), {
        displayName: cleanName,
        gender: myGender || null,
        bloodGroup: myBloodGroup || null,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'account',
        action: 'PROFILE_UPDATED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'user',
        targetId: firebaseUser.uid,
        summary: `Updated own profile details.`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback({ kind: 'success', text: 'Profile updated.' });
    } catch (err) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(err) });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleProjectPublication = async (project: AdminProjectRow) => {
    if (!firebaseUser) return;
    const existing = publicProjects.find((item) => item.projectId === project.id);
    const isPublished = !existing?.isPublished;
    const division = divisions.find((item) => item.id === project.divisionId);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'publicProjects', project.id), {
        projectId: project.id,
        divisionId: project.divisionId,
        title: sanitizeDisplayText(project.title, 160),
        summary: sanitizeDisplayText(existing?.summary || project.description || project.title, 1000),
        isPublished,
        publishedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'project',
        action: isPublished ? 'PROJECT_PUBLISHED' : 'PROJECT_UNPUBLISHED',
        actorUid: firebaseUser.uid,
        actorEmail: normalizeEmail(firebaseUser.email || ''),
        targetType: 'project',
        targetId: project.id,
        summary: `${isPublished ? 'Published' : 'Unpublished'} public summary for ${project.title}.`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback({
        kind: 'success',
        text: `${project.title} ${isPublished ? 'published on' : 'removed from'} the landing page${division ? ` (${division.name})` : ''}.`,
      });
    } catch (error) {
      setFeedback({ kind: 'error', text: extractFirestoreErrorMessage(error) });
    }
  };

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'divisions', label: 'Divisions', icon: FolderTree },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'accounts', label: 'Accounts', icon: Users },
    { id: 'invitations', label: 'Invitations', icon: KeyRound },
    { id: 'roles', label: 'Roles & Access', icon: Shield },
    { id: 'audit', label: 'Audit Logs', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const activeLabel = navItems.find((i) => i.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-[#111614] text-[#E7EAE5] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#202725] border-r border-[#2E3834]">
        <div className="h-16 px-6 flex items-center border-b border-[#2E3834]">
          <Link to="/" aria-label="ProTechT Home">
            <BrandMark size="sm" />
          </Link>
        </div>

        <nav aria-label="Admin navigation" className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isCurrent = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-[#26372D] text-[#E7EAE5] border border-[#3B5244]'
                    : 'text-[#AAB2AD] hover:text-[#E7EAE5] hover:bg-[#2A3330] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#2E3834] space-y-3">
          <div className="px-2">
            <p className="text-xs font-medium text-[#E7EAE5] truncate">
              {profile?.displayName}
            </p>
            <p className="text-xs text-[#AAB2AD] truncate">Super Admin</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-[#AAB2AD] hover:text-[#E7EAE5] bg-[#111614] border border-[#2E3834] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-[#202725] border-r border-[#2E3834] flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#2E3834]">
              <BrandMark size="sm" />
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[#AAB2AD] hover:text-[#E7EAE5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isCurrent = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium ${
                      isCurrent
                        ? 'bg-[#26372D] text-[#E7EAE5] border border-[#3B5244]'
                        : 'text-[#AAB2AD] hover:text-[#E7EAE5] border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#2E3834]">
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-[#E7EAE5] bg-[#111614] border border-[#2E3834]"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-6 border-b border-[#2E3834] bg-[#111614] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#AAB2AD] hover:text-[#E7EAE5]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="text-sm flex items-center gap-2 truncate">
              <span className="text-[#AAB2AD]">Admin</span>
              <span className="text-[#56615B]" aria-hidden="true">/</span>
              <span className="text-[#E7EAE5] font-medium truncate">{activeLabel}</span>
            </nav>
          </div>

          <Link
            to="/employee/dashboard"
            className="text-xs font-medium text-[#AAB2AD] hover:text-[#E7EAE5] whitespace-nowrap shrink-0"
          >
            Employee View
          </Link>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {feedback && (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`p-3.5 border text-sm flex items-start justify-between gap-3 ${
                feedback.kind === 'error'
                  ? 'bg-[#2E1E1E] border-[#693939] text-[#F2CCCC]'
                  : 'bg-[#1C2A21] border-[#3B5244] text-[#D3E5D9]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {feedback.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{feedback.text}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss message"
                onClick={() => setFeedback(null)}
                className="text-current opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                  Organisation Overview
                </h1>
                <p className="text-sm text-[#AAB2AD] mt-1">
                  Live figures from Firestore. No sample records are pre-loaded.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#2E3834] divide-y sm:divide-y-0 sm:divide-x divide-[#2E3834] bg-[#202725]">
                <div className="p-6">
                  <p className="text-xs text-[#AAB2AD] mb-2">Active Divisions</p>
                  <p className="font-display text-4xl font-bold text-[#E7EAE5] tabular-nums">{divisions.filter((item) => item.isActive && !item.archivedAt).length}</p>
                  <button type="button" onClick={() => setActiveTab('divisions')} className="text-xs text-[#B49A57] mt-2 hover:underline cursor-pointer">Manage divisions</button>
                </div>
                <div className="p-6">
                  <p className="text-xs text-[#AAB2AD] mb-2">Provisioned Accounts</p>
                  <p className="font-display text-4xl font-bold text-[#E7EAE5] tabular-nums">
                    {users.length}
                  </p>
                  <p className="text-xs text-[#AAB2AD] mt-2 tabular-nums">
                    {users.filter((u) => u.isActive).length} active
                  </p>
                </div>
                <div className="p-6">
                  <p className="text-xs text-[#AAB2AD] mb-2">Pending Invitations</p>
                  <p className="font-display text-4xl font-bold text-[#E7EAE5] tabular-nums">
                    {pendingInvitationsCount}
                  </p>
                  <p className="text-xs text-[#AAB2AD] mt-2">Copy-link onboarding</p>
                </div>
                <div className="p-6">
                  <p className="text-xs text-[#AAB2AD] mb-2">Active Projects</p>
                  <p className="font-display text-4xl font-bold text-[#E7EAE5] tabular-nums">0</p>
                  <p className="text-xs text-[#AAB2AD] mt-2">Available in Phase 4</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <section className="lg:col-span-7 border border-[#2E3834] bg-[#202725]">
                  <div className="px-5 py-4 border-b border-[#2E3834] flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold text-[#E7EAE5]">
                      Recent Activity
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('audit')}
                      className="text-xs text-[#B49A57] hover:underline cursor-pointer"
                    >
                      View all logs
                    </button>
                  </div>
                  {auditLogs.length === 0 ? (
                    <div className="p-8 text-sm text-[#AAB2AD]">
                      No recorded events yet. Administrative and authentication actions appear here
                      in real time.
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#2E3834]">
                      {auditLogs.slice(0, 6).map((log) => (
                        <li key={log.id} className="px-5 py-3.5 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[#E7EAE5]">{log.summary}</span>
                            <span className="text-xs text-[#AAB2AD] tabular-nums">
                              {formatTimestamp(log.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-[#AAB2AD] mt-1">
                            {log.category} · {log.actorEmail || log.actorUid}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="lg:col-span-5 border border-[#2E3834] bg-[#202725] p-5 space-y-4">
                  <h2 className="font-display text-lg font-semibold text-[#E7EAE5]">
                    Phase 1 Configuration
                  </h2>
                  <dl className="space-y-3 text-sm divide-y divide-[#2E3834]">
                    <div className="pt-2 flex items-center justify-between gap-4">
                      <dt className="text-[#AAB2AD]">Database &amp; Rules</dt>
                      <dd className="text-[#E7EAE5]">Firestore (Deployed)</dd>
                    </div>
                    <div className="pt-3 flex items-center justify-between gap-4">
                      <dt className="text-[#AAB2AD]">Authentication</dt>
                      <dd className="text-[#E7EAE5]">Google + Email/Password</dd>
                    </div>
                    <div className="pt-3 flex items-center justify-between gap-4">
                      <dt className="text-[#AAB2AD]">Invitation Email Delivery</dt>
                      <dd className="text-[#B49A57]">Copy-link fallback</dd>
                    </div>
                    <div className="pt-3 flex items-center justify-between gap-4">
                      <dt className="text-[#AAB2AD]">File Storage</dt>
                      <dd className="text-[#B49A57]">Setup required</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    onClick={() => setActiveTab('invitations')}
                    className="w-full py-2.5 px-4 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244] transition-colors cursor-pointer"
                  >
                    Invite Staff Member
                  </button>
                </section>
              </div>

              <section className="border border-[#2E3834] bg-[#202725] p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#B49A57]">Access management</p>
                    <h2 className="font-display text-xl font-semibold mt-1">Assign users to divisions</h2>
                    <p className="text-xs text-[#AAB2AD] mt-1">Division admins can open their assigned workspace. Membership changes are recorded in the audit log.</p>
                  </div>
                  <span className="text-xs text-[#AAB2AD]">{divisionMemberships.filter((row) => row.isActive).length} active assignments</span>
                </div>
                {users.filter((user) => user.isActive).length === 0 || divisions.filter((item) => item.isActive && !item.archivedAt).length === 0 ? (
                  <p className="border border-[#2E3834] bg-[#111614] p-4 text-sm text-[#AAB2AD]">Create a division and provision an active account before assigning division access.</p>
                ) : (
                  <form onSubmit={(e) => void handleAssignDivisionRole(e)} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_0.8fr_auto] gap-3 items-end">
                    <div>
                      <label htmlFor="assignment-user" className="block text-xs font-medium mb-1.5">Active account</label>
                      <select id="assignment-user" required value={assignmentUserId} onChange={(e) => setAssignmentUserId(e.target.value)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm">
                        <option value="">Choose a user</option>
                        {users.filter((user) => user.isActive && user.systemRole !== 'super_admin').map((user) => <option key={user.uid} value={user.uid}>{user.displayName} · {user.email}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="assignment-division" className="block text-xs font-medium mb-1.5">Division</label>
                      <select id="assignment-division" required value={assignmentDivisionId} onChange={(e) => setAssignmentDivisionId(e.target.value)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm">
                        <option value="">Choose a division</option>
                        {divisions.filter((item) => item.isActive && !item.archivedAt).map((item) => <option key={item.id} value={item.id}>{item.parentDivisionId ? item.slugPath : formatDivisionDisplayName(item.name, true)}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="assignment-role" className="block text-xs font-medium mb-1.5">Division role</label>
                      <select id="assignment-role" value={assignmentRole} onChange={(e) => setAssignmentRole(e.target.value as 'employee' | 'project_manager' | 'division_admin')} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm"><option value="employee">Employee</option><option value="project_manager">Project Manager</option><option value="division_admin">Division Admin</option></select>
                    </div>
                    <button type="submit" disabled={savingAssignment} className="px-4 py-2.5 bg-[#26372D] hover:bg-[#31473A] border border-[#3B5244] text-sm font-medium disabled:opacity-60 cursor-pointer">{savingAssignment ? 'Saving…' : 'Assign access'}</button>
                  </form>
                )}
                {divisionMemberships.length > 0 && (
                  <div className="mt-5 overflow-x-auto border border-[#2E3834]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#191F1D] text-[#AAB2AD]"><tr><th className="px-3 py-2">User</th><th className="px-3 py-2">Division</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Status</th></tr></thead>
                      <tbody className="divide-y divide-[#2E3834]">{divisionMemberships.map((membership) => {
                        const member = users.find((user) => user.uid === membership.userId);
                        const division = divisions.find((item) => item.id === membership.divisionId);
                        return <tr key={membership.id}><td className="px-3 py-2.5">{member?.displayName || membership.userId}</td><td className="px-3 py-2.5">{division?.name || membership.divisionId}</td><td className="px-3 py-2.5 capitalize">{membership.role.replace('_', ' ')}</td><td className="px-3 py-2.5">{membership.isActive ? 'Active' : 'Inactive'}</td></tr>;
                      })}</tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* DIVISIONS */}
          {activeTab === 'divisions' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#B49A57] mb-2">Organisation structure</p>
                  <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">Divisions</h1>
                  <p className="text-sm text-[#AAB2AD] mt-1">Create and organise divisions. Top-level divisions display with the ProTechT prefix.</p>
                </div>
                <div className="border border-[#3B5244] bg-[#1C2A21] px-4 py-3 min-w-36">
                  <p className="text-xs text-[#AAB2AD]">Active divisions</p>
                  <p className="font-display text-2xl font-bold text-[#E7EAE5]">{divisions.filter((item) => item.isActive && !item.archivedAt).length}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)] gap-6 items-start">
                <section className="border border-[#2E3834] bg-[#202725]">
                  <div className="px-5 py-4 border-b border-[#2E3834] flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-lg font-semibold">Organisation divisions</h2>
                      <p className="text-xs text-[#AAB2AD] mt-1">{divisions.length} total · sorted by hierarchy</p>
                    </div>
                    <FolderTree className="w-5 h-5 text-[#B49A57]" aria-hidden="true" />
                  </div>
                  {divisions.length === 0 ? (
                    <div className="p-8 text-center">
                      <FolderTree className="w-8 h-8 mx-auto text-[#6E7772] mb-3" aria-hidden="true" />
                      <p className="text-sm font-medium">No divisions yet</p>
                      <p className="text-xs text-[#AAB2AD] mt-1">Create the first division to start organising teams and workspaces.</p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#2E3834]">
                      {[...divisions].sort((a, b) => a.slugPath.localeCompare(b.slugPath)).map((division) => (
                        <li key={division.id} className="px-5 py-4 flex items-center justify-between gap-4">
                          <Link
                            to={`/workspace/${division.id}`}
                            aria-label={`Open ${division.name} division dashboard`}
                            className="min-w-0 flex-1 group"
                          >
                            <p className="font-medium text-[#E7EAE5] truncate group-hover:text-[#D0BC80]">
                              {division.parentDivisionId ? division.name : formatDivisionDisplayName(division.name, true)}
                            </p>
                            <p className="text-xs text-[#AAB2AD] mt-1 truncate">
                              /{division.slugPath}{division.shortDescription ? ` · ${division.shortDescription}` : ''}
                            </p>
                            <span className="inline-block text-[10px] text-[#B49A57] mt-2">Open division dashboard →</span>
                          </Link>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`px-2 py-1 text-[10px] uppercase tracking-wide border ${division.isActive && !division.archivedAt ? 'border-[#3B5244] text-[#D3E5D9] bg-[#1C2A21]' : 'border-[#693939] text-[#F2CCCC] bg-[#2E1E1E]'}`}>{division.isActive && !division.archivedAt ? 'Active' : 'Inactive'}</span>
                            <button type="button" onClick={() => void handleToggleDivisionPublished(division)} className={`px-2 py-1 text-[10px] uppercase tracking-wide border cursor-pointer ${division.isPublished ? 'border-[#3B5244] text-[#D3E5D9]' : 'border-[#B49A57]/60 text-[#D0BC80]'}`}>{division.isPublished ? 'Published · unpublish' : 'Draft · publish'}</button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="border border-[#2E3834] bg-[#202725] p-5 sm:p-6">
                  <div className="mb-5">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#B49A57]">New division</p>
                    <h2 className="font-display text-xl font-semibold mt-1">Create a division</h2>
                    <p className="text-xs text-[#AAB2AD] mt-1">The slug creates the division URL. Assigned users open its workspace from their dashboard.</p>
                  </div>
                  <form onSubmit={(e) => void handleCreateDivision(e)} className="space-y-4">
                    <div>
                      <label htmlFor="division-name" className="block text-xs font-medium mb-1.5">Division name</label>
                      <input id="division-name" required maxLength={80} value={divisionName} onChange={(e) => { setDivisionName(e.target.value); if (!divisionSlugEdited) setDivisionSlug(slugifySegment(e.target.value)); }} placeholder="Cybersecurity" className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm" />
                    </div>
                    <div>
                      <label htmlFor="division-slug" className="block text-xs font-medium mb-1.5">URL slug</label>
                      <div className="flex items-center border border-[#2E3834] bg-[#111614] px-3"><span className="text-xs text-[#6E7772]">/</span><input id="division-slug" required maxLength={64} value={divisionSlug} onChange={(e) => { setDivisionSlugEdited(true); setDivisionSlug(slugifySegment(e.target.value)); }} placeholder="cybersecurity" className="w-full px-2 py-2 bg-transparent text-sm" /></div>
                    </div>
                    <div>
                      <label htmlFor="division-parent" className="block text-xs font-medium mb-1.5">Parent division <span className="font-normal text-[#AAB2AD]">(optional)</span></label>
                      <select id="division-parent" value={divisionParentId} onChange={(e) => setDivisionParentId(e.target.value)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm"><option value="">Top-level division</option>{divisions.filter((item) => item.isActive && !item.archivedAt).map((item) => <option key={item.id} value={item.id}>{item.parentDivisionId ? item.slugPath : formatDivisionDisplayName(item.name, true)}</option>)}</select>
                    </div>
                    <div>
                      <label htmlFor="division-summary" className="block text-xs font-medium mb-1.5">Short description <span className="font-normal text-[#AAB2AD]">(optional)</span></label>
                      <textarea id="division-summary" rows={2} maxLength={280} value={divisionSummary} onChange={(e) => setDivisionSummary(e.target.value)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm resize-y" />
                    </div>
                    <div>
                      <label htmlFor="division-focus" className="block text-xs font-medium mb-1.5">Focus areas <span className="font-normal text-[#AAB2AD]">(comma separated)</span></label>
                      <input id="division-focus" value={divisionFocusAreas} onChange={(e) => setDivisionFocusAreas(e.target.value)} placeholder="Threat research, incident response" className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm" />
                    </div>
                    <label className="flex items-start gap-3 text-xs text-[#AAB2AD] cursor-pointer"><input type="checkbox" checked={divisionPublished} onChange={(e) => setDivisionPublished(e.target.checked)} className="mt-0.5 accent-[#B49A57]" /><span><span className="block text-[#E7EAE5]">Publish on the public website</span>Leave unchecked to keep this division as a draft.</span></label>
                    <button type="submit" disabled={creatingDivision} className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#26372D] hover:bg-[#31473A] border border-[#3B5244] text-sm font-medium disabled:opacity-60 cursor-pointer"><FolderTree className="w-4 h-4" aria-hidden="true" />{creatingDivision ? 'Creating division…' : 'Create division'}</button>
                  </form>
                </section>
              </div>
              <section className="border border-[#2E3834] bg-[#202725] p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
                  <div><h2 className="font-display text-lg font-semibold">Assign a division admin or employee</h2><p className="text-xs text-[#AAB2AD] mt-1">Choose an active account and division to grant workspace access.</p></div>
                  <span className="text-xs text-[#AAB2AD]">{divisionMemberships.filter((item) => item.isActive).length} active assignments</span>
                </div>
                <form onSubmit={(e) => void handleAssignDivisionRole(e)} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_0.8fr_auto] gap-3 items-end">
                  <div><label htmlFor="division-assignment-user" className="block text-xs font-medium mb-1.5">Account</label><select id="division-assignment-user" required value={assignmentUserId} onChange={(e) => setAssignmentUserId(e.target.value)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm"><option value="">Choose active account</option>{users.filter((item) => item.isActive && item.systemRole !== 'super_admin').map((item) => <option key={item.uid} value={item.uid}>{item.displayName} · {item.email}</option>)}</select></div>
                  <div><label htmlFor="division-assignment-division" className="block text-xs font-medium mb-1.5">Division</label><select id="division-assignment-division" required value={assignmentDivisionId} onChange={(e) => setAssignmentDivisionId(e.target.value)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm"><option value="">Choose division</option>{divisions.filter((item) => item.isActive && !item.archivedAt).map((item) => <option key={item.id} value={item.id}>{item.parentDivisionId ? item.slugPath : formatDivisionDisplayName(item.name, true)}</option>)}</select></div>
                  <div><label htmlFor="division-assignment-role" className="block text-xs font-medium mb-1.5">Role</label><select id="division-assignment-role" value={assignmentRole} onChange={(e) => setAssignmentRole(e.target.value as 'employee' | 'project_manager' | 'division_admin')} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm"><option value="employee">Employee</option><option value="project_manager">Project Manager</option><option value="division_admin">Division Admin</option></select></div>
                  <button type="submit" disabled={savingAssignment} className="px-4 py-2.5 bg-[#26372D] hover:bg-[#31473A] border border-[#3B5244] text-sm font-medium disabled:opacity-60 cursor-pointer">{savingAssignment ? 'Saving…' : 'Assign access'}</button>
                </form>
              </section>
            </div>
          )}

          {/* PROJECTS */}
          {activeTab === 'projects' && (
            <section className="space-y-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#B49A57] mb-2">Public website</p>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">Project publishing</h1>
                <p className="text-sm text-[#AAB2AD] mt-1">Review all division projects and publish approved summaries to the landing page.</p>
              </div>
              {projects.length === 0 ? (
                <div className="border border-dashed border-[#3B443F] bg-[#202725]/70 p-8 text-sm text-[#AAB2AD]">No projects have been created yet.</div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {projects.map((project) => {
                    const published = publicProjects.find((item) => item.projectId === project.id)?.isPublished === true;
                    const division = divisions.find((item) => item.id === project.divisionId);
                    return (
                      <article key={project.id} className="border border-[#2E3834] bg-[#202725] p-5 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-[#B49A57]">{division?.name || 'Unknown division'}</p>
                            <h2 className="font-display text-lg font-semibold mt-1">{project.title}</h2>
                          </div>
                          <span className={`shrink-0 px-2 py-1 text-[10px] uppercase border ${published ? 'border-[#3B5244] text-[#D3E5D9]' : 'border-[#56615B] text-[#AAB2AD]'}`}>
                            {published ? 'Published' : 'Not published'}
                          </span>
                        </div>
                        <p className="text-sm text-[#AAB2AD] line-clamp-3">{project.description || 'No project description.'}</p>
                        <button
                          type="button"
                          onClick={() => void handleToggleProjectPublication(project)}
                          className="self-start px-3 py-2 bg-[#26372D] border border-[#3B5244] text-xs font-medium hover:bg-[#31473A]"
                        >
                          {published ? 'Unpublish from landing page' : 'Publish on landing page'}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ACCOUNTS */}
          {activeTab === 'accounts' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                  Accounts &amp; Access
                </h1>
                <p className="text-sm text-[#AAB2AD] mt-1">
                  Deactivating an account cuts off Firestore data access immediately. ProTechT
                  always retains at least one active Super Admin.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="relative flex-1 max-w-sm">
                  <Search
                    className="w-4 h-4 text-[#AAB2AD] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Search accounts"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name or email..."
                    className="w-full pl-9 pr-3 py-2 bg-[#202725] border border-[#2E3834] text-sm text-[#E7EAE5] placeholder:text-[#6E7772] focus:border-[#B49A57]"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#202725] border border-[#2E3834]">
                  {(['all', 'active', 'inactive'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setUserFilter(status)}
                      className={`px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                        userFilter === status
                          ? 'bg-[#26372D] text-[#E7EAE5]'
                          : 'text-[#AAB2AD] hover:text-[#E7EAE5]'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: 'All accounts', value: users.length },
                  { label: 'Active accounts', value: users.filter((user) => user.isActive).length },
                  { label: 'Division admins', value: divisionMemberships.filter((membership) => membership.role === 'division_admin' && membership.isActive).length },
                ].map((metric) => (
                  <div key={metric.label} className="border border-[#2E3834] bg-[#202725] px-4 py-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-[#AAB2AD]">{metric.label}</span>
                    <span className="font-display text-xl font-bold tabular-nums">{metric.value}</span>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto border border-[#2E3834] bg-[#202725]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#2E3834] text-xs font-medium text-[#AAB2AD] bg-[#191F1D]">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">System Role</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Updated</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2E3834] text-sm">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-[#AAB2AD]">
                          No accounts match your filter.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((userRow) => (
                        <tr key={userRow.uid} className="hover:bg-[#2A3330]/60">
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[#E7EAE5]">{userRow.displayName}</p>
                            <p className="text-xs text-[#AAB2AD]">{userRow.email}</p>
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              aria-label={`System role for ${userRow.displayName}`}
                              value={userRow.systemRole}
                              onChange={(e) =>
                                void handleChangeSystemRole(
                                  userRow,
                                  e.target.value as SystemRole,
                                )
                              }
                              className="bg-[#111614] border border-[#2E3834] text-xs text-[#E7EAE5] px-2.5 py-1.5"
                            >
                              <option value="super_admin">Super Admin</option>
                              <option value="member">Member</option>
                            </select>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#AAB2AD]">
                            {userRow.isActive ? 'Active' : 'Deactivated'}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#AAB2AD] tabular-nums whitespace-nowrap">
                            {formatTimestamp(userRow.updatedAt)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => void handleToggleUserActive(userRow)}
                              className="px-3 py-1.5 text-xs font-medium border border-[#2E3834] hover:border-[#B49A57] text-[#E7EAE5] transition-colors cursor-pointer"
                            >
                              {userRow.isActive ? 'Deactivate' : 'Reactivate'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* INVITATIONS */}
          {activeTab === 'invitations' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                  Invitations
                </h1>
                <p className="text-sm text-[#AAB2AD] mt-1">
                  Because automated email dispatch is not yet configured, copy the generated
                  one-time setup link and share it directly with the invitee.
                </p>
              </div>

              <section className="border border-[#2E3834] bg-[#202725] p-6">
                <h2 className="font-display text-lg font-semibold text-[#E7EAE5] mb-4">
                  Issue New Invitation
                </h2>
                <form
                  onSubmit={handleCreateInvitation}
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
                  noValidate
                >
                  <div>
                    <label
                      htmlFor="invite-name"
                      className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
                    >
                      Full name
                    </label>
                    <input
                      id="invite-name"
                      type="text"
                      required
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      placeholder="Invitee name"
                      className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="invite-email"
                      className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
                    >
                      Verified email address
                    </label>
                    <input
                      id="invite-email"
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="person@example.com"
                      className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="invite-role"
                      className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
                    >
                      Default role
                    </label>
                    <select
                      id="invite-role"
                      value={inviteDivisionRole}
                      onChange={(e) =>
                        setInviteDivisionRole(
                          e.target.value as 'none' | 'employee' | 'division_admin',
                        )
                      }
                      className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]"
                    >
                      <option value="none">Member (assign divisions later)</option>
                      <option value="employee">Employee</option>
                      <option value="division_admin">Division Admin</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="invite-expiry"
                      className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
                    >
                      Expires in
                    </label>
                    <select
                      id="invite-expiry"
                      value={inviteExpiryDays}
                      onChange={(e) => setInviteExpiryDays(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]"
                    >
                      <option value={1}>1 day</option>
                      <option value={7}>7 days</option>
                      <option value={14}>14 days</option>
                      <option value={30}>30 days</option>
                    </select>
                  </div>
                  <div className="md:col-span-2 lg:col-span-4 flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={creatingInvite}
                      className="px-5 py-2.5 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244] disabled:opacity-60 cursor-pointer"
                    >
                      {creatingInvite ? 'Generating link...' : 'Create Invitation'}
                    </button>
                  </div>
                </form>

                {lastCreatedLink && (
                  <div className="mt-5 p-4 bg-[#111614] border border-[#B49A57]/60 space-y-2.5">
                    <p className="text-xs font-medium text-[#B49A57]">
                      One-time invitation link for {lastCreatedLink.email} (shown once)
                    </p>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        aria-label="Generated invitation link"
                        value={lastCreatedLink.url}
                        className="flex-1 px-3 py-2 bg-[#202725] border border-[#2E3834] text-xs text-[#E7EAE5] font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyLink()}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#26372D] hover:bg-[#31473A] text-xs font-medium border border-[#3B5244] whitespace-nowrap cursor-pointer"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            Copy Link
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </section>

              <div className="overflow-x-auto border border-[#2E3834] bg-[#202725]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#2E3834] text-xs font-medium text-[#AAB2AD] bg-[#191F1D]">
                      <th className="py-3 px-4">Invitee</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Expires</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2E3834] text-sm">
                    {invitations.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-[#AAB2AD]">
                          No invitations issued yet.
                        </td>
                      </tr>
                    ) : (
                      invitations.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-[#E7EAE5]">{inv.displayName}</p>
                            <p className="text-xs text-[#AAB2AD]">{inv.email}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs capitalize text-[#AAB2AD]">
                            {inv.status}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#AAB2AD] tabular-nums whitespace-nowrap">
                            {formatTimestamp(inv.expiresAt)}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#AAB2AD] tabular-nums whitespace-nowrap">
                            {formatTimestamp(inv.createdAt)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {inv.status === 'pending' ? (
                              <button
                                type="button"
                                onClick={() => void handleRevokeInvitation(inv)}
                                className="px-3 py-1.5 text-xs font-medium border border-[#693939] text-[#F2CCCC] hover:bg-[#2E1E1E] cursor-pointer"
                              >
                                Revoke
                              </button>
                            ) : (
                              <span className="text-xs text-[#6E7772]">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ROLES */}
          {activeTab === 'roles' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                  Roles &amp; Access Definitions
                </h1>
                <p className="text-sm text-[#AAB2AD] mt-1">
                  Loaded from Firestore system definitions. Access inherits strictly downwards
                  through assigned divisions.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {roles.map((r) => (
                  <article key={r.key} className="border border-[#2E3834] bg-[#202725] p-6 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="font-display text-xl font-bold text-[#E7EAE5]">{r.label}</h2>
                      <span className="text-xs text-[#B49A57] tabular-nums">Rank {r.rank}</span>
                    </div>
                    <p className="text-xs text-[#AAB2AD]">{r.scope}</p>
                    <p className="text-sm text-[#E7EAE5]/90 leading-relaxed pt-2">{r.summary}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* AUDIT LOGS */}
          {activeTab === 'audit' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                    Immutable Audit Logs
                  </h1>
                  <p className="text-sm text-[#AAB2AD] mt-1">
                    Append-only security record. Entries cannot be modified or deleted.
                  </p>
                </div>
                <select
                  aria-label="Filter audit logs by category"
                  value={auditCategory}
                  onChange={(e) => setAuditCategory(e.target.value)}
                  className="bg-[#202725] border border-[#2E3834] text-sm text-[#E7EAE5] px-3 py-2"
                >
                  <option value="all">All categories</option>
                  <option value="auth">Authentication</option>
                  <option value="account">Accounts</option>
                  <option value="invitation">Invitations</option>
                  <option value="division">Divisions</option>
                  <option value="project">Projects</option>
                  <option value="task">Tasks</option>
                  <option value="role">Roles</option>
                  <option value="settings">Settings</option>
                </select>
              </div>

              <div className="overflow-x-auto border border-[#2E3834] bg-[#202725]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#2E3834] text-xs font-medium text-[#AAB2AD] bg-[#191F1D]">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2E3834] text-sm">
                    {filteredLogs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 px-4 text-center text-[#AAB2AD]">
                          No audit log entries recorded for this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-3 px-4 text-xs text-[#AAB2AD] tabular-nums whitespace-nowrap">
                            {formatTimestamp(log.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#B49A57] capitalize">
                            {log.category}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#AAB2AD]">
                            {log.actorEmail || log.actorUid}
                          </td>
                          <td className="py-3 px-4 text-sm text-[#E7EAE5]">{log.summary}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                  Account &amp; Organisation Settings
                </h1>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <section className="border border-[#2E3834] bg-[#202725] p-6">
                  <h2 className="font-display text-lg font-semibold text-[#E7EAE5] mb-4">
                    My Profile
                  </h2>
                  {profile && <div className="mb-5"><ProfileIdentityCard profile={profile} roleLabel="Super Admin" /></div>}
                  <form onSubmit={handleSaveMyProfile} className="space-y-4">
                    <div>
                      <label
                        htmlFor="admin-name"
                        className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
                      >
                        Display name
                      </label>
                      <input
                        id="admin-name"
                        type="text"
                        required
                        value={myDisplayName}
                        onChange={(e) => setMyDisplayName(e.target.value)}
                        className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="admin-gender" className="block text-xs font-medium text-[#E7EAE5] mb-1.5">Gender</label>
                        <select id="admin-gender" value={myGender} onChange={(event) => setMyGender(event.target.value as typeof myGender)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]">
                          <option value="">Select gender</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="admin-blood-group" className="block text-xs font-medium text-[#E7EAE5] mb-1.5">Blood group</label>
                        <select id="admin-blood-group" value={myBloodGroup} onChange={(event) => setMyBloodGroup(event.target.value as typeof myBloodGroup)} className="w-full px-3 py-2 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5]">
                          <option value="">Select blood group</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((group) => <option key={group} value={group}>{group}</option>)}
                        </select>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-[#AAB2AD]">
                        Email: <span className="text-[#E7EAE5]">{profile?.email}</span>
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="px-5 py-2.5 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244] disabled:opacity-60 cursor-pointer"
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </form>
                </section>

                <section className="border border-[#2E3834] bg-[#202725] p-6 space-y-4">
                  <h2 className="font-display text-lg font-semibold text-[#E7EAE5]">
                    System Defaults
                  </h2>
                  <dl className="space-y-3 text-sm divide-y divide-[#2E3834]">
                    <div className="pt-1 flex justify-between gap-4">
                      <dt className="text-[#AAB2AD]">Brand Name</dt>
                      <dd className="text-[#E7EAE5]">{orgSettings?.brandName || 'ProTechT'}</dd>
                    </div>
                    <div className="pt-3 flex justify-between gap-4">
                      <dt className="text-[#AAB2AD]">Max Upload Size</dt>
                      <dd className="text-[#E7EAE5] tabular-nums">
                        {Math.round((orgSettings?.maxUploadSizeBytes || 26214400) / (1024 * 1024))}{' '}
                        MB
                      </dd>
                    </div>
                    <div className="pt-3 flex justify-between gap-4">
                      <dt className="text-[#AAB2AD]">Cloud Storage</dt>
                      <dd className="text-[#B49A57]">Setup required</dd>
                    </div>
                    <div className="pt-3 flex justify-between gap-4">
                      <dt className="text-[#AAB2AD]">Allowed File Types</dt>
                      <dd className="text-[#E7EAE5] text-xs text-right">
                        {(orgSettings?.allowedMimeTypes?.length || 9)} MIME types configured
                      </dd>
                    </div>
                  </dl>
                </section>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
