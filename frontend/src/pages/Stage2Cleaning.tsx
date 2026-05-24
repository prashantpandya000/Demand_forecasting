import React, { useState, useMemo } from 'react';
import { useAppContext } from '../App';
import { analyzeData, applyCleaningFixes } from '../services/api';
import { WizardStep, CleaningSuggestion, IssueType } from '../types';
import LoadingSpinner from '../components/common/LoadingSpinner';
import SeverityBadge from '../components/common/SeverityBadge';
import StatCard from '../components/common/StatCard';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import {
  Sparkles,
  CheckCircle,
  XCircle,
  ChevronRight,
  CheckSquare,
  Square,
  AlertTriangle,
  Trash2,
  BarChart2,
  RefreshCw,
  Clock,
  FileText,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { formatNumber } from '../utils/formatters';

const ISSUE_ICONS: Record<IssueType, React.ElementType> = {
  missing_values: AlertTriangle,
  outlier: BarChart2,
  duplicate: RefreshCw,
  date_gap: Clock,
  negative_sales: XCircle,
  format_error: FileText,
  type_mismatch: AlertTriangle,
  zero_sales_streak: BarChart2,
};

const ISSUE_LABELS: Record<IssueType, string> = {
  missing_values: 'Missing Values',
  outlier: 'Outliers',
  duplicate: 'Duplicates',
  date_gap: 'Date Gaps',
  negative_sales: 'Negative Sales',
  format_error: 'Format Error',
  type_mismatch: 'Type Mismatch',
  zero_sales_streak: 'Zero-Sales Streak',
};

// Mock before/after data for demo
const generateBeforeAfterData = () => {
  const data = [];
  for (let i = 0; i < 24; i++) {
    const month = new Date(2023, i, 1);
    const base = 800 + Math.random() * 400;
    data.push({
      date: month.toISOString().slice(0, 7),
      before: i === 8 || i === 9 ? base * 4.5 : base, // outliers in original
      after: base + Math.sin(i * 0.5) * 100,
    });
  }
  return data;
};

export default function Stage2Cleaning() {
  const { state, dispatch, goToStep } = useAppContext();
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [suggestions, setSuggestions] = useState<CleaningSuggestion[]>([]);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [rejected, setRejected] = useState<Set<string>>(new Set());
  const [analyzed, setAnalyzed] = useState(false);
  const [applied, setApplied] = useState(false);

  const cleaningData = state.cleaningData;
  const beforeAfterData = useMemo(() => generateBeforeAfterData(), []);

  const handleAnalyze = async () => {
    if (!state.sessionId) {
      toast.error('No active session. Please upload data first.');
      return;
    }
    setLoading(true);
    try {
      const result = await analyzeData(state.sessionId);
      setSuggestions(result.suggestions);
      // Pre-check auto-applicable ones
      const autoIds = new Set(
        result.suggestions.filter((s) => s.auto_applicable).map((s) => s.id)
      );
      setAccepted(autoIds);
      setRejected(new Set());
      setAnalyzed(true);
      toast.success(`Found ${result.suggestions.length} data quality issues`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const toggleAccept = (id: string) => {
    setAccepted((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        setRejected((r) => { const rn = new Set(r); rn.delete(id); return rn; });
      }
      return next;
    });
  };

  const toggleReject = (id: string) => {
    setRejected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        setAccepted((a) => { const an = new Set(a); an.delete(id); return an; });
      }
      return next;
    });
  };

  const bulkAcceptAll = () => {
    setAccepted(new Set(suggestions.map((s) => s.id)));
    setRejected(new Set());
  };

  const handleApply = async () => {
    if (!state.sessionId) return;
    if (accepted.size === 0) {
      toast.error('No fixes selected to apply.');
      return;
    }
    setApplying(true);
    try {
      const result = await applyCleaningFixes(state.sessionId, Array.from(accepted));
      dispatch({ type: 'SET_CLEANING_DATA', payload: result });
      setApplied(true);
      toast.success(`Applied ${accepted.size} fixes. ${result.cleaned_stats.rows_removed} rows removed, ${result.cleaned_stats.values_imputed} values imputed.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to apply fixes');
    } finally {
      setApplying(false);
    }
  };

  const handleProceed = () => {
    dispatch({ type: 'SET_STEP', payload: WizardStep.FEATURES });
    goToStep(WizardStep.FEATURES);
  };

  const criticalCount = suggestions.filter((s) => s.severity === 'critical').length;
  const warningCount = suggestions.filter((s) => s.severity === 'warning').length;
  const infoCount = suggestions.filter((s) => s.severity === 'info').length;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">Clean & Validate Data</h1>
        <p className="text-slate-400 text-sm">
          Detect and fix data quality issues before training. Review each suggestion and approve fixes.
        </p>
      </div>

      {/* Analyze button */}
      {!analyzed && (
        <div className="card p-8 flex flex-col items-center gap-4">
          <div className="w-16 h-16 bg-primary-500/10 rounded-2xl flex items-center justify-center">
            <Sparkles className="w-8 h-8 text-primary-400" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-semibold text-white">Ready to Analyze</h2>
            <p className="text-sm text-slate-400 mt-1">
              Run automated data quality checks on your uploaded dataset
            </p>
          </div>
          <button onClick={handleAnalyze} disabled={loading} className="btn-primary px-8">
            {loading ? (
              <>
                <LoadingSpinner size="sm" inline />
                Analyzing…
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Analyze Data Quality
              </>
            )}
          </button>
        </div>
      )}

      {/* Results */}
      {analyzed && suggestions.length > 0 && (
        <div className="space-y-6 animate-slide-up">
          {/* Summary stats */}
          <div className="grid grid-cols-3 gap-4">
            <StatCard title="Critical Issues" value={criticalCount} color="red" />
            <StatCard title="Warnings" value={warningCount} color="amber" />
            <StatCard title="Info" value={infoCount} color="blue" />
          </div>

          {/* Before/after chart */}
          <div className="card p-5">
            <h3 className="text-sm font-semibold text-white mb-1">Before / After Preview</h3>
            <p className="text-xs text-slate-400 mb-4">Most-impacted SKU — sales after applying selected fixes</p>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={beforeAfterData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="date" tick={{ fill: '#64748B', fontSize: 10 }} axisLine={false} tickLine={false} interval={3} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} axisLine={false} tickLine={false} width={45} />
                <Tooltip
                  contentStyle={{ background: '#1E293B', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                  labelStyle={{ color: '#94A3B8' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#94A3B8' }} />
                <Line type="monotone" dataKey="before" stroke="#EF4444" strokeWidth={1.5} dot={false} name="Before" />
                <Line type="monotone" dataKey="after" stroke="#10B981" strokeWidth={2} dot={false} name="After" strokeDasharray="4 2" />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Bulk controls */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-400">
                {accepted.size} of {suggestions.length} fixes selected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={bulkAcceptAll} className="btn-ghost text-xs">
                <CheckSquare className="w-3.5 h-3.5" />
                Accept All
              </button>
              <button
                onClick={() => { setAccepted(new Set()); setRejected(new Set()); }}
                className="btn-ghost text-xs"
              >
                <Square className="w-3.5 h-3.5" />
                Clear All
              </button>
            </div>
          </div>

          {/* Suggestion cards */}
          <div className="space-y-3">
            {suggestions.map((s) => {
              const IssueIcon = ISSUE_ICONS[s.issue_type] ?? AlertTriangle;
              const isAccepted = accepted.has(s.id);
              const isRejected = rejected.has(s.id);

              return (
                <div
                  key={s.id}
                  className={clsx(
                    'card p-4 border transition-all duration-200',
                    isAccepted && 'border-emerald-500/40 bg-emerald-500/5',
                    isRejected && 'border-red-500/20 opacity-60',
                    !isAccepted && !isRejected && 'border-slate-700'
                  )}
                >
                  <div className="flex items-start gap-4">
                    <div className={clsx(
                      'w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0',
                      s.severity === 'critical' ? 'bg-red-500/15' :
                      s.severity === 'warning' ? 'bg-amber-500/15' : 'bg-blue-500/15'
                    )}>
                      <IssueIcon className={clsx(
                        'w-4.5 h-4.5',
                        s.severity === 'critical' ? 'text-red-400' :
                        s.severity === 'warning' ? 'text-amber-400' : 'text-blue-400'
                      )} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-sm font-medium text-white">
                          {ISSUE_LABELS[s.issue_type] ?? s.issue_type}
                        </span>
                        <SeverityBadge severity={s.severity} />
                        {s.auto_applicable && (
                          <span className="badge bg-primary-500/10 text-primary-400 border border-primary-500/20">
                            Auto-fixable
                          </span>
                        )}
                        <span className="text-xs text-slate-500 ml-auto">
                          {formatNumber(s.affected_rows)} rows affected
                        </span>
                      </div>
                      <p className="text-sm text-slate-300">{s.description}</p>
                      <p className="text-xs text-slate-500 mt-1">
                        <span className="text-slate-400">Suggested fix:</span> {s.suggested_fix}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => toggleAccept(s.id)}
                        className={clsx(
                          'p-2 rounded-lg border transition-all',
                          isAccepted
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                            : 'border-slate-600 text-slate-500 hover:border-emerald-500/50 hover:text-emerald-400'
                        )}
                        title="Accept fix"
                      >
                        <CheckCircle className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => toggleReject(s.id)}
                        className={clsx(
                          'p-2 rounded-lg border transition-all',
                          isRejected
                            ? 'bg-red-500/20 border-red-500/50 text-red-400'
                            : 'border-slate-600 text-slate-500 hover:border-red-500/50 hover:text-red-400'
                        )}
                        title="Reject fix"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Apply button */}
          {!applied && (
            <button
              onClick={handleApply}
              disabled={applying || accepted.size === 0}
              className="btn-primary w-full justify-center"
            >
              {applying ? (
                <>
                  <LoadingSpinner size="sm" inline />
                  Applying {accepted.size} Fixes…
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Apply {accepted.size} Selected Fix{accepted.size !== 1 ? 'es' : ''}
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* After apply: stats + audit log */}
      {applied && cleaningData && (
        <div className="space-y-6 animate-slide-up">
          <div className="flex items-center gap-2 text-emerald-400">
            <CheckCircle className="w-5 h-5" />
            <span className="font-semibold">Cleaning complete</span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              title="Rows Before"
              value={formatNumber(cleaningData.cleaned_stats.total_rows_before)}
              color="blue"
            />
            <StatCard
              title="Rows After"
              value={formatNumber(cleaningData.cleaned_stats.total_rows_after)}
              color="green"
            />
            <StatCard
              title="Values Imputed"
              value={formatNumber(cleaningData.cleaned_stats.values_imputed)}
              color="amber"
            />
            <StatCard
              title="Outliers Capped"
              value={formatNumber(cleaningData.cleaned_stats.outliers_capped)}
              color="purple"
            />
          </div>

          {/* Audit log */}
          {cleaningData.audit_log?.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-700 flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-400" />
                <span className="text-sm font-semibold text-white">Audit Log</span>
              </div>
              <div className="divide-y divide-slate-700/50 max-h-56 overflow-y-auto">
                {cleaningData.audit_log.map((entry, i) => (
                  <div key={i} className="px-5 py-2.5 flex items-start gap-3">
                    <Clock className="w-3.5 h-3.5 text-slate-500 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs text-slate-300 font-medium">{entry.operation}</span>
                        <span className="text-xs text-slate-500">{entry.rows_affected} rows</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">{entry.details}</p>
                    </div>
                    <span className="text-xs text-slate-600 flex-shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* No issues */}
      {analyzed && suggestions.length === 0 && (
        <div className="card p-8 flex flex-col items-center gap-3">
          <CheckCircle className="w-12 h-12 text-emerald-400" />
          <h3 className="text-lg font-semibold text-white">Data looks clean!</h3>
          <p className="text-sm text-slate-400">No significant data quality issues detected.</p>
        </div>
      )}

      {/* Proceed */}
      {analyzed && (
        <div className="flex justify-end pt-2">
          <button onClick={handleProceed} className="btn-primary">
            Proceed to Feature Engineering
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
