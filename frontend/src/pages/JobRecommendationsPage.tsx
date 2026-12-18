import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Building2, ExternalLink, MapPin, MessageSquare, Sparkles } from 'lucide-react';
import api from '../services/api';
import { JobRecommendation } from '../types';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';

export const JobRecommendationsPage: React.FC = () => {
  const [jobs, setJobs] = useState<JobRecommendation[]>([]);
  const [location, setLocation] = useState('all');
  const [employmentType, setEmploymentType] = useState('all');
  const [minMatch, setMinMatch] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchJobs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<JobRecommendation[]>('/student/jobs/recommendations', {
        params: {
          location,
          employment_type: employmentType,
          min_match: minMatch,
        },
      });
      setJobs(res.data);
    } catch {
      setError('Unable to load job recommendations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs();
  }, [location, employmentType, minMatch]);

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="card-surface p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Location</label>
          <select
            aria-label="Filter by location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Locations</option>
            <option value="Hyderabad">Hyderabad</option>
            <option value="Bengaluru">Bengaluru</option>
            <option value="Remote">Remote</option>
            <option value="Pune">Pune</option>
            <option value="Chennai">Chennai</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Employment Type</label>
          <select
            aria-label="Filter by employment type"
            value={employmentType}
            onChange={(e) => setEmploymentType(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Types</option>
            <option value="Full-time">Full-time</option>
            <option value="Internship">Internship</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Minimum Match Score: {minMatch}%
          </label>
          <input
            type="range"
            min={0}
            max={90}
            step={10}
            value={minMatch}
            onChange={(e) => setMinMatch(Number(e.target.value))}
            className="w-full mt-2 accent-[#0F766E]"
          />
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchJobs} />
      ) : jobs.length === 0 ? (
        <EmptyState
          title="No jobs match your current filters"
          description="Try lowering the minimum match score or selecting All Locations."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {jobs.map((job) => (
            <div key={job.id} className="card-surface p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-[#0B1F3A]">{job.title}</h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1">
                      <span className="flex items-center gap-1 font-semibold text-[#1E3A8A]">
                        <Building2 className="h-3.5 w-3.5" /> {job.company}
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" /> {job.location}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 font-medium">
                        {job.employment_type}
                      </span>
                      {job.salary_range && (
                        <span className="font-semibold text-[#0F766E]">{job.salary_range}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="px-3 py-1 rounded-xl bg-teal-50 border border-teal-200 text-[#0F766E] text-xs font-extrabold">
                      {job.match_score}% Tech Match
                    </span>
                    {typeof job.communication_fit_score === 'number' && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-[#1E3A8A] text-[11px] font-bold">
                        {job.communication_fit_score}% Interview Fit
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                      Genuine Verified
                    </span>
                  </div>
                </div>

                <p className="text-sm text-slate-600 leading-relaxed">{job.description}</p>

                <div>
                  <span className="text-xs font-semibold text-slate-500">Required Skills:</span>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {job.required_skills.map((skill) => {
                      const isMissing = job.missing_skills.includes(skill);
                      return (
                        <span
                          key={skill}
                          className={`px-2.5 py-0.5 rounded-md text-xs font-medium ${
                            isMissing
                              ? 'bg-amber-50 border border-amber-200 text-amber-800'
                              : 'bg-teal-50 border border-teal-200 text-[#0F766E]'
                          }`}
                        >
                          {skill} {isMissing ? '(Missing)' : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {job.soft_skills && job.soft_skills.length > 0 && (
                  <div>
                    <span className="text-xs font-semibold text-slate-500">Communication &amp; Non-Technical Fit:</span>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {job.soft_skills.map((s) => (
                        <span key={s} className="px-2.5 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[#1E3A8A] text-xs font-medium">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {job.hiring_rounds && job.hiring_rounds.length > 0 && (
                  <div className="text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-600">Hiring Rounds:</span>{' '}
                    {job.hiring_rounds.join(' → ')}
                  </div>
                )}

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
                  <div className="flex items-center gap-1.5 font-semibold text-[#0B1F3A] mb-1">
                    <Sparkles className="h-3.5 w-3.5 text-[#0F766E]" /> Why this role is recommended
                  </div>
                  <p>{job.reason}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Link
                  to={`/student/skill-analysis?tab=interview&role=${encodeURIComponent(job.title)}`}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#1E3A8A] text-[#1E3A8A] text-sm font-semibold hover:bg-indigo-50 transition"
                >
                  <MessageSquare className="h-4 w-4" />
                  Practice Interview
                </Link>
                <a
                  href={job.apply_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition"
                >
                  <Briefcase className="h-4 w-4" />
                  Apply Now
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
