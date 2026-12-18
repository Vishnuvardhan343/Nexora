import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, Layers, TrendingUp } from 'lucide-react';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface TrendItem {
  skill: string;
  domain: string;
  demand_level: string;
  coverage_status: string;
  source_name: string;
  source_url: string;
  published_date: string;
  evidence: string;
}

export const FacultyIndustryTrendsPage: React.FC = () => {
  const navigate = useNavigate();
  const [domain, setDomain] = useState('all');
  const [coverageFilter, setCoverageFilter] = useState('all');
  const [trends, setTrends] = useState<TrendItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTrends = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<TrendItem[]>('/faculty/industry-trends', {
        params: { domain },
      });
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

  const filtered = trends.filter(
    (t) => coverageFilter === 'all' || t.coverage_status === coverageFilter
  );

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-3">
          <select
            aria-label="Filter by domain"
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

          <select
            aria-label="Filter by coverage"
            value={coverageFilter}
            onChange={(e) => setCoverageFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Coverage Statuses</option>
            <option value="Gap Identified">Gap Identified</option>
            <option value="Covered">Covered</option>
          </select>
        </div>
        <span className="text-xs text-slate-500">
          All trends include verified source attribution and publication dates.
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No trends match your filters" description="Try selecting All Domains." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((t, idx) => (
            <div key={`${t.skill}-${idx}`} className="card-surface p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-[#1E3A8A] font-semibold">
                    {t.domain}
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
                  <span className="text-[11px] text-slate-500">({t.demand_level} Demand)</span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{t.evidence}</p>

                <div className="text-[11px] text-slate-500 pt-1">
                  Source:{' '}
                  <a
                    href={t.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#1E3A8A] font-semibold hover:underline inline-flex items-center gap-1"
                  >
                    {t.source_name} <ExternalLink className="h-3 w-3" />
                  </a>
                  <div>Published: {t.published_date}</div>
                </div>
              </div>

              <button
                onClick={() => navigate('/faculty/gap-analysis')}
                className="w-full py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A] inline-flex items-center justify-center gap-1.5"
              >
                <Layers className="h-3.5 w-3.5" /> Create / Review Gap Analysis
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
