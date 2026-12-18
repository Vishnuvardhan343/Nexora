import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  CheckCircle2,
  LifeBuoy,
  Loader2,
  MessageSquarePlus,
  Send,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

interface MyTicket {
  id: number;
  ticket_code: string;
  category: string;
  routing_target: string;
  department_name?: string | null;
  page_url: string;
  rating?: number | null;
  subject: string;
  message: string;
  status: string;
  resolution_note: string;
  created_at: string;
}

interface RoleCategorySpec {
  label: string;
  target: 'department' | 'university' | 'admin';
  resolved_target?: 'department' | 'university' | 'admin';
  description: string;
}

interface RoleFeedbackSpec {
  buttonLabel: string;
  headerTag: string;
  modalTitle: string;
  ratingLabel: string;
  subjectPlaceholder: string;
  messagePlaceholder: string;
  categories: RoleCategorySpec[];
}

type FeedbackRoleKey = 'student' | 'faculty' | 'hod' | 'university';

const ROLE_FEEDBACK_UI: Record<FeedbackRoleKey, RoleFeedbackSpec> = {
  student: {
    buttonLabel: 'Feedback & Queries',
    headerTag: 'Student Help Desk & Learning Feedback',
    modalTitle: 'Student Feedback & Support',
    ratingLabel: 'Rate Your Learning & AI Experience',
    subjectPlaceholder: 'e.g. Sem 4 DBMS syllabus missing triggers unit or RAG course feedback',
    messagePlaceholder:
      'Share feedback on study paths, mock exams, flashcards, AI doubt mentor, resume builder, or report an issue...',
    categories: [
      {
        label: 'Syllabus / Academic Query',
        target: 'department',
        description: 'Missing units, subject syllabus discrepancies, or mentor queries.',
      },
      {
        label: 'Course & Learning Path Feedback',
        target: 'department',
        description: 'Feedback on recommended courses, study bridges, or departmental labs.',
      },
      {
        label: 'Mock Exam & Flashcard Quality',
        target: 'admin',
        description: 'Report exam question quality, difficulty balance, or flashcard suggestions.',
      },
      {
        label: 'AI Doubt & Resume Copilot Feedback',
        target: 'admin',
        description: 'Feedback on AI study mentor answers, ATS scoring, or resume tailoring.',
      },
      {
        label: 'Career & Job Recommendations',
        target: 'admin',
        description: 'Suggestions on internship/job matching accuracy or target role coverage.',
      },
      {
        label: 'Bug Report',
        target: 'admin',
        description: 'Report broken pages, download issues, or UI errors to Platform Engineering.',
      },
      {
        label: 'Login / Account Access',
        target: 'admin',
        description: 'Password setup, college ID sign-in, or session access assistance.',
      },
    ],
  },
  faculty: {
    buttonLabel: 'Faculty Feedback',
    headerTag: 'Faculty Support & Curriculum Escalation',
    modalTitle: 'Faculty Feedback & HOD Desk',
    ratingLabel: 'Rate Teaching & Curriculum Tools',
    subjectPlaceholder: 'e.g. Sem 6 ML syllabus parser missed Lab Module 3',
    messagePlaceholder:
      'Send syllabus, student roster, or training approval queries to your HOD, or share parser & analytics feedback...',
    categories: [
      {
        label: 'Syllabus Upload & Topic Query',
        target: 'department',
        description: 'Department syllabus versioning, shared subject packs, or lesson mapping queries.',
      },
      {
        label: 'Section Roster / Mentor Assignment',
        target: 'department',
        description: 'Request student batch updates, section corrections, or mentor assignments.',
      },
      {
        label: 'Training Session & Approval Query',
        target: 'department',
        description: 'Follow up on workshop proposals, FDP requests, or lab scheduling.',
      },
      {
        label: 'AI Syllabus Parser & Gap Analysis',
        target: 'admin',
        description: 'Feedback on OCR/PDF extraction quality, topic parsing, or gap scoring.',
      },
      {
        label: 'Feature Suggestion',
        target: 'admin',
        description: 'Propose improvements to curriculum mapping, reports, or faculty workflows.',
      },
      {
        label: 'Bug Report',
        target: 'admin',
        description: 'Report upload failures, export errors, or UI bugs to Platform Support.',
      },
    ],
  },
  hod: {
    buttonLabel: 'Escalate / Feedback',
    headerTag: 'HOD Support & Institutional Escalation',
    modalTitle: 'HOD Escalation & Platform Feedback',
    ratingLabel: 'Rate Department Management Workspace',
    subjectPlaceholder: 'e.g. Requesting University sign-off for Cloud DevOps FDP budget',
    messagePlaceholder:
      'Escalate department training or cross-branch curriculum policy needs to University Leadership, or report CSV/AI issues to Admin...',
    categories: [
      {
        label: 'Institution / Training Escalation',
        target: 'university',
        description: 'Escalate faculty upskilling workshops, lab budgets, or approval delays.',
      },
      {
        label: 'Cross-Department Curriculum Policy',
        target: 'university',
        description: 'Align multidisciplinary electives or institutional syllabus standards.',
      },
      {
        label: 'Department CSV Sync / Onboarding Issue',
        target: 'admin',
        description: 'Report bulk student/faculty CSV import errors or credential sync issues.',
      },
      {
        label: 'AI Advisory & Parser Quality',
        target: 'admin',
        description: 'Feedback on multi-semester syllabus extraction, RAG indexing, or demand reports.',
      },
      {
        label: 'Feature Suggestion',
        target: 'admin',
        description: 'Request new department governance, mentor, or export capabilities.',
      },
      {
        label: 'Bug Report',
        target: 'admin',
        description: 'Report technical issues or system errors to Platform Engineering.',
      },
    ],
  },
  university: {
    buttonLabel: 'Platform Feedback',
    headerTag: 'University Leadership Support Desk',
    modalTitle: 'Institutional Feedback & Admin Support',
    ratingLabel: 'Rate Governance & Analytics Workspace',
    subjectPlaceholder: 'e.g. Add NAAC semester gap closure column to accreditation report',
    messagePlaceholder:
      'Submit HOD/department provisioning requests, accreditation reporting ideas, or platform feedback for NEXORA Admin...',
    categories: [
      {
        label: 'HOD / Department Provisioning Issue',
        target: 'admin',
        description: 'Assistance with branch setup, HOD onboarding, or institution mapping.',
      },
      {
        label: 'Accreditation & Audit Report Request',
        target: 'admin',
        description: 'Request NAAC/NBA metrics, custom compliance columns, or audit exports.',
      },
      {
        label: 'AI Readiness & Analytics Quality',
        target: 'admin',
        description: 'Feedback on department readiness benchmarks and cross-branch skill gap analytics.',
      },
      {
        label: 'Institution Access & Governance',
        target: 'admin',
        description: 'Manage leadership permissions, credential policy, or institution settings.',
      },
      {
        label: 'Feature Suggestion',
        target: 'admin',
        description: 'Propose executive dashboard widgets, workflows, or oversight capabilities.',
      },
      {
        label: 'Bug Report',
        target: 'admin',
        description: 'Report chart, export, or portal bugs directly to NEXORA Platform Support.',
      },
    ],
  },
};

function getRoleKey(role?: string): FeedbackRoleKey {
  if (role === 'faculty' || role === 'hod' || role === 'university') return role;
  return 'student';
}

function formatRouteBadge(target: string, departmentName?: string | null, institutionName?: string | null): string {
  if (target === 'department') {
    return departmentName ? `Department HOD (${departmentName})` : 'Department HOD';
  }
  if (target === 'university') {
    return institutionName ? `University Leadership (${institutionName})` : 'University Leadership';
  }
  return 'Platform Admin Support';
}

export const SupportFeedbackModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const { user } = useAuth();
  const location = useLocation();
  const roleKey = getRoleKey(user?.role);
  const roleConfig = ROLE_FEEDBACK_UI[roleKey];

  const [tab, setTab] = useState<'submit' | 'history'>('submit');
  const [categories, setCategories] = useState<RoleCategorySpec[]>(roleConfig.categories);
  const [deptName, setDeptName] = useState<string | null>(user?.department || null);
  const [instName, setInstName] = useState<string | null>(user?.institution || null);
  const [category, setCategory] = useState(roleConfig.categories[0].label);
  const [rating, setRating] = useState<number>(5);
  const [includeRating, setIncludeRating] = useState<boolean>(true);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  useEffect(() => {
    setCategories(roleConfig.categories);
    setCategory(roleConfig.categories[0].label);
    setDeptName(user?.department || null);
    setInstName(user?.institution || null);
    setSuccessMsg(null);
    setErrorMsg(null);
  }, [roleKey, user?.department, user?.institution]);

  useEffect(() => {
    if (!open) return;
    api
      .get<{
        categories?: RoleCategorySpec[];
        department_name?: string | null;
        institution_name?: string | null;
      }>('/support/config')
      .then((res) => {
        if (res.data.categories && res.data.categories.length > 0) {
          setCategories(res.data.categories);
          setCategory((prev) =>
            res.data.categories!.some((c) => c.label === prev) ? prev : res.data.categories![0].label
          );
        }
        if (res.data.department_name !== undefined) setDeptName(res.data.department_name);
        if (res.data.institution_name !== undefined) setInstName(res.data.institution_name);
      })
      .catch(() => {});
  }, [open, roleKey]);

  const loadHistory = async () => {
    setLoadingTickets(true);
    try {
      const res = await api.get<MyTicket[]>('/support/my');
      setTickets(res.data || []);
    } catch {
      setTickets([]);
    } finally {
      setLoadingTickets(false);
    }
  };

  useEffect(() => {
    if (open && tab === 'history') {
      loadHistory();
    }
  }, [open, tab]);

  if (!open) return null;

  const selectedCatSpec = categories.find((c) => c.label === category) || categories[0];
  const resolvedDestination = selectedCatSpec?.resolved_target || selectedCatSpec?.target || 'admin';
  const destinationLabel = formatRouteBadge(resolvedDestination, deptName, instName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.post<MyTicket>('/support/feedback', {
        category,
        subject: subject.trim(),
        message: message.trim(),
        rating: includeRating ? rating : null,
        page_url: location.pathname,
      });
      const routeLabel = formatRouteBadge(
        res.data.routing_target,
        res.data.department_name || deptName,
        instName
      );
      setSuccessMsg(`Submitted (${res.data.ticket_code}) — routed to ${routeLabel}.`);
      setSubject('');
      setMessage('');
      setTickets((prev) => [res.data, ...prev]);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || 'Could not submit feedback. Please check your message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-slate-900">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1F3A] text-white flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
              {roleConfig.headerTag}
            </div>
            <h3 className="text-base font-bold">{roleConfig.modalTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Close support modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4 flex gap-2 border-b border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => setTab('submit')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition ${
              tab === 'submit'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Send Feedback / Request
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition ${
              tab === 'history'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            My Submissions ({tickets.length})
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {tab === 'submit' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {successMsg && (
                <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs font-semibold text-[#0F766E] flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Category ({roleKey.toUpperCase()})
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    {categories.map((cat) => (
                      <option key={cat.label} value={cat.label}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Current Page Context</label>
                  <div className="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600 truncate">
                    {location.pathname}
                  </div>
                </div>
              </div>

              <div
                className={`p-2.5 rounded-xl border text-[11px] font-medium ${
                  resolvedDestination === 'department'
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                    : resolvedDestination === 'university'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-teal-50 border-teal-200 text-[#0F766E]'
                }`}
              >
                <span className="font-bold">Routes to {destinationLabel}:</span>{' '}
                {selectedCatSpec?.description}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">{roleConfig.ratingLabel} (Optional)</label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeRating}
                      onChange={(e) => setIncludeRating(e.target.checked)}
                    />
                    Include rating
                  </label>
                </div>
                {includeRating && (
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        className="p-1 rounded-lg hover:bg-amber-50 transition"
                        aria-label={`Rate ${star} stars`}
                      >
                        <Star
                          className={`h-5 w-5 ${
                            star <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-xs font-semibold text-slate-600 ml-1">{rating} / 5</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={roleConfig.subjectPlaceholder}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Details</label>
                <textarea
                  rows={4}
                  required
                  minLength={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={roleConfig.messagePlaceholder}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {submitting ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          ) : loadingTickets ? (
            <div className="py-8 flex items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#0F766E]" /> Loading your submissions...
            </div>
          ) : tickets.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <MessageSquarePlus className="h-8 w-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">No feedback or support tickets submitted yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div key={t.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#0B1F3A]">{t.ticket_code}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">
                        {t.routing_target === 'department'
                          ? 'HOD Dept'
                          : t.routing_target === 'university'
                          ? 'University Head'
                          : 'Admin Support'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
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
                  </div>
                  <div className="font-bold text-[#0B1F3A]">{t.subject}</div>
                  <p className="text-slate-600 leading-relaxed">{t.message}</p>
                  {t.resolution_note && (
                    <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-[#0F766E]">
                      <strong>Staff Reply:</strong> {t.resolution_note}
                    </div>
                  )}
                  <div className="text-[10px] text-slate-400">
                    {t.category} • {new Date(t.created_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const SupportFeedbackSidebarTrigger: React.FC = () => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const roleConfig = ROLE_FEEDBACK_UI[getRoleKey(user?.role)];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full mb-2 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-400/25 text-xs font-semibold text-teal-200 transition"
      >
        <LifeBuoy className="h-4 w-4 shrink-0" />
        <span>{roleConfig.buttonLabel}</span>
      </button>
      <SupportFeedbackModal open={open} onClose={() => setOpen(false)} />
    </>
  );
};
