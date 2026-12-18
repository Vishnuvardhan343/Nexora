import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  ExternalLink,
  FlipHorizontal,
  HelpCircle,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { triggerOpenDoubtDrawer } from '../components/DoubtDrawer';
import { FlashcardDeckState, FlashcardModal } from '../components/FlashcardModal';
import api from '../services/api';

interface ExternalResource {
  resource_id?: number;
  title: string;
  resource_type: string;
  learning_style?: string;
  url: string;
  why_useful: string;
  is_verified?: boolean;
  source_scope?: string;
}

interface Milestone {
  id?: number;
  phase_number: number;
  week_range: string;
  title: string;
  syllabus_bridge: string;
  industry_gap_filled: string;
  topics: string[];
  recommended_courses?: Array<{
    id: number;
    title: string;
    provider: string;
    level: string;
    source_type: string;
    url: string;
  }>;
  recommended_certifications?: Array<{
    id: number;
    title: string;
    provider: string;
    price_type: string;
    url: string;
  }>;
  external_resources: ExternalResource[];
  mini_project: string;
  practice_exam_topic: string;
  is_completed?: boolean;
  quiz_passed?: boolean;
  quiz_score?: number | null;
}

interface LearningPathData {
  id?: number;
  path_title: string;
  summary: string;
  syllabus_gap_analysis: string;
  ahead_of_syllabus_topics: string[];
  milestones: Milestone[];
  study_schedule_tips: string[];
  career_readiness_outcome: string;
  student_year: number;
  student_semester: number;
  interested_domain: string;
  weekly_hours: number;
  completion_pct?: number;
  preferences?: {
    learning_style?: string;
    cost_preference?: string;
    depth?: string;
  };
}

const DOMAIN_OPTIONS = [
  'Artificial Intelligence',
  'Data Science',
  'Web Development',
  'Cloud Computing',
  'Cybersecurity',
  'Software Engineering',
];

export const LearningPathPage: React.FC = () => {
  const navigate = useNavigate();
  const [interestedDomain, setInterestedDomain] = useState('Artificial Intelligence');
  const [customWish, setCustomWish] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [weeklyHours, setWeeklyHours] = useState(10);
  const [learningStyle, setLearningStyle] = useState('Hands-on');
  const [costPref, setCostPref] = useState('all');
  const [depthPref, setDepthPref] = useState('Standard Mastery');

  const [generating, setGenerating] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedPaths, setSavedPaths] = useState<LearningPathData[]>([]);
  const [pathData, setPathData] = useState<LearningPathData | null>(null);
  const [syllabusSubjects, setSyllabusSubjects] = useState<
    { course_title: string; course_code: string; semester: number; scope: 'current' | 'upcoming' }[]
  >([]);

  // Resource Swap & Add Modal state
  const [swapModal, setSwapModal] = useState<{
    milestone: Milestone;
    replaceUrl?: string;
    currentTitle?: string;
  } | null>(null);
  const [swapWish, setSwapWish] = useState('');
  const [swapStyle, setSwapStyle] = useState('Hands-on');
  const [swapping, setSwapping] = useState(false);
  const [swapOptions, setSwapOptions] = useState<ExternalResource[]>([]);
  const [customTitle, setCustomTitle] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customType, setCustomType] = useState('Documentation');

  // Flashcards Modal state
  const [flashModal, setFlashModal] = useState<FlashcardDeckState | null>(null);
  const [loadingFlashKey, setLoadingFlashKey] = useState<string | null>(null);

  const loadPaths = async (selectId?: number) => {
    try {
      const [listRes, latestRes, sylRes] = await Promise.allSettled([
        api.get<LearningPathData[]>('/student/learning-paths'),
        api.get<{ learning_path: LearningPathData | null }>('/student/learning-path/latest'),
        api.get<{
          current_syllabus: { course_title: string; course_code: string; semester: number }[];
          upcoming_syllabus: { course_title: string; course_code: string; semester: number }[];
        }>('/student/syllabus-context'),
      ]);

      if (sylRes.status === 'fulfilled' && sylRes.value.data) {
        const cur = (sylRes.value.data.current_syllabus || []).map((s) => ({ ...s, scope: 'current' as const }));
        const upc = (sylRes.value.data.upcoming_syllabus || []).map((s) => ({ ...s, scope: 'upcoming' as const }));
        setSyllabusSubjects([...cur, ...upc]);
      }

      const listData = listRes.status === 'fulfilled' ? listRes.value.data || [] : [];
      const latestData = latestRes.status === 'fulfilled' ? latestRes.value.data : null;

      setSavedPaths(listData);
      if (selectId) {
        const match = listData.find((p) => p.id === selectId);
        if (match) {
          setPathData(match);
          return;
        }
      }
      if (latestData?.learning_path) {
        setPathData(latestData.learning_path);
      } else if (listData.length > 0) {
        setPathData(listData[0]);
      }
    } catch {
      // ignore if empty
    } finally {
      setLoadingLatest(false);
    }
  };

  useEffect(() => {
    loadPaths();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    try {
      const res = await api.post<LearningPathData>('/student/learning-path', {
        interested_domain: interestedDomain,
        custom_wish: customWish,
        target_role: targetRole,
        weekly_hours: weeklyHours,
        preferences: {
          learning_style: learningStyle,
          cost_preference: costPref,
          depth: depthPref,
        },
      });
      setPathData(res.data);
      loadPaths(res.data.id);
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          (err?.code === 'ECONNABORTED'
            ? 'The AI agent took too long to respond. Please try again.'
            : 'Unable to generate learning path. Please try again.')
      );
    } finally {
      setGenerating(false);
    }
  };

  const togglePhaseComplete = async (m: Milestone) => {
    const nextDone = !m.is_completed;
    if (pathData?.id && m.id) {
      await api.patch(`/student/learning-paths/${pathData.id}/milestones/${m.id}`, {
        is_completed: nextDone,
      });
      loadPaths(pathData.id);
    } else if (pathData) {
      setPathData({
        ...pathData,
        milestones: pathData.milestones.map((item) =>
          item.phase_number === m.phase_number ? { ...item, is_completed: nextDone } : item
        ),
      });
    }
  };

  const handleDeletePath = async (id: number) => {
    if (!window.confirm('Delete this saved learning path?')) return;
    await api.delete(`/student/learning-paths/${id}`);
    setPathData(null);
    loadPaths();
  };

  const handleFetchSwaps = async () => {
    if (!swapModal || !pathData?.id || !swapModal.milestone.id) return;
    setSwapping(true);
    setSwapOptions([]);
    try {
      const res = await api.post<{ alternatives: ExternalResource[] }>(
        `/student/learning-paths/${pathData.id}/milestones/${swapModal.milestone.id}/swap-resource`,
        {
          current_resource_title: swapModal.currentTitle || '',
          student_wish: swapWish,
          learning_style: swapStyle,
          cost_preference: costPref === 'free' ? 'free' : 'all',
        }
      );
      setSwapOptions(res.data.alternatives || []);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not fetch replacement resources.');
    } finally {
      setSwapping(false);
    }
  };

  const handleApplyResource = async (resItem: ExternalResource) => {
    if (!swapModal || !pathData?.id || !swapModal.milestone.id) return;
    await api.post(
      `/student/learning-paths/${pathData.id}/milestones/${swapModal.milestone.id}/apply-resource`,
      {
        replace_url: swapModal.replaceUrl || null,
        title: resItem.title,
        resource_type: resItem.resource_type,
        learning_style: resItem.learning_style || swapStyle,
        url: resItem.url,
        why_useful: resItem.why_useful,
        is_verified: Boolean(resItem.is_verified ?? true),
      }
    );
    setSwapModal(null);
    setSwapOptions([]);
    setSwapWish('');
    setCustomTitle('');
    setCustomUrl('');
    loadPaths(pathData.id);
  };

  const handleOpenFlashcards = async (m: Milestone) => {
    if (!pathData || loadingFlashKey) return;
    const mKey = `${m.id ?? m.phase_number}`;
    setLoadingFlashKey(mKey);
    setError(null);
    try {
      const res = await api.post('/student/flashcards/deck', {
        unit_title: m.title,
        domain: pathData.interested_domain,
        topics: m.topics,
      });
      setFlashModal({
        deckId: res.data.deck_id,
        unitTitle: res.data.unit_title,
        cacheHit: Boolean(res.data.cache_hit),
        cards: res.data.cards || [],
      });
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load flashcards.');
    } finally {
      setLoadingFlashKey(null);
    }
  };

  const completedCount = pathData ? pathData.milestones.filter((m) => m.is_completed).length : 0;
  const totalCount = pathData ? Math.max(pathData.milestones.length, 1) : 1;
  const completionPct = Math.round((completedCount / totalCount) * 100);

  return (
    <div className="space-y-6">
      {/* Saved Multi-Path Switcher */}
      {savedPaths.length > 0 && (
        <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase text-slate-500">Your Saved Paths:</span>
            {savedPaths.map((p) => (
              <div key={p.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setPathData(p)}
                  className={`px-3 py-1.5 rounded-l-xl text-xs font-semibold border transition ${
                    pathData?.id === p.id
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {p.path_title.slice(0, 32)} ({p.completion_pct ?? 0}%)
                </button>
                {p.id && (
                  <button
                    type="button"
                    onClick={() => handleDeletePath(p.id!)}
                    className="px-2 py-1.5 rounded-r-xl border border-l-0 border-slate-200 bg-white text-slate-400 hover:text-rose-600 text-xs"
                    title="Delete path"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header & Planner Form */}
      <div className="card-surface p-6">
        <div className="flex items-start gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-teal-50 text-[#0F766E]">
            <Compass className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#0B1F3A]">
              Personalized Learning Path &amp; Resource Studio
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Customize resources to your exact learning style, bridge 1st-year to 2nd-year+ syllabi, practice with flashcards, and ask AI doubts on any phase.
            </p>
          </div>
        </div>

        <form onSubmit={handleGenerate} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Interested Domain</label>
            <select
              value={interestedDomain}
              onChange={(e) => setInterestedDomain(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {DOMAIN_OPTIONS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Target Role (Optional)</label>
            <input
              type="text"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g., AI/ML Engineer"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Learning Style</label>
            <select
              value={learningStyle}
              onChange={(e) => setLearningStyle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
            >
              <option value="Hands-on">Hands-on Labs &amp; Code</option>
              <option value="Visual">Visual &amp; Video Series</option>
              <option value="Reading">Official Docs &amp; Guides</option>
              <option value="Problem-Solving">Problem-Solving &amp; Practice</option>
              <option value="Balanced">Balanced Mix</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Resources</label>
              <select
                value={costPref}
                onChange={(e) => setCostPref(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm bg-white"
              >
                <option value="all">Free + Paid</option>
                <option value="free">Free Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Hrs/Wk</label>
              <input
                type="number"
                min={2}
                max={40}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="md:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              What do you wish to learn? (Custom Goal / Ahead-of-Syllabus Request)
            </label>
            <input
              type="text"
              value={customWish}
              onChange={(e) => setCustomWish(e.target.value)}
              placeholder="e.g., I am in 1st year and want to learn 2nd-year Machine Learning + PyTorch with interactive labs"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="flex items-end gap-2">
            <select
              value={depthPref}
              onChange={(e) => setDepthPref(e.target.value)}
              className="rounded-xl border border-slate-200 px-2.5 py-2.5 text-xs bg-white"
            >
              <option value="Quick Crash Plan">Quick Plan</option>
              <option value="Standard Mastery">Standard</option>
              <option value="Deep Mastery">Deep Dive</option>
            </select>
            <button
              type="submit"
              disabled={generating}
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-1.5 transition"
            >
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {generating ? 'Building...' : 'Build Path'}
            </button>
          </div>
        </form>

        {error && (
          <>
            <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
            <div className="fixed top-20 right-6 z-40 max-w-md p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 shadow-xl text-xs font-semibold flex items-center justify-between gap-3">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="text-rose-500 hover:text-rose-800">
                <X className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>

      {loadingLatest && !pathData && (
        <div className="card-surface p-6 text-sm text-slate-500">Loading your saved learning paths...</div>
      )}

      {/* Generated Learning Path Output */}
      {pathData && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-[#0B1F3A] text-white p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-teal-300 text-xs font-semibold">
                Year {pathData.student_year} (Sem {pathData.student_semester}) • {pathData.interested_domain} • {pathData.weekly_hours} hrs/week
                {pathData.preferences?.learning_style ? ` • Style: ${pathData.preferences.learning_style}` : ''}
              </span>
            </div>
            <h3 className="text-2xl font-bold">{pathData.path_title}</h3>
            <p className="text-slate-300 text-sm">{pathData.summary}</p>
            <div className="pt-2">
              <div className="flex items-center justify-between text-xs text-teal-200 mb-1.5">
                <span>Synced Study Progress (DB Persisted)</span>
                <span className="font-bold">
                  {completedCount} / {pathData.milestones.length} Phases Completed ({completionPct}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-teal-400 rounded-full transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="card-surface p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#0B1F3A] font-semibold">
                <Target className="h-5 w-5 text-amber-600" />
                <h4>College Syllabus vs. Industry Gap Analysis</h4>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{pathData.syllabus_gap_analysis}</p>
              {syllabusSubjects.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Uploaded College Syllabi Factored In ({syllabusSubjects.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {syllabusSubjects.slice(0, 8).map((s, idx) => (
                      <span
                        key={`${s.course_title}-${idx}`}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                          s.scope === 'current'
                            ? 'bg-indigo-50 text-[#1E3A8A] border-indigo-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {s.course_code ? `${s.course_code}: ` : ''}
                        {s.course_title} (Sem {s.semester})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="card-surface p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#0B1F3A] font-semibold">
                <Layers className="h-5 w-5 text-[#0F766E]" />
                <h4>
                  {pathData.student_year === 1
                    ? 'Ahead-of-Syllabus Topics Included (2nd Year+ Bridge)'
                    : 'Beyond-Syllabus & Industry Bridge Topics'}
                </h4>
              </div>
              <div className="flex flex-wrap gap-2">
                {pathData.ahead_of_syllabus_topics.map((topic, idx) => (
                  <span
                    key={idx}
                    className="px-3 py-1 rounded-full bg-teal-50 text-[#0F766E] border border-teal-200 text-xs font-medium"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Milestones */}
          <div className="space-y-4">
            <h4 className="text-lg font-bold text-[#0B1F3A]">Phase-by-Phase Study Plan, Flashcards &amp; Customizable Resources</h4>
            {pathData.milestones.map((m) => (
              <div key={m.id || m.phase_number} className="card-surface p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => togglePhaseComplete(m)}
                      title={m.is_completed ? 'Mark incomplete' : 'Mark phase complete'}
                      className="mt-1 text-[#0F766E] hover:scale-110 transition"
                    >
                      {m.is_completed ? (
                        <CheckCircle2 className="h-6 w-6 text-[#0F766E]" />
                      ) : (
                        <Circle className="h-6 w-6 text-slate-300" />
                      )}
                    </button>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
                          Phase {m.phase_number} • {m.week_range}
                        </span>
                        {m.quiz_passed && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold inline-flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3" /> Quiz Verified ({m.quiz_score}%)
                          </span>
                        )}
                      </div>
                      <h5 className={`text-lg font-bold mt-0.5 ${m.is_completed ? 'line-through text-slate-400' : 'text-[#0B1F3A]'}`}>
                        {m.title}
                      </h5>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenFlashcards(m)}
                      disabled={Boolean(loadingFlashKey)}
                      className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-[#1E3A8A] hover:bg-indigo-100 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {loadingFlashKey === `${m.id ?? m.phase_number}` ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading Cards...
                        </>
                      ) : (
                        <>
                          <FlipHorizontal className="h-3.5 w-3.5" /> Flip-Card Practice
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerOpenDoubtDrawer({
                          domain: pathData.interested_domain,
                          lessonTitle: m.title,
                          milestoneId: m.id,
                          initialQuestion: `Explain the core intuition and examples behind ${m.title}`,
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-teal-200 bg-teal-50 text-[#0F766E] hover:bg-teal-100 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <HelpCircle className="h-3.5 w-3.5" /> Ask Doubt
                    </button>
                    <button
                      onClick={() =>
                        navigate(
                          `/student/skill-analysis?domain=${encodeURIComponent(pathData.interested_domain)}&wish=${encodeURIComponent(m.practice_exam_topic)}${m.id ? `&milestoneId=${m.id}` : ''}`
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <Rocket className="h-3.5 w-3.5" /> Practice Quiz
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="font-semibold text-slate-700">Syllabus Bridge: </span>
                    <span className="text-slate-600">{m.syllabus_bridge}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-teal-50/60 border border-teal-200">
                    <span className="font-semibold text-[#0F766E]">Industry Gap Filled: </span>
                    <span className="text-slate-700">{m.industry_gap_filled}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {m.topics.map((t, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                      {t}
                    </span>
                  ))}
                </div>

                {/* Courses, Certifications & Customizable Resources */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <BookOpen className="h-4 w-4 text-[#0F766E]" /> Recommended Courses
                    </div>
                    {m.recommended_courses && m.recommended_courses.length > 0 ? (
                      m.recommended_courses.map((c) => (
                        <a
                          key={c.id}
                          href={c.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block p-2.5 rounded-xl border border-slate-200 hover:border-teal-400 text-xs transition"
                        >
                          <div className="font-semibold text-[#0B1F3A] flex items-center justify-between gap-1">
                            <span>{c.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                          </div>
                          <div className="text-slate-500 mt-0.5">{c.provider} • {c.level}</div>
                        </a>
                      ))
                    ) : (
                      <p className="text-xs text-slate-400">Use curated/custom resources for this phase.</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Award className="h-4 w-4 text-amber-600" /> Target Certifications
                    </div>
                    {m.recommended_certifications && m.recommended_certifications.length > 0 ? (
                      m.recommended_certifications.map((cert) => (
                        <a
                          key={cert.id}
                          href={cert.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block p-2.5 rounded-xl border border-slate-200 hover:border-amber-400 text-xs transition"
                        >
                          <div className="font-semibold text-[#0B1F3A] flex items-center justify-between gap-1">
                            <span>{cert.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                          </div>
                          <div className="text-slate-500 mt-0.5">{cert.provider} • {cert.price_type}</div>
                        </a>
                      ))
                    ) : (
                      <p className="text-xs text-slate-400">Focus on mini-project &amp; flashcards.</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">Customizable Learning Resources</span>
                      {pathData.id && m.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setSwapModal({ milestone: m });
                            setSwapOptions([]);
                            setSwapStyle(learningStyle);
                          }}
                          className="text-[11px] font-semibold text-[#0F766E] inline-flex items-center gap-1 hover:underline"
                        >
                          <Plus className="h-3 w-3" /> Add / Tailor
                        </button>
                      )}
                    </div>
                    {m.external_resources.map((res, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl border border-slate-200 hover:border-teal-400 text-xs space-y-1.5">
                        <a href={res.url} target="_blank" rel="noreferrer" className="block">
                          <div className="font-semibold text-[#0B1F3A] flex items-center justify-between gap-1">
                            <span>{res.title} ({res.resource_type})</span>
                            <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                          </div>
                          <div className="text-slate-500 mt-0.5">{res.why_useful}</div>
                        </a>
                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-1.5">
                            {res.is_verified && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                Verified Link
                              </span>
                            )}
                            {res.source_scope === 'faculty' && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-[#1E3A8A] text-[10px] font-bold">
                                Faculty Pinned
                              </span>
                            )}
                          </div>
                          {pathData.id && m.id && (
                            <button
                              type="button"
                              onClick={() => {
                                setSwapModal({ milestone: m, replaceUrl: res.url, currentTitle: res.title });
                                setSwapOptions([]);
                                setSwapStyle(learningStyle);
                              }}
                              className="text-[10px] font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
                            >
                              <RefreshCw className="h-3 w-3" /> Swap / Improve
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      <span className="font-semibold">Mini-Project: </span>
                      {m.mini_project}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="card-surface p-5 space-y-2">
              <h4 className="font-bold text-[#0B1F3A] text-sm">Weekly Study &amp; Planning Tips</h4>
              <ul className="list-disc list-inside space-y-1 text-sm text-slate-600">
                {pathData.study_schedule_tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
            <div className="card-surface p-5 space-y-2">
              <h4 className="font-bold text-[#0B1F3A] text-sm">Career &amp; Internship Readiness Outcome</h4>
              <p className="text-sm text-slate-600 leading-relaxed">{pathData.career_readiness_outcome}</p>
            </div>
          </div>
        </div>
      )}

      {/* Resource Swap / Add Custom Modal */}
      {swapModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-bold text-[#0F766E]">Customize Learning Resource</div>
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  {swapModal.currentTitle ? `Replace: ${swapModal.currentTitle}` : `Add / Tailor for ${swapModal.milestone.title}`}
                </h3>
              </div>
              <button type="button" onClick={() => setSwapModal(null)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-3.5 rounded-xl bg-teal-50/50 border border-teal-200">
              <div className="text-xs font-bold text-[#0B1F3A]">Option 1: Ask AI Resource Curator for Better Alternatives</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={swapStyle}
                  onChange={(e) => setSwapStyle(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Hands-on">Hands-on Lab / Code</option>
                  <option value="Video">Video Series</option>
                  <option value="Visual">Visual Intuition</option>
                  <option value="Reading">Official Docs / Notes</option>
                </select>
                <input
                  type="text"
                  value={swapWish}
                  onChange={(e) => setSwapWish(e.target.value)}
                  placeholder="e.g. Too dense, give beginner YouTube or Colab"
                  className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
              <button
                type="button"
                onClick={handleFetchSwaps}
                disabled={swapping}
                className="px-4 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {swapping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {swapping ? 'Finding Better Resources...' : 'Find 3 Better Alternatives'}
              </button>

              {swapOptions.length > 0 && (
                <div className="space-y-2 pt-2">
                  {swapOptions.map((alt, i) => (
                    <div key={i} className="p-3 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-[#0B1F3A]">{alt.title} ({alt.resource_type})</div>
                        <div className="text-slate-500">{alt.why_useful}</div>
                        <div className="text-[11px] text-[#0F766E] truncate">{alt.url}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyResource(alt)}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold shrink-0"
                      >
                        Use This
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-[#0B1F3A]">Option 2: Add Your Own Custom Link</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Resource Title"
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://..."
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <select
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Documentation">Documentation</option>
                  <option value="Video">Video</option>
                  <option value="Interactive Lab">Interactive Lab</option>
                  <option value="Practice Repo">Practice Repo</option>
                </select>
              </div>
              <button
                type="button"
                disabled={!customTitle.trim() || !customUrl.startsWith('http')}
                onClick={() =>
                  handleApplyResource({
                    title: customTitle,
                    resource_type: customType,
                    learning_style: swapStyle,
                    url: customUrl,
                    why_useful: 'Added directly by student',
                    is_verified: true,
                  })
                }
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold disabled:opacity-50"
              >
                Save Custom Resource
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Flip-Card Flashcard Modal */}
      <FlashcardModal
        deck={flashModal}
        onClose={() => setFlashModal(null)}
        onDeckChange={setFlashModal}
      />
    </div>
  );
};
