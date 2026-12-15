import * as http from 'http';
import {
  analyzeAndFixError,
  applyAutofixPatch,
  AutofixEngineOptions,
  LLMProvider,
} from '../server/autofixEngine';
import { GuardianError } from '../types';

export interface DevServerOptions extends AutofixEngineOptions {
  port?: number;
  host?: string;
}

function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
  const origin = req.headers.origin;
  if (
    origin &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

export function detectProviderFromEnv(env: NodeJS.ProcessEnv = process.env): {
  provider?: LLMProvider;
  apiKey?: string;
} {
  if (env.GEMINI_API_KEY) return { provider: 'gemini', apiKey: env.GEMINI_API_KEY };
  if (env.OPENAI_API_KEY) return { provider: 'openai', apiKey: env.OPENAI_API_KEY };
  if (env.ANTHROPIC_API_KEY) return { provider: 'anthropic', apiKey: env.ANTHROPIC_API_KEY };
  return {};
}

/**
 * Creates a standalone local HTTP sidecar for `npx react-safeguard dev`.
 */
export function createDevAutofixServer(options: DevServerOptions = {}): http.Server {
  return http.createServer(async (req, res) => {
    setCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const reqUrl = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && reqUrl === '/health') {
      sendJson(res, 200, {
        ok: true,
        provider: options.provider || 'gemini',
        allowApply: Boolean(options.allowApply),
      });
      return;
    }

    if (req.method !== 'POST' || (reqUrl !== '/fix' && reqUrl !== '/apply' && reqUrl !== '/')) {
      sendJson(res, 404, { error: 'Not found. Use POST /fix or GET /health.' });
      return;
    }

    try {
      const payload = await readJsonBody(req);
      const action = reqUrl === '/apply' ? 'apply' : payload.action;

      if (action === 'apply') {
        const filePath = payload.filePath;
        const target = payload.target;
        const code = payload.code;
        if (typeof filePath !== 'string' || typeof target !== 'string' || typeof code !== 'string') {
          sendJson(res, 400, { error: 'Missing filePath, target, or code.' });
          return;
        }
        const result = applyAutofixPatch({ filePath, target, code }, options);
        sendJson(res, result.applied ? 200 : 400, result);
        return;
      }

      const error = payload.error as GuardianError | undefined;
      if (!error || typeof error.message !== 'string') {
        sendJson(res, 400, { error: 'Missing error payload.' });
        return;
      }

      const suggestion = await analyzeAndFixError(error, options);
      sendJson(res, 200, { suggestion });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Dev autofix server error';
      sendJson(res, 500, { error: message });
    }
  });
}

export function startDevAutofixServer(options: DevServerOptions = {}): Promise<http.Server> {
  const port = options.port ?? 4111;
  const host = options.host ?? '127.0.0.1';
  const server = createDevAutofixServer(options);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      resolve(server);
    });
  });
}
