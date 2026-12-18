import React, { useEffect, useState } from 'react';
import { Download, Sparkles, X } from 'lucide-react';
import { LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

export const AdminAuditLogsPage: React.FC = () => {
  const [summary, setSummary] = useState('');
  const [logs, setLogs] = useState<any[]>([]);
  const [roleFilter, setRoleFilter] = useState('all');
  const [drawer, setDrawer] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await api.get('/admin/audit-logs', { params: { role: roleFilter } });
    setSummary(res.data.summary);
    setLogs(res.data.logs);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [roleFilter]);

  const exportCsv = async () => {
    const res = await api.get('/admin/audit-logs/export', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'NEXORA_Audit_Logs.csv');
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (loading) return <LoadingSkeleton count={2} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-[#0B1F3A]">
          <Sparkles className="h-4 w-4 text-[#0F766E]" />
          <span className="font-medium">{summary} (Read-only)</span>
        </div>
        <div className="flex items-center gap-3">
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white">
            <option value="all">All Roles</option>
            <option value="admin">Admin</option>
            <option value="faculty">Faculty</option>
            <option value="university">University</option>
          </select>
          <button onClick={exportCsv} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold inline-flex items-center gap-1.5">
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      <div className="card-surface p-6 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 pr-3">User</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Action</th>
              <th className="py-2 pr-3">Entity</th>
              <th className="py-2 pr-3">Timestamp</th>
              <th className="py-2 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{l.user_name}</td>
                <td className="py-2.5 pr-3 uppercase font-bold text-[#1E3A8A]">{l.role}</td>
                <td className="py-2.5 pr-3 font-medium">{l.action}</td>
                <td className="py-2.5 pr-3 text-slate-500">{l.entity_type} #{l.entity_id ?? '—'}</td>
                <td className="py-2.5 pr-3 text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
                <td className="py-2.5 text-right">
                  <button onClick={() => setDrawer(l)} className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold">View</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full p-6 overflow-y-auto shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-[#0B1F3A]">{drawer.action}</h3>
              <button onClick={() => setDrawer(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="font-bold text-slate-500 uppercase mb-1">Previous Value</div>
              <pre className="whitespace-pre-wrap break-all">{drawer.previous_value || '—'}</pre>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="font-bold text-slate-500 uppercase mb-1">New Value</div>
              <pre className="whitespace-pre-wrap break-all">{drawer.new_value || '—'}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
