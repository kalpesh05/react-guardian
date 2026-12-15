const resolve = require('@rollup/plugin-node-resolve');
const commonjs = require('@rollup/plugin-commonjs');
const typescript = require('@rollup/plugin-typescript');
const peerDepsExternal = require('rollup-plugin-peer-deps-external');
const terser = require('@rollup/plugin-terser');

const packageJson = require('./package.json');

const sharedPlugins = [
  peerDepsExternal(),
  resolve({
    browser: true,
  }),
  commonjs(),
  typescript({
    tsconfig: './tsconfig.json',
    exclude: ['**/*.test.*', '**/*.spec.*'],
    declaration: true,
    declarationMap: true,
    outDir: 'dist',
  }),
  terser({
    format: {
      preamble: "'use client';",
    },
  }),
];

module.exports = [
  {
    input: 'src/index.ts',
    output: [
      {
        file: packageJson.main,
        format: 'cjs',
        sourcemap: true,
      },
      {
        file: packageJson.module,
        format: 'esm',
        sourcemap: true,
      },
    ],
    plugins: sharedPlugins,
    external: ['react', 'react-dom'],
  },
  {
    input: 'src/monitoring.ts',
    output: [
      {
        file: 'dist/monitoring.js',
        format: 'cjs',
        sourcemap: true,
      },
      {
        file: 'dist/monitoring.esm.js',
        format: 'esm',
        sourcemap: true,
      },
    ],
    plugins: sharedPlugins,
    external: ['react', 'react-dom'],
  },
  {
    input: 'src/dev.ts',
    output: [
      {
        file: 'dist/dev.js',
        format: 'cjs',
        sourcemap: true,
      },
      {
        file: 'dist/dev.esm.js',
        format: 'esm',
        sourcemap: true,
      },
    ],
    plugins: sharedPlugins,
    external: ['react', 'react-dom'],
  },
  {
    input: 'src/next.tsx',
    output: [
      {
        file: 'dist/next.js',
        format: 'cjs',
        sourcemap: true,
      },
      {
        file: 'dist/next.esm.js',
        format: 'esm',
        sourcemap: true,
      },
    ],
    plugins: sharedPlugins,
    external: ['react', 'react-dom'],
  },
];
