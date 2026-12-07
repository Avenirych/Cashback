'use strict';
// Existing isolated build profile; no running service or backend is contacted.
const path=require('node:path'),{pathToFileURL}=require('node:url');
const frontend=path.resolve(__dirname,'../../cashback-frontend');
process.chdir(frontend);process.env.NODE_ENV='production';
process.env.REACT_APP_API_BASE='http://127.0.0.1:3006';process.env.GENERATE_SOURCEMAP='false';
process.env.CASHBACK_VITE_CACHE_DIR=path.join(frontend,'.historical-build-cache','vite');
import(pathToFileURL(require.resolve('vite',{paths:[frontend]})).href)
 .then(({build})=>build({configLoader:'native',root:frontend,configFile:path.join(frontend,'vite.config.mjs')}))
 .catch(()=>{console.error('HISTORICAL_OFFLINE_BUILD_FAILED');process.exitCode=1;});
