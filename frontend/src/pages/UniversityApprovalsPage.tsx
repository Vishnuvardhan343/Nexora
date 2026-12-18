import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Sparkles, Users, X } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import { SupportInboxPanel } from '../components/SupportInboxPanel';
import api from '../services/api';

interface TrainingApprovalRow {
  id: number;
  title: string;
  request_type: string;
  domain: string;
  department: string;
  faculty_name: string;
  target_audience: string;
  student_demand_count: number;
  preferred_dates: string;
  status: string;
  submitted_date: string;
}

interface TrainingApprovalDetail extends TrainingApprovalRow {
  agenda: { module_number: number; duration: string; topic: string; hands_on_activity: string }[];
  required_resources: string;
  justification: string;
  review_comment: string;
  ai_summary: { decision_points: string[]; governance_note: string };
}

export const UniversityApprovalsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [rows, setRows] = useState<TrainingApprovalRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [detail, setDetail] = useState<TrainingApprovalDetail | null>(null);
  const [rationale, setRationale] = useState('');
  const [pendingDecision, setPendingDecision] = useState<'Approved' | 'Scheduled' | 'Rejected' | 'Revision Requested' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApprovals = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<TrainingApprovalRow[]>('/university/training-approvals', {
        params: { status_filter: statusFilter },
      });
      setRows(res.data);
    } catch {
      setError('Failed to load training & session approval queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSearch(searchParams.get('q') || '');
  }, [searchParams]);

  useEffect(() => {
    loadApprovals();
  }, [statusFilter]);

  const openDetail = async (id: number) => {
    const res = await api.get<TrainingApprovalDetail>(`/university/training-approvals/${id}`);
    setDetail(res.data);
    setRationale('');
  };

  const submitDecision = async () => {
    if (!detail || !pendingDecision) return;
    await api.post(`/university/training-approvals/${detail.id}/decision`, {
      decision: pendingDecision,
      rationale: rationale.trim() || `Management marked request as ${pendingDecision}.`,
    });
    setPendingDecision(null);
    openDetail(detail.id);
    loadApprovals();
  };

  const filteredRows = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.title?.toLowerCase().includes(q) ||
      r.domain?.toLowerCase().includes(q) ||
      r.department?.toLowerCase().includes(q) ||
      r.faculty_name?.toLowerCase().includes(q)
    );
  });

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadApprovals} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B1F3A]">
            Faculty Training &amp; Student Session Approval Queue
          </h2>
          <p className="text-xs text-slate-500">
            Approve resources, labs, and schedules for faculty upskilling (FDPs) and demand-driven student workshops. Syllabus changes require no approval.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, domain, faculty..."
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm w-56"
          />
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Scheduled">Scheduled</option>
            <option value="Revision Requested">Revision Requested</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <EmptyState
          title="No training or session requests in queue"
          description="Faculty requests for student workshops or FDPs will appear here."
        />
      ) : (
        <div className="card-surface p-6 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 pr-3">Title</th>
                <th className="py-2.5 pr-3">Type &amp; Domain</th>
                <th className="py-2.5 pr-3">Faculty</th>
                <th className="py-2.5 pr-3">Student Demand</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Submitted</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{r.title}</td>
                  <td className="py-3 pr-3 text-xs text-slate-600">
                    {r.request_type} • {r.domain}
                  </td>
                  <td className="py-3 pr-3 text-xs text-slate-600">{r.faculty_name}</td>
                  <td className="py-3 pr-3 text-xs font-semibold text-amber-700">
                    {r.student_demand_count > 0 ? (
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" /> {r.student_demand_count} Students
                      </span>
                    ) : (
                      'Faculty Training'
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="py-3 pr-3 text-xs text-slate-500">{r.submitted_date}</td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => openDetail(r.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                    >
                      Review &amp; Decide
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-xl h-full p-6 overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-[#1E3A8A] text-xs font-semibold">
                    {detail.request_type}
                  </span>
                  <StatusBadge status={detail.status} />
                </div>
                <h3 className="text-lg font-bold text-[#0B1F3A]">{detail.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {detail.faculty_name} • {detail.domain} • Audience: {detail.target_audience}
                </p>
              </div>
              <button onClick={() => setDetail(null)} className="p-2 rounded-lg hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 space-y-1.5 text-xs">
              <div className="font-bold text-[#0F766E] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> TrainingApprovalAgent Brief
              </div>
              {detail.ai_summary.decision_points.map((pt, i) => (
                <p key={i} className="text-slate-800">• {pt}</p>
              ))}
              <p className="text-[11px] text-slate-500 italic pt-1">{detail.ai_summary.governance_note}</p>
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold uppercase text-slate-500">Justification</span>
                <p className="text-slate-800 mt-1">{detail.justification}</p>
              </div>
              {detail.required_resources && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs font-bold uppercase text-slate-500">Required Resources &amp; Dates</span>
                  <p className="text-slate-800 mt-1">
                    {detail.required_resources} {detail.preferred_dates ? `(${detail.preferred_dates})` : ''}
                  </p>
                </div>
              )}
              {detail.agenda.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <span className="text-xs font-bold uppercase text-slate-500">Proposed Agenda</span>
                  {detail.agenda.map((m) => (
                    <div key={m.module_number} className="text-xs text-slate-700">
                      <strong>M{m.module_number} ({m.duration}):</strong> {m.topic} — {m.hands_on_activity}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Decision Comment</label>
                <textarea
                  rows={2}
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  placeholder="Provide scheduling confirmation, lab allocation, or feedback..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  onClick={() => setPendingDecision('Approved')}
                  className="px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-bold hover:bg-teal-700"
                >
                  Approve
                </button>
                <button
                  onClick={() => setPendingDecision('Scheduled')}
                  className="px-4 py-2.5 rounded-xl bg-[#1E3A8A] text-white text-xs font-bold hover:bg-[#0B1F3A]"
                >
                  Approve &amp; Schedule
                </button>
                <button
                  onClick={() => setPendingDecision('Revision Requested')}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600"
                >
                  Request Revision
                </button>
                <button
                  onClick={() => setPendingDecision('Rejected')}
                  className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700"
                >
                  Reject
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {pendingDecision && detail && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="card-surface p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Confirm {pendingDecision}?</h3>
            <p className="text-sm text-slate-600">
              Record decision <strong>{pendingDecision}</strong> for <strong>{detail.title}</strong>.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setPendingDecision(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                onClick={submitDecision}
                className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A]"
              >
                Confirm Decision
              </button>
            </div>
          </div>
        </div>
      )}

      <SupportInboxPanel
        compact
        showRoleFilter={false}
        title="HOD & Department Escalations"
        subtitle="Institutional training escalations and cross-department curriculum policy requests from your HODs."
      />
    </div>
  );
};
