import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';
import { isValidEmailAddress } from '../lib/domain';

export function ResetPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    document.title = 'Password Reset · ProTechT';
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSent(false);
    if (!isValidEmailAddress(email)) {
      setError('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch {
      // Avoid enumerating whether an account exists.
      setSent(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex flex-col">
      <header className="border-b border-[#2E3834] px-6 h-16 flex items-center">
        <div className="max-w-6xl mx-auto w-full flex items-center justify-between">
          <Link to="/" aria-label="ProTechT Home">
            <BrandMark size="sm" />
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#AAB2AD] hover:text-[#E7EAE5] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Login
          </Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <section
          aria-labelledby="reset-heading"
          className="w-full max-w-md bg-[#202725] border border-[#2E3834] p-8"
        >
          <h1
            id="reset-heading"
            className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5] mb-2"
          >
            Password Reset
          </h1>
          <p className="text-sm text-[#AAB2AD] leading-relaxed mb-6">
            Enter your ProTechT work email. If an email/password account exists, Firebase
            Authentication will send a reset link.
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3.5 bg-[#2E1E1E] border border-[#693939] text-xs text-[#F2CCCC] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {sent && (
            <div
              role="status"
              className="mb-4 p-3.5 bg-[#1C2A21] border border-[#3B5244] text-xs text-[#D3E5D9] flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                If an email/password account is registered for that address, a password reset
                email has been dispatched.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="reset-email"
                className="block text-xs font-medium text-[#E7EAE5] mb-1.5"
              >
                Work email
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#111614] border border-[#2E3834] text-sm text-[#E7EAE5] placeholder:text-[#6E7772] focus:border-[#B49A57] transition-colors"
                placeholder="name@organisation.com"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-[#26372D] hover:bg-[#31473A] text-[#E7EAE5] text-sm font-medium border border-[#3B5244] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Sending link...' : 'Send Reset Link'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
