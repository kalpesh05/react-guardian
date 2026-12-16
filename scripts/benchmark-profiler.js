#!/usr/bin/env node
/* eslint-disable no-console */
const { JSDOM } = require('jsdom');
const { performance } = require('perf_hooks');

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>');
global.window = dom.window;
global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = require('react');
const { RenderGuardian, useRenderTrace } = require('../dist/index.js');

const h = React.createElement;
const TREE_NODES = 1000;
const RERENDERS = 25;

function makeLargeProps(i, tick) {
  return {
    id: i,
    tick,
    meta: { nested: { items: [1, 2, 3, 4, 5], tag: `t-${i}` } },
    onClick: () => i,
  };
}

function PlainLeaf(props) {
  return h('div', null, `${props.id}:${props.tick}`);
}

function TracedLeafDeep(props) {
  useRenderTrace(`Leaf-${props.id}`, props, { enabled: true, shallowOnly: false, stormCount: 9999 });
  return h('div', null, `${props.id}:${props.tick}`);
}

function TracedLeafShallow(props) {
  useRenderTrace(`Leaf-${props.id}`, props, { enabled: true, shallowOnly: true, stormCount: 9999 });
  return h('div', null, `${props.id}:${props.tick}`);
}

function TreeApp({ LeafComponent, wrapWithProfiler, tick }) {
  const children = [];
  for (let i = 0; i < TREE_NODES; i++) {
    children.push(h(LeafComponent, { key: i, ...makeLargeProps(i, tick) }));
  }
  const tree = h('div', null, children);
  return wrapWithProfiler
    ? h(RenderGuardian, { id: 'BenchTree', enabled: true, slowRenderMs: 9999, stormCount: 9999 }, tree)
    : tree;
}

function runBench(label, LeafComponent, wrapWithProfiler) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  // Initial mount + warmup
  act(() => {
    root.render(h(TreeApp, { LeafComponent, wrapWithProfiler, tick: 0 }));
  });
  for (let w = 1; w <= 3; w++) {
    act(() => {
      root.render(h(TreeApp, { LeafComponent, wrapWithProfiler, tick: w }));
    });
  }

  const start = performance.now();
  for (let it = 1; it <= RERENDERS; it++) {
    act(() => {
      root.render(h(TreeApp, { LeafComponent, wrapWithProfiler, tick: it + 10 }));
    });
  }
  const totalMs = performance.now() - start;
  const avgMs = totalMs / RERENDERS;

  act(() => {
    root.unmount();
  });
  document.body.removeChild(container);

  return { label, totalMs: Number(totalMs.toFixed(2)), avgMs: Number(avgMs.toFixed(2)) };
}

const baseline = runBench('Baseline (uninstrumented 1,000-node tree)', PlainLeaf, false);
const profiler = runBench('RenderGuardian (<Profiler> subtree wrapper)', PlainLeaf, true);
const traceShallow = runBench('useRenderTrace (shallowOnly: true, 1,000 leaves)', TracedLeafShallow, false);
const traceDeep = runBench('useRenderTrace (default deep JSON.stringify, 1,000 leaves)', TracedLeafDeep, false);

console.log(`\nClient Re-Render Benchmark: ${TREE_NODES} components x ${RERENDERS} re-renders (Node + JSDOM)\n`);
for (const r of [baseline, profiler, traceShallow, traceDeep]) {
  const deltaPct = (((r.avgMs - baseline.avgMs) / baseline.avgMs) * 100).toFixed(1);
  console.log(`- ${r.label}: ${r.avgMs} ms/render (+${deltaPct}% vs baseline)`);
}
