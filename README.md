# React Safeguard (`react-safeguard`) 🛡️

[![npm version](https://img.shields.io/npm/v/react-safeguard.svg)](https://www.npmjs.com/package/react-safeguard)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-blue.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://opensource.org/licenses/MIT)

Zero-config React Error Boundary built for **AI-generated React apps and human developers** — featuring 1-click **"Copy AI Fix Prompt"** fallbacks, a dev inspector pill, rapid-crash circuit breakers, automatic `ChunkLoadError` reload protection, and Next.js App Router (`'use client'`) support.

## Why Try `react-safeguard`?

- **Broken UI → 1-Click AI Fix:** In development, crashed boundaries classify the error (`Render Error`, `Network Error`, `Chunk Load Error`, `Hydration Mismatch`) and give you a **"Copy AI Fix Prompt"** button — paste it straight into Cursor, Lovable, Bolt, or Antigravity without opening DevTools.
- **Floating Dev Inspector (`react-safeguard/dev`):** A compact `Guardian: 0 issues` pill that collects caught errors and layout anomalies with one-click **"Copy for AI"** and **"Clear"**.
- **Stops Infinite Crash Loops:** Trips a circuit breaker after repeated rapid crashes (`3` within `5s`) so buggy `useEffect` / `resetKeys` loops don't freeze your browser tab.
- **1-Line Drop-In:** `withGuardian(App)` or `<GuardianProvider><SafeSection>` works with zero required props, and ships `llms.txt` inside the package for AI agents.

## Feature Comparison

| Capability | `react-safeguard` | `react-error-boundary` |
|---|---|---|
| Declarative Error Boundary + `resetKeys` + `onReset` | ✅ | ✅ |
| 1-Click **"Copy AI Fix Prompt"** Fallback & Error Classification | ✅ | ❌ |
| Rapid-Crash Circuit Breaker (stops infinite retry loops) | ✅ | ❌ |
| Dev-Only Floating Inspector Pill (`react-safeguard/dev`) | ✅ | ❌ |
| Global `error` & `unhandledrejection` capture | ✅ | ❌ |
| Loop-guarded `ChunkLoadError` reload recovery | ✅ | ❌ |
| Batched error reporting (`Reporter`) | ✅ | ❌ |
| Opt-in white-screen & layout anomaly detection (`react-safeguard/monitoring`) | ✅ | ❌ |
| Opt-in render-trace, prop/context churn, INP & lazy-chunk monitoring with fix suggestions | ✅ | ❌ |
| Next.js App Router (`'use client'`) & React 19 SSR-safe | ✅ | ✅ |

## Installation

```bash
npm install react-safeguard
# or
yarn add react-safeguard
```

## 10-Second Quick Start (AI Agents & Humans)

Wrap your app with zero required props:

```tsx
import { GuardianProvider, SafeSection } from 'react-safeguard';
import { GuardianDevOverlay } from 'react-safeguard/dev';

export function App() {
  return (
    <GuardianProvider>
      <SafeSection name="AppRoot">
        <YourApp />
      </SafeSection>
      <GuardianDevOverlay />
    </GuardianProvider>
  );
}
```

Or wrap your root component in a single line:

```tsx
import { withGuardian } from 'react-safeguard';
export default withGuardian(App);
```

### 1-Prop Presets (`dev`, `nextjs`, `strict`) + Network Capture

Use `preset="dev"` (for Vite/CRA/Webpack SPAs) or `preset="nextjs"` to enable console capture, `4xx`/`5xx`/CORS `fetch` & `XMLHttpRequest` capture, layout/white-page healing, and the floating Inspector in one prop — no second `<GuardianDevOverlay />` import required:

```tsx
<GuardianProvider preset="dev">
  <SafeSection name="AppRoot">
    <YourApp />
  </SafeSection>
</GuardianProvider>
```

Common React, Next.js, and network errors (`503`, `401`, `CORS`, `Hydration Mismatch`, `ChunkLoadError`, `Cannot read properties of undefined`) automatically display an offline **`Suggested Fix:`** hint inside the Inspector — **no API key needed**.

### Local AI Fixer CLI (`npx react-safeguard dev`) — Zero Backend Files

Want **`Explain & Fix`** inside the Inspector (**Root Cause + Code Diff + What You Learn + 1-click Apply Fix**) using your own **Gemini**, **OpenAI**, or **Anthropic** key?

1. Start the local sidecar in your project root:
   ```bash
   GEMINI_API_KEY=your_key npx react-safeguard dev --allow-apply
   # Or use OPENAI_API_KEY / ANTHROPIC_API_KEY (or --provider, --port, --model)
   ```
2. Connect your provider:
   ```tsx
   <GuardianProvider
     preset="dev"
     autofix={{ enabled: true, endpoint: 'http://localhost:4111/fix' }}
   >
     <App />
   </GuardianProvider>
   ```

*(Using Next.js App Router or Express and prefer 1 terminal? Export `POST = createAutofixHandler({ provider: 'gemini', apiKey: process.env.GEMINI_API_KEY, allowApply: true })` from `react-safeguard/server` and pass `endpoint: '/api/guardian-fix'`.)*

### Next.js App Router (`react-safeguard/next`)

```tsx
// app/error.tsx (or app/global-error.tsx)
'use client';
import { createNextErrorComponent } from 'react-safeguard/next';

export default createNextErrorComponent();
```

### How to Verify It's Working

1. **Check Your Browser Console (Dev Mode):** As soon as `<GuardianProvider>` or `withGuardian(App)` mounts in development, it logs a confirmation message:
   ```text
   [react-safeguard] Active — watching render errors, unhandled rejections, and console.error / console.warn.
   ```
   *(Silent in production; pass `debug={false}` to silence in dev.)*
2. **Check the Dev Pill:** If you added `<GuardianDevOverlay />`, a green **`Guardian: 0 issues`** pill appears in the bottom-right corner.
3. **Click `Test Capture`:** Click the pill to open the Inspector and press **`Test Capture`** — the pill turns red (`Guardian: 1 issue`), proving the provider, overlay, and reporter are wired up.
4. **Check Red Console Errors / Warnings:** Run `console.error('test')` or `console.warn('test')` in DevTools — `GuardianProvider` captures both automatically along with a stack trace showing **where** the log came from (`captureConsole` is enabled by default; pass `captureConsole={false}` or `captureConsole={{ error: true, warn: false }}` to customize).

### What Every Piece Does (No Guesswork)

| Export / Prop | Plain-English Purpose | Required? |
|---|---|---|
| `<GuardianProvider>` | Root wrapper that listens for global `window` errors, unhandled promise rejections, `console.error`, and `console.warn`. | Yes (or use `withGuardian`) |
| `<SafeSection>` / `<SmartBoundary>` | React Error Boundary that catches component render crashes, classifies them, shows a fallback UI with **Copy AI Fix Prompt**, and prevents infinite crash loops. (`SafeSection` is an alias for `SmartBoundary`.) | Recommended |
| `withGuardian(App)` | 1-line shortcut that wraps your component with `<GuardianProvider>` + `<SmartBoundary>` automatically. | Alternative to manual wrapping |
| `<GuardianDevOverlay />` (`react-safeguard/dev`) | Floating dev-only pill (`Guardian: 0 issues`) to inspect caught errors, console warnings, and layout anomalies, with **Test Capture** and **Copy for AI**. Auto-hidden in production. | Optional (recommended in dev) |
| `resetKeys={[...]}` | Optional array on `<SafeSection>` (e.g. `[userId]`, `[pathname]`). When any value changes, a crashed boundary automatically resets and re-renders without clicking "Try Again". | Optional |
| `onReset={() => ...}` | Optional callback that runs when a boundary resets (via `resetKeys` or clicking "Try Again") so you can refetch data or clear stale state. | Optional |
| `captureConsole` | Captures `console.error` & `console.warn` with stack traces (default `true`). Pass `false` or `{ error: true, warn: false }` to customize. | Optional (default `true`) |
| `debug` | Prints the `[react-safeguard] Active...` confirmation in `console.info` during development (default `true` in `development`, `false` in production). | Optional |
| `reporter` | Sends caught errors in batches to your backend endpoint (`{ endpoint, apiKey }`) or `customReporter`. | Optional |
| `layoutWatcher` / `autoCorrect` | Opt-in DOM/layout anomaly & white-screen detection (`enabled: false` by default, enabled in `preset="dev"` / `"nextjs"`). | Optional |
| `preset` | `'default' \| 'dev' \| 'nextjs' \| 'strict'` — turns on `captureNetwork`, `layoutWatcher`, `autoCorrect`, and inline `devOverlay` in one prop. | Optional |
| `autofix` | `{ enabled: true, endpoint: 'http://localhost:4111/fix' }` — enables **`Explain & Fix`** (**Root Cause + Diff + What You Learn + Apply Fix**) via `npx react-safeguard dev` or `react-safeguard/server`. | Optional |
| `useRenderTrace(..., { shallowOnly: true })` | Uses fast `O(N)` top-level `Object.is` shallow checks instead of `JSON.stringify` for large component trees. | Optional |

### What is `resetKeys`? (Optional)

You **do not** need `resetKeys` to get started. It is an optional array of values (like `[userId]`, `[pathname]`, or `[selectedTab]`) on `<SafeSection>` / `<SmartBoundary>`:

- **Without `resetKeys`:** If a section crashes, it stays on the fallback card until the user clicks **"Try Again"**.
- **With `resetKeys={[userId]}`:** Whenever any value in the array changes (for example, navigating from `/users/1` to `/users/2` or switching tabs), the boundary **automatically clears the error and re-renders** the section — and calls `onReset?.()` if provided.

```tsx
<SafeSection name="UserProfile" resetKeys={[userId]} onReset={() => refetchUser()}>
  <UserProfile userId={userId} />
</SafeSection>
```

> **AI-First + Human-Friendly:** When a section crashes in development, the fallback card classifies the error (`Render Error`, `Network Error`, `Chunk Load Error`, `Hydration Mismatch`), pauses auto-retry if a rapid crash loop occurs, and provides a **"Copy AI Fix Prompt"** button so anyone can paste the exact fix context into Cursor, Lovable, Bolt, or Antigravity.

> **Optional Monitoring:** Layout and white-screen monitoring are **disabled by default** (`enabled: false`, `autoReload: false`). Enable them via `layoutWatcher={{ enabled: true }}` / `autoCorrect={{ enabled: true }}` or import directly from `react-safeguard/monitoring`.

### Next.js Setup (App Router & Pages Router)

**App Router (`app/layout.tsx`)** — works directly with zero function props:

```tsx
import { GuardianProvider, SafeSection } from 'react-safeguard';
import { GuardianDevOverlay } from 'react-safeguard/dev';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <GuardianProvider>
          <SafeSection name="AppRoot">{children}</SafeSection>
          <GuardianDevOverlay />
        </GuardianProvider>
      </body>
    </html>
  );
}
```

> If you pass callbacks (`onError`, `onReset`, `fallback`) at the root in App Router, wrap `<GuardianProvider>` in a `'use client'` `app/providers.tsx` component first.

**Pages Router (`pages/_app.tsx`)**:

```tsx
import type { AppProps } from 'next/app';
import { withGuardian } from 'react-safeguard';

function MyApp({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}

export default withGuardian(MyApp);
```

## Common React & Next.js Errors Solved

| Error / Symptom | What `react-safeguard` Does |
|---|---|
| `ChunkLoadError: Loading chunk ... failed` / `Failed to fetch dynamically imported module` | Classifies as `chunk-load` and performs loop-guarded reload recovery (30s cooldown) |
| `Hydration failed` / `Text content does not match` / `Minified React error #418`, `#423`, `#425` | Classifies as `hydration` and generates a structured AI fix prompt with component stack |
| `Maximum update depth exceeded` / infinite `useEffect` or `resetKeys` crash loop | Trips the rapid-crash circuit breaker (`3` crashes in `5s`) so the browser tab doesn't freeze |
| Unhandled `fetch` / `unhandledrejection` or render crashes | Captured globally by `GuardianProvider` and surfaced in `GuardianDevOverlay` (`react-safeguard/dev`) |

> **For AI Coding Agents:** `react-safeguard` ships `llms.txt` and an agent skill (`skills/react-safeguard/SKILL.md`) inside the npm package.

## Quick Reference

| Feature | Component/Hook | Use Case |
|---------|----------------|----------|
| **Error Boundaries** | `<SmartBoundary>` / `<SafeSection>` | Catch React errors & copy AI fix prompts |
| **1-Line App Wrapper** | `withGuardian(App)` | Wrap root app with provider + boundary |
| **Global Monitoring** | `<GuardianProvider>` | Setup monitoring (zero required props) |
| **Dev Inspector Pill** | `<GuardianDevOverlay>` (`react-safeguard/dev`) | Floating badge with "Copy for AI" |
| **Error Reporting** | `useGuardian()` | Manual error reporting |
| **Layout Monitoring** | `useLayoutMonitoring()` | Detect layout issues |
| **Auto-Correct** | `useAutoCorrect()` | Opt-in white-page & break diagnostics |
| **Recovery** | `useRecovery()` | Handle failed operations |
| **Performance** | `usePerformanceMonitoring()` | Track performance |
| **HOC** | `withSmartBoundary()` | Wrap individual components |

## Quick Start

### 1. Wrap your app with GuardianProvider

```tsx
import React from 'react';
import { GuardianProvider } from 'react-safeguard';

function App() {
  return (
    <GuardianProvider
      reporter={{
        endpoint: 'https://your-api.com/errors',
        apiKey: 'your-api-key'
      }}
      onError={(error) => console.log('Error caught:', error)}
      onAnomaly={(anomaly) => console.log('Layout anomaly:', anomaly)}
      autoCorrect={{
        enabled: true,
        whitePageDetection: { enabled: true, threshold: 0.3 },
        pageBreakDetection: { enabled: true, selectors: ['main', '.content'] },
        visualHealing: { enabled: true, strategies: ['reload-component', 'fix-layout'] }
      }}
      onAutoCorrect={(action) => console.log('Auto-correct applied:', action)}
    >
      <YourApp />
    </GuardianProvider>
  );
}
```

### 2. Add SmartBoundary to catch errors

```tsx
import { SmartBoundary } from 'react-safeguard';

function MyComponent() {
  return (
    <SmartBoundary
      name="MyComponent"
      fallback={({ error, retry }) => (
        <div>
          <h3>Something went wrong</h3>
          <p>{error.message}</p>
          <button onClick={retry}>Try Again</button>
        </div>
      )}
    >
      <RiskyComponent />
    </SmartBoundary>
  );
}
```

### 3. Use hooks for manual monitoring

```tsx
import { useGuardian, useLayoutMonitoring, useAutoCorrect } from 'react-safeguard';

function MyComponent() {
  const { reportError } = useGuardian();
  const { monitorElement } = useLayoutMonitoring();
  const { autoCorrectCount, triggerWhitePageFix } = useAutoCorrect();

  const handleAsyncOperation = async () => {
    try {
      await riskyAsyncOperation();
    } catch (error) {
      reportError({
        message: error.message,
        metadata: { operation: 'riskyAsyncOperation' }
      });
    }
  };

  useEffect(() => {
    const element = document.getElementById('my-element');
    if (element) {
      const stopMonitoring = monitorElement(element);
      return stopMonitoring;
    }
  }, []);

  return <div id="my-element">Content</div>;
}
```

## Auto-Correct Features

React Guardian includes powerful auto-correct capabilities to automatically fix common UI issues:

### White Page Detection & Fix
- **Automatic Detection**: Monitors page content ratio to detect white/empty pages
- **Content Restoration**: Restores content from history when available
- **Fallback Injection**: Injects loading content for empty pages
- **Page Reload**: Automatically reloads when content cannot be restored

### Page Break Detection & Fix
- **Layout Monitoring**: Detects elements with unexpected positioning or sizing
- **Automatic Repositioning**: Fixes elements positioned outside viewport
- **Layout Healing**: Applies CSS fixes to broken layouts
- **Component Reloading**: Forces re-render of problematic components

### Visual Healing
- **Invisible Element Fix**: Makes hidden elements visible
- **Overflow Correction**: Fixes elements that overflow viewport
- **Z-Index Issues**: Resolves layering problems
- **Display Issues**: Fixes elements with display: none

### Configuration

```tsx
<GuardianProvider
  autoCorrect={{
    enabled: true,
    whitePageDetection: {
      enabled: true,
      threshold: 0.3,        // Minimum content ratio (30%)
      checkInterval: 5000    // Check every 5 seconds
    },
    pageBreakDetection: {
      enabled: true,
      selectors: ['main', '.content', '#app'],
      minHeight: 100         // Minimum element height
    },
    visualHealing: {
      enabled: true,
      strategies: [
        'reload-component',  // Force component re-render
        'restore-content',   // Restore from history
        'fix-layout',        // Apply CSS fixes
        'inject-fallback',   // Inject fallback content
        'retry-render'       // Retry rendering
      ]
    }
  }}
  onAutoCorrect={(action) => {
    console.log('Auto-correct applied:', action);
    // action.type: 'white-page-fix' | 'page-break-fix' | 'layout-heal' | 'content-restore'
  }}
>
  <YourApp />
</GuardianProvider>
```

### Manual Auto-Correct

```tsx
import { useAutoCorrect } from 'react-safeguard';

function MyComponent() {
  const { 
    autoCorrectCount, 
    lastAutoCorrect,
    saveContentSnapshot,
    triggerWhitePageFix,
    triggerPageBreakFix 
  } = useAutoCorrect();

  const handleSaveSnapshot = () => {
    saveContentSnapshot();
  };

  const handleFixWhitePage = () => {
    triggerWhitePageFix();
  };

  const handleFixPageBreak = (element) => {
    triggerPageBreakFix(element);
  };

  return (
    <div>
      <p>Auto-corrects applied: {autoCorrectCount}</p>
      <p>Last action: {lastAutoCorrect?.description}</p>
      <button onClick={handleSaveSnapshot}>Save Snapshot</button>
      <button onClick={handleFixWhitePage}>Fix White Page</button>
    </div>
  );
}
```

## Performance & Render Trace Monitoring (Opt-In)

`react-safeguard` includes opt-in runtime performance monitoring that detects bottlenecks **and pairs each finding with a root cause, an actionable fix suggestion, and a 1-click "Copy AI Fix Prompt" button** in `GuardianDevOverlay`. Zero overhead when disabled.

### 1. Enable Provider-Level Performance Monitoring

```tsx
import { GuardianProvider } from 'react-safeguard';
import { GuardianDevOverlay } from 'react-safeguard/dev';

<GuardianProvider
  performance={{
    enabled: true,
    slowRenderMs: 16,       // Flag <RenderGuardian> commits slower than 16ms
    renderStormCount: 10,   // Flag >= 10 renders within renderStormWindowMs
    longTaskMs: 50,         // Flag main-thread Long Tasks (>50ms)
    inpMs: 200,             // Flag slow click/input interactions (INP)
    largeChunkKb: 250,      // Flag JS script chunks >= 250KB
    slowChunkMs: 1000,      // Flag <LazyGuardian> chunks taking >= 1000ms
    domNodeThreshold: 1500, // Flag unbounded list/table containers
    memoryGrowthMb: 50,     // Flag JS heap growth >= 50MB (Chromium)
    reportAnomalies: false, // Set true to forward anomalies to Reporter
  }}
  onPerformanceAnomaly={(anomaly) => {
    console.log(anomaly.category, anomaly.cause, anomaly.suggestion);
  }}
>
  <App />
  <GuardianDevOverlay />
</GuardianProvider>
```

### 2. Trace Slow Subtrees (`<RenderGuardian>`) & Re-Render Causes (`useRenderTrace`)

```tsx
import { RenderGuardian, useRenderTrace, useContextTrace } from 'react-safeguard/monitoring';

function AuthProvider({ children }: { children: React.ReactNode }) {
  const value = { user: 'ada' };
  // Flags un-memoized Context value objects that force all consumers to re-render
  useContextTrace('AuthContext', value);
  return <>{children}</>;
}

function OrderTable(props: { filters: Record<string, unknown>; onSort: () => void }) {
  // Flags unstable inline object/function references across rapid re-renders
  useRenderTrace('OrderTable', props);

  return <table>...</table>;
}

export function OrdersPage() {
  return (
    <RenderGuardian id="OrdersSection" slowRenderMs={16}>
      <OrderTable filters={{ active: true }} onSort={() => {}} />
    </RenderGuardian>
  );
}
```

### 3. Measure Code-Split Chunks (`<LazyGuardian>`)

```tsx
import React from 'react';
import { LazyGuardian } from 'react-safeguard/monitoring';

const ReportsChart = React.lazy(() => import('./ReportsChart'));

export function Dashboard() {
  return (
    <LazyGuardian id="ReportsChart" slowChunkMs={800} fallback={<div>Loading chart...</div>}>
      <ReportsChart />
    </LazyGuardian>
  );
}
```

## API Reference

### GuardianProvider

The main provider component that sets up error monitoring and reporting.

```tsx
interface GuardianProviderProps {
  children: ReactNode;
  reporter?: ReporterConfig;
  recovery?: {
    enabled?: boolean;
    strategies?: RecoveryStrategy[];
    maxRetries?: number;
    fallbackComponent?: ComponentType<any>;
  };
  layoutWatcher?: {
    enabled?: boolean;
    interval?: number;
    selectors?: string[];
    thresholds?: {
      overflow?: number;
      clipping?: number;
      positioning?: number;
    };
  };
  onError?: (error: GuardianError) => void;
  onAnomaly?: (anomaly: LayoutAnomaly) => void;
  onRecovery?: (action: RecoveryAction) => void;
}
```

### SmartBoundary

A React error boundary with smart recovery capabilities.

```tsx
interface SmartBoundaryProps {
  children: ReactNode;
  fallback?: ComponentType<{ error: GuardianError; retry: () => void }>;
  onError?: (error: GuardianError) => void;
  onRecovery?: (action: RecoveryAction) => void;
  isolate?: boolean;
  name?: string;
}
```

### Hooks

#### useGuardian

Main hook for accessing Guardian functionality.

```tsx
const {
  reportError,
  reportAnomaly,
  triggerRecovery,
  isRecovering,
  errorCount,
  anomalyCount,
  lastError,
  lastAnomaly
} = useGuardian();
```

#### useErrorReporting

Hook for manual error reporting with utilities.

```tsx
const {
  reportError,
  reportAsyncError,
  reportNetworkError,
  reportValidationError,
  errorCount,
  lastError
} = useErrorReporting();
```

#### useLayoutMonitoring

Hook for layout monitoring and anomaly detection.

```tsx
const {
  checkElementAnomaly,
  monitorElement,
  reportAnomaly,
  anomalyCount,
  lastAnomaly
} = useLayoutMonitoring();
```

#### useRecovery

Hook for recovery management.

```tsx
const {
  retryOperation,
  fallbackToDefault,
  reloadPage,
  redirectTo,
  isRecovering
} = useRecovery();
```

#### usePerformanceMonitoring

Hook for performance monitoring.

```tsx
const {
  measurePerformance,
  measureAsyncPerformance
} = usePerformanceMonitoring();
```

## Configuration

### Reporter Configuration

```tsx
interface ReporterConfig {
  endpoint?: string;
  apiKey?: string;
  batchSize?: number;
  flushInterval?: number;
  customReporter?: (error: GuardianError) => void | Promise<void>;
  enabled?: boolean;
}
```

### Layout Watcher Configuration

```tsx
interface LayoutWatcherConfig {
  enabled: boolean;
  interval: number;
  selectors: string[];
  thresholds: {
    overflow: number;
    clipping: number;
    positioning: number;
  };
  onAnomaly: (anomaly: LayoutAnomaly) => void;
}
```

## Advanced Usage

### Custom Recovery Strategies

```tsx
import { RecoveryEngine } from 'react-safeguard';

const recoveryEngine = new RecoveryEngine({
  enabled: true,
  strategies: ['retry', 'fallback', 'reload'],
  maxRetries: 3,
  onRecovery: (action) => {
    console.log('Recovery action:', action);
  }
});

// Get smart recovery suggestions
const suggestions = recoveryEngine.getSmartRecoverySuggestions(error);
```

### Custom Layout Monitoring

```tsx
import { LayoutWatcher } from 'react-safeguard';

const layoutWatcher = new LayoutWatcher({
  enabled: true,
  interval: 1000,
  selectors: ['.important-element', '#critical-component'],
  thresholds: {
    overflow: 0.1,
    clipping: 0.1,
    positioning: 0.1
  },
  onAnomaly: (anomaly) => {
    console.log('Layout anomaly detected:', anomaly);
  }
});

layoutWatcher.start();
```

### Custom Error Reporter

```tsx
import { Reporter } from 'react-safeguard';

const reporter = new Reporter({
  endpoint: 'https://your-api.com/errors',
  apiKey: 'your-api-key',
  batchSize: 10,
  flushInterval: 5000,
  customReporter: async (error) => {
    // Custom reporting logic
    await fetch('/api/custom-errors', {
      method: 'POST',
      body: JSON.stringify(error)
    });
  }
});
```

## Types

### GuardianError

```tsx
interface GuardianError {
  message: string;
  stack?: string;
  componentStack?: string;
  errorBoundary?: string;
  timestamp: number;
  userId?: string;
  sessionId?: string;
  userAgent?: string;
  url?: string;
  metadata?: Record<string, any>;
}
```

### LayoutAnomaly

```tsx
interface LayoutAnomaly {
  type: 'overflow' | 'clipping' | 'positioning' | 'sizing' | 'visibility';
  element: Element;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  timestamp: number;
  selector?: string;
  computedStyles?: Record<string, string>;
  boundingRect?: DOMRect;
}
```

### RecoveryAction

```tsx
interface RecoveryAction {
  strategy: 'retry' | 'fallback' | 'reload' | 'redirect' | 'custom';
  fallbackComponent?: ComponentType<any>;
  redirectUrl?: string;
  retryCount?: number;
  maxRetries?: number;
  customAction?: () => void | Promise<void>;
}
```

## Real-World Examples

### 1. Complete App Setup

```tsx
import React from 'react';
import { GuardianProvider, SmartBoundary } from 'react-safeguard';

// Custom fallback component
const ErrorFallback = ({ error, retry }) => (
  <div style={{ padding: '20px', textAlign: 'center' }}>
    <h2>🚨 Something went wrong</h2>
    <p>{error.message}</p>
    <button onClick={retry} style={{ padding: '10px 20px' }}>
      Try Again
    </button>
  </div>
);

function App() {
  return (
    <GuardianProvider
      reporter={{
        endpoint: 'https://api.yourapp.com/errors',
        apiKey: process.env.REACT_APP_ERROR_API_KEY,
        batchSize: 5,
        flushInterval: 10000
      }}
      autoCorrect={{
        enabled: true,
        whitePageDetection: { enabled: true, threshold: 0.3 },
        pageBreakDetection: { 
          enabled: true, 
          selectors: ['main', '.content', '#root'],
          minHeight: 200
        },
        visualHealing: { 
          enabled: true, 
          strategies: ['reload-component', 'fix-layout', 'inject-fallback']
        }
      }}
      onError={(error) => {
        console.error('Error caught:', error);
        // Send to analytics
        analytics.track('error', { message: error.message });
      }}
      onAnomaly={(anomaly) => {
        console.warn('Layout anomaly:', anomaly);
      }}
      onAutoCorrect={(action) => {
        console.log('Auto-correct applied:', action);
      }}
    >
      <SmartBoundary fallback={ErrorFallback}>
        <MyApp />
      </SmartBoundary>
    </GuardianProvider>
  );
}
```

### 2. E-commerce Product Page

```tsx
import { SmartBoundary, useGuardian, useLayoutMonitoring } from 'react-safeguard';

const ProductPage = () => {
  const { reportError } = useGuardian();
  const { monitorElement } = useLayoutMonitoring();

  useEffect(() => {
    // Monitor critical product elements
    const productImage = document.getElementById('product-image');
    const priceElement = document.getElementById('product-price');
    
    if (productImage) monitorElement(productImage);
    if (priceElement) monitorElement(priceElement);
  }, []);

  const handleAddToCart = async () => {
    try {
      await addToCart(productId);
    } catch (error) {
      reportError({
        message: 'Failed to add product to cart',
        metadata: { productId, userId, action: 'addToCart' }
      });
    }
  };

  return (
    <div>
      <SmartBoundary name="ProductImage">
        <ProductImage id="product-image" />
      </SmartBoundary>
      
      <SmartBoundary name="ProductPrice">
        <PriceDisplay id="product-price" />
      </SmartBoundary>
      
      <button onClick={handleAddToCart}>Add to Cart</button>
    </div>
  );
};
```

### 3. Dashboard with Multiple Boundaries

```tsx
import { SmartBoundary, useGuardian } from 'react-safeguard';

const Dashboard = () => {
  const { reportError, errorCount } = useGuardian();

  return (
    <div className="dashboard">
      <header>
        <h1>Dashboard</h1>
        {errorCount > 0 && (
          <div className="error-indicator">
            ⚠️ {errorCount} errors detected
          </div>
        )}
      </header>
      
      <div className="dashboard-grid">
        <SmartBoundary 
          name="UserStats"
          fallback={({ error, retry }) => (
            <div className="widget-error">
              <p>Stats unavailable</p>
              <button onClick={retry}>Retry</button>
            </div>
          )}
        >
          <UserStatsWidget />
        </SmartBoundary>
        
        <SmartBoundary name="RecentActivity">
          <RecentActivityWidget />
        </SmartBoundary>
        
        <SmartBoundary name="Charts">
          <ChartsWidget />
        </SmartBoundary>
      </div>
    </div>
  );
};
```

### 4. Form with Error Handling

```tsx
import { useGuardian, useErrorReporting } from 'react-safeguard';

const ContactForm = () => {
  const { reportError } = useGuardian();
  const { reportValidationError, reportNetworkError } = useErrorReporting();
  const [formData, setFormData] = useState({});

  const validateForm = (data) => {
    if (!data.email) {
      reportValidationError('email', data.email, 'required');
      return false;
    }
    if (!data.message) {
      reportValidationError('message', data.message, 'required');
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm(formData)) return;

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        body: JSON.stringify(formData)
      });
      
      if (!response.ok) {
        reportNetworkError('/api/contact', response.status, response);
        return;
      }
      
      // Success
    } catch (error) {
      reportError({
        message: 'Form submission failed',
        metadata: { formData, error: error.message }
      });
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <input 
        type="email" 
        onChange={(e) => setFormData({...formData, email: e.target.value})}
      />
      <textarea 
        onChange={(e) => setFormData({...formData, message: e.target.value})}
      />
      <button type="submit">Send</button>
    </form>
  );
};
```

### 5. Data Fetching with Recovery

```tsx
import { useRecovery, useGuardian } from 'react-safeguard';

const DataComponent = () => {
  const { retryOperation, fallbackToDefault } = useRecovery();
  const { reportError } = useGuardian();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/data');
      const result = await response.json();
      setData(result);
    } catch (error) {
      reportError({
        message: 'Data fetch failed',
        metadata: { endpoint: '/api/data' }
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    retryOperation(fetchData, 3).catch(() => {
      fallbackToDefault();
    });
  };

  useEffect(() => {
    fetchData().catch(() => {
      // Error will be handled by retryOperation
    });
  }, []);

  if (loading) return <div>Loading...</div>;
  if (!data) return <button onClick={handleRetry}>Retry</button>;

  return <div>{/* Render data */}</div>;
};
```

### 6. Performance Monitoring

```tsx
import { usePerformanceMonitoring } from 'react-safeguard';

const HeavyComponent = () => {
  const { measurePerformance, measureAsyncPerformance } = usePerformanceMonitoring();
  const [data, setData] = useState(null);

  const processLargeDataset = (dataset) => {
    return measurePerformance('data-processing', () => {
      // Heavy computation
      return dataset.map(item => ({
        ...item,
        processed: true,
        timestamp: Date.now()
      }));
    });
  };

  const fetchAndProcessData = async () => {
    const result = await measureAsyncPerformance('data-fetch', async () => {
      const response = await fetch('/api/large-dataset');
      return response.json();
    });
    
    const processed = processLargeDataset(result);
    setData(processed);
  };

  return (
    <div>
      <button onClick={fetchAndProcessData}>
        Load Heavy Data
      </button>
      {data && <div>Data loaded: {data.length} items</div>}
    </div>
  );
};
```

### 7. Auto-Correct in Action

```tsx
import { useAutoCorrect } from 'react-safeguard';

const AutoCorrectDemo = () => {
  const { 
    autoCorrectCount, 
    lastAutoCorrect,
    saveContentSnapshot,
    triggerWhitePageFix 
  } = useAutoCorrect();

  const simulateWhitePage = () => {
    // Simulate white page by hiding content
    document.body.style.display = 'none';
    setTimeout(() => {
      document.body.style.display = 'block';
    }, 1000);
  };

  const saveSnapshot = () => {
    saveContentSnapshot();
    alert('Content snapshot saved!');
  };

  return (
    <div>
      <h3>Auto-Correct Demo</h3>
      <p>Auto-corrects applied: {autoCorrectCount}</p>
      {lastAutoCorrect && (
        <p>Last action: {lastAutoCorrect.description}</p>
      )}
      
      <button onClick={saveSnapshot}>
        Save Content Snapshot
      </button>
      <button onClick={triggerWhitePageFix}>
        Trigger White Page Fix
      </button>
      <button onClick={simulateWhitePage}>
        Simulate White Page
      </button>
    </div>
  );
};
```

### 8. Higher-Order Component Usage

```tsx
import { withSmartBoundary } from 'react-safeguard';

// Wrap any component with error boundary
const SafeComponent = withSmartBoundary(MyRiskyComponent, {
  name: 'MyRiskyComponent',
  fallback: ({ error, retry }) => (
    <div className="error-fallback">
      <h3>Component Error</h3>
      <p>{error.message}</p>
      <button onClick={retry}>Retry</button>
    </div>
  )
});

// Use in your app
function App() {
  return (
    <div>
      <SafeComponent />
      <OtherComponent />
    </div>
  );
}
```

### 9. Custom Error Reporter

```tsx
import { Reporter } from 'react-safeguard';

// Custom reporter that sends to multiple services
const customReporter = new Reporter({
  customReporter: async (error) => {
    // Send to Sentry
    Sentry.captureException(error);
    
    // Send to custom API
    await fetch('/api/errors', {
      method: 'POST',
      body: JSON.stringify({
        ...error,
        source: 'react-safeguard',
        timestamp: Date.now()
      })
    });
    
    // Send to analytics
    analytics.track('error', {
      message: error.message,
      stack: error.stack,
      url: error.url
    });
  }
});

// Use in GuardianProvider
<GuardianProvider
  reporter={{
    customReporter: customReporter.report.bind(customReporter)
  }}
>
  <App />
</GuardianProvider>
```

### 10. Production Configuration

```tsx
// Production setup with all features
const ProductionApp = () => {
  return (
    <GuardianProvider
      reporter={{
        endpoint: process.env.REACT_APP_ERROR_ENDPOINT,
        apiKey: process.env.REACT_APP_ERROR_API_KEY,
        batchSize: 10,
        flushInterval: 30000,
        enabled: process.env.NODE_ENV === 'production'
      }}
      recovery={{
        enabled: true,
        strategies: ['retry', 'fallback', 'reload'],
        maxRetries: 3,
        fallbackComponent: DefaultFallback
      }}
      layoutWatcher={{
        enabled: true,
        interval: 5000,
        selectors: ['main', '.content', '[data-critical]'],
        thresholds: {
          overflow: 0.1,
          clipping: 0.1,
          positioning: 0.1
        }
      }}
      autoCorrect={{
        enabled: true,
        whitePageDetection: {
          enabled: true,
          threshold: 0.2,
          checkInterval: 10000
        },
        pageBreakDetection: {
          enabled: true,
          selectors: ['main', '.content', '#app'],
          minHeight: 150
        },
        visualHealing: {
          enabled: true,
          strategies: ['reload-component', 'fix-layout', 'inject-fallback']
        }
      }}
      onError={(error) => {
        // Production error handling
        console.error('Production error:', error);
      }}
      onAnomaly={(anomaly) => {
        // Production anomaly handling
        console.warn('Layout anomaly:', anomaly);
      }}
      onAutoCorrect={(action) => {
        // Production auto-correct logging
        console.log('Auto-correct applied:', action);
      }}
    >
      <SmartBoundary fallback={ProductionFallback}>
        <App />
      </SmartBoundary>
    </GuardianProvider>
  );
};
```

## Basic Examples

### Simple Error Boundary

```tsx
import { SmartBoundary } from 'react-safeguard';

function App() {
  return (
    <SmartBoundary>
      <MyApp />
    </SmartBoundary>
  );
}
```

### Advanced Error Boundary with Custom Fallback

```tsx
import { SmartBoundary } from 'react-safeguard';

const CustomFallback = ({ error, retry }) => (
  <div className="error-boundary">
    <h2>Oops! Something went wrong</h2>
    <p>{error.message}</p>
    <button onClick={retry}>Try Again</button>
  </div>
);

function App() {
  return (
    <SmartBoundary
      fallback={CustomFallback}
      onError={(error) => {
        // Custom error handling
        analytics.track('error', { message: error.message });
      }}
    >
      <MyApp />
    </SmartBoundary>
  );
}
```

### Layout Monitoring

```tsx
import { useLayoutMonitoring } from 'react-safeguard';

function MyComponent() {
  const { monitorElement, checkElementAnomaly } = useLayoutMonitoring();

  useEffect(() => {
    const element = document.getElementById('my-element');
    if (element) {
      const stopMonitoring = monitorElement(element, 1000);
      return stopMonitoring;
    }
  }, []);

  return <div id="my-element">Content</div>;
}
```

### Performance Monitoring

```tsx
import { usePerformanceMonitoring } from 'react-safeguard';

function MyComponent() {
  const { measurePerformance, measureAsyncPerformance } = usePerformanceMonitoring();

  const handleClick = () => {
    measurePerformance('button-click', () => {
      // Expensive operation
      processData();
    });
  };

  const handleAsyncClick = async () => {
    await measureAsyncPerformance('async-operation', async () => {
      await fetchData();
    });
  };

  return (
    <div>
      <button onClick={handleClick}>Sync Operation</button>
      <button onClick={handleAsyncClick}>Async Operation</button>
    </div>
  );
}
```

## Common Use Cases

### 🛒 E-commerce Applications
- **Product pages**: Monitor product images and pricing elements
- **Shopping cart**: Handle cart errors gracefully
- **Checkout process**: Auto-correct payment form issues
- **Product listings**: Detect and fix layout breaks

### 📊 Dashboard Applications
- **Widget isolation**: Each widget has its own error boundary
- **Data visualization**: Monitor chart rendering
- **Real-time updates**: Handle connection failures
- **User notifications**: Show error states clearly

### 📱 Mobile-First Apps
- **Touch interactions**: Monitor gesture handling
- **Network issues**: Auto-retry failed requests
- **Layout responsiveness**: Fix mobile layout breaks
- **Performance**: Monitor rendering on slower devices

### 🔐 Authentication Systems
- **Login forms**: Handle validation errors
- **Session management**: Auto-recover from expired sessions
- **Permission errors**: Redirect unauthorized users
- **Security events**: Report suspicious activities

### 📝 Content Management
- **Rich text editors**: Handle editor crashes
- **File uploads**: Monitor upload progress
- **Media galleries**: Fix broken image layouts
- **Draft saving**: Auto-save and recover content

### 🎮 Interactive Applications
- **Game states**: Handle game crashes
- **User interactions**: Monitor click/touch events
- **Animation performance**: Detect frame drops
- **Real-time features**: Handle connection issues

## Troubleshooting

### Common Issues

**Q: My errors aren't being reported**
```tsx
// Make sure you have the GuardianProvider at the root
<GuardianProvider
  reporter={{
    endpoint: 'your-endpoint',
    enabled: true  // This is important!
  }}
>
  <App />
</GuardianProvider>
```

**Q: Auto-correct isn't working**
```tsx
// Check your configuration
<GuardianProvider
  autoCorrect={{
    enabled: true,  // Must be explicitly enabled
    whitePageDetection: { enabled: true },
    pageBreakDetection: { enabled: true },
    visualHealing: { enabled: true }
  }}
>
  <App />
</GuardianProvider>
```

**Q: Layout monitoring is too aggressive**
```tsx
// Adjust thresholds
<GuardianProvider
  layoutWatcher={{
    thresholds: {
      overflow: 0.2,      // Increase from 0.1
      clipping: 0.2,      // Increase from 0.1
      positioning: 0.2    // Increase from 0.1
    }
  }}
>
  <App />
</GuardianProvider>
```

**Q: Performance issues with monitoring**
```tsx
// Reduce monitoring frequency
<GuardianProvider
  layoutWatcher={{
    interval: 10000,  // Check every 10 seconds instead of 1
    selectors: ['.critical-only']  // Monitor fewer elements
  }}
>
  <App />
</GuardianProvider>
```

### Best Practices

1. **Start Simple**: Begin with basic error boundaries
2. **Gradual Enhancement**: Add monitoring features incrementally
3. **Test Thoroughly**: Test error scenarios in development
4. **Monitor Performance**: Watch for performance impact
5. **User Experience**: Ensure fallbacks are user-friendly
6. **Error Reporting**: Set up proper error collection
7. **Auto-Correct**: Use sparingly and test thoroughly

### Performance Tips

```tsx
// Optimize for production
<GuardianProvider
  layoutWatcher={{
    enabled: process.env.NODE_ENV === 'production',  // Only in production
    interval: 30000,  // Less frequent checks
    selectors: ['.critical']  // Only critical elements
  }}
  autoCorrect={{
    enabled: process.env.NODE_ENV === 'production',
    whitePageDetection: {
      checkInterval: 15000  // Less frequent checks
    }
  }}
>
  <App />
</GuardianProvider>
```

## Migration Guide

### From react-error-boundary

```tsx
// Before (react-error-boundary)
import { ErrorBoundary } from 'react-error-boundary';

<ErrorBoundary
  FallbackComponent={ErrorFallback}
  onError={handleError}
>
  <MyApp />
</ErrorBoundary>

// After (react-safeguard)
import { SmartBoundary } from 'react-safeguard';

<SmartBoundary
  fallback={ErrorFallback}
  onError={handleError}
>
  <MyApp />
</SmartBoundary>
```

### From @sentry/react

```tsx
// Before (Sentry)
import { init } from '@sentry/react';

init({
  dsn: 'your-dsn',
  integrations: [new BrowserTracing()],
});

// After (react-safeguard)
import { GuardianProvider } from 'react-safeguard';

<GuardianProvider
  reporter={{
    customReporter: (error) => {
      Sentry.captureException(error);
    }
  }}
>
  <MyApp />
</GuardianProvider>
```

### From custom error handling

```tsx
// Before (custom)
class MyErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return <h1>Something went wrong.</h1>;
    }
    return this.props.children;
  }
}

// After (react-safeguard)
import { SmartBoundary } from 'react-safeguard';

<SmartBoundary
  fallback={({ error, retry }) => (
    <h1>Something went wrong.</h1>
  )}
  onError={(error) => console.error('Error caught:', error)}
>
  {children}
</SmartBoundary>
```

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

MIT © [Kalpesh](https://github.com/kalpesh05)

## Support

If you have any questions or need help, please open an issue on GitHub.
