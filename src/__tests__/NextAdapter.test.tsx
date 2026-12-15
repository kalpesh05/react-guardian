import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { GuardianProvider } from '../GuardianProvider';
import { NextErrorFallback, createNextErrorComponent } from '../next';

describe('Next.js App Router adapter (react-safeguard/next)', () => {
  it('renders error details, digest, and reports to GuardianProvider', () => {
    const onError = jest.fn();
    const reset = jest.fn();
    const err = Object.assign(new Error('Database connection failed'), { digest: 'NEXT_DIGEST_123' });

    render(
      <GuardianProvider captureConsole={false} debug={false} onError={onError}>
        <NextErrorFallback error={err} reset={reset} showAIPrompt={true} />
      </GuardianProvider>
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Database connection failed')).toBeInTheDocument();
    expect(screen.getByText('NEXT_DIGEST_123')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy AI Fix Prompt/i })).toBeInTheDocument();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Database connection failed',
        errorBoundary: 'NextErrorBoundary',
        metadata: expect.objectContaining({ digest: 'NEXT_DIGEST_123', nextjs: true }),
      })
    );

    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('trips circuit breaker after repeated resets', () => {
    const reset = jest.fn();
    const err = new Error('Persistent crash');

    render(<NextErrorFallback error={err} reset={reset} />);

    const tryAgain = screen.getByRole('button', { name: /Try Again/i });
    fireEvent.click(tryAgain);
    fireEvent.click(tryAgain);
    fireEvent.click(tryAgain);

    expect(reset).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Repeated crashes detected/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload Page/i })).toBeInTheDocument();
  });

  it('creates a reusable Next.js error page component via createNextErrorComponent', () => {
    const ErrorPage = createNextErrorComponent({ title: 'Route Crashed', showAIPrompt: true });
    const reset = jest.fn();

    render(<ErrorPage error={new Error('Loading chunk 42 failed')} reset={reset} />);

    expect(screen.getByText('Route Crashed')).toBeInTheDocument();
    expect(screen.getByText('Chunk Load Error')).toBeInTheDocument();
    expect(screen.getByText(/Suggested Fix:/i)).toBeInTheDocument();
    expect(screen.getByText(/Stale JS chunk after deploy/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload Page/i })).toBeInTheDocument();
  });
});
