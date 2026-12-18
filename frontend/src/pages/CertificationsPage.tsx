import React, { useEffect, useState } from 'react';
import { Award, Clock, ExternalLink, Sparkles } from 'lucide-react';
import api from '../services/api';
import { Certification } from '../types';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';

const SKILL_AREAS = [
  'all',
  'Machine Learning',
  'NLP',
  'Deep Learning',
  'Cloud Computing',
  'Docker & Kubernetes',
  'Web Development',
  'Cybersecurity',
  'Data Science',
];

const LEVELS = ['all', 'Beginner', 'Intermediate', 'Advanced'];

export const CertificationsPage: React.FC = () => {
  const [priceTab, setPriceTab] = useState<'free' | 'paid'>('free');
  const [skillArea, setSkillArea] = useState('all');
  const [level, setLevel] = useState('all');
  const [provider, setProvider] = useState('');
  const [certs, setCerts] = useState<Certification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCerts = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Certification[]>('/student/certifications/recommendations', {
        params: {
          price_type: priceTab,
          skill_area: skillArea,
          level,
          provider: provider.trim() || undefined,
        },
      });
      setCerts(res.data);
    } catch {
      setError('Unable to load certification recommendations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCerts();
  }, [priceTab, skillArea, level]);

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setPriceTab('free')}
              className={`px-5 py-2 rounded-lg text-sm font-semibold transition ${
                priceTab === 'free'
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Free Certifications
            </button>
            <button
              onClick={() => setPriceTab('paid')}
              className={`px-5 py-2 rounded-lg text-sm font-semibold transition ${
                priceTab === 'paid'
                  ? 'bg-[#0B1F3A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Paid Credentials
            </button>
          </div>
          <span className="text-xs text-slate-500">
            Ranked by Certification Agent against your skill gaps &amp; target role
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <select
              aria-label="Filter by skill area"
              value={skillArea}
              onChange={(e) => setSkillArea(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            >
              {SKILL_AREAS.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'All Skill Areas' : s}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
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

          <div className="md:col-span-3">
            <input
              type="text"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              placeholder="Filter by provider (e.g. AWS, Kaggle)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>

          <div className="md:col-span-2">
            <button
              onClick={fetchCerts}
              className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition"
            >
              Filter
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchCerts} />
      ) : certs.length === 0 ? (
        <EmptyState
          title="No certifications match these filters"
          description="Try switching between Free and Paid tabs or broadening your skill area filter."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {certs.map((cert) => (
            <div key={cert.id} className="card-surface overflow-hidden flex flex-col">
              <div className="relative h-40 bg-slate-100">
                <img
                  src={cert.badge_url}
                  alt={cert.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#0B1F3A]/90 text-white text-xs font-semibold">
                  {cert.provider}
                </div>
                <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-white/95 text-[#0F766E] text-xs font-extrabold">
                  {cert.match_score}% Match
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#1E3A8A]">{cert.skill_area}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold ${
                        cert.price_type === 'free'
                          ? 'bg-teal-50 text-[#0F766E]'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {cert.price_type === 'free' ? 'FREE' : `$${cert.price}`}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-[#0B1F3A]">{cert.title}</h3>

                  <div className="flex items-center gap-3 mt-2.5 text-xs text-slate-600">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 font-medium">{cert.level}</span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {cert.duration}
                    </span>
                  </div>

                  {cert.reason && (
                    <div className="mt-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700">
                      <div className="flex items-center gap-1.5 font-semibold text-[#0B1F3A] mb-1">
                        <Sparkles className="h-3.5 w-3.5 text-[#0F766E]" /> Recommended Reason
                      </div>
                      <p className="leading-relaxed">{cert.reason}</p>
                    </div>
                  )}
                </div>

                <a
                  href={cert.url}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] transition"
                >
                  <Award className="h-4 w-4" />
                  View Certification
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
