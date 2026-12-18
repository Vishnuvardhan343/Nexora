import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, History } from 'lucide-react';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface ReportPreview {
  id: number;
  title: string;
  headers: string[];
  rows: string[][];
  summary: string[];
}

interface ReportRecord {
  id: number;
  report_type: string;
  title: string;
  academic_year: string;
  semester: number;
  created_at: string;
}

interface AuditEntry {
  id: number;
  action: string;
  entity_type: string;
  entity_id?: number | null;
  created_at: string;
}

const REPORT_TYPES = [
  'Curriculum Gap Analysis Report',
  'Recommendation Review Summary',
  'Course-Skill Coverage Report',
  'Student Performance Summary',
];

export const FacultyReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState(REPORT_TYPES[0]);
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [semester, setSemester] = useState(6);
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [audits, setAudits] = useState<AuditEntry[]>([]);
  const [generating, setGenerating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const [rRes, aRes] = await Promise.all([
        api.get<ReportRecord[]>('/faculty/reports'),
        api.get<AuditEntry[]>('/faculty/audit-logs'),
      ]);
      setReports(rRes.data);
      setAudits(aRes.data);
    } catch {
      setError('Failed to load reports and audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await api.post<ReportPreview>('/faculty/reports/generate', {
        report_type: reportType,
        academic_year: academicYear,
        semester,
      });
      setPreview(res.data);
      loadHistory();
    } catch {
      setError('Failed to generate report.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPdf = async (reportId: number) => {
    const res = await api.get(`/faculty/reports/${reportId}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `NEXORA_Faculty_Report_${reportId}.pdf`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = () => {
    if (!preview) return;
    const lines = [
      preview.headers.join(','),
      ...preview.rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `NEXORA_Report_${preview.id}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error) return <ErrorState message={error} onRetry={loadHistory} />;

  return (
    <div className="space-y-6">
      {/* Generator */}
      <form onSubmit={handleGenerate} className="card-surface p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-5">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Report Type</label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt} value={rt}>{rt}</option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Academic Year</label>
          <input
            type="text"
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Semester</label>
          <input
            type="number"
            min={1}
            max={8}
            value={semester}
            onChange={(e) => setSemester(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={generating}
            className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A]"
          >
            {generating ? 'Generating...' : 'Generate'}
          </button>
        </div>
      </form>

      {/* Live Preview */}
      {preview && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[#0B1F3A]">{preview.title}</h3>
              <div className="flex flex-wrap gap-3 text-xs text-[#0F766E] font-medium mt-1">
                {preview.summary.map((s, i) => (
                  <span key={i}>• {s}</span>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleDownloadCsv}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="h-4 w-4" /> Export CSV
              </button>
              <button
                onClick={() => handleDownloadPdf(preview.id)}
                className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-teal-700 inline-flex items-center gap-1.5"
              >
                <Download className="h-4 w-4" /> Download PDF
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  {preview.headers.map((h) => (
                    <th key={h} className="py-2 pr-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2.5 pr-3 text-slate-700">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Generated Reports & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6 space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#0F766E]" /> Saved Reports
          </h3>
          {reports.length === 0 ? (
            <p className="text-xs text-slate-500">Generate a report above to download PDF or CSV.</p>
          ) : (
            <div className="space-y-2">
              {reports.map((r) => (
                <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#0B1F3A]">{r.title}</p>
                    <p className="text-slate-500">{new Date(r.created_at).toLocaleString()}</p>
                  </div>
                  <button
                    onClick={() => handleDownloadPdf(r.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card-surface p-6 space-y-3">
          <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
            <History className="h-4 w-4 text-[#1E3A8A]" /> Faculty Governance Audit Trail
          </h3>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {audits.map((a) => (
              <div key={a.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-800">{a.action}</p>
                  <p className="text-slate-500">Entity: {a.entity_type} #{a.entity_id ?? '—'}</p>
                </div>
                <span className="text-slate-400 shrink-0">
                  {new Date(a.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
