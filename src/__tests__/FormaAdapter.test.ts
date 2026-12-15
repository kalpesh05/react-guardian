import { Reporter } from '../Reporter';
import { createFormaReporter } from '../adapters/forma';
import { GuardianError } from '../types';

describe('createFormaReporter', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (global.fetch as jest.Mock).mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends POST with X-Agent-Key, mapped payload, and forwards fix suggestions', async () => {
    const formaResponse = {
      explanation: 'Guard against undefined user before reading name',
      patch_diff: '--- a/Profile.tsx\n+++ b/Profile.tsx\n- return user.name;\n+ return user?.name ?? null;',
      autofix_pr_url: 'https://github.com/acme/web/pull/101',
    };

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(formaResponse),
    });

    const onFixSuggested = jest.fn();
    const config = createFormaReporter({
      endpoint: 'https://forma.example.com/api/v1/errors',
      agentKey: 'forma-agent-123',
      onFixSuggested,
    });

    const reporter = new Reporter(config);

    const error: GuardianError = {
      message: "Cannot read properties of undefined (reading 'name')",
      stack: 'TypeError: Cannot read properties of undefined...',
      componentStack: 'at Profile (Profile.tsx:12)',
      errorBoundary: 'MainBoundary',
      category: 'render',
      sessionId: 'trace-abc-999',
      url: 'https://app.example.com/profile',
      userAgent: 'Mozilla/5.0',
      metadata: {
        userId: 'u_1',
        token: 'secret-jwt',
      },
      timestamp: Date.now(),
    };

    await reporter.report(error);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://forma.example.com/api/v1/errors',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Agent-Key': 'forma-agent-123',
        },
        body: JSON.stringify({
          message: "Cannot read properties of undefined (reading 'name')",
          error_trace: 'TypeError: Cannot read properties of undefined...',
          component_stack: 'at Profile (Profile.tsx:12)',
          error_boundary: 'MainBoundary',
          error_category: 'render',
          trace_id: 'trace-abc-999',
          user_context: {
            url: 'https://app.example.com/profile',
            userAgent: 'Mozilla/5.0',
            metadata: {
              userId: 'u_1',
              token: '[REDACTED]',
            },
          },
        }),
      }
    );

    expect(onFixSuggested).toHaveBeenCalledTimes(1);
    expect(onFixSuggested).toHaveBeenCalledWith(
      expect.objectContaining({
        ...formaResponse,
        suggestion: expect.objectContaining({
          type: 'component',
          code: formaResponse.patch_diff,
        }),
      })
    );

    await reporter.stop();
  });

  it('defaults categories to render and hydration', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({}),
    });

    const config = createFormaReporter({
      endpoint: 'https://forma.example.com/api/v1/errors',
      agentKey: 'forma-agent-123',
    });

    const reporter = new Reporter(config);

    await reporter.report({
      message: 'Failed to fetch',
      category: 'network',
      timestamp: Date.now(),
    });
    await reporter.report({
      message: 'Loading chunk 4 failed',
      category: 'chunk-load',
      timestamp: Date.now(),
    });

    expect(global.fetch).not.toHaveBeenCalled();

    await reporter.report({
      message: 'Hydration failed',
      category: 'hydration',
      timestamp: Date.now(),
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);

    await reporter.stop();
  });

  it('does not call onFixSuggested when response has no fix fields', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ status: 'queued' }),
    });

    const onFixSuggested = jest.fn();
    const config = createFormaReporter({
      endpoint: 'https://forma.example.com/api/v1/errors',
      agentKey: 'forma-agent-123',
      onFixSuggested,
    });

    const reporter = new Reporter(config);
    await reporter.report({
      message: 'Render error',
      category: 'render',
      timestamp: Date.now(),
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(onFixSuggested).not.toHaveBeenCalled();

    await reporter.stop();
  });
});
