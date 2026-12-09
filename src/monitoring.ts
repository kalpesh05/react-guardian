'use client';

// Dedicated monitoring and auto-correct subpath entry: react-safeguard/monitoring
export { LayoutWatcher } from './LayoutWatcher';
export { AutoCorrect } from './AutoCorrect';
export {
  useLayoutMonitoring,
  useAutoCorrect,
  usePerformanceMonitoring,
} from './useGuardian';

export type {
  LayoutAnomaly,
  LayoutWatcherConfig,
  AutoCorrectConfig,
  AutoCorrectAction,
  AutoCorrectStrategy,
} from './types';
