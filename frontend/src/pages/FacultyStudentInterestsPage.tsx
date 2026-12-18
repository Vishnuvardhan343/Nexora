import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CalendarPlus,
  Download,
  Flame,
  Sparkles,
  Users,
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
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface InterestCluster {
  topic_cluster: string;
  domain: string;
  student_count: number;
  demand_level: string;
  semesters_interested: number[];
  syllabus_coverage_status: string;
  avg_readiness_score: number;
  recommended_action: string;
}

interface InterestResponse {
  department: string;
  domain_breakdown: { domain: string; count: number }[];
  doubt_heatmap?: { domain: string; topic: string; semester: number; doubt_count: number }[];
  raw_wishes: {
    student_id: number;
    source_type: string;
    domain: string;
    topic_wish: string;
    target_role: string;
    semester: number;
  }[];
  report: {
    executive_summary: string;
    majority_clusters: InterestCluster[];
    cross_year_bridge_insight: string;
    faculty_action_items: string[];
    total_signals: number;
  };
}

export const FacultyStudentInterestsPage: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<InterestResponse | null>(null);
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [buildingClusterIdx, setBuildingClusterIdx] = useState<number | null>(null);
  const [bridgeMsg, setBridgeMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInterests = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<InterestResponse>('/faculty/student-interests', {
        params: semesterFilter !== 'all' ? { semester: Number(semesterFilter) } : undefined,
      });
      setData(res.data);
    } catch {
      setError('Unable to load student interest & demand report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInterests();
  }, [semesterFilter]);

  const exportCsv = () => {
    if (!data?.report.majority_clusters.length) return;
    const header = 'Topic Cluster,Domain,Student Count,Demand Level,Syllabus Coverage,Avg Readiness %,Recommended Action\n';
    const rows = data.report.majority_clusters
      .map(
        (c) =>
          `"${c.topic_cluster}","${c.domain}",${c.student_count},"${c.demand_level}","${c.syllabus_coverage_status}",${c.avg_readiness_score},"${c.recommended_action}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'NEXORA_Student_Interest_Report.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleBuildClusterBridgeCourse = async (cluster: InterestCluster, idx: number) => {
    setBuildingClusterIdx(idx);
    setBridgeMsg(null);
    try {
      const res = await api.post('/faculty/ai-courses/build-from-gap', {
        topic_wish: cluster.topic_cluster,
        domain: cluster.domain,
        level: 'Intermediate',
        learning_style: 'Hands-on',
        num_modules: 4,
        semester: cluster.semesters_interested?.[0],
        syllabus_gaps: cluster.syllabus_coverage_status,
        publish_now: true,
      });
      setBridgeMsg(
        `AI Bridge Course "${res.data.title}" built & published for ${cluster.student_count} interested students!`
      );
    } catch (err: any) {
      setBridgeMsg(err?.response?.data?.detail || 'Unable to build AI bridge course right now.');
    } finally {
      setBuildingClusterIdx(null);
    }
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !data) return <ErrorState message={error || 'No data'} onRetry={loadInterests} />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="card-surface p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0B1F3A]">
            Student Learning Interests &amp; Demand Analytics
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Discover what students wish to learn so you can plan workshops, bootcamps, or training requests for majority demand.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by semester"
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
              <option key={sem} value={String(sem)}>
                Semester {sem}
              </option>
            ))}
          </select>
          <button
            onClick={exportCsv}
            disabled={!data.report.majority_clusters.length}
            className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
          >
            <Download className="h-4 w-4" /> Export Report
          </button>
        </div>
      </div>

      {/* Executive Summary */}
      {bridgeMsg && (
        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-semibold text-[#0F766E]">
          {bridgeMsg}
        </div>
      )}
      <div className="rounded-2xl bg-[#0B1F3A] text-white p-6 space-y-3">
        <div className="flex items-center gap-2 text-teal-300 text-xs font-semibold uppercase">
          <Sparkles className="h-4 w-4" /> AI Student Interest Report • {data.report.total_signals} Signals Analyzed
        </div>
        <p className="text-sm text-slate-100 leading-relaxed">{data.report.executive_summary}</p>
        <div className="p-3 rounded-xl bg-white/10 text-xs text-teal-200">
          <span className="font-bold">Cross-Year Bridge Insight: </span>
          {data.report.cross_year_bridge_insight}
        </div>
      </div>

      {data.report.total_signals === 0 ? (
        <EmptyState
          title="No student interest signals recorded yet"
          description="As students create Learning Paths or Custom AI Exams, their domain wishes and readiness scores will automatically populate here."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Domain Demand Bar Chart */}
            <div className="lg:col-span-6 card-surface p-6">
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 className="h-5 w-5 text-[#0F766E]" />
                <h3 className="text-base font-bold text-[#0B1F3A]">Demand by Domain</h3>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.domain_breakdown} margin={{ top: 5, right: 16, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="domain" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0F766E" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Recommended Faculty Actions */}
            <div className="lg:col-span-6 card-surface p-6 space-y-4">
              <h3 className="text-base font-bold text-[#0B1F3A]">Recommended Faculty Actions</h3>
              <ul className="space-y-2.5 text-sm text-slate-700">
                {data.report.faculty_action_items.map((item, idx) => (
                  <li key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Student Doubt & Confusion Heatmap */}
          {data.doubt_heatmap && data.doubt_heatmap.length > 0 && (
            <div className="card-surface p-6 space-y-4 border-l-4 border-amber-500">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  Student AI Doubt &amp; Confusion Heatmap
                </h3>
                <p className="text-xs text-slate-500">
                  Most-asked syllabus &amp; coding doubts from students — use this to plan targeted doubt-clearing sessions.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.doubt_heatmap.slice(0, 6).map((d, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-[#0B1F3A]">{d.topic}</div>
                      <div className="text-slate-600">{d.domain} • Sem {d.semester}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                        {d.doubt_count} Doubts
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/faculty/training-requests?domain=${encodeURIComponent(d.domain)}&topic=${encodeURIComponent(d.topic)}&count=${d.doubt_count}`
                          )
                        }
                        className="block mt-1 text-[11px] font-semibold text-[#0F766E] hover:underline"
                      >
                        Plan Remedial →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Majority Interest Clusters */}
          <div className="space-y-4">
            <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Flame className="h-5 w-5 text-amber-500" /> Majority Student Interest Clusters
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {data.report.majority_clusters.map((cluster, idx) => (
                <div key={idx} className="card-surface p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-[#0F766E] text-xs font-bold">
                        {cluster.domain}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-bold inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" /> {cluster.student_count} Requests ({cluster.demand_level})
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-[#0B1F3A]">{cluster.topic_cluster}</h4>
                    <div className="text-xs text-slate-600 space-y-1">
                      <p>
                        <span className="font-semibold">Syllabus Status:</span> {cluster.syllabus_coverage_status}
                      </p>
                      <p>
                        <span className="font-semibold">Semesters:</span>{' '}
                        {cluster.semesters_interested.map((s) => `Sem ${s}`).join(', ') || 'All'} •{' '}
                        <span className="font-semibold">Avg Readiness:</span> {cluster.avg_readiness_score}%
                      </p>
                      <p className="text-slate-700 pt-1">{cluster.recommended_action}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      onClick={() =>
                        navigate(
                          `/faculty/training-requests?domain=${encodeURIComponent(cluster.domain)}&topic=${encodeURIComponent(
                            cluster.topic_cluster
                          )}&count=${cluster.student_count}`
                        )
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <CalendarPlus className="h-4 w-4" /> Plan Session
                    </button>
                    <button
                      type="button"
                      disabled={buildingClusterIdx === idx}
                      onClick={() => handleBuildClusterBridgeCourse(cluster, idx)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-60"
                    >
                      <BookOpen className="h-4 w-4" />
                      {buildingClusterIdx === idx ? 'Building Course...' : 'Build AI Bridge Course'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
