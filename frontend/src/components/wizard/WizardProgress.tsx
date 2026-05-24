import React from 'react';
import clsx from 'clsx';
import { Check, Upload, Sparkles, Cpu, BarChart3, AlertCircle, Loader2 } from 'lucide-react';
import { WizardStep } from '../../types';

type StepStatus = 'pending' | 'active' | 'complete' | 'error';

interface StepConfig {
  step: WizardStep;
  label: string;
  icon: React.ElementType;
  shortLabel: string;
}

const STEPS: StepConfig[] = [
  { step: WizardStep.UPLOAD, label: 'Upload & Map', shortLabel: 'Upload', icon: Upload },
  { step: WizardStep.CLEAN, label: 'Clean & Validate', shortLabel: 'Clean', icon: Sparkles },
  { step: WizardStep.FEATURES, label: 'Feature Engineering', shortLabel: 'Features', icon: Cpu },
  { step: WizardStep.TRAIN, label: 'Train Models', shortLabel: 'Train', icon: BarChart3 },
  { step: WizardStep.DASHBOARD, label: 'Forecast & Analytics', shortLabel: 'Dashboard', icon: BarChart3 },
];

interface WizardProgressProps {
  currentStep: WizardStep;
  errorStep?: WizardStep;
  onStepClick?: (step: WizardStep) => void;
}

function getStatus(step: WizardStep, current: WizardStep, errorStep?: WizardStep): StepStatus {
  if (errorStep === step) return 'error';
  if (step < current) return 'complete';
  if (step === current) return 'active';
  return 'pending';
}

export default function WizardProgress({ currentStep, errorStep, onStepClick }: WizardProgressProps) {
  return (
    <div className="w-full px-4 py-5 bg-dark-card border-b border-dark-border">
      <div className="max-w-4xl mx-auto">
        {/* Step indicators */}
        <div className="flex items-center justify-between relative">
          {/* Connecting line */}
          <div className="absolute top-5 left-0 right-0 h-0.5 bg-dark-border" />
          <div
            className="absolute top-5 left-0 h-0.5 bg-primary-500 transition-all duration-500"
            style={{
              width: `${((currentStep - 1) / (STEPS.length - 1)) * 100}%`,
            }}
          />

          {STEPS.map(({ step, label, icon: Icon, shortLabel }) => {
            const status = getStatus(step, currentStep, errorStep);
            const isClickable = onStepClick && status === 'complete';

            return (
              <div
                key={step}
                className={clsx(
                  'relative flex flex-col items-center gap-2 z-10',
                  isClickable && 'cursor-pointer group'
                )}
                onClick={() => isClickable && onStepClick(step)}
              >
                {/* Circle */}
                <div
                  className={clsx(
                    'w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-300',
                    status === 'complete' && 'bg-emerald-500 border-emerald-500',
                    status === 'active' && 'bg-primary-500 border-primary-500 shadow-lg shadow-primary-500/30',
                    status === 'pending' && 'bg-dark-bg border-dark-border',
                    status === 'error' && 'bg-red-500 border-red-500',
                    isClickable && 'group-hover:border-primary-400 group-hover:scale-110'
                  )}
                >
                  {status === 'complete' ? (
                    <Check className="w-5 h-5 text-white" />
                  ) : status === 'error' ? (
                    <AlertCircle className="w-5 h-5 text-white" />
                  ) : status === 'active' ? (
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                  ) : (
                    <Icon className="w-4 h-4 text-slate-500" />
                  )}
                </div>

                {/* Label */}
                <div className="flex flex-col items-center">
                  <span
                    className={clsx(
                      'text-xs font-medium hidden sm:block whitespace-nowrap transition-colors',
                      status === 'complete' && 'text-emerald-400',
                      status === 'active' && 'text-primary-400',
                      status === 'pending' && 'text-slate-500',
                      status === 'error' && 'text-red-400'
                    )}
                  >
                    <span className="hidden md:inline">{label}</span>
                    <span className="md:hidden">{shortLabel}</span>
                  </span>
                  <span
                    className={clsx(
                      'text-xs text-slate-600 hidden sm:block',
                      status === 'active' && 'text-primary-500/60'
                    )}
                  >
                    Step {step}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
