'use client';

import React, { ReactNode, Suspense, useEffect, useRef } from 'react';
import { useOptionalGuardianContext } from './GuardianProvider';
import { PerformanceAnomaly } from './types';
import { getPerformanceFixSuggestion } from './utils/performance';

export interface LazyGuardianProps {
  /** Identifier for the lazy-loaded boundary or route chunk. */
  id: string;
  children: ReactNode;
  /** Fallback UI rendered while the lazy component or data suspends. */
  fallback?: ReactNode;
  /** Override whether timing is active (defaults to provider performance.enabled, or true when standalone in non-production). */
  enabled?: boolean;
  /** Threshold in ms above which a lazy chunk load is flagged (default: 1000ms). */
  slowChunkMs?: number;
  /** Optional callback invoked when the lazy boundary exceeds slowChunkMs. */
  onAnomaly?: (anomaly: PerformanceAnomaly) => void;
}

const FallbackTimer: React.FC<{ onFallbackStart: (t: number) => void; fallback: ReactNode }> = ({
  onFallbackStart,
  fallback,
}) => {
  useEffect(() => {
    onFallbackStart(typeof performance !== 'undefined' ? performance.now() : Date.now());
  }, [onFallbackStart]);

  return <>{fallback}</>;
};

const ResolvedTimer: React.FC<{ onResolved: (t: number) => void; children: ReactNode }> = ({
  onResolved,
  children,
}) => {
  useEffect(() => {
    onResolved(typeof performance !== 'undefined' ? performance.now() : Date.now());
  }, [onResolved]);

  return <>{children}</>;
};

/**
 * Wraps <Suspense> / React.lazy boundaries to measure chunk load latency from
 * fallback mount to resolved child mount, reporting slow chunks with fix ideas.
 */
export const LazyGuardian: React.FC<LazyGuardianProps> = ({
  id,
  children,
  fallback = null,
  enabled,
  slowChunkMs,
  onAnomaly,
}) => {
  const ctx = useOptionalGuardianContext();
  const perfConfig = ctx?.performanceConfig;

  const isEnabled =
    enabled ??
    perfConfig?.enabled ??
    (ctx ? false : process.env.NODE_ENV !== 'production');

  const resolvedThreshold = slowChunkMs ?? perfConfig?.slowChunkMs ?? 1000;
  const fallbackStartRef = useRef<number | null>(null);
  const reportedRef = useRef(false);

  const handleFallbackStart = useRef((t: number) => {
    if (fallbackStartRef.current === null) {
      fallbackStartRef.current = t;
    }
  }).current;

  const handleResolved = (resolvedAt: number) => {
    if (!isEnabled || reportedRef.current || fallbackStartRef.current === null) {
      return;
    }

    const duration = Math.round(resolvedAt - fallbackStartRef.current);
    if (duration >= resolvedThreshold) {
      reportedRef.current = true;
      const anomaly: PerformanceAnomaly = {
        category: 'large-chunk',
        severity: duration >= resolvedThreshold * 2 ? 'high' : 'medium',
        component: id,
        metricName: `Slow Lazy Chunk (${id})`,
        value: duration,
        threshold: resolvedThreshold,
        unit: 'ms',
        cause: `Lazy boundary "${id}" suspended for ${duration}ms before mounting`,
        suggestion: getPerformanceFixSuggestion('large-chunk', { chunkName: id }),
        timestamp: Date.now(),
        metadata: { durationMs: duration },
      };

      onAnomaly?.(anomaly);
      ctx?.reportPerformanceAnomaly?.(anomaly);
    }
  };

  if (!isEnabled) {
    return <Suspense fallback={fallback}>{children}</Suspense>;
  }

  return (
    <Suspense
      fallback={
        <FallbackTimer onFallbackStart={handleFallbackStart} fallback={fallback} />
      }
    >
      <ResolvedTimer onResolved={handleResolved}>{children}</ResolvedTimer>
    </Suspense>
  );
};
