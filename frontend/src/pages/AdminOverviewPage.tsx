import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  History,
  Plus,
  Users,
} from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface AdminOverviewData {
  admin_name: string;
  environment: string;
  kpis: Record<string, number>;
  agent_health: { total: number; successful: number; failed: number; slow: number };
  api_health?: { total_requests: number; error_requests: number; avg_latency_ms: number };
  data_completeness: { total_issues: number; issues: { entity: string; title: string; issue: string }[] };
  system_alerts: string[];
  recent_imports: { id: number; import_type: string; file_name: string; status: string; total_rows: number; successful_rows: number; failed_rows: number }[];
  recent_activity: { id: number; action: string; role: string; entity_type: string; created_at: string }[];
}

export const AdminOverviewPage: React.FC = () => {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<AdminOverviewData>('/admin/dashboard');
      setData(res.data);
    } catch {
      setError('Failed to load Admin Overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !data) return <ErrorState message={error || 'No data'} onRetry={loadData} />;

  const kpiList = [
    { label: 'Total Users', val: data.kpis.total_users },
    { label: 'University Heads', val: data.kpis.university_users },
    { label: 'HODs', val: data.kpis.hod_users ?? 0 },
    { label: 'Faculty', val: data.kpis.faculty },
    { label: 'Students', val: data.kpis.students },
    { label: 'Institutions', val: data.kpis.active_institutions },
    { label: 'Departments', val: data.kpis.active_departments },
    { label: 'Courses', val: data.kpis.courses },
    { label: 'Certifications', val: data.kpis.certifications },
    { label: 'Jobs', val: data.kpis.jobs },
    { label: 'Failed Agents', val: data.kpis.failed_agent_runs },
    { label: 'API Errors', val: data.kpis.api_error_requests ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0B1F3A] text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
            {data.environment}
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold mt-1">Welcome, {data.admin_name}</h2>
          <p className="text-sm text-slate-300 mt-1">
            Provision University Heads, maintain institutional catalogs, and monitor AI agents &amp; APIs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to="/admin/users" className="px-3.5 py-2 rounded-xl bg-[#0F766E] text-xs font-semibold text-white inline-flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> Provision University Head
          </Link>
          <Link to="/admin/institutions" className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5">
            <Building2 className="h-4 w-4" /> Add Institution
          </Link>
          <Link to="/admin/agents" className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5">
            <Activity className="h-4 w-4" /> Agents &amp; APIs
          </Link>
          <Link to="/admin/audit-logs" className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5">
            <History className="h-4 w-4" /> Audit Logs
          </Link>
        </div>
      </div>

      {/* 12 KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpiList.map((k) => (
          <div key={k.label} className="card-surface p-4">
            <div className="text-xs font-semibold text-slate-500">{k.label}</div>
            <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Agent Health, Data Completeness, System Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card-surface p-6 space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#0F766E]" /> Agent Health
          </h3>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-3 rounded-xl bg-emerald-50">
              <div className="text-lg font-extrabold text-emerald-700">{data.agent_health.successful}</div>
              <div className="text-slate-600">Success</div>
            </div>
            <div className="p-3 rounded-xl bg-red-50">
              <div className="text-lg font-extrabold text-red-700">{data.agent_health.failed}</div>
              <div className="text-slate-600">Failed</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50">
              <div className="text-lg font-extrabold text-amber-700">{data.agent_health.slow}</div>
              <div className="text-slate-600">Slow</div>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs flex items-center justify-between">
            <span className="font-semibold text-slate-600">API Gateway (Recent)</span>
            <span className="font-bold text-[#0B1F3A]">
              {data.api_health?.total_requests ?? 0} reqs • {data.api_health?.avg_latency_ms ?? 0} ms avg •{' '}
              <span className={(data.api_health?.error_requests ?? 0) > 0 ? 'text-red-600' : 'text-[#0F766E]'}>
                {data.api_health?.error_requests ?? 0} errors
              </span>
            </span>
          </div>
          <Link to="/admin/agents" className="text-xs font-semibold text-[#1E3A8A] hover:underline inline-block">
            Open Agents &amp; API Operations →
          </Link>
        </div>

        <div className="card-surface p-6 space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Users className="h-4 w-4 text-[#1E3A8A]" /> Data Completeness ({data.data_completeness.total_issues})
          </h3>
          {data.data_completeness.issues.length === 0 ? (
            <p className="text-xs text-[#0F766E] font-medium">All catalog records have complete fields.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.data_completeness.issues.map((iss, i) => {
                const ent = (iss.entity || '').toLowerCase();
                const targetPath = ent.includes('cert')
                  ? '/admin/certifications'
                  : ent.includes('job')
                    ? '/admin/jobs'
                    : ent.includes('exam')
                      ? '/admin/exams'
                      : '/admin/courses';
                return (
                  <Link
                    key={i}
                    to={targetPath}
                    className="block p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 transition"
                  >
                    <strong>{iss.entity}:</strong> {iss.title} — {iss.issue} →
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="card-surface p-6 space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" /> System Alerts
          </h3>
          <div className="space-y-2 text-xs">
            {data.system_alerts.map((a, i) => (
              <div key={i} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
                {a}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Imports & Admin Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 card-surface p-6 overflow-x-auto">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Recent Data Imports</h3>
          <table className="w-full text-xs text-left">
            <thead className="uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">File</th>
                <th className="py-2 pr-3">Rows</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recent_imports.map((imp) => (
                <tr key={imp.id}>
                  <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{imp.import_type}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{imp.file_name}</td>
                  <td className="py-2.5 pr-3">{imp.successful_rows}/{imp.total_rows}</td>
                  <td className="py-2.5"><StatusBadge status={imp.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-3">Recent Admin Activity</h3>
          <div className="space-y-2.5">
            {data.recent_activity.map((act) => (
              <div key={act.id} className="flex items-start gap-2.5 text-xs">
                <CheckCircle2 className="h-4 w-4 text-[#0F766E] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-800">{act.action}</p>
                  <p className="text-slate-500">{act.role} • {new Date(act.created_at).toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
