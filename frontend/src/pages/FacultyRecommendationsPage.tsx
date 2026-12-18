import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { SeverityBadge, StatusBadge } from '../components/FacultyBadges';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface RecSummary {
  id: number;
  course_title: string;
  title: string;
  recommendation_type: string;
  priority: string;
  status: string;
  ai_confidence: number;
  assigned_reviewer: string;
  due_date?: string | null;
}

interface RecDetail extends RecSummary {
  problem_statement: string;
  proposed_change: string;
  evidence: Record<string, any>;
  estimated_effort: string;
  impact_summary: string;
  reviews: {
    id: number;
    reviewer_name: string;
    action: string;
    comment: string;
    previous_status: string;
    new_status: string;
    created_at: string;
  }[];
}

export const FacultyRecommendationsPage: React.FC = () => {
  const [recs, setRecs] = useState<RecSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [detail, setDetail] = useState<RecDetail | null>(null);
  const [editProposed, setEditProposed] = useState('');
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRecs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<RecSummary[]>('/faculty/recommendations', {
        params: { status_filter: statusFilter },
      });
      setRecs(res.data);
    } catch {
      setError('Unable to load recommendations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecs();
  }, [statusFilter]);

  const openDetail = async (id: number) => {
    const res = await api.get<RecDetail>(`/faculty/recommendations/${id}`);
    setDetail(res.data);
    setEditProposed(res.data.proposed_change);
    setComment('');
  };

  const handleSaveEdit = async () => {
    if (!detail) return;
    await api.patch(`/faculty/recommendations/${detail.id}`, { proposed_change: editProposed });
    await api.post(`/faculty/recommendations/${detail.id}/review`, {
      action: 'Modify',
      comment: comment || 'Updated proposed curriculum change text.',
    });
    openDetail(detail.id);
    loadRecs();
  };

  const handleReviewAction = async (action: string) => {
    if (!detail) return;
    await api.post(`/faculty/recommendations/${detail.id}/review`, { action, comment });
    openDetail(detail.id);
    loadRecs();
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadRecs} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B1F3A]">Faculty Curriculum Advisory Insights</h2>
          <p className="text-xs text-slate-500">
            Review and adopt AI syllabus recommendations directly — no syllabus-change approval gate is required.
          </p>
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Under Faculty Review">Adopted / Reviewed</option>
          <option value="Needs Revision">Needs Revision</option>
        </select>
      </div>

      {recs.length === 0 ? (
        <EmptyState
          title="No recommendations in this queue"
          description="Accept gap items in Gap Analysis to generate structured curriculum recommendations."
        />
      ) : (
        <div className="card-surface p-6 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 pr-3">Title</th>
                <th className="py-2.5 pr-3">Course</th>
                <th className="py-2.5 pr-3">Type</th>
                <th className="py-2.5 pr-3">Priority</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Due Date</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recs.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{r.title}</td>
                  <td className="py-3 pr-3 text-xs text-slate-600">{r.course_title.split(':')[0]}</td>
                  <td className="py-3 pr-3 text-xs font-medium text-[#1E3A8A]">{r.recommendation_type}</td>
                  <td className="py-3 pr-3"><SeverityBadge severity={r.priority} /></td>
                  <td className="py-3 pr-3"><StatusBadge status={r.status} /></td>
                  <td className="py-3 pr-3 text-xs text-slate-500">{r.due_date || '—'}</td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => openDetail(r.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                    >
                      Open Review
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
                  <SeverityBadge severity={detail.priority} />
                  <StatusBadge status={detail.status} />
                </div>
                <h3 className="text-lg font-bold text-[#0B1F3A]">{detail.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {detail.course_title} • Effort: {detail.estimated_effort} • AI Confidence:{' '}
                  {Math.round(detail.ai_confidence * 100)}%
                </p>
              </div>
              <button onClick={() => setDetail(null)} className="p-2 rounded-lg hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold uppercase text-slate-500">Problem Statement</span>
                <p className="text-slate-800 mt-1">{detail.problem_statement}</p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Proposed Change (Editable)
                </label>
                <textarea
                  rows={3}
                  value={editProposed}
                  onChange={(e) => setEditProposed(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200">
                <span className="text-xs font-bold uppercase text-[#0F766E]">Impact Summary</span>
                <p className="text-slate-800 mt-1">{detail.impact_summary}</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Review Comment</label>
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Add review notes for the audit trail..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleSaveEdit}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Save Edits
              </button>
              <button
                onClick={() => handleReviewAction('Request Revision')}
                className="px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600"
              >
                Needs Revision
              </button>
              <button
                onClick={() => handleReviewAction('Accept')}
                className="px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold hover:bg-teal-700"
              >
                Adopt Insight
              </button>
            </div>

            {/* Review History */}
            <div className="pt-4 border-t border-slate-200">
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Review History</h4>
              {detail.reviews.length === 0 ? (
                <p className="text-xs text-slate-500">No review actions recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {detail.reviews.map((rev) => (
                    <div key={rev.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                      <div className="font-semibold text-[#0B1F3A]">
                        {rev.action} ({rev.previous_status} → {rev.new_status})
                      </div>
                      {rev.comment && <p className="text-slate-600 mt-1">{rev.comment}</p>}
                      <p className="text-slate-400 mt-1">
                        {rev.reviewer_name} • {new Date(rev.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
