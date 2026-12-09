'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useOptionalGuardianContext } from './GuardianProvider';
import { GuardianDevOverlayProps, LayoutAnomaly } from './types';
import { copyTextToClipboard, formatAIPrompt } from './utils/aiPrompt';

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
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
            <strong>Guardian Inspector ({totalIssues})</strong>
            <div style={{ display: 'flex', gap: '6px' }}>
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
            <p style={{ margin: 0, color: '#9ca3af' }}>No runtime errors or layout anomalies caught.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {errors.map((err, idx) => {
                const id = `err-${err.timestamp}-${idx}`;
                return (
                  <div
                    key={id}
                    style={{
                      backgroundColor: '#1f2937',
                      borderLeft: '3px solid #ef4444',
                      borderRadius: '6px',
                      padding: '8px',
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: '4px', wordBreak: 'break-word' }}>
                      {err.message}
                    </div>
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
