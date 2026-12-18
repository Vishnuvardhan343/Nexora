import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Bookmark, CheckCircle2, Clock, ExternalLink, Layers, Loader2, Plus, Search, Sparkles, Star, ThumbsUp } from 'lucide-react';
import api from '../services/api';
import { Course } from '../types';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';

const DOMAINS = [
  'all',
  'Artificial Intelligence',
  'Data Science',
  'Web Development',
  'Cloud Computing',
  'Cybersecurity',
  'Software Engineering',
];

const LEVELS = ['all', 'Beginner', 'Intermediate', 'Advanced'];

export const CourseAgentPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'syllabus' | 'external' | 'resources' | 'ai_built'>('syllabus');
  const [keyword, setKeyword] = useState(searchParams.get('q') || '');
  const [domain, setDomain] = useState('all');
  const [level, setLevel] = useState('all');
  const [courses, setCourses] = useState<Course[]>([]);
  const [aiCourses, setAiCourses] = useState<any[]>([]);
  const [buildTopic, setBuildTopic] = useState('');
  const [buildDomain, setBuildDomain] = useState('Artificial Intelligence');
  const [buildLevel, setBuildLevel] = useState('Intermediate');
  const [buildStyle, setBuildStyle] = useState('Hands-on');
  const [buildModules, setBuildModules] = useState(4);
  const [buildingCourse, setBuildingCourse] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [resources, setResources] = useState<any[]>([]);
  const [resScope, setResScope] = useState('all');
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newType, setNewType] = useState('Interactive Lab');
  const [newStyle, setNewStyle] = useState('Hands-on');
  const [newDomain, setNewDomain] = useState('Artificial Intelligence');
  const [newSkill, setNewSkill] = useState('');
  const [newShare, setNewShare] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCourses = async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'resources') {
        const res = await api.get('/student/resources', {
          params: { domain, scope: resScope, q: keyword.trim() || undefined },
        });
        setResources(res.data || []);
      } else if (tab === 'ai_built') {
        const res = await api.get('/student/ai-courses');
        setAiCourses(res.data || []);
      } else {
        const res = await api.get<Course[]>('/student/courses/recommendations', {
          params: {
            source_type: tab,
            domain,
            level,
            q: keyword.trim() || undefined,
          },
        });
        setCourses(res.data);
      }
    } catch {
      setError('Failed to fetch recommendations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses();
  }, [tab, domain, level, resScope]);

  const handleAddVaultResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newUrl.trim()) return;
    await api.post('/student/resources', {
      title: newTitle.trim(),
      url: newUrl.trim(),
      resource_type: newType,
      learning_style: newStyle,
      domain: newDomain,
      skill_tag: newSkill.trim(),
      share_with_peers: newShare,
    });
    setNewTitle('');
    setNewUrl('');
    setNewSkill('');
    fetchCourses();
  };

  const handleInteract = async (id: number, patch: Record<string, any>) => {
    await api.post(`/student/resources/${id}/interact`, patch);
    fetchCourses();
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCourses();
  };

  const handleBuildAiCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buildTopic.trim()) return;
    setBuildingCourse(true);
    setBuildError(null);
    try {
      const res = await api.post('/student/ai-courses/build', {
        topic_wish: buildTopic.trim(),
        domain: buildDomain,
        level: buildLevel,
        learning_style: buildStyle,
        num_modules: buildModules,
      });
      setBuildTopic('');
      setAiCourses((prev) => [res.data, ...prev]);
      navigate(`/student/courses/built/${res.data.id}`);
    } catch (err: any) {
      setBuildError(err?.response?.data?.detail || 'Unable to build custom AI course right now.');
    } finally {
      setBuildingCourse(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setTab('syllabus')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                tab === 'syllabus'
                  ? 'bg-[#0B1F3A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              From My Syllabus
            </button>
            <button
              onClick={() => setTab('external')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                tab === 'external'
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              External Courses
            </button>
            <button
              onClick={() => setTab('resources')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                tab === 'resources'
                  ? 'bg-[#1E3A8A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Curated Resources &amp; My Vault
            </button>
            <button
              onClick={() => setTab('ai_built')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition inline-flex items-center gap-1.5 ${
                tab === 'ai_built'
                  ? 'bg-gradient-to-r from-[#0B1F3A] to-[#0F766E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> AI Built Courses
            </button>
          </div>

          <span className="text-xs font-medium text-slate-500">
            {tab === 'syllabus'
              ? 'Official university courses mapped to industry skills'
              : tab === 'external'
              ? 'Curated external upskilling courses (free & paid)'
              : tab === 'ai_built'
              ? 'Outline-first custom & faculty bridge courses grounded via RAG'
              : 'Interactive labs, videos, faculty-pinned links & your personal study vault'}
          </span>
        </div>

        <form onSubmit={handleSearch} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Search courses, skills, or providers..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by domain"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            >
              {DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d === 'all' ? 'All Domains' : d}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l === 'all' ? 'All Levels' : l}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition"
            >
              Apply
            </button>
          </div>
        </form>
      </div>

      {/* Results */}
      {tab === 'ai_built' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleBuildAiCourse}
            className="card-surface p-5 space-y-3 border border-teal-200 bg-gradient-to-r from-teal-50/40 to-indigo-50/30"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[#0F766E]" /> + Build Custom AI Course (Outline-First + Lazy Study &amp; Exam Player)
              </h3>
              <span className="text-[11px] font-semibold text-slate-500">
                Grounded in your dept syllabus &amp; verified RAG docs
              </span>
            </div>

            {buildError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                {buildError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                type="text"
                required
                value={buildTopic}
                onChange={(e) => setBuildTopic(e.target.value)}
                placeholder="What custom course do you want to build? (e.g. FastAPI + LangGraph RAG Systems)"
                className="md:col-span-5 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
              <select
                value={buildDomain}
                onChange={(e) => setBuildDomain(e.target.value)}
                className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                {DOMAINS.filter((d) => d !== 'all').map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={buildLevel}
                onChange={(e) => setBuildLevel(e.target.value)}
                className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
              <select
                value={buildStyle}
                onChange={(e) => setBuildStyle(e.target.value)}
                className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="Hands-on">Hands-on Code</option>
                <option value="Exam-Prep">Exam Revision</option>
                <option value="Concept-First">Concept Intuition</option>
              </select>
              <select
                value={buildModules}
                onChange={(e) => setBuildModules(Number(e.target.value))}
                className="md:col-span-1 px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                title="Number of modules"
              >
                <option value={3}>3 Mod</option>
                <option value={4}>4 Mod</option>
                <option value={5}>5 Mod</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={buildingCourse}
              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {buildingCourse ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {buildingCourse ? 'Generating Course Outline...' : 'Build My AI Course'}
            </button>
          </form>

          {loading ? (
            <LoadingSkeleton count={3} />
          ) : aiCourses.length === 0 ? (
            <EmptyState
              title="No AI Built Courses yet"
              description="Build a custom AI course above or wait for your faculty to publish a department gap-bridge course."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {aiCourses
                .filter((ac) => {
                  if (domain !== 'all' && ac.domain !== domain) return false;
                  if (level !== 'all' && ac.level !== level) return false;
                  if (keyword.trim()) {
                    const hay = `${ac.title} ${ac.description} ${ac.domain} ${(ac.skills || []).join(' ')}`.toLowerCase();
                    if (!hay.includes(keyword.trim().toLowerCase())) return false;
                  }
                  return true;
                })
                .map((ac) => (
                  <div key={ac.id} className="card-surface p-5 flex flex-col justify-between space-y-4 border-t-4 border-[#0F766E]">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-md font-bold ${
                            ac.is_published ? 'bg-[#0B1F3A] text-white' : 'bg-indigo-50 text-indigo-800'
                          }`}
                        >
                          {ac.is_published ? 'Department Bridge Course' : 'Personal AI Course'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] font-semibold">
                          {ac.modules?.length || 0} Modules • {ac.level}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-[#0B1F3A] leading-snug">{ac.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-3">{ac.description}</p>

                      <div className="flex flex-wrap gap-1.5">
                        {(ac.skills || []).slice(0, 4).map((s: string) => (
                          <span key={s} className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium text-slate-700">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3 pt-1">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-semibold text-slate-600">
                          <span>Progress</span>
                          <span>
                            {ac.completed_lessons}/{ac.total_lessons} Lessons ({ac.progress_pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-[#0F766E]" style={{ width: `${Math.min(100, ac.progress_pct)}%` }} />
                        </div>
                      </div>

                      <Link
                        to={`/student/courses/built/${ac.id}`}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#1E3A8A] transition"
                      >
                        <Layers className="h-3.5 w-3.5" /> Open Interactive Course Player
                      </Link>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : tab === 'resources' ? (
        <div className="space-y-6">
          <form onSubmit={handleAddVaultResource} className="card-surface p-5 space-y-3 border border-indigo-200 bg-indigo-50/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-1.5">
                <Plus className="h-4 w-4 text-[#0F766E]" /> Add to Personal Resource Vault
              </h3>
              <select
                value={resScope}
                onChange={(e) => setResScope(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="all">All Visible Resources</option>
                <option value="curated">Verified Curated</option>
                <option value="faculty">Faculty Pinned</option>
                <option value="mine">My Vault Only</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Resource Title"
                className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
              <input
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://..."
                className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
              <select value={newType} onChange={(e) => setNewType(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                <option value="Interactive Lab">Interactive Lab</option>
                <option value="Video">Video</option>
                <option value="Documentation">Documentation</option>
                <option value="Practice Repo">Practice Repo</option>
                <option value="Cheatsheet">Cheatsheet</option>
              </select>
              <select value={newStyle} onChange={(e) => setNewStyle(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                <option value="Hands-on">Hands-on</option>
                <option value="Visual">Visual</option>
                <option value="Reading">Reading</option>
                <option value="Problem-Solving">Problem-Solving</option>
              </select>
              <select value={newDomain} onChange={(e) => setNewDomain(e.target.value)} className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                {DOMAINS.filter((d) => d !== 'all').map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <input
                type="text"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                placeholder="Skill tag (e.g. PyTorch)"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
              <label className="lg:col-span-2 flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input type="checkbox" checked={newShare} onChange={(e) => setNewShare(e.target.checked)} className="rounded border-slate-300" />
                <span>Share with department classmates</span>
              </label>
              <button type="submit" className="lg:col-span-2 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold">
                Save &amp; Verify URL
              </button>
            </div>
          </form>

          {loading ? (
            <LoadingSkeleton count={3} />
          ) : resources.length === 0 ? (
            <EmptyState title="No matching resources found" description="Add a link to your vault above or broaden your domain filter." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {resources.map((r) => (
                <div key={r.id} className="card-surface p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="px-2 py-0.5 rounded-md bg-teal-50 text-[#0F766E] font-bold">
                        {r.resource_type} • {r.learning_style}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold capitalize">
                        {r.source_scope.replace('_', ' ')}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#0B1F3A]">{r.title}</h3>
                    <p className="text-xs text-slate-600">{r.description || `${r.domain} • ${r.skill_tag}`}</p>
                    <input
                      type="text"
                      defaultValue={r.personal_note || ''}
                      onBlur={(e) => {
                        if (e.target.value !== (r.personal_note || '')) {
                          handleInteract(r.id, { personal_note: e.target.value });
                        }
                      }}
                      placeholder="Add personal study note..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50"
                    />
                  </div>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => handleInteract(r.id, { is_helpful: !r.is_helpful })}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                          r.is_helpful ? 'bg-teal-50 border-teal-300 text-[#0F766E] font-semibold' : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" /> {r.upvotes}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInteract(r.id, { is_bookmarked: !r.is_bookmarked })}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                          r.is_bookmarked ? 'bg-amber-50 border-amber-300 text-amber-800 font-semibold' : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        <Bookmark className="h-3.5 w-3.5" /> {r.is_bookmarked ? 'Saved' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInteract(r.id, { is_completed: !r.is_completed })}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                          r.is_completed ? 'bg-emerald-50 border-emerald-300 text-emerald-700 font-semibold' : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> {r.is_completed ? 'Done' : 'Mark Done'}
                      </button>
                    </div>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                    >
                      Open {r.is_verified ? 'Verified Resource' : 'Link'} <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : loading ? (
        <LoadingSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchCourses} />
      ) : courses.length === 0 ? (
        <EmptyState
          title="No matching courses found"
          description="Try clearing your search keyword or selecting a different domain or difficulty level."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {courses.map((course) => (
            <div key={course.id} className="card-surface overflow-hidden flex flex-col">
              <div className="relative h-44 bg-slate-100">
                <img
                  src={course.thumbnail_url}
                  alt={course.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-3 left-3 flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold shadow-sm ${
                      course.source_type === 'syllabus'
                        ? 'bg-[#0B1F3A] text-white'
                        : 'bg-[#0F766E] text-white'
                    }`}
                  >
                    {course.source_type === 'syllabus' ? 'University Syllabus' : 'External Course'}
                  </span>
                </div>
                <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-white/95 text-[#0B1F3A] text-xs font-extrabold shadow-sm">
                  {course.match_score}% Match
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span className="font-semibold text-[#1E3A8A]">{course.domain}</span>
                    <span className="flex items-center gap-1 text-amber-600 font-semibold">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {course.rating.toFixed(1)}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-[#0B1F3A] leading-snug">{course.title}</h3>
                  <p className="text-xs text-slate-500 mt-1">{course.provider}</p>

                  <div className="flex flex-wrap items-center gap-2 mt-3 text-xs text-slate-600">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 font-medium">{course.level}</span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {course.duration}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold ${
                        course.price_type === 'free'
                          ? 'bg-teal-50 text-[#0F766E]'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {course.price_type === 'free' ? 'Free' : `$${course.price}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {course.skills.slice(0, 4).map((skill) => (
                      <span
                        key={skill}
                        className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-700"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>

                  {course.reason && (
                    <div className="mt-3.5 p-3 rounded-xl bg-teal-50/70 border border-teal-100 text-xs text-slate-700">
                      <div className="flex items-center gap-1.5 font-semibold text-[#0F766E] mb-1">
                        <Sparkles className="h-3.5 w-3.5" /> Why this course
                      </div>
                      <p className="leading-relaxed">{course.reason}</p>
                    </div>
                  )}
                </div>

                {course.url && course.url.startsWith('/student/') ? (
                  <Link
                    to={course.url}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition"
                  >
                    <BookOpen className="h-4 w-4" />
                    Open AI Course Player
                  </Link>
                ) : (
                  <a
                    href={course.url}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition"
                  >
                    <BookOpen className="h-4 w-4" />
                    {course.source_type === 'syllabus' ? 'View Syllabus Resource' : 'Enroll / View Course'}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
