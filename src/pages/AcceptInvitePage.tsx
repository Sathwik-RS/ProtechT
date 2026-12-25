import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, LogIn } from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithPopup,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';
import { generateDocumentId, sha256Hex } from '../lib/crypto';
import { isInvitationUsable, normalizeEmail, sanitizeDisplayText } from '../lib/domain';
import {
  auth,
  db,
  extractFirestoreErrorMessage,
  googleProvider,
} from '../lib/firebase';

interface InvitationRecord {
  email: string;
  displayName: string;
  systemRole: 'member';
  divisionRole: 'none' | 'division_admin' | 'employee';
  divisionIds: string[];
  tokenHash: string;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAt: Timestamp;
}

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { firebaseUser, refreshProfile, logout } = useAuth();

  const inviteId = (searchParams.get('id') || '').trim();
  const rawToken = (searchParams.get('token') || '').trim();

  const [inviteEmail, setInviteEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    document.title = 'Accept Invitation · ProTechT';
  }, []);

  const hasValidParams = Boolean(inviteId && rawToken && rawToken.length >= 32);

  const claimInviteForSignedInUser = async () => {
    const user = auth.currentUser;
    if (!user) {
      setError('Sign in with the invited email address first.');
      return;
    }
    if (!user.emailVerified) {
      setError(
        'Your email address is not yet verified. Check your inbox for the verification email, then try again.',
      );
      return;
    }

    setBusy(true);
    setError('');
    try {
      const inviteRef = doc(db, 'invitations', inviteId);
      const inviteSnap = await getDoc(inviteRef);
      if (!inviteSnap.exists()) {
        setError('Invitation not found or not accessible for this email address.');
        return;
      }

      const invite = inviteSnap.data() as InvitationRecord;
      const computedHash = await sha256Hex(rawToken);
      if (computedHash !== invite.tokenHash) {
        setError('Invitation link token is invalid.');
        return;
      }

      const usability = isInvitationUsable({
        status: invite.status,
        expiresAtMs: invite.expiresAt.toMillis(),
        nowMs: Date.now(),
        invitedEmail: invite.email,
        signedInEmail: user.email || '',
        emailVerified: user.emailVerified,
      });

      if (!usability.usable) {
        setError(usability.reason || 'This invitation cannot be accepted.');
        return;
      }

      const batch = writeBatch(db);
      const userRef = doc(db, 'users', user.uid);
      batch.set(userRef, {
        uid: user.uid,
        email: normalizeEmail(user.email || invite.email),
        displayName: sanitizeDisplayText(invite.displayName || user.displayName || 'Staff Member', 120),
        jobTitle: '',
        systemRole: 'member',
        isActive: true,
        inviteId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(inviteRef, {
        status: 'accepted',
        acceptedBy: user.uid,
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'auditLogs', generateDocumentId('log')), {
        category: 'invitation',
        action: 'INVITATION_ACCEPTED',
        actorUid: user.uid,
        actorEmail: normalizeEmail(user.email || ''),
        targetType: 'invitation',
        targetId: inviteId,
        summary: `Accepted invitation and activated account for ${normalizeEmail(user.email || '')}.`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      await refreshProfile();
      setAccepted(true);
      setTimeout(() => navigate('/employee/dashboard', { replace: true }), 1000);
    } catch (err) {
      setError(extractFirestoreErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleAccept = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
      await claimInviteForSignedInUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      setBusy(false);
    }
  };

  const handlePasswordSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const normalized = normalizeEmail(inviteEmail);
    if (!normalized || !normalized.includes('@')) {
      setError('Enter the exact email address your invitation was sent to.');
      return;
    }
    if (!password || password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }

    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, normalized, password);
      await sendEmailVerification(cred.user);
      setInfo(
        'Verification email sent. Open the link in your inbox, refresh this page, and select "Complete Activation".',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('auth/operation-not-allowed')) {
        setError(
          'Email/password sign-in is not yet enabled in Firebase Authentication. Use Google Sign-In instead.',
        );
      } else {
        setError(msg || 'Could not create password credentials.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex flex-col">
      <header className="border-b border-[#2E3834] px-6 h-16 flex items-center">
        <div className="max-w-6xl mx-auto w-full flex items-center justify-between">
          <Link to="/" aria-label="ProTechT Home">
            <BrandMark size="sm" />
          </Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <section className="w-full max-w-md bg-[#202725] border border-[#2E3834] p-8">
          <p className="text-xs font-medium tracking-[0.12em] uppercase text-[#B49A57] mb-2">
            Invitation Onboarding
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5] mb-3">
            Accept Invitation
          </h1>

          {!hasValidParams ? (
            <div className="space-y-4">
              <p className="text-sm text-[#AAB2AD] leading-relaxed">
                This invitation link is incomplete or missing its security token. Request a new
                invitation link from your administrator.
              </p>
              <Link
                to="/login"
                className="inline-flex items-center px-5 py-2.5 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244]"
              >
                Go to Login
              </Link>
            </div>
          ) : accepted ? (
            <div className="p-4 bg-[#1C2A21] border border-[#3B5244] text-sm text-[#D3E5D9] flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Account activated. Redirecting to your dashboard...</span>
            </div>
          ) : (
            <div className="space-y-5">
              <p className="text-sm text-[#AAB2AD] leading-relaxed">
                Sign in with the exact verified email address this invitation was issued to.
              </p>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 bg-[#2E1E1E] border border-[#693939] text-xs text-[#F2CCCC] flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {info && (
                <div
                  role="status"
                  className="p-3.5 bg-[#1C2A21] border border-[#3B5244] text-xs text-[#D3E5D9]"
                >
                  {info}
                </div>
              )}

              {firebaseUser ? (
                <div className="space-y-3">
                  <div className="p-3.5 bg-[#111614] border border-[#2E3834] text-xs text-[#AAB2AD]">
                    Signed in as{' '}
                    <span className="text-[#E7EAE5] font-medium">{firebaseUser.email}</span>
                    {!firebaseUser.emailVerified && ' (Unverified)'}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void claimInviteForSignedInUser()}
                    className="w-full py-3 px-4 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244] disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? 'Activating account...' : 'Complete Activation'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="w-full py-2.5 px-4 bg-transparent hover:bg-[#2A3330] text-xs font-medium text-[#AAB2AD] border border-[#2E3834] cursor-pointer"
                  >
                    Switch Account
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogleAccept()}
                    className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-[#E7EAE5] hover:bg-white text-[#111614] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                    Continue with Google
                  </button>

                  <div className="flex items-center gap-3 text-xs text-[#AAB2AD]">
                    <div className="flex-1 h-px bg-[#2E3834]" />
                    <span>or set password for invite email</span>
                    <div className="flex-1 h-px bg-[#2E3834]" />
                  </div>

                  <form onSubmit={handlePasswordSetup} className="space-y-3">
                    <div>
                      <label
                        htmlFor="invite-email"
                        className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
                      >
                        Invited email address
                      </label>
                      <input
                        id="invite-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="person@example.com"
                        className="w-full px-3.5 py-2.5 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5] placeholder:text-[#6E7772] focus:border-[#B49A57]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="invite-password"
                        className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
                      >
                        New password (min 8 characters)
                      </label>
                      <input
                        id="invite-password"
                        type="password"
                        minLength={8}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5] focus:border-[#B49A57]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2.5 px-4 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244] disabled:opacity-60 cursor-pointer"
                    >
                      Create Password Credentials
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
