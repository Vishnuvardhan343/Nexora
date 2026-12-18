import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

export const AdminProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/admin/profile').then((res) => {
      setProfile(res.data);
      setLoading(false);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.put('/admin/profile', {
      full_name: profile.full_name,
      phone: profile.phone,
      bio: profile.bio,
    });
    setProfile(res.data);
    setMsg('Admin profile updated.');
  };

  if (loading || !profile) return <LoadingSkeleton count={1} />;

  return (
    <form onSubmit={handleSave} className="max-w-2xl space-y-6">
      {msg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-[#0F766E] flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}
      <div className="card-surface p-6 space-y-4">
        <h2 className="text-base font-bold text-[#0B1F3A]">Administrator Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email (Read-only)</label>
            <input value={profile.email} disabled className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">College ID (Read-only)</label>
            <input value={profile.college_id} disabled className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Role (Read-only)</label>
            <input value={profile.role.toUpperCase()} disabled className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
            <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Bio</label>
            <textarea rows={3} value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        <button type="submit" className="px-6 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold inline-flex items-center gap-2">
          <Save className="h-4 w-4" /> Save Profile
        </button>
      </div>
    </form>
  );
};
