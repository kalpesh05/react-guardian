import * as fs from 'fs';
import type * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import {
  analyzeAndFixError,
  applyAutofixPatch,
  createAutofixHandler,
  resolveSourceContext,
} from '../server';
import { createDevAutofixServer, detectProviderFromEnv } from '../cli/devServer';

describe('react-safeguard/server autofix engine & handler', () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'guardian-autofix-'));
    fs.mkdirSync(path.join(tmpRoot, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, 'src/crypt.js'),
      [
        'export function decrypt(str) {',
        "  const parts = str.split(':');",
        '  return parts[0];',
        '}',
      ].join('\n'),
      'utf8'
    );
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('resolves local source context and blocks path traversal outside projectRoot', () => {
    const context = resolveSourceContext(
      {
        stack: `TypeError: Cannot read properties of undefined\n    at decrypt (http://localhost:8000/build/src/crypt.js:2:20)`,
      },
      tmpRoot
    );

    expect(context).not.toBeNull();
    expect(context?.relativePath).toBe(path.join('src', 'crypt.js'));
    expect(context?.line).toBe(2);
    expect(context?.snippet).toContain("> 2 |   const parts = str.split(':');");

    const traversal = resolveSourceContext(
      {
        stack: `Error: hack\n    at evil (../../etc/passwd:1:1)`,
      },
      tmpRoot
    );
    expect(traversal).toBeNull();
  });

  it('analyzes an error with resolved source context and returns Root Cause + Diff + Lesson', async () => {
    const callModel = jest.fn().mockResolvedValue(
      JSON.stringify({
        rootCause: 'decrypt() calls str.split() when str is undefined.',
        diff: "- const parts = str.split(':');\n+ if (!str) return null;\n+ const parts = str.split(':');",
        lesson: 'Guard utility parsers against null/undefined inputs before calling string methods.',
        replacement: {
          target: "  const parts = str.split(':');",
          code: "  if (!str) return null;\n  const parts = str.split(':');",
        },
        confidence: 'high',
      })
    );

    const suggestion = await analyzeAndFixError(
      {
        message: "TypeError: Cannot read properties of undefined (reading 'split')",
        stack: `TypeError: Cannot read properties of undefined\n    at decrypt (${path.join(tmpRoot, 'src/crypt.js')}:2:20)`,
        timestamp: Date.now(),
      },
      { projectRoot: tmpRoot, callModel }
    );

    expect(callModel).toHaveBeenCalledTimes(1);
    expect(callModel.mock.calls[0][0]).toContain("const parts = str.split(':')");
    expect(suggestion.confidenceLevel).toBe('high');
    expect(suggestion.rootCause).toContain('str is undefined');
    expect(suggestion.lesson).toContain('Guard utility parsers');
    expect(suggestion.replacement?.target).toContain("str.split(':')");
  });

  it('forces low confidence and omits replacement when source file cannot be resolved', async () => {
    const callModel = jest.fn().mockResolvedValue(
      JSON.stringify({
        rootCause: 'Unknown crash.',
        diff: '- a\n+ b',
        lesson: 'Check types.',
        replacement: { target: 'a', code: 'b' },
        confidence: 'high',
      })
    );

    const suggestion = await analyzeAndFixError(
      {
        message: 'Mystery error',
        stack: 'Error: Mystery error\n    at fn (http://localhost:3000/nonexistent.js:1:1)',
        timestamp: Date.now(),
      },
      { projectRoot: tmpRoot, callModel }
    );

    expect(suggestion.confidenceLevel).toBe('low');
    expect(suggestion.replacement).toBeUndefined();
  });

  it('applies exact patch safely inside projectRoot and rejects outside writes', () => {
    const blockedOutside = applyAutofixPatch(
      { filePath: '../outside.js', target: 'a', code: 'b' },
      { projectRoot: tmpRoot, allowApply: true }
    );
    expect(blockedOutside.applied).toBe(false);

    const applied = applyAutofixPatch(
      {
        filePath: 'src/crypt.js',
        target: "  const parts = str.split(':');",
        code: "  if (!str) return null;\n  const parts = str.split(':');",
      },
      { projectRoot: tmpRoot, allowApply: true }
    );
    expect(applied.applied).toBe(true);
    expect(fs.readFileSync(path.join(tmpRoot, 'src/crypt.js'), 'utf8')).toContain(
      'if (!str) return null;'
    );
  });

  it('handles Express (req, res) analyze and apply actions via createAutofixHandler', async () => {
    const callModel = jest.fn().mockResolvedValue(
      JSON.stringify({
        rootCause: 'Missing null guard.',
        diff: '- old\n+ new',
        lesson: 'Always guard inputs.',
        replacement: {
          target: "  const parts = str.split(':');",
          code: "  if (!str) return null;\n  const parts = str.split(':');",
        },
        confidence: 'high',
      })
    );

    const handler = createAutofixHandler({
      projectRoot: tmpRoot,
      allowApply: true,
      callModel,
    });

    const json = jest.fn();
    const resObj = {
      json,
      status: jest.fn(),
    };
    resObj.status.mockReturnValue(resObj);

    await handler(
      {
        body: {
          action: 'analyze',
          error: {
            message: 'Crash',
            stack: `Error: Crash\n    at decrypt (${path.join(tmpRoot, 'src/crypt.js')}:2:20)`,
            timestamp: Date.now(),
          },
        },
      },
      resObj
    );

    expect(resObj.status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        suggestion: expect.objectContaining({
          rootCause: 'Missing null guard.',
          lesson: 'Always guard inputs.',
        }),
      })
    );
  });

  it('serves /health and POST /fix with CORS headers via createDevAutofixServer', async () => {
    expect(detectProviderFromEnv({ OPENAI_API_KEY: 'sk-test' })).toEqual({
      provider: 'openai',
      apiKey: 'sk-test',
    });

    const callModel = jest.fn().mockResolvedValue(
      JSON.stringify({
        rootCause: 'Sidecar resolved source.',
        diff: '- a\n+ b',
        lesson: 'Guard inputs.',
        confidence: 'high',
      })
    );

    const server = createDevAutofixServer({
      projectRoot: tmpRoot,
      callModel,
    });

    const req = new PassThrough() as unknown as http.IncomingMessage;
    req.method = 'POST';
    req.url = '/fix';
    req.headers = { origin: 'http://localhost:8000' };

    const headers: Record<string, string> = {};
    let responseBody = '';
    const res = {
      statusCode: 0,
      setHeader: (k: string, v: string) => {
        headers[k.toLowerCase()] = v;
      },
      end: (chunk?: string) => {
        if (chunk) responseBody += chunk;
      },
    } as unknown as http.ServerResponse;

    const done = new Promise<void>((resolve) => {
      const origEnd = res.end;
      res.end = ((chunk?: string) => {
        origEnd(chunk);
        resolve();
      }) as typeof res.end;
    });

    server.emit('request', req, res);
    (req as unknown as PassThrough).end(
      JSON.stringify({
        error: {
          message: 'Crash',
          stack: `Error: Crash\n    at decrypt (${path.join(tmpRoot, 'src/crypt.js')}:2:20)`,
          timestamp: Date.now(),
        },
      })
    );

    await done;

    expect(res.statusCode).toBe(200);
    expect(headers['access-control-allow-origin']).toBe('http://localhost:8000');
    expect(JSON.parse(responseBody).suggestion.rootCause).toBe('Sidecar resolved source.');
  });
});
