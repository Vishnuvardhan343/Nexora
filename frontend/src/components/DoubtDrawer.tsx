import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  History,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import api from '../services/api';

export interface OpenDoubtPayload {
  domain?: string;
  lessonTitle?: string;
  courseId?: number;
  milestoneId?: number;
  examQuestionId?: number;
  examContext?: string;
  initialQuestion?: string;
}

interface DoubtMessage {
  id: number;
  role: 'student' | 'assistant';
  content: string;
  explanation_style?: string;
  quick_check?: {
    question?: string;
    options?: string[];
    correct_option?: string;
    explanation?: string;
    follow_ups?: string[];
    citations?: { title: string; url: string; unit_title?: string }[];
  };
  cache_hit?: boolean;
}

const STYLES = ['Simple Intuition', 'University Exam Ready', 'Code Walkthrough', 'Quick Check'];

export const triggerOpenDoubtDrawer = (detail: OpenDoubtPayload = {}) => {
  window.dispatchEvent(new CustomEvent('nexora:open-doubt', { detail }));
};

export const DoubtDrawer: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [threadId, setThreadId] = useState<number | null>(null);
  const [threads, setThreads] = useState<any[]>([]);
  const [messages, setMessages] = useState<DoubtMessage[]>([]);

  const [domain, setDomain] = useState('Artificial Intelligence');
  const [lessonTitle, setLessonTitle] = useState('');
  const [courseId, setCourseId] = useState<number | undefined>(undefined);
  const [milestoneId, setMilestoneId] = useState<number | undefined>(undefined);
  const [examQuestionId, setExamQuestionId] = useState<number | undefined>(undefined);
  const [examContext, setExamContext] = useState('');
  const [style, setStyle] = useState('Simple Intuition');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isResolved, setIsResolved] = useState(false);
  const [quota, setQuota] = useState<{ used: number; limit: number; remaining: number } | null>(null);
  const [quickChecks, setQuickChecks] = useState<Record<number, string>>({});

  const loadQuotaAndThreads = async () => {
    try {
      const [qRes, tRes] = await Promise.all([
        api.get('/student/ai-quota'),
        api.get('/student/doubts'),
      ]);
      if (qRes.data?.doubt_solver_agent) {
        setQuota(qRes.data.doubt_solver_agent);
      }
      setThreads(tRes.data || []);
    } catch {}
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<OpenDoubtPayload>).detail || {};
      setOpen(true);
      setView('chat');
      setThreadId(null);
      setMessages([]);
      setIsResolved(false);
      setDomain(detail.domain || 'Artificial Intelligence');
      setLessonTitle(detail.lessonTitle || '');
      setCourseId(detail.courseId);
      setMilestoneId(detail.milestoneId);
      setExamQuestionId(detail.examQuestionId);
      setExamContext(detail.examContext || '');
      setQuestion(detail.initialQuestion || '');
      setError(null);
      loadQuotaAndThreads();
    };
    window.addEventListener('nexora:open-doubt', handler);
    return () => window.removeEventListener('nexora:open-doubt', handler);
  }, []);

  const openHistoryThread = async (tid: number) => {
    try {
      const res = await api.get(`/student/doubts/${tid}`);
      setThreadId(res.data.id);
      setDomain(res.data.domain || 'Computer Science');
      setLessonTitle(res.data.lesson_title || '');
      setStyle(res.data.explanation_style || 'Simple Intuition');
      setIsResolved(Boolean(res.data.is_resolved));
      setMessages(res.data.messages || []);
      setView('chat');
    } catch {
      setError('Failed to load doubt thread.');
    }
  };

  const handleAsk = async (promptOverride?: string) => {
    const q = (promptOverride ?? question).trim();
    if (q.length < 3 || asking) return;
    setAsking(true);
    setError(null);
    const optimisticId = Date.now();
    setMessages((prev) => [...prev, { id: optimisticId, role: 'student', content: q, explanation_style: style }]);
    if (!promptOverride) setQuestion('');

    try {
      const res = await api.post('/student/doubts/ask', {
        thread_id: threadId,
        question: q,
        domain,
        lesson_title: lessonTitle,
        course_id: courseId,
        milestone_id: milestoneId,
        exam_question_id: examQuestionId,
        exam_context: examContext,
        explanation_style: style,
      });
      setThreadId(res.data.thread_id);
      setMessages((prev) => [...prev, res.data.message]);
      loadQuotaAndThreads();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'AI Mentor could not answer right now.');
    } finally {
      setAsking(false);
    }
  };

  const handleResolve = async () => {
    if (!threadId) return;
    try {
      const res = await api.patch(`/student/doubts/${threadId}/resolve`);
      setIsResolved(Boolean(res.data.is_resolved));
      loadQuotaAndThreads();
    } catch {}
  };

  return (
    <>
      {/* Floating launcher button */}
      {!open && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            loadQuotaAndThreads();
          }}
          className="fixed bottom-6 right-6 z-40 px-4 py-3 rounded-full bg-[#0F766E] hover:bg-teal-700 text-white shadow-lg flex items-center gap-2 text-xs font-bold transition"
        >
          <HelpCircle className="h-4 w-4" /> Ask AI Doubt
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="w-full max-w-lg bg-white h-full flex flex-col shadow-2xl">
            {/* Header */}
            <div className="p-4 bg-[#0B1F3A] text-white flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-teal-300 text-[11px] font-bold uppercase">
                  <Sparkles className="h-3.5 w-3.5" /> Contextual AI Study Mentor
                </div>
                <div className="text-sm font-bold truncate max-w-[300px]">
                  {lessonTitle ? `${domain} • ${lessonTitle}` : domain}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setView(view === 'chat' ? 'history' : 'chat')}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs flex items-center gap-1"
                  title="Past Doubts"
                >
                  <History className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {view === 'history' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold uppercase text-slate-500">Saved Doubt Threads ({threads.length})</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setThreadId(null);
                      setMessages([]);
                      setView('chat');
                    }}
                    className="text-xs font-semibold text-[#0F766E] hover:underline"
                  >
                    + New Doubt
                  </button>
                </div>
                {threads.length === 0 ? (
                  <p className="text-xs text-slate-500">No doubt history yet. Ask your first question!</p>
                ) : (
                  threads.map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => openHistoryThread(t.id)}
                      className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-[#0F766E] space-y-1 transition"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#0B1F3A] truncate">{t.title}</span>
                        {t.is_resolved && (
                          <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[#0F766E] text-[10px] font-bold">
                            Resolved
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.domain} {t.lesson_title ? `• ${t.lesson_title}` : ''} • {t.message_count} msgs
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <>
                {/* Explanation Style Selector + Resolve */}
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {STYLES.map((s) => (
                      <button
                        type="button"
                        key={s}
                        onClick={() => setStyle(s)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                          style === s
                            ? 'bg-[#0F766E] text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  {threadId && (
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">Thread #{threadId}</span>
                      <button
                        type="button"
                        onClick={handleResolve}
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isResolved ? 'text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isResolved ? 'Resolved' : 'Mark Resolved'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Chat Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {messages.length === 0 && (
                    <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 text-xs text-slate-700 space-y-2">
                      <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                        <MessageSquare className="h-4 w-4 text-[#0F766E]" /> Ask anything about your syllabus, labs, or coding doubts
                      </div>
                      <p>
                        Pick an explanation style above — e.g. <strong>University Exam Ready</strong> for 5M/10M answers or <strong>Code Walkthrough</strong> for practical debugging — and test yourself with the instant Quick Check!
                      </p>
                      {examContext && (
                        <div className="p-2 rounded-lg bg-white border border-amber-200 text-[11px] text-amber-900">
                          Loaded Exam Question Context
                        </div>
                      )}
                    </div>
                  )}

                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.role === 'student' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[92%] rounded-2xl p-3.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          m.role === 'student'
                            ? 'bg-[#0B1F3A] text-white'
                            : 'bg-slate-100 text-slate-800 border border-slate-200'
                        }`}
                      >
                        {m.cache_hit && (
                          <span className="inline-block mb-1.5 px-2 py-0.5 rounded bg-teal-100 text-[#0F766E] text-[10px] font-bold">
                            Instant FAQ Answer (0 Quota Used)
                          </span>
                        )}
                        <div>{m.content}</div>

                        {/* Quick Self-Check Quiz */}
                        {m.role === 'assistant' && m.quick_check?.question && (
                          <div className="mt-3 pt-3 border-t border-slate-300/70 space-y-2">
                            <div className="font-bold text-[#0B1F3A]">
                              Quick Self-Check: {m.quick_check.question}
                            </div>
                            <div className="space-y-1">
                              {(m.quick_check.options || []).map((optText, i) => {
                                const letter = ['A', 'B', 'C', 'D'][i];
                                const picked = quickChecks[m.id];
                                const isPicked = picked === letter;
                                const isCorrect = letter === m.quick_check?.correct_option;
                                return (
                                  <button
                                    type="button"
                                    key={letter}
                                    onClick={() => setQuickChecks({ ...quickChecks, [m.id]: letter })}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-[11px] transition ${
                                      picked
                                        ? isCorrect
                                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                                          : isPicked
                                          ? 'bg-rose-50 border-rose-400 text-rose-900'
                                          : 'bg-white border-slate-200 opacity-70'
                                        : 'bg-white border-slate-200 hover:border-[#0F766E]'
                                    }`}
                                  >
                                    <strong>{letter}.</strong> {optText}
                                  </button>
                                );
                              })}
                            </div>
                            {quickChecks[m.id] && m.quick_check.explanation && (
                              <p className="text-[11px] text-[#0F766E] font-medium">
                                {m.quick_check.explanation}
                              </p>
                            )}
                          </div>
                        )}

                        {m.role === 'assistant' && m.quick_check?.citations && m.quick_check.citations.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-slate-200/80 space-y-1">
                            <div className="text-[10px] font-bold uppercase text-slate-500">
                              Grounded Syllabus &amp; Doc Sources
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {m.quick_check.citations.map((cit, idx) =>
                                cit.url && cit.url.startsWith('http') ? (
                                  <a
                                    key={idx}
                                    href={cit.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-[10px] font-semibold text-[#0F766E] hover:bg-teal-100"
                                  >
                                    <span>{cit.title}</span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </a>
                                ) : (
                                  <span
                                    key={idx}
                                    className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700"
                                  >
                                    {cit.title}
                                    {cit.unit_title ? ` (${cit.unit_title})` : ''}
                                  </span>
                                )
                              )}
                            </div>
                          </div>
                        )}

                        {m.role === 'assistant' && m.quick_check?.follow_ups && m.quick_check.follow_ups.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {m.quick_check.follow_ups.map((fp, idx) => (
                              <button
                                type="button"
                                key={idx}
                                onClick={() => handleAsk(fp)}
                                className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[10px] font-semibold text-[#0B1F3A] hover:border-[#0F766E]"
                              >
                                {fp}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {asking && (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin text-[#0F766E]" /> Mentor is thinking...
                    </div>
                  )}
                  {error && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {error}
                    </div>
                  )}
                </div>

                {/* Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAsk();
                  }}
                  className="p-3 border-t border-slate-200 bg-white space-y-2"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Type your doubt here..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                    <button
                      type="submit"
                      disabled={asking || question.trim().length < 3}
                      className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1"
                    >
                      <Send className="h-3.5 w-3.5" /> Ask
                    </button>
                  </div>
                  {quota && (
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Grounded in your Department Syllabus</span>
                      <span>
                        Daily Doubts Left: <strong>{quota.remaining}/{quota.limit}</strong>
                      </span>
                    </div>
                  )}
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
