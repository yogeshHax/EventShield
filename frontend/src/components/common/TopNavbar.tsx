import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Activity, ArrowUpRight, Bell, ChevronDown, ChevronRight, LogOut, Menu, User as UserIcon, X } from 'lucide-react';
import { StatusBadge } from './ui';
import { dropdownVariants } from '../../motion';
import type { EventItem, Simulation, User } from '../../types';

interface TopNavbarProps {
  title: string;
  events: EventItem[];
  activeEvent: EventItem | undefined;
  activeSimulation: Simulation | null;
  user: User | null;
  notifications: Array<{ id: string; title: string; message: string }>;
  onOpenMobileMenu: () => void;
  onSelectEvent: (id: number | null) => void;
  onDismissNotification: (id: string) => void;
  onLogout: () => void;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  title,
  events,
  activeEvent,
  activeSimulation,
  user,
  notifications,
  onOpenMobileMenu,
  onSelectEvent,
  onDismissNotification,
  onLogout,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#171918]/12 bg-[#F1EEE6] px-4 text-[#171918] lg:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="border border-[#171918]/15 bg-[#E9E5DA] p-2 text-[#171918] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-[#171918]/50">
            <span className="hidden sm:inline">EVENTSHIELD</span>
            <ChevronRight className="hidden sm:inline h-3 w-3" />
            <span className="truncate">{activeEvent?.name || 'Workspace'}</span>
          </div>
          <div className="truncate font-display text-[19px] leading-tight text-[#171918]">{title}</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <select
          aria-label="Select active event"
          value={activeEvent?.id ?? ''}
          onChange={(e) => onSelectEvent(e.target.value ? Number(e.target.value) : null)}
          className="hidden md:block max-w-[200px] border border-[#171918]/15 bg-[#F1EEE6] px-2.5 py-1.5 text-[11px] font-medium text-[#171918] focus:border-[#C8794D] focus:outline-none"
        >
          {events.length === 0 && <option value="">No events</option>}
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.name}
            </option>
          ))}
        </select>

        {activeSimulation ? (
          <Link to="/app/digital-twin" className="hidden sm:block">
            <StatusBadge
              label={`SIM: ${activeSimulation.results.overall_state}`}
              tone={activeSimulation.results.overall_state}
            />
          </Link>
        ) : (
          <span className="hidden lg:inline-flex items-center gap-1.5 border border-[#718477]/45 bg-[#718477]/10 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-[#56675c]">
            <Activity className="h-3 w-3" />
            Nominal
          </span>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => { setNotifOpen((v) => !v); setMenuOpen(false); }}
            aria-label="Notifications"
            className="relative border border-[#171918]/15 bg-[#F1EEE6] p-2 text-[#171918] hover:border-[#C8794D]/70"
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#C8794D] text-[9px] font-bold text-[#171918]">
                {notifications.length}
              </span>
            )}
          </button>
          <AnimatePresence>
            {notifOpen && (
            <motion.div
              variants={dropdownVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="absolute right-0 z-50 mt-2 w-80 border border-[#171918]/12 bg-[#F1EEE6] p-3 shadow-elevated"
            >
              <div className="mb-2 flex items-center justify-between border-b border-[#171918]/10 pb-2">
                <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-[#171918]/55">Notifications</span>
                <button type="button" onClick={() => setNotifOpen(false)} className="text-[11px] text-[#171918]/60 hover:text-[#171918]">Close</button>
              </div>
              {notifications.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-[#171918]/55">No active alerts.</p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {notifications.map((n) => (
                    <div key={n.id} className="border border-[#171918]/10 bg-[#E9E5DA] p-2.5 text-[11px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[#171918]">{n.title}</span>
                        <button type="button" onClick={() => onDismissNotification(n.id)} className="text-[#171918]/50 hover:text-[#171918]">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-[#171918]/65">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => { setMenuOpen((v) => !v); setNotifOpen(false); }}
            className="flex items-center gap-2 border border-[#171918]/15 bg-[#F1EEE6] px-2.5 py-1.5 text-[11px] text-[#171918] hover:border-[#C8794D]/70"
          >
            <span className="flex h-6 w-6 items-center justify-center bg-[#171918] font-mono text-[10px] font-bold text-[#F1EEE6]">
              {(user?.name || 'U')[0].toUpperCase()}
            </span>
            <span className="hidden sm:inline max-w-[110px] truncate font-medium">{user?.name}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#171918]/50" />
          </button>
          <AnimatePresence>
            {menuOpen && (
            <motion.div
              variants={dropdownVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="absolute right-0 z-50 mt-2 w-52 border border-[#171918]/12 bg-[#F1EEE6] p-1.5 text-[11px] shadow-elevated"
            >
              <div className="border-b border-[#171918]/10 px-3 py-2">
                <div className="font-semibold text-[#171918] truncate">{user?.name}</div>
                <div className="text-[10px] text-[#171918]/55 truncate">{user?.email}</div>
              </div>
              <Link to="/app/profile" onClick={() => setMenuOpen(false)} className="mt-1 flex items-center gap-2 px-3 py-2 text-[#171918] hover:bg-[#171918]/10">
                <UserIcon className="h-3.5 w-3.5 text-[#171918]/55" /> Profile
              </Link>
              <Link to="/" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-[#171918] hover:bg-[#171918]/10">
                <ArrowUpRight className="h-3.5 w-3.5 text-[#171918]/55" /> Homepage
              </Link>
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#B5544B] hover:bg-[#B5544B]/10"
              >
                <LogOut className="h-3.5 w-3.5" /> {user?.is_demo ? 'Exit workspace' : 'Sign Out'}
              </button>
            </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};
