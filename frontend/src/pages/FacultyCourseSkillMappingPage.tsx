import React, { useEffect, useState } from 'react';
import { Check, Plus, Trash2, XCircle } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface MappingRow {
  id: number;
  course_id: number;
  course_title: string;
  unit_or_topic: string;
  skill_name: string;
  skill_category: string;
  mapping_source: string;
  confidence_score: number;
  verification_status: string;
  updated_at: string;
}

interface CourseItem {
  id: number;
  title: string;
}

export const FacultyCourseSkillMappingPage: React.FC = () => {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  const [courseFilter, setCourseFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [newCourseId, setNewCourseId] = useState<number | ''>('');
  const [newTopic, setNewTopic] = useState('');
  const [newSkill, setNewSkill] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, mRes] = await Promise.all([
        api.get<CourseItem[]>('/faculty/courses'),
        api.get<MappingRow[]>('/faculty/course-skill-mappings', {
          params: {
            course_id: courseFilter === 'all' ? undefined : courseFilter,
            verification_status: statusFilter,
          },
        }),
      ]);
      setCourses(cRes.data);
      if (cRes.data.length > 0 && !newCourseId) setNewCourseId(cRes.data[0].id);
      setMappings(mRes.data);
    } catch {
      setError('Failed to load course–skill mappings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [courseFilter, statusFilter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseId || !newTopic.trim() || !newSkill.trim()) return;
    await api.post('/faculty/course-skill-mappings', {
      course_id: newCourseId,
      unit_or_topic: newTopic.trim(),
      skill_name: newSkill.trim(),
      skill_category: 'Technical',
    });
    setNewTopic('');
    setNewSkill('');
    loadData();
  };

  const handleVerify = async (id: number) => {
    await api.post(`/faculty/course-skill-mappings/${id}/verify`);
    loadData();
  };

  const handleMarkIncorrect = async (id: number) => {
    await api.patch(`/faculty/course-skill-mappings/${id}`, { verification_status: 'Incorrect' });
    loadData();
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Remove this course–skill mapping?')) return;
    await api.delete(`/faculty/course-skill-mappings/${id}`);
    loadData();
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      {/* Add Mapping */}
      <form onSubmit={handleAdd} className="card-surface p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Course</label>
          <select
            value={newCourseId}
            onChange={(e) => setNewCourseId(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title.split(':')[0]}</option>
            ))}
          </select>
        </div>
        <div className="md:col-span-4">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Unit or Topic</label>
          <input
            type="text"
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            placeholder="e.g. Unit 3: Neural Foundations"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Mapped Skill</label>
          <input
            type="text"
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            placeholder="e.g. PyTorch"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            className="w-full py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] inline-flex items-center justify-center gap-1"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>
      </form>

      {/* Filters */}
      <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <select
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Assigned Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>

          <select
            aria-label="Filter by verification status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Verification Statuses</option>
            <option value="Verified">Verified</option>
            <option value="Unverified">Unverified (AI Suggested)</option>
            <option value="Incorrect">Incorrect</option>
          </select>
        </div>
        <span className="text-xs text-slate-500">
          AI-generated mappings remain marked <strong>Unverified</strong> until confirmed by faculty.
        </span>
      </div>

      {/* Table */}
      <div className="card-surface p-6 overflow-x-auto">
        {mappings.length === 0 ? (
          <EmptyState title="No mappings found" description="Add a unit-to-skill mapping above." />
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 pr-3">Course</th>
                <th className="py-2.5 pr-3">Unit / Topic</th>
                <th className="py-2.5 pr-3">Skill</th>
                <th className="py-2.5 pr-3">Source</th>
                <th className="py-2.5 pr-3">Confidence</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {mappings.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 text-xs font-semibold text-[#1E3A8A]">
                    {m.course_title.split(':')[0]}
                  </td>
                  <td className="py-3 pr-3 font-medium text-[#0B1F3A]">{m.unit_or_topic}</td>
                  <td className="py-3 pr-3 font-semibold text-slate-800">{m.skill_name}</td>
                  <td className="py-3 pr-3 text-xs text-slate-500">{m.mapping_source}</td>
                  <td className="py-3 pr-3 text-xs font-semibold">{Math.round(m.confidence_score * 100)}%</td>
                  <td className="py-3 pr-3"><StatusBadge status={m.verification_status} /></td>
                  <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                    {m.verification_status !== 'Verified' && (
                      <button
                        onClick={() => handleVerify(m.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F766E] text-white text-xs font-semibold"
                        title="Verify mapping"
                      >
                        <Check className="h-3.5 w-3.5" /> Verify
                      </button>
                    )}
                    {m.verification_status !== 'Incorrect' && (
                      <button
                        onClick={() => handleMarkIncorrect(m.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 text-xs text-amber-700 hover:bg-amber-50"
                        title="Mark incorrect"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(m.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 text-xs text-red-600 hover:bg-red-50"
                      title="Delete mapping"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
