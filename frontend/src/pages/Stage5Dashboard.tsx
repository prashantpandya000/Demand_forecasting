import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAppContext } from '../App';
import {
  getForecast,
  getAllForecasts,
  getGapAnalysis,
  getUnderperformers,
  getRecommendations,
  getModelLeaderboard,
} from '../services/api';
import ForecastChart from '../components/charts/ForecastChart';
import DecompositionChart from '../components/charts/DecompositionChart';
import ModelDistributionChart from '../components/charts/ModelDistributionChart';
import SeverityBadge from '../components/common/SeverityBadge';
import StatCard from '../components/common/StatCard';
import LoadingSpinner from '../components/common/LoadingSpinner';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import {
  Search,
  Download,
  BarChart2,
  AlertTriangle,
  TrendingDown,
  Lightbulb,
  Cpu,
  CheckCircle,
  X,
  ChevronDown,
  RefreshCw,
  Filter,
  ExternalLink,
  Package,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LineChart,
  Line,
} from 'recharts';
import {
  formatNumber,
  formatPercent,
  formatCompact,
  getRiskBgColor,
  getRiskColor,
  getModelColor,
  getSeverityColor,
} from '../utils/formatters';
import type {
  ForecastData,
  AnalyticsGap,
  UnderperformerSKU,
  Recommendation,
  SKUResult,
} from '../types';

type DashboardTab = 'forecasts' | 'gaps' | 'underperformers' | 'recommendations' | 'models';

const TABS: { id: DashboardTab; label: string; icon: React.ElementType }[] = [
  { id: 'forecasts', label: 'Forecasts', icon: BarChart2 },
  { id: 'gaps', label: 'Gap Analysis', icon: AlertTriangle },
  { id: 'underperformers', label: 'Underperformers', icon: TrendingDown },
  { id: 'recommendations', label: 'Recommendations', icon: Lightbulb },
  { id: 'models', label: 'Model Insights', icon: Cpu },
];

// ─── Forecast Tab ─────────────────────────────────────────────────────────────

function ForecastTab({
  sessionId,
  skus,
  horizon,
}: {
  sessionId: string;
  skus: string[];
  horizon: number;
}) {
  const [selectedSku, setSelectedSku] = useState<string>('__all__');
  const [showDecomposition, setShowDecomposition] = useState(false);

  const { data: allData, isLoading: allLoading } = useQuery({
    queryKey: ['forecast-all', sessionId, horizon],
    queryFn: () => getAllForecasts(sessionId, horizon),
    enabled: selectedSku === '__all__',
  });

  const { data: skuData, isLoading: skuLoading } = useQuery({
    queryKey: ['forecast-sku', sessionId, selectedSku, horizon],
    queryFn: () => getForecast(selectedSku, sessionId, horizon),
    enabled: selectedSku !== '__all__' && !!selectedSku,
  });

  const isLoading = selectedSku === '__all__' ? allLoading : skuLoading;
  const forecastData: ForecastData | null = selectedSku === '__all__'
    ? (allData?.forecasts?.[0] ?? null)
    : (skuData ?? null);

  const handleExportCSV = () => {
    if (!forecastData) return;
    const rows = forecastData.forecast_data.map((p) =>
      [p.date, p.actual ?? '', p.fitted ?? '', p.forecast ?? ''].join(',')
    );
    const csv = ['date,actual,fitted,forecast', ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forecast_${selectedSku}_${horizon}m.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV exported');
  };

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex-1 min-w-48">
          <select
            value={selectedSku}
            onChange={(e) => setSelectedSku(e.target.value)}
            className="select text-sm"
          >
            <option value="__all__">All SKUs (aggregated)</option>
            {skus.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowDecomposition((v) => !v)}
            className={clsx('btn-ghost text-xs', showDecomposition && 'text-primary-400')}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            Decomposition
          </button>
          <button onClick={handleExportCSV} className="btn-ghost text-xs" disabled={!forecastData}>
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Chart */}
      <div className="card p-5">
        {isLoading ? (
          <LoadingSpinner message="Loading forecast data…" />
        ) : forecastData ? (
          <>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {selectedSku === '__all__' ? 'Aggregated Forecast' : `SKU: ${selectedSku}`}
                </h3>
                {forecastData.model_used && (
                  <p className="text-xs text-slate-400 mt-0.5">
                    Best model: <span style={{ color: getModelColor(forecastData.model_used) }}>{forecastData.model_used}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="w-4 h-0.5 bg-blue-400 inline-block" />
                  Actual
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-4 h-0.5 bg-amber-400 border-dashed inline-block" />
                  Fitted
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-4 h-0.5 bg-emerald-400 inline-block" />
                  Forecast
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-4 h-3 bg-emerald-500/15 inline-block rounded" />
                  CI
                </span>
              </div>
            </div>
            <ForecastChart data={forecastData} height={360} />

            {/* Metrics row */}
            {forecastData.metrics && (
              <div className="grid grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-700">
                {[
                  { label: 'MAE', value: formatCompact(forecastData.metrics.mae) },
                  { label: 'RMSE', value: formatCompact(forecastData.metrics.rmse) },
                  { label: 'MAPE', value: formatPercent(forecastData.metrics.mape) },
                  { label: 'R²', value: forecastData.metrics.r2.toFixed(3) },
                ].map(({ label, value }) => (
                  <div key={label} className="text-center">
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="text-sm font-bold text-white mt-0.5">{value}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center gap-3 py-12 text-slate-500">
            <BarChart2 className="w-10 h-10 opacity-30" />
            <p className="text-sm">Select a SKU to view its forecast</p>
          </div>
        )}
      </div>

      {/* Decomposition */}
      {showDecomposition && forecastData?.components && (
        <div className="card p-5 animate-slide-up">
          <h3 className="text-sm font-semibold text-white mb-4">Forecast Decomposition</h3>
          <DecompositionChart components={forecastData.components} />
        </div>
      )}
    </div>
  );
}

// ─── Gap Analysis Tab ─────────────────────────────────────────────────────────

function GapAnalysisTab({ sessionId }: { sessionId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['gaps', sessionId],
    queryFn: () => getGapAnalysis(sessionId),
  });

  const gaps = data?.gaps ?? [];
  const top10 = gaps.slice(0, 10);

  if (isLoading) return <LoadingSpinner message="Loading gap analysis…" />;
  if (error) return <ErrorState message="Failed to load gap analysis" />;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          title="Total Gaps Identified"
          value={gaps.length}
          color="amber"
        />
        <StatCard
          title="Critical Risk SKUs"
          value={gaps.filter((g) => g.risk_level === 'critical').length}
          color="red"
        />
        <StatCard
          title="Avg Gap %"
          value={formatPercent(gaps.reduce((s, g) => s + g.gap_pct, 0) / (gaps.length || 1))}
          color="amber"
        />
        <StatCard
          title="High Risk SKUs"
          value={gaps.filter((g) => g.risk_level === 'high').length}
          color="purple"
        />
      </div>

      {/* Bar chart */}
      <div className="card p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Top 10 SKUs by Supply Gap</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={top10} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
            <XAxis type="number" tickFormatter={(v) => `${v}%`} tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="sku_id" width={90} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{ background: '#1E293B', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
              formatter={(val: number) => [`${val.toFixed(1)}%`, 'Gap']}
              labelStyle={{ color: '#94A3B8' }}
            />
            <Bar dataKey="gap_pct" radius={[0, 4, 4, 0]}>
              {top10.map((g) => (
                <Cell
                  key={g.sku_id}
                  fill={g.risk_level === 'critical' ? '#EF4444' : g.risk_level === 'high' ? '#F97316' : g.risk_level === 'medium' ? '#F59E0B' : '#10B981'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-700">
          <h3 className="text-sm font-semibold text-white">Gap Analysis Details</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700 bg-slate-800/50">
                {['SKU ID', 'Category', 'Forecast Demand', 'Fulfillment Rate', 'Gap %', 'Risk', 'Action'].map((h) => (
                  <th key={h} className="text-left px-5 py-2.5 text-xs text-slate-400 font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/30">
              {gaps.map((gap) => (
                <tr key={gap.sku_id} className="hover:bg-slate-800/20 transition-colors">
                  <td className="px-5 py-2.5 font-mono text-xs text-slate-200">{gap.sku_id}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-400">{gap.category ?? '—'}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-300 font-mono">{formatCompact(gap.forecast_demand)}</td>
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className={clsx(
                            'h-full rounded-full',
                            gap.historical_fulfillment_rate >= 90 ? 'bg-emerald-500' :
                            gap.historical_fulfillment_rate >= 70 ? 'bg-amber-500' : 'bg-red-500'
                          )}
                          style={{ width: `${gap.historical_fulfillment_rate}%` }}
                        />
                      </div>
                      <span className="text-xs text-slate-400">{formatPercent(gap.historical_fulfillment_rate)}</span>
                    </div>
                  </td>
                  <td className={clsx('px-5 py-2.5 text-xs font-bold font-mono', getRiskColor(gap.risk_level))}>
                    {formatPercent(gap.gap_pct)}
                  </td>
                  <td className="px-5 py-2.5">
                    <span className={clsx('badge border capitalize', getRiskBgColor(gap.risk_level))}>
                      {gap.risk_level}
                    </span>
                  </td>
                  <td className="px-5 py-2.5 text-xs text-slate-400 max-w-48 truncate" title={gap.recommended_action}>
                    {gap.recommended_action}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Underperformers Tab ──────────────────────────────────────────────────────

function UnderperformersTab({ sessionId }: { sessionId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['underperformers', sessionId],
    queryFn: () => getUnderperformers(sessionId),
  });

  const skus = data?.underperformers ?? [];

  if (isLoading) return <LoadingSpinner message="Loading underperformers…" />;
  if (error) return <ErrorState message="Failed to load underperformers" />;

  if (skus.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-slate-500">
        <CheckCircle className="w-12 h-12 text-emerald-400 opacity-60" />
        <p className="text-base font-medium text-slate-300">No underperformers detected</p>
        <p className="text-sm">All SKUs are performing within acceptable thresholds.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {skus.map((sku) => (
          <UnderperformerCard key={sku.sku_id} sku={sku} />
        ))}
      </div>
    </div>
  );
}

function UnderperformerCard({ sku }: { sku: UnderperformerSKU }) {
  const isDecline = sku.decline_pct_6m < 0;

  return (
    <div className="card p-4 border border-red-500/20 hover:border-red-500/40 transition-colors">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-sm font-medium text-white font-mono">{sku.sku_id}</p>
          {sku.sku_name && <p className="text-xs text-slate-400 mt-0.5">{sku.sku_name}</p>}
          {sku.category && (
            <span className="badge bg-slate-700 text-slate-300 mt-1">{sku.category}</span>
          )}
        </div>
        <span className="text-lg font-bold text-red-400">
          {isDecline ? '' : '+'}{sku.decline_pct_6m.toFixed(1)}%
        </span>
      </div>

      {/* Sparkline */}
      {sku.sparkline?.length > 0 && (
        <div className="h-16 mb-3">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sku.sparkline}>
              <Line
                type="monotone"
                dataKey="value"
                stroke="#EF4444"
                strokeWidth={1.5}
                dot={false}
              />
              <Tooltip
                contentStyle={{ background: '#1E293B', border: '1px solid #334155', borderRadius: '6px', fontSize: '11px', padding: '4px 8px' }}
                formatter={(v: number) => [formatCompact(v), 'Sales']}
                labelStyle={{ color: '#64748B' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="space-y-1.5">
        <p className="text-xs text-slate-400">
          <span className="text-slate-500">Root cause: </span>
          {sku.root_cause ?? 'Unknown'}
        </p>
        <p className="text-xs text-amber-400 font-medium">{sku.recommended_action}</p>
        {sku.last_sale_date && (
          <p className="text-xs text-slate-500">Last sale: {sku.last_sale_date}</p>
        )}
      </div>
    </div>
  );
}

// ─── Recommendations Tab ──────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<string, string> = {
  inventory: 'Inventory',
  forecast_quality: 'Forecast Quality',
  data_quality: 'Data Quality',
  trend: 'Trend',
  seasonality: 'Seasonality',
  demand_planning: 'Demand Planning',
};

function RecommendationsTab({ sessionId }: { sessionId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['recommendations', sessionId],
    queryFn: () => getRecommendations(sessionId),
  });

  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [actioned, setActioned] = useState<Set<string>>(new Set());

  const recs = (data?.recommendations ?? []).filter((r) => !dismissed.has(r.id));

  if (isLoading) return <LoadingSpinner message="Loading recommendations…" />;
  if (error) return <ErrorState message="Failed to load recommendations" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">
          {recs.length} recommendation{recs.length !== 1 ? 's' : ''} •{' '}
          {actioned.size} actioned
        </p>
        <button
          onClick={() => setDismissed(new Set(recs.map((r) => r.id)))}
          className="btn-ghost text-xs"
        >
          Dismiss All
        </button>
      </div>

      {recs.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-12 text-slate-500">
          <CheckCircle className="w-10 h-10 text-emerald-400 opacity-60" />
          <p className="text-sm">No active recommendations</p>
        </div>
      )}

      <div className="space-y-3">
        {recs.map((rec) => {
          const isActioned = actioned.has(rec.id);
          return (
            <div
              key={rec.id}
              className={clsx(
                'card p-4 border transition-all',
                isActioned && 'opacity-50 border-emerald-500/20',
                !isActioned && rec.severity === 'critical' && 'border-red-500/30',
                !isActioned && rec.severity === 'warning' && 'border-amber-500/20',
                !isActioned && rec.severity === 'info' && 'border-blue-500/20',
              )}
            >
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <SeverityBadge severity={rec.severity} />
                    <span className="badge bg-slate-700/50 text-slate-400 border border-slate-600/50">
                      {CATEGORY_LABELS[rec.category] ?? rec.category}
                    </span>
                    {rec.sku_id && (
                      <span className="badge bg-primary-500/10 text-primary-400 border border-primary-500/20 font-mono">
                        {rec.sku_id}
                      </span>
                    )}
                    {isActioned && (
                      <span className="badge bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <CheckCircle className="w-3 h-3" /> Actioned
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-200">{rec.text}</p>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {!isActioned && (
                    <button
                      onClick={() => setActioned((prev) => new Set([...prev, rec.id]))}
                      className="p-1.5 rounded-lg border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                      title="Mark as actioned"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => setDismissed((prev) => new Set([...prev, rec.id]))}
                    className="p-1.5 rounded-lg border border-slate-600 text-slate-500 hover:border-red-500/30 hover:text-red-400 transition-colors"
                    title="Dismiss"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Model Insights Tab ───────────────────────────────────────────────────────

function ModelInsightsTab({ sessionId }: { sessionId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['leaderboard', sessionId],
    queryFn: () => getModelLeaderboard(sessionId),
  });

  const [selectedSkuForFeatures, setSelectedSkuForFeatures] = useState<string>('');
  const [search, setSearch] = useState('');

  const filteredSkus = useMemo(() => {
    if (!data?.sku_results) return [];
    return data.sku_results.filter((s) =>
      s.sku_id.toLowerCase().includes(search.toLowerCase())
    );
  }, [data, search]);

  if (isLoading) return <LoadingSpinner message="Loading model insights…" />;
  if (error) return <ErrorState message="Failed to load model leaderboard" />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Distribution + summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-3">Model Distribution</h3>
          <ModelDistributionChart data={data.model_distribution} height={220} />
        </div>
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Average Performance</h3>
          <div className="space-y-3">
            {[
              { label: 'Mean Absolute Error', value: formatCompact(data.avg_metrics.mae), color: 'text-blue-400' },
              { label: 'Root Mean Squared Error', value: formatCompact(data.avg_metrics.rmse), color: 'text-purple-400' },
              { label: 'MAPE', value: formatPercent(data.avg_metrics.mape), color: 'text-amber-400' },
              { label: 'R² Score', value: data.avg_metrics.r2.toFixed(4), color: 'text-emerald-400' },
            ].map(({ label, value, color }) => (
              <div key={label} className="flex items-center justify-between py-2 border-b border-slate-700/50 last:border-0">
                <span className="text-sm text-slate-400">{label}</span>
                <span className={clsx('text-sm font-bold font-mono', color)}>{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Per-SKU results table */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-700 flex items-center gap-3">
          <h3 className="text-sm font-semibold text-white">Per-SKU Model Selection</h3>
          <div className="relative ml-auto">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU…"
              className="input pl-8 py-1.5 text-xs w-40"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700 bg-slate-800/50">
                {['SKU ID', 'Best Model', 'MAE', 'RMSE', 'MAPE', 'R²', 'Time'].map((h) => (
                  <th key={h} className="text-left px-5 py-2.5 text-xs text-slate-400 font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/30">
              {filteredSkus.slice(0, 50).map((sku) => (
                <tr key={sku.sku_id} className="hover:bg-slate-800/20 transition-colors">
                  <td className="px-5 py-2.5 font-mono text-xs text-slate-200">{sku.sku_id}</td>
                  <td className="px-5 py-2.5">
                    <span
                      className="badge border text-xs"
                      style={{
                        background: `${getModelColor(sku.best_model)}15`,
                        color: getModelColor(sku.best_model),
                        borderColor: `${getModelColor(sku.best_model)}40`,
                      }}
                    >
                      {sku.best_model}
                    </span>
                  </td>
                  <td className="px-5 py-2.5 text-xs font-mono text-slate-300">{formatCompact(sku.metrics.mae)}</td>
                  <td className="px-5 py-2.5 text-xs font-mono text-slate-300">{formatCompact(sku.metrics.rmse)}</td>
                  <td className="px-5 py-2.5 text-xs font-mono text-slate-300">{formatPercent(sku.metrics.mape)}</td>
                  <td className="px-5 py-2.5 text-xs font-mono text-slate-300">{sku.metrics.r2.toFixed(3)}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-500">{sku.training_time_ms}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredSkus.length > 50 && (
            <div className="px-5 py-3 text-xs text-slate-500 text-center border-t border-slate-700">
              Showing 50 of {filteredSkus.length} SKUs
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Shared Error State ───────────────────────────────────────────────────────

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-slate-500">
      <AlertTriangle className="w-10 h-10 text-amber-400 opacity-60" />
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  );
}

// ─── Main Stage 5 Component ───────────────────────────────────────────────────

export default function Stage5Dashboard() {
  const { state } = useAppContext();
  const [activeTab, setActiveTab] = useState<DashboardTab>('forecasts');
  const [skuSearch, setSkuSearch] = useState('');
  const [selectedSku, setSelectedSku] = useState<string | null>(null);
  const [horizon, setHorizon] = useState(3);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const sessionId = state.sessionId ?? '';
  const trainingData = state.trainingData;

  const allSkus = useMemo(
    () => (trainingData?.sku_results ?? []).map((s) => s.sku_id),
    [trainingData]
  );

  const filteredSkus = useMemo(
    () => allSkus.filter((s) => s.toLowerCase().includes(skuSearch.toLowerCase())),
    [allSkus, skuSearch]
  );

  if (!sessionId) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-slate-500">
        <Package className="w-16 h-16 opacity-20" />
        <h2 className="text-xl font-semibold text-slate-300">No Active Session</h2>
        <p className="text-sm text-center max-w-sm">
          Complete the upload, cleaning, feature engineering, and training steps to access the dashboard.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-120px)] overflow-hidden animate-fade-in">
      {/* Left sidebar */}
      <aside
        className={clsx(
          'flex-shrink-0 border-r border-slate-700 bg-dark-card flex flex-col transition-all duration-200',
          sidebarOpen ? 'w-56' : 'w-12'
        )}
      >
        <div className="p-3 border-b border-slate-700 flex items-center justify-between">
          {sidebarOpen && (
            <span className="text-xs font-medium text-slate-400">SKUs ({allSkus.length})</span>
          )}
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-1 rounded text-slate-500 hover:text-white hover:bg-slate-700/50 transition-colors ml-auto"
          >
            <Filter className="w-3.5 h-3.5" />
          </button>
        </div>

        {sidebarOpen && (
          <>
            <div className="p-2">
              <div className="relative">
                <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="Search SKUs…"
                  className="input pl-6 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-700/30">
              {filteredSkus.map((sku) => {
                const skuResult = trainingData?.sku_results.find((s) => s.sku_id === sku);
                const quality = skuResult
                  ? skuResult.metrics.mape < 10 ? 'high' : skuResult.metrics.mape < 20 ? 'medium' : 'low'
                  : 'medium';

                return (
                  <button
                    key={sku}
                    onClick={() => setSelectedSku(sku)}
                    className={clsx(
                      'w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-slate-700/30 transition-colors',
                      selectedSku === sku && 'bg-primary-500/10'
                    )}
                  >
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{
                        background: quality === 'high' ? '#10B981' : quality === 'medium' ? '#F59E0B' : '#EF4444',
                      }}
                    />
                    <span className="text-xs font-mono text-slate-200 truncate">{sku}</span>
                  </button>
                );
              })}
              {filteredSkus.length === 0 && (
                <div className="px-3 py-4 text-xs text-slate-500 text-center">No SKUs found</div>
              )}
            </div>
          </>
        )}
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Tab bar */}
        <div className="flex-shrink-0 border-b border-slate-700 px-5 flex items-center gap-1 overflow-x-auto">
          <div className="flex items-center gap-1 py-2">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={clsx(
                  'tab flex items-center gap-1.5 whitespace-nowrap',
                  activeTab === id && 'tab-active'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-2 py-2 flex-shrink-0">
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="select text-xs py-1.5 w-28"
            >
              <option value={1}>1 Month</option>
              <option value={3}>3 Months</option>
              <option value={6}>6 Months</option>
              <option value={12}>12 Months</option>
            </select>
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'forecasts' && (
            <ForecastTab
              sessionId={sessionId}
              skus={allSkus}
              horizon={horizon}
            />
          )}
          {activeTab === 'gaps' && <GapAnalysisTab sessionId={sessionId} />}
          {activeTab === 'underperformers' && <UnderperformersTab sessionId={sessionId} />}
          {activeTab === 'recommendations' && <RecommendationsTab sessionId={sessionId} />}
          {activeTab === 'models' && <ModelInsightsTab sessionId={sessionId} />}
        </div>
      </div>
    </div>
  );
}
