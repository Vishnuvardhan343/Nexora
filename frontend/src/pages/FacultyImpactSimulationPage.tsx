import React, { useEffect, useState } from 'react';
import { AlertCircle, GitBranch, Play } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface CourseItem {
  id: number;
  title: string;
}

interface SimResult {
  id: number;
  course_title?: string;
  change_type: string;
  change_description: string;
  before_coverage: { coverage_pct: number; covered_skills: string[]; student_readiness_est?: number };
  after_coverage: {
    coverage_pct: number;
    covered_skills: string[];
    improved_skills?: string[];
    student_readiness_est?: number;
    credits_impact?: string;
  };
  remaining_gaps: string[];
  note?: string;
}

export const FacultyImpactSimulationPage: React.FC = () => {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [courseId, setCourseId] = useState<number | ''>('');
  const [changeType, setChangeType] = useState('Add Lab');
  const [targetSkill, setTargetSkill] = useState('PyTorch');
  const [description, setDescription] = useState('Add 2-hour hands-on PyTorch Neural Network Lab in Unit 3');
  const [creditsImpact, setCreditsImpact] = useState('0 credits (within existing lab hours)');

  const [history, setHistory] = useState<SimResult[]>([]);
  const [activeSim, setActiveSim] = useState<SimResult | null>(null);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, sRes] = await Promise.all([
        api.get<CourseItem[]>('/faculty/courses'),
        api.get<SimResult[]>('/faculty/impact-simulations'),
      ]);
      setCourses(cRes.data);
      if (cRes.data.length > 0 && !courseId) setCourseId(cRes.data[0].id);
      setHistory(sRes.data);
      if (sRes.data.length > 0 && !activeSim) setActiveSim(sRes.data[0]);
    } catch {
      setError('Failed to load impact simulations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) return;
    setRunning(true);
    try {
      const res = await api.post<SimResult>('/faculty/impact-simulations', {
        course_id: courseId,
        change_type: changeType,
        change_description: description,
        target_skill: targetSkill,
        credits_impact: creditsImpact,
      });
      setActiveSim({ ...res.data, change_type: changeType, change_description: description });
      loadData();
    } catch {
      setError('Simulation failed.');
    } finally {
      setRunning(false);
    }
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  const chartData = activeSim
    ? [
        { stage: 'Before Change', coverage: activeSim.before_coverage.coverage_pct || 0 },
        { stage: 'Simulated After', coverage: activeSim.after_coverage.coverage_pct || 0 },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2.5 text-xs font-semibold text-amber-800">
        <AlertCircle className="h-4 w-4 shrink-0" />
        Simulation Mode Only: Results forecast curriculum impact and do not represent approved curriculum changes.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSimulate} className="lg:col-span-5 card-surface p-6 space-y-4">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-[#0F766E]" />
            <h2 className="text-base font-bold text-[#0B1F3A]">Configure Simulation</h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Course</label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Proposed Change Type</label>
            <select
              value={changeType}
              onChange={(e) => setChangeType(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="Add Theory">Add Theory Subject / Module</option>
              <option value="Add Lab">Add Lab</option>
              <option value="Update Existing Unit">Update Existing Unit</option>
              <option value="Remove Outdated Topic">Remove Outdated Topic</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Target Skill Improved</label>
            <input
              type="text"
              value={targetSkill}
              onChange={(e) => setTargetSkill(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Change Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Credits / Hours Impact</label>
            <input
              type="text"
              value={creditsImpact}
              onChange={(e) => setCreditsImpact(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={running}
            className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] inline-flex items-center justify-center gap-2"
          >
            <Play className="h-4 w-4" /> {running ? 'Simulating...' : 'Run & Save Simulation'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-6">
          {activeSim && (
            <div className="card-surface p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase text-[#0F766E]">Simulated Before vs After</span>
                  <h3 className="text-lg font-bold text-[#0B1F3A]">{activeSim.change_description}</h3>
                </div>
                <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                  Simulation Only
                </span>
              </div>

              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="stage" />
                    <YAxis domain={[0, 100]} />
                    <Tooltip />
                    <Bar dataKey="coverage" fill="#0F766E" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-teal-50 border border-teal-200">
                  <div className="font-bold text-[#0F766E] mb-1">Skills Covered After Change</div>
                  <p className="text-slate-800">
                    {(activeSim.after_coverage.covered_skills || []).join(', ') || '—'}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="font-bold text-amber-800 mb-1">Remaining Skill Gaps</div>
                  <p className="text-slate-800">{(activeSim.remaining_gaps || []).join(', ') || 'None'}</p>
                </div>
              </div>
            </div>
          )}

          <div className="card-surface p-6">
            <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">Saved Simulation History</h3>
            <div className="space-y-2">
              {history.map((h) => (
                <button
                  key={h.id}
                  onClick={() => setActiveSim(h)}
                  className="w-full text-left p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-[#0B1F3A] truncate pr-3">{h.change_description}</span>
                  <span className="font-bold text-[#0F766E] shrink-0">
                    {h.before_coverage.coverage_pct}% → {h.after_coverage.coverage_pct}%
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
