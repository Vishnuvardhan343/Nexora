import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Layers,
  Lightbulb,
  Upload,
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

interface FacultyOverviewData {
  faculty_name: string;
  department: string;
  designation: string;
  is_mentor?: boolean;
  mentor_batches?: {
    year: number;
    semester: number;
    section: string;
    student_count: number;
  }[];
  kpis: {
    assigned_courses: number;
    uploaded_syllabi: number;
    open_gap_analyses: number;
    pending_recommendations: number;
    students_assessed: number;
    high_priority_gaps: number;
  };
  pending_reviews: {
    id: number;
    course: string;
    title: string;
    priority: string;
    status: string;
    due_date: string;
  }[];
  recent_uploads: {
    id: number;
    file_name: string;
    course: string;
    document_type: string;
    parsing_status: string;
    created_at: string;
  }[];
  top_skill_gaps_chart: {
    course: string;
    critical: number;
    high: number;
    medium: number;
    low: number;
  }[];
  student_snapshot: {
    average_score: number;
    at_risk_count: number;
    total_snapshots: number;
  };
  recent_activity: {
    id: number;
    action: string;
    entity_type: string;
    created_at: string;
  }[];
}

export const FacultyOverviewPage: React.FC = () => {
  const [data, setData] = useState<FacultyOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<FacultyOverviewData>('/faculty/dashboard');
      setData(res.data);
    } catch {
      setError('Unable to load Faculty Overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !data) return <ErrorState message={error || 'No data'} onRetry={loadOverview} />;

  const kpiCards = [
    { label: 'Assigned Courses', value: data.kpis.assigned_courses, icon: BookOpen, color: 'text-[#1E3A8A]' },
    { label: 'Uploaded Syllabi', value: data.kpis.uploaded_syllabi, icon: FileSpreadsheet, color: 'text-[#0F766E]' },
    { label: 'Gap Analyses', value: data.kpis.open_gap_analyses, icon: Layers, color: 'text-[#0B1F3A]' },
    { label: 'Pending Reviews', value: data.kpis.pending_recommendations, icon: Lightbulb, color: 'text-amber-600' },
    { label: 'Students Assessed', value: data.kpis.students_assessed, icon: Users, color: 'text-[#0F766E]' },
    { label: 'High-Priority Gaps', value: data.kpis.high_priority_gaps, icon: AlertTriangle, color: 'text-red-600' },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Header & Quick Actions */}
      <div className="rounded-2xl bg-[#0B1F3A] text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
            {data.department} • {data.designation}
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold mt-1">Welcome, {data.faculty_name}</h2>
          <p className="text-sm text-slate-300 mt-1">
            Review AI-detected curriculum gaps, verify skill mappings, and forward governance-ready updates to management.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/faculty/syllabus"
            className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-teal-600 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Upload className="h-4 w-4" /> Upload Syllabus
          </Link>
          <Link
            to="/faculty/gap-analysis"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Layers className="h-4 w-4" /> Review Gap Analysis
          </Link>
          <Link
            to="/faculty/recommendations"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Lightbulb className="h-4 w-4" /> Review Recommendations
          </Link>
          <Link
            to="/faculty/student-performance"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <BarChart3 className="h-4 w-4" /> Student Performance
          </Link>
        </div>
      </div>

      {data.is_mentor && data.mentor_batches && data.mentor_batches.length > 0 && (
        <div className="card-surface p-4 border-l-4 border-[#0F766E] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">Section Mentor Stewardship Active</div>
            <p className="text-xs text-slate-600 mt-0.5">
              Mentoring:{' '}
              {data.mentor_batches
                .map((b) => `Year ${b.year} • Sem ${b.semester} • Sec ${b.section} (${b.student_count} students)`)
                .join(' | ')}
              . Upload a semester syllabus once to share across all sections.
            </p>
          </div>
          <Link
            to="/faculty/syllabus"
            className="px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold shrink-0 hover:bg-teal-700"
          >
            Upload Semester Syllabus
          </Link>
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpiCards.map((k) => (
          <div key={k.label} className="card-surface p-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
              <span className="truncate">{k.label}</span>
              <k.icon className={`h-4 w-4 shrink-0 ${k.color}`} />
            </div>
            <div className="text-2xl font-extrabold text-[#0B1F3A] mt-2">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Pending Reviews Table & Student Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 card-surface p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0B1F3A]">Pending Recommendations for Review</h3>
            <Link to="/faculty/recommendations" className="text-xs font-semibold text-[#0F766E] hover:underline">
              Open Queue
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pr-3">Course</th>
                  <th className="py-2.5 pr-3">Recommendation</th>
                  <th className="py-2.5 pr-3">Priority</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.pending_reviews.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-semibold text-[#1E3A8A] whitespace-nowrap">{rec.course}</td>
                    <td className="py-3 pr-3 font-medium text-slate-800">{rec.title}</td>
                    <td className="py-3 pr-3"><SeverityBadge severity={rec.priority} /></td>
                    <td className="py-3 pr-3"><StatusBadge status={rec.status} /></td>
                    <td className="py-3 text-xs text-slate-500 whitespace-nowrap">{rec.due_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="card-surface p-6">
            <h3 className="text-base font-bold text-[#0B1F3A]">Student Performance Snapshot</h3>
            <p className="text-xs text-slate-500 mt-0.5">Across your assigned courses</p>
            <div className="grid grid-cols-2 gap-4 mt-4">
              <div className="p-4 rounded-xl bg-teal-50 border border-teal-100">
                <div className="text-xs font-semibold text-[#0F766E]">Average Score</div>
                <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1">
                  {data.student_snapshot.average_score}%
                </div>
              </div>
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                <div className="text-xs font-semibold text-amber-800">At-Risk Students</div>
                <div className="text-2xl font-extrabold text-amber-900 mt-1">
                  {data.student_snapshot.at_risk_count}
                </div>
              </div>
            </div>
            <Link
              to="/faculty/student-performance"
              className="mt-4 inline-block text-xs font-semibold text-[#1E3A8A] hover:underline"
            >
              View cohort analytics &amp; interventions →
            </Link>
          </div>

          <div className="card-surface p-6">
            <h3 className="text-base font-bold text-[#0B1F3A] mb-3">Recent Syllabus Uploads</h3>
            <div className="space-y-2.5">
              {data.recent_uploads.map((u) => (
                <Link
                  key={u.id}
                  to={`/faculty/syllabus/${u.id}`}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/70 transition"
                >
                  <div className="min-w-0 pr-2">
                    <p className="text-xs font-semibold text-[#0B1F3A] truncate">{u.file_name}</p>
                    <p className="text-[11px] text-slate-500">{u.course} • {u.document_type}</p>
                  </div>
                  <StatusBadge status={u.parsing_status} />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Top Skill Gaps Chart & Recent Activity Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-1">Top Skill Gaps by Course &amp; Severity</h3>
          <p className="text-xs text-slate-500 mb-4">Distribution of industry-alignment gaps</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.top_skill_gaps_chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="course" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="critical" stackId="a" fill="#DC2626" name="Critical" />
                <Bar dataKey="high" stackId="a" fill="#EA580C" name="High" />
                <Bar dataKey="medium" stackId="a" fill="#D97706" name="Medium" />
                <Bar dataKey="low" stackId="a" fill="#64748B" name="Low" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Recent Governance Activity</h3>
          <div className="space-y-3">
            {data.recent_activity.map((act) => (
              <div key={act.id} className="flex items-start gap-3 text-xs">
                <CheckCircle2 className="h-4 w-4 text-[#0F766E] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-800">{act.action}</p>
                  <p className="text-slate-500 flex items-center gap-1 mt-0.5">
                    <Clock className="h-3 w-3" /> {new Date(act.created_at).toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
