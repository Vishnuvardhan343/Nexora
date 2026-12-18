import React, { useEffect, useState } from 'react';
import { BookOpen, Play, Sparkles, X } from 'lucide-react';
import { SeverityBadge, StatusBadge } from '../components/FacultyBadges';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface CourseItem {
  id: number;
  title: string;
}

interface SyllabusDoc {
  id: number;
  course_id: number;
  file_name: string;
  is_confirmed: boolean;
}

interface GapAnalysisSummary {
  id: number;
  course_id: number;
  course_title: string;
  academic_year: string;
  semester: number;
  status: string;
  summary: { total_gaps?: number; critical?: number; high?: number; coverage_score?: number };
  created_at: string;
}

interface GapItem {
  id: number;
  skill_name: string;
  gap_type: string;
  severity: string;
  confidence_score: number;
  evidence_source: string;
  current_coverage: string;
  expected_coverage: string;
  recommended_action_type: string;
  faculty_decision: string;
  faculty_note: string;
}

export const FacultyGapAnalysisPage: React.FC = () => {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [docs, setDocs] = useState<SyllabusDoc[]>([]);
  const [analyses, setAnalyses] = useState<GapAnalysisSummary[]>([]);
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<number | null>(null);
  const [items, setItems] = useState<GapItem[]>([]);

  const [courseFilter, setCourseFilter] = useState<number | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');

  const [drawerItem, setDrawerItem] = useState<GapItem | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [running, setRunning] = useState(false);
  const [buildingCourseId, setBuildingCourseId] = useState<number | null>(null);
  const [bridgeCourses, setBridgeCourses] = useState<any[]>([]);
  const [banner, setBanner] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBase = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, dRes, aRes, aiRes] = await Promise.all([
        api.get<CourseItem[]>('/faculty/courses'),
        api.get<SyllabusDoc[]>('/faculty/syllabus'),
        api.get<GapAnalysisSummary[]>('/faculty/gap-analysis'),
        api.get<any[]>('/faculty/ai-courses').catch(() => ({ data: [] })),
      ]);
      setCourses(cRes.data);
      setDocs(dRes.data.filter((d) => d.is_confirmed));
      setAnalyses(aRes.data);
      setBridgeCourses(aiRes.data || []);
      if (aRes.data.length > 0 && !selectedAnalysisId) {
        setSelectedAnalysisId(aRes.data[0].id);
      }
    } catch {
      setError('Failed to load gap analyses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBase();
  }, []);

  useEffect(() => {
    if (!selectedAnalysisId) return;
    api
      .get<{ items: GapItem[] }>(`/faculty/gap-analysis/${selectedAnalysisId}`)
      .then((res) => setItems(res.data.items))
      .catch(() => setItems([]));
  }, [selectedAnalysisId]);

  const handleRunAnalysis = async () => {
    const targetDoc =
      courseFilter === 'all'
        ? docs[0]
        : docs.find((d) => d.course_id === courseFilter) || docs[0];
    if (!targetDoc) {
      setBanner('Please confirm a parsed syllabus in Syllabus & Documents before running gap analysis.');
      return;
    }
    setRunning(true);
    setBanner(null);
    try {
      const res = await api.post<{ analysis_id: number }>('/faculty/gap-analysis/run', {
        course_id: targetDoc.course_id,
        syllabus_document_id: targetDoc.id,
        academic_year: '2026-2027',
        semester: 6,
      });
      await loadBase();
      setSelectedAnalysisId(res.data.analysis_id);
      setBanner('New gap analysis completed and saved to history.');
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Gap analysis failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleDecision = async (itemId: number, decision: string) => {
    try {
      const res = await api.patch<{ created_recommendation_id?: number }>(
        `/faculty/gap-analysis/items/${itemId}`,
        { faculty_decision: decision, faculty_note: noteInput }
      );
      if (res.data.created_recommendation_id) {
        setBanner(`Gap item accepted — Draft Recommendation #${res.data.created_recommendation_id} created.`);
      }
      setDrawerItem(null);
      if (selectedAnalysisId) {
        const ref = await api.get<{ items: GapItem[] }>(`/faculty/gap-analysis/${selectedAnalysisId}`);
        setItems(ref.data.items);
      }
    } catch {
      setBanner('Could not update decision.');
    }
  };

  const handleBuildBridgeCourse = async (item: GapItem) => {
    setBuildingCourseId(item.id);
    setBanner(null);
    const activeRun = analyses.find((a) => a.id === selectedAnalysisId);
    try {
      const res = await api.post('/faculty/ai-courses/build-from-gap', {
        topic_wish: `Bridge Module: ${item.skill_name}`,
        domain: activeRun?.course_title || 'Computer Science',
        level: 'Intermediate',
        learning_style: 'Hands-on',
        num_modules: 4,
        semester: activeRun?.semester,
        syllabus_gaps: `${item.gap_type} (${item.severity}): ${item.expected_coverage}`,
        publish_now: true,
      });
      setBridgeCourses((prev) => [res.data, ...prev]);
      setBanner(
        `AI Bridge Course "${res.data.title}" (${res.data.modules?.length || 0} modules) built & published for department students!`
      );
      setDrawerItem(null);
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Unable to build AI bridge course right now.');
    } finally {
      setBuildingCourseId(null);
    }
  };

  const handleTogglePublish = async (courseId: number, publish: boolean) => {
    try {
      const res = await api.patch(`/faculty/ai-courses/${courseId}/publish`, { is_published: publish });
      setBridgeCourses((prev) => prev.map((c) => (c.id === courseId ? res.data : c)));
    } catch {
      setBanner('Could not update course publish status.');
    }
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadBase} />;

  const filteredItems = items.filter((it) => {
    if (severityFilter !== 'all' && it.severity !== severityFilter) return false;
    if (actionFilter !== 'all' && it.recommended_action_type !== actionFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Course filter"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Assigned Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>

          <select
            aria-label="Severity filter"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            aria-label="Action filter"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Action Types</option>
            <option value="Add Theory">Add Theory</option>
            <option value="Add Lab">Add Lab</option>
            <option value="Update Existing Unit">Update Existing Unit</option>
            <option value="Remove Outdated Topic">Remove Outdated Topic</option>
            <option value="No Action">No Action</option>
          </select>
        </div>

        <button
          onClick={handleRunAnalysis}
          disabled={running}
          className="px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-teal-700 inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Play className="h-4 w-4" />
          {running ? 'Running Agent...' : 'Run Gap Analysis'}
        </button>
      </div>

      {banner && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E]">
          {banner}
        </div>
      )}

      {/* History Selector */}
      {analyses.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {analyses.map((a) => (
            <button
              key={a.id}
              onClick={() => setSelectedAnalysisId(a.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                selectedAnalysisId === a.id
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Run #{a.id} • {a.course_title.split(':')[0]} • {new Date(a.created_at).toLocaleDateString()} (
              {a.summary?.total_gaps ?? 0} gaps)
            </button>
          ))}
        </div>
      )}

      {/* Results Table */}
      <div className="card-surface p-6">
        {filteredItems.length === 0 ? (
          <EmptyState
            title="No gap items match your filters"
            description="Select a different analysis run or adjust severity/action filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 pr-3">Skill</th>
                  <th className="py-2.5 pr-3">Gap Type</th>
                  <th className="py-2.5 pr-3">Severity</th>
                  <th className="py-2.5 pr-3">Confidence</th>
                  <th className="py-2.5 pr-3">Evidence Source</th>
                  <th className="py-2.5 pr-3">Recommended Action</th>
                  <th className="py-2.5 pr-3">Decision</th>
                  <th className="py-2.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-bold text-[#0B1F3A]">{it.skill_name}</td>
                    <td className="py-3 pr-3 text-xs text-slate-700">{it.gap_type}</td>
                    <td className="py-3 pr-3"><SeverityBadge severity={it.severity} /></td>
                    <td className="py-3 pr-3 text-xs font-semibold text-[#0F766E]">
                      {Math.round(it.confidence_score * 100)}%
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600 max-w-[200px] truncate">
                      {it.evidence_source}
                    </td>
                    <td className="py-3 pr-3 text-xs font-medium text-[#1E3A8A]">
                      {it.recommended_action_type}
                    </td>
                    <td className="py-3 pr-3"><StatusBadge status={it.faculty_decision} /></td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => {
                          setDrawerItem(it);
                          setNoteInput(it.faculty_note || '');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Department AI Bridge Courses */}
      {bridgeCourses.length > 0 && (
        <div className="card-surface p-5 space-y-3 border-l-4 border-[#0F766E]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-[#0F766E]" /> Published Department AI Bridge Courses ({bridgeCourses.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {bridgeCourses.slice(0, 6).map((bc) => (
              <div key={bc.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-[#0B1F3A]">{bc.title}</div>
                  <div className="text-slate-500 mt-0.5">{bc.domain} • {bc.modules?.length || 0} Modules</div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className={`px-2 py-0.5 rounded font-semibold ${bc.is_published ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                    {bc.is_published ? 'Published to Dept' : 'Draft Only'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(bc.id, !bc.is_published)}
                    className="font-semibold text-[#1E3A8A] hover:underline"
                  >
                    {bc.is_published ? 'Unpublish' : 'Publish'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {drawerItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full p-6 overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <SeverityBadge severity={drawerItem.severity} />
                <h3 className="text-xl font-bold text-[#0B1F3A] mt-1">{drawerItem.skill_name}</h3>
              </div>
              <button
                onClick={() => setDrawerItem(null)}
                className="p-2 rounded-lg hover:bg-slate-100"
                aria-label="Close drawer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold uppercase text-slate-500">Industry Evidence</span>
                <p className="text-slate-800 mt-1">{drawerItem.evidence_source}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold uppercase text-slate-500">Current Syllabus Coverage</span>
                <p className="text-slate-800 mt-1">{drawerItem.current_coverage}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200">
                <span className="text-xs font-bold uppercase text-[#0F766E]">Expected Coverage &amp; Action</span>
                <p className="text-slate-800 mt-1">{drawerItem.expected_coverage}</p>
                <p className="text-xs font-semibold text-[#1E3A8A] mt-2">
                  Suggested: {drawerItem.recommended_action_type}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Faculty Review Note</label>
              <textarea
                rows={3}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Add pedagogical context or rejection reason..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                onClick={() => handleDecision(drawerItem.id, 'Accepted')}
                className="px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-bold hover:bg-teal-700"
              >
                Accept for Recommendation
              </button>
              <button
                onClick={() => handleDecision(drawerItem.id, 'Deferred')}
                className="px-4 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600"
              >
                Defer
              </button>
              <button
                onClick={() => handleDecision(drawerItem.id, 'False Positive')}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
              >
                Mark False Positive
              </button>
              <button
                onClick={() => handleDecision(drawerItem.id, 'Rejected')}
                className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700"
              >
                Reject
              </button>
            </div>

            <button
              type="button"
              disabled={buildingCourseId === drawerItem.id}
              onClick={() => handleBuildBridgeCourse(drawerItem)}
              className="w-full px-4 py-3 rounded-xl bg-gradient-to-r from-[#0B1F3A] to-[#0F766E] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {buildingCourseId === drawerItem.id
                ? 'Building Department AI Bridge Course...'
                : 'Build & Publish AI Bridge Course for Students'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
