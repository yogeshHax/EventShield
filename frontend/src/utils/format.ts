export const PALETTE = {
  primaryBg: '#171918',
  secondaryBg: '#202522',
  cardBg: '#262b28',
  elevated: '#2f3531',
  obsidian: '#171918',
  graphite: '#262b28',
  ivory: '#F4F0E8',
  muted: '#A6A398',
  orange: '#C8794D',
  teal: '#718477',
  steel: '#A6A398',
  warn: '#C9A45C',
  crit: '#B5544B',
  border: 'rgba(255,255,255,0.08)',
} as const;

export function stateColor(state?: string): string {
  switch ((state || 'operational').toLowerCase()) {
    case 'failed':
    case 'blocked':
    case 'critical':
    case 'hard':
      return PALETTE.crit;
    case 'degraded':
    case 'warning':
    case 'shortage':
    case 'moderate':
    case 'high':
      return PALETTE.warn;
    case 'recovery':
    case 'recovering':
      return PALETTE.orange;
    case 'standby':
      return PALETTE.muted;
    case 'operational':
    case 'recovered':
    case 'adequate':
    case 'low':
    case 'applied':
    case 'prepared':
    case 'resilient':
      return PALETTE.teal;
    default:
      return PALETTE.muted;
  }
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatNumber(value?: number | null, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0';
  return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(decimals);
}
