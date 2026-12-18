import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  Send,
  Star,
} from 'lucide-react';
import { EmptyState, ErrorState, LoadingSkeleton } from './StateViews';
import api from '../services/api';

interface InboxTicket {
  id: number;
  ticket_code: string;
  kind: 'feedback' | 'contact';
  category: string;
  routing_target: string;
  sender_name: string;
  sender_email: string;
  sender_role: string;
  department_name?: string | null;
  page_url: string;
  rating?: number | null;
  subject: string;
  message: string;
  status: 'Open' | 'In Review' | 'Resolved' | 'Closed' | string;
  resolution_note: string;
  created_at: string;
}

interface InboxSummary {
  total: number;
  open_count: number;
  in_review_count: number;
  resolved_count: number;
  avg_rating?: number | null;
  by_role?: Record<string, number>;
}

const ROLE_LABELS: Record<string, string> = {
  student: 'Student',
  faculty: 'Faculty',
  hod: 'HOD',
  university: 'University Head',
  guest: 'Public Guest',
};

export const SupportInboxPanel: React.FC<{
  title?: string;
  subtitle?: string;
  compact?: boolean;
  showRoleFilter?: boolean;
  roleOptions?: string[];
}> = ({
  title = 'Support & Feedback Triage Inbox',
  subtitle = 'Review institutional contact inquiries, bug reports, UX ratings, and department queries.',
  compact = false,
  showRoleFilter = true,
  roleOptions = ['student', 'faculty', 'hod', 'university', 'guest'],
}) => {
  const [summary, setSummary] = useState<InboxSummary>({
    total: 0,
    open_count: 0,
    in_review_count: 0,
    resolved_count: 0,
    avg_rating: null,
    by_role: {},
  });
  const [items, setItems] = useState<InboxTicket[]>([]);
  const [kindFilter, setKindFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadInbox = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ summary: InboxSummary; items: InboxTicket[] }>('/support/inbox', {
        params: {
          kind: kindFilter !== 'all' ? kindFilter : undefined,
          sender_role: roleFilter !== 'all' ? roleFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
        },
      });
      setSummary(res.data.summary);
      setItems(res.data.items || []);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load support inbox.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInbox();
  }, [kindFilter, roleFilter, statusFilter]);

  const handleUpdateTicket = async (ticketId: number, nextStatus: string) => {
    setSavingId(ticketId);
    setBanner(null);
    try {
      const res = await api.patch<InboxTicket>(`/support/inbox/${ticketId}`, {
        status: nextStatus,
        resolution_note: (noteDrafts[ticketId] || '').trim(),
      });
      setBanner(`Updated ${res.data.ticket_code} to ${res.data.status}.`);
      loadInbox();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to update ticket.');
    } finally {
      setSavingId(null);
    }
  };

  if (loading && items.length === 0) return <LoadingSkeleton count={compact ? 1 : 3} />;
  if (error) return <ErrorState message={error} onRetry={loadInbox} />;

  return (
    <div className="space-y-5">
      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card-surface p-5">
            <div className="text-xs font-bold uppercase text-slate-500">Total Tickets</div>
            <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1">{summary.total}</div>
          </div>
          <div className="card-surface p-5">
            <div className="text-xs font-bold uppercase text-indigo-700">Open</div>
            <div className="text-2xl font-extrabold text-indigo-800 mt-1">{summary.open_count}</div>
          </div>
          <div className="card-surface p-5">
            <div className="text-xs font-bold uppercase text-[#0F766E]">Resolved</div>
            <div className="text-2xl font-extrabold text-[#0F766E] mt-1">{summary.resolved_count}</div>
          </div>
          <div className="card-surface p-5">
            <div className="text-xs font-bold uppercase text-amber-700">Avg UX Rating</div>
            <div className="text-2xl font-extrabold text-[#0B1F3A] mt-1 flex items-center gap-1.5">
              {summary.avg_rating !== null && summary.avg_rating !== undefined ? `${summary.avg_rating} / 5` : '—'}
              {summary.avg_rating ? <Star className="h-5 w-5 fill-amber-400 text-amber-500" /> : null}
            </div>
          </div>
        </div>
      )}

      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Inbox className="h-4 w-4 text-[#0F766E]" /> {title}
              {compact && summary.open_count > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                  {summary.open_count} Open
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!compact && (
              <select
                aria-label="Filter by source"
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="all">All Sources</option>
                <option value="feedback">In-App Feedback</option>
                <option value="contact">Public Contact Us</option>
              </select>
            )}
            {showRoleFilter && roleOptions.length > 0 && (
              <select
                aria-label="Filter by user role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="all">All Roles</option>
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r] || r}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="Open">Open</option>
              <option value="In Review">In Review</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>
          </div>
        </div>

        {!compact && summary.by_role && Object.keys(summary.by_role).length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-slate-500 uppercase tracking-wider mr-1">By Role:</span>
            {Object.entries(summary.by_role).map(([role, count]) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter((prev) => (prev === role ? 'all' : role))}
                className={`px-2.5 py-1 rounded-lg border font-semibold transition ${
                  roleFilter === role
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {ROLE_LABELS[role] || role}: {count}
              </button>
            ))}
          </div>
        )}

        {banner && (
          <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs font-semibold text-[#0F766E] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {banner}
          </div>
        )}

        {items.length === 0 ? (
          <EmptyState
            title="No matching tickets"
            description="Submitted feedback, bug reports, and contact inquiries appear here."
          />
        ) : (
          <div className="space-y-3">
            {items.map((t) => (
              <div key={t.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#0B1F3A]">{t.ticket_code}</span>
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold text-slate-700">
                        {t.category}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 font-semibold">
                        {ROLE_LABELS[t.sender_role] || t.sender_role}
                      </span>
                      {!compact && (
                        <span className="px-2 py-0.5 rounded bg-teal-50 text-[#0F766E] border border-teal-200 font-semibold">
                          To:{' '}
                          {t.routing_target === 'department'
                            ? 'HOD Dept'
                            : t.routing_target === 'university'
                            ? 'University Head'
                            : 'Admin'}
                        </span>
                      )}
                      {t.department_name && (
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-semibold">
                          {t.department_name}
                        </span>
                      )}
                      {t.rating && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {t.rating}/5
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-[#0B1F3A] mt-1.5">{t.subject}</h4>
                    <div className="text-[11px] text-slate-500">
                      From: <strong>{t.sender_name}</strong> ({t.sender_email})
                      {t.page_url ? ` • Page: ${t.page_url}` : ''}
                      {' • '}
                      {new Date(t.created_at).toLocaleString()}
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      t.status === 'Resolved' || t.status === 'Closed'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : t.status === 'In Review'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                    }`}
                  >
                    {t.status}
                  </span>
                </div>

                <p className="text-slate-700 whitespace-pre-line leading-relaxed bg-white p-3 rounded-lg border border-slate-200">
                  {t.message}
                </p>

                {t.resolution_note && (
                  <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-[#0F766E]">
                    <strong>Saved Reply:</strong> {t.resolution_note}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={noteDrafts[t.id] ?? t.resolution_note ?? ''}
                    onChange={(e) => setNoteDrafts({ ...noteDrafts, [t.id]: e.target.value })}
                    placeholder="Write response note visible to sender..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={savingId === t.id}
                      onClick={() => handleUpdateTicket(t.id, 'In Review')}
                      className="px-3 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Clock className="h-3.5 w-3.5" /> In Review
                    </button>
                    <button
                      type="button"
                      disabled={savingId === t.id}
                      onClick={() => handleUpdateTicket(t.id, 'Resolved')}
                      className="px-3 py-2 rounded-lg bg-[#0F766E] hover:bg-teal-700 text-white font-bold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      {savingId === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      Resolve &amp; Reply
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
