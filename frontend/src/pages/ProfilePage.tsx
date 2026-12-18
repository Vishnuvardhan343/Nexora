import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Save } from 'lucide-react';
import api from '../services/api';
import { StudentProfile, StudentSkillItem } from '../types';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';

export const ProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [newSkill, setNewSkill] = useState('');
  const [newProficiency, setNewProficiency] = useState(70);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<StudentProfile>('/student/profile');
      setProfile(res.data);
    } catch {
      setError('Unable to load student profile.');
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
    setSavedMsg(null);
    try {
      const res = await api.put<StudentProfile>('/student/profile', {
        full_name: profile.full_name,
        phone: profile.phone,
        college: profile.college,
        degree: profile.degree,
        branch: profile.branch,
        semester: Number(profile.semester),
        graduation_year: Number(profile.graduation_year),
        target_role: profile.target_role,
        bio: profile.bio,
        skills: profile.skills,
      });
      setProfile(res.data);
      setSavedMsg('Profile updated successfully!');
    } catch {
      setError('Failed to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const addSkill = () => {
    if (!profile || !newSkill.trim()) return;
    const exists = profile.skills.some(
      (s) => s.skill_name.toLowerCase() === newSkill.trim().toLowerCase()
    );
    if (exists) return;
    const item: StudentSkillItem = {
      skill_name: newSkill.trim(),
      category: 'Technical',
      proficiency: newProficiency,
      source: 'self_declared',
    };
    setProfile({ ...profile, skills: [...profile.skills, item] });
    setNewSkill('');
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error && !profile) return <ErrorState message={error} onRetry={loadProfile} />;
  if (!profile) return null;

  return (
    <form onSubmit={handleSave} className="max-w-4xl space-y-6">
      {/* Completeness Banner */}
      <div className="card-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=160&q=80"
            alt={profile.full_name}
            className="h-14 w-14 rounded-full object-cover border border-slate-200"
          />
          <div>
            <h2 className="text-lg font-bold text-[#0B1F3A]">{profile.full_name}</h2>
            <p className="text-xs text-slate-500">
              {profile.email} • College ID: {profile.college_id}
            </p>
          </div>
        </div>
        <div className="w-full sm:w-56">
          <div className="flex justify-between text-xs font-semibold mb-1">
            <span className="text-slate-600">Profile Completeness</span>
            <span className="text-[#0F766E]">{profile.profile_completeness}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0F766E]"
              style={{ width: `${profile.profile_completeness}%` }}
            />
          </div>
        </div>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-[#0F766E] flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4" /> {savedMsg}
        </div>
      )}

      {/* Academic & Contact Details */}
      <div className="card-surface p-6 space-y-4">
        <h3 className="text-base font-bold text-[#0B1F3A]">Academic &amp; Personal Details</h3>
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
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
            <input
              type="text"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">College</label>
            <input
              type="text"
              value={profile.college}
              onChange={(e) => setProfile({ ...profile, college: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Degree</label>
            <input
              type="text"
              value={profile.degree}
              onChange={(e) => setProfile({ ...profile, degree: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Branch / Department</label>
            <input
              type="text"
              value={profile.branch}
              onChange={(e) => setProfile({ ...profile, branch: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Target Role</label>
            <select
              value={profile.target_role}
              onChange={(e) => setProfile({ ...profile, target_role: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="AI/ML Engineer">AI/ML Engineer</option>
              <option value="Full Stack Developer">Full Stack Developer</option>
              <option value="Data Scientist">Data Scientist</option>
              <option value="Cloud Engineer">Cloud Engineer</option>
              <option value="Cybersecurity Analyst">Cybersecurity Analyst</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Semester</label>
            <input
              type="number"
              min={1}
              max={12}
              value={profile.semester}
              onChange={(e) => setProfile({ ...profile, semester: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Graduation Year</label>
            <input
              type="number"
              min={2024}
              max={2035}
              value={profile.graduation_year}
              onChange={(e) => setProfile({ ...profile, graduation_year: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Bio</label>
          <textarea
            rows={3}
            value={profile.bio}
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
      </div>

      {/* Skills */}
      <div className="card-surface p-6 space-y-4">
        <h3 className="text-base font-bold text-[#0B1F3A]">Verified &amp; Declared Skills</h3>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Add skill (e.g. Docker)"
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            type="number"
            min={10}
            max={100}
            value={newProficiency}
            onChange={(e) => setNewProficiency(Number(e.target.value))}
            className="w-24 px-3 py-2 rounded-xl border border-slate-300 text-sm"
            title="Proficiency %"
          />
          <button
            type="button"
            onClick={addSkill}
            className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold inline-flex items-center gap-1"
          >
            <Plus className="h-4 w-4" /> Add Skill
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {profile.skills.map((s) => (
            <span
              key={s.skill_name}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
            >
              {s.skill_name} ({s.proficiency}%)
              <button
                type="button"
                onClick={() =>
                  setProfile({
                    ...profile,
                    skills: profile.skills.filter((item) => item.skill_name !== s.skill_name),
                  })
                }
                className="text-slate-400 hover:text-red-600"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-3 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-teal-700 transition inline-flex items-center gap-2"
        >
          <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
};
