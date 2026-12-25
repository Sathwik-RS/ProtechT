import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, LogIn } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';
import { isValidEmailAddress } from '../lib/domain';

export function LoginPage() {
  const {
    authStatus,
    profile,
    loginWithGoogle,
    loginWithEmail,
    logout,
    connectionState,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Employee Login · ProTechT';
  }, []);

  useEffect(() => {
    if (authStatus === 'active' && profile) {
      const from = (location.state as { from?: string } | null)?.from;
      if (profile.systemRole === 'super_admin') {
        navigate(from && from.startsWith('/admin') ? from : '/admin', { replace: true });
      } else {
        navigate(
          from && !from.startsWith('/admin') ? from : '/employee/dashboard',
          { replace: true },
        );
      }
    }
  }, [authStatus, profile, navigate, location.state]);

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidEmailAddress(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password || password.length < 6) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('auth/operation-not-allowed')) {
        setError(
          'Email/password sign-in is not yet enabled in the Firebase console. Enable it under Authentication → Sign-in method, or use Google Sign-In.',
        );
      } else if (
        message.includes('auth/invalid-credential') ||
        message.includes('auth/wrong-password') ||
        message.includes('auth/user-not-found')
      ) {
        setError('Invalid email address or password.');
      } else if (message.includes('auth/too-many-requests')) {
        setError('Too many attempts. Please wait a moment and try again.');
      } else {
        setError('Unable to sign in right now. Verify your credentials and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('auth/popup-closed-by-user')) {
        setError('Sign-in window was closed before completion.');
      } else if (message.includes('auth/popup-blocked')) {
        setError('Sign-in popup was blocked by the browser. Allow popups for this site.');
      } else {
        setError('Google sign-in failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const showDeniedBanner =
    authStatus === 'no_access' || authStatus === 'inactive' || authStatus === 'unverified';

  return (
    <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex flex-col">
      <header className="border-b border-[#2E3834] px-6 h-16 flex items-center">
        <div className="max-w-6xl mx-auto w-full flex items-center justify-between">
          <Link to="/" aria-label="ProTechT Home">
            <BrandMark size="sm" />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#AAB2AD] hover:text-[#E7EAE5] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Home
          </Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <section
          aria-labelledby="login-heading"
          className="w-full max-w-md bg-[#202725] border border-[#2E3834] p-8"
        >
          <div className="mb-7">
            <p className="text-xs font-medium tracking-wide text-[#B49A57] mb-2">
              Internal Access
            </p>
            <h1
              id="login-heading"
              className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]"
            >
              Employee Login
            </h1>
            <p className="text-sm text-[#AAB2AD] mt-2 leading-relaxed">
              Access is restricted to invited and active ProTechT personnel. There is no public
              account registration.
            </p>
          </div>

          {connectionState === 'offline' && (
            <div
              role="alert"
              className="mb-5 p-3.5 bg-[#332419] border border-[#6E4F28] text-xs text-[#F3D7B3] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Database connection appears offline. Check Firebase configuration.</span>
            </div>
          )}

          {showDeniedBanner && (
            <div
              role="alert"
              className="mb-5 p-4 bg-[#2E1E1E] border border-[#693939] text-xs text-[#F2CCCC] space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  {authStatus === 'no_access' &&
                    'This signed-in account has no active ProTechT user record. Ask an administrator for an invitation.'}
                  {authStatus === 'inactive' &&
                    'This ProTechT account has been deactivated and cannot access internal systems.'}
                  {authStatus === 'unverified' &&
                    'Your email address must be verified before signing in.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="text-xs font-medium underline underline-offset-4 text-[#E7EAE5] hover:text-[#B49A57] cursor-pointer"
              >
                Sign out and switch account
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 bg-[#2E1E1E] border border-[#693939] text-xs text-[#F2CCCC] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleSignIn}
            className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-[#E7EAE5] hover:bg-white text-[#111614] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            Sign in with Google
          </button>

          <div className="my-6 flex items-center gap-3 text-xs text-[#AAB2AD]">
            <div className="flex-1 h-px bg-[#2E3834]" />
            <span>or sign in with email</span>
            <div className="flex-1 h-px bg-[#2E3834]" />
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
              >
                Work email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5] placeholder:text-[#6E7772] focus:border-[#B49A57] transition-colors"
                placeholder="name@organisation.com"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[#E7EAE5]"
                >
                  Password
                </label>
                <Link
                  to="/reset-password"
                  className="text-xs text-[#B49A57] hover:underline underline-offset-4"
                >
                  Reset password
                </Link>
              </div>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5] placeholder:text-[#6E7772] focus:border-[#B49A57] transition-colors"
                placeholder="Enter password"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-[#26372D] hover:bg-[#31473A] text-[#E7EAE5] text-sm font-medium border border-[#3B5244] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
