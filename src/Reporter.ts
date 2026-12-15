import { GuardianError, ReporterConfig } from './types';

const DEFAULT_DEDUPE_WINDOW_MS = 10000;
const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|auth|cookie|api_?key|apikey|credential|session/i;

function scrubObject(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value as object)) {
    return '[Circular]';
  }
  seen.add(value as object);

  if (Array.isArray(value)) {
    return value.map((item) => scrubObject(item, seen));
  }

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = scrubObject(val, seen);
    }
  }
  return result;
}

export class Reporter {
  private config: ReporterConfig;
  private queue: GuardianError[] = [];
  private flushTimer?: NodeJS.Timeout;
  private recentErrors = new Map<string, number>();

  constructor(config?: ReporterConfig) {
    this.config = {
      batchSize: 10,
      flushInterval: 5000,
      dedupeWindowMs: DEFAULT_DEDUPE_WINDOW_MS,
      scrubMetadata: true,
      enabled: true,
      ...config
    };

    if (this.config.enabled) {
      this.startFlushTimer();
    }
  }

  /**
   * Report an error to the configured endpoint or custom reporter
   */
  async report(error: GuardianError): Promise<void> {
    if (!this.config.enabled) {
      return;
    }

    if (this.config.categories) {
      if (!error.category || !this.config.categories.includes(error.category)) {
        return;
      }
    }

    if (this.isDuplicate(error)) {
      return;
    }

    const sanitizedError = this.sanitizeError(error);

    // If custom reporter is provided, use it immediately without queueing
    if (this.config.customReporter) {
      try {
        await this.config.customReporter(sanitizedError);
      } catch (err) {
        console.error('Custom reporter failed:', err);
      }
      return;
    }

    // Add to queue
    this.queue.push(sanitizedError);

    // Check if we should flush immediately
    if (this.queue.length >= (this.config.batchSize || 10)) {
      await this.flush();
    }
  }

  /**
   * Flush all queued errors
   */
  async flush(): Promise<void> {
    if (this.queue.length === 0 || !this.config.endpoint) {
      return;
    }

    const errorsToSend = [...this.queue];
    this.queue = [];

    try {
      const response = await fetch(this.config.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.config.apiKey && { 'Authorization': `Bearer ${this.config.apiKey}` }),
          ...this.config.headers
        },
        body: JSON.stringify({
          errors: errorsToSend,
          timestamp: Date.now(),
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
          url: typeof window !== 'undefined' ? window.location.href : undefined
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      if (this.config.onResponse) {
        let data: any;
        if (typeof response.json === 'function') {
          try {
            data = await response.json();
          } catch {
            data = undefined;
          }
        }
        try {
          this.config.onResponse(data, errorsToSend);
        } catch (cbErr) {
          console.error('Reporter onResponse callback failed:', cbErr);
        }
      }
    } catch (error) {
      console.error('Failed to report errors:', error);
      // Re-queue errors for retry, but limit the queue size
      if (this.queue.length < 100) {
        this.queue.unshift(...errorsToSend);
      }
    }
  }

  /**
   * Start the automatic flush timer
   */
  private startFlushTimer(): void {
    if (typeof window === 'undefined') {
      return;
    }

    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }

    this.flushTimer = setInterval(() => {
      if (this.queue.length > 0) {
        this.flush();
      }
    }, this.config.flushInterval || 5000);
  }

  /**
   * Stop the reporter and flush any remaining errors
   */
  async stop(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = undefined;
    }

    await this.flush();
  }

  /**
   * Update reporter configuration
   */
  updateConfig(newConfig: Partial<ReporterConfig>): void {
    this.config = { ...this.config, ...newConfig };
    
    if (this.config.enabled) {
      this.startFlushTimer();
    } else if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = undefined;
    }
  }

  /**
   * Get current queue size
   */
  getQueueSize(): number {
    return this.queue.length;
  }

  /**
   * Clear the error queue
   */
  clearQueue(): void {
    this.queue = [];
  }

  private isDuplicate(error: GuardianError): boolean {
    const windowMs = this.config.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS;
    if (windowMs <= 0) {
      return false;
    }

    const now = Date.now();
    const key = `${error.message}\0${error.componentStack || ''}`;
    const lastSeen = this.recentErrors.get(key);

    if (lastSeen !== undefined && now - lastSeen < windowMs) {
      return true;
    }

    this.recentErrors.set(key, now);

    if (this.recentErrors.size > 100) {
      for (const [entryKey, timestamp] of this.recentErrors.entries()) {
        if (now - timestamp >= windowMs) {
          this.recentErrors.delete(entryKey);
        }
      }
    }

    return false;
  }

  private sanitizeError(error: GuardianError): GuardianError {
    if (!error.metadata || this.config.scrubMetadata === false) {
      return error;
    }

    const scrubbedMetadata =
      typeof this.config.scrubMetadata === 'function'
        ? this.config.scrubMetadata(error.metadata)
        : (scrubObject(error.metadata) as Record<string, any>);

    return {
      ...error,
      metadata: scrubbedMetadata
    };
  }
}
