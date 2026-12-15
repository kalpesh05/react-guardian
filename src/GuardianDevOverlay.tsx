'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useOptionalGuardianContext } from './GuardianProvider';
import { GuardianDevOverlayProps, LayoutAnomaly } from './types';
import { copyTextToClipboard, extractErrorInsight, formatAIPrompt, getFixSuggestion } from './utils/aiPrompt';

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

export const GuardianDevOverlay: React.FC<GuardianDevOverlayProps> = ({
  enabled = process.env.NODE_ENV !== 'production',
  position = 'bottom-right',
}) => {
  const ctx = useOptionalGuardianContext();
  const [open, setOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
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
  const totalIssues = ctx.errorCount + ctx.anomalyCount;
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

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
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
