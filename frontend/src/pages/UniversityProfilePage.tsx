import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface UniProfile {
  full_name: string;
  email: string;
  college_id: string;
  role: string;
  institution: string;
  designation: string;
  office: string;
  phone: string;
  bio: string;
}

export const UniversityProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<UniProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<UniProfile>('/university/profile');
      setProfile(res.data);
    } catch {
      setError('Unable to load university profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await api.put<UniProfile>('/university/profile', {
        full_name: profile.full_name,
        designation: profile.designation,
        office: profile.office,
        phone: profile.phone,
        bio: profile.bio,
      });
      setProfile(res.data);
      setMsg('University leadership profile saved.');
    } catch {
      setError('Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error || !profile) return <ErrorState message={error || 'Not found'} onRetry={loadProfile} />;

  return (
    <form onSubmit={handleSave} className="max-w-3xl space-y-6">
      {msg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-[#0F766E] flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      <div className="card-surface p-6 space-y-4">
        <h2 className="text-base font-bold text-[#0B1F3A]">University Leadership Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              value={profile.full_name}
              onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email (Read-only)</label>
            <input
              type="email"
              value={profile.email}
              disabled
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Institution (Read-only)</label>
            <input
              type="text"
              value={profile.institution}
              disabled
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Role (Read-only)</label>
            <input
              type="text"
              value={profile.role.toUpperCase()}
              disabled
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Designation</label>
            <input
              type="text"
              value={profile.designation}
              onChange={(e) => setProfile({ ...profile, designation: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Office / Department</label>
            <input
              type="text"
              value={profile.office}
              onChange={(e) => setProfile({ ...profile, office: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
            <input
              type="text"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">College ID</label>
            <input
              type="text"
              value={profile.college_id}
              disabled
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Biography</label>
          <textarea
            rows={3}
            value={profile.bio}
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-teal-700 inline-flex items-center gap-2"
        >
          <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
};
