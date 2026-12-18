import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Sparkles,
  Target,
  UserCircle,
  X,
} from 'lucide-react';
import { DoubtDrawer } from '../components/DoubtDrawer';
import { NexoraLogo } from '../components/NexoraLogo';
import { PortalLayoutShell } from '../components/PortalLayoutShell';
import { SupportFeedbackSidebarTrigger } from '../components/SupportFeedbackModal';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

function getInitials(name?: string | null): string {
  const parts = (name || 'ST').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const NAV_ITEMS = [
  { to: '/student/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/student/learning-path', label: 'Learning Path', icon: Compass },
  { to: '/student/courses', label: 'Course Agent', icon: BookOpen },
  { to: '/student/certifications', label: 'Certifications', icon: Award },
  { to: '/student/skill-analysis', label: 'Skill Analysis', icon: Target },
  { to: '/student/resume', label: 'Resume Builder', icon: FileText },
  { to: '/student/jobs', label: 'Job Recommendations', icon: Briefcase },
  { to: '/student/profile', label: 'My Profile', icon: UserCircle },
];

const ROUTE_TITLES: Record<string, string> = {
  '/student/dashboard': 'Student Overview',
  '/student/learning-path': 'Personalized Learning Path & Planner',
  '/student/courses': 'Course Recommendation Agent',
  '/student/certifications': 'Certifications',
  '/student/skill-analysis': 'Skill Analysis & Mock Exams',
  '/student/resume': 'ATS Resume Builder',
  '/student/jobs': 'Job Recommendations',
  '/student/profile': 'My Profile',
};

export const StudentLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [quota, setQuota] = useState<Record<string, { used: number; limit: number; remaining: number }>>({});

  const pageTitle = ROUTE_TITLES[location.pathname] || 'Student Workspace';
  const initials = getInitials(user?.full_name);

  useEffect(() => {
    api
      .get<Record<string, { used: number; limit: number; remaining: number }>>('/student/ai-quota')
      .then((res) => setQuota(res.data || {}))
      .catch(() => {});
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/student/courses?q=${encodeURIComponent(searchQuery.trim())}`);
    }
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

      <nav className="flex-1 min-h-0 px-3 py-5 space-y-1.5 overflow-y-auto" aria-label="Student Navigation">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                isActive
                  ? 'bg-[#0F766E] text-white shadow-sm'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`
            }
          >
            <item.icon className="h-4.5 w-4.5 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-3 mb-3">
          <div className="h-10 w-10 rounded-full bg-[#1E3A8A] border border-white/20 text-teal-200 text-xs font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{user?.full_name}</p>
            <p className="text-xs text-teal-300 capitalize">{user?.role} • {user?.college_id}</p>
          </div>
        </div>
        <SupportFeedbackSidebarTrigger />
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-200 transition"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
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

      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
        <form onSubmit={handleGlobalSearch} className="hidden md:flex relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search courses or skills..."
            className="pl-9 pr-4 py-1.5 w-60 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
        </form>

        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Daily AI Quota & Updates"
            aria-expanded={notifOpen}
            className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100"
            title="Daily AI Quota & Updates"
          >
            <Bell className="h-5 w-5" />
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#0F766E]" />
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white border border-slate-200 shadow-lg p-3.5 z-50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#0F766E]" /> Daily AI Quota
                </span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  Close
                </button>
              </div>
              <div className="space-y-1.5">
                {Object.entries(quota).length > 0 ? (
                  Object.entries(quota).map(([agent, q]) => (
                    <div key={agent} className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50">
                      <span className="text-slate-700 font-medium capitalize">{agent.replace(/_agent$/, '').replace(/_/g, ' ')}</span>
                      <span className="font-bold text-[#0F766E]">{q.remaining}/{q.limit} left</span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 px-1">All AI agents ready for your session.</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
          <div className="h-8 w-8 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <span className="hidden sm:inline text-sm font-medium text-slate-700">
            {user?.full_name}
          </span>
        </div>
      </div>
    </>
  );

  return (
    <PortalLayoutShell
      sidebar={sidebarContent}
      header={headerContent}
      sidebarOpen={sidebarOpen}
      onCloseSidebar={() => setSidebarOpen(false)}
      afterMain={<DoubtDrawer />}
    />
  );
};
