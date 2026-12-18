import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface FacultyRow {
  faculty_id: number;
  faculty_name: string;
  department: string;
  assigned_courses: number;
  syllabus_uploads: number;
  gap_analyses_completed: number;
  recommendations_forwarded: number;
  pending_reviews: number;
  avg_review_time: string;
}

interface FacultyActivityDetail {
  faculty_name: string;
  department: string;
  designation: string;
  reviews: { action: string; comment: string; new_status: string; created_at: string }[];
}

export const UniversityFacultyActivityPage: React.FC = () => {
  const [rows, setRows] = useState<FacultyRow[]>([]);
  const [detail, setDetail] = useState<FacultyActivityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<FacultyRow[]>('/university/faculty-activity');
      setRows(res.data);
    } catch {
      setError('Failed to load faculty activity.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRows();
  }, []);

  const openDetail = async (id: number) => {
    const res = await api.get<FacultyActivityDetail>(`/university/faculty-activity/${id}`);
    setDetail(res.data);
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error) return <ErrorState message={error} onRetry={loadRows} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-6 overflow-x-auto">
        <h2 className="text-base font-bold text-[#0B1F3A] mb-4">Faculty Governance &amp; Review Activity</h2>
        {rows.length === 0 ? (
          <EmptyState title="No faculty activity found" description="Assigned faculty metrics will appear here." />
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 pr-3">Faculty</th>
                <th className="py-2.5 pr-3">Department</th>
                <th className="py-2.5 pr-3">Courses</th>
                <th className="py-2.5 pr-3">Syllabi</th>
                <th className="py-2.5 pr-3">Gap Runs</th>
                <th className="py-2.5 pr-3">Forwarded</th>
                <th className="py-2.5 pr-3">Pending</th>
                <th className="py-2.5 pr-3">Avg Review</th>
                <th className="py-2.5 text-right">History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.faculty_id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{r.faculty_name}</td>
                  <td className="py-3 pr-3 text-xs text-slate-600">{r.department}</td>
                  <td className="py-3 pr-3 font-bold">{r.assigned_courses}</td>
                  <td className="py-3 pr-3">{r.syllabus_uploads}</td>
                  <td className="py-3 pr-3">{r.gap_analyses_completed}</td>
                  <td className="py-3 pr-3 text-[#0F766E] font-bold">{r.recommendations_forwarded}</td>
                  <td className="py-3 pr-3 text-amber-700 font-bold">{r.pending_reviews}</td>
                  <td className="py-3 pr-3 text-xs text-slate-500">{r.avg_review_time}</td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => openDetail(r.faculty_id)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full p-6 overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#0B1F3A]">{detail.faculty_name}</h3>
                <p className="text-xs text-slate-500">{detail.designation} • {detail.department}</p>
              </div>
              <button onClick={() => setDetail(null)} className="p-2 rounded-lg hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase text-slate-500">Recent Review History</h4>
              {detail.reviews.map((rv, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="font-bold text-[#0B1F3A]">{rv.action} → {rv.new_status}</div>
                  {rv.comment && <p className="text-slate-600 mt-1">{rv.comment}</p>}
                  <p className="text-slate-400 mt-1">{new Date(rv.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
