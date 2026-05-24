import React, { useMemo } from 'react';
import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  ReferenceArea,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import type { ForecastData } from '../../types';
import { formatCompact, formatDate } from '../../utils/formatters';

interface ForecastChartProps {
  data: ForecastData;
  height?: number;
}

interface ChartPoint {
  date: string;
  actual?: number;
  fitted?: number;
  forecast?: number;
  lower_80?: number;
  upper_80?: number;
  lower_95?: number;
  upper_95?: number;
  isFuture: boolean;
}

const CustomTooltip = ({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
}) => {
  if (!active || !payload?.length) return null;

  return (
    <div className="bg-slate-800 border border-slate-600 rounded-lg p-3 shadow-xl text-xs">
      <p className="text-slate-300 font-semibold mb-2">{label ? formatDate(label) : ''}</p>
      {payload.map((entry) => {
        if (entry.value === undefined || entry.value === null) return null;
        return (
          <div key={entry.name} className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full inline-block" style={{ background: entry.color }} />
            <span className="text-slate-400">{entry.name}:</span>
            <span className="text-white font-medium">{formatCompact(entry.value)}</span>
          </div>
        );
      })}
    </div>
  );
};

export default function ForecastChart({ data, height = 380 }: ForecastChartProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const chartData = useMemo<ChartPoint[]>(() => {
    const ciMap80: Record<string, { lower: number; upper: number }> = {};
    const ciMap95: Record<string, { lower: number; upper: number }> = {};

    for (const ci of data.ci_80 ?? []) {
      ciMap80[ci.date] = { lower: ci.lower_80, upper: ci.upper_80 };
    }
    for (const ci of data.ci_95 ?? []) {
      ciMap95[ci.date] = { lower: ci.lower_95, upper: ci.upper_95 };
    }

    return (data.forecast_data ?? []).map((pt) => ({
      date: pt.date,
      actual: pt.actual,
      fitted: pt.fitted,
      forecast: pt.forecast,
      lower_80: ciMap80[pt.date]?.lower,
      upper_80: ciMap80[pt.date]?.upper,
      lower_95: ciMap95[pt.date]?.lower,
      upper_95: ciMap95[pt.date]?.upper,
      isFuture: pt.is_future,
    }));
  }, [data]);

  const annotations = data.event_annotations ?? [];

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />

        <XAxis
          dataKey="date"
          tickFormatter={(v) => {
            try { return format(parseISO(v), 'MMM yy'); } catch { return v; }
          }}
          tick={{ fill: '#64748B', fontSize: 11 }}
          axisLine={{ stroke: '#334155' }}
          tickLine={false}
          interval="preserveStartEnd"
        />

        <YAxis
          tickFormatter={formatCompact}
          tick={{ fill: '#64748B', fontSize: 11 }}
          axisLine={{ stroke: '#334155' }}
          tickLine={false}
          width={55}
        />

        <Tooltip content={<CustomTooltip />} />

        <Legend
          wrapperStyle={{ fontSize: '12px', color: '#94A3B8', paddingTop: '8px' }}
        />

        {/* Event annotation bands */}
        {annotations.map((ann, i) => (
          <ReferenceArea
            key={i}
            x1={ann.date_start}
            x2={ann.date_end}
            fill={ann.color}
            fillOpacity={0.08}
            stroke={ann.color}
            strokeOpacity={0.3}
            strokeWidth={1}
            label={{ value: ann.label, position: 'insideTopLeft', fontSize: 10, fill: ann.color }}
          />
        ))}

        {/* 95% CI */}
        <Area
          dataKey="upper_95"
          stroke="transparent"
          fill="#10B981"
          fillOpacity={0.06}
          name="95% CI Upper"
          legendType="none"
          connectNulls
        />
        <Area
          dataKey="lower_95"
          stroke="transparent"
          fill="#10B981"
          fillOpacity={0.06}
          name="95% CI Lower"
          legendType="none"
          connectNulls
        />

        {/* 80% CI */}
        <Area
          dataKey="upper_80"
          stroke="transparent"
          fill="#10B981"
          fillOpacity={0.12}
          name="80% CI Upper"
          legendType="none"
          connectNulls
        />
        <Area
          dataKey="lower_80"
          stroke="transparent"
          fill="#10B981"
          fillOpacity={0.12}
          name="80% CI Lower"
          legendType="none"
          connectNulls
        />

        {/* Actual sales */}
        <Line
          type="monotone"
          dataKey="actual"
          stroke="#3B82F6"
          strokeWidth={2}
          dot={false}
          name="Actual"
          connectNulls
          activeDot={{ r: 4, fill: '#3B82F6' }}
        />

        {/* Fitted */}
        <Line
          type="monotone"
          dataKey="fitted"
          stroke="#F59E0B"
          strokeWidth={1.5}
          strokeDasharray="5 3"
          dot={false}
          name="Fitted"
          connectNulls
          activeDot={{ r: 3, fill: '#F59E0B' }}
        />

        {/* Future forecast */}
        <Line
          type="monotone"
          dataKey="forecast"
          stroke="#10B981"
          strokeWidth={2}
          dot={false}
          name="Forecast"
          connectNulls
          activeDot={{ r: 4, fill: '#10B981' }}
        />

        {/* Today line */}
        <ReferenceLine
          x={todayStr}
          stroke="#64748B"
          strokeDasharray="4 2"
          label={{ value: 'Today', position: 'top', fontSize: 11, fill: '#64748B' }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
