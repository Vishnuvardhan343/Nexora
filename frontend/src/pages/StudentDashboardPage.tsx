import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FileText,
  RefreshCw,
  Sparkles,
  Target,
  UserCheck,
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
import api from '../services/api';
import { DashboardSummary } from '../types';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';

interface ActiveLearningPath {
  id: number;
  path_title: string;
  completion_pct: number;
  milestones: {
    id: number;
    phase_number: number;
    week_range: string;
    title: string;
    is_completed: boolean;
  }[];
}

interface AcademicLinks {
  department: string;
  semester: number;
  section: string;
  mentor_faculty?: {
    full_name: string;
    email: string;
    designation: string;
  } | null;
  subject_teachers: {
    course_title: string;
    faculty_name: string;
    semester: number;
    section: string;
  }[];
}

export const StudentDashboardPage: React.FC = () => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [activePath, setActivePath] = useState<ActiveLearningPath | null>(null);
  const [academicLinks, setAcademicLinks] = useState<AcademicLinks | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, pathsRes, linksRes] = await Promise.allSettled([
        api.get<DashboardSummary>('/student/dashboard', {
          params: refresh ? { refresh: true } : undefined,
        }),
        api.get<ActiveLearningPath[]>('/student/learning-paths'),
        api.get<AcademicLinks>('/student/academic-links'),
      ]);

      if (dashRes.status === 'fulfilled') {
        setData(dashRes.value.data);
      } else {
        setError('Unable to load your student dashboard. Please try again.');
      }

      if (pathsRes.status === 'fulfilled' && pathsRes.value.data?.length) {
        setActivePath(pathsRes.value.data[0]);
      } else {
        setActivePath(null);
      }

      if (linksRes.status === 'fulfilled') {
        setAcademicLinks(linksRes.value.data);
      }
    } catch {
      setError('Unable to load your student dashboard. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  if (loading) return <LoadingSkeleton count={3} />;
  if (error || !data) return <ErrorState message={error || 'No data'} onRetry={() => fetchDashboard(false)} />;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-[#0B1F3A] text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-teal-300 text-xs font-semibold mb-3">
            <Sparkles className="h-3.5 w-3.5" />
            Target Role: {data.target_role}
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold">Welcome back, {data.student_name}</h2>
          <p className="text-slate-300 text-sm mt-1">
            College ID: {data.college_id} • Your personalized AI curriculum &amp; career readiness overview.
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/student/learning-path"
            className="px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-teal-600 text-xs font-semibold text-white transition flex items-center gap-1.5"
          >
            <Compass className="h-4 w-4" /> Learning Path
          </Link>
          <Link
            to="/student/courses"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition flex items-center gap-1.5"
          >
            <BookOpen className="h-4 w-4" /> Course Agent
          </Link>
          <Link
            to="/student/skill-analysis"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition flex items-center gap-1.5"
          >
            <Target className="h-4 w-4" /> Skill Analysis
          </Link>
          <Link
            to="/student/resume"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition flex items-center gap-1.5"
          >
            <FileText className="h-4 w-4" /> Resume Builder
          </Link>
          <Link
            to="/student/jobs"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition flex items-center gap-1.5"
          >
            <Briefcase className="h-4 w-4" /> Jobs
          </Link>
          <button
            onClick={() => fetchDashboard(true)}
            title="Re-run AI agents with latest profile and syllabus"
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-teal-200 transition flex items-center gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh AI
          </button>
        </div>
      </div>

      {/* New Account Onboarding Prompt (if target role not yet set) */}
      {(data.target_role === 'Not Set' || data.profile_completeness < 40) && (
        <div className="card-surface p-4 sm:p-5 border border-indigo-200 bg-indigo-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Complete Your Profile to Personalize All AI Agents
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Set your target career role, current semester, and skills in My Profile so courses, certifications, and genuine job recommendations match you accurately.
            </p>
          </div>
          <Link
            to="/student/profile"
            className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#0B1F3A] text-white text-xs font-semibold transition"
          >
            Set Up Profile <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Syllabus Bridge & Ahead-of-Syllabus Callout */}
      <div className="card-surface p-4 sm:p-5 border border-teal-200 bg-teal-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-[#0F766E] text-white shrink-0">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Bridge Syllabus Gaps &amp; Learn Ahead (1st Year → 2nd Year+ Topics)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              College syllabi can lag behind industry updates. Build a custom learning path that pulls in upcoming-year
              domain topics and recommends courses, certifications, and genuine internships.
            </p>
          </div>
        </div>
        <Link
          to="/student/learning-path"
          className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#1E3A8A] text-white text-xs font-semibold transition"
        >
          Plan My Path <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Skill Readiness</span>
            <Target className="h-4 w-4 text-[#0F766E]" />
          </div>
          <div className="text-3xl font-extrabold text-[#0B1F3A] mt-2">
            {data.skill_readiness_score}%
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-[#0F766E] rounded-full"
              style={{ width: `${data.skill_readiness_score}%` }}
            />
          </div>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Profile Completeness</span>
            <UserCheck className="h-4 w-4 text-[#1E3A8A]" />
          </div>
          <div className="text-3xl font-extrabold text-[#0B1F3A] mt-2">
            {data.profile_completeness}%
          </div>
          <Link
            to="/student/profile"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] mt-3 hover:underline"
          >
            Update Profile <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Priority Skill Gaps</span>
            <ClipboardCheck className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-3xl font-extrabold text-[#0B1F3A] mt-2">{data.skill_gaps.length}</div>
          <p className="text-xs text-slate-600 mt-2 truncate">
            {data.skill_gaps.slice(0, 3).join(', ') || 'No major gaps detected'}
          </p>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Top Job Match</span>
            <Briefcase className="h-4 w-4 text-[#0F766E]" />
          </div>
          <div className="text-3xl font-extrabold text-[#0B1F3A] mt-2">
            {data.top_jobs[0]?.match_score ?? 0}%
          </div>
          <p className="text-xs text-slate-600 mt-2 truncate">
            {data.top_jobs[0]?.title || 'Explore matching roles'}
          </p>
        </div>
      </div>

      {/* Active Learning Path + Academic Mentor & Syllabus Links */}
      {(activePath || academicLinks) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 card-surface p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                  Active Learning Path
                </span>
                <h3 className="text-base font-bold text-[#0B1F3A] mt-0.5">
                  {activePath ? activePath.path_title : 'No Personalized Learning Path Yet'}
                </h3>
              </div>
              {activePath && (
                <span className="px-2.5 py-1 rounded-full bg-teal-50 text-[#0F766E] text-xs font-bold shrink-0">
                  {activePath.completion_pct}% Complete
                </span>
              )}
            </div>

            {activePath ? (
              <>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F766E] rounded-full transition-all"
                    style={{ width: `${activePath.completion_pct}%` }}
                  />
                </div>
                {(() => {
                  const nextMs = activePath.milestones?.find((m) => !m.is_completed);
                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-slate-600">
                        {nextMs ? (
                          <>
                            <span className="font-semibold text-[#0B1F3A]">
                              Next: Phase {nextMs.phase_number} — {nextMs.title}
                            </span>{' '}
                            ({nextMs.week_range})
                          </>
                        ) : (
                          <span className="font-semibold text-[#0F766E]">All milestones completed!</span>
                        )}
                      </div>
                      <Link
                        to="/student/learning-path"
                        className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-semibold transition"
                      >
                        Continue Path <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  );
                })()}
              </>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  Generate a roadmap tailored to your semester syllabus and career goal.
                </p>
                <Link
                  to="/student/learning-path"
                  className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold"
                >
                  Create Path <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 card-surface p-5 flex flex-col justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A]">
                College Academic Link
              </span>
              <h3 className="text-base font-bold text-[#0B1F3A] mt-0.5">
                {academicLinks?.department || 'Department'} • Sem {academicLinks?.semester || '-'} (Sec {academicLinks?.section || 'A'})
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                {academicLinks?.mentor_faculty
                  ? `Mentor: ${academicLinks.mentor_faculty.full_name} (${academicLinks.mentor_faculty.designation})`
                  : 'Faculty mentor not assigned yet.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(academicLinks?.subject_teachers || []).slice(0, 3).map((st, idx) => (
                <span
                  key={`${st.course_title}-${idx}`}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-medium truncate max-w-full"
                  title={`${st.course_title} — ${st.faculty_name}`}
                >
                  {st.course_title}
                </span>
              ))}
              {(!academicLinks?.subject_teachers || academicLinks.subject_teachers.length === 0) && (
                <span className="text-xs text-slate-400">No enrolled syllabus subjects yet.</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Chart + Skill Gap Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 card-surface p-6">
          <h3 className="text-base font-bold text-[#0B1F3A] mb-1">Skill Readiness by Category</h3>
          <p className="text-xs text-slate-500 mb-5">
            Aggregated from your syllabus coursework, mock exams, and declared skills
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.skill_categories} margin={{ top: 5, right: 16, left: -16, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="readiness" fill="#0F766E" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 card-surface p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-[#0B1F3A]">Latest Skill-Gap Summary</h3>
            <p className="text-xs text-slate-500 mt-1">
              Missing competencies for <span className="font-semibold text-slate-700">{data.target_role}</span>
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              {data.skill_gaps.length > 0 ? (
                data.skill_gaps.map((gap) => (
                  <Link
                    key={gap}
                    to={`/student/courses?q=${encodeURIComponent(gap)}`}
                    title={`Find courses to learn ${gap}`}
                    className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold transition"
                  >
                    {gap} →
                  </Link>
                ))
              ) : (
                <div className="flex items-center gap-2 text-sm text-[#0F766E]">
                  <CheckCircle2 className="h-4 w-4" /> All core target role skills covered!
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Upcoming Mock Exams
            </h4>
            <div className="space-y-2.5">
              {data.upcoming_exams.slice(0, 3).map((exam) => (
                <div
                  key={exam.id}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70"
                >
                  <div className="min-w-0 pr-2">
                    <p className="text-sm font-semibold text-[#0B1F3A] truncate">{exam.title}</p>
                    <p className="text-xs text-slate-500">
                      {exam.domain} • {exam.total_questions} Qs • {exam.duration_minutes}m
                    </p>
                  </div>
                  <Link
                    to="/student/skill-analysis"
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                  >
                    {exam.latest_score !== null && exam.latest_score !== undefined
                      ? `${exam.latest_score}%`
                      : 'Take Exam'}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recommended Courses & Top Jobs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0B1F3A]">Recommended Courses</h3>
            <Link to="/student/courses" className="text-xs font-semibold text-[#0F766E] hover:underline">
              View All
            </Link>
          </div>
          <div className="space-y-3">
            {data.recommended_courses.slice(0, 3).map((course) => (
              <Link
                key={course.id}
                to={`/student/courses?q=${encodeURIComponent(course.title)}`}
                className="flex items-center gap-3.5 p-3 rounded-xl border border-slate-200/80 hover:border-[#0F766E] hover:bg-slate-50 transition"
              >
                <img
                  src={course.thumbnail_url}
                  alt={course.title}
                  className="h-14 w-20 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        course.source_type === 'syllabus'
                          ? 'bg-indigo-50 text-[#1E3A8A]'
                          : 'bg-teal-50 text-[#0F766E]'
                      }`}
                    >
                      {course.source_type === 'syllabus' ? 'Syllabus' : 'External'}
                    </span>
                    <span className="text-xs font-bold text-[#0F766E]">{course.match_score}% Match</span>
                  </div>
                  <p className="text-sm font-semibold text-[#0B1F3A] truncate mt-0.5">{course.title}</p>
                  <p className="text-xs text-slate-500 truncate">{course.provider}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="card-surface p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#0B1F3A]">Top Job Matches</h3>
            <Link to="/student/jobs" className="text-xs font-semibold text-[#0F766E] hover:underline">
              Explore Jobs
            </Link>
          </div>
          <div className="space-y-3">
            {data.top_jobs.map((job) => (
              <div
                key={job.id}
                className="p-3.5 rounded-xl border border-slate-200/80 hover:bg-slate-50 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0B1F3A] truncate">{job.title}</p>
                  <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-teal-50 text-[#0F766E] text-xs font-bold">
                    {job.match_score}% Match
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  {job.company} • {job.location} • {job.employment_type}
                </p>
                {job.missing_skills.length > 0 && (
                  <p className="text-xs text-amber-700 mt-1.5">
                    Missing: {job.missing_skills.slice(0, 3).join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
