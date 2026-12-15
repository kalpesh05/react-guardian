#!/usr/bin/env node
'use strict';

const { startDevAutofixServer, detectProviderFromEnv } = require('../dist/cli.js');

const args = process.argv.slice(2);
const command = args[0];

if (!command || command === '--help' || command === '-h') {
  console.log(`
react-safeguard CLI

Usage:
  npx react-safeguard dev [options]

Options:
  --port <number>       Port for local autofix sidecar (default: 4111)
  --provider <name>     gemini | openai | anthropic (auto-detected from env)
  --model <name>        Override LLM model name
  --allow-apply         Allow 1-click Apply Fix to write patches in current repo
`);
  process.exit(0);
}

if (command !== 'dev') {
  console.error(`Unknown command: ${command}. Run "npx react-safeguard --help" for usage.`);
  process.exit(1);
}

function getFlag(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  return undefined;
}

const detected = detectProviderFromEnv(process.env);
const provider = getFlag('--provider') || detected.provider || 'gemini';
const model = getFlag('--model');
const port = Number(getFlag('--port') || process.env.PORT || 4111);
const allowApply = args.includes('--allow-apply');
const apiKey =
  provider === 'openai'
    ? process.env.OPENAI_API_KEY
    : provider === 'anthropic'
      ? process.env.ANTHROPIC_API_KEY
      : process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.warn(
    `[react-safeguard] Warning: No API key found for "${provider}". Set GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY before clicking "Explain & Fix".`
  );
}

startDevAutofixServer({
  port,
  provider,
  model,
  apiKey,
  projectRoot: process.cwd(),
  allowApply,
})
  .then(() => {
    console.log(
      `[react-safeguard] Dev AI Fixer listening on http://127.0.0.1:${port}/fix (provider: ${provider}, allowApply: ${allowApply})`
    );
    console.log(
      `[react-safeguard] Connect your app: <GuardianProvider preset="dev" autofix={{ enabled: true, endpoint: "http://localhost:${port}/fix" }}>`
    );
  })
  .catch((err) => {
    console.error('[react-safeguard] Failed to start dev server:', err.message);
    process.exit(1);
  });
