import React, { createContext, useContext, useReducer, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Sun, Moon, TrendingUp } from 'lucide-react';
import { useTheme } from './hooks/useTheme';
import WizardProgress from './components/wizard/WizardProgress';
import LandingPage from './pages/LandingPage';
import Stage1Upload from './pages/Stage1Upload';
import Stage2Cleaning from './pages/Stage2Cleaning';
import Stage3Features from './pages/Stage3Features';
import Stage4Training from './pages/Stage4Training';
import Stage5Dashboard from './pages/Stage5Dashboard';
import {
  WizardStep,
  AppState,
  AppAction,
} from './types';

// ─── App State Context ────────────────────────────────────────────────────────

const initialState: AppState = {
  sessionId: null,
  currentStep: WizardStep.UPLOAD,
  uploadData: null,
  cleaningData: null,
  featuresData: null,
  trainingData: null,
  forecastData: null,
  isTraining: false,
  trainingProgress: 0,
  trainingLog: [],
  skuStatuses: {},
};

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_SESSION':
      return { ...state, sessionId: action.payload };
    case 'SET_STEP':
      return { ...state, currentStep: action.payload };
    case 'SET_UPLOAD_DATA':
      return { ...state, uploadData: action.payload };
    case 'SET_CLEANING_DATA':
      return { ...state, cleaningData: action.payload };
    case 'SET_FEATURES_DATA':
      return { ...state, featuresData: action.payload };
    case 'SET_TRAINING_DATA':
      return { ...state, trainingData: action.payload };
    case 'SET_FORECAST_DATA':
      return { ...state, forecastData: action.payload };
    case 'SET_TRAINING':
      return { ...state, isTraining: action.payload };
    case 'SET_TRAINING_PROGRESS':
      return { ...state, trainingProgress: action.payload };
    case 'ADD_TRAINING_LOG':
      return { ...state, trainingLog: [...state.trainingLog.slice(-199), action.payload] };
    case 'UPDATE_SKU_STATUS':
      return {
        ...state,
        skuStatuses: {
          ...state.skuStatuses,
          [action.payload.skuId]: {
            model: action.payload.model,
            status: action.payload.status,
            metricValue: action.payload.metricValue,
          },
        },
      };
    case 'RESET':
      return { ...initialState };
    default:
      return state;
  }
}

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
  goToStep: (step: WizardStep) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used within AppProvider');
  return ctx;
}

// ─── Wizard Layout ────────────────────────────────────────────────────────────

function WizardLayout() {
  const { state, dispatch, goToStep } = useAppContext();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleStepClick = useCallback(
    (step: WizardStep) => {
      if (step < state.currentStep) {
        dispatch({ type: 'SET_STEP', payload: step });
        goToStep(step);
      }
    },
    [state.currentStep, dispatch, goToStep]
  );

  return (
    <div className="min-h-screen bg-[#0F172A] flex flex-col">
      {/* Header */}
      <header className="border-b border-dark-border bg-dark-card/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 hover:opacity-80 transition-opacity"
          >
            <div className="w-8 h-8 bg-primary-500 rounded-lg flex items-center justify-center shadow-lg shadow-primary-500/30">
              <TrendingUp className="w-4.5 h-4.5 text-white" />
            </div>
            <div>
              <span className="text-lg font-bold text-white tracking-tight">DemandIQ</span>
              <span className="ml-2 text-xs text-slate-500 hidden sm:inline">Demand Forecasting Platform</span>
            </div>
          </button>

          <div className="flex items-center gap-3">
            {state.sessionId && (
              <span className="text-xs text-slate-500 font-mono hidden md:inline">
                Session: {state.sessionId.slice(0, 12)}…
              </span>
            )}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors"
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Wizard progress */}
      <WizardProgress
        currentStep={state.currentStep}
        onStepClick={handleStepClick}
      />

      {/* Page content */}
      <main className="flex-1 overflow-auto">
        {state.currentStep === WizardStep.UPLOAD && <Stage1Upload />}
        {state.currentStep === WizardStep.CLEAN && <Stage2Cleaning />}
        {state.currentStep === WizardStep.FEATURES && <Stage3Features />}
        {state.currentStep === WizardStep.TRAIN && <Stage4Training />}
        {state.currentStep === WizardStep.DASHBOARD && <Stage5Dashboard />}
      </main>
    </div>
  );
}

// ─── Dashboard Layout (standalone route) ─────────────────────────────────────

function DashboardLayout() {
  const { isDark, toggleTheme } = useTheme();
  const { state } = useAppContext();

  return (
    <div className="min-h-screen bg-[#0F172A] flex flex-col">
      <header className="border-b border-dark-border bg-dark-card/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary-500 rounded-lg flex items-center justify-center">
              <TrendingUp className="w-4.5 h-4.5 text-white" />
            </div>
            <span className="text-lg font-bold text-white">DemandIQ</span>
          </div>
          <div className="flex items-center gap-3">
            {state.sessionId && (
              <span className="text-xs text-slate-500 font-mono hidden md:inline">
                {state.sessionId}
              </span>
            )}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1 overflow-auto">
        <Stage5Dashboard />
      </main>
    </div>
  );
}

// ─── Root Navigator ───────────────────────────────────────────────────────────

function AppNavigator() {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(appReducer, initialState);

  const goToStep = useCallback((step: WizardStep) => {
    dispatch({ type: 'SET_STEP', payload: step });
    if (step === WizardStep.DASHBOARD && state.sessionId) {
      navigate(`/dashboard/${state.sessionId}`);
    } else {
      navigate('/app');
    }
  }, [navigate, state.sessionId]);

  return (
    <AppContext.Provider value={{ state, dispatch, goToStep }}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/app" element={<WizardLayout />} />
        <Route path="/dashboard/:sessionId" element={<DashboardLayout />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppContext.Provider>
  );
}

// ─── Root App ─────────────────────────────────────────────────────────────────

export default function App() {
  return (
    <BrowserRouter>
      <AppNavigator />
    </BrowserRouter>
  );
}
