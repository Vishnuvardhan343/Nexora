import React, { useEffect, useState } from 'react';
import { Archive, Building2, Plus } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface InstRow {
  id: number;
  name: string;
  code: string;
  location: string;
  status: string;
  department_count: number;
  program_count: number;
  user_count: number;
}

interface DeptRow {
  id: number;
  institution: string;
  name: string;
  code: string;
  status: string;
  program_count: number;
}

interface ProgRow {
  id: number;
  department_name: string;
  name: string;
  degree: string;
  duration_years: number;
  status: string;
}

export const AdminInstitutionsPage: React.FC = () => {
  const [insts, setInsts] = useState<InstRow[]>([]);
  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [progs, setProgs] = useState<ProgRow[]>([]);

  const [instName, setInstName] = useState('');
  const [instCode, setInstCode] = useState('');
  const [instLoc, setInstLoc] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [iRes, dRes, pRes] = await Promise.all([
        api.get<InstRow[]>('/admin/institutions'),
        api.get<DeptRow[]>('/admin/departments'),
        api.get<ProgRow[]>('/admin/programs'),
      ]);
      setInsts(iRes.data);
      setDepts(dRes.data);
      setProgs(pRes.data);
    } catch {
      setError('Failed to load institutions and departments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const createInst = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/institutions', { name: instName, code: instCode, location: instLoc });
      setInstName('');
      setInstCode('');
      setInstLoc('');
      setMsg('Institution created.');
      loadAll();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Duplicate institution code or name.');
    }
  };

  const archiveItem = async (type: 'institutions' | 'departments' | 'programs', id: number) => {
    if (!window.confirm('Archive this academic unit?')) return;
    await api.patch(`/admin/${type}/${id}/status`, { status: 'Archived' });
    loadAll();
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      {msg && <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E]">{msg}</div>}

      {/* Institutions */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-[#0F766E]" />
          <h2 className="text-base font-bold text-[#0B1F3A]">Institutions</h2>
        </div>

        <form onSubmit={createInst} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input required placeholder="Institution Name" value={instName} onChange={(e) => setInstName(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Code (e.g. KITS-2)" value={instCode} onChange={(e) => setInstCode(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Location" value={instLoc} onChange={(e) => setInstLoc(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold inline-flex items-center justify-center gap-1">
            <Plus className="h-4 w-4" /> Add Institution
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Location</th>
                <th className="py-2 pr-3">Depts / Progs</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Archive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {insts.map((i) => (
                <tr key={i.id}>
                  <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{i.name}</td>
                  <td className="py-2.5 pr-3 text-xs font-bold text-[#1E3A8A]">{i.code}</td>
                  <td className="py-2.5 pr-3 text-xs text-slate-600">{i.location}</td>
                  <td className="py-2.5 pr-3 text-xs">{i.department_count} / {i.program_count}</td>
                  <td className="py-2.5 pr-3"><StatusBadge status={i.status} /></td>
                  <td className="py-2.5 text-right">
                    <button onClick={() => archiveItem('institutions', i.id)} className="p-1.5 text-slate-500 hover:text-red-600" title="Archive">
                      <Archive className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Departments & Programs (Read-Only Oversight — Managed by University Heads) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#0B1F3A]">Departments / Branches</h3>
            <span className="text-xs text-slate-500">Managed by University Head</span>
          </div>
          <div className="space-y-2">
            {depts.map((d) => (
              <div key={d.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-[#0B1F3A]">{d.name}</span> <span className="text-slate-500">({d.code})</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={d.status} />
                  <button onClick={() => archiveItem('departments', d.id)} className="text-slate-400 hover:text-red-600" title="Archive">
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#0B1F3A]">Programs</h3>
            <span className="text-xs text-slate-500">Read-Only</span>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {progs.map((p) => (
              <div key={p.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-[#0B1F3A]">{p.name}</span>{' '}
                  <span className="text-slate-500">({p.degree}, {p.duration_years}y)</span>
                </div>
                <StatusBadge status={p.status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
