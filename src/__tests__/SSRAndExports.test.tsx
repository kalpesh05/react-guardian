/**
 * @jest-environment node
 */
import React from 'react';
import { renderToString } from 'react-dom/server';
import { GuardianProvider, SmartBoundary, SafeSection, withGuardian } from '../index';
import {
  LayoutWatcher,
  AutoCorrect,
  useLayoutMonitoring,
  useAutoCorrect,
  usePerformanceMonitoring,
} from '../monitoring';

describe('SSR & Subpath Exports', () => {
  it('renders GuardianProvider and SmartBoundary with renderToString without throwing', () => {
    const html = renderToString(
      <GuardianProvider>
        <SmartBoundary>
          <span>SSR Safe</span>
        </SmartBoundary>
      </GuardianProvider>
    );

    expect(html).toContain('SSR Safe');
  });

  it('exports SafeSection alias and withGuardian HOC with SSR support', () => {
    expect(SafeSection).toBe(SmartBoundary);

    const BaseApp: React.FC<{ label: string }> = ({ label }) => <div>{label}</div>;
    const GuardedApp = withGuardian(BaseApp);

    const html = renderToString(<GuardedApp label="Guarded SSR" />);
    expect(html).toContain('Guarded SSR');
    expect(GuardedApp.displayName).toBe('withGuardian(BaseApp)');
  });

  it('exports monitoring primitives from monitoring subpath', () => {
    expect(LayoutWatcher).toBeDefined();
    expect(AutoCorrect).toBeDefined();
    expect(typeof useLayoutMonitoring).toBe('function');
    expect(typeof useAutoCorrect).toBe('function');
    expect(typeof usePerformanceMonitoring).toBe('function');
  });
});
