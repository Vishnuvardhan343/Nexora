import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

interface PortalLayoutShellProps {
  sidebar: React.ReactNode;
  header: React.ReactNode;
  sidebarOpen: boolean;
  onCloseSidebar: () => void;
  mainClassName?: string;
  afterMain?: React.ReactNode;
}

/**
 * Viewport-locked workspace shell that keeps the left navigation sidebar and
 * top header fixed across desktop and mobile while scrolling only the page body.
 */
export const PortalLayoutShell: React.FC<PortalLayoutShellProps> = ({
  sidebar,
  header,
  sidebarOpen,
  onCloseSidebar,
  mainClassName = 'p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto',
  afterMain,
}) => {
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const rootEl = document.documentElement;
    rootEl.classList.add('nexora-portal-lock');
    window.scrollTo(0, 0);
    return () => {
      rootEl.classList.remove('nexora-portal-lock');
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [pathname]);

  return (
    <div className="nexora-shell">
      {/* Fixed Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col nexora-shell-sidebar">{sidebar}</aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={onCloseSidebar} />
          <div className="relative z-10 h-full overflow-hidden">{sidebar}</div>
        </div>
      )}

      {/* Fixed Header + Scrollable Content Area */}
      <div className="nexora-shell-body">
        <header className="nexora-shell-header bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-3 sm:gap-4">
          {header}
        </header>

        <main ref={mainRef} className="nexora-shell-main">
          <div className={mainClassName}>
            <Outlet />
          </div>
        </main>

        {afterMain}
      </div>
    </div>
  );
};
