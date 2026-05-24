import React, { useState } from 'react';
import { useAppContext } from '../App';
import { generateFeatures } from '../services/api';
import { WizardStep, FeatureInfo } from '../types';
import LoadingSpinner from '../components/common/LoadingSpinner';
import StatCard from '../components/common/StatCard';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import {
  Cpu,
  ChevronRight,
  Clock,
  TrendingUp,
  RotateCcw,
  Zap,
  Globe,
  Link2,
  BarChart2,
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
} from 'recharts';
import { formatNumber, formatPercent, getFeatureTypeColor, FEATURE_TYPE_COLORS } from '../utils/formatters';

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  temporal: Clock,
  lag: TrendingUp,
  rolling: RotateCcw,
  cyclical: Zap,
  external: Globe,
  interaction: Link2,
};

const CATEGORY_LABELS: Record<string, string> = {
  temporal: 'Temporal Features',
  lag: 'Lag Features',
  rolling: 'Rolling Statistics',
  cyclical: 'Cyclical Encodings',
  external: 'External Features',
  interaction: 'Interaction Terms',
};

export default function Stage3Features() {
  const { state, dispatch, goToStep } = useAppContext();
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);

  const featuresData = state.featuresData;

  const handleGenerate = async () => {
    if (!state.sessionId) {
      toast.error('No active session.');
      return;
    }
    setLoading(true);
    try {
      const result = await generateFeatures(state.sessionId);
      dispatch({ type: 'SET_FEATURES_DATA', payload: result });
      setGenerated(true);
      const total = result.features.length;
      toast.success(`Generated ${total} features across ${Object.keys(result.sample_stats).length} categories`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Feature generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleProceed = () => {
    dispatch({ type: 'SET_STEP', payload: WizardStep.TRAIN });
    goToStep(WizardStep.TRAIN);
  };

  const topImportanceFeatures = (featuresData?.features ?? [])
    .filter((f) => f.importance !== undefined)
    .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))
    .slice(0, 15);

  const totalFeatures = featuresData?.features.length ?? 0;
  const stats = featuresData?.sample_stats;

  // Build correlation grid data (top 10 features)
  const correlationFeatures = (featuresData?.features ?? []).slice(0, 10).map((f) => f.name);
  const correlationMatrix = featuresData?.correlation_matrix ?? {};

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">Feature Engineering</h1>
        <p className="text-slate-400 text-sm">
          Auto-generate predictive features from your cleaned sales data. Temporal patterns, lags, rolling statistics, and more.
        </p>
      </div>

      {/* Generate button */}
      {!generated && (
        <div className="card p-8 flex flex-col items-center gap-4">
          <div className="w-16 h-16 bg-primary-500/10 rounded-2xl flex items-center justify-center">
            <Cpu className="w-8 h-8 text-primary-400" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-semibold text-white">Feature Engineering Pipeline</h2>
            <p className="text-sm text-slate-400 mt-1">
              Creates temporal, lag, rolling, cyclical, and external features automatically
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            {['Lag Features', 'Rolling Stats', 'Seasonality', 'Holiday Flags', 'Trend Indicators', 'Interactions'].map((f) => (
              <div key={f} className="bg-slate-800 rounded-lg px-3 py-2 border border-slate-700">
                <span className="text-xs text-slate-300">{f}</span>
              </div>
            ))}
          </div>
          <button onClick={handleGenerate} disabled={loading} className="btn-primary px-8">
            {loading ? (
              <>
                <LoadingSpinner size="sm" inline />
                Generating Features…
              </>
            ) : (
              <>
                <Cpu className="w-4 h-4" />
                Generate Features
              </>
            )}
          </button>
        </div>
      )}

      {/* Results */}
      {generated && featuresData && (
        <div className="space-y-6 animate-slide-up">
          {/* Summary stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Total Features" value={formatNumber(totalFeatures)} color="blue" />
            <StatCard title="Temporal" value={stats?.temporal ?? 0} color="purple" />
            <StatCard title="Lag Features" value={stats?.lag ?? 0} color="amber" />
            <StatCard title="Rolling Stats" value={stats?.rolling ?? 0} color="green" />
          </div>

          {/* Category breakdown */}
          <div className="card p-5">
            <h3 className="text-sm font-semibold text-white mb-4">Feature Categories</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
                const count = stats?.[key as keyof typeof stats] ?? 0;
                const Icon = CATEGORY_ICONS[key] ?? BarChart2;
                const color = getFeatureTypeColor(key);
                return (
                  <div key={key} className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{ background: `${color}20` }}
                    >
                      <Icon className="w-4.5 h-4.5" style={{ color }} />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">{label}</p>
                      <p className="text-lg font-bold" style={{ color }}>{count}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Feature importance */}
          {topImportanceFeatures.length > 0 && (
            <div className="card p-5">
              <h3 className="text-sm font-semibold text-white mb-1">Feature Importance (Top 15)</h3>
              <p className="text-xs text-slate-400 mb-4">Based on preliminary importance from gradient boosting</p>
              <ResponsiveContainer width="100%" height={340}>
                <BarChart
                  data={topImportanceFeatures}
                  layout="vertical"
                  margin={{ top: 0, right: 20, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={150}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{ background: '#1E293B', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px' }}
                    formatter={(val: number) => [val.toFixed(4), 'Importance']}
                    labelStyle={{ color: '#94A3B8' }}
                  />
                  <Bar dataKey="importance" radius={[0, 4, 4, 0]}>
                    {topImportanceFeatures.map((entry) => (
                      <Cell key={entry.name} fill={getFeatureTypeColor(entry.type)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Correlation heatmap (simple grid) */}
          {correlationFeatures.length > 0 && Object.keys(correlationMatrix).length > 0 && (
            <div className="card p-5">
              <h3 className="text-sm font-semibold text-white mb-1">Correlation Matrix</h3>
              <p className="text-xs text-slate-400 mb-4">Top 10 features — color intensity = correlation strength</p>
              <div className="overflow-x-auto">
                <div
                  className="grid"
                  style={{
                    gridTemplateColumns: `80px repeat(${correlationFeatures.length}, 1fr)`,
                    minWidth: '600px',
                  }}
                >
                  {/* Header row */}
                  <div className="text-xs text-slate-500 p-1" />
                  {correlationFeatures.map((f) => (
                    <div
                      key={f}
                      className="text-xs text-slate-400 p-1 text-center overflow-hidden"
                      title={f}
                      style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', maxHeight: 80, fontSize: 10 }}
                    >
                      {f.length > 12 ? f.slice(0, 12) + '…' : f}
                    </div>
                  ))}

                  {/* Data rows */}
                  {correlationFeatures.map((rowF) => (
                    <React.Fragment key={rowF}>
                      <div
                        className="text-xs text-slate-400 p-1 flex items-center"
                        style={{ fontSize: 10 }}
                        title={rowF}
                      >
                        {rowF.length > 10 ? rowF.slice(0, 10) + '…' : rowF}
                      </div>
                      {correlationFeatures.map((colF) => {
                        const val = correlationMatrix[rowF]?.[colF] ?? 0;
                        const abs = Math.abs(val);
                        const isPos = val >= 0;
                        return (
                          <div
                            key={colF}
                            className="aspect-square rounded-sm m-0.5 flex items-center justify-center text-xs cursor-default transition-transform hover:scale-110"
                            style={{
                              background: isPos
                                ? `rgba(59,130,246,${abs * 0.8})`
                                : `rgba(239,68,68,${abs * 0.8})`,
                            }}
                            title={`${rowF} × ${colF}: ${val.toFixed(3)}`}
                          >
                            {abs > 0.3 && (
                              <span className="text-white font-mono" style={{ fontSize: 9 }}>
                                {val.toFixed(1)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
                <div className="flex items-center gap-4 mt-3 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <div className="w-4 h-4 rounded-sm bg-blue-500/70" />
                    <span>Positive correlation</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-4 h-4 rounded-sm bg-red-500/70" />
                    <span>Negative correlation</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Summary stats table */}
          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-700">
              <h3 className="text-sm font-semibold text-white">Feature Statistics</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-700 bg-slate-800/50">
                    <th className="text-left px-5 py-2.5 text-xs text-slate-400 font-medium">Feature</th>
                    <th className="text-left px-5 py-2.5 text-xs text-slate-400 font-medium">Type</th>
                    <th className="text-right px-5 py-2.5 text-xs text-slate-400 font-medium">Mean</th>
                    <th className="text-right px-5 py-2.5 text-xs text-slate-400 font-medium">Std</th>
                    <th className="text-right px-5 py-2.5 text-xs text-slate-400 font-medium">Null %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/30">
                  {featuresData.features.slice(0, 25).map((f) => (
                    <tr key={f.name} className="hover:bg-slate-800/20 transition-colors">
                      <td className="px-5 py-2 font-mono text-xs text-slate-200">{f.name}</td>
                      <td className="px-5 py-2">
                        <span
                          className="badge border text-xs"
                          style={{
                            background: `${getFeatureTypeColor(f.type)}15`,
                            color: getFeatureTypeColor(f.type),
                            borderColor: `${getFeatureTypeColor(f.type)}40`,
                          }}
                        >
                          {f.type}
                        </span>
                      </td>
                      <td className="px-5 py-2 text-right text-xs text-slate-300 font-mono">
                        {f.mean.toFixed(3)}
                      </td>
                      <td className="px-5 py-2 text-right text-xs text-slate-300 font-mono">
                        {f.std.toFixed(3)}
                      </td>
                      <td className="px-5 py-2 text-right">
                        <span
                          className={clsx(
                            'text-xs font-medium',
                            f.null_pct > 10 ? 'text-red-400' :
                            f.null_pct > 2 ? 'text-amber-400' : 'text-emerald-400'
                          )}
                        >
                          {formatPercent(f.null_pct)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Proceed */}
          <div className="flex justify-end pt-2">
            <button onClick={handleProceed} className="btn-primary">
              Proceed to Training
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
