import React, { useEffect, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface CourseItem {
  id: number;
  title: string;
}

interface PerfOverview {
  kpis: {
    enrolled_students: number;
    assessed_students: number;
    average_score: number;
    pass_rate: number;
    at_risk_students: number;
    top_weak_skill: string;
  };
  insight_summary: string;
  students: {
    student_id: number;
    student_name: string;
    college_id: string;
    course_id: number;
    course_title: string;
    average_score: number;
    pass_status: string;
    weakest_skill: string;
    last_assessed_at: string;
  }[];
  interventions: {
    id: number;
    student_name: string;
    course_title: string;
    skill_name: string;
    intervention_type: string;
    notes: string;
    status: string;
    due_date?: string | null;
  }[];
}

export const FacultyPerformancePage: React.FC = () => {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [courseFilter, setCourseFilter] = useState<number | 'all'>('all');
  const [data, setData] = useState<PerfOverview | null>(null);
  const [skillsChart, setSkillsChart] = useState<{ skill: string; average: number }[]>([]);
  const [questions, setQuestions] = useState<{ concept: string; skill_tag: string; miss_rate: number; difficulty: string }[]>([]);

  // Intervention Modal
  const [modalStudent, setModalStudent] = useState<{ student_id: number; course_id: number; name: string; skill: string } | null>(null);
  const [ivType, setIvType] = useState('Remedial Lab Session');
  const [ivNotes, setIvNotes] = useState('');
  const [ivDue, setIvDue] = useState('2026-12-28');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, pRes, sRes, qRes] = await Promise.all([
        api.get<CourseItem[]>('/faculty/courses'),
        api.get<PerfOverview>('/faculty/performance/overview', {
          params: { course_id: courseFilter === 'all' ? undefined : courseFilter },
        }),
        api.get<{ skill: string; average: number }[]>('/faculty/performance/skills'),
        api.get<{ concept: string; skill_tag: string; miss_rate: number; difficulty: string }[]>('/faculty/performance/questions'),
      ]);
      setCourses(cRes.data);
      setData(pRes.data);
      setSkillsChart(sRes.data);
      setQuestions(qRes.data);
    } catch {
      setError('Failed to load student performance data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [courseFilter]);

  const handleCreateIntervention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalStudent) return;
    await api.post('/faculty/interventions', {
      student_id: modalStudent.student_id,
      course_id: modalStudent.course_id,
      skill_name: modalStudent.skill,
      intervention_type: ivType,
      notes: ivNotes,
      due_date: ivDue,
    });
    setModalStudent(null);
    setIvNotes('');
    loadData();
  };

  const handleUpdateInterventionStatus = async (id: number, status: string) => {
    await api.patch(`/faculty/interventions/${id}`, { status });
    loadData();
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !data) return <ErrorState message={error || 'No data'} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-sm text-[#0B1F3A]">
          <Sparkles className="h-4 w-4 text-[#0F766E]" />
          <span className="font-medium">{data.insight_summary}</span>
        </div>
        <select
          aria-label="Course filter"
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Assigned Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Enrolled', value: data.kpis.enrolled_students },
          { label: 'Assessed', value: data.kpis.assessed_students },
          { label: 'Avg Score', value: `${data.kpis.average_score}%` },
          { label: 'Pass Rate', value: `${data.kpis.pass_rate}%` },
          { label: 'At-Risk', value: data.kpis.at_risk_students },
          { label: 'Top Gap', value: data.kpis.top_weak_skill },
        ].map((k) => (
          <div key={k.label} className="card-surface p-4">
            <div className="text-xs font-semibold text-slate-500">{k.label}</div>
            <div className="text-xl font-extrabold text-[#0B1F3A] mt-1 truncate">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Charts & Difficult Concepts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Skill-Wise Cohort Performance</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={skillsChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="skill" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Bar dataKey="average" fill="#1E3A8A" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-3">Most-Missed Concepts</h3>
          <div className="space-y-3">
            {questions.map((q) => (
              <div key={q.concept} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div className="flex justify-between font-bold text-[#0B1F3A]">
                  <span>{q.concept}</span>
                  <span className="text-red-600">{q.miss_rate}% missed</span>
                </div>
                <p className="text-slate-500 mt-1">Skill Tag: {q.skill_tag} • Difficulty: {q.difficulty}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Student Performance & At-Risk Table */}
      <div className="card-surface p-6 overflow-x-auto">
        <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Authorized Cohort Performance</h3>
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2.5 pr-3">Student</th>
              <th className="py-2.5 pr-3">Course</th>
              <th className="py-2.5 pr-3">Avg Score</th>
              <th className="py-2.5 pr-3">Weakest Skill</th>
              <th className="py-2.5 pr-3">Status</th>
              <th className="py-2.5 text-right">Intervention</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.students.map((s, idx) => (
              <tr key={`${s.student_id}-${s.course_id}-${idx}`} className="hover:bg-slate-50">
                <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">
                  {s.student_name} <span className="text-xs text-slate-400">({s.college_id})</span>
                </td>
                <td className="py-3 pr-3 text-xs text-slate-600">{s.course_title.split(':')[0]}</td>
                <td className="py-3 pr-3 font-bold">{s.average_score}%</td>
                <td className="py-3 pr-3 text-xs font-medium text-amber-700">{s.weakest_skill}</td>
                <td className="py-3 pr-3">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      s.pass_status === 'At Risk'
                        ? 'bg-red-50 text-red-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {s.pass_status}
                  </span>
                </td>
                <td className="py-3 text-right">
                  <button
                    onClick={() =>
                      setModalStudent({
                        student_id: s.student_id,
                        course_id: s.course_id,
                        name: s.student_name,
                        skill: s.weakest_skill,
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" /> Intervene
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Interventions Table */}
      <div className="card-surface p-6 overflow-x-auto">
        <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Faculty Interventions</h3>
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2.5 pr-3">Student</th>
              <th className="py-2.5 pr-3">Type</th>
              <th className="py-2.5 pr-3">Notes</th>
              <th className="py-2.5 pr-3">Due</th>
              <th className="py-2.5 pr-3">Status</th>
              <th className="py-2.5 text-right">Update</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.interventions.map((iv) => (
              <tr key={iv.id}>
                <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{iv.student_name}</td>
                <td className="py-3 pr-3 text-xs font-medium text-[#1E3A8A]">{iv.intervention_type}</td>
                <td className="py-3 pr-3 text-xs text-slate-600 max-w-xs">{iv.notes}</td>
                <td className="py-3 pr-3 text-xs text-slate-500">{iv.due_date || '—'}</td>
                <td className="py-3 pr-3"><StatusBadge status={iv.status} /></td>
                <td className="py-3 text-right">
                  <select
                    aria-label="Update intervention status"
                    value={iv.status}
                    onChange={(e) => handleUpdateInterventionStatus(iv.id, e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Dismissed">Dismissed</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create Intervention Modal */}
      {modalStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateIntervention} className="card-surface p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Create Intervention for {modalStudent.name}</h3>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Intervention Type</label>
              <input
                type="text"
                value={ivType}
                onChange={(e) => setIvType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
              <textarea
                rows={3}
                value={ivNotes}
                onChange={(e) => setIvNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Due Date</label>
              <input
                type="date"
                value={ivDue}
                onChange={(e) => setIvDue(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalStudent(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">
                Save Intervention
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
