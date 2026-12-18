import React, { useEffect, useState } from 'react';
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

const EMPTY_COURSE_FORM = {
  title: '',
  provider: '',
  description: '',
  domain: 'Artificial Intelligence',
  level: 'Intermediate',
  duration: '8 Weeks',
  price_type: 'free',
  price: 0,
  url: 'https://',
  skills_csv: '',
  source_type: 'external',
};

// --- Courses ---
export const AdminCoursesPage: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_COURSE_FORM);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/admin/courses');
      setRows(res.data);
    } catch {
      setError('Failed to load courses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_COURSE_FORM);
    setShowAdd((v) => (editingId !== null ? true : !v));
  };

  const openEdit = (c: any) => {
    setEditingId(c.id);
    setForm({
      title: c.title || '',
      provider: c.provider || '',
      description: c.description || '',
      domain: c.domain || 'Artificial Intelligence',
      level: c.level || 'Intermediate',
      duration: c.duration || '8 Weeks',
      price_type: c.price_type || 'free',
      price: Number(c.price || 0),
      url: c.url || 'https://',
      skills_csv: c.skills_csv || '',
      source_type: c.source_type || 'external',
    });
    setShowAdd(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      if (editingId !== null) {
        await api.put(`/admin/courses/${editingId}`, form);
        setMsg('Course updated.');
      } else {
        const res = await api.post('/admin/courses', form);
        setMsg(res.data.warning ? `Created (${res.data.warning})` : 'Course created.');
      }
      setShowAdd(false);
      setEditingId(null);
      setForm(EMPTY_COURSE_FORM);
      load();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Invalid course fields.');
    }
  };

  const toggleStatus = async (id: number, current: string) => {
    const next = current === 'Active' ? 'Archived' : 'Active';
    if (next === 'Archived' && !window.confirm('Archive this course?')) return;
    await api.patch(`/admin/courses/${id}/status`, { status: next });
    load();
  };

  if (loading) return <LoadingSkeleton count={2} />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const domains = Array.from(new Set(rows.map((r) => r.domain).filter(Boolean))).sort();
  const filtered = rows.filter((r) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      r.title?.toLowerCase().includes(q) ||
      r.provider?.toLowerCase().includes(q) ||
      r.skills_csv?.toLowerCase().includes(q);
    const matchesDomain = domainFilter === 'all' || r.domain === domainFilter;
    const matchesSource = sourceFilter === 'all' || r.source_type === sourceFilter;
    const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
    return matchesSearch && matchesDomain && matchesSource && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            placeholder="Search title, provider, skills..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm w-60"
          />
          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Domains</option>
            {domains.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Sources</option>
            <option value="syllabus">Syllabus</option>
            <option value="external">External</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
        <button onClick={openCreate} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold inline-flex items-center gap-1.5">
          <Plus className="h-4 w-4" /> Add Course
        </button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-[#0F766E]">{msg}</div>}

      {showAdd && (
        <form onSubmit={handleSubmit} className="card-surface p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              {editingId !== null ? 'Edit Course' : 'Add New Course'}
            </h3>
          </div>
          <input required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Provider" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="URL (https://...)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Domain" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
          <input required placeholder="Duration (e.g. 8 Weeks)" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <select value={form.price_type} onChange={(e) => setForm({ ...form, price_type: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="free">Free</option>
            <option value="paid">Paid</option>
          </select>
          <input type="number" min={0} placeholder="Price" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <select value={form.source_type} onChange={(e) => setForm({ ...form, source_type: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="syllabus">syllabus</option>
            <option value="external">external</option>
          </select>
          <input placeholder="Skills CSV" value={form.skills_csv} onChange={(e) => setForm({ ...form, skills_csv: e.target.value })} className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <textarea required placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => { setShowAdd(false); setEditingId(null); }} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">
              {editingId !== null ? 'Update Course' : 'Save Course'}
            </button>
          </div>
        </form>
      )}

      <div className="card-surface p-6 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 pr-3">Title</th>
              <th className="py-2 pr-3">Provider</th>
              <th className="py-2 pr-3">Domain</th>
              <th className="py-2 pr-3">Level</th>
              <th className="py-2 pr-3">Source</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{c.title}</td>
                <td className="py-2.5 pr-3 text-xs text-slate-600">{c.provider}</td>
                <td className="py-2.5 pr-3 text-xs">{c.domain}</td>
                <td className="py-2.5 pr-3 text-xs text-slate-600">{c.level}</td>
                <td className="py-2.5 pr-3 text-xs uppercase font-semibold text-[#1E3A8A]">{c.source_type}</td>
                <td className="py-2.5 pr-3"><StatusBadge status={c.status} /></td>
                <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                  <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Edit course">
                    <Pencil className="h-4 w-4 text-slate-600" />
                  </button>
                  <button onClick={() => toggleStatus(c.id, c.status)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title={c.status === 'Active' ? 'Archive' : 'Restore'}>
                    {c.status === 'Active' ? <Archive className="h-4 w-4 text-slate-500" /> : <RotateCcw className="h-4 w-4 text-[#0F766E]" />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- Certifications ---
export const AdminCertificationsPage: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: '', provider: '', skill_area: '', level: 'Intermediate', duration: '20 Hours', price_type: 'free', price: 0, url: 'https://' });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await api.get('/admin/certifications');
    setRows(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/admin/certifications', form);
    setShowAdd(false);
    load();
  };

  const toggleStatus = async (id: number, current: string) => {
    const next = current === 'Active' ? 'Archived' : 'Active';
    if (next === 'Archived' && !window.confirm('Archive this certification?')) return;
    await api.patch(`/admin/certifications/${id}/status`, { status: next });
    load();
  };

  if (loading) return <LoadingSkeleton count={2} />;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button onClick={() => setShowAdd(!showAdd)} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold inline-flex items-center gap-1.5">
          <Plus className="h-4 w-4" /> Add Certification
        </button>
      </div>
      {showAdd && (
        <form onSubmit={handleCreate} className="card-surface p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Provider" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Skill Area" value={form.skill_area} onChange={(e) => setForm({ ...form, skill_area: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="URL (https://...)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <select value={form.price_type} onChange={(e) => setForm({ ...form, price_type: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="free">free</option>
            <option value="paid">paid</option>
          </select>
          <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">Save</button>
        </form>
      )}
      <div className="card-surface p-6 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 pr-3">Title</th>
              <th className="py-2 pr-3">Provider</th>
              <th className="py-2 pr-3">Skill Area</th>
              <th className="py-2 pr-3">Price</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{c.title}</td>
                <td className="py-2.5 pr-3 text-xs text-slate-600">{c.provider}</td>
                <td className="py-2.5 pr-3 text-xs">{c.skill_area}</td>
                <td className="py-2.5 pr-3 text-xs font-semibold">{c.price_type === 'free' ? 'Free' : `$${c.price}`}</td>
                <td className="py-2.5 pr-3"><StatusBadge status={c.status} /></td>
                <td className="py-2.5 text-right">
                  <button onClick={() => toggleStatus(c.id, c.status)} className="p-1.5 rounded-lg border border-slate-200">
                    {c.status === 'Active' ? <Archive className="h-4 w-4 text-slate-500" /> : <RotateCcw className="h-4 w-4 text-[#0F766E]" />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- Jobs ---
export const AdminJobsPage: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: '', company: '', location: '', employment_type: 'Full-time', salary_range: '', description: '', required_skills_csv: '', apply_url: 'https://' });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await api.get('/admin/jobs');
    setRows(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/admin/jobs', form);
    setShowAdd(false);
    load();
  };

  const toggleStatus = async (id: number, current: string) => {
    const next = current === 'Active' ? 'Archived' : 'Active';
    if (next === 'Archived' && !window.confirm('Archive this job posting?')) return;
    await api.patch(`/admin/jobs/${id}/status`, { status: next });
    load();
  };

  if (loading) return <LoadingSkeleton count={2} />;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button onClick={() => setShowAdd(!showAdd)} className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold inline-flex items-center gap-1.5">
          <Plus className="h-4 w-4" /> Add Job
        </button>
      </div>
      {showAdd && (
        <form onSubmit={handleCreate} className="card-surface p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input required placeholder="Job Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Required Skills CSV" value={form.required_skills_csv} onChange={(e) => setForm({ ...form, required_skills_csv: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input required placeholder="Apply URL (https://...)" value={form.apply_url} onChange={(e) => setForm({ ...form, apply_url: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input placeholder="Salary Range" value={form.salary_range} onChange={(e) => setForm({ ...form, salary_range: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <textarea required placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">Save Job</button>
          </div>
        </form>
      )}
      <div className="card-surface p-6 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 pr-3">Title</th>
              <th className="py-2 pr-3">Company</th>
              <th className="py-2 pr-3">Location</th>
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((j) => (
              <tr key={j.id}>
                <td className="py-2.5 pr-3 font-semibold text-[#0B1F3A]">{j.title}</td>
                <td className="py-2.5 pr-3 text-xs text-slate-600">{j.company}</td>
                <td className="py-2.5 pr-3 text-xs">{j.location}</td>
                <td className="py-2.5 pr-3 text-xs">{j.employment_type}</td>
                <td className="py-2.5 pr-3"><StatusBadge status={j.status} /></td>
                <td className="py-2.5 text-right">
                  <button onClick={() => toggleStatus(j.id, j.status)} className="p-1.5 rounded-lg border border-slate-200">
                    {j.status === 'Active' ? <Archive className="h-4 w-4 text-slate-500" /> : <RotateCcw className="h-4 w-4 text-[#0F766E]" />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
