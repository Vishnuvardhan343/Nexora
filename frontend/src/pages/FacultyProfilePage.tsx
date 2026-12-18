import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Save } from 'lucide-react';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface FacultyProfileData {
  full_name: string;
  email: string;
  college_id: string;
  department: string;
  designation: string;
  phone: string;
  bio: string;
  college: string;
  assigned_courses: {
    course_id: number;
    title: string;
    section: string;
    academic_year: string;
    semester: number;
  }[];
}

export const FacultyProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<FacultyProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<FacultyProfileData>('/faculty/profile');
      setProfile(res.data);
    } catch {
      setError('Unable to load faculty profile.');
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
      const res = await api.put<FacultyProfileData>('/faculty/profile', {
        full_name: profile.full_name,
        designation: profile.designation,
        phone: profile.phone,
        bio: profile.bio,
        college: profile.college,
        department: profile.department,
      });
      setProfile(res.data);
      setMsg('Faculty profile updated and recorded in audit logs.');
    } catch {
      setError('Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error || !profile) return <ErrorState message={error || 'Not found'} onRetry={loadProfile} />;

  return (
    <form onSubmit={handleSave} className="max-w-4xl space-y-6">
      {msg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-[#0F766E] flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      <div className="card-surface p-6 space-y-4">
        <h2 className="text-base font-bold text-[#0B1F3A]">Faculty Identity &amp; Department</h2>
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
            <label className="block text-xs font-semibold text-slate-600 mb-1">College ID (Read-only)</label>
            <input
              type="text"
              value={profile.college_id}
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
            <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
            <input
              type="text"
              value={profile.department}
              onChange={(e) => setProfile({ ...profile, department: e.target.value })}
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

      {/* Assigned Courses (Read-only) */}
      <div className="card-surface p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#0F766E]" /> Assigned Courses
          </h3>
          <span className="text-xs text-slate-500">Managed by Institution Administrator</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {profile.assigned_courses.map((c) => (
            <div key={c.course_id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <p className="font-bold text-[#0B1F3A]">{c.title}</p>
              <p className="text-slate-500 mt-1">
                Section {c.section} • Semester {c.semester} • AY {c.academic_year}
              </p>
            </div>
          ))}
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
