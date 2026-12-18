import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { KeyRound, Plus, Search, UserCheck, UserX } from 'lucide-react';
import { StatusBadge } from '../components/FacultyBadges';
import { ErrorState, LoadingSkeleton } from '../components/StateViews';
import api from '../services/api';

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  college_id: string;
  role: string;
  department: string;
  institution: string;
  status: string;
  created_at: string;
  last_login?: string | null;
}

export const AdminUsersPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState(initialQuery);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [role, setRole] = useState('university');
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [institutions, setInstitutions] = useState<{ id: number; name: string; code: string }[]>([]);
  const [institutionId, setInstitutionId] = useState<string>('');
  const [designation, setDesignation] = useState('Principal & Dean of Academic Affairs');
  const [tempPassword, setTempPassword] = useState('');

  // Confirmation modal for status / password reset
  const [resetUser, setResetUser] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [statusTarget, setStatusTarget] = useState<{ user: UserRow; nextStatus: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = async (queryOverride?: string) => {
    setLoading(true);
    setError(null);
    const activeQuery = (queryOverride !== undefined ? queryOverride : search).trim();
    try {
      const res = await api.get<UserRow[]>('/admin/users', {
        params: { role: roleFilter, status_filter: statusFilter, q: activeQuery || undefined },
      });
      setUsers(res.data);
    } catch {
      setError('Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const qParam = searchParams.get('q') || '';
    if (qParam !== search) {
      setSearch(qParam);
    }
    loadUsers(qParam || search);
  }, [roleFilter, statusFilter, searchParams]);

  useEffect(() => {
    api.get('/admin/institutions').then((res) => {
      setInstitutions(res.data || []);
      if (res.data?.length && !institutionId) {
        setInstitutionId(String(res.data[0].id));
      }
    }).catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api.post('/admin/users', {
        full_name: fullName,
        email,
        college_id: collegeId,
        role,
        department: role === 'university' ? '' : department,
        institution_id: institutionId ? Number(institutionId) : undefined,
        designation: role === 'university' ? designation : undefined,
        must_change_password: true,
        temporary_password: tempPassword,
      });
      setShowCreate(false);
      setFullName('');
      setEmail('');
      setCollegeId('');
      setTempPassword('');
      setMsg('User account provisioned. They will be prompted to set their own credentials on first login.');
      loadUsers();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Could not create user.');
    }
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    try {
      await api.patch(`/admin/users/${statusTarget.user.id}/status`, {
        status: statusTarget.nextStatus,
      });
      setMsg(`User ${statusTarget.user.full_name} marked ${statusTarget.nextStatus}.`);
      setStatusTarget(null);
      loadUsers();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Status update failed.');
      setStatusTarget(null);
    }
  };

  const confirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    await api.post(`/admin/users/${resetUser.id}/reset-password`, { new_password: newPassword });
    setMsg(`Password reset for ${resetUser.full_name}.`);
    setResetUser(null);
    setNewPassword('');
  };

  if (loading) return <LoadingSkeleton count={3} />;
  if (error) return <ErrorState message={error} onRetry={loadUsers} />;

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadUsers()}
              placeholder="Search name, email, ID..."
              className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="all">All Roles</option>
            <option value="student">Student</option>
            <option value="faculty">Faculty</option>
            <option value="hod">HOD</option>
            <option value="university">University Head</option>
            <option value="admin">Admin</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <button
          onClick={() => setShowCreate(!showCreate)}
          className="px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#1E3A8A] inline-flex items-center gap-1.5"
        >
          <Plus className="h-4 w-4" /> Provision User
        </button>
      </div>

      {msg && <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm font-medium text-[#0F766E]">{msg}</div>}

      {showCreate && (
        <form onSubmit={handleCreate} className="card-surface p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <input type="text" required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input type="email" required placeholder="College Email" value={email} onChange={(e) => setEmail(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <input type="text" required placeholder="College ID (e.g. UNIV-KITS-001)" value={collegeId} onChange={(e) => setCollegeId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <select value={role} onChange={(e) => setRole(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="university">university (University Head)</option>
            <option value="admin">admin (Platform Admin)</option>
          </select>
          <select value={institutionId} onChange={(e) => setInstitutionId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            {institutions.map((inst) => (
              <option key={inst.id} value={inst.id}>{inst.name} ({inst.code})</option>
            ))}
          </select>
          {role === 'university' ? (
            <input type="text" placeholder="Designation (e.g. Principal & Dean)" value={designation} onChange={(e) => setDesignation(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          ) : (
            <input type="text" placeholder="Department" value={department} onChange={(e) => setDepartment(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          )}
          <input type="password" required minLength={6} placeholder="Temporary Password (min 6 chars)" value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          <div className="sm:col-span-2 flex items-center text-xs text-slate-500">
            User will be required to set their own credentials on first login.
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">Create Account</button>
          </div>
        </form>
      )}

      <div className="card-surface p-6 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2.5 pr-3">Name</th>
              <th className="py-2.5 pr-3">Email / ID</th>
              <th className="py-2.5 pr-3">Role</th>
              <th className="py-2.5 pr-3">Department</th>
              <th className="py-2.5 pr-3">Status</th>
              <th className="py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <td className="py-3 pr-3 font-semibold text-[#0B1F3A]">{u.full_name}</td>
                <td className="py-3 pr-3 text-xs text-slate-600">
                  <div>{u.email}</div>
                  <div className="text-slate-400">{u.college_id}</div>
                </td>
                <td className="py-3 pr-3">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-indigo-50 text-[#1E3A8A]">
                    {u.role}
                  </span>
                </td>
                <td className="py-3 pr-3 text-xs text-slate-600">{u.department || '—'}</td>
                <td className="py-3 pr-3"><StatusBadge status={u.status} /></td>
                <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                  <button
                    onClick={() => setResetUser(u)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
                    title="Reset password"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Reset
                  </button>
                  {u.status === 'Active' ? (
                    <button
                      onClick={() => setStatusTarget({ user: u, nextStatus: 'Inactive' })}
                      className="px-2.5 py-1 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1"
                    >
                      <UserX className="h-3.5 w-3.5" /> Deactivate
                    </button>
                  ) : (
                    <button
                      onClick={() => setStatusTarget({ user: u, nextStatus: 'Active' })}
                      className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <UserCheck className="h-3.5 w-3.5" /> Reactivate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Status Confirmation Modal */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="card-surface p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Confirm User {statusTarget.nextStatus === 'Inactive' ? 'Deactivation' : 'Reactivation'}?</h3>
            <p className="text-sm text-slate-600">
              Change status for <strong>{statusTarget.user.full_name}</strong> ({statusTarget.user.email}) to{' '}
              <strong>{statusTarget.nextStatus}</strong>?
            </p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setStatusTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
              <button onClick={confirmStatusChange} className="px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold">Confirm</button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={confirmResetPassword} className="card-surface p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold text-[#0B1F3A]">Reset Password for {resetUser.full_name}</h3>
            <input
              type="password"
              required
              minLength={6}
              placeholder="Enter new temporary password (min 6 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setResetUser(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-sm font-semibold">Confirm Reset</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
