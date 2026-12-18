import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { triggerOpenDoubtDrawer } from '../components/DoubtDrawer';
import { FlashcardDeckState, FlashcardModal } from '../components/FlashcardModal';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface CourseLessonStub {
  id: number;
  lesson_order: number;
  title: string;
  is_generated: boolean;
  is_completed: boolean;
  check_passed: boolean;
  preferred_view: 'study' | 'exam';
}

interface CourseModuleItem {
  id: number;
  module_order: number;
  title: string;
  syllabus_gap_addressed: string;
  learning_objectives: string[];
  estimated_minutes: number;
  lessons: CourseLessonStub[];
}

interface AiCourseDetail {
  id: number;
  title: string;
  provider: string;
  description: string;
  domain: string;
  level: string;
  duration: string;
  skills: string[];
  is_published: boolean;
  total_lessons: number;
  completed_lessons: number;
  progress_pct: number;
  modules: CourseModuleItem[];
}

interface LessonDetail {
  course_id: number;
  course_title: string;
  domain: string;
  module_id: number;
  module_title: string;
  syllabus_gap_addressed: string;
  lesson_id: number;
  lesson_order: number;
  title: string;
  is_generated: boolean;
  cache_hit: boolean;
  study_markdown: string;
  code_example: string;
  exam_sheet_markdown: string;
  key_takeaways: string[];
  mini_exercise: string;
  practice_check?: {
    question?: string;
    options?: string[];
    correct_option?: string;
    explanation?: string;
  };
  citations?: { title: string; url: string; unit_title?: string }[];
  is_completed: boolean;
  check_passed: boolean;
  preferred_view: 'study' | 'exam';
}

function renderInlineFormatting(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-[#0B1F3A]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0F766E] font-mono text-xs">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

const StructuredMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = (content || '').split('\n');
  return (
    <div className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-base font-bold text-[#0B1F3A] pt-2">
              {renderInlineFormatting(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="text-lg font-extrabold text-[#0B1F3A] pt-3 border-b border-slate-100 pb-1">
              {renderInlineFormatting(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h2 key={idx} className="text-xl font-extrabold text-[#0B1F3A] pt-2">
              {renderInlineFormatting(line.slice(2))}
            </h2>
          );
        }
        if (line.trimStart().startsWith('- ') || line.trimStart().startsWith('* ')) {
          const itemText = line.trimStart().slice(2);
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#0F766E] shrink-0" />
              <div>{renderInlineFormatting(itemText)}</div>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
};

export const AiCoursePlayerPage: React.FC = () => {
  const { courseId } = useParams<{ courseId: string }>();
  const [course, setCourse] = useState<AiCourseDetail | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<number | null>(null);
  const [lessonDetail, setLessonDetail] = useState<LessonDetail | null>(null);
  const [viewMode, setViewMode] = useState<'study' | 'exam'>('study');
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [loadingCourse, setLoadingCourse] = useState(true);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [savingProgress, setSavingProgress] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lessonError, setLessonError] = useState<string | null>(null);

  // Flashcards modal state
  const [loadingFlash, setLoadingFlash] = useState(false);
  const [flashModal, setFlashModal] = useState<FlashcardDeckState | null>(null);

  const fetchCourse = async () => {
    if (!courseId) return;
    setLoadingCourse(true);
    setError(null);
    try {
      const res = await api.get<AiCourseDetail>(`/student/ai-courses/${courseId}`);
      setCourse(res.data);
      const firstIncomplete =
        res.data.modules.flatMap((m) => m.lessons).find((l) => !l.is_completed) ||
        res.data.modules[0]?.lessons[0];
      if (firstIncomplete && !activeLessonId) {
        setActiveLessonId(firstIncomplete.id);
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load AI course outline.');
    } finally {
      setLoadingCourse(false);
    }
  };

  useEffect(() => {
    fetchCourse();
  }, [courseId]);

  const loadLesson = async (lid: number) => {
    if (!courseId) return;
    setLoadingLesson(true);
    setLessonError(null);
    setSelectedOption(null);
    try {
      const res = await api.get<LessonDetail>(`/student/ai-courses/${courseId}/lessons/${lid}`);
      setLessonDetail(res.data);
      setViewMode(res.data.preferred_view === 'exam' ? 'exam' : 'study');
      setCourse((prev) =>
        prev
          ? {
              ...prev,
              modules: prev.modules.map((m) => ({
                ...m,
                lessons: m.lessons.map((l) => (l.id === lid ? { ...l, is_generated: true } : l)),
              })),
            }
          : prev
      );
    } catch (err: any) {
      setLessonError(err?.response?.data?.detail || 'Unable to generate lesson right now. Check AI quota.');
    } finally {
      setLoadingLesson(false);
    }
  };

  useEffect(() => {
    if (activeLessonId) {
      loadLesson(activeLessonId);
    }
  }, [activeLessonId]);

  const handleSaveProgress = async (patch: {
    is_completed?: boolean;
    check_passed?: boolean;
    preferred_view?: 'study' | 'exam';
  }) => {
    if (!courseId || !lessonDetail) return;
    setSavingProgress(true);
    try {
      const res = await api.post(`/student/ai-courses/${courseId}/lessons/${lessonDetail.lesson_id}/complete`, patch);
      setLessonDetail((prev) =>
        prev
          ? {
              ...prev,
              is_completed: res.data.is_completed,
              check_passed: res.data.check_passed,
              preferred_view: res.data.preferred_view,
            }
          : prev
      );
      setCourse((prev) =>
        prev
          ? {
              ...prev,
              completed_lessons: res.data.completed_lessons,
              total_lessons: res.data.total_lessons,
              progress_pct: res.data.progress_pct,
              modules: prev.modules.map((m) => ({
                ...m,
                lessons: m.lessons.map((l) =>
                  l.id === lessonDetail.lesson_id
                    ? {
                        ...l,
                        is_completed: res.data.is_completed,
                        check_passed: res.data.check_passed,
                        preferred_view: res.data.preferred_view,
                      }
                    : l
                ),
              })),
            }
          : prev
      );
    } finally {
      setSavingProgress(false);
    }
  };

  const handleSwitchView = (mode: 'study' | 'exam') => {
    setViewMode(mode);
    if (lessonDetail && lessonDetail.preferred_view !== mode) {
      handleSaveProgress({ preferred_view: mode });
    }
  };

  const handlePickOption = (letter: string) => {
    setSelectedOption(letter);
    if (lessonDetail?.practice_check?.correct_option === letter && !lessonDetail.check_passed) {
      handleSaveProgress({ check_passed: true });
    }
  };

  const handleCopyCode = () => {
    if (!lessonDetail?.code_example) return;
    navigator.clipboard.writeText(lessonDetail.code_example);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleOpenFlashcards = async () => {
    if (!lessonDetail || !course) return;
    setLoadingFlash(true);
    try {
      const res = await api.post('/student/flashcards/deck', {
        course_id: course.id,
        unit_title: lessonDetail.module_title,
        domain: course.domain,
        topics: lessonDetail.key_takeaways || [lessonDetail.title],
      });
      setFlashModal({
        deckId: res.data.deck_id,
        unitTitle: res.data.unit_title,
        cacheHit: Boolean(res.data.cache_hit),
        cards: res.data.cards || [],
      });
    } catch (err: any) {
      setLessonError(err?.response?.data?.detail || 'Failed to load flashcards.');
    } finally {
      setLoadingFlash(false);
    }
  };

  if (loadingCourse) return <LoadingSkeleton count={4} />;
  if (error || !course) return <ErrorState message={error || 'Course not found'} onRetry={fetchCourse} />;

  return (
    <div className="space-y-6">
      {/* Top Course Banner */}
      <div className="card-surface p-6 bg-gradient-to-r from-[#0B1F3A] to-[#1E3A8A] text-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/student/courses"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-200 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Courses &amp; AI Course Studio
          </Link>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-white/15 font-semibold">
              {course.is_published ? 'Department Bridge Course' : 'Personal AI Course'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-teal-500/25 text-teal-200 font-semibold">
              {course.domain} • {course.level}
            </span>
          </div>
        </div>

        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{course.title}</h1>
          <p className="text-sm text-slate-200 mt-1 max-w-3xl">{course.description}</p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-200 font-semibold">
            <span>Course Completion</span>
            <span>
              {course.completed_lessons} / {course.total_lessons} Lessons ({course.progress_pct}%)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-teal-400 transition-all duration-300"
              style={{ width: `${Math.min(100, course.progress_pct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Split: Sidebar Outline + Interactive Player */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Curriculum Sidebar */}
        <aside className="lg:col-span-4 card-surface p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-[#0F766E]" /> Course Outline
            </h2>
            <span className="text-[11px] font-semibold text-slate-500">{course.duration}</span>
          </div>

          <div className="space-y-3">
            {course.modules.map((mod) => (
              <div key={mod.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#0F766E]">
                    Module {mod.module_order} • {mod.estimated_minutes}m
                  </div>
                  <div className="text-sm font-bold text-[#0B1F3A] leading-snug">{mod.title}</div>
                  {mod.syllabus_gap_addressed && (
                    <div className="text-[11px] text-slate-500 mt-0.5">{mod.syllabus_gap_addressed}</div>
                  )}
                </div>

                <div className="space-y-1">
                  {mod.lessons.map((les) => {
                    const active = les.id === activeLessonId;
                    return (
                      <button
                        key={les.id}
                        type="button"
                        onClick={() => setActiveLessonId(les.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition ${
                          active
                            ? 'bg-[#0B1F3A] text-white font-semibold shadow-sm'
                            : 'bg-white border border-slate-200 text-slate-700 hover:border-[#0F766E]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {les.is_completed ? (
                            <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-teal-300' : 'text-emerald-600'}`} />
                          ) : (
                            <span
                              className={`h-2 w-2 rounded-full shrink-0 ${
                                les.is_generated
                                  ? active
                                    ? 'bg-teal-300'
                                    : 'bg-teal-500'
                                  : 'bg-slate-300'
                              }`}
                            />
                          )}
                          <span className="truncate">
                            {les.lesson_order}. {les.title}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] shrink-0 px-1.5 py-0.5 rounded ${
                            les.is_generated
                              ? active
                                ? 'bg-white/20 text-white'
                                : 'bg-teal-50 text-[#0F766E]'
                              : active
                              ? 'bg-white/10 text-slate-200'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {les.is_generated ? 'Ready' : 'On Open'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Lesson Viewer */}
        <section className="lg:col-span-8 space-y-5">
          {loadingLesson ? (
            <div className="card-surface p-8 text-center space-y-3">
              <Loader2 className="h-8 w-8 animate-spin text-[#0F766E] mx-auto" />
              <div className="text-base font-bold text-[#0B1F3A]">Building Interactive Lesson &amp; Exam Sheet...</div>
              <p className="text-xs text-slate-500">
                Retrieving grounded syllabus &amp; doc snippets via RAG. Saved to DB after first build so re-opens take &lt;5ms.
              </p>
            </div>
          ) : lessonError ? (
            <ErrorState message={lessonError} onRetry={() => activeLessonId && loadLesson(activeLessonId)} />
          ) : lessonDetail ? (
            <div className="card-surface p-6 space-y-6">
              {/* Lesson Header & View Switcher */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold">
                    <span>{lessonDetail.module_title}</span>
                    <span>•</span>
                    <span className={lessonDetail.cache_hit ? 'text-[#0F766E]' : 'text-indigo-600'}>
                      {lessonDetail.cache_hit ? 'Instant Cached Lesson' : 'Freshly Generated'}
                    </span>
                  </div>
                  <h2 className="text-xl font-extrabold text-[#0B1F3A] mt-1">{lessonDetail.title}</h2>
                </div>

                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchView('study')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      viewMode === 'study' ? 'bg-[#0B1F3A] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" /> Interactive Study &amp; Code Lab
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchView('exam')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      viewMode === 'exam' ? 'bg-[#0F766E] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" /> 5M / 10M Exam Sheet
                  </button>
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerOpenDoubtDrawer({
                        domain: course.domain,
                        lessonTitle: lessonDetail.title,
                        courseId: course.id,
                      })
                    }
                    className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-indigo-100"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Ask AI Doubt on This Lesson
                  </button>
                  <button
                    type="button"
                    disabled={loadingFlash}
                    onClick={handleOpenFlashcards}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-amber-100 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> {loadingFlash ? 'Loading Cards...' : 'Study Module Flashcards'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={savingProgress}
                  onClick={() => handleSaveProgress({ is_completed: !lessonDetail.is_completed })}
                  className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    lessonDetail.is_completed
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-[#0F766E] text-white hover:bg-teal-700'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {lessonDetail.is_completed ? 'Lesson Completed' : 'Mark Lesson Complete'}
                </button>
              </div>

              {/* Dual-Mode Content */}
              {viewMode === 'study' ? (
                <div className="space-y-5">
                  <StructuredMarkdown content={lessonDetail.study_markdown} />

                  {lessonDetail.code_example && (
                    <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 text-slate-100">
                      <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs font-semibold text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Code2 className="h-3.5 w-3.5 text-teal-400" /> Hands-On Code Walkthrough
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                        >
                          {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          {copiedCode ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                        <code>{lessonDetail.code_example}</code>
                      </pre>
                    </div>
                  )}

                  {lessonDetail.mini_exercise && (
                    <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 text-xs space-y-1">
                      <div className="font-bold text-[#0F766E] uppercase">Hands-On Mini Exercise</div>
                      <p className="text-slate-800 text-sm leading-relaxed">{lessonDetail.mini_exercise}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                  <div className="text-xs font-bold uppercase text-[#0F766E]">
                    University 5M / 10M Exam Revision Sheet
                  </div>
                  <StructuredMarkdown content={lessonDetail.exam_sheet_markdown} />
                </div>
              )}

              {/* Key Takeaways */}
              {lessonDetail.key_takeaways?.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-slate-500">Key Takeaways</div>
                  <div className="flex flex-wrap gap-2">
                    {lessonDetail.key_takeaways.map((kt, idx) => (
                      <span
                        key={idx}
                        className="px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-medium text-[#0B1F3A]"
                      >
                        {kt}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Self-Check */}
              {lessonDetail.practice_check?.question && (
                <div className="p-5 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-indigo-800">Quick Self-Check</span>
                    {lessonDetail.check_passed && (
                      <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Passed
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-[#0B1F3A]">{lessonDetail.practice_check.question}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(lessonDetail.practice_check.options || []).map((optText, i) => {
                      const letter = ['A', 'B', 'C', 'D'][i];
                      const isCorrect = letter === lessonDetail.practice_check?.correct_option;
                      const isPicked = selectedOption === letter;
                      return (
                        <button
                          key={letter}
                          type="button"
                          onClick={() => handlePickOption(letter)}
                          className={`text-left px-3 py-2 rounded-lg border text-xs transition ${
                            selectedOption
                              ? isCorrect
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                                : isPicked
                                ? 'bg-rose-50 border-rose-400 text-rose-900'
                                : 'bg-white border-slate-200 opacity-75'
                              : 'bg-white border-slate-200 hover:border-[#0F766E]'
                          }`}
                        >
                          <strong>{letter}.</strong> {optText}
                        </button>
                      );
                    })}
                  </div>
                  {selectedOption && lessonDetail.practice_check.explanation && (
                    <p className="text-xs text-[#0F766E] font-medium">{lessonDetail.practice_check.explanation}</p>
                  )}
                </div>
              )}

              {/* Grounded RAG Citations */}
              {lessonDetail.citations && lessonDetail.citations.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="text-xs font-bold uppercase text-slate-500">
                    Grounded Academic &amp; Curated Sources (RAG)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {lessonDetail.citations.map((cit, idx) =>
                      cit.url && cit.url.startsWith('http') ? (
                        <a
                          key={idx}
                          href={cit.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-[11px] font-semibold text-[#0F766E] hover:bg-teal-100"
                        >
                          <span>{cit.title}</span>
                          {cit.unit_title ? <span className="text-slate-500">({cit.unit_title})</span> : null}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700"
                        >
                          {cit.title}
                          {cit.unit_title ? ` • ${cit.unit_title}` : ''}
                        </span>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>

      {/* Flashcards Modal */}
      <FlashcardModal
        deck={flashModal}
        onClose={() => setFlashModal(null)}
        onDeckChange={setFlashModal}
      />
    </div>
  );
};
