import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  GuardianProvider,
  GuardianDevOverlay,
  RenderGuardian,
  LazyGuardian,
  useRenderTrace,
  useContextTrace,
  PerformanceMonitor,
  getPerformanceFixSuggestion,
  formatPerformanceAIPrompt,
  PerformanceAnomaly,
} from '../index';

describe('Performance & Render Trace Monitoring', () => {
  it('generates actionable fix suggestions and AI prompts for performance bottlenecks', () => {
    const suggestion = getPerformanceFixSuggestion('render-storm', {
      component: 'ProductTable',
      changedProps: ['filters', 'onSort'],
      hasUnstableRefs: true,
    });

    expect(suggestion).toContain('`filters`, `onSort`');
    expect(suggestion).toContain('useCallback/useMemo');
    expect(suggestion).toContain('ProductTable');

    const anomaly: PerformanceAnomaly = {
      category: 'render-storm',
      severity: 'high',
      component: 'ProductTable',
      metricName: 'Re-Render Trace',
      value: 12,
      threshold: 8,
      unit: 'count',
      changedProps: ['filters'],
      cause: 'ProductTable re-rendered 12 times in 1000ms — unstable refs on: filters',
      suggestion,
      timestamp: Date.now(),
    };

    const prompt = formatPerformanceAIPrompt(anomaly);
    expect(prompt).toContain('ProductTable');
    expect(prompt).toContain('`filters`');
    expect(prompt).toContain('Suggested Fix:');
  });

  it('measures operations and respects thresholds in PerformanceMonitor', () => {
    const reported: string[] = [];
    const monitor = new PerformanceMonitor({
      enabled: true,
      threshold: -1,
      maxEntries: 10,
      onMetric: (m) => reported.push(m.name),
    });

    const result = monitor.measure('compute-list', () => 42);
    expect(result).toBe(42);
    expect(monitor.getMetrics()).toHaveLength(1);
    expect(reported).toContain('compute-list');
    monitor.disconnect();
  });

  it('detects slow renders and render storms via RenderGuardian', async () => {
    const anomalies: PerformanceAnomaly[] = [];

    const Counter: React.FC<{ label: string }> = ({ label }) => <div>{label}</div>;

    const Harness: React.FC = () => {
      const [count, setCount] = useState(0);
      return (
        <GuardianProvider
          debug={false}
          performance={{
            enabled: true,
            slowRenderMs: 0,
            renderStormCount: 3,
            renderStormWindowMs: 5000,
          }}
          onPerformanceAnomaly={(a) => anomalies.push(a)}
        >
          <RenderGuardian id="OrdersPanel" cooldownMs={0}>
            <Counter label={`count:${count}`} />
          </RenderGuardian>
          <button type="button" onClick={() => setCount((c) => c + 1)}>
            rerender
          </button>
        </GuardianProvider>
      );
    };

    render(<Harness />);

    // Initial mount triggers slow-render because slowRenderMs=0
    await waitFor(() => {
      expect(
        anomalies.some((a) => a.category === 'slow-render' && a.component === 'OrdersPanel')
      ).toBe(true);
    });

    const btn = screen.getByText('rerender');
    fireEvent.click(btn);
    fireEvent.click(btn);

    await waitFor(() => {
      expect(
        anomalies.some((a) => a.category === 'render-storm' && a.component === 'OrdersPanel')
      ).toBe(true);
    });
  });

  it('detects unstable prop references and emits fix suggestions in useRenderTrace', () => {
    const anomalies: PerformanceAnomaly[] = [];

    const Child: React.FC<{ filters: { active: boolean }; onClick: () => void }> = (props) => {
      const trace = useRenderTrace('ChildRow', props, {
        enabled: true,
        stormCount: 3,
        stormWindowMs: 5000,
        cooldownMs: 0,
        onAnomaly: (a) => anomalies.push(a),
      });
      return <span data-testid="renders">{trace.renderCount}</span>;
    };

    const Parent: React.FC = () => {
      const [tick, setTick] = useState(0);
      return (
        <div>
          {/* Intentionally recreates object & function references on every render */}
          <Child filters={{ active: true }} onClick={() => {}} />
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            tick:{tick}
          </button>
        </div>
      );
    };

    render(<Parent />);
    const btn = screen.getByRole('button');
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(anomalies.length).toBeGreaterThanOrEqual(1);
    const storm = anomalies[anomalies.length - 1];
    expect(storm.category).toBe('render-storm');
    expect(storm.component).toBe('ChildRow');
    expect(storm.changedProps).toEqual(expect.arrayContaining(['filters', 'onClick']));
    expect(storm.cause).toContain('unstable refs');
    expect(storm.suggestion).toContain('useCallback/useMemo');
  });

  it('surfaces performance anomalies and fix suggestions in GuardianDevOverlay', async () => {
    const Harness: React.FC = () => {
      const [n, setN] = useState(0);
      return (
        <GuardianProvider
          debug={false}
          performance={{
            enabled: true,
            slowRenderMs: 0,
            renderStormCount: 5,
          }}
        >
          <RenderGuardian id="SlowWidget" cooldownMs={0}>
            <div>widget:{n}</div>
          </RenderGuardian>
          <button type="button" onClick={() => setN((v) => v + 1)}>
            update
          </button>
          <GuardianDevOverlay enabled={true} />
        </GuardianProvider>
      );
    };

    render(<Harness />);

    await act(async () => {});

    const toggle = screen.getByRole('button', { name: /Guardian:/i });
    expect(toggle.textContent).toMatch(/1 issue|issues/);
    fireEvent.click(toggle);

    expect(screen.getByText(/Perf \[slow-render\]/i)).toBeInTheDocument();
    expect(screen.getByText(/Suggested Fix:/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy AI Fix Prompt/i })).toBeInTheDocument();
  });

  it('detects DOM bloat on unbounded lists with virtualization fix suggestion', () => {
    const anomalies: PerformanceAnomaly[] = [];
    const ul = document.createElement('ul');
    ul.id = 'orders-list';
    for (let i = 0; i < 6; i += 1) {
      ul.appendChild(document.createElement('li'));
    }
    document.body.appendChild(ul);

    const monitor = new PerformanceMonitor({
      enabled: true,
      threshold: 50,
      maxEntries: 10,
      domNodeThreshold: 5,
      domCheckIntervalMs: 0,
      onAnomaly: (a) => anomalies.push(a),
    });

    const detected = monitor.checkDomBloat();
    expect(detected).not.toBeNull();
    expect(detected?.category).toBe('dom-bloat');
    expect(detected?.component).toBe('#orders-list');
    expect(detected?.suggestion).toContain('@tanstack/react-virtual');
    expect(anomalies).toHaveLength(1);

    monitor.disconnect();
    document.body.removeChild(ul);
  });

  it('measures slow lazy chunk boundaries in LazyGuardian and forwards to reporter when enabled', async () => {
    const anomalies: PerformanceAnomaly[] = [];
    const reportedErrors: Array<{ message: string; metadata?: Record<string, any> }> = [];

    const SlowLazyComponent = React.lazy(
      () =>
        new Promise<{ default: React.ComponentType }>((resolve) => {
          setTimeout(() => {
            resolve({
              default: () => <div>Loaded Chunk</div>,
            });
          }, 25);
        })
    );

    render(
      <GuardianProvider
        debug={false}
        reporter={{
          enabled: true,
          customReporter: (err) => {
            reportedErrors.push({ message: err.message, metadata: err.metadata });
          },
        }}
        performance={{
          enabled: true,
          slowChunkMs: 5,
          domCheckIntervalMs: 0,
          reportAnomalies: true,
        }}
        onPerformanceAnomaly={(a) => anomalies.push(a)}
      >
        <LazyGuardian id="ReportsChunk" fallback={<span>Loading...</span>}>
          <SlowLazyComponent />
        </LazyGuardian>
      </GuardianProvider>
    );

    expect(screen.getByText('Loading...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Loaded Chunk')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        anomalies.some((a) => a.category === 'large-chunk' && a.component === 'ReportsChunk')
      ).toBe(true);
    });

    expect(
      reportedErrors.some((e) => e.message.includes('[perf:large-chunk]') && e.metadata?.performanceAnomaly)
    ).toBe(true);
  });

  it('detects context provider value churn via useContextTrace', () => {
    const anomalies: PerformanceAnomaly[] = [];

    const ProviderHarness: React.FC = () => {
      const [tick, setTick] = useState(0);
      const value = { user: 'ada' }; // Intentionally un-memoized every render
      useContextTrace('AuthContext', value, {
        enabled: true,
        churnCount: 2,
        windowMs: 5000,
        cooldownMs: 0,
        onAnomaly: (a) => anomalies.push(a),
      });
      return (
        <button type="button" onClick={() => setTick((t) => t + 1)}>
          tick:{tick}
        </button>
      );
    };

    render(<ProviderHarness />);
    const btn = screen.getByRole('button');
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(anomalies.some((a) => a.category === 'context-churn' && a.component === 'AuthContext')).toBe(
      true
    );
    expect(anomalies[0].suggestion).toContain('useMemo');
  });

  it('detects JS heap growth in PerformanceMonitor and attributes LoAF scripts', () => {
    const originalMemory = (performance as any).memory;
    let simulatedBytes = 10 * 1024 * 1024;
    Object.defineProperty(performance, 'memory', {
      configurable: true,
      get: () => ({ usedJSHeapSize: simulatedBytes }),
    });

    try {
      const anomalies: PerformanceAnomaly[] = [];
      const monitor = new PerformanceMonitor({
        enabled: true,
        threshold: 50,
        maxEntries: 10,
        domCheckIntervalMs: 0,
        memoryGrowthMb: 20,
        memoryCheckIntervalMs: 0,
        onAnomaly: (a) => anomalies.push(a),
      });

      expect(monitor.checkMemoryGrowth()).toBeNull(); // Captures 10MB baseline
      simulatedBytes = 40 * 1024 * 1024; // +30MB growth
      const leak = monitor.checkMemoryGrowth();

      expect(leak).not.toBeNull();
      expect(leak?.category).toBe('memory-leak');
      expect(leak?.value).toBe(30);
      expect(leak?.suggestion).toContain('useEffect cleanup');
      expect(anomalies).toHaveLength(1);
      monitor.disconnect();
    } finally {
      if (originalMemory === undefined) {
        delete (performance as any).memory;
      } else {
        Object.defineProperty(performance, 'memory', {
          configurable: true,
          value: originalMemory,
        });
      }
    }

    const loafSuggestion = getPerformanceFixSuggestion('loaf', { scriptName: 'analytics.js' });
    expect(loafSuggestion).toContain('analytics.js');
  });

  it('supports shallowOnly mode in useRenderTrace without JSON.stringify', () => {
    const stringifySpy = jest.spyOn(JSON, 'stringify');
    const unstableResults: string[][] = [];

    const ShallowChild: React.FC<{ config: { a: number }; onClick: () => void }> = (props) => {
      const trace = useRenderTrace('ShallowChild', props, {
        enabled: true,
        shallowOnly: true,
        stormCount: 99,
      });
      unstableResults.push(trace.unstableRefProps);
      return <span>{props.config.a}</span>;
    };

    const Parent: React.FC = () => {
      const [tick, setTick] = useState(0);
      return (
        <div>
          <ShallowChild config={{ a: 1 }} onClick={() => {}} />
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            re-render:{tick}
          </button>
        </div>
      );
    };

    render(<Parent />);
    fireEvent.click(screen.getByRole('button'));

    expect(stringifySpy).not.toHaveBeenCalled();
    expect(unstableResults[unstableResults.length - 1]).toEqual(
      expect.arrayContaining(['config', 'onClick'])
    );
    stringifySpy.mockRestore();
  });
});
