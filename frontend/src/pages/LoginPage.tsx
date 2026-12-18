import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock, Mail, Shield } from 'lucide-react';
import { NexoraLogo } from '../components/NexoraLogo';
import { ROLE_HOME_ROUTES, useAuth } from '../hooks/useAuth';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const logoutReason = searchParams.get('reason');
  const reasonBanner =
    logoutReason === 'idle'
      ? 'You were signed out due to inactivity. Please sign in again.'
      : logoutReason === 'tabs_closed'
      ? 'Your session ended because all application tabs were closed. Please sign in again.'
      : logoutReason === 'expired'
      ? 'Your session has expired. Please sign in again.'
      : null;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Please enter your College Email or College ID and password.');
      return;
    }
    setLoading(true);
    try {
      const loggedUser = await login(identifier.trim(), password);
      if (loggedUser.must_change_password) {
        navigate('/setup-credentials', { replace: true });
      } else {
        navigate(ROLE_HOME_ROUTES[loggedUser.role] || '/student/dashboard', { replace: true });
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        (err?.code === 'ECONNABORTED' || !err?.response
          ? 'Unable to reach the NEXORA server (request timed out). Please try again.'
          : 'Invalid credentials. Please verify your College Email/ID and password.');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between px-4 py-8">
      <div className="max-w-md w-full mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B1F3A] mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to NEXORA Home
        </Link>

        <div className="card-surface p-8 shadow-md">
          <div className="flex flex-col items-center text-center mb-7">
            <NexoraLogo />
            <h1 className="text-2xl font-bold text-[#0B1F3A] mt-5">Sign in to NEXORA</h1>
            <p className="text-sm text-slate-600 mt-1">
              Access your institutional curriculum &amp; career workspace
            </p>
          </div>

          {reasonBanner && !error && (
            <div
              role="status"
              className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-sm text-amber-800"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{reasonBanner}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="identifier" className="block text-sm font-medium text-slate-700 mb-1.5">
                College Email or College ID
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. name@university.edu or Roll / Employee ID"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs font-semibold text-[#0F766E] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] focus:border-transparent"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  Signing in...
                </>
              ) : (
                'Login'
              )}
            </button>
          </form>

          <div className="mt-6 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-600">
            <Shield className="h-4 w-4 text-[#0F766E] shrink-0 mt-0.5" />
            <div>
              <span>
                Accounts are created by your college faculty. Contact your administrator if you need access.
              </span>
              <div className="mt-1.5">
                <Link to="/#contact" className="font-semibold text-[#0F766E] hover:underline">
                  Need account access or help? Contact Support →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer className="text-center text-xs text-slate-500 mt-8">
        NEXORA Phase 1 — Role-Based Institutional Authentication
      </footer>
    </div>
  );
};
