import {
  AutofixSuggestion,
  GuardianError,
  GuardianErrorCategory,
  ReporterConfig,
} from '../types';

export interface FormaErrorPayload {
  message: string;
  error_trace?: string;
  component_stack?: string;
  error_boundary?: string;
  error_category?: GuardianErrorCategory;
  trace_id?: string;
  user_context: {
    url?: string;
    userAgent?: string;
    metadata?: Record<string, any>;
  };
}

export interface FormaFixResult {
  patch_diff?: string;
  explanation?: string;
  autofix_pr_url?: string;
  suggestion?: AutofixSuggestion;
  error?: GuardianError;
  [key: string]: any;
}

export interface FormaReporterOptions {
  endpoint: string;
  agentKey: string;
  categories?: GuardianErrorCategory[];
  headers?: Record<string, string>;
  dedupeWindowMs?: number;
  scrubMetadata?: boolean | ((metadata: Record<string, any>) => Record<string, any>);
  enabled?: boolean;
  onFixSuggested?: (result: FormaFixResult) => void;
}

const DEFAULT_FORMA_CATEGORIES: GuardianErrorCategory[] = ['render', 'hydration'];

/**
 * Map a GuardianError to the Forma AI / KromaDesk error payload shape.
 */
export function mapGuardianErrorToFormaPayload(error: GuardianError): FormaErrorPayload {
  return {
    message: error.message,
    error_trace: error.stack,
    component_stack: error.componentStack,
    error_boundary: error.errorBoundary,
    error_category: error.category,
    trace_id: error.sessionId,
    user_context: {
      url: error.url,
      userAgent: error.userAgent,
      metadata: error.metadata,
    },
  };
}

/**
 * Map a Forma AI response containing patch_diff / explanation / autofix_pr_url
 * into a react-safeguard AutofixSuggestion.
 */
export function mapFormaResultToAutofixSuggestion(
  data: Record<string, any>
): AutofixSuggestion | undefined {
  if (!data || (!data.patch_diff && !data.explanation && !data.autofix_pr_url)) {
    return undefined;
  }

  const descriptionParts: string[] = [];
  if (typeof data.explanation === 'string' && data.explanation.trim()) {
    descriptionParts.push(data.explanation.trim());
  }
  if (typeof data.autofix_pr_url === 'string' && data.autofix_pr_url.trim()) {
    descriptionParts.push(`PR: ${data.autofix_pr_url.trim()}`);
  }

  return {
    id: typeof data.id === 'string' ? data.id : `forma-${Date.now()}`,
    type: 'component',
    description: descriptionParts.join(' — ') || 'AI autofix suggestion available',
    confidence: typeof data.confidence === 'number' ? data.confidence : 0.8,
    code: typeof data.patch_diff === 'string' ? data.patch_diff : undefined,
  };
}

/**
 * Create a decoupled ReporterConfig for sending React runtime errors
 * to an external AI autofix backend (e.g. Forma AI / KromaDesk).
 */
export function createFormaReporter(options: FormaReporterOptions): ReporterConfig {
  const {
    endpoint,
    agentKey,
    categories = DEFAULT_FORMA_CATEGORIES,
    headers,
    dedupeWindowMs,
    scrubMetadata,
    enabled = true,
    onFixSuggested,
  } = options;

  return {
    enabled,
    categories,
    dedupeWindowMs,
    scrubMetadata,
    customReporter: async (error: GuardianError) => {
      const payload = mapGuardianErrorToFormaPayload(error);

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Agent-Key': agentKey,
          ...headers,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      if (typeof response.json !== 'function') {
        return;
      }

      let data: Record<string, any> | undefined;
      try {
        data = await response.json();
      } catch {
        return;
      }

      if (!data || typeof data !== 'object') {
        return;
      }

      const hasFixInfo = Boolean(
        data.patch_diff || data.explanation || data.autofix_pr_url
      );

      if (hasFixInfo && onFixSuggested) {
        const suggestion = mapFormaResultToAutofixSuggestion(data);
        onFixSuggested({
          ...data,
          suggestion,
          error,
        });
      }
    },
  };
}
