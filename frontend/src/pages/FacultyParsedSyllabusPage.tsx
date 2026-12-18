import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ExternalLink, Layers, Link2, Plus, Save, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface ParsedPayload {
  document: {
    id: number;
    course_id: number;
    course_title: string;
    file_name: string;
    version_label: string;
    academic_year: string;
    semester: number;
    parsing_status: string;
    is_confirmed: boolean;
    confirmed_at?: string | null;
  };
  parsed: {
    course_title: string;
    course_code: string;
    credits: number;
    outcomes: string[];
    units: {
      unit: string;
      lessons?: { lesson_title: string; hours?: string; topics: string[]; key_concepts?: string[] }[];
      topics: string[];
    }[];
    labs: string[];
    references: string[];
    assessment_structure: Record<string, string>;
    confidence: Record<string, number>;
  };
}

export const FacultyParsedSyllabusPage: React.FC = () => {
  const { documentId } = useParams<{ documentId: string }>();
  const [data, setData] = useState<ParsedPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pinnedRes, setPinnedRes] = useState<any[]>([]);
  const [pinTitle, setPinTitle] = useState('');
  const [pinUrl, setPinUrl] = useState('');
  const [pinType, setPinType] = useState('Video');
  const [pinUnit, setPinUnit] = useState('');
  const [bpTitle, setBpTitle] = useState('');
  const [creatingBp, setCreatingBp] = useState(false);
  const [prewarming, setPrewarming] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ParsedPayload>(`/faculty/syllabus/${documentId}`);
      setData(res.data);
      const rRes = await api.get('/faculty/resources', { params: { course_id: res.data.document.course_id } });
      setPinnedRes(rRes.data || []);
      if (res.data.parsed.units?.length && !pinUnit) {
        setPinUnit(res.data.parsed.units[0].unit);
      }
      if (!bpTitle) {
        setBpTitle(`${res.data.parsed.course_code}: Unit Pattern Assessment`);
      }
    } catch {
      setError('Unable to load parsed syllabus.');
    } finally {
      setLoading(false);
    }
  };

  const handlePinResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !pinTitle.trim() || !pinUrl.trim()) return;
    await api.post('/faculty/resources', {
      course_id: data.document.course_id,
      unit_title: pinUnit,
      title: pinTitle.trim(),
      url: pinUrl.trim(),
      resource_type: pinType,
      domain: data.parsed.course_title,
      skill_tag: data.parsed.course_code,
    });
    setPinTitle('');
    setPinUrl('');
    setMsg('Pinned study resource for students!');
    loadDetail();
  };

  const handleDeletePinned = async (rid: number) => {
    await api.delete(`/faculty/resources/${rid}`);
    loadDetail();
  };

  const handleCreateBlueprint = async () => {
    if (!data || !bpTitle.trim()) return;
    setCreatingBp(true);
    try {
      await api.post('/faculty/exam-blueprints', {
        title: bpTitle.trim(),
        domain: 'Artificial Intelligence',
        course_id: data.document.course_id,
        duration_minutes: 20,
        description: `Fixed assessment pattern for ${data.parsed.course_title} with freshly varying questions each attempt.`,
      });
      setMsg(`Created same-pattern varying assessment "${bpTitle.trim()}" for students!`);
    } finally {
      setCreatingBp(false);
    }
  };

  const handlePrewarmKit = async () => {
    if (!data) return;
    setPrewarming(true);
    setMsg(null);
    setError(null);
    try {
      const res = await api.post(`/faculty/courses/${data.document.course_id}/prewarm`);
      setMsg(
        `Cohort Study Kit warmed: ${res.data.rag_chunks_indexed} RAG chunks indexed, ` +
          `${res.data.flashcard_decks_warmed} flashcard decks, ${res.data.exam_questions_warmed} exam bank items ` +
          `(status: ${res.data.stopped_reason}).`
      );
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Pre-warm failed.');
    } finally {
      setPrewarming(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [documentId]);

  const handleSave = async () => {
    if (!data) return;
    setSaving(true);
    setMsg(null);
    try {
      await api.put(`/faculty/syllabus/${documentId}`, {
        course_title: data.parsed.course_title,
        course_code: data.parsed.course_code,
        credits: Number(data.parsed.credits),
        outcomes: data.parsed.outcomes,
        units: data.parsed.units,
        labs: data.parsed.labs,
        references: data.parsed.references,
        assessment_structure: data.parsed.assessment_structure,
      });
      setMsg('Corrections saved to database.');
    } catch {
      setError('Failed to save corrections.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    setConfirming(true);
    setMsg(null);
    try {
      await handleSave();
      await api.post(`/faculty/syllabus/${documentId}/confirm`);
      setMsg('Syllabus confirmed! You can now run Gap Analysis for this course.');
      loadDetail();
    } catch {
      setError('Could not confirm syllabus.');
    } finally {
      setConfirming(false);
    }
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error || !data) return <ErrorState message={error || 'Not found'} onRetry={loadDetail} />;

  const { document: doc, parsed } = data;
  const confBadge = (key: string) => {
    const val = parsed.confidence?.[key] ?? 0.85;
    return (
      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E]">
        AI Confidence: {Math.round(val * 100)}%
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/faculty/syllabus"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B1F3A] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Syllabus &amp; Documents
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handlePrewarmKit}
            disabled={prewarming}
            className="px-4 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm font-semibold hover:bg-amber-100 inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {prewarming ? 'Warming RAG & Flashcards...' : 'Pre-Warm Cohort Study Kit (RAG + Flashcards)'}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Corrections'}
          </button>
          <button
            onClick={handleConfirm}
            disabled={confirming}
            className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-teal-700 inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="h-4 w-4" />
            {doc.is_confirmed ? 'Re-confirm Syllabus' : 'Confirm Parsed Syllabus'}
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      {/* Header Meta */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs text-slate-500">{doc.file_name} • {doc.version_label}</span>
            <h2 className="text-xl font-bold text-[#0B1F3A]">{parsed.course_title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {confBadge('course_meta')}
            <StatusBadge status={doc.is_confirmed ? 'Verified' : 'Unverified'} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Course Title</label>
            <input
              type="text"
              value={parsed.course_title}
              onChange={(e) => setData({ ...data, parsed: { ...parsed, course_title: e.target.value } })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Course Code</label>
            <input
              type="text"
              value={parsed.course_code}
              onChange={(e) => setData({ ...data, parsed: { ...parsed, course_code: e.target.value } })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Credits</label>
            <input
              type="number"
              min={1}
              max={10}
              value={parsed.credits}
              onChange={(e) => setData({ ...data, parsed: { ...parsed, credits: Number(e.target.value) } })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Course Outcomes */}
      <div className="card-surface p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-bold text-[#0B1F3A]">Course Outcomes</h3>
            {confBadge('outcomes')}
          </div>
          <button
            type="button"
            onClick={() =>
              setData({
                ...data,
                parsed: { ...parsed, outcomes: [...parsed.outcomes, 'CO: New course outcome'] },
              })
            }
            className="text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1"
          >
            <Plus className="h-3.5 w-3.5" /> Add Outcome
          </button>
        </div>
        {parsed.outcomes.map((co, idx) => (
          <div key={idx} className="flex gap-2 items-center">
            <input
              type="text"
              value={co}
              onChange={(e) => {
                const next = [...parsed.outcomes];
                next[idx] = e.target.value;
                setData({ ...data, parsed: { ...parsed, outcomes: next } });
              }}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="button"
              onClick={() =>
                setData({
                  ...data,
                  parsed: { ...parsed, outcomes: parsed.outcomes.filter((_, i) => i !== idx) },
                })
              }
              className="p-2 text-slate-400 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Units, Lessons & Topics */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-bold text-[#0B1F3A]">Units, Lessons &amp; Topics</h3>
            {confBadge('units')}
          </div>
          <button
            type="button"
            onClick={() =>
              setData({
                ...data,
                parsed: {
                  ...parsed,
                  units: [
                    ...parsed.units,
                    {
                      unit: `Unit ${parsed.units.length + 1}: New Unit`,
                      lessons: [{ lesson_title: 'Lesson 1', hours: '2 hrs', topics: ['Topic 1'], key_concepts: [] }],
                      topics: ['Topic 1'],
                    },
                  ],
                },
              })
            }
            className="text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1"
          >
            <Plus className="h-3.5 w-3.5" /> Add Unit
          </button>
        </div>

        <div className="space-y-4">
          {parsed.units.map((u, idx) => {
            const lessons = u.lessons && u.lessons.length > 0 ? u.lessons : [];
            return (
              <div key={idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={u.unit}
                    onChange={(e) => {
                      const next = [...parsed.units];
                      next[idx] = { ...u, unit: e.target.value };
                      setData({ ...data, parsed: { ...parsed, units: next } });
                    }}
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...parsed.units];
                      const nextLessons = [
                        ...lessons,
                        { lesson_title: `Lesson ${lessons.length + 1}`, hours: '', topics: ['New topic'], key_concepts: [] },
                      ];
                      next[idx] = {
                        ...u,
                        lessons: nextLessons,
                        topics: Array.from(new Set(nextLessons.flatMap((l) => l.topics))),
                      };
                      setData({ ...data, parsed: { ...parsed, units: next } });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Lesson
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setData({
                        ...data,
                        parsed: { ...parsed, units: parsed.units.filter((_, i) => i !== idx) },
                      })
                    }
                    className="p-1.5 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {lessons.length > 0 ? (
                  <div className="space-y-2 pl-3 border-l-2 border-teal-200">
                    {lessons.map((l, lIdx) => (
                      <div key={lIdx} className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1.5">
                        <div className="flex flex-wrap gap-2 items-center">
                          <input
                            type="text"
                            value={l.lesson_title}
                            onChange={(e) => {
                              const next = [...parsed.units];
                              const nextLessons = [...lessons];
                              nextLessons[lIdx] = { ...l, lesson_title: e.target.value };
                              next[idx] = { ...u, lessons: nextLessons };
                              setData({ ...data, parsed: { ...parsed, units: next } });
                            }}
                            placeholder="Lesson Title"
                            className="flex-1 min-w-[180px] px-2.5 py-1 rounded border border-slate-300 text-xs font-semibold text-[#0B1F3A]"
                          />
                          <input
                            type="text"
                            value={l.hours || ''}
                            onChange={(e) => {
                              const next = [...parsed.units];
                              const nextLessons = [...lessons];
                              nextLessons[lIdx] = { ...l, hours: e.target.value };
                              next[idx] = { ...u, lessons: nextLessons };
                              setData({ ...data, parsed: { ...parsed, units: next } });
                            }}
                            placeholder="Hours"
                            className="w-20 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...parsed.units];
                              const nextLessons = lessons.filter((_, i) => i !== lIdx);
                              next[idx] = {
                                ...u,
                                lessons: nextLessons,
                                topics: Array.from(new Set(nextLessons.flatMap((x) => x.topics))),
                              };
                              setData({ ...data, parsed: { ...parsed, units: next } });
                            }}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={l.topics.join(', ')}
                          onChange={(e) => {
                            const next = [...parsed.units];
                            const nextLessons = [...lessons];
                            nextLessons[lIdx] = {
                              ...l,
                              topics: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                            };
                            next[idx] = {
                              ...u,
                              lessons: nextLessons,
                              topics: Array.from(new Set(nextLessons.flatMap((x) => x.topics))),
                            };
                            setData({ ...data, parsed: { ...parsed, units: next } });
                          }}
                          placeholder="Comma-separated topics in this lesson"
                          className="w-full px-2.5 py-1 rounded border border-slate-200 text-xs text-slate-700"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={u.topics.join(', ')}
                    onChange={(e) => {
                      const next = [...parsed.units];
                      next[idx] = { ...u, topics: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) };
                      setData({ ...data, parsed: { ...parsed, units: next } });
                    }}
                    placeholder="Comma-separated topics"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Labs & References */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card-surface p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#0B1F3A]">Labs</h3>
              {confBadge('labs')}
            </div>
            <button
              type="button"
              onClick={() =>
                setData({ ...data, parsed: { ...parsed, labs: [...parsed.labs, 'New Lab Exercise'] } })
              }
              className="text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" /> Add Lab
            </button>
          </div>
          {parsed.labs.map((lab, idx) => (
            <div key={idx} className="flex gap-2 items-center">
              <input
                type="text"
                value={lab}
                onChange={(e) => {
                  const next = [...parsed.labs];
                  next[idx] = e.target.value;
                  setData({ ...data, parsed: { ...parsed, labs: next } });
                }}
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  setData({ ...data, parsed: { ...parsed, labs: parsed.labs.filter((_, i) => i !== idx) } })
                }
                className="text-slate-400 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="card-surface p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#0B1F3A]">Textbooks &amp; Assessment</h3>
            {confBadge('references')}
          </div>
          {parsed.references.map((ref, idx) => (
            <input
              key={idx}
              type="text"
              value={ref}
              onChange={(e) => {
                const next = [...parsed.references];
                next[idx] = e.target.value;
                setData({ ...data, parsed: { ...parsed, references: next } });
              }}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          ))}
          <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
            Assessment: CIE {parsed.assessment_structure.internal_cie || '30%'} • Lab{' '}
            {parsed.assessment_structure.lab_practical || '20%'} • End Sem{' '}
            {parsed.assessment_structure.end_semester_exam || '50%'}
          </div>
        </div>
      </div>

      {/* Pinned Course/Unit Study Resources & Fixed-Pattern Exam Blueprint */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handlePinResource} className="card-surface p-6 space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#0F766E]" /> Pin Study Resources for Students ({pinnedRes.length})
          </h3>
          <p className="text-xs text-slate-500">
            Attach NPTEL videos, official docs, or GitHub labs to this course. They appear automatically in Student Learning Paths &amp; Vault.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={pinTitle}
              onChange={(e) => setPinTitle(e.target.value)}
              placeholder="Resource Title (e.g. MIT 6.867 Lecture)"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="url"
              value={pinUrl}
              onChange={(e) => setPinUrl(e.target.value)}
              placeholder="https://..."
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <select value={pinType} onChange={(e) => setPinType(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white">
              <option value="Video">Video</option>
              <option value="Interactive Lab">Interactive Lab</option>
              <option value="Documentation">Documentation</option>
              <option value="Practice Repo">Practice Repo</option>
            </select>
            <input
              type="text"
              value={pinUnit}
              onChange={(e) => setPinUnit(e.target.value)}
              placeholder="Unit Title"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold">
            Pin Verified Resource
          </button>

          {pinnedRes.length > 0 && (
            <div className="space-y-2 pt-2">
              {pinnedRes.map((r) => (
                <div key={r.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <a href={r.url} target="_blank" rel="noreferrer" className="min-w-0 flex items-center gap-1.5 font-semibold text-[#0B1F3A] hover:underline truncate">
                    <span className="truncate">{r.title} ({r.resource_type})</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                  <button type="button" onClick={() => handleDeletePinned(r.id)} className="text-slate-400 hover:text-rose-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>

        <div className="card-surface p-6 space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#1E3A8A]" /> Publish Same-Pattern Varying Assessment
          </h3>
          <p className="text-xs text-slate-500">
            Create a fixed exam blueprint (Part A: 4×1M Conceptual + Part B: 2×2M Applied Code Trace) where students get fresh non-repeating questions every attempt.
          </p>
          <input
            type="text"
            value={bpTitle}
            onChange={(e) => setBpTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
          <button
            type="button"
            disabled={creatingBp}
            onClick={handleCreateBlueprint}
            className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
          >
            {creatingBp ? 'Publishing...' : 'Create Varying-Question Blueprint'}
          </button>
        </div>
      </div>
    </div>
  );
};
