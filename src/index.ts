'use client';

// Main exports for react-safeguard package

// Core components
export { GuardianProvider, useGuardianContext } from './GuardianProvider';
export { withGuardian } from './withGuardian';
export {
  SmartBoundary,
  SmartBoundary as SafeSection,
  withSmartBoundary,
  useErrorReporting as useErrorReportingFromBoundary
} from './SmartBoundary';
export { GuardianDevOverlay } from './GuardianDevOverlay';
export { RenderGuardian } from './RenderGuardian';
export { LazyGuardian } from './LazyGuardian';

// Hooks
export { 
  useGuardian, 
  useErrorReporting, 
  useLayoutMonitoring, 
  useRecovery, 
  usePerformanceMonitoring,
  useRenderTrace,
  useContextTrace,
  useAutoCorrect
} from './useGuardian';

// Core classes (for advanced usage)
export { Reporter } from './Reporter';
export { LayoutWatcher } from './LayoutWatcher';
export { RecoveryEngine } from './RecoveryEngine';
export { AutoCorrect } from './AutoCorrect';
export { PerformanceMonitor, getPerformanceFixSuggestion } from './utils/performance';
export { formatAIPrompt, formatPerformanceAIPrompt, classifyError, extractErrorInsight, getFixSuggestion } from './utils/aiPrompt';
export {
  createFormaReporter,
  mapGuardianErrorToFormaPayload,
  mapFormaResultToAutofixSuggestion
} from './adapters/forma';

// Types
export type {
  FormaErrorPayload,
  FormaFixResult,
  FormaReporterOptions
} from './adapters/forma';
export type { ErrorInsight, FormatAIPromptOptions } from './utils/aiPrompt';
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
  GuardianError,
  GuardianErrorCategory,
  GuardianErrorSource,
  ConsoleCaptureConfig,
  NetworkCaptureConfig,
  GuardianPreset,
  LayoutAnomaly,
  PerformanceAnomaly,
  PerformanceAnomalyCategory,
  PerformanceWatcherConfig,
  RecoveryAction,
  RecoveryStrategy,
  ReporterConfig,
  GuardianContextValue,
  GuardianProviderProps,
  GuardianDevOverlayProps,
  SmartBoundaryProps,
  LayoutWatcherConfig,
  RecoveryEngineConfig,
  UseGuardianReturn,
  GuardianEvent,
  AutofixSuggestion,
  AutofixConfig,
  AutoCorrectConfig,
  AutoCorrectAction,
  AutoCorrectStrategy
} from './types';

// Version
export const VERSION = '1.7.0';

// Default export for convenience
// export default {
//   GuardianProvider,
//   SmartBoundary,
//   useGuardian,
//   useErrorReporting,
//   useLayoutMonitoring,
//   useRecovery,
//   usePerformanceMonitoring,
//   useAutoCorrect,
//   withSmartBoundary,
//   VERSION
// };
