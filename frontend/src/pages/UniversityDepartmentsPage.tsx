import React, { useEffect, useState } from 'react';
import { Building2, Plus, Search, UserPlus, X } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface DeptSummary {
  id: number;
  name: string;
  code: string;
  institution: string;
  hod_user_id?: number | null;
  hod_name?: string | null;
  hod_email?: string | null;
  hod_college_id?: string | null;
  program_count: number;
  course_count: number;
  faculty_count: number;
  student_count: number;
  average_curriculum_coverage: number;
  high_priority_gap_count: number;
  pending_approval_count: number;
  average_student_readiness: number;
}

interface DeptDetail {
  id: number;
  name: string;
  code: string;
  programs: { id: number; name: string; degree: string; duration_years: number }[];
  courses: { id: number; title: string; domain: string; level: string }[];
  summary: {
    faculty_count: number;
    student_count: number;
    average_curriculum_coverage: number;
    average_student_readiness: number;
    high_priority_gap_count: number;
  };
  pending_recommendations: { id: number; title: string; priority: string; status: string }[];
}

export const UniversityDepartmentsPage: React.FC = () => {
  const [depts, setDepts] = useState<DeptSummary[]>([]);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<DeptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Add branch modal
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');

  // Assign HOD modal
  const [hodTargetDept, setHodTargetDept] = useState<DeptSummary | null>(null);
  const [hodName, setHodName] = useState('');
  const [hodEmail, setHodEmail] = useState('');
  const [hodCollegeId, setHodCollegeId] = useState('');
  const [hodPassword, setHodPassword] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [submittingHod, setSubmittingHod] = useState(false);

  const loadDepts = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<DeptSummary[]>('/university/departments');
      setDepts(res.data);
    } catch {
      setError('Unable to load departments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDepts();
  }, []);

  const openDetail = async (id: number) => {
    const res = await api.get<DeptDetail>(`/university/departments/${id}`);
    setDetail(res.data);
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setModalError(null);
    try {
      await api.post('/university/departments', { name: branchName, code: branchCode });
      setShowBranchModal(false);
      setBranchName('');
      setBranchCode('');
      setMsg('Branch created successfully.');
      loadDepts();
    } catch (err: any) {
      setModalError(err?.response?.data?.detail || 'Failed to create branch.');
    }
  };

  const handleAssignHod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hodTargetDept) return;
    setMsg(null);
    setModalError(null);
    setSubmittingHod(true);
    try {
      await api.post('/university/hods', {
        department_id: hodTargetDept.id,
        full_name: hodName,
        email: hodEmail,
        college_id: hodCollegeId,
        temporary_password: hodPassword,
      });
      setHodTargetDept(null);
      setHodName('');
      setHodEmail('');
      setHodCollegeId('');
      setHodPassword('');
      setMsg(`HOD provisioned for ${hodTargetDept.code}. They will set their own credentials on first login.`);
      loadDepts();
    } catch (err: any) {
      setModalError(err?.response?.data?.detail || 'Failed to provision HOD.');
    } finally {
      setSubmittingHod(false);
    }
  };

  if (loading) return <LoadingSkeleton count={4} />;
  if (error) return <ErrorState message={error} onRetry={loadDepts} />;

  const filtered = depts.filter(
    (d) =>
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      d.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full sm:w-80">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department name or code..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <button
          onClick={() => setShowBranchModal(true)}
          className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A] inline-flex items-center gap-1.5"
        >
          <Plus className="h-4 w-4" /> Add Branch
        </button>
      </div>

      {msg && <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E]">{msg}</div>}

      {filtered.length === 0 ? (
        <EmptyState title="No departments found" description="Try clearing your search filter." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((d) => (
            <div key={d.id} className="card-surface p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-indigo-50 text-[#1E3A8A] flex items-center justify-center">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[#0F766E]">{d.code}</span>
                    <h3 className="text-base font-bold text-[#0B1F3A]">{d.name}</h3>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setModalError(null);
                      setHodName('');
                      setHodEmail('');
                      setHodCollegeId('');
                      setHodPassword('');
                      setHodTargetDept(d);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#0F766E] text-[#0F766E] text-xs font-semibold hover:bg-teal-50 inline-flex items-center gap-1"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> {d.hod_name ? 'Replace HOD' : 'Assign HOD'}
                  </button>
                  <button
                    onClick={() => openDetail(d.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#1E3A8A]"
                  >
                    View Details
                  </button>
                </div>
              </div>

              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70 text-xs flex items-center justify-between">
                <span className="text-slate-500 font-medium">Branch HOD:</span>
                {d.hod_name ? (
                  <span className="font-semibold text-[#0B1F3A]">
                    {d.hod_name} <span className="text-slate-400">({d.hod_college_id})</span>
                  </span>
                ) : (
                  <span className="text-amber-700 font-semibold">Not Assigned</span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 text-center text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <div className="font-extrabold text-[#0B1F3A] text-base">{d.program_count}</div>
                  <div className="text-slate-500">Programs</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <div className="font-extrabold text-[#0B1F3A] text-base">{d.course_count}</div>
                  <div className="text-slate-500">Courses</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <div className="font-extrabold text-[#0B1F3A] text-base">{d.faculty_count}</div>
                  <div className="text-slate-500">Faculty</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between text-xs pt-2 border-t border-slate-100">
                <span>
                  Coverage: <strong className="text-[#0F766E]">{d.average_curriculum_coverage}%</strong>
                </span>
                <span>
                  Readiness: <strong className="text-[#1E3A8A]">{d.average_student_readiness}%</strong>
                </span>
                <span className="text-amber-700 font-semibold">
                  {d.high_priority_gap_count} High Gaps • {d.pending_approval_count} Pending
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full p-6 overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <span className="text-xs font-bold text-[#0F766E]">{detail.code}</span>
                <h3 className="text-xl font-bold text-[#0B1F3A]">{detail.name}</h3>
              </div>
              <button onClick={() => setDetail(null)} className="p-2 rounded-lg hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200">
                <div className="text-[#0F766E] font-semibold">Alignment Score</div>
                <div className="text-2xl font-extrabold text-[#0B1F3A]">{detail.summary.average_curriculum_coverage}%</div>
              </div>
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                <div className="text-[#1E3A8A] font-semibold">Student Readiness</div>
                <div className="text-2xl font-extrabold text-[#0B1F3A]">{detail.summary.average_student_readiness}%</div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Programs Offered</h4>
              <div className="space-y-2">
                {detail.programs.map((p) => (
                  <div key={p.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A]">
                    {p.name} ({p.degree}, {p.duration_years} yrs)
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Recommendations</h4>
              <div className="space-y-2">
                {detail.pending_recommendations.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between items-center gap-2">
                    <span className="font-medium text-slate-800">{r.title}</span>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Add Branch Modal */}
      {showBranchModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateBranch} className="card-surface p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Create New Branch / Department</h3>
            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {modalError}
              </div>
            )}
            <input
              type="text"
              required
              placeholder="Branch Name (e.g. Artificial Intelligence & Data Science)"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Branch Code (e.g. AIDS)"
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setShowBranchModal(false);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold">
                Create Branch
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign HOD Modal */}
      {hodTargetDept && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleAssignHod} autoComplete="off" className="card-surface p-6 max-w-md w-full space-y-4">
            <div>
              <span className="text-xs font-bold text-[#0F766E]">{hodTargetDept.code}</span>
              <h3 className="text-lg font-bold text-[#0B1F3A]">Provision HOD for {hodTargetDept.name}</h3>
            </div>
            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {modalError}
              </div>
            )}
            <input
              type="text"
              name="hod_full_name"
              autoComplete="off"
              required
              placeholder="HOD Full Name"
              value={hodName}
              onChange={(e) => setHodName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="email"
              name="hod_email"
              autoComplete="off"
              required
              placeholder="HOD Institutional Email (must be unique)"
              value={hodEmail}
              onChange={(e) => setHodEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="text"
              name="hod_college_id"
              autoComplete="off"
              required
              placeholder="HOD College ID (e.g. HOD-CSE-001)"
              value={hodCollegeId}
              onChange={(e) => setHodCollegeId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="password"
              name="hod_temp_password"
              autoComplete="new-password"
              required
              minLength={6}
              placeholder="Temporary Password (min 6 chars)"
              value={hodPassword}
              onChange={(e) => setHodPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <p className="text-xs text-slate-500">The HOD will be required to set their own password on first login.</p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setHodTargetDept(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingHod}
                className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold disabled:opacity-60"
              >
                {submittingHod ? 'Provisioning...' : 'Provision HOD'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
