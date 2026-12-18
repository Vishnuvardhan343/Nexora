import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { NexoraLogo } from '../components/NexoraLogo';
import api from '../services/api';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter your registered email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post<{ message: string }>('/auth/forgot-password', {
        email: email.trim().toLowerCase(),
      });
      setSuccessMsg(res.data.message);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to send reset email. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center px-4 py-8">
      <div className="max-w-md w-full mx-auto">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B1F3A] mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Sign In
        </Link>

        <div className="card-surface p-8 shadow-md">
          <div className="flex flex-col items-center text-center mb-6">
            <NexoraLogo />
            <h1 className="text-2xl font-bold text-[#0B1F3A] mt-5">Forgot Password</h1>
            <p className="text-sm text-slate-600 mt-1">
              Enter your registered email to receive a password reset link.
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3.5 rounded-xl bg-teal-50 border border-teal-200 flex items-start gap-2.5 text-sm text-[#0F766E]">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                Registered Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@institution.edu"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition disabled:opacity-60"
            >
              {loading ? 'Sending Reset Link...' : 'Send Reset Link'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
            Lost access to your institutional email?{' '}
            <Link to="/#contact" className="font-semibold text-[#0F766E] hover:underline">
              Contact NEXORA Support →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
