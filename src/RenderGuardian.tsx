'use client';

import React, { Profiler, ReactNode, useCallback, useRef } from 'react';
import { useOptionalGuardianContext } from './GuardianProvider';
import { PerformanceAnomaly } from './types';
import { getPerformanceFixSuggestion } from './utils/performance';

export interface RenderGuardianProps {
  /** Identifier for the profiled subtree (shown in DevOverlay and AI prompts). */
  id: string;
  children: ReactNode;
  /** Override whether profiling is active (defaults to provider performance.enabled, or true in non-production when standalone). */
  enabled?: boolean;
  /** Duration in ms above which a render is flagged as slow (default: 16ms). */
  slowRenderMs?: number;
  /** Number of renders within stormWindowMs that triggers a render-storm alert (default: 10). */
  stormCount?: number;
  /** Sliding window in ms for render-storm detection (default: 1000ms). */
  stormWindowMs?: number;
  /** Cooldown in ms between repeated alerts for the same category (default: 2000ms). */
  cooldownMs?: number;
  /** Optional callback invoked when a render anomaly is detected. */
  onAnomaly?: (anomaly: PerformanceAnomaly) => void;
}

/**
 * Wraps a React subtree with React's built-in <Profiler> to detect slow renders
 * and render storms, emitting structured PerformanceAnomaly events with fix suggestions.
 */
export const RenderGuardian: React.FC<RenderGuardianProps> = ({
  id,
  children,
  enabled,
  slowRenderMs,
  stormCount,
  stormWindowMs,
  cooldownMs = 2000,
  onAnomaly,
}) => {
  const ctx = useOptionalGuardianContext();
  const perfConfig = ctx?.performanceConfig;

  const isEnabled =
    enabled ??
    perfConfig?.enabled ??
    (ctx ? false : process.env.NODE_ENV !== 'production');

  const resolvedSlowRenderMs = slowRenderMs ?? perfConfig?.slowRenderMs ?? 16;
  const resolvedStormCount = stormCount ?? perfConfig?.renderStormCount ?? 10;
  const resolvedStormWindowMs = stormWindowMs ?? perfConfig?.renderStormWindowMs ?? 1000;

  const renderTimestampsRef = useRef<number[]>([]);
  const lastEmittedRef = useRef<Record<string, number>>({});
  const suppressNextRenderRef = useRef(false);

  const emit = useCallback(
    (anomaly: PerformanceAnomaly) => {
      const now = Date.now();
      const key = `${id}:${anomaly.category}`;
      if (now - (lastEmittedRef.current[key] ?? 0) < cooldownMs) {
        return;
      }
      lastEmittedRef.current[key] = now;
      onAnomaly?.(anomaly);

      if (ctx?.reportPerformanceAnomaly) {
        const report = ctx.reportPerformanceAnomaly;
        const schedule =
          typeof queueMicrotask === 'function'
            ? queueMicrotask
            : (fn: () => void) => Promise.resolve().then(fn);
        schedule(() => {
          suppressNextRenderRef.current = true;
          report(anomaly);
        });
      }
    },
    [id, cooldownMs, onAnomaly, ctx]
  );

  const handleRender = useCallback(
    (
      profilerId: string,
      phase: string,
      actualDuration: number,
      baseDuration: number
    ) => {
      if (!isEnabled) return;
      if (suppressNextRenderRef.current) {
        suppressNextRenderRef.current = false;
        return;
      }

      const now = Date.now();
      const roundedActual = Number(actualDuration.toFixed(1));
      const roundedBase = Number(baseDuration.toFixed(1));

      // 1. Slow render detection
      if (actualDuration >= resolvedSlowRenderMs) {
        emit({
          category: 'slow-render',
          severity:
            actualDuration >= resolvedSlowRenderMs * 3
              ? 'critical'
              : actualDuration >= resolvedSlowRenderMs * 2
                ? 'high'
                : 'medium',
          component: profilerId,
          metricName: `Slow Render (${phase})`,
          value: roundedActual,
          threshold: resolvedSlowRenderMs,
          unit: 'ms',
          cause: `${profilerId} spent ${roundedActual}ms during ${phase} (base: ${roundedBase}ms)`,
          suggestion: getPerformanceFixSuggestion('slow-render', { component: profilerId }),
          timestamp: now,
          metadata: { phase, actualDuration: roundedActual, baseDuration: roundedBase },
        });
      }

      // 2. Render storm detection (cascading/rapid re-renders)
      const windowStart = now - resolvedStormWindowMs;
      const recent = renderTimestampsRef.current.filter((t) => t >= windowStart);
      recent.push(now);
      renderTimestampsRef.current = recent;

      if (recent.length >= resolvedStormCount) {
        emit({
          category: 'render-storm',
          severity: recent.length >= resolvedStormCount * 2 ? 'critical' : 'high',
          component: profilerId,
          metricName: 'Render Storm',
          value: recent.length,
          threshold: resolvedStormCount,
          unit: 'count',
          cause: `${profilerId} rendered ${recent.length} times in ${resolvedStormWindowMs}ms`,
          suggestion: getPerformanceFixSuggestion('render-storm', { component: profilerId }),
          timestamp: now,
          metadata: { windowMs: resolvedStormWindowMs, lastDurationMs: roundedActual },
        });
      }
    },
    [isEnabled, resolvedSlowRenderMs, resolvedStormCount, resolvedStormWindowMs, emit]
  );

  if (!isEnabled) {
    return <>{children}</>;
  }

  return (
    <Profiler id={id} onRender={handleRender}>
      {children}
    </Profiler>
  );
};
