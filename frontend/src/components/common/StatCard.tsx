import React from 'react';
import clsx from 'clsx';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

type ColorVariant = 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'cyan';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: number; // positive = up, negative = down
  trendLabel?: string;
  icon?: React.ReactNode;
  color?: ColorVariant;
  className?: string;
  loading?: boolean;
}

const colorMap: Record<ColorVariant, { bg: string; text: string; icon: string; border: string }> = {
  blue: {
    bg: 'bg-blue-500/10',
    text: 'text-blue-400',
    icon: 'text-blue-400',
    border: 'border-blue-500/20',
  },
  green: {
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-400',
    icon: 'text-emerald-400',
    border: 'border-emerald-500/20',
  },
  amber: {
    bg: 'bg-amber-500/10',
    text: 'text-amber-400',
    icon: 'text-amber-400',
    border: 'border-amber-500/20',
  },
  red: {
    bg: 'bg-red-500/10',
    text: 'text-red-400',
    icon: 'text-red-400',
    border: 'border-red-500/20',
  },
  purple: {
    bg: 'bg-violet-500/10',
    text: 'text-violet-400',
    icon: 'text-violet-400',
    border: 'border-violet-500/20',
  },
  cyan: {
    bg: 'bg-cyan-500/10',
    text: 'text-cyan-400',
    icon: 'text-cyan-400',
    border: 'border-cyan-500/20',
  },
};

export default function StatCard({
  title,
  value,
  subtitle,
  trend,
  trendLabel,
  icon,
  color = 'blue',
  className,
  loading = false,
}: StatCardProps) {
  const colors = colorMap[color];

  const trendIcon =
    trend === undefined ? null : trend > 0 ? (
      <TrendingUp className="w-3.5 h-3.5" />
    ) : trend < 0 ? (
      <TrendingDown className="w-3.5 h-3.5" />
    ) : (
      <Minus className="w-3.5 h-3.5" />
    );

  const trendColor =
    trend === undefined
      ? ''
      : trend > 0
      ? 'text-emerald-400'
      : trend < 0
      ? 'text-red-400'
      : 'text-slate-400';

  return (
    <div
      className={clsx(
        'relative overflow-hidden rounded-xl border bg-dark-card p-5 transition-all duration-200 hover:shadow-lg hover:shadow-black/20',
        colors.border,
        className
      )}
    >
      {/* Accent glow */}
      <div className={clsx('absolute -top-6 -right-6 w-24 h-24 rounded-full blur-2xl opacity-20', colors.bg)} />

      <div className="relative z-10">
        <div className="flex items-start justify-between mb-3">
          <p className="text-sm font-medium text-slate-400">{title}</p>
          {icon && (
            <div className={clsx('p-2 rounded-lg', colors.bg)}>
              <span className={clsx('block w-4 h-4', colors.icon)}>{icon}</span>
            </div>
          )}
        </div>

        {loading ? (
          <div className="space-y-2">
            <div className="h-7 w-24 bg-slate-700 rounded animate-pulse" />
            <div className="h-4 w-16 bg-slate-700/50 rounded animate-pulse" />
          </div>
        ) : (
          <>
            <p className={clsx('text-2xl font-bold tracking-tight', colors.text)}>
              {typeof value === 'number' ? value.toLocaleString() : value}
            </p>

            {(subtitle || trend !== undefined) && (
              <div className="flex items-center gap-2 mt-1.5">
                {trend !== undefined && (
                  <span className={clsx('flex items-center gap-0.5 text-xs font-medium', trendColor)}>
                    {trendIcon}
                    {Math.abs(trend).toFixed(1)}%
                  </span>
                )}
                {trendLabel && <span className="text-xs text-slate-500">{trendLabel}</span>}
                {subtitle && !trendLabel && (
                  <span className="text-xs text-slate-500">{subtitle}</span>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
