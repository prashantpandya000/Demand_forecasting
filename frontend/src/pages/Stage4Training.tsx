import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useAppContext } from '../App';
import { startTrainingPost, TrainingConfig } from '../services/api';
import { WizardStep, TrainingProgressEvent, TrainingResult } from '../types';
import LoadingSpinner from '../components/common/LoadingSpinner';
import StatCard from '../components/common/StatCard';
import ModelDistributionChart from '../components/charts/ModelDistributionChart';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import {
  Play,
  Square,
  ChevronRight,
  CheckCircle,
  AlertCircle,
  Activity,
  Trophy,
  TrendingDown,
  BarChart2,
  Cpu,
} from 'lucide-react';
import { formatNumber, formatPercent, formatMetric, formatDuration, getModelColor } from '../utils/formatters';

const AVAILABLE_MODELS = [
  { id: 'SMA', label: 'SMA', group: 'statistical', description: 'Simple Moving Average' },
  { id: 'Holt-Winters', label: 'Holt-Winters', group: 'statistical', description: 'Exponential smoothing with trend & seasonality' },
  { id: 'ARIMA', label: 'ARIMA', group: 'statistical', description: 'AutoRegressive Integrated Moving Average' },
  { id: 'SARIMA', label: 'SARIMA', group: 'statistical', description: 'Seasonal ARIMA' },
  { id: 'Prophet', label: 'Prophet', group: 'ml', description: 'Facebook Prophet — additive model' },
  { id: 'Random Forest', label: 'Random Forest', group: 'ml', description: 'Ensemble of decision trees' },
  { id: 'XGBoost', label: 'XGBoost', group: 'ml', description: 'Gradient boosted trees' },
  { id: 'LightGBM', label: 'LightGBM', group: 'ml', description: 'Light gradient boosting machine' },
  { id: 'Ridge', label: 'Ridge', group: 'ml', description: 'Ridge regression with L2 regularization' },
  { id: 'Lasso', label: 'Lasso', group: 'ml', description: 'Lasso regression with L1 regularization' },
];

const HORIZON_OPTIONS = [
  { value: 1, label: '1 Month' },
  { value: 3, label: '3 Months' },
  { value: 6, label: '6 Months' },
  { value: 12, label: '12 Months' },
];

const METRIC_OPTIONS = [
  { value: 'RMSE', label: 'RMSE — Root Mean Squared Error' },
  { value: 'MAE', label: 'MAE — Mean Absolute Error' },
  { value: 'MAPE', label: 'MAPE — Mean Absolute Percentage Error' },
];

interface SKUStatusEntry {
  skuId: string;
  model: string;
  status: 'training' | 'done' | 'error';
  metricValue?: number;
}

export default function Stage4Training() {
  const { state, dispatch, goToStep } = useAppContext();
  const [horizon, setHorizon] = useState(3);
  const [metric, setMetric] = useState('RMSE');
  const [selectedModels, setSelectedModels] = useState<Set<string>>(
    new Set(['Holt-Winters', 'Prophet', 'XGBoost', 'LightGBM'])
  );
  const [isTraining, setIsTraining] = useState(false);
  const [progress, setProgress] = useState(0);
  const [log, setLog] = useState<TrainingProgressEvent[]>([]);
  const [skuStatuses, setSkuStatuses] = useState<Record<string, SKUStatusEntry>>({});
  const [trainingResult, setTrainingResult] = useState<TrainingResult | null>(null);
  const [trainingComplete, setTrainingComplete] = useState(false);

  const logRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  // Auto-scroll log
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [log]);

  const toggleModel = (id: string) => {
    setSelectedModels((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size <= 1) return prev; // keep at least 1
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleEvent = useCallback((event: TrainingProgressEvent) => {
    setLog((prev) => [...prev.slice(-299), event]);

    if (event.type === 'progress' && event.progress !== undefined) {
      setProgress(event.progress);
    }

    if (event.type === 'sku_start' && event.sku_id) {
      setSkuStatuses((prev) => ({
        ...prev,
        [event.sku_id!]: {
          skuId: event.sku_id!,
          model: event.model ?? '…',
          status: 'training',
        },
      }));
    }

    if (event.type === 'model_start' && event.sku_id) {
      setSkuStatuses((prev) => ({
        ...prev,
        [event.sku_id!]: {
          ...prev[event.sku_id!],
          model: event.model ?? '…',
          status: 'training',
        },
      }));
    }

    if (event.type === 'sku_done' && event.sku_id) {
      setSkuStatuses((prev) => ({
        ...prev,
        [event.sku_id!]: {
          ...prev[event.sku_id!],
          model: event.model ?? prev[event.sku_id!]?.model,
          status: 'done',
          metricValue: event.metric_value,
        },
      }));
    }

    if (event.type === 'complete') {
      if (event.result) {
        setTrainingResult(event.result);
        dispatch({ type: 'SET_TRAINING_DATA', payload: event.result });
      }
      setTrainingComplete(true);
      setIsTraining(false);
      setProgress(100);
      toast.success('Training complete!');
    }
  }, [dispatch]);

  const handleStart = async () => {
    if (!state.sessionId) {
      toast.error('No active session.');
      return;
    }
    if (selectedModels.size === 0) {
      toast.error('Select at least one model.');
      return;
    }

    const config: TrainingConfig = {
      session_id: state.sessionId,
      horizon,
      metric,
      models: Array.from(selectedModels),
    };

    setIsTraining(true);
    setProgress(0);
    setLog([]);
    setSkuStatuses({});
    setTrainingResult(null);
    setTrainingComplete(false);

    try {
      const cancel = await startTrainingPost(
        config,
        handleEvent,
        (err) => {
          toast.error(err.message);
          setIsTraining(false);
        },
        () => {
          setTrainingComplete(true);
          setIsTraining(false);
        }
      );
      cancelRef.current = cancel;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start training');
      setIsTraining(false);
    }
  };

  const handleStop = () => {
    cancelRef.current?.();
    cancelRef.current = null;
    setIsTraining(false);
    toast('Training stopped.');
  };

  const handleProceed = () => {
    dispatch({ type: 'SET_STEP', payload: WizardStep.DASHBOARD });
    goToStep(WizardStep.DASHBOARD);
  };

  const skuStatusList = Object.values(skuStatuses);
  const activeSkus = skuStatusList.filter((s) => s.status === 'training');
  const doneSkus = skuStatusList.filter((s) => s.status === 'done');

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">Train Models</h1>
        <p className="text-slate-400 text-sm">
          Train multiple forecasting models per SKU and automatically select the best fit based on your chosen metric.
        </p>
      </div>

      {/* Configuration panel */}
      {!isTraining && !trainingComplete && (
        <div className="card p-6 space-y-6 animate-slide-up">
          <h2 className="text-base font-semibold text-white">Training Configuration</h2>

          {/* Horizon + metric */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 font-medium">Forecast Horizon</label>
              <select
                value={horizon}
                onChange={(e) => setHorizon(Number(e.target.value))}
                className="select"
              >
                {HORIZON_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 font-medium">Primary Metric</label>
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
                className="select"
              >
                {METRIC_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Model selection */}
          <div>
            <label className="block text-xs text-slate-400 mb-2 font-medium">
              Models ({selectedModels.size} selected)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {['statistical', 'ml'].map((group) => (
                <div key={group} className="space-y-2">
                  <p className="text-xs text-slate-500 font-medium uppercase tracking-wider px-1">
                    {group === 'statistical' ? 'Statistical' : 'Machine Learning'}
                  </p>
                  {AVAILABLE_MODELS.filter((m) => m.group === group).map((model) => {
                    const isSelected = selectedModels.has(model.id);
                    return (
                      <button
                        key={model.id}
                        onClick={() => toggleModel(model.id)}
                        className={clsx(
                          'w-full text-left px-3 py-2.5 rounded-lg border transition-all duration-150 flex items-center gap-3',
                          isSelected
                            ? 'border-primary-500/50 bg-primary-500/10 text-white'
                            : 'border-slate-700 text-slate-400 hover:border-slate-600 hover:text-slate-300'
                        )}
                      >
                        <div
                          className="w-3 h-3 rounded-full flex-shrink-0"
                          style={{ background: isSelected ? getModelColor(model.id) : '#334155' }}
                        />
                        <div className="flex-1">
                          <p className="text-xs font-medium">{model.label}</p>
                          <p className="text-xs text-slate-500">{model.description}</p>
                        </div>
                        {isSelected && <CheckCircle className="w-3.5 h-3.5 text-primary-400 flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={handleStart}
            disabled={selectedModels.size === 0}
            className="btn-primary w-full justify-center"
          >
            <Play className="w-4 h-4" />
            Start Training ({selectedModels.size} models)
          </button>
        </div>
      )}

      {/* Training in progress */}
      {isTraining && (
        <div className="space-y-6 animate-slide-up">
          {/* Overall progress */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary-400 animate-pulse" />
                <span className="text-sm font-semibold text-white">Training in progress…</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-primary-400 font-mono font-bold">{progress}%</span>
                <button onClick={handleStop} className="btn-danger text-xs px-3 py-1.5">
                  <Square className="w-3 h-3" />
                  Stop
                </button>
              </div>
            </div>
            <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-primary-600 to-primary-400 rounded-full transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-2 text-xs text-slate-500">
              <span>{doneSkus.length} SKUs complete</span>
              <span>{activeSkus.length} active</span>
            </div>
          </div>

          {/* Active SKU cards */}
          {activeSkus.length > 0 && (
            <div>
              <h3 className="text-xs text-slate-400 font-medium mb-2">Currently Training</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {activeSkus.slice(0, 8).map((sku) => (
                  <div key={sku.skuId} className="bg-slate-800 border border-primary-500/20 rounded-lg p-3">
                    <p className="text-xs font-mono text-slate-200 truncate">{sku.skuId}</p>
                    <div className="flex items-center gap-1 mt-1">
                      <LoadingSpinner size="sm" inline className="scale-75" />
                      <span className="text-xs text-primary-400 truncate">{sku.model}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Scrolling log */}
          <div className="card overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-700 flex items-center gap-2">
              <Cpu className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-medium text-slate-400">Training Log</span>
            </div>
            <div
              ref={logRef}
              className="h-48 overflow-y-auto p-3 space-y-0.5 font-mono text-xs bg-slate-900/50"
            >
              {log.map((entry, i) => (
                <div
                  key={i}
                  className={clsx(
                    'py-0.5',
                    entry.type === 'error' && 'text-red-400',
                    entry.type === 'complete' && 'text-emerald-400',
                    entry.type === 'sku_done' && 'text-slate-300',
                    !['error', 'complete', 'sku_done'].includes(entry.type) && 'text-slate-500'
                  )}
                >
                  <span className="text-slate-600 mr-2">
                    {entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString() : ''}
                  </span>
                  {entry.message ?? `[${entry.type}] ${entry.sku_id ?? ''} ${entry.model ?? ''}`}
                  {entry.metric_value !== undefined && (
                    <span className="text-primary-400 ml-1">
                      {entry.metric_name ?? 'metric'}={entry.metric_value.toFixed(4)}
                    </span>
                  )}
                </div>
              ))}
              {isTraining && (
                <div className="text-primary-500 animate-pulse">▌</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Training complete — results */}
      {trainingComplete && (
        <div className="space-y-6 animate-slide-up">
          <div className="flex items-center gap-2 text-emerald-400">
            <CheckCircle className="w-5 h-5" />
            <span className="font-semibold text-white">Training Complete</span>
          </div>

          {/* Summary stats */}
          {trainingResult && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <StatCard title="SKUs Trained" value={trainingResult.successful_skus} color="green" />
                <StatCard title="Avg MAPE" value={formatPercent(trainingResult.avg_metrics.mape)} color="blue" />
                <StatCard title="Avg MAE" value={formatNumber(trainingResult.avg_metrics.mae, 1)} color="amber" />
                <StatCard title="Avg R²" value={trainingResult.avg_metrics.r2.toFixed(3)} color="purple" />
              </div>

              {/* Model distribution chart */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="card p-5">
                  <h3 className="text-sm font-semibold text-white mb-3">Best Model Distribution</h3>
                  <ModelDistributionChart data={trainingResult.model_distribution} height={220} />
                </div>

                {/* Metrics table */}
                <div className="card p-5">
                  <h3 className="text-sm font-semibold text-white mb-3">Average Metrics</h3>
                  <div className="space-y-3">
                    {[
                      { label: 'Mean Absolute Error (MAE)', value: formatNumber(trainingResult.avg_metrics.mae, 2) },
                      { label: 'Root Mean Squared Error (RMSE)', value: formatNumber(trainingResult.avg_metrics.rmse, 2) },
                      { label: 'Mean Abs % Error (MAPE)', value: formatPercent(trainingResult.avg_metrics.mape) },
                      { label: 'R² Score', value: trainingResult.avg_metrics.r2.toFixed(4) },
                      { label: 'Training Duration', value: formatDuration(trainingResult.training_duration_s) },
                    ].map(({ label, value }) => (
                      <div key={label} className="flex items-center justify-between py-2 border-b border-slate-700/50">
                        <span className="text-sm text-slate-400">{label}</span>
                        <span className="text-sm font-mono font-medium text-white">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Top performers & hardest */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="card overflow-hidden">
                  <div className="px-5 py-3 border-b border-slate-700 flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-semibold text-white">Top 5 Best-Fit SKUs</h3>
                  </div>
                  <div className="divide-y divide-slate-700/40">
                    {(trainingResult.top_performers ?? []).slice(0, 5).map((sku, i) => (
                      <div key={sku.sku_id} className="px-5 py-2.5 flex items-center gap-3">
                        <span className="text-xs text-slate-500 w-4">{i + 1}</span>
                        <span className="text-xs font-mono text-slate-200 flex-1 truncate">{sku.sku_id}</span>
                        <span
                          className="text-xs px-2 py-0.5 rounded-full border"
                          style={{
                            background: `${getModelColor(sku.best_model)}15`,
                            color: getModelColor(sku.best_model),
                            borderColor: `${getModelColor(sku.best_model)}40`,
                          }}
                        >
                          {sku.best_model}
                        </span>
                        <span className="text-xs text-emerald-400 font-mono">
                          R²={sku.metrics.r2.toFixed(3)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card overflow-hidden">
                  <div className="px-5 py-3 border-b border-slate-700 flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-red-400" />
                    <h3 className="text-sm font-semibold text-white">Top 5 Hardest SKUs</h3>
                  </div>
                  <div className="divide-y divide-slate-700/40">
                    {(trainingResult.hardest_skus ?? []).slice(0, 5).map((sku, i) => (
                      <div key={sku.sku_id} className="px-5 py-2.5 flex items-center gap-3">
                        <span className="text-xs text-slate-500 w-4">{i + 1}</span>
                        <span className="text-xs font-mono text-slate-200 flex-1 truncate">{sku.sku_id}</span>
                        <span
                          className="text-xs px-2 py-0.5 rounded-full border"
                          style={{
                            background: `${getModelColor(sku.best_model)}15`,
                            color: getModelColor(sku.best_model),
                            borderColor: `${getModelColor(sku.best_model)}40`,
                          }}
                        >
                          {sku.best_model}
                        </span>
                        <span className="text-xs text-red-400 font-mono">
                          MAPE={formatPercent(sku.metrics.mape)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end pt-2">
            <button onClick={handleProceed} className="btn-primary">
              View Forecasts & Analytics
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
