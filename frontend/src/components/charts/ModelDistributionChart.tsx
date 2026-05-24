import React from 'react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import type { ModelDistribution } from '../../types';
import { getModelColor } from '../../utils/formatters';

interface ModelDistributionChartProps {
  data: ModelDistribution[];
  height?: number;
  showLegend?: boolean;
}

const CustomTooltip = ({ active, payload }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; payload: ModelDistribution }>;
}) => {
  if (!active || !payload?.length) return null;
  const entry = payload[0];
  return (
    <div className="bg-slate-800 border border-slate-600 rounded-lg p-3 shadow-xl text-xs">
      <p className="text-white font-semibold">{entry.name}</p>
      <p className="text-slate-300 mt-1">
        <span className="text-primary-400 font-bold">{entry.payload.count}</span> SKUs
        <span className="ml-2 text-slate-500">({entry.payload.percentage.toFixed(1)}%)</span>
      </p>
    </div>
  );
};

const RADIAN = Math.PI / 180;
const renderCustomLabel = ({
  cx, cy, midAngle, innerRadius, outerRadius, percentage,
}: {
  cx: number; cy: number; midAngle: number;
  innerRadius: number; outerRadius: number; percentage: number;
}) => {
  if (percentage < 5) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={600}>
      {`${percentage.toFixed(0)}%`}
    </text>
  );
};

export default function ModelDistributionChart({
  data,
  height = 280,
  showLegend = true,
}: ModelDistributionChartProps) {
  if (!data?.length) {
    return (
      <div className="flex items-center justify-center h-40 text-slate-500 text-sm">
        No model data available
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="45%"
          innerRadius="40%"
          outerRadius="65%"
          dataKey="count"
          nameKey="model"
          paddingAngle={2}
          labelLine={false}
          label={renderCustomLabel}
        >
          {data.map((entry) => (
            <Cell
              key={entry.model}
              fill={getModelColor(entry.model)}
              stroke="transparent"
            />
          ))}
        </Pie>
        <Tooltip content={<CustomTooltip />} />
        {showLegend && (
          <Legend
            formatter={(value) => <span style={{ color: '#94A3B8', fontSize: '12px' }}>{value}</span>}
            iconType="circle"
            iconSize={8}
          />
        )}
      </PieChart>
    </ResponsiveContainer>
  );
}
