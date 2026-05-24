import React from 'react';
import clsx from 'clsx';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  progress?: number;
  message?: string;
  className?: string;
  inline?: boolean;
}

const sizeMap = {
  sm: { ring: 'w-5 h-5', border: 'border-2', text: 'text-xs' },
  md: { ring: 'w-8 h-8', border: 'border-2', text: 'text-sm' },
  lg: { ring: 'w-12 h-12', border: 'border-3', text: 'text-base' },
  xl: { ring: 'w-16 h-16', border: 'border-4', text: 'text-lg' },
};

export default function LoadingSpinner({
  size = 'md',
  progress,
  message,
  className,
  inline = false,
}: LoadingSpinnerProps) {
  const { ring, border, text } = sizeMap[size];

  const spinner = (
    <div className={clsx('flex flex-col items-center gap-3', className)}>
      <div className="relative">
        {/* Background ring */}
        <div
          className={clsx(
            ring,
            border,
            'rounded-full border-slate-700'
          )}
        />
        {/* Spinning ring */}
        <div
          className={clsx(
            ring,
            border,
            'absolute inset-0 rounded-full border-primary-500 border-t-transparent animate-spin'
          )}
        />
        {/* Progress % inside for large spinner */}
        {progress !== undefined && size === 'xl' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-xs font-semibold text-primary-400">{progress}%</span>
          </div>
        )}
      </div>

      {/* Progress bar */}
      {progress !== undefined && size !== 'xl' && (
        <div className="w-full max-w-xs">
          <div className="flex justify-between items-center mb-1">
            <span className={clsx(text, 'text-slate-400 font-medium')}>Processing…</span>
            <span className={clsx(text, 'text-primary-400 font-semibold')}>{progress}%</span>
          </div>
          <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary-600 to-primary-400 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {message && (
        <p className={clsx(text, 'text-slate-400 text-center animate-pulse-slow')}>{message}</p>
      )}
    </div>
  );

  if (inline) return spinner;

  return (
    <div className="flex items-center justify-center w-full py-12">
      {spinner}
    </div>
  );
}
