import { format, parseISO, isValid } from 'date-fns';

// ─── Number Formatters ────────────────────────────────────────────────────────

export function formatNumber(value: number, decimals = 0): string {
  if (!isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatCompact(value: number): string {
  if (!isFinite(value)) return '—';
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return formatNumber(value, 0);
}

export function formatCurrency(value: number, currency = 'USD'): string {
  if (!isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

// ─── Percentage Formatters ────────────────────────────────────────────────────

export function formatPercent(value: number, decimals = 1): string {
  if (!isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

export function formatPercentChange(value: number): string {
  if (!isFinite(value)) return '—';
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

// ─── Date Formatters ──────────────────────────────────────────────────────────

export function formatDate(dateStr: string, fmt = 'MMM d, yyyy'): string {
  try {
    const d = parseISO(dateStr);
    if (!isValid(d)) return dateStr;
    return format(d, fmt);
  } catch {
    return dateStr;
  }
}

export function formatDateShort(dateStr: string): string {
  return formatDate(dateStr, 'MMM yyyy');
}

export function formatDateAxis(dateStr: string): string {
  return formatDate(dateStr, 'MMM yy');
}

export function formatDateRange(start: string, end: string): string {
  return `${formatDate(start, 'MMM d, yyyy')} – ${formatDate(end, 'MMM d, yyyy')}`;
}

// ─── Metric Formatters ────────────────────────────────────────────────────────

export function formatMetric(value: number, metricName: string): string {
  if (!isFinite(value)) return '—';
  switch (metricName.toLowerCase()) {
    case 'mape':
    case 'smape':
      return formatPercent(value);
    case 'r2':
      return value.toFixed(3);
    case 'mae':
    case 'rmse':
      return formatCompact(value);
    default:
      return value.toFixed(3);
  }
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

// ─── Risk / Severity Color Helpers ───────────────────────────────────────────

export function getRiskColor(risk: string): string {
  switch (risk) {
    case 'critical': return 'text-red-400';
    case 'high': return 'text-red-400';
    case 'medium': return 'text-amber-400';
    case 'low': return 'text-emerald-400';
    default: return 'text-slate-400';
  }
}

export function getRiskBgColor(risk: string): string {
  switch (risk) {
    case 'critical': return 'bg-red-500/10 border-red-500/30';
    case 'high': return 'bg-red-500/10 border-red-500/30';
    case 'medium': return 'bg-amber-500/10 border-amber-500/30';
    case 'low': return 'bg-emerald-500/10 border-emerald-500/30';
    default: return 'bg-slate-500/10 border-slate-500/30';
  }
}

export function getSeverityColor(severity: string): string {
  switch (severity) {
    case 'critical': return 'text-red-400';
    case 'warning': return 'text-amber-400';
    case 'info': return 'text-blue-400';
    default: return 'text-slate-400';
  }
}

// ─── Model Color Map ──────────────────────────────────────────────────────────

export const MODEL_COLORS: Record<string, string> = {
  'SMA': '#94A3B8',
  'Holt-Winters': '#60A5FA',
  'ARIMA': '#818CF8',
  'SARIMA': '#A78BFA',
  'Prophet': '#34D399',
  'Random Forest': '#F59E0B',
  'XGBoost': '#EF4444',
  'LightGBM': '#F97316',
  'Ridge': '#06B6D4',
  'Lasso': '#0EA5E9',
};

export function getModelColor(model: string): string {
  return MODEL_COLORS[model] ?? '#64748B';
}

// ─── Feature Type Colors ──────────────────────────────────────────────────────

export const FEATURE_TYPE_COLORS: Record<string, string> = {
  temporal: '#3B82F6',
  lag: '#8B5CF6',
  rolling: '#10B981',
  cyclical: '#F59E0B',
  external: '#EF4444',
  interaction: '#06B6D4',
};

export function getFeatureTypeColor(type: string): string {
  return FEATURE_TYPE_COLORS[type] ?? '#64748B';
}
