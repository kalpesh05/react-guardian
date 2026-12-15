import { Reporter } from '../Reporter';

describe('Reporter', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (global.fetch as jest.Mock).mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('calls customReporter immediately when configured', async () => {
    const customReporter = jest.fn();
    const reporter = new Reporter({ customReporter, enabled: true });

    await reporter.report({ message: 'Custom error', timestamp: Date.now() });
    expect(customReporter).toHaveBeenCalledTimes(1);

    await reporter.stop();
  });

  it('batches and flushes to endpoint when batchSize is reached', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true });
    const reporter = new Reporter({
      endpoint: 'https://example.com/errors',
      batchSize: 2,
      flushInterval: 10000,
      enabled: true,
    });

    await reporter.report({ message: 'Err 1', timestamp: Date.now() });
    expect(global.fetch).not.toHaveBeenCalled();

    await reporter.report({ message: 'Err 2', timestamp: Date.now() });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(reporter.getQueueSize()).toBe(0);

    await reporter.stop();
  });

  it('merges custom headers and calls onResponse with parsed JSON on flush', async () => {
    const serverPayload = { prUrl: 'https://github.com/org/repo/pull/42' };
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(serverPayload),
    });

    const onResponse = jest.fn();
    const reporter = new Reporter({
      endpoint: 'https://example.com/errors',
      headers: { 'X-Agent-Key': 'secret-agent-key' },
      batchSize: 1,
      onResponse,
      enabled: true,
    });

    await reporter.report({
      message: 'Render crash',
      category: 'render',
      timestamp: Date.now(),
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'https://example.com/errors',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-Agent-Key': 'secret-agent-key',
        }),
      })
    );

    expect(onResponse).toHaveBeenCalledTimes(1);
    expect(onResponse).toHaveBeenCalledWith(
      serverPayload,
      expect.arrayContaining([
        expect.objectContaining({ message: 'Render crash', category: 'render' }),
      ])
    );

    await reporter.stop();
  });

  it('filters errors by configured categories', async () => {
    const customReporter = jest.fn();
    const reporter = new Reporter({
      categories: ['render', 'hydration'],
      customReporter,
      enabled: true,
    });

    await reporter.report({
      message: 'Network timeout',
      category: 'network',
      timestamp: Date.now(),
    });
    await reporter.report({
      message: 'Chunk failed',
      category: 'chunk-load',
      timestamp: Date.now(),
    });
    await reporter.report({
      message: 'Uncategorized error',
      timestamp: Date.now(),
    });
    expect(customReporter).not.toHaveBeenCalled();

    await reporter.report({
      message: 'Hydration mismatch',
      category: 'hydration',
      timestamp: Date.now(),
    });
    expect(customReporter).toHaveBeenCalledTimes(1);

    await reporter.stop();
  });

  it('deduplicates identical message + componentStack within cooldown window', async () => {
    const customReporter = jest.fn();
    const reporter = new Reporter({
      customReporter,
      dedupeWindowMs: 5000,
      enabled: true,
    });

    const error = {
      message: 'Maximum update depth exceeded',
      componentStack: 'at InfiniteLoop (App.tsx:10)',
      timestamp: Date.now(),
    };

    await reporter.report(error);
    await reporter.report({ ...error, timestamp: Date.now() + 100 });
    await reporter.report({ ...error, timestamp: Date.now() + 200 });

    expect(customReporter).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(5001);

    await reporter.report({ ...error, timestamp: Date.now() });
    expect(customReporter).toHaveBeenCalledTimes(2);

    await reporter.stop();
  });

  it('scrubs sensitive keys from metadata by default without mutating input', async () => {
    const customReporter = jest.fn();
    const reporter = new Reporter({
      customReporter,
      enabled: true,
    });

    const originalMetadata = {
      password: 'my-secret-password',
      token: 'jwt-token',
      authorization: 'Bearer abc',
      cookie: 'session=xyz',
      nested: {
        apiKey: 'key-123',
        safeField: 'hello',
      },
      route: '/checkout',
    };

    await reporter.report({
      message: 'Checkout error',
      metadata: originalMetadata,
      timestamp: Date.now(),
    });

    expect(customReporter).toHaveBeenCalledTimes(1);
    const sentError = customReporter.mock.calls[0][0];

    expect(sentError.metadata).toEqual({
      password: '[REDACTED]',
      token: '[REDACTED]',
      authorization: '[REDACTED]',
      cookie: '[REDACTED]',
      nested: {
        apiKey: '[REDACTED]',
        safeField: 'hello',
      },
      route: '/checkout',
    });

    // Original object must remain untouched
    expect(originalMetadata.password).toBe('my-secret-password');
    expect(originalMetadata.nested.apiKey).toBe('key-123');

    await reporter.stop();
  });
});
