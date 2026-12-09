'use client';

import React, { createContext, useContext, useReducer, useEffect, useCallback, useRef } from 'react';
import { 
  GuardianContextValue, 
  GuardianProviderProps, 
  GuardianError, 
  LayoutAnomaly, 
  RecoveryAction,
  AutoCorrectAction
} from './types';
import { Reporter } from './Reporter';
import { LayoutWatcher } from './LayoutWatcher';
import { RecoveryEngine } from './RecoveryEngine';
import { AutoCorrect } from './AutoCorrect';
import { SmartBoundary } from './SmartBoundary';

// Initial state
interface GuardianState {
  errorCount: number;
  anomalyCount: number;
  isRecovering: boolean;
  lastError?: GuardianError;
  lastAnomaly?: LayoutAnomaly;
  errors: GuardianError[];
  anomalies: LayoutAnomaly[];
  autoCorrectCount: number;
  lastAutoCorrect?: AutoCorrectAction;
}

const initialState: GuardianState = {
  errorCount: 0,
  anomalyCount: 0,
  isRecovering: false,
  errors: [],
  anomalies: [],
  autoCorrectCount: 0
};

// Reducer for state management
type GuardianAction = 
  | { type: 'REPORT_ERROR'; payload: GuardianError }
  | { type: 'REPORT_ANOMALY'; payload: LayoutAnomaly }
  | { type: 'START_RECOVERY'; payload: RecoveryAction }
  | { type: 'END_RECOVERY' }
  | { type: 'AUTO_CORRECT'; payload: AutoCorrectAction }
  | { type: 'RESET_STATE' };

function guardianReducer(state: GuardianState, action: GuardianAction): GuardianState {
  switch (action.type) {
    case 'REPORT_ERROR':
      return {
        ...state,
        errorCount: state.errorCount + 1,
        lastError: action.payload,
        errors: [...state.errors.slice(-99), action.payload] // Keep last 100 errors
      };
    
    case 'REPORT_ANOMALY':
      return {
        ...state,
        anomalyCount: state.anomalyCount + 1,
        lastAnomaly: action.payload,
        anomalies: [...state.anomalies.slice(-99), action.payload] // Keep last 100 anomalies
      };
    
    case 'START_RECOVERY':
      return {
        ...state,
        isRecovering: true
      };
    
    case 'END_RECOVERY':
      return {
        ...state,
        isRecovering: false
      };
    
    case 'AUTO_CORRECT':
      return {
        ...state,
        autoCorrectCount: state.autoCorrectCount + 1,
        lastAutoCorrect: action.payload
      };
    
    case 'RESET_STATE':
      return initialState;
    
    default:
      return state;
  }
}

// Create context
const GuardianContext = createContext<GuardianContextValue | null>(null);

// Provider component
export const GuardianProvider: React.FC<GuardianProviderProps> = ({
  children,
  reporter,
  recovery,
  layoutWatcher,
  autoCorrect,
  onError,
  onAnomaly,
  onRecovery,
  onAutoCorrect
}) => {
  const [state, dispatch] = useReducer(guardianReducer, initialState);

  // Keep latest callbacks in refs so long-lived service instances never hold stale closures
  const callbacksRef = useRef({ onError, onAnomaly, onRecovery, onAutoCorrect });
  callbacksRef.current = { onError, onAnomaly, onRecovery, onAutoCorrect };

  // Lazily initialize services once per provider instance
  const reporterRef = useRef<Reporter | null>(null);
  if (!reporterRef.current) {
    reporterRef.current = new Reporter(reporter);
  }

  const layoutWatcherRef = useRef<LayoutWatcher | null>(null);
  if (!layoutWatcherRef.current) {
    layoutWatcherRef.current = new LayoutWatcher({
      enabled: layoutWatcher?.enabled ?? false,
      interval: layoutWatcher?.interval ?? 1000,
      selectors: layoutWatcher?.selectors ?? ['#root', '#app', 'main'],
      thresholds: {
        overflow: layoutWatcher?.thresholds?.overflow ?? 0.1,
        clipping: layoutWatcher?.thresholds?.clipping ?? 0.1,
        positioning: layoutWatcher?.thresholds?.positioning ?? 0.1,
      },
      onAnomaly: (anomaly) => {
        dispatch({ type: 'REPORT_ANOMALY', payload: anomaly });
        callbacksRef.current.onAnomaly?.(anomaly);
      }
    });
  }

  const recoveryEngineRef = useRef<RecoveryEngine | null>(null);
  if (!recoveryEngineRef.current) {
    recoveryEngineRef.current = new RecoveryEngine({
      enabled: recovery?.enabled ?? true,
      strategies: recovery?.strategies ?? ['retry', 'fallback', 'reload'],
      maxRetries: recovery?.maxRetries ?? 3,
      fallbackComponent: recovery?.fallbackComponent,
      onRecovery: (action) => {
        dispatch({ type: 'START_RECOVERY', payload: action });
        callbacksRef.current.onRecovery?.(action);
      }
    });
  }

  const autoCorrectRef = useRef<AutoCorrect | null>(null);
  if (!autoCorrectRef.current) {
    autoCorrectRef.current = new AutoCorrect({
      enabled: autoCorrect?.enabled ?? false,
      whitePageDetection: {
        enabled: autoCorrect?.whitePageDetection?.enabled ?? true,
        threshold: autoCorrect?.whitePageDetection?.threshold ?? 0.3,
        checkInterval: autoCorrect?.whitePageDetection?.checkInterval ?? 5000
      },
      pageBreakDetection: {
        enabled: autoCorrect?.pageBreakDetection?.enabled ?? true,
        selectors: autoCorrect?.pageBreakDetection?.selectors ?? ['main', '.content', '#app'],
        minHeight: autoCorrect?.pageBreakDetection?.minHeight ?? 100
      },
      visualHealing: {
        enabled: autoCorrect?.visualHealing?.enabled ?? false,
        strategies: autoCorrect?.visualHealing?.strategies ?? ['inject-fallback']
      },
      onAutoCorrect: (action) => {
        dispatch({ type: 'AUTO_CORRECT', payload: action });
        callbacksRef.current.onAutoCorrect?.(action);
      }
    });
  }

  // Generate session ID safely (SSR & restricted storage safe)
  const getSessionId = useCallback(() => {
    if (typeof window === 'undefined') {
      return 'ssr-session';
    }
    try {
      let sessionId = window.sessionStorage.getItem('guardian-session-id');
      if (!sessionId) {
        sessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
        window.sessionStorage.setItem('guardian-session-id', sessionId);
      }
      return sessionId;
    } catch {
      return `session_${Date.now()}`;
    }
  }, []);

  // Report error function
  const reportError = useCallback((error: GuardianError) => {
    const enhancedError: GuardianError = {
      ...error,
      timestamp: error.timestamp || Date.now(),
      userAgent: error.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : undefined),
      url: error.url || (typeof window !== 'undefined' ? window.location.href : undefined),
      sessionId: error.sessionId || getSessionId(),
    };
    
    dispatch({ type: 'REPORT_ERROR', payload: enhancedError });
    reporterRef.current?.report(enhancedError);
    callbacksRef.current.onError?.(enhancedError);
  }, [getSessionId]);

  // Report anomaly function
  const reportAnomaly = useCallback((anomaly: LayoutAnomaly) => {
    dispatch({ type: 'REPORT_ANOMALY', payload: anomaly });
    callbacksRef.current.onAnomaly?.(anomaly);
  }, []);

  // Trigger recovery function
  const triggerRecovery = useCallback((action: RecoveryAction) => {
    const engine = recoveryEngineRef.current;
    if (!engine) return;
    Promise.resolve(engine.execute(action)).finally(() => {
      dispatch({ type: 'END_RECOVERY' });
    });
  }, []);

  // Stop reporter on unmount to prevent timer leaks
  useEffect(() => {
    const instance = reporterRef.current;
    return () => {
      instance?.stop();
    };
  }, []);

  // Keep reporter config synced
  useEffect(() => {
    if (reporter) {
      reporterRef.current?.updateConfig(reporter);
    }
  }, [reporter]);

  // Global error handler
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleGlobalError = (event: ErrorEvent) => {
      const error: GuardianError = {
        message: event.message,
        stack: event.error?.stack,
        timestamp: Date.now(),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
        url: window.location.href,
        sessionId: getSessionId(),
        metadata: {
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
        }
      };
      reportError(error);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const error: GuardianError = {
        message: `Unhandled Promise Rejection: ${event.reason}`,
        stack: event.reason?.stack,
        timestamp: Date.now(),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
        url: window.location.href,
        sessionId: getSessionId(),
        metadata: {
          reason: event.reason,
          type: 'unhandled_promise_rejection'
        }
      };
      reportError(error);
    };

    window.addEventListener('error', handleGlobalError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleGlobalError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, [reportError, getSessionId]);

  // Start/stop layout watcher (opt-in: enabled === true)
  useEffect(() => {
    const instance = layoutWatcherRef.current;
    if (!instance) return;

    if (layoutWatcher?.enabled === true) {
      instance.start();
    } else {
      instance.stop();
    }

    return () => {
      instance.stop();
    };
  }, [layoutWatcher?.enabled]);

  // Start/stop auto-correct (opt-in: enabled === true)
  useEffect(() => {
    const instance = autoCorrectRef.current;
    if (!instance) return;

    if (autoCorrect?.enabled === true) {
      instance.start();
    } else {
      instance.stop();
    }

    return () => {
      instance.stop();
    };
  }, [autoCorrect?.enabled]);

  const clearIssues = useCallback(() => {
    dispatch({ type: 'RESET_STATE' });
  }, []);

  // Context value
  const contextValue: GuardianContextValue = {
    reportError,
    reportAnomaly,
    triggerRecovery,
    clearIssues,
    isRecovering: state.isRecovering,
    errorCount: state.errorCount,
    anomalyCount: state.anomalyCount,
    errors: state.errors,
    anomalies: state.anomalies,
    lastError: state.lastError,
    lastAnomaly: state.lastAnomaly,
    autoCorrectCount: state.autoCorrectCount,
    lastAutoCorrect: state.lastAutoCorrect,
  };

  return (
    <GuardianContext.Provider value={contextValue}>
      {children}
    </GuardianContext.Provider>
  );
};

// Hook to use guardian context
export const useGuardianContext = (): GuardianContextValue => {
  const context = useContext(GuardianContext);
  if (!context) {
    throw new Error('useGuardianContext must be used within a GuardianProvider');
  }
  return context;
};

// Optional hook for components that can work with or without GuardianProvider
export const useOptionalGuardianContext = (): GuardianContextValue | null => {
  return useContext(GuardianContext);
};

/**
 * Convenience HOC that wraps a root component with GuardianProvider and a top-level SmartBoundary.
 */
export function withGuardian<P extends object>(
  Component: React.ComponentType<P>,
  providerProps?: Omit<GuardianProviderProps, 'children'>
) {
  const componentName = Component.displayName || Component.name || 'Component';
  const WrappedComponent: React.FC<P> = (props) => (
    <GuardianProvider {...providerProps}>
      <SmartBoundary name={componentName}>
        <Component {...props} />
      </SmartBoundary>
    </GuardianProvider>
  );

  WrappedComponent.displayName = `withGuardian(${componentName})`;
  return WrappedComponent;
}
