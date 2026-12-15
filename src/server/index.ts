import { GuardianError } from '../types';
import {
  analyzeAndFixError,
  applyAutofixPatch,
  AutofixEngineOptions,
} from './autofixEngine';

export {
  analyzeAndFixError,
  applyAutofixPatch,
  resolveSourceContext,
} from './autofixEngine';
export type {
  AutofixEngineOptions,
  ApplyPatchResult,
  LLMProvider,
  SourceContext,
} from './autofixEngine';

interface NodeLikeRequest {
  body?: unknown;
  on?: (event: string, listener: (chunk: unknown) => void) => void;
}

interface NodeLikeResponse {
  status: (code: number) => NodeLikeResponse;
  json: (payload: unknown) => void;
}

interface AutofixRequestPayload {
  action?: 'analyze' | 'apply';
  error?: GuardianError;
  filePath?: string;
  target?: string;
  code?: string;
}

async function readNodeRequestBody(req: NodeLikeRequest): Promise<AutofixRequestPayload> {
  if (req.body && typeof req.body === 'object') {
    return req.body as AutofixRequestPayload;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as AutofixRequestPayload;
  }
  if (!req.on) {
    return {};
  }

  return new Promise((resolve, reject) => {
    const chunks: string[] = [];
    req.on?.('data', (chunk) => chunks.push(String(chunk)));
    req.on?.('end', () => {
      try {
        resolve(chunks.length ? (JSON.parse(chunks.join('')) as AutofixRequestPayload) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on?.('error', reject);
  });
}

async function executeAutofixPayload(
  payload: AutofixRequestPayload,
  options: AutofixEngineOptions
): Promise<{ status: number; body: unknown }> {
  if (process.env.NODE_ENV === 'production' && !options.allowInProduction) {
    return {
      status: 403,
      body: { error: 'react-safeguard autofix is disabled in production.' },
    };
  }

  if (payload.action === 'apply') {
    if (!payload.filePath || !payload.target || typeof payload.code !== 'string') {
      return { status: 400, body: { error: 'Missing filePath, target, or code for apply action.' } };
    }
    const result = applyAutofixPatch(
      { filePath: payload.filePath, target: payload.target, code: payload.code },
      options
    );
    return { status: result.applied ? 200 : 400, body: result };
  }

  if (!payload.error || typeof payload.error.message !== 'string') {
    return { status: 400, body: { error: 'Missing error payload.' } };
  }

  const suggestion = await analyzeAndFixError(payload.error, options);
  return { status: 200, body: { suggestion } };
}

/**
 * Creates a dev-only autofix HTTP handler compatible with both Next.js App Router (Web Request/Response)
 * and Express/Node (req, res).
 */
export function createAutofixHandler(options: AutofixEngineOptions = {}) {
  return async function guardianAutofixHandler(
    req: Request | NodeLikeRequest,
    res?: NodeLikeResponse
  ): Promise<Response | void> {
    try {
      // Web Standard Request (Next.js App Router route.ts)
      if (typeof (req as Request).json === 'function' && !res) {
        const payload = (await (req as Request).json()) as AutofixRequestPayload;
        const result = await executeAutofixPayload(payload, options);
        return new Response(JSON.stringify(result.body), {
          status: result.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Express / Node (req, res)
      if (res) {
        const payload = await readNodeRequestBody(req as NodeLikeRequest);
        const result = await executeAutofixPayload(payload, options);
        res.status(result.status).json(result.body);
        return;
      }

      throw new Error('Unsupported request/response signature passed to createAutofixHandler.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Autofix handler failed';
      if (res) {
        res.status(500).json({ error: message });
        return;
      }
      return new Response(JSON.stringify({ error: message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  };
}
