import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CalendarPlus,
  FileBarChart2,
  FileSpreadsheet,
  Flame,
  GitBranch,
  Layers,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Network,
  Search,
  TrendingUp,
  UserCircle,
  X,
} from 'lucide-react';
import { NexoraLogo } from '../components/NexoraLogo';
import { PortalLayoutShell } from '../components/PortalLayoutShell';
import { SupportFeedbackSidebarTrigger } from '../components/SupportFeedbackModal';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

const NAV_ITEMS = [
  { to: '/faculty/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/faculty/student-interests', label: 'Student Interests', icon: Flame },
  { to: '/faculty/training-requests', label: 'Training & Sessions', icon: CalendarPlus },
  { to: '/faculty/syllabus', label: 'Syllabus & Documents', icon: FileSpreadsheet },
  { to: '/faculty/gap-analysis', label: 'Gap Analysis', icon: Layers },
  { to: '/faculty/recommendations', label: 'Advisory Insights', icon: Lightbulb },
  { to: '/faculty/course-skill-mapping', label: 'Course–Skill Mapping', icon: Network },
  { to: '/faculty/impact-simulation', label: 'Impact Simulation', icon: GitBranch },
  { to: '/faculty/student-performance', label: 'Student Performance', icon: BarChart3 },
  { to: '/faculty/industry-trends', label: 'Industry Trends', icon: TrendingUp },
  { to: '/faculty/reports', label: 'Reports & Audit', icon: FileBarChart2 },
  { to: '/faculty/profile', label: 'My Profile', icon: UserCircle },
];

const ROUTE_TITLES: Record<string, string> = {
  '/faculty/dashboard': 'Faculty Overview',
  '/faculty/student-interests': 'Student Learning Interests & Demand Report',
  '/faculty/training-requests': 'Session & Faculty Training Planner',
  '/faculty/syllabus': 'Syllabus & Academic Documents',
  '/faculty/gap-analysis': 'Curriculum Gap Analysis',
  '/faculty/recommendations': 'AI Curriculum Advisory Insights',
  '/faculty/course-skill-mapping': 'Course–Skill Mapping',
  '/faculty/impact-simulation': 'Curriculum Impact Simulation',
  '/faculty/student-performance': 'Student Performance Insights',
  '/faculty/industry-trends': 'Department Industry Trends',
  '/faculty/reports': 'Reports & Governance Audit',
  '/faculty/profile': 'Faculty Profile',
};

export const FacultyLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alerts, setAlerts] = useState({ pending_recommendations: 0, pending_syllabi: 0, total: 0 });
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  const pageTitle = location.pathname.startsWith('/faculty/syllabus/')
    ? 'Parsed Syllabus Review'
    : ROUTE_TITLES[location.pathname] || 'Faculty Governance';

  useEffect(() => {
    api
      .get<{ pending_recommendations: number; pending_syllabi: number; total: number }>('/faculty/alerts-summary')
      .then((res) => setAlerts(res.data))
      .catch(() => {});
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchText.trim()) {
      navigate(`/faculty/recommendations?q=${encodeURIComponent(searchText.trim())}`);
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

      <nav className="flex-1 min-h-0 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Faculty Navigation">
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
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-3 mb-3">
          <div className="h-10 w-10 rounded-full bg-[#1E3A8A] border border-white/20 flex items-center justify-center text-sm font-bold text-teal-300 shrink-0">
            {user?.full_name?.slice(0, 2).toUpperCase() || 'FC'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{user?.full_name}</p>
            <p className="text-[11px] text-teal-300 truncate">{user?.department || 'Faculty'}</p>
            <p className="text-[10px] text-slate-400 uppercase">{user?.role} • {user?.college_id}</p>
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

      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden sm:inline-block px-3 py-1 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
          AY 2026–2027
        </span>

        <form onSubmit={handleSearch} className="hidden md:flex relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search recommendations..."
            className="pl-9 pr-4 py-1.5 w-52 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
        </form>

        <div className="relative">
          <button
            type="button"
            onClick={() => setAlertsOpen((v) => !v)}
            aria-label="Faculty alerts"
            aria-expanded={alertsOpen}
            className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100"
            title={`${alerts.total} pending item(s)`}
          >
            <Bell className="h-5 w-5" />
            {alerts.total > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
                {alerts.total}
              </span>
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white border border-slate-200 shadow-lg p-3 z-50 space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Action Queue ({alerts.total})
                </span>
                <button
                  type="button"
                  onClick={() => setAlertsOpen(false)}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  Close
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen(false);
                  navigate('/faculty/recommendations');
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-50 text-left text-xs"
              >
                <span className="text-slate-700 font-medium">Pending Recommendations</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
                  {alerts.pending_recommendations}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen(false);
                  navigate('/faculty/syllabus');
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-50 text-left text-xs"
              >
                <span className="text-slate-700 font-medium">Pending Syllabus Docs</span>
                <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[#0F766E] font-bold">
                  {alerts.pending_syllabi}
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
          <div className="h-8 w-8 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center">
            {user?.full_name?.slice(0, 2).toUpperCase() || 'FC'}
          </div>
          <span className="text-sm font-medium text-slate-700">{user?.full_name}</span>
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
    />
  );
};
