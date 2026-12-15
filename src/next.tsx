'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useOptionalGuardianContext } from './GuardianProvider';
import { GuardianError } from './types';
import {
  classifyError,
  copyTextToClipboard,
  extractErrorInsight,
  formatAIPrompt,
  getFixSuggestion,
} from './utils/aiPrompt';

const CIRCUIT_BREAKER_WINDOW_MS = 5000;
const CIRCUIT_BREAKER_MAX_RESETS = 3;

const CATEGORY_LABELS: Record<string, string> = {
  'chunk-load': 'Chunk Load Error',
  network: 'Network Error',
  hydration: 'Hydration Mismatch',
  render: 'Render Error',
};

export interface NextErrorFallbackProps {
  error: Error & { digest?: string };
  reset?: () => void;
  title?: string;
  showAIPrompt?: boolean;
  onError?: (error: GuardianError) => void;
}

function toGuardianError(error: Error & { digest?: string }): GuardianError {
  const category = classifyError(error);
  return {
    message: error.message || 'An unexpected Next.js error occurred',
    stack: error.stack,
    category,
    severity: 'error',
    source: 'boundary',
    errorBoundary: 'NextErrorBoundary',
    timestamp: Date.now(),
    url: typeof window !== 'undefined' ? window.location.href : undefined,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
    metadata: error.digest ? { digest: error.digest, nextjs: true } : { nextjs: true },
  };
}

export const NextErrorFallback: React.FC<NextErrorFallbackProps> = ({
  error,
  reset,
  title = 'Something went wrong',
  showAIPrompt = process.env.NODE_ENV !== 'production',
  onError,
}) => {
  const ctx = useOptionalGuardianContext();
  const [copied, setCopied] = useState(false);
  const [circuitOpen, setCircuitOpen] = useState(false);
  const reportedErrorRef = useRef<Error | null>(null);
  const resetTimestampsRef = useRef<number[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const guardianError = toGuardianError(error);
  const category = guardianError.category || 'render';
  const categoryLabel = CATEGORY_LABELS[category] || 'Render Error';
  const insight = extractErrorInsight(guardianError);
  const fixSuggestion = getFixSuggestion(guardianError);

  useEffect(() => {
    if (reportedErrorRef.current === error) {
      return;
    }
    reportedErrorRef.current = error;
    ctx?.reportError(guardianError);
    onError?.(guardianError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleReset = () => {
    if (!reset) return;
    const now = Date.now();
    resetTimestampsRef.current = resetTimestampsRef.current.filter(
      (ts) => now - ts < CIRCUIT_BREAKER_WINDOW_MS
    );
    resetTimestampsRef.current.push(now);

    if (resetTimestampsRef.current.length >= CIRCUIT_BREAKER_MAX_RESETS) {
      setCircuitOpen(true);
      return;
    }
    reset();
  };

  const handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleCopyPrompt = async () => {
    const basePrompt = formatAIPrompt(guardianError, { boundaryName: 'NextErrorBoundary' });
    const fullPrompt = error.digest
      ? `${basePrompt}\n\n- **Next.js Digest:** \`${error.digest}\``
      : basePrompt;
    const ok = await copyTextToClipboard(fullPrompt);
    if (ok) {
      setCopied(true);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      role="alert"
      style={{
        padding: '20px',
        border: '1px solid #ff6b6b',
        borderRadius: '8px',
        backgroundColor: '#fff5f5',
        color: '#d63031',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        maxWidth: '680px',
        margin: '24px auto',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '10px',
          flexWrap: 'wrap',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '18px' }}>{title}</h3>
        <span
          style={{
            fontSize: '12px',
            padding: '2px 8px',
            borderRadius: '999px',
            backgroundColor: '#ffe3e3',
            border: '1px solid #ffa8a8',
          }}
        >
          {categoryLabel}
        </span>
      </div>

      <p style={{ margin: '0 0 10px 0', fontSize: '14px' }}>
        {guardianError.message}
      </p>

      {error.digest && (
        <div style={{ fontSize: '12px', color: '#7f1d1d', marginBottom: '8px' }}>
          <strong>Digest:</strong> <code>{error.digest}</code>
        </div>
      )}

      {showAIPrompt && (insight.page || insight.location) && (
        <div style={{ fontSize: '12px', color: '#7f1d1d', marginBottom: '12px', lineHeight: 1.5 }}>
          {insight.page && (
            <div>
              <strong>Page:</strong> {insight.page}
            </div>
          )}
          {insight.location && (
            <div style={{ wordBreak: 'break-all' }}>
              <strong>Where:</strong> {insight.location}
            </div>
          )}
        </div>
      )}

      {fixSuggestion && (
        <div
          style={{
            fontSize: '12px',
            backgroundColor: '#fff',
            border: '1px solid #fecaca',
            color: '#7f1d1d',
            borderRadius: '4px',
            padding: '8px 10px',
            marginBottom: '12px',
            lineHeight: 1.45,
          }}
        >
          <strong>Suggested Fix:</strong> {fixSuggestion}
        </div>
      )}

      {circuitOpen && (
        <p style={{ margin: '0 0 12px 0', fontSize: '13px', fontWeight: 600 }}>
          Repeated crashes detected — auto-retry paused to prevent a loop. Reload the page to recover.
        </p>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {reset && !circuitOpen && (
          <button
            type="button"
            onClick={handleReset}
            style={{
              backgroundColor: '#d63031',
              color: '#fff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '13px',
            }}
          >
            Try Again
          </button>
        )}

        {(circuitOpen || category === 'chunk-load') && (
          <button
            type="button"
            onClick={handleReload}
            style={{
              backgroundColor: '#1f2937',
              color: '#fff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '13px',
            }}
          >
            Reload Page
          </button>
        )}

        {showAIPrompt && (
          <button
            type="button"
            onClick={handleCopyPrompt}
            style={{
              backgroundColor: '#fff',
              color: '#7f1d1d',
              border: '1px solid #fca5a5',
              padding: '8px 14px',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '13px',
            }}
          >
            {copied ? 'Copied AI Prompt!' : 'Copy AI Fix Prompt'}
          </button>
        )}
      </div>
    </div>
  );
};

export function createNextErrorComponent(
  options?: Omit<NextErrorFallbackProps, 'error' | 'reset'>
): React.FC<{ error: Error & { digest?: string }; reset: () => void }> {
  const NextErrorPage: React.FC<{ error: Error & { digest?: string }; reset: () => void }> = ({
    error,
    reset,
  }) => <NextErrorFallback error={error} reset={reset} {...options} />;

  NextErrorPage.displayName = 'GuardianNextErrorPage';
  return NextErrorPage;
}
