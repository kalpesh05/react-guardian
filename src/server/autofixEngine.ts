import * as fs from 'fs';
import * as path from 'path';
import { AutofixSuggestion, GuardianError } from '../types';

export type LLMProvider = 'gemini' | 'openai' | 'anthropic';

export interface AutofixEngineOptions {
  provider?: LLMProvider;
  apiKey?: string;
  model?: string;
  projectRoot?: string;
  allowApply?: boolean;
  allowInProduction?: boolean;
  callModel?: (prompt: string) => Promise<string>;
}

export interface SourceContext {
  filePath: string;
  relativePath: string;
  line: number;
  snippet: string;
}

export interface ApplyPatchResult {
  applied: boolean;
  filePath?: string;
  reason?: string;
}

function isInsideProjectRoot(projectRoot: string, candidatePath: string): boolean {
  const resolvedRoot = path.resolve(projectRoot);
  const resolvedCandidate = path.resolve(candidatePath);
  return (
    resolvedCandidate === resolvedRoot ||
    resolvedCandidate.startsWith(resolvedRoot + path.sep)
  );
}

function normalizeFrameFile(rawFile: string): string {
  let cleaned = rawFile.trim();
  cleaned = cleaned.replace(/^webpack-internal:\/\/\/(\([^)]+\)\/)?/, '');
  cleaned = cleaned.replace(/^file:\/\//, '');
  if (/^https?:\/\//.test(cleaned)) {
    try {
      const u = new URL(cleaned);
      cleaned = u.pathname.replace(/^\/+/, '');
    } catch {
      // Keep raw string if URL parsing fails
    }
  }
  return cleaned.split('?')[0];
}

function parseStackFrames(stack?: string): Array<{ file: string; line: number }> {
  if (!stack) return [];
  const frames: Array<{ file: string; line: number }> = [];
  const lines = stack.split('\n');

  for (const lineText of lines) {
    const trimmed = lineText.trim();
    if (!trimmed) continue;

    // V8: at fn (file:line:col) or at file:line:col
    const v8Match = trimmed.match(/(?:\(|at\s+)(.+?):(\d+):(\d+)\)?$/);
    // Firefox/Safari: fn@file:line:col
    const ffMatch = !v8Match ? trimmed.match(/@(.+?):(\d+):(\d+)$/) : null;
    const match = v8Match || ffMatch;
    if (!match) continue;

    const rawFile = match[1];
    const lineNum = parseInt(match[2], 10);
    if (!rawFile || Number.isNaN(lineNum) || lineNum < 1) continue;
    if (
      rawFile.includes('node_modules') ||
      rawFile.includes('react-safeguard') ||
      rawFile.startsWith('node:')
    ) {
      continue;
    }

    frames.push({ file: normalizeFrameFile(rawFile), line: lineNum });
  }

  return frames;
}

function findLocalFile(projectRoot: string, frameFile: string): string | null {
  const candidates: string[] = [];

  if (path.isAbsolute(frameFile)) {
    candidates.push(frameFile);
  } else {
    candidates.push(path.resolve(projectRoot, frameFile));
    // Strip leading _next/static/... or build/... prefixes if present
    const srcIdx = frameFile.indexOf('src/');
    if (srcIdx !== -1) {
      candidates.push(path.resolve(projectRoot, frameFile.slice(srcIdx)));
    }
    const appIdx = frameFile.indexOf('app/');
    if (appIdx !== -1) {
      candidates.push(path.resolve(projectRoot, frameFile.slice(appIdx)));
    }
  }

  for (const candidate of candidates) {
    if (!isInsideProjectRoot(projectRoot, candidate)) continue;
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore fs errors on unreadable candidates
    }
  }

  return null;
}

/**
 * Resolves the first local source file from a GuardianError stack trace and extracts +-20 lines.
 */
export function resolveSourceContext(
  error: Pick<GuardianError, 'stack' | 'metadata'>,
  projectRoot: string = process.cwd()
): SourceContext | null {
  const frames = parseStackFrames(error.stack);
  if (error.metadata?.filename && typeof error.metadata.filename === 'string') {
    const metaLine = Number(error.metadata.lineno) || 1;
    frames.unshift({
      file: normalizeFrameFile(error.metadata.filename),
      line: metaLine,
    });
  }

  for (const frame of frames) {
    const absPath = findLocalFile(projectRoot, frame.file);
    if (!absPath) continue;

    try {
      const content = fs.readFileSync(absPath, 'utf8');
      const allLines = content.split('\n');
      const start = Math.max(0, frame.line - 21);
      const end = Math.min(allLines.length, frame.line + 20);
      const snippet = allLines
        .slice(start, end)
        .map((text, idx) => {
          const lineNum = start + idx + 1;
          const marker = lineNum === frame.line ? '>' : ' ';
          return `${marker} ${lineNum} | ${text}`;
        })
        .join('\n');

      return {
        filePath: absPath,
        relativePath: path.relative(projectRoot, absPath),
        line: frame.line,
        snippet,
      };
    } catch {
      continue;
    }
  }

  return null;
}

function buildAutofixPrompt(error: GuardianError, source: SourceContext | null): string {
  const sections = [
    'You are a senior React / Next.js debugger. Analyze the runtime error and return ONLY valid JSON.',
    'Required JSON schema:',
    '{"rootCause": string, "diff": string, "lesson": string, "replacement": {"target": string, "code": string} | null, "confidence": "high" | "medium" | "low"}',
    '',
    'Rules:',
    '- rootCause: 1-2 clear sentences explaining exactly why this broke.',
    '- diff: unified diff (- / +) showing the minimal fix.',
    '- lesson: 1-2 sentences teaching the developer how to avoid this class of bug.',
    '- replacement: exact substring "target" from the source snippet and its "code" replacement, or null if source file is unavailable or uncertain.',
    '',
    `Error Message: ${error.message}`,
  ];

  if (error.url) sections.push(`URL: ${error.url}`);
  if (error.componentStack) sections.push(`Component Stack:\n${error.componentStack}`);
  if (error.metadata?.selector) {
    sections.push(`DOM Selector: ${String(error.metadata.selector)}`);
  }
  if (error.metadata?.computedStyles) {
    sections.push(`Computed Styles: ${JSON.stringify(error.metadata.computedStyles)}`);
  }

  if (source) {
    sections.push(
      '',
      `Resolved File: ${source.relativePath} (line ${source.line})`,
      '```',
      source.snippet,
      '```'
    );
  } else if (error.stack) {
    sections.push('', `Stack Trace (no local source file resolved):\n${error.stack}`);
  }

  return sections.join('\n');
}

async function callConfiguredProvider(
  prompt: string,
  options: AutofixEngineOptions
): Promise<string> {
  if (options.callModel) {
    return options.callModel(prompt);
  }

  const provider = options.provider || 'gemini';
  const apiKey = options.apiKey;
  if (!apiKey) {
    throw new Error(`Missing API key for react-safeguard autofix provider "${provider}".`);
  }

  if (provider === 'gemini') {
    const model = options.model || 'gemini-3.8-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Gemini API error: ${res.status} ${res.statusText}${errBody ? ` - ${errBody}` : ''}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  if (provider === 'openai') {
    const model = options.model || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI API error: ${res.status} ${res.statusText}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content || '';
  }

  // anthropic
  const model = options.model || 'claude-3-5-sonnet-latest';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    throw new Error(`Anthropic API error: ${res.status} ${res.statusText}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ text?: string }>;
  };
  return data.content?.[0]?.text || '';
}

function parseJsonResponse(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(jsonText) as Record<string, unknown>;
}

/**
 * Analyzes a GuardianError using resolved local source context and returns Root Cause + Diff + Lesson.
 */
export async function analyzeAndFixError(
  error: GuardianError,
  options: AutofixEngineOptions = {}
): Promise<AutofixSuggestion> {
  if (process.env.NODE_ENV === 'production' && !options.allowInProduction) {
    throw new Error('react-safeguard autofix is disabled in production.');
  }

  const projectRoot = options.projectRoot || process.cwd();
  const source = resolveSourceContext(error, projectRoot);
  const prompt = buildAutofixPrompt(error, source);
  const rawResponse = await callConfiguredProvider(prompt, options);
  const parsed = parseJsonResponse(rawResponse);

  const rawConfidence = parsed.confidence;
  const confidenceLevel: 'high' | 'medium' | 'low' = source
    ? rawConfidence === 'high' || rawConfidence === 'medium' || rawConfidence === 'low'
      ? rawConfidence
      : 'medium'
    : 'low';

  const replacement =
    source &&
    parsed.replacement &&
    typeof parsed.replacement === 'object' &&
    typeof (parsed.replacement as { target?: unknown }).target === 'string' &&
    typeof (parsed.replacement as { code?: unknown }).code === 'string'
      ? {
          target: (parsed.replacement as { target: string }).target,
          code: (parsed.replacement as { code: string }).code,
        }
      : undefined;

  const rootCause =
    typeof parsed.rootCause === 'string' ? parsed.rootCause : 'Unable to determine root cause.';
  const diff = typeof parsed.diff === 'string' ? parsed.diff : '';
  const lesson = typeof parsed.lesson === 'string' ? parsed.lesson : '';

  return {
    id: `fix_${Date.now()}`,
    type: 'js',
    description: rootCause,
    rootCause,
    diff,
    lesson,
    filePath: source?.relativePath,
    line: source?.line,
    code: diff,
    confidence: confidenceLevel === 'high' ? 0.9 : confidenceLevel === 'medium' ? 0.65 : 0.3,
    confidenceLevel,
    replacement,
  };
}

/**
 * Safely applies a replacement patch inside projectRoot when exact target appears once.
 */
export function applyAutofixPatch(
  params: { filePath: string; target: string; code: string },
  options: Pick<AutofixEngineOptions, 'projectRoot' | 'allowApply' | 'allowInProduction'> = {}
): ApplyPatchResult {
  if (process.env.NODE_ENV === 'production' && !options.allowInProduction) {
    return { applied: false, reason: 'Autofix file writes are disabled in production.' };
  }
  if (!options.allowApply) {
    return { applied: false, reason: 'allowApply is not enabled on the autofix handler.' };
  }

  const projectRoot = options.projectRoot || process.cwd();
  const absPath = path.resolve(projectRoot, params.filePath);
  if (!isInsideProjectRoot(projectRoot, absPath)) {
    return { applied: false, reason: 'Refused to write outside projectRoot.' };
  }
  if (!fs.existsSync(absPath)) {
    return { applied: false, reason: `File not found: ${params.filePath}` };
  }

  const content = fs.readFileSync(absPath, 'utf8');
  const firstIdx = content.indexOf(params.target);
  if (firstIdx === -1) {
    return { applied: false, reason: 'Target snippet no longer matches file content.' };
  }
  if (content.indexOf(params.target, firstIdx + 1) !== -1) {
    return { applied: false, reason: 'Target snippet matched multiple locations; refusing ambiguous write.' };
  }

  const updated = content.slice(0, firstIdx) + params.code + content.slice(firstIdx + params.target.length);
  fs.writeFileSync(absPath, updated, 'utf8');

  return { applied: true, filePath: path.relative(projectRoot, absPath) };
}
