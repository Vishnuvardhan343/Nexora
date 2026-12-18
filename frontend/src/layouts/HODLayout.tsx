import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, CheckSquare, Flame, LayoutDashboard, LogOut, Menu, UploadCloud, Users, GraduationCap, X } from 'lucide-react';
import { NexoraLogo } from '../components/NexoraLogo';
import { PortalLayoutShell } from '../components/PortalLayoutShell';
import { SupportFeedbackSidebarTrigger } from '../components/SupportFeedbackModal';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

const NAV_ITEMS = [
  { to: '/hod/dashboard', label: 'Department Overview', icon: LayoutDashboard },
  { to: '/hod/syllabus', label: 'Semester Syllabi & Mentors', icon: BookOpen },
  { to: '/hod/interests', label: 'Student Interests', icon: Flame },
  { to: '/hod/approvals', label: 'Training Approvals', icon: CheckSquare },
  { to: '/hod/imports', label: 'CSV Sync & Assignments', icon: UploadCloud },
  { to: '/hod/faculty', label: 'Department Faculty', icon: Users },
  { to: '/hod/students', label: 'Department Students', icon: GraduationCap },
];

const ROUTE_TITLES: Record<string, string> = {
  '/hod/dashboard': 'Department Overview',
  '/hod/syllabus': 'Semester Syllabi & Mentors',
  '/hod/interests': 'Student Interests',
  '/hod/approvals': 'Training Approvals',
  '/hod/imports': 'CSV Sync & Assignments',
  '/hod/faculty': 'Department Faculty',
  '/hod/students': 'Department Students',
};

export const HODLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const pageTitle = ROUTE_TITLES[location.pathname] || 'Head of Department Portal';

  useEffect(() => {
    api
      .get<{ status: string }[]>('/hod/training-approvals')
      .then((res) =>
        setPendingApprovals(
          (res.data || []).filter((r) => (r.status || '').toLowerCase() === 'pending').length
        )
      )
      .catch(() => {});
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full overflow-hidden bg-[#0B1F3A] text-white w-64">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <NexoraLogo light />
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-5 py-3 border-b border-white/10 text-xs shrink-0">
        <div className="text-teal-300 font-bold uppercase tracking-wider">HOD Workspace</div>
        <div className="text-white font-semibold truncate mt-0.5">{user?.department || 'Department'}</div>
      </div>

      <nav className="flex-1 min-h-0 p-3 space-y-1 overflow-y-auto" aria-label="HOD Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive ? 'bg-[#0F766E] text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.to === '/hod/approvals' && pendingApprovals > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                  {pendingApprovals}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 shrink-0">
        <div className="text-xs text-slate-300 mb-3">
          <div className="font-semibold text-white truncate">{user?.full_name}</div>
          <div className="truncate">{user?.email}</div>
        </div>
        <SupportFeedbackSidebarTrigger />
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
        >
          <LogOut className="h-4 w-4" /> Sign Out
        </button>
      </div>
    </div>
  );

  const headerContent = (
    <>
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={() => setSidebarOpen(true)}
          className="lg:hidden p-2 rounded-xl text-slate-700 hover:bg-slate-100"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-bold text-[#0B1F3A] truncate">{pageTitle}</h1>
      </div>
      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-teal-50 text-[#0F766E] shrink-0">
        {user?.college_id}
      </span>
    </>
  );

  return (
    <PortalLayoutShell
      sidebar={sidebarContent}
      header={headerContent}
      sidebarOpen={sidebarOpen}
      onCloseSidebar={() => setSidebarOpen(false)}
    />
  );
};
