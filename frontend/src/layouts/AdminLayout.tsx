import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  ClipboardList,
  FileBarChart2,
  History,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Upload,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { NexoraLogo } from '../components/NexoraLogo';
import { PortalLayoutShell } from '../components/PortalLayoutShell';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

const NAV_ITEMS = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/users', label: 'Users & University Heads', icon: Users },
  { to: '/admin/institutions', label: 'Institutions', icon: Building2 },
  { to: '/admin/agents', label: 'Agents & API Ops', icon: Activity },
  { to: '/admin/settings', label: 'System Settings', icon: Settings },
  { to: '/admin/courses', label: 'Course Catalog', icon: BookOpen },
  { to: '/admin/certifications', label: 'Certifications', icon: Award },
  { to: '/admin/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/admin/exams', label: 'Mock Exams & Bank', icon: ClipboardList },
  { to: '/admin/imports', label: 'Catalog Imports', icon: Upload },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: History },
  { to: '/admin/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/admin/support', label: 'Feedback & Support', icon: LifeBuoy },
  { to: '/admin/profile', label: 'My Profile', icon: UserCircle },
];

const ROUTE_TITLES: Record<string, string> = {
  '/admin/dashboard': 'Platform Administration Overview',
  '/admin/users': 'User Directory & University Head Provisioning',
  '/admin/institutions': 'Institutions & Structural Oversight',
  '/admin/courses': 'Course Catalog Management',
  '/admin/certifications': 'Certifications Management',
  '/admin/jobs': 'Jobs Management',
  '/admin/exams': 'Mock Exams & Question Bank',
  '/admin/agents': 'AI Agents, API Telemetry & System Maintenance',
  '/admin/imports': 'Catalog CSV Data Imports',
  '/admin/settings': 'System Settings & Feature Flags',
  '/admin/audit-logs': 'Platform Audit Logs (Read-Only)',
  '/admin/reports': 'Administrative Reports',
  '/admin/support': 'Support & Feedback Triage Inbox',
  '/admin/profile': 'Admin Profile',
};

export const AdminLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alerts, setAlerts] = useState({
    failed_agent_runs: 0,
    pending_imports: 0,
    api_error_requests: 0,
    total: 0,
  });
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  const pageTitle = ROUTE_TITLES[location.pathname] || 'NEXORA Admin';

  useEffect(() => {
    api
      .get<{
        failed_agent_runs: number;
        pending_imports: number;
        api_error_requests: number;
        total: number;
      }>('/admin/alerts-summary')
      .then((res) => setAlerts(res.data))
      .catch(() => {});
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    if (q) {
      navigate(`/admin/users?q=${encodeURIComponent(q)}`);
    } else {
      navigate('/admin/users');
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

      <nav className="flex-1 min-h-0 px-3 py-4 space-y-0.5 overflow-y-auto" aria-label="Admin Navigation">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium transition ${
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
          <div className="h-9 w-9 rounded-full bg-[#1E3A8A] border border-white/20 flex items-center justify-center text-teal-300 shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{user?.full_name}</p>
            <p className="text-[10px] text-teal-300 uppercase">{user?.role} • {user?.college_id}</p>
          </div>
        </div>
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
        <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold shrink-0">
          Development
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <form onSubmit={handleSearch} className="hidden md:flex relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search users or catalog..."
            className="pl-9 pr-4 py-1.5 w-48 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
        </form>

        <div className="relative">
          <button
            type="button"
            onClick={() => setAlertsOpen((v) => !v)}
            aria-label="System alerts"
            aria-expanded={alertsOpen}
            className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <Bell className="h-5 w-5" />
            {alerts.total > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                {alerts.total}
              </span>
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white border border-slate-200 shadow-lg p-3 z-50 space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  System Alerts ({alerts.total})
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
                  navigate('/admin/agents');
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-50 text-left text-xs"
              >
                <span className="text-slate-700 font-medium">Failed Agent Runs</span>
                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-bold">
                  {alerts.failed_agent_runs}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen(false);
                  navigate('/admin/agents');
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-50 text-left text-xs"
              >
                <span className="text-slate-700 font-medium">API Error Requests</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
                  {alerts.api_error_requests}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen(false);
                  navigate('/admin/imports');
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-slate-50 text-left text-xs"
              >
                <span className="text-slate-700 font-medium">Pending Catalog Imports</span>
                <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[#0F766E] font-bold">
                  {alerts.pending_imports}
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
          <div className="h-8 w-8 rounded-full bg-[#0B1F3A] text-white text-xs font-bold flex items-center justify-center">
            AD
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
