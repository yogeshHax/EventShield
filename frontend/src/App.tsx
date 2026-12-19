import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useAppStore } from './store/useAppStore';
import { AppShell } from './layouts/AppShell';
import { WorkspaceGate } from './components/common/WorkspaceGate';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DemoAccessPage } from './pages/DemoAccessPage';
import { AboutPage } from './pages/AboutPage';
import { DashboardPage } from './pages/DashboardPage';
import { EventsPage } from './pages/EventsPage';
import { CreateEventPage } from './pages/CreateEventPage';
import { EventDetailsPage } from './pages/EventDetailsPage';
import { VenueStudioPage } from './pages/VenueStudioPage';
import { DigitalTwinPage } from './pages/DigitalTwinPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { DependenciesPage } from './pages/DependenciesPage';
import { SimulationLabPage } from './pages/SimulationLabPage';
import { StressTestPage } from './pages/StressTestPage';
import { RecoveryPlannerPage } from './pages/RecoveryPlannerPage';
import { ScheduleOptimiserPage } from './pages/ScheduleOptimiserPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { EASE_OUT } from './motion';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/** Full-screen transition used when entering the workspace from the homepage. */
const EnterCurtain: React.FC = () => {
  const entering = useAppStore((s) => s.entering);
  return (
    <AnimatePresence>
      {entering && (
        <motion.div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#171918] px-6 text-[#F4F0E8]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.45, ease: EASE_OUT } }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
          role="status"
          aria-live="polite"
          data-testid="enter-curtain"
        >
          <div className="font-mono text-[9px] uppercase tracking-[0.3em] text-[#C8794D] sm:text-[10px]">
            EVENTSHIELD / WORKSPACE ENTRY
          </div>
          <pre className="mt-5 select-none whitespace-pre font-mono text-[10px] leading-[1.5] text-[#A6A398] sm:text-[11px]">
            {[
              '+------------------------------------------+',
              '|  DEMO SESSION ...................... READY |',
              '|  ACTIVE EVENT ...................... TECHFEST 2027 |',
              '|  SPATIAL MODEL ..................... LOADING |',
              '+------------------------------------------+',
            ].join('\n')}
          </pre>
          <div className="mt-5 font-mono text-[9px] uppercase tracking-[0.22em] text-[#F4F0E8] sm:text-[10px]">
            Initialising digital twin
          </div>
          <motion.div
            className="mt-4 h-[2px] w-56 origin-left bg-[#C8794D]"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.62, ease: EASE_OUT }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            {/* Public product homepage and optional account pages */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/demo" element={<DemoAccessPage />} />
            <Route path="/about" element={<AboutPage />} />

            {/* Workspace: opens with a real demo session, no sign-in barrier */}
            <Route
              path="/app"
              element={
                <WorkspaceGate>
                  <AppShell />
                </WorkspaceGate>
              }
            >
              <Route index element={<Navigate to="/app/digital-twin" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="events" element={<EventsPage />} />
              <Route path="events/new" element={<CreateEventPage />} />
              <Route path="events/:eventId" element={<EventDetailsPage />} />
              <Route path="venue-studio" element={<VenueStudioPage />} />
              <Route path="digital-twin" element={<DigitalTwinPage />} />
              <Route path="resources" element={<ResourcesPage />} />
              <Route path="dependencies" element={<DependenciesPage />} />
              <Route path="simulations" element={<SimulationLabPage />} />
              <Route path="stress-test" element={<StressTestPage />} />
              <Route path="recovery" element={<RecoveryPlannerPage />} />
              <Route path="schedule" element={<ScheduleOptimiserPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <EnterCurtain />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  );
}

export default App;
