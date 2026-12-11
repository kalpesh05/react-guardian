'use client';

import React from 'react';
import { GuardianProvider } from './GuardianProvider';
import { SmartBoundary } from './SmartBoundary';
import { GuardianProviderProps } from './types';

/**
 * Convenience HOC that wraps a root component with GuardianProvider and a top-level SmartBoundary.
 */
export function withGuardian<P extends object>(
  Component: React.ComponentType<P>,
  providerProps?: Omit<GuardianProviderProps, 'children'>
) {
  const componentName = Component.displayName || Component.name || 'Component';
  const WrappedComponent: React.FC<P> = (props) => (
    <GuardianProvider {...providerProps}>
      <SmartBoundary name={componentName}>
        <Component {...props} />
      </SmartBoundary>
    </GuardianProvider>
  );

  WrappedComponent.displayName = `withGuardian(${componentName})`;
  return WrappedComponent;
}
