import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { NexoraLogo } from '../components/NexoraLogo';
import { ROLE_HOME_ROUTES, useAuth } from '../hooks/useAuth';
import api from '../services/api';
import { User } from '../types';

export const SetupCredentialsPage: React.FC = () => {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState(user?.email || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!user.must_change_password) {
    return <Navigate to={ROLE_HOME_ROUTES[user.role] || '/'} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!currentPassword || !newPassword) {
      setError('Please enter your temporary password and choose a new password.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const payload: Record<string, string> = {
        current_password: currentPassword,
        new_password: newPassword,
      };
      if (user.role === 'university' && newEmail.trim() && newEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
        payload.new_email = newEmail.trim().toLowerCase();
      }
      const res = await api.post<User>('/auth/setup-credentials', payload);
      updateUser(res.data);
      navigate(ROLE_HOME_ROUTES[res.data.role] || '/', { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to update credentials. Please check your temporary password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4 py-8">
      <div className="max-w-md w-full card-surface p-8 shadow-md">
        <div className="flex flex-col items-center text-center mb-6">
          <NexoraLogo />
          <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-[#0F766E] text-xs font-semibold">
            <ShieldCheck className="h-3.5 w-3.5" />
            First-Login Security Setup
          </div>
          <h1 className="text-xl font-bold text-[#0B1F3A] mt-3">Set Your Login Credentials</h1>
          <p className="text-xs text-slate-600 mt-1">
            Welcome, <span className="font-semibold">{user.full_name}</span> ({user.role.toUpperCase()}). Please set a personal password before accessing your workspace.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {user.role === 'university' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Login Email (Optional — customize your login email)
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Temporary Password</label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter temporary password provided"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
            <div className="relative">
              <CheckCircle2 className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition disabled:opacity-60"
          >
            {loading ? 'Saving Credentials...' : 'Save & Continue'}
          </button>

          <button
            type="button"
            onClick={logout}
            className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
};
