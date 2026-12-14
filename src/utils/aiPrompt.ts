import { GuardianError, GuardianErrorCategory } from '../types';

export interface FormatAIPromptOptions {
  boundaryName?: string;
}

export interface ErrorInsight {
  category: GuardianErrorCategory;
  severity: 'error' | 'warning';
  source: string;
  page?: string;
  component?: string;
  location?: string;
  time: string;
}

/**
 * Extracts human-readable insight (page, component, file/line, category, time) from a GuardianError.
 */
export function extractErrorInsight(error: GuardianError): ErrorInsight {
  const category = error.category || classifyError(error);
  const severity = error.severity || 'error';
  const source = error.source || (error.errorBoundary ? 'boundary' : 'runtime');

  let page: string | undefined;
  if (error.url) {
    try {
      const parsed = new URL(error.url);
      page = `${parsed.pathname}${parsed.search}` || '/';
    } catch {
      page = error.url;
    }
  }

  let component: string | undefined = error.errorBoundary;
  if (error.componentStack) {
    const match = error.componentStack.match(/^\s*(?:at|in)\s+([A-Za-z0-9_$.]+)/m);
    if (match && match[1]) {
      component = match[1];
    }
  }

  let location: string | undefined;
  if (error.metadata?.filename) {
    const line = error.metadata.lineno ? `:${error.metadata.lineno}` : '';
    location = `${error.metadata.filename}${line}`;
  } else if (error.stack) {
    const frameLines = error.stack
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('at ') || l.includes('@'));
    const appFrame = frameLines.find((l) => !l.includes('node_modules')) || frameLines[0];
    if (appFrame) {
      location = appFrame.replace(/^at\s+/, '');
    }
  }

  const time = new Date(error.timestamp || Date.now()).toLocaleTimeString();

  return {
    category,
    severity,
    source,
    page,
    component,
    location,
    time,
  };
}

/**
 * Classifies a runtime error into a predictable category for recovery & AI diagnostics.
 */
export function classifyError(
  error: Pick<GuardianError, 'message' | 'stack'>
): GuardianErrorCategory {
  const msg = (error.message || '').toLowerCase();

  if (
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('failed to fetch dynamically imported module')
  ) {
    return 'chunk-load';
  }

  if (
    msg.includes('hydration') ||
    msg.includes('hydrating') ||
    msg.includes('text content does not match') ||
    msg.includes('minified react error #418') ||
    msg.includes('minified react error #423') ||
    msg.includes('minified react error #425')
  ) {
    return 'hydration';
  }

  if (
    msg.includes('fetch') ||
    msg.includes('network') ||
    msg.includes('econnrefused')
  ) {
    return 'network';
  }

  return 'render';
}

function trimLines(text: string, maxLines: number): string {
  const lines = text
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
  if (lines.length <= maxLines) {
    return lines.join('\n');
  }
  return `${lines.slice(0, maxLines).join('\n')}\n... (${lines.length - maxLines} more lines)`;
}

/**
 * Formats a GuardianError into a concise, AI-agent-ready debugging prompt.
 */
export function formatAIPrompt(
  error: GuardianError,
  options?: FormatAIPromptOptions
): string {
  const boundary = options?.boundaryName || error.errorBoundary || 'SmartBoundary';
  const category = error.category || classifyError(error);
  const lines: string[] = [
    'Fix this React runtime error without changing unrelated behavior:',
    '',
    `- **Error:** ${error.message || 'Unknown error'}`,
    `- **Category:** ${category}`,
    `- **Boundary:** ${boundary}`,
  ];

  if (error.url) {
    lines.push(`- **URL:** ${error.url}`);
  }

  if (error.componentStack) {
    lines.push('', '**Component Stack:**', '```text', trimLines(error.componentStack, 10), '```');
  }

  if (error.stack) {
    lines.push('', '**Stack Trace:**', '```text', trimLines(error.stack, 8), '```');
  }

  return lines.join('\n');
}

/**
 * Copies text to the clipboard with a textarea fallback for older environments.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
