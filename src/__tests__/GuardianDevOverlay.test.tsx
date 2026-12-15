import React from 'react';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { GuardianProvider, useGuardianContext } from '../GuardianProvider';
import { SmartBoundary } from '../SmartBoundary';
import { GuardianDevOverlay } from '../dev';
import { getFixSuggestion } from '../utils/aiPrompt';

const Thrower: React.FC = () => {
  throw new Error('Overlay test crash');
};

describe('GuardianDevOverlay', () => {
  const originalConsoleError = console.error;

  beforeEach(() => {
    console.error = jest.fn();
  });

  afterEach(() => {
    console.error = originalConsoleError;
  });

  it('shows 0 issues initially and opens drawer with caught errors', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <GuardianProvider>
        <SmartBoundary name="CardWidget">
          <Thrower />
        </SmartBoundary>
        <GuardianDevOverlay />
      </GuardianProvider>
    );

    const pill = screen.getByRole('button', { name: 'Guardian: 1 issue' });
    fireEvent.click(pill);

    const dialog = screen.getByRole('dialog', { name: 'Guardian Inspector' });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Overlay test crash')).toBeInTheDocument();
    expect(within(dialog).getByText(/Component:/)).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Thrower/).length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByText(/Page:/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Where:/)).toBeInTheDocument();

    const showStackBtn = within(dialog).getByRole('button', { name: 'Show Stack' });
    fireEvent.click(showStackBtn);
    expect(within(dialog).getByRole('button', { name: 'Hide Stack' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy for AI' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('Overlay test crash');

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('button', { name: 'Guardian: 0 issues' })).toBeInTheDocument();
  });

  it('renders nothing when enabled is false', () => {
    const { container } = render(
      <GuardianProvider>
        <GuardianDevOverlay enabled={false} />
      </GuardianProvider>
    );

    expect(container.firstChild).toBeNull();
  });

  it('allows verifying setup via Test Capture button when 0 issues exist', () => {
    render(
      <GuardianProvider>
        <GuardianDevOverlay />
      </GuardianProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Guardian: 0 issues' }));
    const dialog = screen.getByRole('dialog', { name: 'Guardian Inspector' });
    expect(within(dialog).getByText(/Active — watching render errors/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Test Capture' }));
    expect(screen.getByRole('button', { name: 'Guardian: 1 issue' })).toBeInTheDocument();
    expect(within(dialog).getByText('Guardian test error — monitoring is active!')).toBeInTheDocument();
  });

  it('displays Suggested Fix and Healed badge when auto-heal runs', () => {
    const Trigger: React.FC = () => {
      const { reportError, triggerWhitePageFix } = useGuardianContext();
      return (
        <div>
          <button
            type="button"
            onClick={() =>
              reportError({
                message: "TypeError: Cannot read properties of undefined (reading 'split')",
                severity: 'error',
                source: 'console-error',
                timestamp: Date.now(),
              })
            }
          >
            Trigger Null Error
          </button>
          <button type="button" onClick={() => triggerWhitePageFix?.()}>
            Trigger White Page Heal
          </button>
        </div>
      );
    };

    render(
      <GuardianProvider preset="dev" captureConsole={false} debug={false}>
        <Trigger />
      </GuardianProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Null Error' }));
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Trigger White Page Heal' }));
    });

    fireEvent.click(screen.getByRole('button', { name: /Guardian: 1 issue/i }));
    const dialog = screen.getByRole('dialog', { name: 'Guardian Inspector' });

    expect(within(dialog).getByText(/Suggested Fix:/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/optional chaining \(\?\.\)/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Healed: 1/i)).toBeInTheDocument();
  });

  it('returns targeted fix suggestions across error categories', () => {
    expect(
      getFixSuggestion({
        message: 'HTTP 503 Service Unavailable (POST /api/v1/login)',
        category: 'network',
        metadata: { status: 503 },
        timestamp: Date.now(),
      })
    ).toMatch(/Server returned 503/i);

    expect(
      getFixSuggestion({
        message: 'Hydration failed because the initial UI does not match',
        timestamp: Date.now(),
      })
    ).toMatch(/SSR\/client mismatch/i);

    expect(
      getFixSuggestion({
        message: 'Server error',
        metadata: { digest: 'DIGEST_99' },
        timestamp: Date.now(),
      })
    ).toMatch(/DIGEST_99/);

    expect(
      getFixSuggestion({
        message: 'Some completely custom domain error',
        timestamp: Date.now(),
      })
    ).toBeNull();
  });

  it('calls autofix endpoint on Explain & Fix and renders Root Cause, Diff, Lesson, and Apply Fix', async () => {
    const originalFetch = window.fetch;
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          suggestion: {
            id: 'fix_1',
            type: 'js',
            description: 'Missing null check in decrypt()',
            rootCause: 'decrypt() calls str.split() when str is undefined.',
            diff: "- const parts = str.split(':');\n+ if (!str) return null;",
            lesson: 'Always guard string helpers against undefined inputs.',
            filePath: 'src/crypt.js',
            line: 2,
            confidence: 0.9,
            confidenceLevel: 'high',
            replacement: {
              target: "const parts = str.split(':');",
              code: 'if (!str) return null;',
            },
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ applied: true, filePath: 'src/crypt.js' }),
      } as Response);
    window.fetch = mockFetch as unknown as typeof fetch;

    try {
      const Trigger: React.FC = () => {
        const { reportError } = useGuardianContext();
        return (
          <button
            type="button"
            onClick={() =>
              reportError({
                message: "TypeError: Cannot read properties of undefined (reading 'split')",
                timestamp: Date.now(),
              })
            }
          >
            Report Bug
          </button>
        );
      };

      render(
        <GuardianProvider
          captureConsole={false}
          debug={false}
          autofix={{ enabled: true, endpoint: '/api/guardian-fix' }}
        >
          <Trigger />
          <GuardianDevOverlay />
        </GuardianProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Report Bug' }));
      fireEvent.click(screen.getByRole('button', { name: /Guardian: 1 issue/i }));
      const dialog = screen.getByRole('dialog', { name: 'Guardian Inspector' });

      fireEvent.click(within(dialog).getByRole('button', { name: 'Explain & Fix' }));

      await waitFor(() => {
        expect(within(dialog).getByText(/AI Diagnosis/i)).toBeInTheDocument();
      });
      expect(within(dialog).getByText(/decrypt\(\) calls str\.split\(\) when str is undefined/i)).toBeInTheDocument();
      expect(within(dialog).getByText(/Always guard string helpers against undefined inputs/i)).toBeInTheDocument();
      expect(within(dialog).getByText(/src\/crypt\.js:2/i)).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Apply Fix' }));
      await waitFor(() => {
        expect(within(dialog).getByRole('button', { name: 'Applied!' })).toBeInTheDocument();
      });
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('shows Explain & Fix on layout anomaly cards and sends selector/computedStyles', async () => {
    const originalFetch = window.fetch;
    const mockFetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        suggestion: {
          id: 'fix_anom_1',
          type: 'css',
          description: 'Child overflows container.',
          rootCause: 'Parent has fixed height without overflow: auto.',
          diff: '+ overflow-y: auto;',
          lesson: 'Use overflow-y: auto or min-height instead of fixed height.',
          confidence: 0.3,
          confidenceLevel: 'low',
        },
      }),
    } as Response);
    window.fetch = mockFetch as unknown as typeof fetch;

    try {
      const Trigger: React.FC = () => {
        const { reportAnomaly } = useGuardianContext();
        return (
          <button
            type="button"
            onClick={() =>
              reportAnomaly({
                type: 'overflow',
                element: document.body,
                severity: 'medium',
                description: 'Element overflows parent container (X: false, Y: true)',
                selector: '.forgot-card',
                computedStyles: { overflowY: 'visible' },
                timestamp: Date.now(),
              })
            }
          >
            Trigger Anomaly
          </button>
        );
      };

      render(
        <GuardianProvider
          captureConsole={false}
          debug={false}
          autofix={{ enabled: true, endpoint: '/api/guardian-fix' }}
        >
          <Trigger />
          <GuardianDevOverlay />
        </GuardianProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Trigger Anomaly' }));
      fireEvent.click(screen.getByRole('button', { name: /Guardian: 1 issue/i }));
      const dialog = screen.getByRole('dialog', { name: 'Guardian Inspector' });

      fireEvent.click(within(dialog).getByRole('button', { name: 'Explain & Fix' }));

      await waitFor(() => {
        expect(within(dialog).getByText(/Parent has fixed height without overflow: auto/i)).toBeInTheDocument();
      });

      const bodySent = JSON.parse(mockFetch.mock.calls[0][1].body as string);
      expect(bodySent.error.metadata).toEqual(
        expect.objectContaining({
          layoutAnomaly: true,
          selector: '.forgot-card',
        })
      );
    } finally {
      window.fetch = originalFetch;
    }
  });
});
