import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { pageVariants } from '../motion';
import { AppSidebar } from '../components/common/AppSidebar';
import { TopNavbar } from '../components/common/TopNavbar';
import { ToastNotification } from '../components/common/ui';
import { useActiveEvent } from '../hooks/useActiveEvent';
import { aiApi, authApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';

const ROUTE_TITLES: Record<string, string> = {
  dashboard: 'Overview',
  events: 'My Events',
  new: 'Create Event',
  'venue-studio': 'Venue Studio',
  'digital-twin': 'Venue Workspace',
  resources: 'Resource Manager',
  dependencies: 'Dependency Explorer',
  simulations: 'What-If Simulator',
  'stress-test': 'Stress Testing',
  recovery: 'Recovery Planner',
  schedule: 'Schedule Optimiser',
  analytics: 'Analytics',
  reports: 'Resilience Report',
  profile: 'User Profile',
  settings: 'Settings',
};

export const AppShell: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout, activeSimulation, notifications, dismissNotification, setActiveEventId } = useAppStore();
  const { events, activeEvent } = useActiveEvent();
  const location = useLocation();
  const navigate = useNavigate();

  const aiStatus = useQuery({ queryKey: ['ai-status'], queryFn: aiApi.status, staleTime: 60_000 });
  const segments = location.pathname.split('/').filter(Boolean).slice(1);
  const key = segments[segments.length - 1] || 'dashboard';
  const title = ROUTE_TITLES[key] || (Number.isFinite(Number(key)) ? 'Event Details' : key);
  const isFullViewport = key === 'digital-twin';

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // stateless token sign-out
    }
    logout();
    navigate('/');
  };

  return (
    <div className="flex min-h-screen bg-[#171918] text-[#F4F0E8]">
      <aside className="hidden lg:block sticky top-0 h-screen shrink-0">
        <AppSidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          aiAvailable={Boolean(aiStatus.data?.ai_available)}
        />
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-black/60 lg:hidden"
            />
            <motion.aside
              initial={{ x: -250 }}
              animate={{ x: 0 }}
              exit={{ x: -250 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-y-0 left-0 z-50 lg:hidden"
            >
              <AppSidebar
                collapsed={false}
                onToggleCollapse={() => {}}
                aiAvailable={Boolean(aiStatus.data?.ai_available)}
                onNavigate={() => setMobileOpen(false)}
                mobileClose={() => setMobileOpen(false)}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopNavbar
          title={title}
          events={events}
          activeEvent={activeEvent}
          activeSimulation={activeSimulation}
          user={user}
          notifications={notifications}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onSelectEvent={setActiveEventId}
          onDismissNotification={dismissNotification}
          onLogout={handleLogout}
        />

        <main
          className={
            isFullViewport
              ? 'flex-1 overflow-hidden bg-[#171918]'
              : 'blueprint-grid flex-1 px-4 py-7 lg:px-9'
          }
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              variants={pageVariants}
              initial="initial"
              animate="enter"
              exit="exit"
              className={isFullViewport ? 'h-full' : 'mx-auto max-w-[1440px]'}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <ToastNotification notification={notifications[0]} onDismiss={dismissNotification} />
    </div>
  );
};
