'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useOptionalGuardianContext } from './GuardianProvider';
import { AutofixSuggestion, GuardianDevOverlayProps, GuardianError, LayoutAnomaly, PerformanceAnomaly } from './types';
import {
  copyTextToClipboard,
  extractErrorInsight,
  formatAIPrompt,
  formatPerformanceAIPrompt,
  getFixSuggestion,
} from './utils/aiPrompt';

function formatAnomalyPrompt(anomaly: LayoutAnomaly): string {
  return [
    'Fix this React layout anomaly without changing unrelated behavior:',
    '',
    `- **Type:** ${anomaly.type} (${anomaly.severity})`,
    `- **Description:** ${anomaly.description}`,
    anomaly.selector ? `- **Selector:** \`${anomaly.selector}\`` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function anomalyToGuardianError(anomaly: LayoutAnomaly): GuardianError {
  return {
    message: `[${anomaly.type}] ${anomaly.description}`,
    severity: anomaly.severity === 'critical' || anomaly.severity === 'high' ? 'error' : 'warning',
    source: 'manual',
    timestamp: anomaly.timestamp,
    url: typeof window !== 'undefined' ? window.location.href : undefined,
    metadata: {
      layoutAnomaly: true,
      type: anomaly.type,
      severity: anomaly.severity,
      selector: anomaly.selector,
      computedStyles: anomaly.computedStyles,
    },
  };
}

export const GuardianDevOverlay: React.FC<GuardianDevOverlayProps> = ({
  enabled = process.env.NODE_ENV !== 'production',
  position = 'bottom-right',
}) => {
  const ctx = useOptionalGuardianContext();
  const [open, setOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [aiResults, setAiResults] = useState<Record<string, AutofixSuggestion>>({});
  const [aiErrors, setAiErrors] = useState<Record<string, string>>({});
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    const renderAIDiagnosis = (id: string) => (
    <>
      {aiErrors[id] && (
        <div
          style={{
            fontSize: '11px',
            color: '#fca5a5',
            marginBottom: '6px',
          }}
        >
          {aiErrors[id]}
        </div>
      )}

      {aiResults[id] && (
        <div
          style={{
            fontSize: '11px',
            backgroundColor: '#0f172a',
            border: '1px solid #334155',
            borderRadius: '6px',
            padding: '8px',
            marginBottom: '8px',
            lineHeight: 1.45,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
            <strong style={{ color: '#a7f3d0' }}>AI Diagnosis</strong>
            <span style={{ color: '#9ca3af', fontSize: '10px' }}>
              Confidence: {aiResults[id].confidenceLevel || 'medium'}
            </span>
          </div>
          {aiResults[id].filePath && (
            <div style={{ color: '#cbd5e1', fontSize: '10px', marginBottom: '4px' }}>
              {aiResults[id].filePath}
              {aiResults[id].line ? `:${aiResults[id].line}` : ''}
            </div>
          )}
          <div style={{ color: '#e2e8f0', marginBottom: '6px' }}>
            <strong>Root Cause:</strong> {aiResults[id].rootCause || aiResults[id].description}
          </div>
          {aiResults[id].diff && (
            <pre
              style={{
                margin: '0 0 6px 0',
                padding: '6px',
                backgroundColor: '#020617',
                color: '#86efac',
                borderRadius: '4px',
                fontSize: '10px',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {aiResults[id].diff}
            </pre>
          )}
          {aiResults[id].lesson && (
            <div style={{ color: '#93c5fd', marginBottom: '6px' }}>
              <strong>What You Learn:</strong> {aiResults[id].lesson}
            </div>
          )}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {aiResults[id].diff && (
              <button
                type="button"
                onClick={() => handleCopy(`${id}-patch`, aiResults[id].diff || '')}
                style={{
                  background: '#334155',
                  color: '#f8fafc',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: 'pointer',
                  fontSize: '10px',
                }}
              >
                {copiedId === `${id}-patch` ? 'Patch Copied!' : 'Copy Patch'}
              </button>
            )}
            {aiResults[id].replacement && aiResults[id].filePath && (
              <button
                type="button"
                disabled={Boolean(appliedIds[id])}
                onClick={() => handleApplyFix(id, aiResults[id])}
                style={{
                  background: appliedIds[id] ? '#065f46' : '#059669',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: appliedIds[id] ? 'default' : 'pointer',
                  fontSize: '10px',
                }}
              >
                {appliedIds[id] ? 'Applied!' : 'Apply Fix'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!enabled || !ctx) {
    return null;
  }

  const errors = ctx.errors ?? (ctx.lastError ? [ctx.lastError] : []);
  const anomalies = ctx.anomalies ?? (ctx.lastAnomaly ? [ctx.lastAnomaly] : []);
  const performanceAnomalies: PerformanceAnomaly[] =
    ctx.performanceAnomalies ??
    (ctx.lastPerformanceAnomaly ? [ctx.lastPerformanceAnomaly] : []);
  const totalIssues =
    ctx.errorCount + ctx.anomalyCount + (ctx.performanceAnomalyCount ?? performanceAnomalies.length);
  const horizontalStyle = position === 'bottom-left' ? { left: '16px' } : { right: '16px' };

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const autofixEndpoint = ctx.autofix?.enabled ? ctx.autofix.endpoint : undefined;

  const handleExplainAndFix = async (id: string, err: GuardianError) => {
    if (!autofixEndpoint) return;
    setAiLoadingId(id);
    setAiErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      const res = await fetch(autofixEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'analyze', error: err }),
      });
      const data = (await res.json()) as { suggestion?: AutofixSuggestion; error?: string };
      if (!res.ok || !data.suggestion) {
        throw new Error(data.error || `Autofix request failed (${res.status})`);
      }
      setAiResults((prev) => ({ ...prev, [id]: data.suggestion as AutofixSuggestion }));
      ctx.autofix?.onSuggestion?.(data.suggestion);
    } catch (e) {
      setAiErrors((prev) => ({
        ...prev,
        [id]: e instanceof Error ? e.message : 'Failed to analyze error',
      }));
    } finally {
      setAiLoadingId(null);
    }
  };

  const handleApplyFix = async (id: string, suggestion: AutofixSuggestion) => {
    const targetEndpoint = ctx.autofix?.applyEndpoint || autofixEndpoint;
    if (!targetEndpoint || !suggestion.filePath || !suggestion.replacement) return;
    try {
      const res = await fetch(targetEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply',
          filePath: suggestion.filePath,
          target: suggestion.replacement.target,
          code: suggestion.replacement.code,
        }),
      });
      const data = (await res.json()) as { applied?: boolean; reason?: string; error?: string };
      if (!res.ok || !data.applied) {
        throw new Error(data.reason || data.error || 'Could not apply patch');
      }
      setAppliedIds((prev) => ({ ...prev, [id]: true }));
    } catch (e) {
      setAiErrors((prev) => ({
        ...prev,
        [id]: e instanceof Error ? e.message : 'Failed to apply patch',
      }));
    }
  };

  const renderAIDiagnosis = (id: string) => (
    <>
      {aiErrors[id] && (
        <div
          style={{
            fontSize: '11px',
            color: '#fca5a5',
            marginBottom: '6px',
          }}
        >
          {aiErrors[id]}
        </div>
      )}

      {aiResults[id] && (
        <div
          style={{
            fontSize: '11px',
            backgroundColor: '#0f172a',
            border: '1px solid #334155',
            borderRadius: '6px',
            padding: '8px',
            marginBottom: '8px',
            lineHeight: 1.45,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
            <strong style={{ color: '#a7f3d0' }}>AI Diagnosis</strong>
            <span style={{ color: '#9ca3af', fontSize: '10px' }}>
              Confidence: {aiResults[id].confidenceLevel || 'medium'}
            </span>
          </div>
          {aiResults[id].filePath && (
            <div style={{ color: '#cbd5e1', fontSize: '10px', marginBottom: '4px' }}>
              {aiResults[id].filePath}
              {aiResults[id].line ? `:${aiResults[id].line}` : ''}
            </div>
          )}
          <div style={{ color: '#e2e8f0', marginBottom: '6px' }}>
            <strong>Root Cause:</strong> {aiResults[id].rootCause || aiResults[id].description}
          </div>
          {aiResults[id].diff && (
            <pre
              style={{
                margin: '0 0 6px 0',
                padding: '6px',
                backgroundColor: '#020617',
                color: '#86efac',
                borderRadius: '4px',
                fontSize: '10px',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {aiResults[id].diff}
            </pre>
          )}
          {aiResults[id].lesson && (
            <div style={{ color: '#93c5fd', marginBottom: '6px' }}>
              <strong>What You Learn:</strong> {aiResults[id].lesson}
            </div>
          )}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {aiResults[id].diff && (
              <button
                type="button"
                onClick={() => handleCopy(`${id}-patch`, aiResults[id].diff || '')}
                style={{
                  background: '#334155',
                  color: '#f8fafc',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: 'pointer',
                  fontSize: '10px',
                }}
              >
                {copiedId === `${id}-patch` ? 'Patch Copied!' : 'Copy Patch'}
              </button>
            )}
            {aiResults[id].replacement && aiResults[id].filePath && (
              <button
                type="button"
                disabled={Boolean(appliedIds[id])}
                onClick={() => handleApplyFix(id, aiResults[id])}
                style={{
                  background: appliedIds[id] ? '#065f46' : '#059669',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: appliedIds[id] ? 'default' : 'pointer',
                  fontSize: '10px',
                }}
              >
                {appliedIds[id] ? 'Applied!' : 'Apply Fix'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '16px',
        zIndex: 99999,
        fontFamily: 'system-ui, -apple-system, sans-serif',
        ...horizontalStyle,
      }}
    >
      {open && (
        <div
          role="dialog"
          aria-label="Guardian Inspector"
          style={{
            marginBottom: '8px',
            width: '340px',
            maxWidth: 'calc(100vw - 32px)',
            maxHeight: '360px',
            overflowY: 'auto',
            backgroundColor: '#111827',
            color: '#f9fafb',
            borderRadius: '10px',
            border: '1px solid #374151',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.35)',
            padding: '12px',
            fontSize: '13px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '10px',
              borderBottom: '1px solid #1f2937',
              paddingBottom: '8px',
            }}
          >
            <div>
              <strong>Guardian Inspector ({totalIssues})</strong>
              {ctx.autoCorrectCount > 0 && (
                <span
                  style={{
                    marginLeft: '6px',
                    fontSize: '10px',
                    padding: '2px 6px',
                    borderRadius: '999px',
                    backgroundColor: '#065f46',
                    color: '#a7f3d0',
                  }}
                >
                  Healed: {ctx.autoCorrectCount}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={() =>
                  ctx.reportError({
                    message: 'Guardian test error — monitoring is active!',
                    severity: 'error',
                    source: 'manual',
                    timestamp: Date.now(),
                  })
                }
                style={{
                  background: '#1f2937',
                  color: '#93c5fd',
                  border: '1px solid #374151',
                  borderRadius: '4px',
                  padding: '4px 8px',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                Test Capture
              </button>
              {totalIssues > 0 && ctx.clearIssues && (
                <button
                  type="button"
                  onClick={() => ctx.clearIssues?.()}
                  style={{
                    background: '#374151',
                    color: '#f9fafb',
                    border: 'none',
                    borderRadius: '4px',
                    padding: '4px 8px',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{
                  background: 'transparent',
                  color: '#9ca3af',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '14px',
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {totalIssues === 0 ? (
            <p style={{ margin: 0, color: '#9ca3af' }}>
              Active — watching render errors, console &amp; rejections. No issues caught yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {errors.map((err, idx) => {
                const id = `err-${err.timestamp}-${idx}`;
                const insight = extractErrorInsight(err);
                const fixSuggestion = getFixSuggestion(err);
                const isWarning = insight.severity === 'warning';
                const isExpanded = Boolean(expandedIds[id]);
                const hasStack = Boolean(err.componentStack || err.stack);

                const renderAIDiagnosis = (id: string) => (
    <>
      {aiErrors[id] && (
        <div
          style={{
            fontSize: '11px',
            color: '#fca5a5',
            marginBottom: '6px',
          }}
        >
          {aiErrors[id]}
        </div>
      )}

      {aiResults[id] && (
        <div
          style={{
            fontSize: '11px',
            backgroundColor: '#0f172a',
            border: '1px solid #334155',
            borderRadius: '6px',
            padding: '8px',
            marginBottom: '8px',
            lineHeight: 1.45,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
            <strong style={{ color: '#a7f3d0' }}>AI Diagnosis</strong>
            <span style={{ color: '#9ca3af', fontSize: '10px' }}>
              Confidence: {aiResults[id].confidenceLevel || 'medium'}
            </span>
          </div>
          {aiResults[id].filePath && (
            <div style={{ color: '#cbd5e1', fontSize: '10px', marginBottom: '4px' }}>
              {aiResults[id].filePath}
              {aiResults[id].line ? `:${aiResults[id].line}` : ''}
            </div>
          )}
          <div style={{ color: '#e2e8f0', marginBottom: '6px' }}>
            <strong>Root Cause:</strong> {aiResults[id].rootCause || aiResults[id].description}
          </div>
          {aiResults[id].diff && (
            <pre
              style={{
                margin: '0 0 6px 0',
                padding: '6px',
                backgroundColor: '#020617',
                color: '#86efac',
                borderRadius: '4px',
                fontSize: '10px',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {aiResults[id].diff}
            </pre>
          )}
          {aiResults[id].lesson && (
            <div style={{ color: '#93c5fd', marginBottom: '6px' }}>
              <strong>What You Learn:</strong> {aiResults[id].lesson}
            </div>
          )}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {aiResults[id].diff && (
              <button
                type="button"
                onClick={() => handleCopy(`${id}-patch`, aiResults[id].diff || '')}
                style={{
                  background: '#334155',
                  color: '#f8fafc',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: 'pointer',
                  fontSize: '10px',
                }}
              >
                {copiedId === `${id}-patch` ? 'Patch Copied!' : 'Copy Patch'}
              </button>
            )}
            {aiResults[id].replacement && aiResults[id].filePath && (
              <button
                type="button"
                disabled={Boolean(appliedIds[id])}
                onClick={() => handleApplyFix(id, aiResults[id])}
                style={{
                  background: appliedIds[id] ? '#065f46' : '#059669',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: appliedIds[id] ? 'default' : 'pointer',
                  fontSize: '10px',
                }}
              >
                {appliedIds[id] ? 'Applied!' : 'Apply Fix'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
                  <div
                    key={id}
                    style={{
                      backgroundColor: '#1f2937',
                      borderLeft: `3px solid ${isWarning ? '#f59e0b' : '#ef4444'}`,
                      borderRadius: '6px',
                      padding: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '4px', fontSize: '10px' }}>
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: '999px',
                          backgroundColor: isWarning ? '#78350f' : '#7f1d1d',
                          color: isWarning ? '#fde68a' : '#fecaca',
                          fontWeight: 600,
                        }}
                      >
                        {isWarning ? 'WARN' : insight.category.toUpperCase()}
                      </span>
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: '999px',
                          backgroundColor: '#374151',
                          color: '#d1d5db',
                        }}
                      >
                        {insight.source}
                      </span>
                      <span style={{ color: '#9ca3af', marginLeft: 'auto' }}>{insight.time}</span>
                    </div>

                    <div style={{ fontWeight: 600, marginBottom: '6px', wordBreak: 'break-word' }}>
                      {err.message}
                    </div>

                    <div style={{ fontSize: '11px', color: '#9ca3af', marginBottom: '6px', lineHeight: 1.4 }}>
                      {insight.component && (
                        <div><strong style={{ color: '#d1d5db' }}>Component:</strong> {insight.component}</div>
                      )}
                      {insight.page && (
                        <div style={{ wordBreak: 'break-all' }}><strong style={{ color: '#d1d5db' }}>Page:</strong> {insight.page}</div>
                      )}
                      {insight.location && (
                        <div style={{ wordBreak: 'break-all' }}><strong style={{ color: '#d1d5db' }}>Where:</strong> {insight.location}</div>
                      )}
                    </div>

                    {fixSuggestion && (
                      <div
                        style={{
                          fontSize: '11px',
                          backgroundColor: '#0f172a',
                          border: '1px solid #334155',
                          color: '#93c5fd',
                          borderRadius: '4px',
                          padding: '5px 7px',
                          marginBottom: '6px',
                          lineHeight: 1.4,
                        }}
                      >
                        <strong style={{ color: '#bfdbfe' }}>Suggested Fix:</strong> {fixSuggestion}
                      </div>
                    )}

                    {isExpanded && hasStack && (
                      <pre
                        style={{
                          margin: '0 0 8px 0',
                          padding: '6px',
                          backgroundColor: '#030712',
                          color: '#e5e7eb',
                          borderRadius: '4px',
                          fontSize: '10px',
                          overflowX: 'auto',
                          maxHeight: '140px',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {err.componentStack || err.stack}
                      </pre>
                    )}

                    {renderAIDiagnosis(id)}

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {autofixEndpoint && (
                        <button
                          type="button"
                          disabled={aiLoadingId === id}
                          onClick={() => handleExplainAndFix(id, err)}
                          style={{
                            background: '#7c3aed',
                            color: 'white',
                            border: 'none',
                            borderRadius: '4px',
                            padding: '4px 8px',
                            cursor: aiLoadingId === id ? 'wait' : 'pointer',
                            fontSize: '11px',
                          }}
                        >
                          {aiLoadingId === id ? 'Analyzing...' : 'Explain & Fix'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(id, formatAIPrompt(err))}
                        style={{
                          background: '#2563eb',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '4px 8px',
                          cursor: 'pointer',
                          fontSize: '11px',
                        }}
                      >
                        {copiedId === id ? 'Copied!' : 'Copy for AI'}
                      </button>
                      {hasStack && (
                        <button
                          type="button"
                          onClick={() => toggleExpanded(id)}
                          style={{
                            background: '#374151',
                            color: '#e5e7eb',
                            border: 'none',
                            borderRadius: '4px',
                            padding: '4px 8px',
                            cursor: 'pointer',
                            fontSize: '11px',
                          }}
                        >
                          {isExpanded ? 'Hide Stack' : 'Show Stack'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {anomalies.map((anomaly, idx) => {
                const id = `anom-${anomaly.timestamp}-${idx}`;
                const renderAIDiagnosis = (id: string) => (
    <>
      {aiErrors[id] && (
        <div
          style={{
            fontSize: '11px',
            color: '#fca5a5',
            marginBottom: '6px',
          }}
        >
          {aiErrors[id]}
        </div>
      )}

      {aiResults[id] && (
        <div
          style={{
            fontSize: '11px',
            backgroundColor: '#0f172a',
            border: '1px solid #334155',
            borderRadius: '6px',
            padding: '8px',
            marginBottom: '8px',
            lineHeight: 1.45,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
            <strong style={{ color: '#a7f3d0' }}>AI Diagnosis</strong>
            <span style={{ color: '#9ca3af', fontSize: '10px' }}>
              Confidence: {aiResults[id].confidenceLevel || 'medium'}
            </span>
          </div>
          {aiResults[id].filePath && (
            <div style={{ color: '#cbd5e1', fontSize: '10px', marginBottom: '4px' }}>
              {aiResults[id].filePath}
              {aiResults[id].line ? `:${aiResults[id].line}` : ''}
            </div>
          )}
          <div style={{ color: '#e2e8f0', marginBottom: '6px' }}>
            <strong>Root Cause:</strong> {aiResults[id].rootCause || aiResults[id].description}
          </div>
          {aiResults[id].diff && (
            <pre
              style={{
                margin: '0 0 6px 0',
                padding: '6px',
                backgroundColor: '#020617',
                color: '#86efac',
                borderRadius: '4px',
                fontSize: '10px',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {aiResults[id].diff}
            </pre>
          )}
          {aiResults[id].lesson && (
            <div style={{ color: '#93c5fd', marginBottom: '6px' }}>
              <strong>What You Learn:</strong> {aiResults[id].lesson}
            </div>
          )}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {aiResults[id].diff && (
              <button
                type="button"
                onClick={() => handleCopy(`${id}-patch`, aiResults[id].diff || '')}
                style={{
                  background: '#334155',
                  color: '#f8fafc',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: 'pointer',
                  fontSize: '10px',
                }}
              >
                {copiedId === `${id}-patch` ? 'Patch Copied!' : 'Copy Patch'}
              </button>
            )}
            {aiResults[id].replacement && aiResults[id].filePath && (
              <button
                type="button"
                disabled={Boolean(appliedIds[id])}
                onClick={() => handleApplyFix(id, aiResults[id])}
                style={{
                  background: appliedIds[id] ? '#065f46' : '#059669',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 7px',
                  cursor: appliedIds[id] ? 'default' : 'pointer',
                  fontSize: '10px',
                }}
              >
                {appliedIds[id] ? 'Applied!' : 'Apply Fix'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
                  <div
                    key={id}
                    style={{
                      backgroundColor: '#1f2937',
                      borderLeft: '3px solid #f59e0b',
                      borderRadius: '6px',
                      padding: '8px',
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: '4px', wordBreak: 'break-word' }}>
                      [{anomaly.type}] {anomaly.description}
                    </div>
                    {renderAIDiagnosis(id)}
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {autofixEndpoint && (
                        <button
                          type="button"
                          disabled={aiLoadingId === id}
                          onClick={() => handleExplainAndFix(id, anomalyToGuardianError(anomaly))}
                          style={{
                            background: '#7c3aed',
                            color: 'white',
                            border: 'none',
                            borderRadius: '4px',
                            padding: '4px 8px',
                            cursor: aiLoadingId === id ? 'wait' : 'pointer',
                            fontSize: '11px',
                          }}
                        >
                          {aiLoadingId === id ? 'Analyzing...' : 'Explain & Fix'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(id, formatAnomalyPrompt(anomaly))}
                        style={{
                          background: '#2563eb',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '4px 8px',
                          cursor: 'pointer',
                          fontSize: '11px',
                        }}
                      >
                        {copiedId === id ? 'Copied!' : 'Copy for AI'}
                      </button>
                    </div>
                  </div>
                );
              })}

              {performanceAnomalies.map((perf, idx) => {
                const id = `perf-${perf.timestamp}-${idx}`;
                return (
                  <div
                    key={id}
                    style={{
                      backgroundColor: '#1f2937',
                      border: '1px solid #374151',
                      borderLeft: `3px solid ${perf.severity === 'critical' || perf.severity === 'high' ? '#f97316' : '#38bdf8'}`,
                      borderRadius: '6px',
                      padding: '8px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '4px',
                      }}
                    >
                      <strong style={{ color: '#7dd3fc' }}>
                        Perf [{perf.category}] {perf.component ? `· ${perf.component}` : ''}
                      </strong>
                      <span style={{ color: '#fdba74', fontSize: '11px', whiteSpace: 'nowrap' }}>
                        {perf.value}
                        {perf.unit} (limit {perf.threshold}
                        {perf.unit})
                      </span>
                    </div>

                    {perf.cause && (
                      <div style={{ color: '#e5e7eb', fontSize: '11px', marginBottom: '6px' }}>
                        {perf.cause}
                      </div>
                    )}

                    <div
                      style={{
                        fontSize: '11px',
                        color: '#bae6fd',
                        backgroundColor: 'rgba(14, 165, 233, 0.12)',
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        borderRadius: '4px',
                        padding: '5px 7px',
                        marginBottom: '6px',
                      }}
                    >
                      <strong>Suggested Fix:</strong> {perf.suggestion}
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleCopy(id, formatPerformanceAIPrompt(perf))}
                        style={{
                          background: '#2563eb',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '4px 8px',
                          cursor: 'pointer',
                          fontSize: '11px',
                        }}
                      >
                        {copiedId === id ? 'Copied!' : 'Copy AI Fix Prompt'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '8px 12px',
          borderRadius: '999px',
          border: '1px solid rgba(255,255,255,0.15)',
          backgroundColor: totalIssues > 0 ? '#dc2626' : '#059669',
          color: '#ffffff',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
        }}
      >
        <span>{totalIssues === 0 ? 'Guardian: 0 issues' : `Guardian: ${totalIssues} ${totalIssues === 1 ? 'issue' : 'issues'}`}</span>
      </button>
    </div>
  );
};
