import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

export function AuthPage({ mode, onNavigate }) {
  const { loginWithGoogle, loginWithEmail, registerWithEmail } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const handleGoogle = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await loginWithGoogle();
      onNavigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'signup') {
        await registerWithEmail(fullName, email, password);
        setNotice(
          'Account created. Please check your inbox and click the verification link before registering as a creator or uploading films.',
        );
      } else {
        await loginWithEmail(email, password);
        onNavigate('/');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/password sign-in is not yet enabled in the Firebase Console (Authentication → Sign-in method → Email/Password). Use Continue with Google below for instant access.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-md mx-auto px-6 py-16">
      <div className="bg-[#101014] border border-white/10 rounded-2xl p-8">
        <h1 className="text-2xl font-semibold text-[#F5F4F0] mb-2">
          {mode === 'login' ? 'Sign in to Tagline' : 'Create your Tagline account'}
        </h1>
        <p className="text-sm text-[#9F9EA8] mb-6">
          Stream regional cinema from Hazara and across Pakistan, or register as an independent
          filmmaker.
        </p>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleGoogle()}
          className="w-full py-3 px-4 rounded-xl bg-[#E5A93C] text-[#08080A] text-sm font-semibold hover:bg-[#F2BC57] transition-colors disabled:opacity-60 cursor-pointer mb-6"
        >
          Continue with Google
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs text-[#71717A]">or use email</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        {error && (
          <div className="mb-4 p-3.5 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-200 leading-relaxed">
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-4 p-3.5 rounded-xl bg-amber-950/40 border border-[#E5A93C]/40 text-xs text-[#F5F4F0] leading-relaxed">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-fullname" className="block text-xs text-[#A1A1AA] mb-1.5">
                Full name
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Bilal Khan"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs text-[#A1A1AA] mb-1.5">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="filmmaker@example.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs text-[#A1A1AA] mb-1.5">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#08080A] border border-white/10 text-sm text-[#F5F4F0] focus:outline-none focus:border-[#E5A93C]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-[#17171C] border border-white/15 text-sm font-medium text-[#F5F4F0] hover:border-[#E5A93C]/50 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In with Email'
                : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-white/8 text-center text-xs text-[#9F9EA8]">
          {mode === 'login' ? (
            <>
              New to Tagline?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/signup')}
                className="text-[#E5A93C] hover:underline font-medium cursor-pointer"
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="text-[#E5A93C] hover:underline font-medium cursor-pointer"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
