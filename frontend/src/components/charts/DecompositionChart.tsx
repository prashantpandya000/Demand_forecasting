import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import type { ForecastComponents } from '../../types';
import { formatCompact } from '../../utils/formatters';

interface DecompositionChartProps {
  components: ForecastComponents[];
}

interface PanelConfig {
  key: keyof Omit<ForecastComponents, 'date'>;
  label: string;
  color: string;
  description: string;
}

const PANELS: PanelConfig[] = [
  { key: 'trend', label: 'Trend', color: '#3B82F6', description: 'Long-term direction' },
  { key: 'seasonal', label: 'Seasonality', color: '#8B5CF6', description: 'Periodic patterns' },
  { key: 'residual', label: 'Residual', color: '#94A3B8', description: 'Unexplained variation' },
  { key: 'event_lift', label: 'Event Lift', color: '#F59E0B', description: 'Holiday & promotional effects' },
];

const MiniTooltip = ({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ value: number; color: string; name: string }>;
  label?: string;
}) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-800 border border-slate-600 rounded-md p-2 text-xs shadow-lg">
      <p className="text-slate-400 mb-1">
        {label ? (() => { try { return format(parseISO(label), 'MMM d, yyyy'); } catch { return label; } })() : ''}
      </p>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span className="text-white font-medium">{formatCompact(p.value)}</span>
        </div>
      ))}
    </div>
  );
};

export default function DecompositionChart({ components }: DecompositionChartProps) {
  if (!components?.length) {
    return (
      <div className="flex items-center justify-center h-40 text-slate-500 text-sm">
        No decomposition data available
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {PANELS.map(({ key, label, color, description }) => (
        <div key={key} className="bg-slate-800/50 rounded-lg p-3 border border-slate-700/50">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h4 className="text-sm font-medium text-slate-200">{label}</h4>
              <p className="text-xs text-slate-500">{description}</p>
            </div>
            <div className="w-3 h-3 rounded-full" style={{ background: color }} />
          </div>
          <ResponsiveContainer width="100%" height={110}>
            <LineChart data={components} margin={{ top: 2, right: 8, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="2 4" stroke="#1E293B" />
              <XAxis
                dataKey="date"
                tickFormatter={(v) => {
                  try { return format(parseISO(v), 'MMM yy'); } catch { return v; }
                }}
                tick={{ fill: '#475569', fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={formatCompact}
                tick={{ fill: '#475569', fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <Tooltip content={<MiniTooltip />} />
              <Line
                type="monotone"
                dataKey={key}
                stroke={color}
                strokeWidth={1.5}
                dot={false}
                name={label}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ))}
    </div>
  );
}
