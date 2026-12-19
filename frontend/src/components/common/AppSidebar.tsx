import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BarChart3,
  Box,
  CalendarClock,
  Cpu,
  FileText,
  Flame,
  FolderKanban,
  GitBranch,
  Layers,
  LayoutDashboard,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { BrandLogo } from './ui';
import { cn } from '../../utils/format';

export const NAV_GROUPS = [
  {
    label: 'Command',
    items: [
      { to: '/app/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/app/events', label: 'My Events', icon: FolderKanban },
    ],
  },
  {
    label: 'Digital Twin',
    items: [
      { to: '/app/venue-studio', label: 'Venue Studio', icon: Layers },
      { to: '/app/digital-twin', label: 'Digital Twin', icon: Box },
      { to: '/app/resources', label: 'Resources', icon: Package },
      { to: '/app/dependencies', label: 'Dependencies', icon: GitBranch },
    ],
  },
  {
    label: 'Resilience',
    items: [
      { to: '/app/simulations', label: 'Simulation Lab', icon: Flame },
      { to: '/app/stress-test', label: 'Stress Testing', icon: ShieldAlert },
      { to: '/app/recovery', label: 'Recovery Planner', icon: Wrench },
      { to: '/app/schedule', label: 'Schedule Optimiser', icon: CalendarClock },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/app/reports', label: 'Reports', icon: FileText },
      { to: '/app/settings', label: 'Settings', icon: Settings },
    ],
  },
];

interface AppSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  aiAvailable: boolean;
  onNavigate?: () => void;
  mobileClose?: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  aiAvailable,
  onNavigate,
  mobileClose,
}) => (
  <div
    className={cn(
      'cream-grain flex h-full flex-col border-r border-[#171918]/15 text-[#171918] transition-all duration-300',
      collapsed ? 'w-[72px]' : 'w-[240px]'
    )}
  >
    <div className="flex h-16 items-center justify-between border-b border-[#171918]/12 px-4">
      <Link to="/app/dashboard" onClick={onNavigate} className="overflow-hidden">
        <BrandLogo compact={collapsed} tone="light" />
      </Link>
      {mobileClose ? (
        <button type="button" onClick={mobileClose} aria-label="Close navigation" className="text-[#171918]/60 hover:text-[#171918]">
          <X className="h-5 w-5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:flex rounded-[2px] p-1 text-[#171918]/55 hover:bg-[#171918]/10 hover:text-[#171918]"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      )}
    </div>

    <nav className="flex-1 overflow-y-auto px-2.5 py-5 space-y-6" aria-label="Main navigation">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          {!collapsed && (
            <div className="mb-2 px-2.5 font-mono text-[9px] uppercase tracking-[0.24em] text-[#171918]/45">
              {group.label}
            </div>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-2.5 px-2.5 py-2 text-[12.5px] transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive
                        ? 'bg-[#171918] text-[#F1EEE6] font-medium'
                        : 'text-[#171918]/70 hover:bg-[#171918]/[0.07] hover:text-[#171918]'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active-indicator"
                          className="absolute inset-y-0 left-0 w-[2px] bg-[#C8794D]"
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        />
                      )}
                      <Icon
                        className={cn(
                          'h-[15px] w-[15px] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5',
                          isActive ? 'text-[#C8794D]' : 'text-[#171918]/50 group-hover:text-[#171918]'
                        )}
                        strokeWidth={1.8}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>

    <div className="border-t border-[#171918]/12 p-3 space-y-1.5">
      <div className={cn('flex items-center border border-[#171918]/12 px-2.5 py-2 text-[9px] font-mono uppercase tracking-[0.16em]', collapsed ? 'justify-center' : 'justify-between')}>
        <span className="flex items-center gap-1.5 text-[#171918]/60">
          <Cpu className="h-3.5 w-3.5 text-[#718477]" />
          {!collapsed && 'Core'}
        </span>
        {!collapsed && <span className="text-[#718477] font-semibold">ONLINE</span>}
      </div>
      <div className={cn('flex items-center border border-[#171918]/12 px-2.5 py-2 text-[9px] font-mono uppercase tracking-[0.16em]', collapsed ? 'justify-center' : 'justify-between')}>
        <span className="flex items-center gap-1.5 text-[#171918]/60">
          <Sparkles className="h-3.5 w-3.5" style={{ color: aiAvailable ? '#C8794D' : '#171918' }} />
          {!collapsed && 'AI'}
        </span>
        {!collapsed && (
          <span style={{ color: aiAvailable ? '#C8794D' : '#171918' }} className="font-semibold">
            {aiAvailable ? 'GEMINI' : 'LOCAL'}
          </span>
        )}
      </div>
    </div>
  </div>
);
