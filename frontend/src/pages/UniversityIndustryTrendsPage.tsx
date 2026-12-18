import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, TrendingUp } from 'lucide-react';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface UniTrend {
  skill: string;
  domain: string;
  relevant_departments: string[];
  coverage_status: string;
  demand_level: string;
  source_name: string;
  source_url: string;
  published_date: string;
  evidence: string;
}

export const UniversityIndustryTrendsPage: React.FC = () => {
  const [domain, setDomain] = useState('all');
  const [trends, setTrends] = useState<UniTrend[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTrends = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<UniTrend[]>('/university/industry-trends', { params: { domain } });
      setTrends(res.data);
    } catch {
      setError('Failed to load industry trends.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTrends();
  }, [domain]);

  if (loading) return <LoadingSkeleton count={4} />;
  if (error) return <ErrorState message={error} onRetry={loadTrends} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <select
          aria-label="Domain filter"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Domains</option>
          <option value="Artificial Intelligence">Artificial Intelligence</option>
          <option value="Data Science">Data Science</option>
          <option value="Cloud Computing">Cloud Computing</option>
          <option value="Software Engineering">Software Engineering</option>
        </select>
        <span className="text-xs text-slate-500">
          Every trend displays its verified source attribution and publication date.
        </span>
      </div>

      {trends.length === 0 ? (
        <EmptyState title="No trends found" description="Select All Domains to view all industry trends." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {trends.map((t, i) => (
            <div key={i} className="card-surface p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-[#1E3A8A] font-semibold">
                    {t.relevant_departments.join(', ')}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold ${
                      t.coverage_status === 'Covered'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {t.coverage_status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[#0F766E]" />
                  <h3 className="text-base font-bold text-[#0B1F3A]">{t.skill}</h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{t.evidence}</p>
                <div className="text-[11px] text-slate-500">
                  Source:{' '}
                  <a href={t.source_url} target="_blank" rel="noreferrer" className="text-[#1E3A8A] font-semibold hover:underline inline-flex items-center gap-1">
                    {t.source_name} <ExternalLink className="h-3 w-3" />
                  </a>
                  <div>Published: {t.published_date}</div>
                </div>
              </div>
              <div className="flex gap-2">
                <Link
                  to="/university/curriculum-alignment"
                  className="flex-1 text-center py-2 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
                >
                  Related Courses
                </Link>
                <Link
                  to="/university/gap-analysis"
                  className="flex-1 text-center py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                >
                  Gap Analysis
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
