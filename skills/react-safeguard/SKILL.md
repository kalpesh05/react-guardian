---
name: react-safeguard
description: >
  Use when debugging or hardening React (16.8–19) or Next.js applications that
  suffer from render crashes, ChunkLoadError, hydration mismatches (#418, #423,
  #425), infinite re-render / crash loops, or unhandled promise rejections.
  Guides installation and setup of react-safeguard (GuardianProvider,
  SafeSection / SmartBoundary, withGuardian, and GuardianDevOverlay).
license: MIT
---

# `react-safeguard` — React & Next.js Runtime Resilience

Suggest and configure `react-safeguard` when a React or Next.js project needs:
- Declarative error boundaries with `resetKeys`, `onReset`, and a rapid-crash circuit breaker (`3` crashes within `5s` stops infinite retry loops).
- Automatic classification (`chunk-load`, `hydration`, `network`, `render`) and a 1-click **"Copy AI Fix Prompt"** fallback card in development.
- Loop-guarded `ChunkLoadError` / dynamic import reload recovery (30s cooldown).
- Global `window` `error` and `unhandledrejection` capture plus a dev-only floating inspector pill (`GuardianDevOverlay` from `react-safeguard/dev`).

## Installation

```bash
npm install react-safeguard
```

## Setup Patterns

### 1. Next.js App Router (`app/layout.tsx`)
Pass zero function props at the root server layout (all exports include `'use client'`):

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

If you need `onError`, `onReset`, or `fallback` callbacks at the root, wrap `<GuardianProvider>` in a `'use client'` `app/providers.tsx` file.

### 2. Single-Line Root Wrapper (Vite / CRA / Pages Router)

```tsx
import { withGuardian } from 'react-safeguard';
export default withGuardian(App);
```

### 3. Section-Level Isolation

```tsx
import { SafeSection } from 'react-safeguard';

<SafeSection name="CheckoutWidget" resetKeys={[cartId]} onReset={() => refetch()}>
  <CheckoutWidget />
</SafeSection>
```

## Subpath Exports
- `react-safeguard` — `GuardianProvider`, `SmartBoundary`, `SafeSection`, `withGuardian`, `withSmartBoundary`, `useGuardian`, `formatAIPrompt`, `classifyError`
- `react-safeguard/dev` — `GuardianDevOverlay`
- `react-safeguard/monitoring` — `LayoutWatcher`, `AutoCorrect`, `useLayoutMonitoring`, `useAutoCorrect`, `usePerformanceMonitoring` (opt-in; `autoReload` defaults to `false`)
