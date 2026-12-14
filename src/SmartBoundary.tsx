'use client';

import React, { Component, ErrorInfo, useEffect, useRef, useState } from 'react';
import { SmartBoundaryProps, GuardianError, RecoveryAction } from './types';
import { useGuardianContext, useOptionalGuardianContext } from './GuardianProvider';
import { copyTextToClipboard, extractErrorInsight, formatAIPrompt, classifyError } from './utils/aiPrompt';

const CHUNK_RELOAD_KEY = 'guardian-chunk-reload-ts';
const CHUNK_RELOAD_COOLDOWN_MS = 30000;
const CIRCUIT_BREAKER_WINDOW_MS = 5000;
const CIRCUIT_BREAKER_MAX_CRASHES = 3;

const CATEGORY_LABELS: Record<string, string> = {
  'chunk-load': 'Chunk Load Error',
  network: 'Network Error',
  hydration: 'Hydration Mismatch',
  render: 'Render Error',
};

function areResetKeysEqual(
  a?: SmartBoundaryProps['resetKeys'],
  b?: SmartBoundaryProps['resetKeys']
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((item, index) => Object.is(item, b[index]));
}

// Default fallback component
const DefaultFallback: React.FC<{
  error: GuardianError;
  retry: () => void;
  showAIPrompt?: boolean;
  circuitOpen?: boolean;
}> = ({ error, retry, showAIPrompt = process.env.NODE_ENV !== 'production', circuitOpen = false }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopyPrompt = async () => {
    const prompt = formatAIPrompt(error);
    const ok = await copyTextToClipboard(prompt);
    if (ok) {
      setCopied(true);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    }
  };

  const category = error.category || classifyError(error);
  const categoryLabel = CATEGORY_LABELS[category] || 'Render Error';
  const insight = extractErrorInsight(error);

  return (
    <div style={{
      padding: '20px',
      border: '1px solid #ff6b6b',
      borderRadius: '8px',
      backgroundColor: '#fff5f5',
      color: '#d63031',
      fontFamily: 'system-ui, sans-serif'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: '18px' }}>Something went wrong</h3>
        <span style={{
          fontSize: '12px',
          padding: '2px 8px',
          borderRadius: '999px',
          backgroundColor: '#ffe3e3',
          border: '1px solid #ffa8a8'
        }}>
          {categoryLabel}
        </span>
      </div>
      <p style={{ margin: '0 0 10px 0', fontSize: '14px' }}>
        {error.message || 'An unexpected error occurred'}
      </p>
      {showAIPrompt && (insight.component || insight.page || insight.location) && (
        <div style={{ fontSize: '12px', color: '#7f1d1d', marginBottom: '12px', lineHeight: 1.5 }}>
          {insight.component && (
            <div><strong>Component:</strong> {insight.component}</div>
          )}
          {insight.page && (
            <div><strong>Page:</strong> {insight.page}</div>
          )}
          {insight.location && (
            <div style={{ wordBreak: 'break-all' }}><strong>Where:</strong> {insight.location}</div>
          )}
        </div>
      )}
      {showAIPrompt && (error.componentStack || error.stack) && (
        <details style={{ marginBottom: '12px', fontSize: '12px', color: '#7f1d1d' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Technical Details</summary>
          <pre style={{
            marginTop: '6px',
            padding: '8px',
            backgroundColor: '#fff',
            border: '1px solid #fecaca',
            borderRadius: '4px',
            fontSize: '11px',
            overflowX: 'auto',
            maxHeight: '160px',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word'
          }}>
            {error.componentStack || error.stack}
          </pre>
        </details>
      )}
      {circuitOpen && (
        <p style={{ margin: '0 0 15px 0', fontSize: '13px', fontWeight: 600 }}>
          Repeated crash loop detected — auto-retry paused.
        </p>
      )}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={retry}
          style={{
            padding: '8px 16px',
            backgroundColor: '#ff6b6b',
            color: 'white',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '14px'
          }}
        >
          Try Again
        </button>
        {showAIPrompt && (
          <button
            type="button"
            onClick={handleCopyPrompt}
            style={{
              padding: '8px 16px',
              backgroundColor: 'white',
              color: '#d63031',
              border: '1px solid #ff6b6b',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '14px'
            }}
          >
            {copied ? 'Copied AI Prompt!' : 'Copy AI Fix Prompt'}
          </button>
        )}
      </div>
    </div>
  );
};

// Error boundary state
interface ErrorBoundaryState {
  hasError: boolean;
  error?: GuardianError;
  errorInfo?: ErrorInfo;
  retryCount: number;
  circuitOpen: boolean;
}

interface InternalSmartBoundaryProps extends SmartBoundaryProps {
  contextReportError?: (error: GuardianError) => void;
}

// Smart boundary class component
class SmartBoundaryClass extends Component<InternalSmartBoundaryProps, ErrorBoundaryState> {
  private maxRetries = 3;
  private retryTimeout?: NodeJS.Timeout;
  private recentCrashTimestamps: number[] = [];

  constructor(props: InternalSmartBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      retryCount: 0,
      circuitOpen: false
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error: {
        message: error.message,
        stack: error.stack,
        category: classifyError(error),
        timestamp: Date.now(),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
        url: typeof window !== 'undefined' ? window.location.href : undefined,
        metadata: {
          componentName: 'SmartBoundary'
        }
      }
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    const now = Date.now();
    this.recentCrashTimestamps = this.recentCrashTimestamps.filter(
      (ts) => now - ts < CIRCUIT_BREAKER_WINDOW_MS
    );
    this.recentCrashTimestamps.push(now);
    const circuitOpen = this.recentCrashTimestamps.length >= CIRCUIT_BREAKER_MAX_CRASHES;

    const guardianError: GuardianError = {
      message: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack || undefined,
      category: classifyError(error),
      severity: 'error',
      source: 'boundary',
      timestamp: now,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      url: typeof window !== 'undefined' ? window.location.href : undefined,
      errorBoundary: this.props.name || 'SmartBoundary',
      metadata: {
        errorBoundary: this.props.name,
        isolate: this.props.isolate,
        circuitOpen
      }
    };

    this.setState({ error: guardianError, errorInfo, circuitOpen });

    // Report error to guardian context if available
    this.props.contextReportError?.(guardianError);

    if (this.props.onError) {
      this.props.onError(guardianError);
    }

    // Skip automatic recovery if rapid-crash circuit breaker is open
    if (!circuitOpen) {
      this.attemptSmartRecovery(guardianError);
    }
  }

  componentDidUpdate(prevProps: InternalSmartBoundaryProps) {
    if (!this.state.hasError) {
      return;
    }

    const resetKeysChanged =
      this.props.resetKeys !== undefined &&
      !areResetKeysEqual(prevProps.resetKeys, this.props.resetKeys);

    // Reset error state if resetKeys changed or children changed
    if (resetKeysChanged || prevProps.children !== this.props.children) {
      this.setState({
        hasError: false,
        error: undefined,
        errorInfo: undefined,
        retryCount: 0
      });
      if (resetKeysChanged) {
        this.props.onReset?.();
      }
    }
  }

  componentWillUnmount() {
    if (this.retryTimeout) {
      clearTimeout(this.retryTimeout);
    }
  }

  private attemptSmartRecovery(error: GuardianError) {
    // Smart recovery logic based on error type
    const recoveryActions = this.getSmartRecoveryActions(error);
    
    if (recoveryActions.length > 0) {
      const action = recoveryActions[0]; // Try the first suggested action
      this.executeRecoveryAction(action);
    }
  }

  private getSmartRecoveryActions(error: GuardianError): RecoveryAction[] {
    const actions: RecoveryAction[] = [];

    // Network-related errors
    if (error.message.includes('fetch') || error.message.includes('network')) {
      actions.push({
        strategy: 'retry',
        maxRetries: 2
      });
    }

    // Chunk loading errors (common in React apps)
    if (error.message.includes('Loading chunk') || error.message.includes('ChunkLoadError')) {
      actions.push({
        strategy: 'reload'
      });
    }

    // Component-specific errors
    if (error.componentStack) {
      actions.push({
        strategy: 'fallback',
        fallbackComponent: this.props.fallback
      });
    }

    // Default fallback
    if (actions.length === 0) {
      actions.push({
        strategy: 'fallback',
        fallbackComponent: this.props.fallback
      });
    }

    return actions;
  }

  private executeRecoveryAction(action: RecoveryAction) {
    if (this.props.onRecovery) {
      this.props.onRecovery(action);
    }

    switch (action.strategy) {
      case 'retry':
        this.handleRetry(action);
        break;
      case 'reload':
        this.handleReload();
        break;
      case 'fallback':
        // Fallback is handled by rendering the fallback component
        break;
      case 'redirect':
        if (action.redirectUrl) {
          window.location.href = action.redirectUrl;
        }
        break;
      case 'custom':
        if (action.customAction) {
          action.customAction();
        }
        break;
    }
  }

  private handleRetry(action: RecoveryAction) {
    const maxRetries = action.maxRetries || this.maxRetries;
    
    if (this.state.retryCount < maxRetries) {
      this.retryTimeout = setTimeout(() => {
        this.setState(prevState => ({
          hasError: false,
          error: undefined,
          errorInfo: undefined,
          retryCount: prevState.retryCount + 1
        }));
      }, 1000 * (this.state.retryCount + 1)); // Exponential backoff
    }
  }

  private handleReload() {
    if (typeof window === 'undefined') return;

    // Guard against infinite reload loops when a chunk fails repeatedly
    try {
      const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
      const now = Date.now();
      if (now - lastReload < CHUNK_RELOAD_COOLDOWN_MS) {
        return;
      }
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
    } catch {
      // Ignore storage errors and proceed with reload
    }

    window.location.reload();
  }

  private handleRetryClick = () => {
    this.recentCrashTimestamps = [];
    this.setState({
      hasError: false,
      error: undefined,
      errorInfo: undefined,
      retryCount: 0,
      circuitOpen: false
    });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError && this.state.error) {
      if (this.props.fallback) {
        const FallbackComponent = this.props.fallback;
        return (
          <FallbackComponent
            error={this.state.error}
            retry={this.handleRetryClick}
          />
        );
      }

      return (
        <DefaultFallback
          error={this.state.error}
          retry={this.handleRetryClick}
          showAIPrompt={this.props.showAIPrompt}
          circuitOpen={this.state.circuitOpen}
        />
      );
    }

    return this.props.children;
  }
}

// Hook-based wrapper for easier integration
export const SmartBoundary: React.FC<SmartBoundaryProps> = (props) => {
  const guardianContext = useOptionalGuardianContext();
  return <SmartBoundaryClass {...props} contextReportError={guardianContext?.reportError} />;
};

// Higher-order component for wrapping components
export function withSmartBoundary<P extends object>(
  Component: React.ComponentType<P>,
  boundaryProps?: Omit<SmartBoundaryProps, 'children'>
) {
  const WrappedComponent = (props: P) => (
    <SmartBoundary {...boundaryProps}>
      <Component {...props} />
    </SmartBoundary>
  );

  WrappedComponent.displayName = `withSmartBoundary(${Component.displayName || Component.name})`;
  
  return WrappedComponent;
}

// Utility hook for manual error reporting
export const useErrorReporting = () => {
  const guardianContext = useGuardianContext();

  const reportError = (error: Error, context?: any) => {
    const guardianError: GuardianError = {
      message: error.message,
      stack: error.stack,
      timestamp: Date.now(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      url: typeof window !== 'undefined' ? window.location.href : undefined,
      metadata: context
    };

    guardianContext.reportError(guardianError);
  };

  return { reportError };
};
