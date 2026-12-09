import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { GuardianProvider } from '../GuardianProvider';
import { SmartBoundary } from '../SmartBoundary';
import { useGuardian } from '../useGuardian';
import { formatAIPrompt, classifyError } from '../utils/aiPrompt';

const Thrower: React.FC<{ shouldThrow: boolean }> = ({ shouldThrow }) => {
  if (shouldThrow) {
    throw new Error('Boom!');
  }
  return <div data-testid="healthy">Healthy content</div>;
};

const ErrorCounter: React.FC = () => {
  const { errorCount } = useGuardian();
  return <span data-testid="provider-error-count">{errorCount}</span>;
};

describe('SmartBoundary', () => {
  const originalConsoleError = console.error;

  beforeEach(() => {
    console.error = jest.fn();
  });

  afterEach(() => {
    console.error = originalConsoleError;
  });

  it('works standalone without GuardianProvider and recovers on retry', () => {
    let shouldThrow = true;
    const DynamicThrower = () => {
      if (shouldThrow) {
        throw new Error('Boom!');
      }
      return <div data-testid="healthy">Healthy content</div>;
    };

    render(
      <SmartBoundary>
        <DynamicThrower />
      </SmartBoundary>
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    shouldThrow = false;
    fireEvent.click(screen.getByText('Try Again'));
    expect(screen.getByTestId('healthy')).toBeInTheDocument();
  });

  it('forwards caught errors to GuardianProvider automatically', () => {
    render(
      <GuardianProvider>
        <ErrorCounter />
        <SmartBoundary name="WidgetBoundary">
          <Thrower shouldThrow={true} />
        </SmartBoundary>
      </GuardianProvider>
    );

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByTestId('provider-error-count')).toHaveTextContent('1');
  });

  it('resets error state when resetKeys change and calls onReset', () => {
    const onReset = jest.fn();

    const Wrapper = () => {
      const [key, setKey] = useState(1);
      const [shouldThrow, setShouldThrow] = useState(true);
      return (
        <div>
          <button
            data-testid="reset-btn"
            onClick={() => {
              setShouldThrow(false);
              setKey(2);
            }}
          >
            Reset
          </button>
          <SmartBoundary resetKeys={[key]} onReset={onReset}>
            <Thrower shouldThrow={shouldThrow} />
          </SmartBoundary>
        </div>
      );
    };

    render(<Wrapper />);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('reset-btn'));
    expect(screen.getByTestId('healthy')).toBeInTheDocument();
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('formats and copies an AI fix prompt from DefaultFallback', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <SmartBoundary name="CheckoutCard">
        <Thrower shouldThrow={true} />
      </SmartBoundary>
    );

    const copyBtn = screen.getByRole('button', { name: 'Copy AI Fix Prompt' });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });

    const copiedText = writeText.mock.calls[0][0] as string;
    expect(copiedText).toContain('Boom!');
    expect(copiedText).toContain('CheckoutCard');
    expect(await screen.findByRole('button', { name: 'Copied AI Prompt!' })).toBeInTheDocument();
  });

  it('hides Copy AI Fix Prompt button when showAIPrompt is false', () => {
    render(
      <SmartBoundary showAIPrompt={false}>
        <Thrower shouldThrow={true} />
      </SmartBoundary>
    );

    expect(screen.queryByRole('button', { name: 'Copy AI Fix Prompt' })).not.toBeInTheDocument();
  });

  it('formats concise AI prompt with formatAIPrompt helper', () => {
    const prompt = formatAIPrompt({
      message: 'Cannot read properties of undefined',
      errorBoundary: 'UserProfile',
      componentStack: '    at UserProfile\n    at App',
      timestamp: Date.now(),
    });

    expect(prompt).toContain('Cannot read properties of undefined');
    expect(prompt).toContain('UserProfile');
    expect(prompt).toContain('**Component Stack:**');
  });

  it('classifies chunk-load, hydration, network, and render errors accurately', () => {
    expect(classifyError({ message: 'ChunkLoadError: Loading chunk 12 failed' })).toBe('chunk-load');
    expect(classifyError({ message: 'Hydration failed because initial UI does not match' })).toBe('hydration');
    expect(classifyError({ message: 'Failed to fetch user profile' })).toBe('network');
    expect(classifyError({ message: 'Cannot read properties of null' })).toBe('render');
  });

  it('opens circuit breaker after repeated rapid crashes via resetKeys', () => {
    const onRecovery = jest.fn();

    const RapidCrashWrapper = () => {
      const [key, setKey] = useState(1);
      return (
        <div>
          <button data-testid="retrigger" onClick={() => setKey((k) => k + 1)}>
            Retrigger
          </button>
          <SmartBoundary resetKeys={[key]} onRecovery={onRecovery}>
            <Thrower shouldThrow={true} />
          </SmartBoundary>
        </div>
      );
    };

    render(<RapidCrashWrapper />);

    // 1st crash
    expect(screen.getByText('Render Error')).toBeInTheDocument();
    // 2nd crash
    fireEvent.click(screen.getByTestId('retrigger'));
    // 3rd crash -> circuit opens
    fireEvent.click(screen.getByTestId('retrigger'));

    expect(
      screen.getByText('Repeated crash loop detected — auto-retry paused.')
    ).toBeInTheDocument();
    expect(onRecovery).toHaveBeenCalledTimes(2);
  });
});
