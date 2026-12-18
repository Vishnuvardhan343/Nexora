import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, UploadCloud, X } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

const IMPORT_TYPES = ['Courses', 'Certifications', 'Jobs', 'Mock exam questions'];

export const AdminImportsPage: React.FC = () => {
  const [importType, setImportType] = useState('Courses');
  const [file, setFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadJobs = async () => {
    setLoading(true);
    const res = await api.get('/admin/imports');
    setJobs(res.data);
    setLoading(false);
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData();
    fd.append('import_type', importType);
    fd.append('file', file);
    const res = await api.post('/admin/imports/validate', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    setValidation(res.data);
    setMsg(null);
  };

  const handleExecuteImport = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append('import_type', importType);
    fd.append('file', file);
    const res = await api.post('/admin/imports', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    setConfirmOpen(false);
    setValidation(null);
    setFile(null);
    setMsg(`Import job #${res.data.id} finished with status: ${res.data.status}.`);
    loadJobs();
  };

  const openDetail = async (id: number) => {
    const res = await api.get(`/admin/imports/${id}`);
    setDetail(res.data);
  };

  const downloadErrors = async (id: number) => {
    const res = await api.get(`/admin/imports/${id}/download-errors`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `import_${id}_errors.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (loading) return <LoadingSkeleton count={2} />;

  return (
    <div className="space-y-6">
      <form onSubmit={handleValidate} className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#0B1F3A]">Catalog CSV Bulk Import</h2>
          <span className="text-xs text-slate-500">Faculty &amp; Student CSV sync is managed by HODs.</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <select value={importType} onChange={(e) => setImportType(e.target.value)} className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
            {IMPORT_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-slate-300 cursor-pointer hover:border-[#0F766E] text-sm">
            <UploadCloud className="h-4 w-4 text-[#0F766E]" />
            <span>{file ? file.name : 'Choose CSV file...'}</span>
            <input type="file" accept=".csv" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
        </div>
        <button type="submit" disabled={!file} className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold disabled:opacity-50">
          Validate &amp; Preview CSV
        </button>
      </form>

      {msg && <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E]">{msg}</div>}

      {validation && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#0B1F3A]">Validation Preview ({validation.total_rows} rows)</h3>
              <p className="text-xs text-slate-500">
                Mapped Columns: {Object.entries(validation.suggested_mapping || {}).map(([k, v]) => `${k} → ${v}`).join(', ')}
              </p>
            </div>
            <button onClick={() => setConfirmOpen(true)} className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" /> Confirm &amp; Run Import
            </button>
          </div>
          {validation.row_errors?.length > 0 && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-1">
              {validation.row_errors.slice(0, 5).map((e: any, i: number) => (
                <div key={i}>Row {e.row}: {e.error}</div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="card-surface p-6 overflow-x-auto">
        <h3 className="text-base font-bold text-[#0B1F3A] mb-4">Import History</h3>
        <table className="w-full text-xs text-left">
          <thead className="uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">File</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Success / Failed / Total</th>
              <th className="py-2 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {jobs.map((j) => (
              <tr key={j.id}>
                <td className="py-2.5 pr-3 font-bold text-[#0B1F3A]">{j.import_type}</td>
                <td className="py-2.5 pr-3 text-slate-600">{j.file_name}</td>
                <td className="py-2.5 pr-3"><StatusBadge status={j.status} /></td>
                <td className="py-2.5 pr-3">{j.successful_rows} / {j.failed_rows} / {j.total_rows}</td>
                <td className="py-2.5 text-right">
                  <button onClick={() => openDetail(j.id)} className="px-3 py-1 rounded-lg bg-[#0B1F3A] text-white font-semibold">View</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full p-6 overflow-y-auto shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-[#0B1F3A]">Import #{detail.id}: {detail.file_name}</h3>
              <button onClick={() => setDetail(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <StatusBadge status={detail.status} />
            {detail.errors?.length > 0 && (
              <div className="space-y-2 text-xs">
                <button onClick={() => downloadErrors(detail.id)} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold inline-flex items-center gap-1">
                  <Download className="h-3.5 w-3.5" /> Download Error CSV
                </button>
                {detail.errors.map((e: any, i: number) => (
                  <div key={i} className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700">
                    Row {e.row}: {e.error}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card-surface p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Confirm Bulk Import?</h3>
            <p className="text-sm text-slate-600">Execute CSV import for <strong>{importType}</strong> ({validation?.total_rows} rows)?</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
              <button onClick={handleExecuteImport} className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">Run Import</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
