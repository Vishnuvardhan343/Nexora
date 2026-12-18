import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Target,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import api from '../services/api';
import { ResumeContent, ResumeData } from '../types';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';

const TARGET_ROLES = [
  'AI/ML Engineer',
  'Full Stack Developer',
  'Backend Engineer',
  'Data Scientist',
  'Cloud Engineer',
  'MLOps Engineer',
  'Cybersecurity Analyst',
];

interface AssistResult {
  mode: string;
  summary: string;
  skills_to_add: string[];
  rewritten_description: string;
  drafted_projects: { title: string; tech_stack: string; description: string }[];
  section_rewrites: { index: number; title: string; rewritten_description: string }[];
  jd_match_score?: number | null;
  missing_jd_keywords: string[];
  rationale: string;
  tips: string[];
}

export const ResumeBuilderPage: React.FC = () => {
  const [targetRole, setTargetRole] = useState('AI/ML Engineer');
  const [content, setContent] = useState<ResumeContent>({
    personal: {},
    education: [],
    skills: [],
    projects: [],
    certifications: [],
    experience: [],
  });
  const [atsScore, setAtsScore] = useState(0);
  const [matchedKeywords, setMatchedKeywords] = useState<string[]>([]);
  const [missingKeywords, setMissingKeywords] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [atsBreakdown, setAtsBreakdown] = useState<{
    keywords: number;
    keywords_max: number;
    completeness: number;
    completeness_max: number;
    impact: number;
    impact_max: number;
  } | null>(null);
  const [newSkill, setNewSkill] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [analyzingAts, setAnalyzingAts] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [jdText, setJdText] = useState('');
  const [assistInstruction, setAssistInstruction] = useState('');
  const [assistLoading, setAssistLoading] = useState<string | null>(null); // 'auto_draft' | 'rewrite_summary' | 'tailor_jd' | 'project-0' | 'exp-0'
  const [assistResult, setAssistResult] = useState<AssistResult | null>(null);
  const [syncingSkills, setSyncingSkills] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadResume = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ResumeData>('/student/resume');
      setTargetRole(res.data.target_role || TARGET_ROLES[0]);
      setContent(res.data.content);
      setAtsScore(res.data.ats_score);
      setMatchedKeywords(res.data.keywords?.matched || []);
      setMissingKeywords(res.data.keywords?.missing || []);
      setSuggestions(res.data.keywords?.suggestions || []);
      setAtsBreakdown(res.data.keywords?.breakdown || null);
    } catch {
      setError('Failed to load your resume.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResume();
  }, []);

  const refreshQuickAts = async (nextContent: ResumeContent, nextRole: string = targetRole) => {
    try {
      const res = await api.post<{
        ats_score: number;
        matched_keywords: string[];
        missing_keywords: string[];
        breakdown?: any;
        jd_match_score?: number | null;
        missing_jd_keywords?: string[];
      }>('/student/resume/ats-quick', {
        target_role: nextRole || TARGET_ROLES[0],
        content: nextContent,
        job_description: jdText.trim(),
      });
      setAtsScore(res.data.ats_score);
      setMatchedKeywords(res.data.matched_keywords || []);
      setMissingKeywords(res.data.missing_keywords || []);
      if (res.data.breakdown) setAtsBreakdown(res.data.breakdown);
      if (typeof res.data.jd_match_score === 'number') {
        setAssistResult((prev) =>
          prev
            ? {
                ...prev,
                jd_match_score: res.data.jd_match_score,
                missing_jd_keywords: res.data.missing_jd_keywords || [],
              }
            : prev
        );
      }
    } catch {
      // ignore silent live refresh failures
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    setError(null);
    try {
      const res = await api.put<ResumeData>('/student/resume', {
        target_role: targetRole || TARGET_ROLES[0],
        content,
        job_description: jdText.trim(),
      });
      setAtsScore(res.data.ats_score);
      setMatchedKeywords(res.data.keywords?.matched || []);
      setMissingKeywords(res.data.keywords?.missing || []);
      setSuggestions(res.data.keywords?.suggestions || []);
      if (res.data.keywords?.breakdown) setAtsBreakdown(res.data.keywords.breakdown);
      setStatusMsg('Resume saved and ATS score updated!');
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not save resume.');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckAts = async () => {
    setAnalyzingAts(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.post<{
        ats_score: number;
        matched_keywords: string[];
        missing_keywords: string[];
        breakdown?: any;
        jd_match_score?: number | null;
        missing_jd_keywords?: string[];
        suggestions: string[];
      }>('/student/resume/ats-score', {
        target_role: targetRole || TARGET_ROLES[0],
        content,
        job_description: jdText.trim(),
      });
      setAtsScore(res.data.ats_score);
      setMatchedKeywords(res.data.matched_keywords);
      setMissingKeywords(res.data.missing_keywords);
      setSuggestions(res.data.suggestions);
      if (res.data.breakdown) setAtsBreakdown(res.data.breakdown);
      if (typeof res.data.jd_match_score === 'number') {
        setAssistResult((prev) =>
          prev
            ? {
                ...prev,
                jd_match_score: res.data.jd_match_score,
                missing_jd_keywords: res.data.missing_jd_keywords || [],
              }
            : prev
        );
      }
      setStatusMsg('ATS evaluation refreshed.');
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'ATS evaluation failed.');
    } finally {
      setAnalyzingAts(false);
    }
  };

  const mergeUniqueSkills = (incoming: string[]) => {
    const existingLower = new Set(content.skills.map((s) => s.toLowerCase()));
    const additions = incoming.map((s) => s.trim()).filter((s) => s && !existingLower.has(s.toLowerCase()));
    if (additions.length === 0) return 0;
    const nextContent = { ...content, skills: [...content.skills, ...additions] };
    setContent(nextContent);
    refreshQuickAts(nextContent);
    return additions.length;
  };

  const handleSyncNexoraSkills = async () => {
    setSyncingSkills(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.get<{ skills: string[]; context_counts: Record<string, number> }>('/student/resume/sync-skills');
      const added = mergeUniqueSkills(res.data.skills || []);
      setStatusMsg(
        added > 0
          ? `Merged ${added} verified NEXORA skill(s) into your resume.`
          : 'All your verified NEXORA skills are already included.'
      );
    } catch {
      setError('Could not sync NEXORA profile skills.');
    } finally {
      setSyncingSkills(false);
    }
  };

  const handleAiAssist = async (
    mode: 'auto_draft' | 'rewrite_summary' | 'enhance_item' | 'tailor_jd',
    options?: {
      loadingKey?: string;
      itemType?: 'project' | 'experience';
      index?: number;
      title?: string;
      subtitle?: string;
      meta?: string;
      description?: string;
    }
  ) => {
    const lk = options?.loadingKey || mode;
    setAssistLoading(lk);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.post<AssistResult>('/student/resume/ai-assist', {
        mode,
        target_role: targetRole,
        content,
        job_description: jdText.trim(),
        instruction: assistInstruction.trim(),
        item:
          mode === 'enhance_item' && options
            ? {
                item_type: options.itemType || 'project',
                index: options.index || 0,
                title: options.title || '',
                subtitle: options.subtitle || '',
                meta: options.meta || '',
                description: options.description || '',
              }
            : undefined,
      });

      const out = res.data;
      if (mode === 'rewrite_summary' && out.summary) {
        const nextContent = {
          ...content,
          personal: { ...content.personal, summary: out.summary },
        };
        setContent(nextContent);
        refreshQuickAts(nextContent);
        setStatusMsg('AI polished your Professional Summary for ATS clarity.');
      } else if (mode === 'enhance_item' && options && out.rewritten_description) {
        const idx = options.index ?? 0;
        const nextContent =
          options.itemType === 'experience'
            ? {
                ...content,
                experience: content.experience.map((exp, i) =>
                  i === idx ? { ...exp, description: out.rewritten_description } : exp
                ),
              }
            : {
                ...content,
                projects: content.projects.map((p, i) =>
                  i === idx ? { ...p, description: out.rewritten_description } : p
                ),
              };
        setContent(nextContent);
        refreshQuickAts(nextContent);
        setStatusMsg(`AI upgraded "${options.title || 'item'}" with action-oriented ATS bullet points.`);
      } else {
        setAssistResult(out);
        setCopilotOpen(true);
        setStatusMsg(
          mode === 'auto_draft'
            ? 'AI Resume Draft generated from your NEXORA progress — review and apply below.'
            : 'Job Description tailoring complete — review your match score & one-click suggestions below.'
        );
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'AI Resume Assistant could not complete this request.');
    } finally {
      setAssistLoading(null);
    }
  };

  const applyAllAssistSuggestions = () => {
    if (!assistResult) return;
    const existingSkillsLower = new Set(content.skills.map((s) => s.toLowerCase()));
    const nextSkills = [
      ...content.skills,
      ...(assistResult.skills_to_add || []).filter((s) => s.trim() && !existingSkillsLower.has(s.toLowerCase())),
    ];
    const existingProjTitles = new Set(content.projects.map((p) => p.title.trim().toLowerCase()));
    let nextProjects = content.projects.map((p, idx) => {
      const rw = (assistResult.section_rewrites || []).find((r) => r.index === idx);
      return rw ? { ...p, description: rw.rewritten_description } : p;
    });
    for (const dp of assistResult.drafted_projects || []) {
      if (!existingProjTitles.has(dp.title.trim().toLowerCase())) {
        nextProjects.push(dp);
      }
    }
    const nextContent: ResumeContent = {
      ...content,
      personal: assistResult.summary
        ? { ...content.personal, summary: assistResult.summary }
        : content.personal,
      skills: nextSkills,
      projects: nextProjects,
    };
    setContent(nextContent);
    refreshQuickAts(nextContent);
    setStatusMsg('Applied AI Copilot updates and refreshed your live ATS & JD Match scores!');
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      // Save latest edits first so PDF reflects current state
      await api.put('/student/resume', {
        target_role: targetRole || TARGET_ROLES[0],
        content,
        job_description: jdText.trim(),
      });
      const res = await api.get('/student/resume/pdf', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'NEXORA_ATS_Resume.pdf');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError('Could not generate PDF resume.');
    } finally {
      setDownloading(false);
    }
  };

  const addSkill = () => {
    const trimmed = newSkill.trim();
    if (!trimmed) return;
    mergeUniqueSkills([trimmed]);
    setNewSkill('');
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error && !content.personal) return <ErrorState message={error} onRetry={loadResume} />;

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="target-role" className="text-sm font-semibold text-[#0B1F3A]">
            Target Role:
          </label>
          <select
            id="target-role"
            value={targetRole}
            onChange={(e) => {
              const nextRole = e.target.value;
              setTargetRole(nextRole);
              refreshQuickAts(content, nextRole);
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white font-medium"
          >
            {TARGET_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            onClick={handleCheckAts}
            disabled={analyzingAts}
            className="px-4 py-2 rounded-xl bg-teal-50 text-[#0F766E] border border-teal-200 text-xs font-bold hover:bg-teal-100 transition inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {analyzingAts ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {analyzingAts ? 'Analyzing...' : 'Analyze ATS Score'}
          </button>
          <button
            type="button"
            onClick={() => handleAiAssist('auto_draft')}
            disabled={assistLoading === 'auto_draft'}
            className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold hover:bg-indigo-100 transition inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {assistLoading === 'auto_draft' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            {assistLoading === 'auto_draft' ? 'Drafting...' : 'Auto-Draft from NEXORA'}
          </button>
          <button
            type="button"
            onClick={() => setCopilotOpen((o) => !o)}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition inline-flex items-center gap-1.5 ${
              copilotOpen
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
            }`}
          >
            <Target className="h-3.5 w-3.5" /> AI Tailor to JD
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition inline-flex items-center gap-1.5"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Resume'}
          </button>
          <button
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-teal-700 transition inline-flex items-center gap-1.5"
          >
            <Download className="h-4 w-4" /> {downloading ? 'Generating...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-[#0F766E] flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {statusMsg}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center justify-between gap-2 font-medium">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="text-rose-500 hover:text-rose-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Viewport-visible Toast when scrolled down */}
      {(error || statusMsg) && (
        <div
          className={`fixed top-20 right-6 z-40 max-w-md p-3.5 rounded-xl border shadow-xl text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : 'bg-teal-50 border-teal-300 text-[#0F766E]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {error ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {error || statusMsg}
          </span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setStatusMsg(null);
            }}
            className="opacity-70 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* AI Resume Copilot Workspace */}
      {copilotOpen && (
        <div className="card-surface p-6 space-y-4 border-l-4 border-[#0F766E] bg-gradient-to-r from-teal-50/30 to-indigo-50/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0B1F3A] flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#0F766E]" /> AI Resume Copilot (JD Tailoring &amp; Profile Draft)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Grounded in your verified NEXORA skills, completed courses, passed mock exams, and any target Job Description you paste.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCopilotOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close AI Copilot"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-8">
              <textarea
                rows={3}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Paste target Job or Internship Description (requirements, tech stack, responsibilities) to tailor your resume..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <div className="lg:col-span-4 space-y-2">
              <input
                type="text"
                value={assistInstruction}
                onChange={(e) => setAssistInstruction(e.target.value)}
                placeholder="Optional focus (e.g. Emphasize FastAPI & PyTorch)"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={assistLoading === 'tailor_jd' || jdText.trim().length < 20}
                  onClick={() => handleAiAssist('tailor_jd')}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {assistLoading === 'tailor_jd' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Target className="h-3.5 w-3.5" />}
                  {assistLoading === 'tailor_jd' ? 'Tailoring...' : 'Tailor to JD'}
                </button>
                <button
                  type="button"
                  disabled={syncingSkills}
                  onClick={handleSyncNexoraSkills}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingSkills ? 'animate-spin' : ''}`} /> Sync Profile Skills
                </button>
              </div>
            </div>
          </div>

          {assistResult && (
            <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold uppercase">
                    {assistResult.mode === 'auto_draft' ? 'NEXORA Profile Draft' : 'JD Tailoring Preview'}
                  </span>
                  {typeof assistResult.jd_match_score === 'number' && (
                    <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-[#0F766E] border border-teal-200 text-xs font-extrabold">
                      JD Match: {assistResult.jd_match_score}/100
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={applyAllAssistSuggestions}
                  className="px-3.5 py-1.5 rounded-xl bg-[#0F766E] text-white text-xs font-bold hover:bg-teal-700 inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Apply All Suggestions
                </button>
              </div>

              {assistResult.summary && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase text-[#0B1F3A]">Suggested Summary</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextContent = {
                          ...content,
                          personal: { ...content.personal, summary: assistResult.summary },
                        };
                        setContent(nextContent);
                        refreshQuickAts(nextContent);
                      }}
                      className="text-xs font-bold text-[#0F766E] hover:underline"
                    >
                      Apply Summary
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{assistResult.summary}</p>
                </div>
              )}

              {(assistResult.skills_to_add?.length > 0 || assistResult.missing_jd_keywords?.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {assistResult.skills_to_add?.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-bold uppercase text-[#0F766E]">
                          Verified Skills to Add (click to add)
                        </span>
                        <button
                          type="button"
                          onClick={() => mergeUniqueSkills(assistResult.skills_to_add)}
                          className="text-[11px] font-bold text-[#1E3A8A] hover:underline"
                        >
                          Add All
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {assistResult.skills_to_add.map((sk) => (
                          <button
                            key={sk}
                            type="button"
                            onClick={() => mergeUniqueSkills([sk])}
                            className="px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-[#0F766E] text-xs font-semibold hover:bg-teal-100"
                          >
                            + {sk}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {assistResult.missing_jd_keywords?.length > 0 && (
                    <div>
                      <span className="text-[11px] font-bold uppercase text-amber-700 block mb-1.5">
                        Missing JD Keywords (add only if you know them)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {assistResult.missing_jd_keywords.map((kw) => (
                          <button
                            key={kw}
                            type="button"
                            onClick={() => mergeUniqueSkills([kw])}
                            className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100"
                          >
                            + {kw}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {assistResult.drafted_projects?.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase text-[#0B1F3A]">
                    Starter Project Drafts from Your Completed NEXORA Courses/Milestones
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {assistResult.drafted_projects.map((dp, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-indigo-50/40 border border-indigo-200 text-xs space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#0B1F3A]">{dp.title}</div>
                            <div className="text-[11px] text-[#0F766E] font-semibold">{dp.tech_stack}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (content.projects.some((p) => p.title.toLowerCase() === dp.title.toLowerCase())) return;
                              const nextContent = { ...content, projects: [...content.projects, dp] };
                              setContent(nextContent);
                              refreshQuickAts(nextContent);
                            }}
                            className="shrink-0 px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#1E3A8A]"
                          >
                            + Add Project
                          </button>
                        </div>
                        <p className="text-slate-700 whitespace-pre-line">{dp.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {assistResult.section_rewrites?.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold uppercase text-[#0B1F3A]">
                    Tailored Project Bullet Upgrades
                  </span>
                  {assistResult.section_rewrites.map((rw, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#0B1F3A]">{rw.title}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextContent = {
                              ...content,
                              projects: content.projects.map((p, i) =>
                                i === rw.index ? { ...p, description: rw.rewritten_description } : p
                              ),
                            };
                            setContent(nextContent);
                            refreshQuickAts(nextContent);
                          }}
                          className="text-xs font-bold text-[#0F766E] hover:underline"
                        >
                          Apply Rewrite
                        </button>
                      </div>
                      <p className="text-slate-700 whitespace-pre-line">{rw.rewritten_description}</p>
                    </div>
                  ))}
                </div>
              )}

              {(assistResult.rationale || assistResult.tips?.length > 0) && (
                <div className="text-xs text-slate-600 pt-1 border-t border-slate-100 space-y-1">
                  {assistResult.rationale && <p>{assistResult.rationale}</p>}
                  {assistResult.tips?.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5">
                      {assistResult.tips.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ATS Insights Strip */}
      <div className="card-surface p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-3 flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">ATS Score</span>
          <div className="text-4xl font-extrabold text-[#0B1F3A] mt-1">{atsScore}/100</div>
          <div className="w-full h-2 bg-slate-200 rounded-full mt-3 overflow-hidden">
            <div className="h-full bg-[#0F766E] transition-all duration-300" style={{ width: `${atsScore}%` }} />
          </div>
          {atsBreakdown && (
            <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[10px] font-semibold text-slate-600">
              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                Keywords {atsBreakdown.keywords}/{atsBreakdown.keywords_max}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                Sections {atsBreakdown.completeness}/{atsBreakdown.completeness_max}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                Impact {atsBreakdown.impact}/{atsBreakdown.impact_max}
              </span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div>
            <span className="text-xs font-bold text-[#0F766E] uppercase">Matched Keywords</span>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {matchedKeywords.map((kw) => (
                <span key={kw} className="px-2.5 py-0.5 rounded-md bg-teal-50 text-[#0F766E] text-xs font-semibold">
                  {kw}
                </span>
              ))}
            </div>
          </div>
          <div>
            <span className="text-xs font-bold text-amber-700 uppercase">Missing Keyword Suggestions</span>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {missingKeywords.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => mergeUniqueSkills([kw])}
                  title="Click to add to skills & update ATS score"
                  className="px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100"
                >
                  + {kw}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4">
          <span className="text-xs font-bold text-[#0B1F3A] uppercase">Improvement Tips</span>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-600 list-disc pl-4">
            {suggestions.map((tip, idx) => (
              <li key={idx}>{tip}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Split Editor + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Editable Form */}
        <div className="lg:col-span-6 space-y-5">
          {/* Personal Details */}
          <div className="card-surface p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">Personal Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Full Name"
                value={content.personal.full_name || ''}
                onChange={(e) =>
                  setContent({ ...content, personal: { ...content.personal, full_name: e.target.value } })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="email"
                placeholder="Email"
                value={content.personal.email || ''}
                onChange={(e) =>
                  setContent({ ...content, personal: { ...content.personal, email: e.target.value } })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Phone"
                value={content.personal.phone || ''}
                onChange={(e) =>
                  setContent({ ...content, personal: { ...content.personal, phone: e.target.value } })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Location"
                value={content.personal.location || ''}
                onChange={(e) =>
                  setContent({ ...content, personal: { ...content.personal, location: e.target.value } })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="LinkedIn URL"
                value={content.personal.linkedin || ''}
                onChange={(e) =>
                  setContent({ ...content, personal: { ...content.personal, linkedin: e.target.value } })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="GitHub URL"
                value={content.personal.github || ''}
                onChange={(e) =>
                  setContent({ ...content, personal: { ...content.personal, github: e.target.value } })
                }
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Professional Summary</span>
              <button
                type="button"
                disabled={assistLoading === 'rewrite_summary'}
                onClick={() => handleAiAssist('rewrite_summary')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 text-[#0F766E] border border-teal-200 text-[11px] font-bold hover:bg-teal-100 disabled:opacity-60"
              >
                {assistLoading === 'rewrite_summary' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Wand2 className="h-3 w-3" />
                )}
                {assistLoading === 'rewrite_summary' ? 'Writing...' : 'AI Write / Polish'}
              </button>
            </div>
            <textarea
              rows={3}
              placeholder="Professional Summary (or click AI Write / Polish to draft from your NEXORA profile)"
              value={content.personal.summary || ''}
              onChange={(e) =>
                setContent({ ...content, personal: { ...content.personal, summary: e.target.value } })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          {/* Skills */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">Skills</h3>
              <button
                type="button"
                disabled={syncingSkills}
                onClick={handleSyncNexoraSkills}
                className="text-xs font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1 disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 ${syncingSkills ? 'animate-spin' : ''}`} /> Sync Verified Skills
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Add a skill (e.g. PyTorch)"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addSkill())}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="button"
                onClick={addSkill}
                className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {content.skills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 text-xs font-semibold text-slate-800"
                >
                  {skill}
                  <button
                    type="button"
                    onClick={() =>
                      setContent({ ...content, skills: content.skills.filter((s) => s !== skill) })
                    }
                    className="text-slate-400 hover:text-red-600"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Education */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">Education</h3>
              <button
                type="button"
                onClick={() =>
                  setContent({
                    ...content,
                    education: [...content.education, { degree: '', institution: '', year: '', gpa: '' }],
                  })
                }
                className="text-xs font-semibold text-[#0F766E] flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            {content.education.map((edu, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between gap-2">
                  <input
                    type="text"
                    placeholder="Degree"
                    value={edu.degree}
                    onChange={(e) => {
                      const next = [...content.education];
                      next[idx] = { ...edu, degree: e.target.value };
                      setContent({ ...content, education: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setContent({ ...content, education: content.education.filter((_, i) => i !== idx) })
                    }
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Institution"
                    value={edu.institution}
                    onChange={(e) => {
                      const next = [...content.education];
                      next[idx] = { ...edu, institution: e.target.value };
                      setContent({ ...content, education: next });
                    }}
                    className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Year"
                    value={edu.year}
                    onChange={(e) => {
                      const next = [...content.education];
                      next[idx] = { ...edu, year: e.target.value };
                      setContent({ ...content, education: next });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Projects */}
          <div className="card-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">Projects</h3>
              <button
                type="button"
                onClick={() =>
                  setContent({
                    ...content,
                    projects: [...content.projects, { title: '', tech_stack: '', description: '' }],
                  })
                }
                className="text-xs font-semibold text-[#0F766E] flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </button>
            </div>
            {content.projects.map((proj, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between gap-2">
                  <input
                    type="text"
                    placeholder="Project Title"
                    value={proj.title}
                    onChange={(e) => {
                      const next = [...content.projects];
                      next[idx] = { ...proj, title: e.target.value };
                      setContent({ ...content, projects: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setContent({ ...content, projects: content.projects.filter((_, i) => i !== idx) })
                    }
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Tech Stack"
                  value={proj.tech_stack}
                  onChange={(e) => {
                    const next = [...content.projects];
                    next[idx] = { ...proj, tech_stack: e.target.value };
                    setContent({ ...content, projects: next });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">Description / Impact Bullets</span>
                  <button
                    type="button"
                    disabled={assistLoading === `project-${idx}`}
                    onClick={() =>
                      handleAiAssist('enhance_item', {
                        loadingKey: `project-${idx}`,
                        itemType: 'project',
                        index: idx,
                        title: proj.title,
                        subtitle: proj.tech_stack,
                        description: proj.description,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] border border-teal-200 text-[11px] font-bold hover:bg-teal-100 disabled:opacity-60"
                  >
                    {assistLoading === `project-${idx}` ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {assistLoading === `project-${idx}` ? 'Rewriting...' : 'AI Rewrite Impact'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  placeholder="Impact & description (write rough notes and click AI Rewrite Impact)"
                  value={proj.description}
                  onChange={(e) => {
                    const next = [...content.projects];
                    next[idx] = { ...proj, description: e.target.value };
                    setContent({ ...content, projects: next });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
            ))}
          </div>

          {/* Experience & Certifications */}
          <div className="card-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">
                Experience / Internships
              </h3>
              <button
                type="button"
                onClick={() =>
                  setContent({
                    ...content,
                    experience: [...content.experience, { role: '', company: '', duration: '', description: '' }],
                  })
                }
                className="text-xs font-semibold text-[#0F766E] flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            {content.experience.map((exp, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between gap-2">
                  <input
                    type="text"
                    placeholder="Role"
                    value={exp.role}
                    onChange={(e) => {
                      const next = [...content.experience];
                      next[idx] = { ...exp, role: e.target.value };
                      setContent({ ...content, experience: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setContent({ ...content, experience: content.experience.filter((_, i) => i !== idx) })
                    }
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Company / Lab"
                    value={exp.company}
                    onChange={(e) => {
                      const next = [...content.experience];
                      next[idx] = { ...exp, company: e.target.value };
                      setContent({ ...content, experience: next });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Duration"
                    value={exp.duration}
                    onChange={(e) => {
                      const next = [...content.experience];
                      next[idx] = { ...exp, duration: e.target.value };
                      setContent({ ...content, experience: next });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">Key Contributions</span>
                  <button
                    type="button"
                    disabled={assistLoading === `exp-${idx}`}
                    onClick={() =>
                      handleAiAssist('enhance_item', {
                        loadingKey: `exp-${idx}`,
                        itemType: 'experience',
                        index: idx,
                        title: exp.role,
                        subtitle: exp.company,
                        meta: exp.duration,
                        description: exp.description,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] border border-teal-200 text-[11px] font-bold hover:bg-teal-100 disabled:opacity-60"
                  >
                    {assistLoading === `exp-${idx}` ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {assistLoading === `exp-${idx}` ? 'Rewriting...' : 'AI Rewrite Impact'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  placeholder="Key contributions (write rough notes and click AI Rewrite Impact)"
                  value={exp.description}
                  onChange={(e) => {
                    const next = [...content.experience];
                    next[idx] = { ...exp, description: e.target.value };
                    setContent({ ...content, experience: next });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
            ))}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">Certifications</h3>
              <button
                type="button"
                onClick={() =>
                  setContent({
                    ...content,
                    certifications: [...content.certifications, { name: '', issuer: '', year: '' }],
                  })
                }
                className="text-xs font-semibold text-[#0F766E] flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            {content.certifications.map((cert, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  placeholder="Certificate Name"
                  value={cert.name}
                  onChange={(e) => {
                    const next = [...content.certifications];
                    next[idx] = { ...cert, name: e.target.value };
                    setContent({ ...content, certifications: next });
                  }}
                  className="col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  placeholder="Issuer"
                  value={cert.issuer}
                  onChange={(e) => {
                    const next = [...content.certifications];
                    next[idx] = { ...cert, issuer: e.target.value };
                    setContent({ ...content, certifications: next });
                  }}
                  className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  placeholder="Year"
                  value={cert.year}
                  onChange={(e) => {
                    const next = [...content.certifications];
                    next[idx] = { ...cert, year: e.target.value };
                    setContent({ ...content, certifications: next });
                  }}
                  className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setContent({
                      ...content,
                      certifications: content.certifications.filter((_, i) => i !== idx),
                    })
                  }
                  className="col-span-1 text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Live ATS Resume Preview */}
        <div className="lg:col-span-6">
          <div className="card-surface p-8 sticky top-6 space-y-5 border border-slate-300">
            <div className="border-b-2 border-[#0B1F3A] pb-4">
              <h2 className="text-2xl font-extrabold text-[#0B1F3A]">
                {content.personal.full_name || 'Your Name'}
              </h2>
              <p className="text-sm font-semibold text-[#0F766E] mt-0.5">Target Role: {targetRole}</p>
              <p className="text-xs text-slate-600 mt-1.5">
                {[
                  content.personal.email,
                  content.personal.phone,
                  content.personal.location,
                  content.personal.linkedin,
                  content.personal.github,
                ]
                  .filter(Boolean)
                  .join('  •  ')}
              </p>
            </div>

            {content.personal.summary && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] mb-1">
                  Professional Summary
                </h4>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">{content.personal.summary}</p>
              </div>
            )}

            {content.skills.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] mb-1">
                  Technical Skills
                </h4>
                <p className="text-xs text-slate-700">{content.skills.join(', ')}</p>
              </div>
            )}

            {content.education.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] mb-1.5">
                  Education
                </h4>
                {content.education.map((edu, i) => (
                  <div key={i} className="text-xs mb-1.5">
                    <span className="font-bold text-slate-900">{edu.degree}</span>
                    {edu.institution && <span> — {edu.institution}</span>}
                    {edu.year && <span className="text-slate-500"> ({edu.year})</span>}
                  </div>
                ))}
              </div>
            )}

            {content.experience.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] mb-1.5">
                  Experience
                </h4>
                {content.experience.map((exp, i) => (
                  <div key={i} className="text-xs mb-2.5">
                    <div className="font-bold text-slate-900">
                      {exp.role} {exp.company && `— ${exp.company}`} {exp.duration && `(${exp.duration})`}
                    </div>
                    <p className="text-slate-600 mt-0.5 whitespace-pre-line">{exp.description}</p>
                  </div>
                ))}
              </div>
            )}

            {content.projects.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] mb-1.5">
                  Projects
                </h4>
                {content.projects.map((proj, i) => (
                  <div key={i} className="text-xs mb-2.5">
                    <div className="font-bold text-slate-900">
                      {proj.title} {proj.tech_stack && `| ${proj.tech_stack}`}
                    </div>
                    <p className="text-slate-600 mt-0.5 whitespace-pre-line">{proj.description}</p>
                  </div>
                ))}
              </div>
            )}

            {content.certifications.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] mb-1.5">
                  Certifications
                </h4>
                <ul className="text-xs text-slate-700 space-y-1 list-disc pl-4">
                  {content.certifications.map((c, i) => (
                    <li key={i}>
                      {c.name} {c.issuer && `— ${c.issuer}`} {c.year && `(${c.year})`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
