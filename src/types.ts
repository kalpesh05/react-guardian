import { ReactNode, ComponentType } from 'react';

// Core error types
export type GuardianErrorCategory = 'chunk-load' | 'network' | 'hydration' | 'render';

export type GuardianErrorSource =
  | 'boundary'
  | 'window-error'
  | 'unhandled-rejection'
  | 'console-error'
  | 'console-warn'
  | 'network'
  | 'manual';

export interface GuardianError {
  message: string;
  stack?: string;
  componentStack?: string;
  errorBoundary?: string;
  category?: GuardianErrorCategory;
  severity?: 'error' | 'warning';
  source?: GuardianErrorSource;
  timestamp: number;
  userId?: string;
  sessionId?: string;
  userAgent?: string;
  url?: string;
  metadata?: Record<string, any>;
}

// Layout anomaly types
export interface LayoutAnomaly {
  type: 'overflow' | 'clipping' | 'positioning' | 'sizing' | 'visibility';
  element: Element;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  timestamp: number;
  selector?: string;
  computedStyles?: Record<string, string>;
  boundingRect?: DOMRect;
}

// Performance anomaly types
export type PerformanceAnomalyCategory =
  | 'slow-render'
  | 'render-storm'
  | 'context-churn'
  | 'long-task'
  | 'loaf'
  | 'inp'
  | 'layout-shift'
  | 'large-chunk'
  | 'dom-bloat'
  | 'memory-leak';

export interface PerformanceAnomaly {
  id?: string;
  category: PerformanceAnomalyCategory;
  severity: 'low' | 'medium' | 'high' | 'critical';
  component?: string;
  metricName: string;
  value: number;
  threshold: number;
  unit: 'ms' | 'kb' | 'mb' | 'count' | 'score';
  cause?: string;
  suggestion: string;
  changedProps?: string[];
  timestamp: number;
  metadata?: Record<string, any>;
}

export interface PerformanceWatcherConfig {
  enabled?: boolean;
  slowRenderMs?: number;
  renderStormCount?: number;
  renderStormWindowMs?: number;
  longTaskMs?: number;
  inpMs?: number;
  largeChunkKb?: number;
  slowChunkMs?: number;
  domNodeThreshold?: number;
  domCheckIntervalMs?: number;
  memoryGrowthMb?: number;
  memoryCheckIntervalMs?: number;
  reportAnomalies?: boolean;
  maxEntries?: number;
}

// Recovery strategies
export type RecoveryStrategy = 
  | 'retry'
  | 'fallback'
  | 'reload'
  | 'redirect'
  | 'custom';

export interface RecoveryAction {
  strategy: RecoveryStrategy;
  fallbackComponent?: ComponentType<any>;
  redirectUrl?: string;
  retryCount?: number;
  maxRetries?: number;
  customAction?: () => void | Promise<void>;
}

// Reporter configuration
export interface ReporterConfig {
  endpoint?: string;
  apiKey?: string;
  headers?: Record<string, string>;
  categories?: GuardianErrorCategory[];
  batchSize?: number;
  flushInterval?: number;
  dedupeWindowMs?: number;
  scrubMetadata?: boolean | ((metadata: Record<string, any>) => Record<string, any>);
  onResponse?: (response: any, errors: GuardianError[]) => void;
  customReporter?: (error: GuardianError) => void | Promise<void>;
  enabled?: boolean;
}

// Guardian context
export interface GuardianContextValue {
  reportError: (error: GuardianError) => void;
  reportAnomaly: (anomaly: LayoutAnomaly) => void;
  reportPerformanceAnomaly?: (anomaly: PerformanceAnomaly) => void;
  triggerRecovery: (action: RecoveryAction) => void;
  clearIssues?: () => void;
  isRecovering: boolean;
  errorCount: number;
  anomalyCount: number;
  performanceAnomalyCount?: number;
  errors?: GuardianError[];
  anomalies?: LayoutAnomaly[];
  performanceAnomalies?: PerformanceAnomaly[];
  lastError?: GuardianError;
  lastAnomaly?: LayoutAnomaly;
  lastPerformanceAnomaly?: PerformanceAnomaly;
  autoCorrectCount: number;
  lastAutoCorrect?: AutoCorrectAction;
  saveContentSnapshot?: () => void;
  triggerWhitePageFix?: () => void;
  triggerPageBreakFix?: (element: Element) => void;
  autofix?: AutofixConfig;
  performanceConfig?: PerformanceWatcherConfig;
}

export interface GuardianDevOverlayProps {
  enabled?: boolean;
  position?: 'bottom-right' | 'bottom-left';
}

// Console capture configuration
export interface ConsoleCaptureConfig {
  error?: boolean;
  warn?: boolean;
}

// Network capture configuration
export interface NetworkCaptureConfig {
  enabled?: boolean;
  fetch?: boolean;
  xhr?: boolean;
  minStatus?: number;
  ignoreUrls?: Array<string | RegExp>;
}

export type GuardianPreset = 'default' | 'dev' | 'nextjs' | 'strict';

// Guardian provider props
export interface GuardianProviderProps {
  children: ReactNode;
  preset?: GuardianPreset;
  reporter?: ReporterConfig;
  autofix?: AutofixConfig;
  captureConsole?: boolean | ConsoleCaptureConfig;
  captureNetwork?: boolean | NetworkCaptureConfig;
  devOverlay?: boolean | GuardianDevOverlayProps;
  /** Logs a one-time startup confirmation to console.info (defaults to true in development). */
  debug?: boolean;
  recovery?: {
    enabled?: boolean;
    strategies?: RecoveryStrategy[];
    maxRetries?: number;
    fallbackComponent?: ComponentType<any>;
  };
  layoutWatcher?: {
    enabled?: boolean;
    interval?: number;
    selectors?: string[];
    thresholds?: {
      overflow?: number;
      clipping?: number;
      positioning?: number;
    };
  };
  autoCorrect?: {
    enabled?: boolean;
    autoReload?: boolean;
    whitePageDetection?: {
      enabled?: boolean;
      threshold?: number;
      checkInterval?: number;
    };
    pageBreakDetection?: {
      enabled?: boolean;
      selectors?: string[];
      minHeight?: number;
    };
    visualHealing?: {
      enabled?: boolean;
      strategies?: AutoCorrectStrategy[];
    };
  };
  performance?: PerformanceWatcherConfig;
  onError?: (error: GuardianError) => void;
  onAnomaly?: (anomaly: LayoutAnomaly) => void;
  onPerformanceAnomaly?: (anomaly: PerformanceAnomaly) => void;
  onRecovery?: (action: RecoveryAction) => void;
  onAutoCorrect?: (action: AutoCorrectAction) => void;
}

// Smart boundary props
export interface SmartBoundaryProps {
  children: ReactNode;
  fallback?: ComponentType<{ error: GuardianError; retry: () => void }>;
  onError?: (error: GuardianError) => void;
  onRecovery?: (action: RecoveryAction) => void;
  onReset?: () => void;
  resetKeys?: Array<string | number | boolean | null | undefined>;
  isolate?: boolean;
  name?: string;
  showAIPrompt?: boolean;
}

// Layout watcher configuration
export interface LayoutWatcherConfig {
  enabled: boolean;
  interval: number;
  selectors: string[];
  thresholds: {
    overflow: number;
    clipping: number;
    positioning: number;
  };
  onAnomaly: (anomaly: LayoutAnomaly) => void;
}

// Recovery engine configuration
export interface RecoveryEngineConfig {
  enabled: boolean;
  strategies: RecoveryStrategy[];
  maxRetries: number;
  fallbackComponent?: ComponentType<any>;
  onRecovery: (action: RecoveryAction) => void;
}

// Hook return type
export interface UseGuardianReturn {
  reportError: (error: Partial<GuardianError>) => void;
  reportAnomaly: (anomaly: Partial<LayoutAnomaly>) => void;
  triggerRecovery: (action: RecoveryAction) => void;
  isRecovering: boolean;
  errorCount: number;
  anomalyCount: number;
  lastError?: GuardianError;
  lastAnomaly?: LayoutAnomaly;
  autoCorrectCount: number;
  lastAutoCorrect?: AutoCorrectAction;
  saveContentSnapshot?: () => void;
  triggerWhitePageFix?: () => void;
  triggerPageBreakFix?: (element: Element) => void;
  autofix?: AutofixConfig;
}

// Event types for internal communication
export type GuardianEvent = 
  | { type: 'ERROR'; payload: GuardianError }
  | { type: 'ANOMALY'; payload: LayoutAnomaly }
  | { type: 'RECOVERY_START'; payload: RecoveryAction }
  | { type: 'RECOVERY_SUCCESS'; payload: RecoveryAction }
  | { type: 'RECOVERY_FAILURE'; payload: { action: RecoveryAction; error: Error } };

// AI autofix types
export interface AutofixSuggestion {
  id: string;
  type: 'css' | 'js' | 'html' | 'component';
  description: string;
  confidence: number;
  code?: string;
  action?: () => void | Promise<void>;
  rootCause?: string;
  diff?: string;
  lesson?: string;
  filePath?: string;
  line?: number;
  confidenceLevel?: 'high' | 'medium' | 'low';
  replacement?: {
    target: string;
    code: string;
  };
}

export interface AutofixConfig {
  enabled: boolean;
  apiKey?: string;
  endpoint?: string;
  applyEndpoint?: string;
  onSuggestion?: (suggestion: AutofixSuggestion) => void;
}

// Auto-correct types
export interface AutoCorrectConfig {
  enabled: boolean;
  autoReload?: boolean;
  whitePageDetection: {
    enabled: boolean;
    threshold: number;
    checkInterval: number;
  };
  pageBreakDetection: {
    enabled: boolean;
    selectors: string[];
    minHeight: number;
  };
  visualHealing: {
    enabled: boolean;
    strategies: AutoCorrectStrategy[];
  };
  onAutoCorrect?: (action: AutoCorrectAction) => void;
}

export interface AutoCorrectAction {
  type: 'white-page-fix' | 'page-break-fix' | 'layout-heal' | 'content-restore';
  element?: Element;
  description: string;
  timestamp: number;
  success: boolean;
  metadata?: Record<string, any>;
}

export type AutoCorrectStrategy = 
  | 'reload-component'
  | 'restore-content'
  | 'fix-layout'
  | 'inject-fallback'
  | 'retry-render';