import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Shield, X } from 'lucide-react';
import { cn, stateColor } from '../../utils/format';

export const BrandLogo: React.FC<{ compact?: boolean; tone?: 'light' | 'dark' }> = ({ compact, tone = 'dark' }) => {
  const light = tone === 'light';
  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className={cn(
          'relative flex h-9 w-9 shrink-0 items-center justify-center border',
          light ? 'border-[#171918]/25 bg-[#171918]' : 'border-[#C8794D]/50 bg-[#C8794D]/10'
        )}
      >
        <Shield className={cn('h-[17px] w-[17px]', light ? 'text-[#F1EEE6]' : 'text-[#C8794D]')} strokeWidth={1.8} />
        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 bg-[#718477] ring-2 ring-[#F1EEE6]" />
      </div>
      {!compact && (
        <div className="leading-none min-w-0">
          <div className={cn('font-sans text-[13px] font-extrabold tracking-[0.2em]', light ? 'text-[#171918]' : 'text-[#F4F0E8]')}>
            EVENT<span className={light ? 'text-[#C8794D]' : 'text-[#C8794D]'}>SHIELD</span>
          </div>
          <div className={cn('mt-1.5 font-mono text-[8px] uppercase tracking-[0.26em]', light ? 'text-[#171918]/55' : 'text-[#A6A398]')}>
            Spatial Resilience
          </div>
        </div>
      )}
    </div>
  );
};

export const StatusBadge: React.FC<{ label: string; tone?: string; dot?: boolean; className?: string }> = ({
  label,
  tone,
  dot = true,
  className,
}) => {
  const color = stateColor(tone || label);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.14em] whitespace-nowrap',
        className
      )}
      style={{
        color,
        borderColor: `${color}55`,
        backgroundColor: `${color}12`,
      }}
    >
      {dot && <span className="h-1 w-1 rounded-full shrink-0" style={{ backgroundColor: color }} />}
      {label}
    </span>
  );
};

export const RiskIndicator: React.FC<{ score: number; label?: string }> = ({ score, label }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const color = clamped >= 60 ? '#B5544B' : clamped >= 30 ? '#C9A45C' : '#718477';
  const tier = label || (clamped >= 60 ? 'Critical' : clamped >= 30 ? 'Elevated' : 'Nominal');
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between font-mono text-[10px]">
        <span className="text-[#A6A398] uppercase tracking-[0.16em]">{tier}</span>
        <span className="tabular-nums font-semibold" style={{ color }}>
          {clamped.toFixed(0)}%
        </span>
      </div>
      <div className="h-[3px] w-full bg-[#171918]">
        <div
          className="h-full transition-all duration-500 ease-out"
          style={{ width: `${clamped}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
};

export const MetricCard: React.FC<{
  label: string;
  value: string | number;
  sub?: string;
  accent?: string;
  status?: string;
  icon?: React.ReactNode;
  index?: number;
}> = ({ label, value, sub, accent = '#718477', status, icon, index = 0 }) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1], delay: Math.min(index * 0.035, 0.2) }}
    className="panel-card panel-interactive relative p-4"
  >
    <div className="flex items-start justify-between gap-2">
      <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-[#A6A398]">{label}</span>
      {icon && (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#F4F0E8]/10" style={{ color: accent }}>
          {icon}
        </div>
      )}
    </div>
    <div className="mt-4 flex items-baseline justify-between gap-2">
      <div className="font-display text-[30px] leading-none text-[#F4F0E8] tabular-nums">{value}</div>
      {status && <StatusBadge label={status} tone={status} dot={false} />}
    </div>
    {sub && <div className="mt-2 text-[11px] text-[#A6A398] truncate">{sub}</div>}
    <div className="absolute bottom-0 left-0 h-[2px] w-8" style={{ backgroundColor: accent }} />
  </motion.div>
);

export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, children, className }) => (
  <section className={cn('panel-card p-5 flex flex-col', className)}>
    <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#F4F0E8]/[0.07] pb-3">
      <div className="min-w-0">
        <h2 className="font-display text-[20px] leading-tight text-[#F4F0E8] truncate">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[11px] text-[#A6A398]">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
    <div className="flex-1 min-h-0">{children}</div>
  </section>
);

export const ResourceCard: React.FC<{
  name: string;
  category: string;
  available: number;
  required: number;
  unit: string;
  status: string;
  isBackup?: boolean;
  backupFor?: string | null;
  location?: string;
}> = ({ name, category, available, required, unit, status, isBackup, backupFor, location }) => {
  const ratio = required > 0 ? Math.min(100, Math.round((available / required) * 100)) : 100;
  const barColor = !isBackup && available < required ? '#C9A45C' : stateColor(status);
  return (
    <div className="panel-elevated p-3.5 space-y-2.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-medium text-[#F4F0E8]">{name}</div>
          <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#A6A398]">
            {category} {location ? `· ${location}` : ''}
          </div>
        </div>
        <StatusBadge label={isBackup ? 'BACKUP' : status} tone={isBackup ? 'recovery' : status} />
      </div>
      <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
        <span className="text-[#F4F0E8]">
          {available} <span className="text-[#A6A398]">{unit}</span>
        </span>
        <span className="text-[#A6A398]">{isBackup ? `Covers ${backupFor}` : `Req ${required} ${unit}`}</span>
      </div>
      {!isBackup && (
        <div className="h-[2px] bg-[#171918]">
          <div className="h-full transition-all" style={{ width: `${ratio}%`, backgroundColor: barColor }} />
        </div>
      )}
    </div>
  );
};

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  badge?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, badge, actions }) => (
  <div className="mb-7 flex flex-col gap-4 border-b border-[#F4F0E8]/10 pb-5 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      {badge && (
        <div className="mb-2 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.24em] text-[#C8794D]">
          <span className="h-px w-5 bg-[#C8794D]" />
          {badge}
        </div>
      )}
      <h1 className="font-display text-[32px] leading-[1.05] text-[#F4F0E8] sm:text-[40px]">{title}</h1>
      {subtitle && <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-[#A6A398]">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Loading telemetry…' }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    className="panel-card flex flex-col items-center justify-center gap-3 p-12 text-center"
    role="status"
  >
    <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#718477]/25 border-t-[#C8794D]" />
    <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#A6A398]">{label}</p>
  </motion.div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="panel-card border-[#B5544B]/45 bg-[#B5544B]/10 p-6 text-center" role="alert">
    <p className="text-sm font-medium text-[#F4F0E8]">{message}</p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 border border-[#C8794D]/60 bg-[#C8794D]/15 px-4 py-1.5 text-xs font-medium text-[#C8794D] hover:bg-[#C8794D]/25"
      >
        Retry
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="panel-card border-dashed p-10 text-center">
    <h3 className="font-display text-[24px] text-[#F4F0E8]">{title}</h3>
    <p className="mx-auto mt-1 max-w-md text-[13px] text-[#A6A398]">{description}</p>
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'teal';
    size?: 'sm' | 'md' | 'lg';
  }
> = ({ variant = 'primary', size = 'md', className, ...props }) => {
  const styles = {
    primary: 'bg-[#C8794D] text-[#171918] hover:bg-[#D68A5E] border border-[#C8794D] font-semibold',
    secondary: 'bg-[#2f3531] text-[#F4F0E8] hover:bg-[#3a423c] border border-[#F4F0E8]/12',
    teal: 'bg-[#718477]/18 text-[#a8bbae] hover:bg-[#718477]/28 border border-[#718477]/50 font-medium',
    danger: 'bg-[#B5544B]/15 text-[#d7938c] hover:bg-[#B5544B]/25 border border-[#B5544B]/50',
    ghost: 'bg-transparent text-[#A6A398] hover:bg-[#2f3531] hover:text-[#F4F0E8] border border-transparent',
  }[variant];
  const sizes = {
    sm: 'px-2.5 py-1.5 text-[11px] rounded-[2px]',
    md: 'px-3.5 py-2 text-[12px] rounded-[2px]',
    lg: 'px-5 py-2.5 text-[13px] rounded-[2px]',
  }[size];
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 transition-[background-color,color,border-color,transform,opacity] duration-200 ease-out active:translate-y-px disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        styles,
        sizes,
        className
      )}
    />
  );
};

export const Field: React.FC<{
  label: string;
  error?: string;
  children: React.ReactNode;
}> = ({ label, error, children }) => (
  <label className="block space-y-1.5">
    <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-[#A6A398]">{label}</span>
    {children}
    {error && <span className="block text-xs text-[#B5544B]">{error}</span>}
  </label>
);

export const inputCls =
  'w-full rounded-[2px] border border-[#F4F0E8]/12 bg-[#171918] px-3 py-2 text-[12px] text-[#F4F0E8] placeholder:text-[#A6A398]/60 focus:border-[#C8794D] focus:outline-none focus:ring-1 focus:ring-[#C8794D]/35';

export const SearchInput: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}> = ({ value, onChange, placeholder = 'Search…', className }) => (
  <div className={cn('relative', className)}>
    <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A6A398]" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className={cn(inputCls, 'pl-9 py-1.5 text-[11px]')}
    />
  </div>
);

export const FilterDropdown: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}> = ({ label, value, onChange, options }) => (
  <select
    aria-label={label}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className="rounded-[2px] border border-[#F4F0E8]/12 bg-[#171918] px-3 py-1.5 text-[11px] text-[#F4F0E8] focus:border-[#C8794D] focus:outline-none"
  >
    {options.map((opt) => (
      <option key={opt.value} value={opt.value}>
        {opt.label}
      </option>
    ))}
  </select>
);

export const DataTable: React.FC<{
  headers: string[];
  children: React.ReactNode;
}> = ({ headers, children }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-[12px]">
      <thead className="border-b border-[#F4F0E8]/10 font-mono text-[9px] uppercase tracking-[0.18em] text-[#A6A398]">
        <tr>
          {headers.map((h, i) => (
            <th key={h} className={cn('py-2.5 pr-3 font-medium', i === headers.length - 1 && 'text-right pr-0')}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[#F4F0E8]/[0.06]">{children}</tbody>
    </table>
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="panel-card relative z-10 w-full max-w-lg p-6 shadow-elevated"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <div className="mb-4 flex items-center justify-between border-b border-[#F4F0E8]/10 pb-3">
            <h3 className="font-display text-[22px] text-[#F4F0E8]">{title}</h3>
            <button type="button" onClick={onClose} className="rounded p-1 text-[#A6A398] hover:text-[#F4F0E8]">
              <X className="h-4 w-4" />
            </button>
          </div>
          {children}
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export const SlideOverPanel: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-50 flex justify-end">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/65" />
        <motion.aside
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#F4F0E8]/10 bg-[#202522] p-5 shadow-elevated"
        >
          <div className="mb-4 flex items-center justify-between border-b border-[#F4F0E8]/10 pb-3">
            <h3 className="font-display text-[20px] text-[#F4F0E8]">{title}</h3>
            <button type="button" onClick={onClose} className="rounded p-1 text-[#A6A398] hover:text-[#F4F0E8]">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">{children}</div>
        </motion.aside>
      </div>
    )}
  </AnimatePresence>
);

export const ConfirmationDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, description, confirmLabel = 'Confirm', onConfirm, onCancel }) => (
  <Modal open={open} title={title} onClose={onCancel}>
    <p className="text-[13px] text-[#A6A398]">{description}</p>
    <div className="mt-6 flex justify-end gap-2">
      <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      <Button variant="danger" onClick={onConfirm}>{confirmLabel}</Button>
    </div>
  </Modal>
);

export const ToastNotification: React.FC<{
  notification: { id: string; title: string; message: string; level: 'info' | 'warning' | 'error' | 'success' } | undefined;
  onDismiss: (id: string) => void;
}> = ({ notification, onDismiss }) => (
  <AnimatePresence>
    {notification && (
      <motion.div
        key={notification.id}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none fixed bottom-4 right-4 z-50 w-80 border border-[#F4F0E8]/12 bg-[#202522] p-4 shadow-elevated"
        role="status"
      >
        <div
          className="mb-2 h-[2px] w-10"
          style={{
            backgroundColor:
              notification.level === 'error'
                ? '#B5544B'
                : notification.level === 'warning'
                ? '#C9A45C'
                : notification.level === 'success'
                ? '#718477'
                : '#C8794D',
          }}
        />
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[12px] font-semibold text-[#F4F0E8]">{notification.title}</div>
            <div className="mt-0.5 text-[11px] text-[#A6A398]">{notification.message}</div>
          </div>
          <button type="button" onClick={() => onDismiss(notification.id)} className="pointer-events-auto text-[#A6A398] hover:text-[#F4F0E8]" aria-label="Dismiss notification">
            <X className="h-4 w-4" />
          </button>
        </div>
      </motion.div>
    )}
  </AnimatePresence>
);
