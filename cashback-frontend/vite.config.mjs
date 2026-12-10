import {defineConfig, loadEnv, isFileServingAllowed} from 'vite';
import react from '@vitejs/plugin-react';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import environment from './scripts/public-environment.cjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('.', import.meta.url));
const setupProxy = require('./src/setupProxy.js');
const {lint} = require('./scripts/lint.cjs');
const {filePolicyStatus} = require('./scripts/dev-file-policy.cjs');
const {stagingRouterPlugin} = require('./scripts/staging-router.cjs');

export default defineConfig(({command, mode}) => {
  const selected = loadEnv(mode, root, environment.PUBLIC_KEYS);
  for (const key of environment.PUBLIC_KEYS) {
    if (process.env[key] !== undefined) selected[key] = process.env[key];
  }
  const publicValues = environment.publicEnvironment(selected, command === 'build' ? 'production' : 'development');
  const define = {'process.env': JSON.stringify(publicValues)};
  for (const key of ['NODE_ENV', ...environment.PUBLIC_KEYS]) {
    define['process.env.' + key] = publicValues[key] === undefined ? 'undefined' : JSON.stringify(publicValues[key]);
  }
  const base = (publicValues.PUBLIC_URL || '/').replace(/\/?$/, '/');
  const cacheDir = process.env.CASHBACK_VITE_CACHE_DIR || path.join(root, 'node_modules/.vite');
  let https;
  if (command === 'serve' && process.env.HTTPS === 'true') {
    if (!process.env.SSL_CRT_FILE || !process.env.SSL_KEY_FILE) throw new Error('HTTPS_CERTIFICATE_CONFIGURATION_REQUIRED');
    https = {cert: fs.readFileSync(process.env.SSL_CRT_FILE), key: fs.readFileSync(process.env.SSL_KEY_FILE)};
  }
  return {
    root, base,
    // No automatic VITE_* or broad REACT_APP_* exposure.
    envPrefix: [],
    define,
    cacheDir,
    plugins: [stagingRouterPlugin({root,staging:publicValues.REACT_APP_STAGING,command}), react(), {
      name: 'cashback-existing-local-proxy',
      configureServer(server) {
        server.middlewares.use((req,res,next) => {
          const status=filePolicyStatus(req.url,root,file=>isFileServingAllowed(server.config,file));
          if(status){res.statusCode=status;res.end('Development file request refused');return;}
          next();
        });
        setupProxy(server.middlewares);
      },
      async buildEnd(error) {
        if (!error) await lint([...this.getModuleIds()].map(id => path.normalize(id)).filter(id =>
          id.startsWith(path.join(root, 'src') + path.sep) && /\.[cm]?[jt]sx?$/.test(id) && !id.endsWith('.d.ts')));
      },
    }],
    server: {
      open: false,
      host: process.env.HOST || '127.0.0.1',
      port: Number(process.env.PORT || 3000), strictPort: true,
      allowedHosts: ['localhost', '127.0.0.1'],
      https,
      fs: {
        strict: true, allow: [root, cacheDir],
        deny: ['.env', '.env.*', '**/.npmrc', '*.{crt,pem,key,pfx,p12,dpapi,dump,db,sqlite,sqlite3}', '**/.git/**', '**/secrets/**', '**/.secrets/**'],
      },
    },
    build: {
      outDir: process.env.BUILD_PATH || 'build',
      emptyOutDir: true,
      // Preserve CRA's supported modern browsers, including iOS Safari 15.6.
      target: ['chrome109', 'edge119', 'firefox120', 'safari15.6'],
      sourcemap: process.env.GENERATE_SOURCEMAP !== 'false',
      manifest: true,
    },
  };
});
