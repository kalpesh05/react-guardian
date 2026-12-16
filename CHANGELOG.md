# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.7.0] - 2026-12-15

### Added
- **Opt-in Performance & Render-Trace Monitoring (`GuardianProvider` `performance` prop):**
  - `<RenderGuardian>` (`React.Profiler` wrapper) for slow-render and render-storm detection with commit-phase loop protection.
  - `useRenderTrace(componentName, props, options)` and `useContextTrace(contextName, value, options)` hooks to detect unstable prop/context object & function references across rapid re-renders.
  - `<LazyGuardian>` (`<Suspense>` wrapper) to measure `React.lazy` chunk load latency and flag slow chunks.
  - Extended `PerformanceMonitor` with slow interaction (INP), Long Animation Frame (`loaf`) script attribution, large JS chunk (`resource`), unbounded DOM list (`checkDomBloat`), and JS heap growth (`checkMemoryGrowth`) detection, plus `getPerformanceFixSuggestion()` and `formatPerformanceAIPrompt()`.
  - Surfaced `PerformanceAnomaly` items with root causes, **Suggested Fix** callouts, and **Copy AI Fix Prompt** actions in `GuardianDevOverlay`, with optional `reportAnomalies` forwarding to `Reporter`.

## [1.3.0] - 2026-12-14

### Added
- **Console error & warning capture (`captureConsole`):** `GuardianProvider` now captures `console.error` and `console.warn` by default (configurable via `captureConsole={false}` or `{ error, warn }`), with caller stack traces for string-only logs, React boundary duplicate noise filtering, and a re-entrancy guard.
- **Dev console startup confirmation (`debug`):** `GuardianProvider` logs a one-time `console.info` confirmation in development (`NODE_ENV === 'development'`, silent in production) so developers know monitoring is active.
- **Total human-readable error insight (`extractErrorInsight`):** `GuardianDevOverlay` and `SmartBoundary` (`DefaultFallback`) now display `Component`, `Page`, `Where` (top non-`node_modules` frame), category/source badges, timestamp, and an expandable stack trace (`Show Stack` / `Technical Details`) alongside the 1-click AI fix prompt.
- **1-click setup verification (`Test Capture`):** Added a `Test Capture` button and active-status message in `GuardianDevOverlay` so new users can verify their setup in seconds.

### Changed
- Improved `README.md` for npm with a zero-prop 10-Second Quick Start, **"How to Verify It's Working"**, **"What is `resetKeys`? (Optional)"**, and a **"What Every Piece Does (No Guesswork)"** reference table.
- Tagged `GuardianError` entries with optional `severity` (`'error' | 'warning'`) and `source` (`'boundary' | 'window-error' | 'unhandled-rejection' | 'console-error' | 'console-warn' | 'manual'`).

## [1.2.1] - 2026-12-11

### Added
- Distributable AI agent skill at `skills/react-safeguard/SKILL.md` (included in npm package `files`)
- Exact React & Next.js error matching table (`ChunkLoadError`, `#418`/`#423`/`#425`, `Maximum update depth exceeded`) in `README.md` and `llms.txt`
- On-demand `AutoCorrect.runWhitePageCheck()` and `AutoCorrect.checkElementBreak()` methods with SSR guards and unit tests

### Changed
- Wired `useAutoCorrect()` to `GuardianProvider`'s `AutoCorrect` instance instead of placeholder `console.log` stubs
- Extracted `withGuardian` into `src/withGuardian.tsx` to eliminate the `GuardianProvider` ↔ `SmartBoundary` circular dependency
- Expanded `package.json` `keywords` for AI and npm searchability; updated `README.md` license attribution

## [1.2.0] - 2026-12-09

### Added
- `'use client';` directive across client components, hooks, and built bundles for Next.js App Router compatibility
- Subpath exports `react-safeguard/monitoring` (`dist/monitoring.{js,esm.js,d.ts}`) and `react-safeguard/dev` (`dist/dev.{js,esm.js,d.ts}`) in `package.json` `exports` map
- Convenience wrappers `SafeSection` (alias of `SmartBoundary`) and `withGuardian(Component, providerProps?)`
- 1-click **"Copy AI Fix Prompt"** button on `SmartBoundary` default fallback (`showAIPrompt` prop, `formatAIPrompt()` helper)
- Error classification (`classifyError` → `chunk-load`, `network`, `hydration`, `render`) and rapid-crash circuit breaker (`3` crashes in `5s`) in `SmartBoundary`
- Dev-only floating **Guardian Pill** inspector (`GuardianDevOverlay`) with "Copy for AI" and "Clear" actions
- `llms.txt` AI-agent integration guide (shipped in npm package `files`)
- SSR rendering (`renderToString`), `GuardianDevOverlay`, circuit breaker, and `autoReload: false` tests

### Changed
- Switched TypeScript JSX transform to classic `React.createElement` (`"jsx": "react"`) to remove `react/jsx-runtime` dependency and support React `>=16.8.0` (16.8 through 19+)
- Gated `AutoCorrect` page reloads and fallback injection behind explicit `autoReload: true` (defaults to `false`)
- Normalized `repository.url` in `package.json` (`git+https://...`)
- Revamped `README.md` with AI-era highlights, feature comparison, 10-second Quick Start, and Next.js App Router / Pages Router setup

## [1.1.0] - 2026-12-09

### Added
- `resetKeys` and `onReset` props on `SmartBoundary` for declarative error-boundary recovery
- `useOptionalGuardianContext` so `SmartBoundary` automatically reports to `GuardianProvider` when present and still works standalone
- Unit and integration tests for `SmartBoundary`, `Reporter`, and `AutoCorrect`

### Fixed
- Prevented `GuardianProvider` from recreating `Reporter`, `LayoutWatcher`, `RecoveryEngine`, and `AutoCorrect` on every render and stopped `Reporter` interval on unmount
- Dispatched `END_RECOVERY` when `triggerRecovery` completes
- Disconnected `MutationObserver` and `ResizeObserver` in `AutoCorrect.stop()`
- Added 30s `sessionStorage` reload cooldowns in `SmartBoundary` and `AutoCorrect` to prevent infinite reload loops
- Added SSR guards (`typeof window`, `typeof document`, `typeof navigator`) across runtime modules
- Replaced deprecated `rollup-plugin-terser` with `@rollup/plugin-terser` for Rollup 4 compatibility

### Changed
- Made `layoutWatcher` and `autoCorrect` opt-in (`enabled: false` by default) and scoped default `layoutWatcher.selectors` to `['#root', '#app', 'main']`
- Replaced destructive DOM/CSS overrides in `AutoCorrect` with non-destructive diagnostic events
- Initial release of React Guardian
- Smart error boundaries with recovery strategies
- Automatic layout monitoring and anomaly detection
- Auto-correct system for white pages and page breaks
- Performance monitoring capabilities
- Comprehensive TypeScript support
- Extensive documentation and examples

### Features
- `GuardianProvider` - Global error monitoring and configuration
- `SmartBoundary` - React error boundary with smart recovery
- `useGuardian` - Main hook for error reporting and monitoring
- `useErrorReporting` - Specialized error reporting utilities
- `useLayoutMonitoring` - Layout anomaly detection
- `useAutoCorrect` - Auto-correct functionality
- `useRecovery` - Recovery management
- `usePerformanceMonitoring` - Performance tracking
- `withSmartBoundary` - Higher-order component wrapper

### Auto-Correct Features
- White page detection and automatic content restoration
- Page break detection and layout healing
- Visual healing for broken layouts
- Content snapshot and recovery system
- Multiple recovery strategies

### Monitoring Features
- Real-time layout anomaly detection
- Performance issue tracking
- Error reporting with batching
- Custom reporter support
- Session management

## [1.0.0] - 2024-01-XX

### Added
- Initial release
- Complete error boundary system
- Layout monitoring
- Auto-correct capabilities
- Performance monitoring
- TypeScript support
- Comprehensive documentation
- Example applications
- GitHub Actions CI/CD
- NPM package configuration
