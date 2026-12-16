import { PerformanceAnomaly, PerformanceAnomalyCategory } from '../types';

/**
 * Performance monitoring utilities
 */

export interface PerformanceMetrics {
  name: string;
  duration: number;
  timestamp: number;
  metadata?: Record<string, any>;
}

export interface PerformanceConfig {
  enabled: boolean;
  threshold: number; // Report if operation takes longer than this (ms)
  maxEntries: number; // Maximum number of entries to keep
  longTaskMs?: number;
  inpMs?: number;
  largeChunkKb?: number;
  layoutShiftThreshold?: number;
  domNodeThreshold?: number;
  domCheckIntervalMs?: number;
  memoryGrowthMb?: number;
  memoryCheckIntervalMs?: number;
  onMetric?: (metric: PerformanceMetrics) => void;
  onAnomaly?: (anomaly: PerformanceAnomaly) => void;
}

export interface PerformanceSuggestionContext {
  component?: string;
  changedProps?: string[];
  hasUnstableRefs?: boolean;
  chunkName?: string;
  nodeCount?: number;
  scriptName?: string;
}

/**
 * Returns a concise, actionable fix suggestion for a detected performance bottleneck.
 */
export function getPerformanceFixSuggestion(
  category: PerformanceAnomalyCategory,
  context?: PerformanceSuggestionContext
): string {
  const componentLabel = context?.component || 'this component';
  const propsList = context?.changedProps?.length
    ? context.changedProps.map((p) => `\`${p}\``).join(', ')
    : '';

  switch (category) {
    case 'slow-render':
      return `Memoize expensive computations in ${componentLabel} with useMemo, defer non-urgent updates with useTransition, or code-split heavy children with React.lazy.`;
    case 'render-storm':
      if (propsList && context?.hasUnstableRefs) {
        return `Stabilize ${propsList} with useCallback/useMemo in the parent (or enable React Compiler) and wrap ${componentLabel} in React.memo to stop cascading re-renders.`;
      }
      if (propsList) {
        return `Inspect why ${propsList} changed frequently in ${componentLabel}; colocate state lower in the tree or split context providers.`;
      }
      return `Colocate fast-changing state closer to leaf components or split Context state/actions to stop cascading re-renders in ${componentLabel}.`;
    case 'long-task':
      return 'Break up synchronous main-thread work (>50ms) by chunking loops, virtualizing heavy lists, or offloading heavy parsing/filtering to a Web Worker.';
    case 'loaf':
      return context?.scriptName
        ? `Long Animation Frame caused by ${context.scriptName}. Defer non-urgent callbacks with startTransition/requestIdleCallback or split heavy work into smaller tasks.`
        : 'Long Animation Frame stalled rendering. Defer non-urgent callbacks with startTransition/requestIdleCallback and avoid synchronous layout thrashing.';
    case 'context-churn':
      return `Memoize the ${componentLabel} Provider value with useMemo and split fast-changing state from stable action callbacks into separate Contexts.`;
    case 'memory-leak':
      return 'Potential JS heap growth detected. Verify useEffect cleanup functions remove event listeners, intervals, observers, and stale cache/subscription references.';
    case 'inp':
      return 'Keep click/input handlers lightweight: defer non-urgent UI updates with startTransition/requestAnimationFrame and avoid synchronous layout reads/writes.';
    case 'layout-shift':
      return 'Reserve explicit width/height or aspect-ratio on media/skeleton containers and avoid inserting content above existing viewport elements.';
    case 'large-chunk':
      return context?.chunkName
        ? `Split ${context.chunkName} into smaller route/feature chunks with React.lazy + <Suspense> and audit large dependencies in your bundle analyzer.`
        : 'Split large JS chunks with React.lazy + <Suspense> and audit heavy dependencies in your bundle analyzer.';
    case 'dom-bloat':
      return `Virtualize ${componentLabel}${context?.nodeCount ? ` (${context.nodeCount} DOM nodes)` : ''} using @tanstack/react-virtual or react-window instead of rendering all items at once.`;
    default:
      return 'Profile this interaction in React DevTools Profiler to isolate unnecessary renders or main-thread work.';
  }
}

export class PerformanceMonitor {
  private config: PerformanceConfig;
  private metrics: PerformanceMetrics[] = [];
  private observers: PerformanceObserver[] = [];
  private domTimer: ReturnType<typeof setInterval> | null = null;
  private memoryTimer: ReturnType<typeof setInterval> | null = null;
  private baselineHeapBytes: number | null = null;
  private lastAnomalyAt: Map<string, number> = new Map();
  private readonly anomalyCooldownMs = 3000;

  constructor(config: PerformanceConfig) {
    this.config = config;
    
    if (this.config.enabled) {
      this.setupObservers();
      this.setupDomBloatWatcher();
      this.setupMemoryWatcher();
    }
  }

  /**
   * Measure a synchronous operation
   */
  measure<T>(name: string, operation: () => T, metadata?: Record<string, any>): T {
    if (!this.config.enabled) {
      return operation();
    }

    const start = performance.now();
    const result = operation();
    const duration = performance.now() - start;

    this.recordMetric({
      name,
      duration,
      timestamp: Date.now(),
      metadata
    });

    return result;
  }

  /**
   * Measure an asynchronous operation
   */
  async measureAsync<T>(
    name: string, 
    operation: () => Promise<T>, 
    metadata?: Record<string, any>
  ): Promise<T> {
    if (!this.config.enabled) {
      return operation();
    }

    const start = performance.now();
    const result = await operation();
    const duration = performance.now() - start;

    this.recordMetric({
      name,
      duration,
      timestamp: Date.now(),
      metadata
    });

    return result;
  }

  /**
   * Start a performance mark
   */
  startMark(name: string): void {
    if (!this.config.enabled) return;
    performance.mark(`${name}-start`);
  }

  /**
   * End a performance mark and measure duration
   */
  endMark(name: string, metadata?: Record<string, any>): number {
    if (!this.config.enabled) return 0;

    performance.mark(`${name}-end`);
    performance.measure(name, `${name}-start`, `${name}-end`);

    const entries = performance.getEntriesByName(name, 'measure');
    const duration = entries.length > 0 ? entries[entries.length - 1].duration : 0;

    this.recordMetric({
      name,
      duration,
      timestamp: Date.now(),
      metadata
    });

    // Clean up marks
    performance.clearMarks(`${name}-start`);
    performance.clearMarks(`${name}-end`);
    performance.clearMeasures(name);

    return duration;
  }

  /**
   * Record a performance metric
   */
  recordMetric(metric: PerformanceMetrics): void {
    this.metrics.push(metric);

    // Keep only the most recent entries
    if (this.metrics.length > this.config.maxEntries) {
      this.metrics = this.metrics.slice(-this.config.maxEntries);
    }

    // Report if threshold is exceeded
    if (metric.duration > this.config.threshold) {
      this.config.onMetric?.(metric);
    }
  }

  /**
   * Get performance metrics
   */
  getMetrics(): PerformanceMetrics[] {
    return [...this.metrics];
  }

  /**
   * Get metrics by name
   */
  getMetricsByName(name: string): PerformanceMetrics[] {
    return this.metrics.filter(metric => metric.name === name);
  }

  /**
   * Get average duration for a metric
   */
  getAverageDuration(name: string): number {
    const metrics = this.getMetricsByName(name);
    if (metrics.length === 0) return 0;

    const total = metrics.reduce((sum, metric) => sum + metric.duration, 0);
    return total / metrics.length;
  }

  /**
   * Clear all metrics
   */
  clearMetrics(): void {
    this.metrics = [];
  }

  private emitAnomaly(anomaly: PerformanceAnomaly, dedupeKey: string): void {
    const now = Date.now();
    const last = this.lastAnomalyAt.get(dedupeKey) ?? 0;
    if (now - last < this.anomalyCooldownMs) {
      return;
    }
    this.lastAnomalyAt.set(dedupeKey, now);
    this.config.onAnomaly?.(anomaly);
  }

  /**
   * Setup performance observers
   */
  private setupObservers(): void {
    if (typeof window === 'undefined' || !('PerformanceObserver' in window)) {
      return;
    }

    const longTaskThreshold = this.config.longTaskMs ?? Math.max(this.config.threshold, 50);
    const inpThreshold = this.config.inpMs ?? 200;
    const largeChunkKb = this.config.largeChunkKb ?? 250;
    const layoutShiftThreshold = this.config.layoutShiftThreshold ?? 0.1;

    // Observe long tasks
    try {
      const longTaskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          this.recordMetric({
            name: 'long-task',
            duration: entry.duration,
            timestamp: Date.now(),
            metadata: {
              type: 'long-task',
              startTime: entry.startTime
            }
          });

          if (entry.duration >= longTaskThreshold) {
            const rounded = Math.round(entry.duration);
            this.emitAnomaly({
              category: 'long-task',
              severity: rounded >= 200 ? 'critical' : rounded >= 100 ? 'high' : 'medium',
              metricName: 'Long Task',
              value: rounded,
              threshold: longTaskThreshold,
              unit: 'ms',
              cause: `Main thread blocked for ${rounded}ms`,
              suggestion: getPerformanceFixSuggestion('long-task'),
              timestamp: Date.now(),
              metadata: { startTime: entry.startTime }
            }, 'long-task');
          }
        }
      });

      longTaskObserver.observe({ entryTypes: ['longtask'] });
      this.observers.push(longTaskObserver);
    } catch {
      // Long task observer not supported in this environment
    }

    // Observe layout shifts
    try {
      const layoutShiftObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const layoutShiftEntry = entry as any;
          if (layoutShiftEntry.hadRecentInput) return;

          this.recordMetric({
            name: 'layout-shift',
            duration: layoutShiftEntry.value,
            timestamp: Date.now(),
            metadata: {
              type: 'layout-shift',
              value: layoutShiftEntry.value,
              sources: layoutShiftEntry.sources
            }
          });

          if (layoutShiftEntry.value >= layoutShiftThreshold) {
            const score = Number(layoutShiftEntry.value.toFixed(3));
            this.emitAnomaly({
              category: 'layout-shift',
              severity: score >= 0.25 ? 'high' : 'medium',
              metricName: 'Layout Shift (CLS)',
              value: score,
              threshold: layoutShiftThreshold,
              unit: 'score',
              cause: `Unexpected layout shift score ${score}`,
              suggestion: getPerformanceFixSuggestion('layout-shift'),
              timestamp: Date.now(),
            }, 'layout-shift');
          }
        }
      });

      layoutShiftObserver.observe({ entryTypes: ['layout-shift'] });
      this.observers.push(layoutShiftObserver);
    } catch {
      // Layout shift observer not supported in this environment
    }

    // Observe slow interaction events (INP proxy)
    try {
      const eventObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const eventEntry = entry as any;
          if (!eventEntry.interactionId) continue;
          if (entry.duration >= inpThreshold) {
            const rounded = Math.round(entry.duration);
            this.emitAnomaly({
              category: 'inp',
              severity: rounded >= 500 ? 'critical' : rounded >= 300 ? 'high' : 'medium',
              metricName: `Slow Interaction (${entry.name})`,
              value: rounded,
              threshold: inpThreshold,
              unit: 'ms',
              cause: `User interaction "${entry.name}" took ${rounded}ms before next paint`,
              suggestion: getPerformanceFixSuggestion('inp'),
              timestamp: Date.now(),
              metadata: { eventName: entry.name }
            }, `inp:${entry.name}`);
          }
        }
      });

      eventObserver.observe({ type: 'event', buffered: false, durationThreshold: inpThreshold } as any);
      this.observers.push(eventObserver);
    } catch {
      // Event timing observer not supported in this environment
    }

    // Observe large JS resource chunks
    try {
      const resourceObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const res = entry as PerformanceResourceTiming;
          if (res.initiatorType !== 'script' && !res.name.endsWith('.js')) continue;
          const sizeBytes = res.transferSize || res.encodedBodySize || 0;
          const sizeKb = Math.round(sizeBytes / 1024);
          if (sizeKb >= largeChunkKb) {
            const chunkName = res.name.split('/').pop()?.split('?')[0] || res.name;
            this.emitAnomaly({
              category: 'large-chunk',
              severity: sizeKb >= largeChunkKb * 2 ? 'high' : 'medium',
              metricName: `Large JS Chunk (${chunkName})`,
              value: sizeKb,
              threshold: largeChunkKb,
              unit: 'kb',
              cause: `Script "${chunkName}" transferred ${sizeKb}KB`,
              suggestion: getPerformanceFixSuggestion('large-chunk', { chunkName }),
              timestamp: Date.now(),
              metadata: { url: res.name, duration: Math.round(res.duration) }
            }, `large-chunk:${chunkName}`);
          }
        }
      });

      resourceObserver.observe({ entryTypes: ['resource'] });
      this.observers.push(resourceObserver);
    } catch {
      // Resource observer not supported in this environment
    }

    // Observe Long Animation Frames (LoAF) for script-level stall attribution (Chromium)
    try {
      const loafObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const loafEntry = entry as any;
          if (entry.duration < longTaskThreshold) continue;
          const scripts: any[] = Array.isArray(loafEntry.scripts) ? loafEntry.scripts : [];
          const topScript = scripts.reduce<any>(
            (best, s) => (!best || (s?.duration ?? 0) > (best?.duration ?? 0) ? s : best),
            null
          );
          const rawUrl = topScript?.sourceURL || topScript?.invoker || '';
          const scriptName = rawUrl
            ? String(rawUrl).split('/').pop()?.split('?')[0] || String(rawUrl)
            : undefined;
          const rounded = Math.round(entry.duration);

          this.emitAnomaly({
            category: 'loaf',
            severity: rounded >= 200 ? 'critical' : rounded >= 100 ? 'high' : 'medium',
            component: scriptName,
            metricName: 'Long Animation Frame',
            value: rounded,
            threshold: longTaskThreshold,
            unit: 'ms',
            cause: scriptName
              ? `Frame stalled ${rounded}ms; top contributor: ${scriptName}`
              : `Frame stalled for ${rounded}ms`,
            suggestion: getPerformanceFixSuggestion('loaf', { scriptName }),
            timestamp: Date.now(),
            metadata: {
              scriptName,
              invoker: topScript?.invoker,
              blockingDuration: loafEntry.blockingDuration,
            },
          }, `loaf:${scriptName || 'main'}`);
        }
      });

      loafObserver.observe({ type: 'long-animation-frame', buffered: false } as any);
      this.observers.push(loafObserver);
    } catch {
      // Long Animation Frame observer not supported in this environment
    }
  }

  /**
   * Inspects list/table containers and document body for excessive DOM node counts.
   */
  checkDomBloat(): PerformanceAnomaly | null {
    if (typeof document === 'undefined' || !document.body) {
      return null;
    }

    const threshold = this.config.domNodeThreshold ?? 1500;
    const containers = document.querySelectorAll('table, tbody, ul, ol, [role="grid"], [role="list"]');
    let worstElement: Element | null = null;
    let worstCount = 0;

    containers.forEach((el) => {
      const count = el.children.length;
      if (count >= threshold && count > worstCount) {
        worstCount = count;
        worstElement = el;
      }
    });

    if (worstElement && worstCount >= threshold) {
      const el = worstElement as Element;
      const label = el.id
        ? `#${el.id}`
        : el.className && typeof el.className === 'string'
          ? `${el.tagName.toLowerCase()}.${el.className.trim().split(/\s+/)[0]}`
          : el.tagName.toLowerCase();

      const anomaly: PerformanceAnomaly = {
        category: 'dom-bloat',
        severity: worstCount >= threshold * 2 ? 'critical' : 'high',
        component: label,
        metricName: 'Unbounded DOM List',
        value: worstCount,
        threshold,
        unit: 'count',
        cause: `Container "${label}" rendered ${worstCount} direct child nodes without virtualization`,
        suggestion: getPerformanceFixSuggestion('dom-bloat', {
          component: label,
          nodeCount: worstCount,
        }),
        timestamp: Date.now(),
        metadata: { selector: label, nodeCount: worstCount },
      };
      this.emitAnomaly(anomaly, `dom-bloat:${label}`);
      return anomaly;
    }

    return null;
  }

  private setupDomBloatWatcher(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const intervalMs = this.config.domCheckIntervalMs ?? 5000;
    if (intervalMs <= 0) return;

    this.domTimer = setInterval(() => {
      this.checkDomBloat();
    }, intervalMs);
  }

  /**
   * Samples Chromium performance.memory to detect sustained JS heap growth.
   */
  checkMemoryGrowth(): PerformanceAnomaly | null {
    if (typeof performance === 'undefined') {
      return null;
    }
    const mem = (performance as any).memory;
    if (!mem || typeof mem.usedJSHeapSize !== 'number') {
      return null;
    }

    if (this.baselineHeapBytes === null) {
      this.baselineHeapBytes = mem.usedJSHeapSize;
      return null;
    }

    const growthMb = Math.round((mem.usedJSHeapSize - this.baselineHeapBytes) / (1024 * 1024));
    const thresholdMb = this.config.memoryGrowthMb ?? 50;

    if (growthMb >= thresholdMb) {
      const anomaly: PerformanceAnomaly = {
        category: 'memory-leak',
        severity: growthMb >= thresholdMb * 2 ? 'critical' : 'high',
        metricName: 'JS Heap Growth',
        value: growthMb,
        threshold: thresholdMb,
        unit: 'mb',
        cause: `JS heap grew by ${growthMb}MB above baseline`,
        suggestion: getPerformanceFixSuggestion('memory-leak'),
        timestamp: Date.now(),
        metadata: {
          usedHeapMb: Math.round(mem.usedJSHeapSize / (1024 * 1024)),
          baselineHeapMb: Math.round(this.baselineHeapBytes / (1024 * 1024)),
        },
      };
      this.emitAnomaly(anomaly, 'memory-leak');
      return anomaly;
    }

    return null;
  }

  private setupMemoryWatcher(): void {
    if (typeof window === 'undefined' || typeof performance === 'undefined') {
      return;
    }
    if (!(performance as any).memory) {
      return;
    }
    const intervalMs = this.config.memoryCheckIntervalMs ?? 15000;
    if (intervalMs <= 0) return;

    this.checkMemoryGrowth(); // Capture initial baseline
    this.memoryTimer = setInterval(() => {
      this.checkMemoryGrowth();
    }, intervalMs);
  }

  /**
   * Disconnect all observers
   */
  disconnect(): void {
    this.observers.forEach(observer => observer.disconnect());
    this.observers = [];
    if (this.domTimer) {
      clearInterval(this.domTimer);
      this.domTimer = null;
    }
    if (this.memoryTimer) {
      clearInterval(this.memoryTimer);
      this.memoryTimer = null;
    }
  }
}
