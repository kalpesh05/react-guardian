import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { GuardianProvider } from '../GuardianProvider';
import { useGuardian } from '../useGuardian';

// Test component that uses the guardian context
const TestComponent = () => {
  const { reportError, errorCount } = useGuardian();
  
  return (
    <div>
      <span data-testid="error-count">{errorCount}</span>
      <button 
        onClick={() => reportError({ message: 'Test error', timestamp: Date.now() })}
        data-testid="report-error"
      >
        Report Error
      </button>
    </div>
  );
};

describe('GuardianProvider', () => {
  it('should provide guardian context to children', () => {
    render(
      <GuardianProvider>
        <TestComponent />
      </GuardianProvider>
    );

    expect(screen.getByTestId('error-count')).toHaveTextContent('0');
  });

  it('should handle error reporting', () => {
    render(
      <GuardianProvider>
        <TestComponent />
      </GuardianProvider>
    );

    const reportButton = screen.getByTestId('report-error');
    fireEvent.click(reportButton);

    expect(screen.getByTestId('error-count')).toHaveTextContent('1');
  });

  describe('console capture', () => {
    const originalConsoleError = console.error;
    const originalConsoleWarn = console.warn;

    afterEach(() => {
      console.error = originalConsoleError;
      console.warn = originalConsoleWarn;
    });

    it('captures console.error and console.warn by default and forwards to original console', () => {
      const spyError = jest.fn();
      const spyWarn = jest.fn();
      console.error = spyError;
      console.warn = spyWarn;

      const onError = jest.fn();
      const { unmount } = render(
        <GuardianProvider onError={onError}>
          <TestComponent />
        </GuardianProvider>
      );

      act(() => {
        console.error('API request failed', new Error('Timeout'));
        console.warn('Deprecated prop used');
      });

      expect(spyError).toHaveBeenCalledTimes(1);
      expect(spyWarn).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('error-count')).toHaveTextContent('2');

      expect(onError).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          message: expect.stringContaining('API request failed'),
          severity: 'error',
          source: 'console-error',
        })
      );
      expect(onError).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          message: 'Deprecated prop used',
          severity: 'warning',
          source: 'console-warn',
          stack: expect.any(String),
        })
      );

      unmount();
      expect(console.error).toBe(spyError);
      expect(console.warn).toBe(spyWarn);
    });

    it('respects captureConsole={false} and selective { error, warn } config', () => {
      console.error = jest.fn();
      console.warn = jest.fn();

      const { unmount } = render(
        <GuardianProvider captureConsole={false}>
          <TestComponent />
        </GuardianProvider>
      );

      act(() => {
        console.error('Should be ignored');
        console.warn('Should also be ignored');
      });
      expect(screen.getByTestId('error-count')).toHaveTextContent('0');
      unmount();

      render(
        <GuardianProvider captureConsole={{ error: true, warn: false }}>
          <TestComponent />
        </GuardianProvider>
      );

      act(() => {
        console.warn('Warn ignored');
      });
      expect(screen.getByTestId('error-count')).toHaveTextContent('0');
      act(() => {
        console.error('Error captured');
      });
      expect(screen.getByTestId('error-count')).toHaveTextContent('1');
    });

    it('prevents infinite recursion when onError logs to console.error', () => {
      console.error = jest.fn();
      const onError = jest.fn(() => {
        console.error('Logged inside onError');
      });

      render(
        <GuardianProvider onError={onError}>
          <TestComponent />
        </GuardianProvider>
      );

      act(() => {
        console.error('Initial failure');
      });
      expect(onError).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('error-count')).toHaveTextContent('1');
    });

    it('logs startup confirmation via console.info when debug is true', () => {
      const originalInfo = console.info;
      const spyInfo = jest.fn();
      console.info = spyInfo;

      try {
        render(
          <GuardianProvider debug={true}>
            <TestComponent />
          </GuardianProvider>
        );

        expect(spyInfo).toHaveBeenCalledWith(
          expect.stringContaining('[react-safeguard] Active — watching render errors, unhandled rejections, and console.error / console.warn.')
        );
      } finally {
        console.info = originalInfo;
      }
    });
  });

  describe('network capture, presets, and devOverlay', () => {
    const originalFetch = window.fetch;

    afterEach(() => {
      window.fetch = originalFetch;
    });

    it('captures 5xx fetch responses and rejected fetch calls when captureNetwork is enabled', async () => {
      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
        } as Response)
        .mockRejectedValueOnce(new Error('Failed to fetch'));
      window.fetch = mockFetch as unknown as typeof fetch;

      const onError = jest.fn();
      const { unmount } = render(
        <GuardianProvider captureNetwork={true} captureConsole={false} debug={false} onError={onError}>
          <TestComponent />
        </GuardianProvider>
      );

      await act(async () => {
        await window.fetch('http://localhost:3000/api/v1/login', { method: 'POST' });
      });

      await act(async () => {
        await expect(window.fetch('https://api.mixpanel.com/decide')).rejects.toThrow('Failed to fetch');
      });

      expect(onError).toHaveBeenCalledTimes(2);
      expect(onError).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          category: 'network',
          source: 'network',
          severity: 'error',
          message: expect.stringContaining('HTTP 503 Service Unavailable (POST http://localhost:3000/api/v1/login)'),
        })
      );
      expect(onError).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          category: 'network',
          source: 'network',
          severity: 'error',
          message: expect.stringContaining('Network request failed (GET https://api.mixpanel.com/decide): Failed to fetch'),
        })
      );

      unmount();
      expect(window.fetch).toBe(mockFetch);
    });

    it('ignores reporter.endpoint and ignoreUrls when captureNetwork is enabled', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      } as Response);
      window.fetch = mockFetch as unknown as typeof fetch;

      const onError = jest.fn();
      render(
        <GuardianProvider
          captureNetwork={{ enabled: true, ignoreUrls: ['/ignored-health'] }}
          reporter={{ endpoint: 'https://telemetry.example.com/ingest', enabled: false }}
          captureConsole={false}
          debug={false}
          onError={onError}
        >
          <TestComponent />
        </GuardianProvider>
      );

      await act(async () => {
        await window.fetch('https://telemetry.example.com/ingest', { method: 'POST' });
        await window.fetch('/ignored-health');
      });

      expect(onError).not.toHaveBeenCalled();
    });

    it('renders GuardianDevOverlay when devOverlay or preset="nextjs" is used', () => {
      render(
        <GuardianProvider preset="nextjs" debug={false}>
          <TestComponent />
        </GuardianProvider>
      );

      expect(screen.getByRole('button', { name: /Guardian: 0 issues/i })).toBeInTheDocument();
    });
  });
});
