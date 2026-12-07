'use strict';
// Keep CRA's rules and its compiled-module scope, without webpack or disk caches.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
function sourceGraph() {
  const ts = require('typescript');
  const options = {allowJs: true, moduleResolution: ts.ModuleResolutionKind.NodeJs, jsx: ts.JsxEmit.ReactJSX};
  const seen = new Set();
  function visit(file) {
    file = path.resolve(file);
    if (seen.has(file) || !file.startsWith(path.join(root, 'src') + path.sep) || !/\.[cm]?[jt]sx?$/.test(file) || file.endsWith('.d.ts')) return;
    seen.add(file);
    const imports = ts.preProcessFile(fs.readFileSync(file, 'utf8'), true, true).importedFiles;
    for (const item of imports) {
      const resolved = ts.resolveModuleName(item.fileName, file, options, ts.sys).resolvedModule;
      if (resolved) visit(resolved.resolvedFileName);
    }
  }
  visit(path.join(root, 'src/index.tsx'));
  return [...seen].sort();
}
const shouldFail = (errors, warnings, ci) => errors > 0 || (!!ci && ci.toLowerCase() !== 'false' && warnings > 0);
async function lint(files = sourceGraph()) {
  if (!files.length) throw new Error('FRONTEND_LINT_SCOPE_EMPTY');
  const {ESLint} = require('eslint');
  const engine = new ESLint({cwd: root, cache: false, fix: false,
    baseConfig: {extends: [require.resolve('eslint-config-react-app/base')]}});
  const results = await engine.lintFiles(files);
  const errors = results.reduce((n, r) => n + r.errorCount, 0);
  const warnings = results.reduce((n, r) => n + r.warningCount, 0);
  if (errors || warnings) console.log((await engine.loadFormatter('stylish')).format(results));
  console.log(`Frontend lint: ${results.length} compiled source files, ${errors} errors, ${warnings} warnings`);
  if (shouldFail(errors, warnings, process.env.CI)) throw new Error('FRONTEND_LINT_GATE_FAILED');
  return {files: results.length, errors, warnings};
}
module.exports = {sourceGraph, lint, shouldFail};
if (require.main === module) {
  process.env.NODE_ENV = 'production';
  lint().catch(error => {console.error(error.message); process.exitCode = 1;});
}
