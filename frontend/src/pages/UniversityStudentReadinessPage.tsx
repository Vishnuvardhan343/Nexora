import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface ReadinessData {
  kpis: {
    average_readiness: number;
    students_assessed: number;
    at_risk_students: number;
    most_improved_department: string;
    weakest_skill_area: string;
  };
  departments: {
    id: number;
    name: string;
    code: string;
    student_count: number;
    average_student_readiness: number;
    average_curriculum_coverage: number;
  }[];
  trend_series: { month: string; readiness: number }[];
}

export const UniversityStudentReadinessPage: React.FC = () => {
  const [data, setData] = useState<ReadinessData | null>(null);
  const [deptFilter, setDeptFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const url =
        deptFilter === 'all'
          ? '/university/student-readiness'
          : `/university/student-readiness/departments/${deptFilter}`;
      const res = await api.get<ReadinessData>(url);
      setData(res.data);
    } catch {
      setError('Failed to load student readiness.');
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
          <h2 className="text-base font-bold text-[#0B1F3A]">Aggregate Student Readiness</h2>
          <p className="text-xs text-slate-500">
            Privacy-preserving cohort readiness metrics across departments and semesters.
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

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          { label: 'Average Readiness', value: `${data.kpis.average_readiness}%` },
          { label: 'Students Assessed', value: data.kpis.students_assessed },
          { label: 'At-Risk Flagged', value: data.kpis.at_risk_students },
          { label: 'Top Department', value: data.kpis.most_improved_department },
          { label: 'Weakest Skill Area', value: data.kpis.weakest_skill_area },
        ].map((k) => (
          <div key={k.label} className="card-surface p-4">
            <div className="text-xs font-semibold text-slate-500">{k.label}</div>
            <div className="text-lg font-extrabold text-[#0B1F3A] mt-1 truncate">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Readiness Trend Over Time</h3>
          <div className="h-60">
            {data.trend_series.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No completed student assessments recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.trend_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" />
                  <YAxis domain={[40, 100]} />
                  <Tooltip />
                  <Line type="monotone" dataKey="readiness" stroke="#0F766E" strokeWidth={3} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Department Readiness Comparison</h3>
          <div className="h-60">
            {data.departments.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No departments created yet. Create branches in the Departments page.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.departments}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="code" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Bar dataKey="average_student_readiness" fill="#1E3A8A" name="Readiness %" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
