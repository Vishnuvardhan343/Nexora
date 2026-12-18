import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileBarChart2,
  GitCompare,
  GraduationCap,
  Layers,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SeverityBadge, StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface UniDashboardData {
  user_name: string;
  institution: string;
  designation: string;
  insights: string[];
  kpis: {
    total_departments: number;
    total_programs: number;
    total_courses: number;
    total_faculty: number;
    total_students: number;
    pending_approvals: number;
    high_priority_gaps: number;
    average_student_readiness: number;
  };
  pending_approvals: {
    id: number;
    title: string;
    course: string;
    department: string;
    faculty: string;
    priority: string;
    status: string;
    submitted_date: string;
  }[];
  department_alignment_chart: { department: string; coverage: number; readiness: number }[];
  top_gaps_chart: { skill: string; count: number }[];
  readiness_snapshot: { average_readiness: number; at_risk_count: number };
  recent_decisions: { id: number; action: string; entity_type: string; created_at: string }[];
}

export const UniversityOverviewPage: React.FC = () => {
  const [data, setData] = useState<UniDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<UniDashboardData>('/university/dashboard');
      setData(res.data);
    } catch {
      setError('Unable to load University Overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !data) return <ErrorState message={error || 'No data'} onRetry={loadOverview} />;

  const kpis = [
    { label: 'Departments', value: data.kpis.total_departments, icon: Building2 },
    { label: 'Programs', value: data.kpis.total_programs, icon: Layers },
    { label: 'Total Courses', value: data.kpis.total_courses, icon: BookOpen },
    { label: 'Faculty', value: data.kpis.total_faculty, icon: Users },
    { label: 'Students', value: data.kpis.total_students, icon: GraduationCap },
    { label: 'Pending Approvals', value: data.kpis.pending_approvals, icon: CheckSquare },
    { label: 'High-Priority Gaps', value: data.kpis.high_priority_gaps, icon: AlertTriangle },
    { label: 'Avg Readiness', value: `${data.kpis.average_student_readiness}%`, icon: Sparkles },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#0B1F3A] text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
            {data.institution} • {data.designation}
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold mt-1">Welcome, {data.user_name}</h2>
          <div className="mt-2 space-y-1 text-xs text-slate-300">
            {data.insights.map((ins, i) => (
              <p key={i}>• {ins}</p>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          <Link
            to="/university/approvals"
            className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-teal-600 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <CheckSquare className="h-4 w-4" /> Review Approvals
          </Link>
          <Link
            to="/university/curriculum-alignment"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <GitCompare className="h-4 w-4" /> Curriculum Alignment
          </Link>
          <Link
            to="/university/reports"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <FileBarChart2 className="h-4 w-4" /> Accreditation Report
          </Link>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="card-surface p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{k.label}</span>
              <k.icon className="h-4 w-4 text-[#0F766E]" />
            </div>
            <div className="text-2xl font-extrabold text-[#0B1F3A] mt-2">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Pending Approvals & Readiness Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 card-surface p-6 overflow-x-auto">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0B1F3A]">Pending Management Approvals</h3>
            <Link to="/university/approvals" className="text-xs font-semibold text-[#0F766E] hover:underline">
              Open Queue
            </Link>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3">Recommendation</th>
                <th className="py-2 pr-3">Department</th>
                <th className="py-2 pr-3">Faculty</th>
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.pending_approvals.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{p.title}</td>
                  <td className="py-3 pr-3 text-xs text-slate-600">{p.department}</td>
                  <td className="py-3 pr-3 text-xs text-slate-600">{p.faculty}</td>
                  <td className="py-3 pr-3"><SeverityBadge severity={p.priority} /></td>
                  <td className="py-3 pr-3"><StatusBadge status={p.status} /></td>
                  <td className="py-3 text-xs text-slate-500">{p.submitted_date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="card-surface p-6">
            <h3 className="text-base font-bold text-[#0B1F3A]">Student Readiness Snapshot</h3>
            <div className="grid grid-cols-2 gap-3 mt-4">
              <div className="p-4 rounded-xl bg-teal-50 border border-teal-100">
                <div className="text-xs font-semibold text-[#0F766E]">Avg Readiness</div>
                <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1">
                  {data.readiness_snapshot.average_readiness}%
                </div>
              </div>
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-xs font-semibold text-amber-800">At-Risk Flagged</div>
                <div className="text-2xl font-extrabold text-amber-900 mt-1">
                  {data.readiness_snapshot.at_risk_count}
                </div>
              </div>
            </div>
          </div>

          <div className="card-surface p-6">
            <h3 className="text-base font-bold text-[#0B1F3A] mb-3">Recent Decision Timeline</h3>
            <div className="space-y-3">
              {data.recent_decisions.map((d) => (
                <div key={d.id} className="flex items-start gap-2.5 text-xs">
                  <CheckCircle2 className="h-4 w-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-800">{d.action}</p>
                    <p className="text-slate-500 flex items-center gap-1 mt-0.5">
                      <Clock className="h-3 w-3" /> {new Date(d.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Department Alignment &amp; Readiness</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.department_alignment_chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="department" />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Legend />
                <Bar dataKey="coverage" fill="#1E3A8A" name="Curriculum Coverage %" radius={[6, 6, 0, 0]} />
                <Bar dataKey="readiness" fill="#0F766E" name="Student Readiness %" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Top Institution-Wide Skill Gaps</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.top_gaps_chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="skill" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#D97706" name="Gap Occurrences" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
