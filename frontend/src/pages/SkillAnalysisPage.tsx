import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  HelpCircle,
  Layers,
  Lightbulb,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { triggerOpenDoubtDrawer } from '../components/DoubtDrawer';
import api from '../services/api';
import { ExamDetail, ExamReport, ExamSummary, Question } from '../types';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';

interface BlueprintSection {
  section_name: string;
  question_count: number;
  difficulty: string;
  question_format: string;
  marks_per_question: number;
  topic_hint: string;
}

interface ExamBlueprintItem {
  id: number;
  title: string;
  domain: string;
  duration_minutes: number;
  description: string;
  sections: BlueprintSection[];
  total_questions: number;
  total_marks: number;
  attempts_count: number;
  latest_score?: number | null;
  latest_attempt_id?: number | null;
  score_trend: number[];
}

export const SkillAnalysisPage: React.FC = () => {
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [blueprints, setBlueprints] = useState<ExamBlueprintItem[]>([]);
  const [domainFilter, setDomainFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active Exam Runner state
  const [activeExam, setActiveExam] = useState<ExamDetail | null>(null);
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const [lastBlueprintId, setLastBlueprintId] = useState<number | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Interactive Practice controls
  const [hintLevel, setHintLevel] = useState<Record<number, number>>({});
  const [practiceFeedback, setPracticeFeedback] = useState<
    Record<number, { is_correct: boolean; correct_answer: string; explanation: string }>
  >({});
  const [checkingPractice, setCheckingPractice] = useState(false);

  // Report View state
  const [report, setReport] = useState<ExamReport | null>(null);

  // Tabs & Generator state
  const [searchParams] = useSearchParams();
  const initialWish = searchParams.get('wish') || '';
  const initialTabParam = searchParams.get('tab');
  const initialRoleParam = searchParams.get('role') || '';
  const initialMilestoneId = searchParams.get('milestoneId') ? Number(searchParams.get('milestoneId')) : undefined;

  const [examTab, setExamTab] = useState<'blueprints' | 'custom' | 'saved' | 'interview'>(
    initialTabParam === 'interview' ? 'interview' : initialWish ? 'custom' : 'blueprints'
  );
  const [selectedMode, setSelectedMode] = useState<'exam' | 'practice'>(initialWish ? 'practice' : 'exam');
  const [focusWeakSkills, setFocusWeakSkills] = useState(false);
  const [startingBpId, setStartingBpId] = useState<number | null>(null);

  // Mock Interview & STAR Coach state
  const [intRole, setIntRole] = useState(initialRoleParam || 'Full Stack Developer');
  const [intRound, setIntRound] = useState('HR / Behavioral');
  const [intQuestion, setIntQuestion] = useState('');
  const [intStarTip, setIntStarTip] = useState('');
  const [intFocusSkills, setIntFocusSkills] = useState<string[]>([]);
  const [intAnswer, setIntAnswer] = useState('');
  const [intLoadingQ, setIntLoadingQ] = useState(false);
  const [intEvaluating, setIntEvaluating] = useState(false);
  const [intResult, setIntResult] = useState<{
    clarity_score: number;
    star_score: number;
    confidence_score: number;
    overall_score: number;
    strengths: string[];
    improvements: string[];
    sharper_version: string;
  } | null>(null);
  const [intHistory, setIntHistory] = useState<{
    average_score: number;
    sessions_count: number;
    sessions: {
      id: number;
      target_role: string;
      round_type: string;
      question: string;
      overall_score: number;
      created_at: string;
    }[];
  } | null>(null);
  const [listening, setListening] = useState(false);

  const loadInterviewHistory = async () => {
    try {
      const res = await api.get('/student/interviews');
      setIntHistory(res.data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadInterviewHistory();
  }, []);

  const handleGetInterviewQuestion = async () => {
    setIntLoadingQ(true);
    setError(null);
    setIntResult(null);
    try {
      const res = await api.post('/student/interviews/question', {
        target_role: intRole,
        round_type: intRound,
      });
      setIntQuestion(res.data.question);
      setIntStarTip(res.data.star_tip || '');
      setIntFocusSkills(res.data.focus_skills || []);
      setIntAnswer('');
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not generate interview question.');
    } finally {
      setIntLoadingQ(false);
    }
  };

  const handleEvaluateInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!intQuestion || intAnswer.trim().length < 10) return;
    setIntEvaluating(true);
    setError(null);
    try {
      const res = await api.post('/student/interviews/evaluate', {
        target_role: intRole,
        round_type: intRound,
        question: intQuestion,
        answer_text: intAnswer.trim(),
      });
      setIntResult(res.data);
      loadInterviewHistory();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not evaluate your interview answer.');
    } finally {
      setIntEvaluating(false);
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice dictation is not supported in this browser. Please type your response.');
      return;
    }
    if (listening) return;
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setIntAnswer((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.start();
  };

  const [genDomain, setGenDomain] = useState(searchParams.get('domain') || 'Artificial Intelligence');
  const [genWish, setGenWish] = useState(initialWish);
  const [genDifficulty, setGenDifficulty] = useState('Intermediate');
  const [genCount, setGenCount] = useState(5);
  const [generatingExam, setGeneratingExam] = useState(false);

  const initRunnerAnswers = (questions: Question[]) => {
    const initial: Record<number, string> = {};
    questions.forEach((q) => {
      if (q.question_format === 'ordering' && q.scrambled_steps?.length) {
        initial[q.id] = JSON.stringify(q.scrambled_steps);
      } else if (q.question_format === 'matching' && q.left_items?.length) {
        const initMap: Record<string, string> = {};
        q.left_items.forEach((l) => {
          initMap[l] = '';
        });
        initial[q.id] = JSON.stringify(initMap);
      }
    });
    return initial;
  };

  const fetchExams = async () => {
    setLoading(true);
    setError(null);
    try {
      const [exRes, bpRes] = await Promise.all([
        api.get<ExamSummary[]>('/student/exams', { params: { domain: domainFilter } }),
        api.get<ExamBlueprintItem[]>('/student/exam-blueprints'),
      ]);
      setExams(exRes.data);
      setBlueprints(bpRes.data || []);
    } catch {
      setError('Could not load mock exams and patterns.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExams();
  }, [domainFilter]);

  useEffect(() => {
    if (!activeExam || activeExam.mode === 'practice' || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExam, secondsLeft]);

  const handleStartBlueprint = async (bpId: number, modeOverride?: 'exam' | 'practice') => {
    const runMode = modeOverride || selectedMode;
    setStartingBpId(bpId);
    setError(null);
    try {
      const res = await api.post<ExamDetail>(`/student/exam-blueprints/${bpId}/start`, {
        mode: runMode,
        focus_weak_skills: focusWeakSkills,
      });
      setReport(null);
      setLastBlueprintId(bpId);
      setActiveExam(res.data);
      setAttemptId(res.data.attempt_id || null);
      setCurrentIdx(0);
      setAnswers(initRunnerAnswers(res.data.questions));
      setHintLevel({});
      setPracticeFeedback({});
      setSecondsLeft(res.data.duration_minutes * 60);
      setConfirmOpen(false);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not generate fresh paper for this pattern.');
    } finally {
      setStartingBpId(null);
    }
  };

  const handleGenerateCustomExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingExam(true);
    setError(null);
    try {
      const genRes = await api.post<ExamDetail>('/student/exams/generate', {
        domain: genDomain,
        topic_wish: genWish,
        difficulty: genDifficulty,
        num_questions: genCount,
        mode: selectedMode,
        milestone_id: initialMilestoneId,
      });
      let attId = genRes.data.attempt_id;
      if (!attId) {
        const startRes = await api.post<{ attempt_id: number }>(`/student/exams/${genRes.data.id}/start`);
        attId = startRes.data.attempt_id;
      }
      setReport(null);
      setLastBlueprintId(null);
      setActiveExam(genRes.data);
      setAttemptId(attId);
      setCurrentIdx(0);
      setAnswers(initRunnerAnswers(genRes.data.questions));
      setHintLevel({});
      setPracticeFeedback({});
      setSecondsLeft(genRes.data.duration_minutes * 60);
      setConfirmOpen(false);
      fetchExams();
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          (err?.code === 'ECONNABORTED'
            ? 'Exam generation timed out. Please try again.'
            : 'Failed to generate custom AI exam. Please try again.')
      );
    } finally {
      setGeneratingExam(false);
    }
  };

  const handleStartExam = async (examId: number) => {
    try {
      const [detailRes, startRes] = await Promise.all([
        api.get<ExamDetail>(`/student/exams/${examId}`),
        api.post<{ attempt_id: number }>(`/student/exams/${examId}/start`),
      ]);
      setReport(null);
      setLastBlueprintId(null);
      setActiveExam({ ...detailRes.data, mode: selectedMode });
      setAttemptId(startRes.data.attempt_id);
      setCurrentIdx(0);
      setAnswers(initRunnerAnswers(detailRes.data.questions));
      setHintLevel({});
      setPracticeFeedback({});
      setSecondsLeft(detailRes.data.duration_minutes * 60);
      setConfirmOpen(false);
    } catch {
      setError('Failed to start the mock exam.');
    }
  };

  const handleViewReport = async (repAttemptId: number) => {
    try {
      const res = await api.get<ExamReport>(`/student/exams/attempts/${repAttemptId}/report`);
      setReport(res.data);
      setActiveExam(null);
    } catch {
      setError('Could not load the exam report.');
    }
  };

  const handleCheckPracticeQuestion = async (q: Question) => {
    if (!activeExam || !attemptId) return;
    setCheckingPractice(true);
    try {
      const res = await api.post(`/student/exams/${activeExam.id}/practice-check`, {
        attempt_id: attemptId,
        question_id: q.id,
        selected_option: answers[q.id] || '',
      });
      setPracticeFeedback((prev) => ({ ...prev, [q.id]: res.data }));
    } catch {
      setError('Practice check only works on generated / pattern-based papers.');
    } finally {
      setCheckingPractice(false);
    }
  };

  const handleSubmitExam = async () => {
    if (!activeExam || !attemptId || submitting) return;
    setSubmitting(true);
    try {
      const payload = {
        attempt_id: attemptId,
        answers: activeExam.questions.map((q) => ({
          question_id: q.id,
          selected_option: answers[q.id] || '',
        })),
      };
      const res = await api.post<ExamReport>(`/student/exams/${activeExam.id}/submit`, payload);
      setReport(res.data);
      setActiveExam(null);
      setConfirmOpen(false);
      fetchExams();
    } catch {
      setError('Failed to submit exam answers.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // 1. Report View
  if (report) {
    const r = report.report;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setReport(null)}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B1F3A] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Mock Exams &amp; Patterns
          </button>
          {lastBlueprintId && (
            <button
              type="button"
              onClick={() => handleStartBlueprint(lastBlueprintId)}
              disabled={startingBpId === lastBlueprintId}
              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retake Same Pattern (New Varying Questions)
            </button>
          )}
        </div>

        <div className="card-surface p-6 sm:p-8 bg-[#0B1F3A] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
              Skill Analysis Report • {report.domain}
            </span>
            <h2 className="text-2xl font-bold mt-1">{report.exam_title}</h2>
            <p className="text-sm text-slate-300 mt-1">
              Answered {r.correct_count} of {r.total_questions} questions correctly (Proficiency auto-updated on ≥70% skills)
            </p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-4xl font-extrabold text-teal-300">{report.score}%</div>
            <div className="text-xs text-slate-300">Weighted Score</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 card-surface p-6">
            <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Skill-Wise Performance</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.skill_breakdown} margin={{ top: 5, right: 16, left: -16, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="skill" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="score" fill="#1E3A8A" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 card-surface p-6 space-y-5">
            <div>
              <h4 className="text-sm font-bold text-[#0F766E] mb-2">Strengths</h4>
              <div className="flex flex-wrap gap-2">
                {r.strengths.length > 0 ? (
                  r.strengths.map((s) => (
                    <span key={s} className="px-3 py-1 rounded-lg bg-teal-50 text-[#0F766E] text-xs font-semibold">
                      {s}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-500">Complete more topics to build verified strengths.</span>
                )}
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-amber-700 mb-2">Weak Areas</h4>
              <div className="flex flex-wrap gap-2">
                {r.weak_areas.length > 0 ? (
                  r.weak_areas.map((w) => (
                    <span key={w} className="px-3 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-semibold">
                      {w}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-500">No weak areas in this assessment!</span>
                )}
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-[#0B1F3A] mb-2">Suggested Next Steps</h4>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {r.next_steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Question Review with Inline Doubt Trigger */}
        <div className="card-surface p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A]">Question Breakdown &amp; AI Doubt Clarification</h3>
          {r.question_review.map((q, idx) => (
            <div key={q.question_id} className="p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-[#0B1F3A]">
                  Q{idx + 1}. {q.question_text}
                </p>
                {q.is_correct ? (
                  <CheckCircle2 className="h-5 w-5 text-[#0F766E] shrink-0" />
                ) : (
                  <XCircle className="h-5 w-5 text-red-500 shrink-0" />
                )}
              </div>
              <p className="text-xs text-slate-600">
                Your answer: <span className="font-semibold">{q.selected_option}</span> • Correct:{' '}
                <span className="font-semibold text-[#0F766E]">{q.correct_option}</span> • Skill: {q.skill_tag}
              </p>
              <p className="text-xs text-slate-500">{q.explanation}</p>
              {!q.is_correct && (
                <button
                  type="button"
                  onClick={() =>
                    triggerOpenDoubtDrawer({
                      domain: report.domain,
                      lessonTitle: q.skill_tag,
                      examQuestionId: q.question_id,
                      examContext: `Question: ${q.question_text}\nStudent selected: ${q.selected_option}\nCorrect: ${q.correct_option}\nExplanation: ${q.explanation}`,
                      initialQuestion: `Why is ${q.correct_option} right instead of ${q.selected_option} for: ${q.question_text}`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-50 text-[#0F766E] hover:bg-teal-100 text-xs font-semibold"
                >
                  <HelpCircle className="h-3.5 w-3.5" /> Why was my answer wrong? (Ask AI Doubt)
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 2. Active Interactive Exam / Practice Runner
  if (activeExam) {
    const q = activeExam.questions[currentIdx];
    const qFmt = q.question_format || 'mcq';
    const isPractice = activeExam.mode === 'practice';
    const answeredCount = Object.keys(answers).filter((k) => {
      const val = answers[Number(k)];
      return Boolean(val && val.trim());
    }).length;
    const revealedCount = hintLevel[q.id] || 0;
    const fb = practiceFeedback[q.id];

    const moveOrderingStep = (stepIdx: number, dir: -1 | 1) => {
      let arr: string[] = q.scrambled_steps || [];
      try {
        if (answers[q.id]) arr = JSON.parse(answers[q.id]);
      } catch {}
      const targetIdx = stepIdx + dir;
      if (targetIdx < 0 || targetIdx >= arr.length) return;
      const copy = [...arr];
      [copy[stepIdx], copy[targetIdx]] = [copy[targetIdx], copy[stepIdx]];
      setAnswers({ ...answers, [q.id]: JSON.stringify(copy) });
    };

    let currentOrder: string[] = q.scrambled_steps || [];
    if (qFmt === 'ordering' && answers[q.id]) {
      try {
        currentOrder = JSON.parse(answers[q.id]);
      } catch {}
    }

    let currentMatch: Record<string, string> = {};
    if (qFmt === 'matching' && answers[q.id]) {
      try {
        currentMatch = JSON.parse(answers[q.id]);
      } catch {}
    }

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-[#1E3A8A] text-[10px] font-bold uppercase">
                {q.section_name || 'Assessment'} • {q.marks || 1} Mark(s)
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                  isPractice ? 'bg-teal-50 text-[#0F766E]' : 'bg-amber-50 text-amber-800'
                }`}
              >
                {isPractice ? 'Interactive Practice Mode' : 'Timed Exam Mode'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-[#0B1F3A]">{activeExam.title}</h2>
            <p className="text-xs text-slate-500">
              Question {currentIdx + 1} of {activeExam.questions.length} • Skill: {q.skill_tag}
            </p>
          </div>
          {!isPractice ? (
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">
              <Clock className="h-4 w-4" />
              {formatTime(secondsLeft)}
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                triggerOpenDoubtDrawer({
                  domain: activeExam.domain,
                  lessonTitle: q.skill_tag,
                  examQuestionId: q.id,
                  examContext: `Question: ${q.question_text}\nCode: ${q.code_snippet || 'N/A'}`,
                  initialQuestion: `Explain the concept behind this question without spoiling directly: ${q.question_text}`,
                })
              }
              className="px-3 py-2 rounded-xl bg-teal-50 text-[#0F766E] border border-teal-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <HelpCircle className="h-4 w-4" /> Ask Doubt
            </button>
          )}
        </div>

        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#0F766E] transition-all"
            style={{ width: `${((currentIdx + 1) / activeExam.questions.length) * 100}%` }}
          />
        </div>

        {/* Question Canvas */}
        <div className="card-surface p-6 sm:p-8 space-y-5">
          <h3 className="text-lg font-semibold text-[#0B1F3A] leading-snug">{q.question_text}</h3>

          {q.code_snippet && (
            <pre className="p-4 rounded-xl bg-slate-900 text-teal-200 text-xs font-mono overflow-x-auto leading-relaxed">
              {q.code_snippet}
            </pre>
          )}

          {/* Format 1 & 2: MCQ or Code Trace */}
          {(qFmt === 'mcq' || qFmt === 'code_trace') && (
            <div className="space-y-3">
              {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                const optionText =
                  opt === 'A' ? q.option_a : opt === 'B' ? q.option_b : opt === 'C' ? q.option_c : q.option_d;
                const selected = answers[q.id] === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAnswers({ ...answers, [q.id]: opt })}
                    className={`w-full text-left p-4 rounded-xl border text-sm transition flex items-center gap-3 ${
                      selected
                        ? 'border-[#0F766E] bg-teal-50/70 text-[#0B1F3A] font-semibold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span
                      className={`h-7 w-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                        selected ? 'bg-[#0F766E] text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {opt}
                    </span>
                    <span>{optionText}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Format 3: Interactive Step Ordering */}
          {qFmt === 'ordering' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-500">
                Use the arrows to arrange these steps into the correct execution order (Top = Step 1):
              </div>
              {currentOrder.map((stepText, sIdx) => (
                <div key={sIdx} className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-[#0B1F3A]">
                    <span className="inline-block w-6 text-[#0F766E] font-bold">#{sIdx + 1}</span>
                    {stepText}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={sIdx === 0}
                      onClick={() => moveOrderingStep(sIdx, -1)}
                      className="p-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={sIdx === currentOrder.length - 1}
                      onClick={() => moveOrderingStep(sIdx, 1)}
                      className="p-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Format 4: Concept Matching */}
          {qFmt === 'matching' && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-500">Match each concept on the left with its best pair:</div>
              {(q.left_items || []).map((leftText, lIdx) => (
                <div key={lIdx} className="p-3 rounded-xl border border-slate-200 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div className="text-xs font-bold text-[#0B1F3A]">{leftText}</div>
                  <select
                    value={currentMatch[leftText] || ''}
                    onChange={(e) => {
                      const next = { ...currentMatch, [leftText]: e.target.value };
                      setAnswers({ ...answers, [q.id]: JSON.stringify(next) });
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="">Select match...</option>
                    {(q.right_options || []).map((rOpt, rIdx) => (
                      <option key={rIdx} value={rOpt}>{rOpt}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}

          {/* Progressive Hints & Instant Check (Practice Mode) */}
          {isPractice && (
            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                {q.hints && q.hints.length > 0 && revealedCount < q.hints.length && (
                  <button
                    type="button"
                    onClick={() => setHintLevel({ ...hintLevel, [q.id]: revealedCount + 1 })}
                    className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    Reveal Hint ({revealedCount}/{q.hints.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCheckPracticeQuestion(q)}
                  disabled={checkingPractice}
                  className="px-3.5 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
                >
                  {checkingPractice ? 'Checking...' : 'Check Answer'}
                </button>
              </div>

              {revealedCount > 0 && q.hints && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  {q.hints.slice(0, revealedCount).map((h, i) => (
                    <div key={i}><strong>Hint {i + 1}:</strong> {h}</div>
                  ))}
                </div>
              )}

              {fb && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                    fb.is_correct
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="font-bold">
                    {fb.is_correct ? 'Correct!' : `Not quite — Correct answer: ${fb.correct_answer}`}
                  </div>
                  <div>{fb.explanation}</div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => i - 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" /> Previous
            </button>

            {currentIdx < activeExam.questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => i + 1)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A]"
              >
                Next <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-teal-700"
              >
                Finish &amp; Analyze ({answeredCount}/{activeExam.questions.length})
              </button>
            )}
          </div>
        </div>

        {confirmOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="card-surface p-6 max-w-md w-full space-y-4">
              <div className="flex items-center gap-2.5 text-[#0B1F3A]">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                <h3 className="text-lg font-bold">Submit Assessment?</h3>
              </div>
              <p className="text-sm text-slate-600">
                You answered {answeredCount} of {activeExam.questions.length} items. Skill Analysis Agent will score and update your verified skills.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Review
                </button>
                <button
                  onClick={handleSubmitExam}
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-teal-700"
                >
                  {submitting ? 'Analyzing...' : 'Confirm & Submit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 3. Exam Hub View
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExamTab('blueprints')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              examTab === 'blueprints'
                ? 'bg-[#0B1F3A] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers className="h-4 w-4" /> Same-Pattern Varying Tests ({blueprints.length})
          </button>
          <button
            type="button"
            onClick={() => setExamTab('custom')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              examTab === 'custom'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="h-4 w-4" /> Custom AI Generator
          </button>
          <button
            type="button"
            onClick={() => setExamTab('saved')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              examTab === 'saved'
                ? 'bg-[#1E3A8A] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Target className="h-4 w-4" /> Past Papers ({exams.length})
          </button>
          <button
            type="button"
            onClick={() => setExamTab('interview')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
              examTab === 'interview'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <MessageSquare className="h-4 w-4" /> Interview &amp; Comm Coach
          </button>
        </div>

        {/* Mode Toggle: Timed Exam vs Interactive Practice */}
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSelectedMode('exam')}
            className={`px-3 py-1.5 rounded-lg ${selectedMode === 'exam' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'}`}
          >
            Timed Exam Mode
          </button>
          <button
            type="button"
            onClick={() => setSelectedMode('practice')}
            className={`px-3 py-1.5 rounded-lg ${selectedMode === 'practice' ? 'bg-[#0F766E] text-white' : 'text-slate-600'}`}
          >
            Interactive Practice (Hints + Check)
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>
      )}

      {/* TAB 1: Fixed-Pattern Varying Question Blueprints */}
      {examTab === 'blueprints' && (
        <div className="space-y-4">
          <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-3 bg-teal-50/40 border border-teal-200">
            <div className="text-xs text-slate-700">
              <strong className="text-[#0B1F3A]">Same Exam Pattern, New Questions Every Attempt:</strong> Section structure, marks, and formats stay consistent so you track true progress without memorizing repeated answers.
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
              <input
                type="checkbox"
                checked={focusWeakSkills}
                onChange={(e) => setFocusWeakSkills(e.target.checked)}
                className="rounded border-slate-300 text-[#0F766E]"
              />
              <span>Focus 40% on My Weak Skills</span>
            </label>
          </div>

          {loading ? (
            <LoadingSkeleton count={3} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {blueprints.map((bp) => (
                <div key={bp.id} className="card-surface p-6 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-[#1E3A8A] font-semibold">
                        {bp.domain}
                      </span>
                      <span className="text-slate-500 font-semibold">
                        {bp.total_questions} Qs • {bp.total_marks} Marks • {bp.duration_minutes} mins
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#0B1F3A]">{bp.title}</h3>
                    <p className="text-xs text-slate-600">{bp.description}</p>

                    <div className="space-y-1.5">
                      {bp.sections.map((sec, idx) => (
                        <div key={idx} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                          <span className="font-semibold text-[#0B1F3A]">{sec.section_name}</span>
                          <span className="text-slate-600 uppercase">
                            {sec.question_count}× {sec.question_format.replace('_', ' ')} ({sec.marks_per_question}M)
                          </span>
                        </div>
                      ))}
                    </div>

                    {bp.attempts_count > 0 && (
                      <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#0F766E] inline-flex items-center gap-1">
                            <TrendingUp className="h-3.5 w-3.5" /> Attempts: {bp.attempts_count} • Latest: {bp.latest_score}%
                          </span>
                          {bp.latest_attempt_id && (
                            <button
                              type="button"
                              onClick={() => handleViewReport(bp.latest_attempt_id!)}
                              className="font-bold text-[#0B1F3A] hover:underline"
                            >
                              Last Report
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {bp.score_trend.map((sc, i) => (
                            <span key={i} className="px-2 py-0.5 rounded bg-white text-[10px] font-bold text-slate-700 border border-teal-200">
                              #{i + 1}: {sc}%
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={startingBpId === bp.id}
                    onClick={() => handleStartBlueprint(bp.id)}
                    className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {startingBpId === bp.id ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Generating Fresh Paper...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4" />
                        {bp.attempts_count > 0
                          ? `Retake Same Pattern (${selectedMode === 'practice' ? 'Practice' : 'Exam'})`
                          : `Start ${selectedMode === 'practice' ? 'Practice Mode' : 'Timed Exam'}`}
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Dynamic Custom AI Exam Generator */}
      {examTab === 'custom' && (
        <div className="card-surface p-6 border border-teal-200 bg-teal-50/30">
          <div className="flex items-start gap-3 mb-4">
            <div className="p-2 rounded-xl bg-[#0F766E] text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Generate Custom Interactive Assessment ({selectedMode === 'practice' ? 'Practice Mode' : 'Timed Exam'})
              </h2>
              <p className="text-xs text-slate-600">
                Creates fresh, non-repeating questions (including Code Trace &amp; Hints) tailored to your custom topic wish.
              </p>
            </div>
          </div>

          <form onSubmit={handleGenerateCustomExam} className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <select value={genDomain} onChange={(e) => setGenDomain(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              <option value="Artificial Intelligence">Artificial Intelligence</option>
              <option value="Data Science">Data Science</option>
              <option value="Web Development">Web Development</option>
              <option value="Cloud Computing">Cloud Computing</option>
              <option value="Cybersecurity">Cybersecurity</option>
              <option value="Software Engineering">Software Engineering</option>
            </select>

            <select value={genDifficulty} onChange={(e) => setGenDifficulty(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>

            <select value={genCount} onChange={(e) => setGenCount(Number(e.target.value))} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              <option value={5}>5 Questions</option>
              <option value={8}>8 Questions</option>
              <option value={10}>10 Questions</option>
            </select>

            <button
              type="submit"
              disabled={generatingExam}
              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
            >
              {generatingExam ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Generating...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Generate &amp; Start
                </>
              )}
            </button>

            <input
              type="text"
              value={genWish}
              onChange={(e) => setGenWish(e.target.value)}
              placeholder="What topics do you want tested? e.g., PyTorch tensors + RAG, or REST APIs & Docker"
              className="md:col-span-4 px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            />
          </form>
        </div>
      )}

      {/* TAB 3: Past & Saved Papers */}
      {examTab === 'saved' && (
        <>
          <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Generated &amp; Catalog Assessments</h2>
              <p className="text-xs text-slate-500">Review earlier generated papers or retake them in Practice/Exam mode.</p>
            </div>
            <select
              aria-label="Filter exams by domain"
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="all">All Domains</option>
              <option value="Artificial Intelligence">Artificial Intelligence</option>
              <option value="Web Development">Web Development</option>
              <option value="Cloud Computing">Cloud Computing</option>
              <option value="Software Engineering">Software Engineering</option>
            </select>
          </div>

          {loading ? (
            <LoadingSkeleton count={3} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {exams.map((exam) => (
                <div key={exam.id} className="card-surface p-6 flex flex-col justify-between space-y-5">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-3">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-[#1E3A8A] font-semibold">
                        {exam.domain}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                        {exam.difficulty}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#0B1F3A]">{exam.title}</h3>
                    <div className="flex items-center gap-4 mt-3 text-xs text-slate-600">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {exam.duration_minutes} mins
                      </span>
                      <span className="flex items-center gap-1">
                        <Target className="h-3.5 w-3.5" /> {exam.total_questions} Questions
                      </span>
                    </div>

                    {exam.latest_score !== null && exam.latest_score !== undefined && (
                      <div className="mt-4 p-3 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#0F766E]">Last Score: {exam.latest_score}%</span>
                        {exam.latest_attempt_id && (
                          <button
                            onClick={() => handleViewReport(exam.latest_attempt_id!)}
                            className="font-bold text-[#0B1F3A] hover:underline"
                          >
                            View Report
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => handleStartExam(exam.id)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition"
                  >
                    <Play className="h-4 w-4" />
                    Start Assessment
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* TAB 4: AI Mock Interview & STAR Communication Coach */}
      {examTab === 'interview' && (
        <div className="space-y-6">
          <div className="card-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-[#0F766E]" /> AI Mock Interview &amp; STAR Coach
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Practice HR, Behavioral, and Project Walkthrough rounds. Evaluated on Clarity, STAR structure, and Confidence.
                </p>
              </div>
              {intHistory && intHistory.sessions_count > 0 && (
                <span className="px-3 py-1 rounded-full bg-teal-50 text-[#0F766E] text-xs font-bold">
                  Avg Interview Readiness: {intHistory.average_score}% ({intHistory.sessions_count} sessions)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={intRole}
                onChange={(e) => setIntRole(e.target.value)}
                placeholder="Target Role (e.g. Backend Developer)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <select
                value={intRound}
                onChange={(e) => setIntRound(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="HR / Behavioral">HR / Behavioral (STAR)</option>
                <option value="Technical Explanation">Technical Explanation</option>
                <option value="Project Walkthrough">Project Walkthrough</option>
              </select>
              <button
                type="button"
                onClick={handleGetInterviewQuestion}
                disabled={intLoadingQ}
                className="px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#1E3A8A] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                {intLoadingQ ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {intLoadingQ ? 'Generating...' : 'Get Interview Question'}
              </button>
            </div>

            {intQuestion && (
              <form onSubmit={handleEvaluateInterview} className="space-y-4 pt-3 border-t border-slate-200">
                <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">{intRound} Prompt</div>
                  <p className="text-sm font-semibold text-[#0B1F3A]">{intQuestion}</p>
                  {intStarTip && <p className="text-xs text-slate-600">Tip: {intStarTip}</p>}
                  {intFocusSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {intFocusSkills.map((s) => (
                        <span key={s} className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-[11px] font-medium text-[#1E3A8A]">
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-600">Your Answer (STAR Format)</label>
                    <button
                      type="button"
                      onClick={toggleVoiceInput}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {listening ? <MicOff className="h-3.5 w-3.5 text-rose-600" /> : <Mic className="h-3.5 w-3.5 text-[#0F766E]" />}
                      {listening ? 'Listening...' : 'Dictate Answer'}
                    </button>
                  </div>
                  <textarea
                    required
                    minLength={10}
                    rows={5}
                    value={intAnswer}
                    onChange={(e) => setIntAnswer(e.target.value)}
                    placeholder="Situation: ... Task: ... Action I took: ... Measurable Result: ..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={intEvaluating || intAnswer.trim().length < 10}
                    className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2"
                  >
                    {intEvaluating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    {intEvaluating ? 'Evaluating...' : 'Evaluate Answer'}
                  </button>
                </div>
              </form>
            )}

            {intResult && (
              <div className="space-y-4 pt-4 border-t border-slate-200">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-teal-50 border border-teal-200">
                    <div className="text-[11px] font-semibold text-slate-600 uppercase">Overall</div>
                    <div className="text-xl font-extrabold text-[#0F766E]">{intResult.overall_score}%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-600 uppercase">Clarity</div>
                    <div className="text-xl font-extrabold text-[#0B1F3A]">{intResult.clarity_score}%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-600 uppercase">STAR Structure</div>
                    <div className="text-xl font-extrabold text-[#0B1F3A]">{intResult.star_score}%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-600 uppercase">Confidence</div>
                    <div className="text-xl font-extrabold text-[#0B1F3A]">{intResult.confidence_score}%</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                    <div className="font-bold text-emerald-800">Strengths</div>
                    <ul className="list-disc list-inside space-y-1 text-slate-700">
                      {intResult.strengths.map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  </div>
                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
                    <div className="font-bold text-amber-800">Improvements</div>
                    <ul className="list-disc list-inside space-y-1 text-slate-700">
                      {intResult.improvements.map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-xs font-bold text-[#0B1F3A]">Sharper 60-Second Version</div>
                  <p className="text-sm text-slate-700 leading-relaxed">{intResult.sharper_version}</p>
                </div>
              </div>
            )}
          </div>

          {intHistory && intHistory.sessions.length > 0 && (
            <div className="card-surface p-6 space-y-3">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Recent Practice Sessions</h3>
              <div className="space-y-2.5">
                {intHistory.sessions.slice(0, 5).map((s) => (
                  <div key={s.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0B1F3A] truncate">{s.question}</div>
                      <div className="text-slate-500 mt-0.5">{s.target_role} • {s.round_type}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-teal-50 text-[#0F766E] font-bold shrink-0">
                      {s.overall_score}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
