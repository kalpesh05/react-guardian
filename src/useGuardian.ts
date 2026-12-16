'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useGuardianContext, useOptionalGuardianContext } from './GuardianProvider';
import {
  UseGuardianReturn,
  GuardianError,
  LayoutAnomaly,
  RecoveryAction,
  PerformanceAnomaly,
} from './types';
import { getPerformanceFixSuggestion } from './utils/performance';

/**
 * Main hook for accessing Guardian functionality
 * Provides easy access to error reporting, anomaly detection, and recovery features
 */
export const useGuardian = (): UseGuardianReturn => {
  const context = useGuardianContext();

  // Enhanced error reporting with automatic metadata
  const reportError = useCallback((error: Partial<GuardianError>) => {
    const enhancedError: GuardianError = {
      message: error.message || 'Unknown error',
      stack: error.stack,
      timestamp: error.timestamp || Date.now(),
      userAgent: error.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : undefined),
      url: error.url || (typeof window !== 'undefined' ? window.location.href : undefined),
      sessionId: error.sessionId || getSessionId(),
      userId: error.userId,
      componentStack: error.componentStack,
      errorBoundary: error.errorBoundary,
      metadata: {
        ...error.metadata,
        hook: 'useGuardian',
        timestamp: Date.now()
      }
    };

    context.reportError(enhancedError);
  }, [context]);

  // Enhanced anomaly reporting
  const reportAnomaly = useCallback((anomaly: Partial<LayoutAnomaly>) => {
    const enhancedAnomaly: LayoutAnomaly = {
      type: anomaly.type || 'sizing',
      element: anomaly.element || document.body,
      severity: anomaly.severity || 'medium',
      description: anomaly.description || 'Layout anomaly detected',
      timestamp: anomaly.timestamp || Date.now(),
      selector: anomaly.selector || getElementSelector(anomaly.element || document.body),
      computedStyles: anomaly.computedStyles,
      boundingRect: anomaly.boundingRect
    };

    context.reportAnomaly(enhancedAnomaly);
  }, [context]);

  // Enhanced recovery triggering
  const triggerRecovery = useCallback((action: RecoveryAction) => {
    context.triggerRecovery(action);
  }, [context]);

  return {
    reportError,
    reportAnomaly,
    triggerRecovery,
    isRecovering: context.isRecovering,
    errorCount: context.errorCount,
    anomalyCount: context.anomalyCount,
    lastError: context.lastError,
    lastAnomaly: context.lastAnomaly,
    autoCorrectCount: context.autoCorrectCount,
    lastAutoCorrect: context.lastAutoCorrect
  };
};

/**
 * Hook for manual error reporting with additional utilities
 */
export const useErrorReporting = () => {
  const { reportError, errorCount, lastError } = useGuardian();

  const reportAsyncError = useCallback(async (asyncFn: () => Promise<any>, context?: any) => {
    try {
      return await asyncFn();
    } catch (error) {
      reportError({
        message: error instanceof Error ? error.message : 'Async operation failed',
        stack: error instanceof Error ? error.stack : undefined,
        metadata: {
          ...context,
          type: 'async_error'
        }
      });
      throw error;
    }
  }, [reportError]);

  const reportNetworkError = useCallback((url: string, status: number, response?: any) => {
    reportError({
      message: `Network request failed: ${status}`,
      metadata: {
        type: 'network_error',
        url,
        status,
        response
      }
    });
  }, [reportError]);

  const reportValidationError = useCallback((field: string, value: any, rule: string) => {
    reportError({
      message: `Validation failed for ${field}`,
      metadata: {
        type: 'validation_error',
        field,
        value,
        rule
      }
    });
  }, [reportError]);

  return {
    reportError,
    reportAsyncError,
    reportNetworkError,
    reportValidationError,
    errorCount,
    lastError
  };
};

/**
 * Hook for layout monitoring and anomaly detection
 */
export const useLayoutMonitoring = () => {
  const { reportAnomaly, anomalyCount, lastAnomaly } = useGuardian();

  const checkElementAnomaly = useCallback((element: Element) => {
    const rect = element.getBoundingClientRect();
    const computedStyle = window.getComputedStyle(element);

    // Check for common layout issues
    if (rect.width === 0 || rect.height === 0) {
      reportAnomaly({
        type: 'sizing',
        element,
        severity: 'high',
        description: 'Element has zero dimensions',
        selector: getElementSelector(element),
        boundingRect: rect
      });
    }

    if (computedStyle.overflow !== 'visible' && (rect.width > window.innerWidth || rect.height > window.innerHeight)) {
      reportAnomaly({
        type: 'overflow',
        element,
        severity: 'medium',
        description: 'Element overflows viewport',
        selector: getElementSelector(element),
        boundingRect: rect
      });
    }

    if (computedStyle.position === 'absolute' && (rect.left < 0 || rect.top < 0)) {
      reportAnomaly({
        type: 'positioning',
        element,
        severity: 'low',
        description: 'Absolutely positioned element outside viewport',
        selector: getElementSelector(element),
        boundingRect: rect
      });
    }
  }, [reportAnomaly]);

  const monitorElement = useCallback((element: Element, interval = 1000) => {
    const intervalId = setInterval(() => {
      checkElementAnomaly(element);
    }, interval);

    return () => clearInterval(intervalId);
  }, [checkElementAnomaly]);

  return {
    checkElementAnomaly,
    monitorElement,
    reportAnomaly,
    anomalyCount,
    lastAnomaly
  };
};

/**
 * Hook for recovery management
 */
export const useRecovery = () => {
  const { triggerRecovery, isRecovering } = useGuardian();

  const retryOperation = useCallback((operation: () => Promise<any>, maxRetries = 3) => {
    let retryCount = 0;

    const attempt = async (): Promise<any> => {
      try {
        return await operation();
      } catch (error) {
        if (retryCount < maxRetries) {
          retryCount++;
          triggerRecovery({
            strategy: 'retry',
            maxRetries: maxRetries - retryCount
          });
          return attempt();
        }
        throw error;
      }
    };

    return attempt();
  }, [triggerRecovery]);

  const fallbackToDefault = useCallback((fallbackComponent?: React.ComponentType<any>) => {
    triggerRecovery({
      strategy: 'fallback',
      fallbackComponent
    });
  }, [triggerRecovery]);

  const reloadPage = useCallback(() => {
    triggerRecovery({
      strategy: 'reload'
    });
  }, [triggerRecovery]);

  const redirectTo = useCallback((url: string) => {
    triggerRecovery({
      strategy: 'redirect',
      redirectUrl: url
    });
  }, [triggerRecovery]);

  return {
    retryOperation,
    fallbackToDefault,
    reloadPage,
    redirectTo,
    isRecovering
  };
};

/**
 * Hook for performance monitoring
 */
export const usePerformanceMonitoring = () => {
  const { reportError } = useGuardian();

  const measurePerformance = useCallback((name: string, fn: () => any) => {
    const start = performance.now();
    const result = fn();
    const end = performance.now();
    const duration = end - start;

    if (duration > 100) { // Report if operation takes more than 100ms
      reportError({
        message: `Performance issue detected: ${name} took ${duration.toFixed(2)}ms`,
        metadata: {
          type: 'performance_issue',
          operation: name,
          duration,
          threshold: 100
        }
      });
    }

    return result;
  }, [reportError]);

  const measureAsyncPerformance = useCallback(async (name: string, fn: () => Promise<any>) => {
    const start = performance.now();
    const result = await fn();
    const end = performance.now();
    const duration = end - start;

    if (duration > 1000) { // Report if async operation takes more than 1s
      reportError({
        message: `Async performance issue detected: ${name} took ${duration.toFixed(2)}ms`,
        metadata: {
          type: 'async_performance_issue',
          operation: name,
          duration,
          threshold: 1000
        }
      });
    }

    return result;
  }, [reportError]);

  return {
    measurePerformance,
    measureAsyncPerformance
  };
};

export interface RenderTraceOptions {
  /** Override whether tracing is active (defaults to provider performance.enabled, or true in non-production). */
  enabled?: boolean;
  /** Number of renders within windowMs that triggers a render-storm anomaly (default: 8). */
  stormCount?: number;
  /** Sliding window in ms for render-storm detection (default: 1000ms). */
  stormWindowMs?: number;
  /** Cooldown in ms between repeated reports (default: 2000ms). */
  cooldownMs?: number;
  /** Skip deep JSON.stringify prop comparisons; use O(N) top-level shallow key checks only. */
  shallowOnly?: boolean;
  /** Optional callback invoked when unstable props or render storms are detected. */
  onAnomaly?: (anomaly: PerformanceAnomaly) => void;
}

export interface RenderTraceResult {
  renderCount: number;
  changedProps: string[];
  unstableRefProps: string[];
}

function areShallowEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function areValuesEquivalent(a: unknown, b: unknown, shallowOnly = false): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'function' && typeof b === 'function') {
    return a.name === b.name;
  }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    if (shallowOnly) {
      if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
          if (!Object.is(a[i], b[i])) return false;
        }
        return true;
      }
      if (!Array.isArray(a) && !Array.isArray(b)) {
        return areShallowEqual(a as Record<string, unknown>, b as Record<string, unknown>);
      }
      return false;
    }
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Traces component re-renders, identifies which props changed (including unstable
 * inline function/object references), and emits PerformanceAnomaly fix suggestions.
 */
export const useRenderTrace = (
  componentName: string,
  props?: Record<string, any>,
  options?: RenderTraceOptions
): RenderTraceResult => {
  const ctx = useOptionalGuardianContext();
  const perfConfig = ctx?.performanceConfig;
  const isEnabled =
    options?.enabled ??
    perfConfig?.enabled ??
    (process.env.NODE_ENV !== 'production');

  const stormCount = options?.stormCount ?? perfConfig?.renderStormCount ?? 8;
  const stormWindowMs = options?.stormWindowMs ?? perfConfig?.renderStormWindowMs ?? 1000;
  const cooldownMs = options?.cooldownMs ?? 2000;
  const shallowOnly = options?.shallowOnly ?? false;

  const renderCountRef = useRef(0);
  const prevPropsRef = useRef<Record<string, any> | undefined>(undefined);
  const timestampsRef = useRef<number[]>([]);
  const lastReportedAtRef = useRef(0);
  const suppressNextRenderRef = useRef(false);

  if (suppressNextRenderRef.current) {
    suppressNextRenderRef.current = false;
  } else {
    renderCountRef.current += 1;
  }

  const changedProps: string[] = [];
  const unstableRefProps: string[] = [];

  if (isEnabled && props && prevPropsRef.current) {
    const allKeys = new Set([
      ...Object.keys(prevPropsRef.current),
      ...Object.keys(props),
    ]);
    allKeys.forEach((key) => {
      const prevVal = prevPropsRef.current?.[key];
      const nextVal = props[key];
      if (!Object.is(prevVal, nextVal)) {
        changedProps.push(key);
        if (areValuesEquivalent(prevVal, nextVal, shallowOnly)) {
          unstableRefProps.push(key);
        }
      }
    });
  }

  useEffect(() => {
    if (!isEnabled) return;

    prevPropsRef.current = props ? { ...props } : undefined;

    const now = Date.now();
    const windowStart = now - stormWindowMs;
    const recent = timestampsRef.current.filter((t) => t >= windowStart);
    recent.push(now);
    timestampsRef.current = recent;

    if (recent.length >= stormCount && now - lastReportedAtRef.current >= cooldownMs) {
      lastReportedAtRef.current = now;
      const hasUnstableRefs = unstableRefProps.length > 0;
      const causeParts: string[] = [
        `${componentName} re-rendered ${recent.length} times in ${stormWindowMs}ms`,
      ];
      if (unstableRefProps.length > 0) {
        causeParts.push(`unstable refs on: ${unstableRefProps.join(', ')}`);
      } else if (changedProps.length > 0) {
        causeParts.push(`changed props: ${changedProps.join(', ')}`);
      }

      const anomaly: PerformanceAnomaly = {
        category: 'render-storm',
        severity: recent.length >= stormCount * 2 ? 'critical' : 'high',
        component: componentName,
        metricName: 'Re-Render Trace',
        value: recent.length,
        threshold: stormCount,
        unit: 'count',
        changedProps: changedProps.length > 0 ? [...changedProps] : undefined,
        cause: causeParts.join(' — '),
        suggestion: getPerformanceFixSuggestion('render-storm', {
          component: componentName,
          changedProps: unstableRefProps.length > 0 ? unstableRefProps : changedProps,
          hasUnstableRefs,
        }),
        timestamp: now,
        metadata: {
          unstableRefProps: [...unstableRefProps],
          renderCount: renderCountRef.current,
        },
      };

      options?.onAnomaly?.(anomaly);
      if (ctx?.reportPerformanceAnomaly) {
        suppressNextRenderRef.current = true;
        ctx.reportPerformanceAnomaly(anomaly);
      }
    }
  });

  return {
    renderCount: renderCountRef.current,
    changedProps,
    unstableRefProps,
  };
};

/**
 * Hook for auto-correct functionality
 */
export const useAutoCorrect = () => {
  const {
    autoCorrectCount,
    lastAutoCorrect,
    saveContentSnapshot: contextSaveSnapshot,
    triggerWhitePageFix: contextWhitePageFix,
    triggerPageBreakFix: contextPageBreakFix,
  } = useGuardian();

  const saveContentSnapshot = useCallback(() => {
    contextSaveSnapshot?.();
  }, [contextSaveSnapshot]);

  const triggerWhitePageFix = useCallback(() => {
    contextWhitePageFix?.();
  }, [contextWhitePageFix]);

  const triggerPageBreakFix = useCallback((element: Element) => {
    contextPageBreakFix?.(element);
  }, [contextPageBreakFix]);

  return {
    autoCorrectCount,
    lastAutoCorrect,
    saveContentSnapshot,
    triggerWhitePageFix,
    triggerPageBreakFix
  };
};

export interface ContextTraceOptions {
  /** Override whether context churn tracing is active (defaults to provider performance.enabled, or true in non-production). */
  enabled?: boolean;
  /** Number of unstable value reference changes within windowMs before flagging context-churn (default: 3). */
  churnCount?: number;
  /** Sliding window in ms for context-churn detection (default: 2000ms). */
  windowMs?: number;
  /** Cooldown in ms between repeated reports (default: 2000ms). */
  cooldownMs?: number;
  /** Optional callback invoked when context churn is detected. */
  onAnomaly?: (anomaly: PerformanceAnomaly) => void;
}

export interface ContextTraceResult {
  isUnstableValueRef: boolean;
  unstableCount: number;
}

/**
 * Monitors a React Context Provider's `value` prop for unstable object/function
 * references that force all consumers to re-render unnecessarily.
 */
export const useContextTrace = (
  contextName: string,
  value: unknown,
  options?: ContextTraceOptions
): ContextTraceResult => {
  const ctx = useOptionalGuardianContext();
  const perfConfig = ctx?.performanceConfig;
  const isEnabled =
    options?.enabled ??
    perfConfig?.enabled ??
    (process.env.NODE_ENV !== 'production');

  const churnCount = options?.churnCount ?? 3;
  const windowMs = options?.windowMs ?? 2000;
  const cooldownMs = options?.cooldownMs ?? 2000;

  const prevValueRef = useRef<unknown>(undefined);
  const hasPrevRef = useRef(false);
  const timestampsRef = useRef<number[]>([]);
  const lastReportedAtRef = useRef(0);
  const suppressNextRenderRef = useRef(false);

  const isUnstableValueRef =
    isEnabled &&
    hasPrevRef.current &&
    !Object.is(prevValueRef.current, value) &&
    areValuesEquivalent(prevValueRef.current, value);

  useEffect(() => {
    if (!isEnabled) return;
    if (suppressNextRenderRef.current) {
      suppressNextRenderRef.current = false;
      prevValueRef.current = value;
      hasPrevRef.current = true;
      return;
    }

    const wasUnstable =
      hasPrevRef.current &&
      !Object.is(prevValueRef.current, value) &&
      areValuesEquivalent(prevValueRef.current, value);

    prevValueRef.current = value;
    hasPrevRef.current = true;

    if (!wasUnstable) return;

    const now = Date.now();
    const recent = timestampsRef.current.filter((t) => t >= now - windowMs);
    recent.push(now);
    timestampsRef.current = recent;

    if (recent.length >= churnCount && now - lastReportedAtRef.current >= cooldownMs) {
      lastReportedAtRef.current = now;
      const anomaly: PerformanceAnomaly = {
        category: 'context-churn',
        severity: recent.length >= churnCount * 2 ? 'critical' : 'high',
        component: contextName,
        metricName: 'Context Value Churn',
        value: recent.length,
        threshold: churnCount,
        unit: 'count',
        cause: `${contextName} recreated an equivalent value object reference ${recent.length} times in ${windowMs}ms`,
        suggestion: getPerformanceFixSuggestion('context-churn', { component: contextName }),
        timestamp: now,
        metadata: { windowMs },
      };

      options?.onAnomaly?.(anomaly);
      if (ctx?.reportPerformanceAnomaly) {
        suppressNextRenderRef.current = true;
        ctx.reportPerformanceAnomaly(anomaly);
      }
    }
  });

  return {
    isUnstableValueRef,
    unstableCount: timestampsRef.current.length,
  };
};

// Utility functions
function getSessionId(): string {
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
}

function getElementSelector(element: Element): string {
  if (element.id) {
    return `#${element.id}`;
  }
  
  if (element.className) {
    const classes = element.className.split(' ').filter(Boolean);
    if (classes.length > 0) {
      return `.${classes.join('.')}`;
    }
  }
  
  return element.tagName.toLowerCase();
}
