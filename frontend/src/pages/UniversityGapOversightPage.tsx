import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { SeverityBadge, StatusBadge } from '../components/FacultyBadges';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface GapOversightRow {
  analysis_id: number;
  item_id: number;
  course_title: string;
  department: string;
  skill_name: string;
  gap_type: string;
  severity: string;
  confidence_score: number;
  recommended_action_type: string;
  faculty_decision: string;
  faculty_note: string;
  evidence_source: string;
  current_coverage: string;
  expected_coverage: string;
  analysis_date: string;
}

export const UniversityGapOversightPage: React.FC = () => {
  const [rows, setRows] = useState<GapOversightRow[]>([]);
  const [severityFilter, setSeverityFilter] = useState('all');
  const [drawer, setDrawer] = useState<GapOversightRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<GapOversightRow[]>('/university/gap-analysis', {
        params: { severity: severityFilter },
      });
      setRows(res.data);
    } catch {
      setError('Failed to load gap analysis oversight.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRows();
  }, [severityFilter]);

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadRows} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B1F3A]">Cross-Department Gap Analysis Oversight</h2>
          <p className="text-xs text-slate-500">
            Read-only oversight of faculty-reviewed curriculum gaps and supporting industry evidence.
          </p>
        </div>
        <select
          aria-label="Severity filter"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
        >
          <option value="all">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No gap items found" description="Try selecting All Severities." />
      ) : (
        <div className="card-surface p-6 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 pr-3">Course</th>
                <th className="py-2.5 pr-3">Department</th>
                <th className="py-2.5 pr-3">Gap Skill</th>
                <th className="py-2.5 pr-3">Severity</th>
                <th className="py-2.5 pr-3">Confidence</th>
                <th className="py-2.5 pr-3">Action</th>
                <th className="py-2.5 pr-3">Faculty Decision</th>
                <th className="py-2.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.item_id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{r.course_title.split(':')[0]}</td>
                  <td className="py-3 pr-3 text-xs text-slate-600">{r.department}</td>
                  <td className="py-3 pr-3 font-bold text-slate-800">{r.skill_name}</td>
                  <td className="py-3 pr-3"><SeverityBadge severity={r.severity} /></td>
                  <td className="py-3 pr-3 text-xs font-semibold text-[#0F766E]">
                    {Math.round(r.confidence_score * 100)}%
                  </td>
                  <td className="py-3 pr-3 text-xs text-[#1E3A8A] font-medium">{r.recommended_action_type}</td>
                  <td className="py-3 pr-3"><StatusBadge status={r.faculty_decision} /></td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => setDrawer(r)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {drawer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full p-6 overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <SeverityBadge severity={drawer.severity} />
                <h3 className="text-xl font-bold text-[#0B1F3A] mt-1">{drawer.skill_name}</h3>
                <p className="text-xs text-slate-500">{drawer.course_title} • {drawer.analysis_date}</p>
              </div>
              <button onClick={() => setDrawer(null)} className="p-2 rounded-lg hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold uppercase text-slate-500">Evidence Source</span>
                <p className="text-slate-800 mt-1">{drawer.evidence_source}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold uppercase text-slate-500">Current Coverage</span>
                <p className="text-slate-800 mt-1">{drawer.current_coverage}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200">
                <span className="text-xs font-bold uppercase text-[#0F766E]">Expected Coverage</span>
                <p className="text-slate-800 mt-1">{drawer.expected_coverage}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                <span className="text-xs font-bold uppercase text-[#1E3A8A]">Faculty Decision &amp; Notes</span>
                <div className="mt-1"><StatusBadge status={drawer.faculty_decision} /></div>
                <p className="text-slate-700 text-xs mt-2">{drawer.faculty_note || 'No additional faculty notes.'}</p>
              </div>
            </div>

            <Link
              to="/university/approvals"
              className="block w-full text-center py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A]"
            >
              View Linked Recommendations
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
