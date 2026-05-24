import React from 'react';
import clsx from 'clsx';
import { CheckCircle, AlertTriangle, XCircle, Info } from 'lucide-react';

type Severity = 'critical' | 'warning' | 'info' | 'healthy' | 'success';

interface SeverityBadgeProps {
  severity: Severity;
  label?: string;
  showIcon?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

const CONFIG: Record<Severity, { label: string; classes: string; Icon: React.ElementType }> = {
  healthy: {
    label: 'Healthy',
    classes: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    Icon: CheckCircle,
  },
  success: {
    label: 'Success',
    classes: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    Icon: CheckCircle,
  },
  info: {
    label: 'Info',
    classes: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    Icon: Info,
  },
  warning: {
    label: 'Watch',
    classes: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    Icon: AlertTriangle,
  },
  critical: {
    label: 'Action Required',
    classes: 'bg-red-500/10 text-red-400 border-red-500/30',
    Icon: XCircle,
  },
};

export default function SeverityBadge({
  severity,
  label,
  showIcon = true,
  size = 'sm',
  className,
}: SeverityBadgeProps) {
  const config = CONFIG[severity] ?? CONFIG.info;
  const { Icon } = config;

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 border rounded-full font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm',
        config.classes,
        className
      )}
    >
      {showIcon && <Icon className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />}
      {label ?? config.label}
    </span>
  );
}
