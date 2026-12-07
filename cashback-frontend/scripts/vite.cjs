'use strict';
const path = require('node:path');
const {pathToFileURL} = require('node:url');
function invocation(command, args = []) {
  if (!['serve', 'build'].includes(command)) throw new Error('UNKNOWN_FRONTEND_COMMAND');
  return {
    nodeEnvironment: command === 'build' ? 'production' : 'development',
    args: [...(command === 'build' ? ['build'] : []), '--configLoader', 'native', ...args],
  };
}
module.exports = {invocation};
if (require.main === module) {
  const selected = invocation(process.argv[2], process.argv.slice(3));
  // CRA fixed NODE_ENV before loading any tooling. Keep that security contract.
  process.env.NODE_ENV = selected.nodeEnvironment;
  const entry = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js');
  process.argv = [process.execPath, entry, ...selected.args];
  import(pathToFileURL(entry).href).catch(error => { console.error(error); process.exitCode = 1; });
}
