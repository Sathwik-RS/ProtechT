import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { generateDocumentId } from '../lib/crypto';
import {
  BOOTSTRAP_SUPER_ADMIN_EMAIL,
  DEFAULT_ALLOWED_MIME_TYPES,
  MAX_UPLOAD_SIZE_DEFAULT_BYTES,
  normalizeEmail,
  sanitizeDisplayText,
  SYSTEM_ROLE_DEFINITIONS,
  SystemRole,
} from '../lib/domain';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';

export interface StaffProfile {
  uid: string;
  email: string;
  displayName: string;
  jobTitle?: string;
  photoURL?: string | null;
  gender?: 'female' | 'male' | 'non_binary' | 'other' | 'prefer_not_to_say' | null;
  bloodGroup?: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | null;
  systemRole: SystemRole;
  isActive: boolean;
  inviteId?: string;
  sessionRevokedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MembershipSummary {
  id: string;
  divisionId: string;
  role: 'division_admin' | 'project_manager' | 'employee';
  isActive: boolean;
}

export type AuthStatus =
  | 'loading'
  | 'signed_out'
  | 'no_access'
  | 'inactive'
  | 'unverified'
  | 'active';

interface ServerVerifyResult {
  valid: boolean;
  matchesBootstrapSecret: boolean;
}

interface AuthContextValue {
  authReady: boolean;
  authStatus: AuthStatus;
  firebaseUser: FirebaseUser | null;
  profile: StaffProfile | null;
  memberships: MembershipSummary[];
  membershipsReady: boolean;
  hasDivisionAdminRole: boolean;
  connectionState: 'checking' | 'connected' | 'offline' | 'error';
  serverVerified: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function verifyTokenWithServer(user: FirebaseUser): Promise<ServerVerifyResult> {
  try {
    const token = await user.getIdToken();
    const response = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    if (!response.ok) {
      return { valid: false, matchesBootstrapSecret: false };
    }
    const data = (await response.json()) as Partial<ServerVerifyResult>;
    return {
      valid: Boolean(data.valid),
      matchesBootstrapSecret: Boolean(data.matchesBootstrapSecret),
    };
  } catch {
    return { valid: false, matchesBootstrapSecret: false };
  }
}

async function bootstrapFirstSuperAdmin(user: FirebaseUser): Promise<void> {
  const displayName = sanitizeDisplayText(
    user.displayName || user.email?.split('@')[0] || 'Super Admin',
    120,
  );
  const email = normalizeEmail(user.email || '');
  const batch = writeBatch(db);

  const userRef = doc(db, 'users', user.uid);
  batch.set(userRef, {
    uid: user.uid,
    email,
    displayName,
    jobTitle: 'Super Admin',
    systemRole: 'super_admin',
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const role of SYSTEM_ROLE_DEFINITIONS) {
    batch.set(doc(db, 'roleDefinitions', role.key), {
      key: role.key,
      label: role.label,
      scope: role.scope,
      summary: role.summary,
      rank: role.rank,
    });
  }

  batch.set(doc(db, 'organisationSettings', 'default'), {
    brandName: 'ProTechT',
    contactEmail: '',
    maxUploadSizeBytes: MAX_UPLOAD_SIZE_DEFAULT_BYTES,
    allowedMimeTypes: DEFAULT_ALLOWED_MIME_TYPES,
    storageConfigured: false,
    emailSendingConfigured: false,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });

  const logId = generateDocumentId('log');
  batch.set(doc(db, 'auditLogs', logId), {
    category: 'account',
    action: 'BOOTSTRAP_SUPER_ADMIN',
    actorUid: user.uid,
    actorEmail: email,
    targetType: 'user',
    targetId: user.uid,
    summary: `Initialised first Super Admin account for ${email}.`,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [memberships, setMemberships] = useState<MembershipSummary[]>([]);
  const [membershipsReady, setMembershipsReady] = useState(false);
  const [serverVerified, setServerVerified] = useState(false);
  const [connectionState, setConnectionState] = useState<
    'checking' | 'connected' | 'offline' | 'error'
  >('checking');
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    let active = true;
    testConnection().then((state) => {
      if (active) setConnectionState(state);
    });
    return () => {
      active = false;
    };
  }, []);

  const syncUserRecord = useCallback(async (user: FirebaseUser) => {
    if (!user.emailVerified) {
      setProfile(null);
      setAuthStatus('unverified');
      setAuthReady(true);
      return;
    }

    const verifyResult = await verifyTokenWithServer(user);
    setServerVerified(verifyResult.valid);

    const userPath = `users/${user.uid}`;
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (!snap.exists()) {
        const isBootstrap =
          user.emailVerified &&
          normalizeEmail(user.email || '') === BOOTSTRAP_SUPER_ADMIN_EMAIL;

        if (isBootstrap) {
          await bootstrapFirstSuperAdmin(user);
          const created = await getDoc(doc(db, 'users', user.uid));
          if (created.exists()) {
            const data = created.data() as StaffProfile;
            setProfile(data);
            setAuthStatus(data.isActive ? 'active' : 'inactive');
            setAuthReady(true);
            return;
          }
        }

        setProfile(null);
        setAuthStatus('no_access');
        setAuthReady(true);
        return;
      }

      const data = snap.data() as StaffProfile;
      setProfile(data);
      setAuthStatus(data.isActive ? 'active' : 'inactive');
      setAuthReady(true);
    } catch (error) {
      // Do not break auth flow if rules deny an unprovisioned account.
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('permission')) {
        setProfile(null);
        setAuthStatus('no_access');
        setAuthReady(true);
        return;
      }
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setMemberships([]);
        setMembershipsReady(true);
        setServerVerified(false);
        setAuthStatus('signed_out');
        setAuthReady(true);
        return;
      }
      setMembershipsReady(false);
      setAuthStatus('loading');
      await syncUserRecord(user);
    });
    return unsubscribe;
  }, [syncUserRecord]);

  // Live listener keeps profile & active status synchronized immediately (e.g., deactivation cuts access).
  const isLiveEligible = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      authStatus !== 'no_access' &&
      authStatus !== 'loading',
  );
  const liveUid = firebaseUser?.uid;

  useEffect(() => {
    if (!isLiveEligible || !liveUid) {
      return;
    }
    const userDocRef = doc(db, 'users', liveUid);
    const unsubscribe = onSnapshot(
      userDocRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          setProfile(null);
          setAuthStatus('no_access');
          return;
        }
        const data = snapshot.data() as StaffProfile;
        setProfile(data);
        setAuthStatus(data.isActive ? 'active' : 'inactive');
      },
      (error) => {
        console.error('User profile listener interrupted:', error.message);
      },
    );
    return unsubscribe;
  }, [isLiveEligible, liveUid]);

  // Fetch active memberships for authenticated active staff
  useEffect(() => {
    if (!firebaseUser || authStatus !== 'active') {
      setMemberships([]);
      if (!firebaseUser || authStatus === 'inactive' || authStatus === 'no_access' || authStatus === 'unverified') {
        setMembershipsReady(true);
      }
      return;
    }
    setMembershipsReady(false);
    const q = query(
      collection(db, 'memberships'),
      where('userId', '==', firebaseUser.uid),
      limit(50),
    );
    const unsubscribe = onSnapshot(q, (snap) => {
        const rows: MembershipSummary[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            divisionId: String(data.divisionId || ''),
            role: data.role === 'division_admin'
              ? 'division_admin'
              : data.role === 'project_manager'
                ? 'project_manager'
                : 'employee',
            isActive: Boolean(data.isActive),
          };
        });
        setMemberships(rows);
        setMembershipsReady(true);
      }, () => {
        setMemberships([]);
        setMembershipsReady(true);
      });
    return unsubscribe;
  }, [firebaseUser, authStatus]);

  const logAuthEvent = useCallback(async (user: FirebaseUser, action: string, summary: string) => {
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (!snap.exists() || !snap.data().isActive) return;
      const logId = generateDocumentId('log');
      const batch = writeBatch(db);
      batch.set(doc(db, 'auditLogs', logId), {
        category: 'auth',
        action,
        actorUid: user.uid,
        actorEmail: normalizeEmail(user.email || ''),
        targetType: 'user',
        targetId: user.uid,
        summary: sanitizeDisplayText(summary, 500),
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch {
      // Login must not fail if audit write is rejected for unprovisioned account.
    }
  }, []);

  const loginWithGoogle = useCallback(async () => {
    const credential = await signInWithPopup(auth, googleProvider);
    await syncUserRecord(credential.user);
    await logAuthEvent(credential.user, 'SIGN_IN_GOOGLE', 'Signed in via Google Authentication.');
  }, [syncUserRecord, logAuthEvent]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const credential = await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
      await syncUserRecord(credential.user);
      await logAuthEvent(credential.user, 'SIGN_IN_EMAIL', 'Signed in via email and password.');
    },
    [syncUserRecord, logAuthEvent],
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, normalizeEmail(email));
  }, []);

  const logout = useCallback(async () => {
    const current = auth.currentUser;
    if (current) {
      await logAuthEvent(current, 'SIGN_OUT', 'Signed out of session.');
    }
    await signOut(auth);
    setProfile(null);
    setMemberships([]);
    setMembershipsReady(true);
    setServerVerified(false);
    setAuthStatus('signed_out');
  }, [logAuthEvent]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await syncUserRecord(auth.currentUser);
    }
  }, [syncUserRecord]);

  const hasDivisionAdminRole = useMemo(
    () => memberships.some((m) => m.isActive && m.role === 'division_admin'),
    [memberships],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      authReady,
      authStatus,
      firebaseUser,
      profile,
      memberships,
      membershipsReady,
      hasDivisionAdminRole,
      connectionState,
      serverVerified,
      loginWithGoogle,
      loginWithEmail,
      requestPasswordReset,
      logout,
      refreshProfile,
    }),
    [
      authReady,
      authStatus,
      firebaseUser,
      profile,
      memberships,
      membershipsReady,
      hasDivisionAdminRole,
      connectionState,
      serverVerified,
      loginWithGoogle,
      loginWithEmail,
      requestPasswordReset,
      logout,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
