import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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

interface AlignmentData {
  summary: {
    fully_covered: number;
    partially_covered: number;
    missing: number;
    outdated: number;
  };
  departments: { id: number; name: string; code: string; average_curriculum_coverage: number }[];
  course_matrix: {
    course_id: number;
    course_title: string;
    domain: string;
    verified_skills: string[];
    unverified_skills: string[];
    coverage_pct: number;
  }[];
}

export const UniversityCurriculumAlignmentPage: React.FC = () => {
  const [data, setData] = useState<AlignmentData | null>(null);
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<AlignmentData>('/university/curriculum-alignment', {
        params: { department_id: deptFilter === 'all' ? undefined : Number(deptFilter) },
      });
      setData(res.data);
    } catch {
      setError('Failed to load curriculum alignment.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [deptFilter]);

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !data) return <ErrorState message={error || 'No data'} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B1F3A]">Institution-Wide Curriculum Alignment</h2>
          <p className="text-xs text-slate-500">
            Compares verified syllabus coverage against industry-required skill benchmarks.
          </p>
        </div>
        <select
          aria-label="Filter by department"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Departments</option>
          {data.departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-4 border-l-4 border-l-[#0F766E]">
          <div className="text-xs font-semibold text-slate-500">Fully Covered (Verified)</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1">{data.summary.fully_covered}</div>
        </div>
        <div className="card-surface p-4 border-l-4 border-l-[#1E3A8A]">
          <div className="text-xs font-semibold text-slate-500">Partially Covered</div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1">{data.summary.partially_covered}</div>
        </div>
        <div className="card-surface p-4 border-l-4 border-l-red-500">
          <div className="text-xs font-semibold text-slate-500">Missing Skills</div>
          <div className="text-2xl font-extrabold text-red-700 mt-1">{data.summary.missing}</div>
        </div>
        <div className="card-surface p-4 border-l-4 border-l-amber-500">
          <div className="text-xs font-semibold text-slate-500">Outdated Topics</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{data.summary.outdated}</div>
        </div>
      </div>

      {/* Department Comparison Chart */}
      <div className="card-surface p-6">
        <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Department Alignment Comparison</h3>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.departments}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="code" />
              <YAxis domain={[0, 100]} />
              <Tooltip />
              <Bar dataKey="average_curriculum_coverage" fill="#0F766E" name="Coverage %" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Course Matrix */}
      <div className="card-surface p-6 overflow-x-auto">
        <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Course-Level Coverage Matrix</h3>
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2.5 pr-3">Course</th>
              <th className="py-2.5 pr-3">Domain</th>
              <th className="py-2.5 pr-3">Verified Syllabus Skills</th>
              <th className="py-2.5 pr-3">Unverified / Pending</th>
              <th className="py-2.5 pr-3">Coverage</th>
              <th className="py-2.5 text-right">Oversight</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.course_matrix.map((c) => (
              <tr key={c.course_id} className="hover:bg-slate-50">
                <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{c.course_title}</td>
                <td className="py-3 pr-3 text-xs text-slate-600">{c.domain}</td>
                <td className="py-3 pr-3 text-xs text-[#0F766E] font-medium">
                  {c.verified_skills.join(', ') || '—'}
                </td>
                <td className="py-3 pr-3 text-xs text-amber-700">
                  {c.unverified_skills.join(', ') || '—'}
                </td>
                <td className="py-3 pr-3 font-bold text-[#0B1F3A]">{c.coverage_pct}%</td>
                <td className="py-3 text-right">
                  <Link
                    to="/university/gap-analysis"
                    className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                  >
                    View Gap Analysis
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
