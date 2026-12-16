'use client';

import React, { createContext, useContext, useReducer, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { 
  GuardianContextValue, 
  GuardianProviderProps, 
  GuardianError, 
  LayoutAnomaly, 
  PerformanceAnomaly,
  RecoveryAction,
  AutoCorrectAction,
  GuardianPreset,
  NetworkCaptureConfig,
  GuardianDevOverlayProps
} from './types';
import { Reporter } from './Reporter';
import { LayoutWatcher } from './LayoutWatcher';
import { RecoveryEngine } from './RecoveryEngine';
import { AutoCorrect } from './AutoCorrect';
import { GuardianDevOverlay } from './GuardianDevOverlay';
import { PerformanceMonitor } from './utils/performance';

// Initial state
interface GuardianState {
  errorCount: number;
  anomalyCount: number;
  performanceAnomalyCount: number;
  isRecovering: boolean;
  lastError?: GuardianError;
  lastAnomaly?: LayoutAnomaly;
  lastPerformanceAnomaly?: PerformanceAnomaly;
  errors: GuardianError[];
  anomalies: LayoutAnomaly[];
  performanceAnomalies: PerformanceAnomaly[];
  autoCorrectCount: number;
  lastAutoCorrect?: AutoCorrectAction;
}

const initialState: GuardianState = {
  errorCount: 0,
  anomalyCount: 0,
  performanceAnomalyCount: 0,
  isRecovering: false,
  errors: [],
  anomalies: [],
  performanceAnomalies: [],
  autoCorrectCount: 0
};

// Reducer for state management
type GuardianAction = 
  | { type: 'REPORT_ERROR'; payload: GuardianError }
  | { type: 'REPORT_ANOMALY'; payload: LayoutAnomaly }
  | { type: 'REPORT_PERFORMANCE_ANOMALY'; payload: PerformanceAnomaly }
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

    case 'REPORT_PERFORMANCE_ANOMALY':
      return {
        ...state,
        performanceAnomalyCount: state.performanceAnomalyCount + 1,
        lastPerformanceAnomaly: action.payload,
        performanceAnomalies: [...state.performanceAnomalies.slice(-99), action.payload]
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

// Helper to format console arguments safely
function formatConsoleArgs(args: unknown[]): { message: string; stack?: string } {
  let stack: string | undefined;
  const parts = args.map((arg) => {
    if (arg instanceof Error) {
      if (!stack && arg.stack) {
        stack = arg.stack;
      }
      return arg.message ? `${arg.name}: ${arg.message}` : arg.name || 'Error';
    }
    if (typeof arg === 'string') {
      return arg;
    }
    if (typeof arg === 'object' && arg !== null) {
      try {
        return JSON.stringify(arg);
      } catch {
        return String(arg);
      }
    }
    return String(arg);
  });

  const joined = parts.join(' ').trim() || 'Console message';
  const message = joined.length > 2000 ? `${joined.slice(0, 2000)}...` : joined;
  return { message, stack };
}

function isReactBoundaryNoise(message: string): boolean {
  return (
    message.startsWith('The above error occurred in the ') ||
    message.startsWith('Consider adding an error boundary to your tree') ||
    message.startsWith('Error: Uncaught [')
  );
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function getPresetDefaults(preset: GuardianPreset | undefined, isDev: boolean) {
  if (!preset || preset === 'default') {
    return {
      captureNetwork: false,
      layoutWatcherEnabled: false,
      autoCorrectEnabled: false,
      visualHealingEnabled: false,
      devOverlay: false,
    };
  }

  if (preset === 'strict') {
    return {
      captureNetwork: true,
      layoutWatcherEnabled: true,
      autoCorrectEnabled: true,
      visualHealingEnabled: true,
      devOverlay: isDev,
    };
  }

  // 'dev' and 'nextjs' enable monitoring & auto-heal in non-production
  return {
    captureNetwork: isDev,
    layoutWatcherEnabled: isDev,
    autoCorrectEnabled: isDev,
    visualHealingEnabled: isDev,
    devOverlay: isDev,
  };
}

function shouldIgnoreNetworkUrl(
  url: string,
  internalUrls: Array<string | undefined>,
  ignoreUrls?: Array<string | RegExp>
): boolean {
  if (!url) return false;
  if (internalUrls.some((u) => Boolean(u) && url.includes(u as string))) {
    return true;
  }
  if (!ignoreUrls || ignoreUrls.length === 0) {
    return false;
  }
  return ignoreUrls.some((pattern) =>
    typeof pattern === 'string' ? url.includes(pattern) : pattern.test(url)
  );
}

function resolveFetchUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (typeof URL !== 'undefined' && input instanceof URL) return input.toString();
  if (typeof Request !== 'undefined' && input instanceof Request) return input.url;
  return String(input);
}

// Create context
const GuardianContext = createContext<GuardianContextValue | null>(null);

// Provider component
export const GuardianProvider: React.FC<GuardianProviderProps> = ({
  children,
  preset = 'default',
  reporter,
  autofix,
  captureConsole = true,
  captureNetwork,
  devOverlay,
  debug = process.env.NODE_ENV === 'development',
  recovery,
  layoutWatcher,
  autoCorrect,
  performance,
  onError,
  onAnomaly,
  onPerformanceAnomaly,
  onRecovery,
  onAutoCorrect
}) => {
  const isDev = process.env.NODE_ENV !== 'production';
  const presetDefaults = getPresetDefaults(preset, isDev);
  const resolvedLayoutWatcherEnabled = layoutWatcher?.enabled ?? presetDefaults.layoutWatcherEnabled;
  const resolvedAutoCorrectEnabled = autoCorrect?.enabled ?? presetDefaults.autoCorrectEnabled;
  const resolvedCaptureNetwork = captureNetwork ?? presetDefaults.captureNetwork;
  const resolvedDevOverlay = devOverlay ?? presetDefaults.devOverlay;
  const resolvedPerformanceEnabled = Boolean(performance?.enabled);
  const [state, dispatch] = useReducer(guardianReducer, initialState);

  // Keep latest callbacks in refs so long-lived service instances never hold stale closures
  const callbacksRef = useRef({ onError, onAnomaly, onPerformanceAnomaly, onRecovery, onAutoCorrect });
  callbacksRef.current = { onError, onAnomaly, onPerformanceAnomaly, onRecovery, onAutoCorrect };

  // Lazily initialize services once per provider instance
  const reporterRef = useRef<Reporter | null>(null);
  if (!reporterRef.current) {
    reporterRef.current = new Reporter(reporter);
  }

  const layoutWatcherRef = useRef<LayoutWatcher | null>(null);
  if (!layoutWatcherRef.current) {
    layoutWatcherRef.current = new LayoutWatcher({
      enabled: resolvedLayoutWatcherEnabled,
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
      enabled: resolvedAutoCorrectEnabled,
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
        enabled: autoCorrect?.visualHealing?.enabled ?? presetDefaults.visualHealingEnabled,
        strategies: autoCorrect?.visualHealing?.strategies ?? ['fix-layout', 'inject-fallback']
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

  const reportPerformanceAnomaly = useCallback((anomaly: PerformanceAnomaly) => {
    dispatch({ type: 'REPORT_PERFORMANCE_ANOMALY', payload: anomaly });
    callbacksRef.current.onPerformanceAnomaly?.(anomaly);
    if (performance?.reportAnomalies) {
      reporterRef.current?.report({
        message: `[perf:${anomaly.category}] ${anomaly.cause || anomaly.metricName} (${anomaly.value}${anomaly.unit})`,
        category: 'render',
        severity: 'warning',
        source: 'manual',
        timestamp: anomaly.timestamp,
        url: typeof window !== 'undefined' ? window.location.href : undefined,
        metadata: {
          performanceAnomaly: true,
          ...anomaly,
        },
      });
    }
  }, [performance?.reportAnomalies]);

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
        severity: 'error',
        source: 'window-error',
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
        severity: 'error',
        source: 'unhandled-rejection',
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

  // Console error & warning capture
  const isCapturingConsoleRef = useRef(false);
  const captureConsoleError =
    captureConsole === true ||
    (typeof captureConsole === 'object' && captureConsole !== null && (captureConsole.error ?? true));
  const captureConsoleWarn =
    captureConsole === true ||
    (typeof captureConsole === 'object' && captureConsole !== null && (captureConsole.warn ?? true));

  useEffect(() => {
    if (typeof console === 'undefined' || (!captureConsoleError && !captureConsoleWarn)) {
      return;
    }

    const originalError = console.error;
    const originalWarn = console.warn;

    const captureCall = (
      severity: 'error' | 'warning',
      source: 'console-error' | 'console-warn',
      args: unknown[]
    ) => {
      if (isCapturingConsoleRef.current) {
        return;
      }

      const { message, stack } = formatConsoleArgs(args);
      if (isReactBoundaryNoise(message)) {
        return;
      }

      // Capture caller stack even when console.error/warn was called with strings only
      let resolvedStack = stack;
      if (!resolvedStack) {
        const rawStack = new Error(message).stack;
        if (rawStack) {
          const lines = rawStack.split('\n');
          // Drop Error header + internal captureCall/console wrapper frames
          resolvedStack = [lines[0], ...lines.slice(3)].join('\n');
        }
      }

      isCapturingConsoleRef.current = true;
      try {
        reportError({
          message,
          stack: resolvedStack,
          severity,
          source,
          timestamp: Date.now(),
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
          url: typeof window !== 'undefined' ? window.location.href : undefined,
          sessionId: getSessionId(),
          metadata: {
            type: source,
          },
        });
      } finally {
        isCapturingConsoleRef.current = false;
      }
    };

    if (captureConsoleError) {
      console.error = (...args: unknown[]) => {
        originalError.apply(console, args);
        captureCall('error', 'console-error', args);
      };
    }

    if (captureConsoleWarn) {
      console.warn = (...args: unknown[]) => {
        originalWarn.apply(console, args);
        captureCall('warning', 'console-warn', args);
      };
    }

    return () => {
      if (captureConsoleError) {
        console.error = originalError;
      }
      if (captureConsoleWarn) {
        console.warn = originalWarn;
      }
    };
  }, [captureConsoleError, captureConsoleWarn, reportError, getSessionId]);

  // Network failure capture (fetch & XHR)
  const networkConfig: NetworkCaptureConfig =
    typeof resolvedCaptureNetwork === 'object' && resolvedCaptureNetwork !== null
      ? resolvedCaptureNetwork
      : { enabled: Boolean(resolvedCaptureNetwork) };
  const captureNetworkEnabled = networkConfig.enabled ?? Boolean(resolvedCaptureNetwork);
  const captureFetchEnabled = captureNetworkEnabled && (networkConfig.fetch ?? true);
  const captureXhrEnabled = captureNetworkEnabled && (networkConfig.xhr ?? true);
  const networkMinStatus = networkConfig.minStatus ?? 400;
  const isReportingNetworkRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined' || !captureNetworkEnabled) {
      return;
    }

    const reportNetworkIssue = (
      message: string,
      severity: 'error' | 'warning',
      metadata: Record<string, unknown>,
      stack?: string
    ) => {
      if (isReportingNetworkRef.current) {
        return;
      }
      isReportingNetworkRef.current = true;
      try {
        reportError({
          message,
          stack,
          category: 'network',
          severity,
          source: 'network',
          timestamp: Date.now(),
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
          url: window.location.href,
          sessionId: getSessionId(),
          metadata,
        });
      } finally {
        isReportingNetworkRef.current = false;
      }
    };

    const rawFetch = typeof window.fetch === 'function' ? window.fetch : null;
    if (captureFetchEnabled && rawFetch) {
      window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const requestUrl = resolveFetchUrl(input);
        const method = (
          init?.method ||
          (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
        ).toUpperCase();

        if (
          shouldIgnoreNetworkUrl(
            requestUrl,
            [reporter?.endpoint, autofix?.endpoint, autofix?.applyEndpoint],
            networkConfig.ignoreUrls
          )
        ) {
          return rawFetch.call(window, input, init);
        }

        try {
          const response = await rawFetch.call(window, input, init);
          if (!response.ok && response.status >= networkMinStatus) {
            reportNetworkIssue(
              `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''} (${method} ${requestUrl})`,
              response.status >= 500 ? 'error' : 'warning',
              {
                type: 'fetch-http-error',
                method,
                requestUrl,
                status: response.status,
                statusText: response.statusText,
              }
            );
          }
          return response;
        } catch (err) {
          const errMessage = err instanceof Error ? err.message : String(err);
          const errStack = err instanceof Error ? err.stack : undefined;
          reportNetworkIssue(
            `Network request failed (${method} ${requestUrl}): ${errMessage}`,
            'error',
            {
              type: 'fetch-network-error',
              method,
              requestUrl,
            },
            errStack
          );
          throw err;
        }
      };
    }

    const XHR = typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest : null;
    const originalXhrOpen = XHR ? XHR.prototype.open : null;
    const originalXhrSend = XHR ? XHR.prototype.send : null;
    const xhrMetaMap = new WeakMap<XMLHttpRequest, { method: string; url: string }>();

    if (captureXhrEnabled && XHR && originalXhrOpen && originalXhrSend) {
      XHR.prototype.open = function (
        method: string,
        url: string | URL,
        async?: boolean,
        username?: string | null,
        password?: string | null
      ) {
        xhrMetaMap.set(this, {
          method: (method || 'GET').toUpperCase(),
          url: String(url),
        });
        return originalXhrOpen.call(
          this,
          method,
          url as string,
          async ?? true,
          username ?? null,
          password ?? null
        );
      };

      XHR.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
        const meta = xhrMetaMap.get(this);
        if (
          meta &&
          !shouldIgnoreNetworkUrl(
            meta.url,
            [reporter?.endpoint, autofix?.endpoint, autofix?.applyEndpoint],
            networkConfig.ignoreUrls
          )
        ) {
          const onLoad = () => {
            if (this.status >= networkMinStatus) {
              reportNetworkIssue(
                `HTTP ${this.status}${this.statusText ? ` ${this.statusText}` : ''} (${meta.method} ${meta.url})`,
                this.status >= 500 ? 'error' : 'warning',
                {
                  type: 'xhr-http-error',
                  method: meta.method,
                  requestUrl: meta.url,
                  status: this.status,
                  statusText: this.statusText,
                }
              );
            }
            cleanup();
          };
          const onError = () => {
            reportNetworkIssue(
              `Network request failed (${meta.method} ${meta.url})`,
              'error',
              {
                type: 'xhr-network-error',
                method: meta.method,
                requestUrl: meta.url,
                status: this.status || 0,
              }
            );
            cleanup();
          };
          const cleanup = () => {
            this.removeEventListener('load', onLoad);
            this.removeEventListener('error', onError);
          };
          this.addEventListener('load', onLoad);
          this.addEventListener('error', onError);
        }
        return originalXhrSend.call(this, body);
      };
    }

    return () => {
      if (captureFetchEnabled && rawFetch) {
        window.fetch = rawFetch;
      }
      if (captureXhrEnabled && XHR && originalXhrOpen && originalXhrSend) {
        XHR.prototype.open = originalXhrOpen;
        XHR.prototype.send = originalXhrSend;
      }
    };
  }, [
    captureNetworkEnabled,
    captureFetchEnabled,
    captureXhrEnabled,
    networkMinStatus,
    networkConfig.ignoreUrls,
    reporter?.endpoint,
    autofix?.endpoint,
    autofix?.applyEndpoint,
    reportError,
    getSessionId,
  ]);

  // One-time dev startup confirmation in browser console
  useEffect(() => {
    if (!debug || typeof window === 'undefined' || typeof console === 'undefined') {
      return;
    }
    const consoleTargets = [
      captureConsoleError ? 'console.error' : null,
      captureConsoleWarn ? 'console.warn' : null,
      captureNetworkEnabled ? 'network' : null,
    ].filter(Boolean);
    const consoleSummary = consoleTargets.length > 0 ? `, and ${consoleTargets.join(' / ')}` : '';
    console.info(
      `[react-safeguard] Active — watching render errors, unhandled rejections${consoleSummary}.`
    );
  }, [debug, captureConsoleError, captureConsoleWarn, captureNetworkEnabled]);

  // Start/stop layout watcher (opt-in: enabled === true)
  useEffect(() => {
    const instance = layoutWatcherRef.current;
    if (!instance) return;

    if (resolvedLayoutWatcherEnabled) {
      instance.start();
    } else {
      instance.stop();
    }

    return () => {
      instance.stop();
    };
  }, [resolvedLayoutWatcherEnabled]);

  // Start/stop auto-correct (opt-in: enabled === true)
  useEffect(() => {
    const instance = autoCorrectRef.current;
    if (!instance) return;

    if (resolvedAutoCorrectEnabled) {
      instance.start();
    } else {
      instance.stop();
    }

    return () => {
      instance.stop();
    };
  }, [resolvedAutoCorrectEnabled]);

  // Start/stop opt-in PerformanceMonitor
  useEffect(() => {
    if (!resolvedPerformanceEnabled) return;

    const monitor = new PerformanceMonitor({
      enabled: true,
      threshold: performance?.longTaskMs ?? 50,
      maxEntries: performance?.maxEntries ?? 100,
      longTaskMs: performance?.longTaskMs,
      inpMs: performance?.inpMs,
      largeChunkKb: performance?.largeChunkKb,
      domNodeThreshold: performance?.domNodeThreshold,
      domCheckIntervalMs: performance?.domCheckIntervalMs,
      memoryGrowthMb: performance?.memoryGrowthMb,
      memoryCheckIntervalMs: performance?.memoryCheckIntervalMs,
      onAnomaly: (anomaly) => {
        reportPerformanceAnomaly(anomaly);
      },
    });

    return () => {
      monitor.disconnect();
    };
  }, [
    resolvedPerformanceEnabled,
    performance?.longTaskMs,
    performance?.inpMs,
    performance?.largeChunkKb,
    performance?.domNodeThreshold,
    performance?.domCheckIntervalMs,
    performance?.memoryGrowthMb,
    performance?.memoryCheckIntervalMs,
    performance?.maxEntries,
    reportPerformanceAnomaly,
  ]);

  const clearIssues = useCallback(() => {
    dispatch({ type: 'RESET_STATE' });
  }, []);

  const saveContentSnapshot = useCallback(() => {
    autoCorrectRef.current?.saveContentSnapshot();
  }, []);

  const triggerWhitePageFix = useCallback(() => {
    autoCorrectRef.current?.runWhitePageCheck();
  }, []);

  const triggerPageBreakFix = useCallback((element: Element) => {
    autoCorrectRef.current?.checkElementBreak(element);
  }, []);

  // Context value
  const contextValue: GuardianContextValue = {
    reportError,
    reportAnomaly,
    reportPerformanceAnomaly,
    triggerRecovery,
    clearIssues,
    isRecovering: state.isRecovering,
    errorCount: state.errorCount,
    anomalyCount: state.anomalyCount,
    performanceAnomalyCount: state.performanceAnomalyCount,
    errors: state.errors,
    anomalies: state.anomalies,
    performanceAnomalies: state.performanceAnomalies,
    lastError: state.lastError,
    lastAnomaly: state.lastAnomaly,
    lastPerformanceAnomaly: state.lastPerformanceAnomaly,
    autoCorrectCount: state.autoCorrectCount,
    lastAutoCorrect: state.lastAutoCorrect,
    saveContentSnapshot,
    triggerWhitePageFix,
    triggerPageBreakFix,
    autofix,
    performanceConfig: performance,
  };

  const devOverlayProps: GuardianDevOverlayProps | null =
    typeof resolvedDevOverlay === 'object' && resolvedDevOverlay !== null
      ? resolvedDevOverlay
      : resolvedDevOverlay
        ? {}
        : null;

  return (
    <GuardianContext.Provider value={contextValue}>
      {children}
      {devOverlayProps && <GuardianDevOverlay {...devOverlayProps} />}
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
