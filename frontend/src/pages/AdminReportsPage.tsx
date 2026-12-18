import React, { useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

const REPORT_TYPES = [
  'User Activity Report',
  'Platform Usage Summary',
  'Data Completeness Report',
  'Agent Health Report',
  'Import Summary Report',
];

export const AdminReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState(REPORT_TYPES[0]);
  const [preview, setPreview] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await api.get('/admin/reports');
    setReports(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/admin/reports/generate', { report_type: reportType });
    setPreview(res.data);
    load();
  };

  const downloadPdf = async (id: number) => {
    const res = await api.get(`/admin/reports/${id}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `NEXORA_Admin_Report_${id}.pdf`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (loading) return <LoadingSkeleton count={2} />;

  return (
    <div className="space-y-6">
      <form onSubmit={handleGenerate} className="card-surface p-6 flex flex-wrap gap-4 items-end">
        <div className="flex-1 min-w-[240px]">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Administrative Report Type</label>
          <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
            {REPORT_TYPES.map((rt) => (
              <option key={rt} value={rt}>{rt}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A]">
          Generate Preview
        </button>
      </form>

      {preview && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-[#0B1F3A]">{preview.title}</h3>
              <p className="text-xs text-[#0F766E]">{preview.summary.join(' • ')}</p>
            </div>
            <button onClick={() => downloadPdf(preview.id)} className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5">
              <Download className="h-4 w-4" /> Download PDF
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-200">
                <tr>{preview.headers.map((h: string) => <th key={h} className="py-2 pr-3">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((r: string[], i: number) => (
                  <tr key={i}>{r.map((c, j) => <td key={j} className="py-2 pr-3">{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card-surface p-6 space-y-3">
        <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#0F766E]" /> Generated Reports History
        </h3>
        {reports.map((r) => (
          <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <div>
              <span className="font-semibold text-[#0B1F3A]">{r.title}</span>{' '}
              <span className="text-slate-500">• {new Date(r.created_at).toLocaleString()}</span>
            </div>
            <button onClick={() => downloadPdf(r.id)} className="px-3 py-1 rounded-lg bg-[#0B1F3A] text-white font-semibold">PDF</button>
          </div>
        ))}
      </div>
    </div>
  );
};
