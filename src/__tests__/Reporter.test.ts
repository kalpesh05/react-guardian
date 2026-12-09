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
});
