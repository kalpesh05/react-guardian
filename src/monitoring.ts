'use client';

// Dedicated monitoring and auto-correct subpath entry: react-safeguard/monitoring
export { LayoutWatcher } from './LayoutWatcher';
export { AutoCorrect } from './AutoCorrect';
export { RenderGuardian } from './RenderGuardian';
export { LazyGuardian } from './LazyGuardian';
export { PerformanceMonitor, getPerformanceFixSuggestion } from './utils/performance';
export {
  useLayoutMonitoring,
  useAutoCorrect,
  usePerformanceMonitoring,
  useRenderTrace,
  useContextTrace,
} from './useGuardian';

export type { RenderGuardianProps } from './RenderGuardian';
export type { LazyGuardianProps } from './LazyGuardian';
export type {
  RenderTraceOptions,
  RenderTraceResult,
  ContextTraceOptions,
  ContextTraceResult,
} from './useGuardian';
export type { PerformanceConfig, PerformanceMetrics, PerformanceSuggestionContext } from './utils/performance';
export type {
  LayoutAnomaly,
  LayoutWatcherConfig,
  AutoCorrectConfig,
  AutoCorrectAction,
  AutoCorrectStrategy,
  PerformanceAnomaly,
  PerformanceAnomalyCategory,
  PerformanceWatcherConfig,
} from './types';
