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

// Hooks
export { 
  useGuardian, 
  useErrorReporting, 
  useLayoutMonitoring, 
  useRecovery, 
  usePerformanceMonitoring,
  useAutoCorrect
} from './useGuardian';

// Core classes (for advanced usage)
export { Reporter } from './Reporter';
export { LayoutWatcher } from './LayoutWatcher';
export { RecoveryEngine } from './RecoveryEngine';
export { AutoCorrect } from './AutoCorrect';
export { formatAIPrompt, classifyError, extractErrorInsight, getFixSuggestion } from './utils/aiPrompt';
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
export type {
  GuardianError,
  GuardianErrorCategory,
  GuardianErrorSource,
  ConsoleCaptureConfig,
  NetworkCaptureConfig,
  GuardianPreset,
  LayoutAnomaly,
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
export const VERSION = '1.6.1';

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
