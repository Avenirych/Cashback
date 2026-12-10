'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const pins=require('../../docker/staging/bundle-context-pins.json');
const admitted='node_modules/react-router/dist/development/chunk-Z7SQORRT.mjs';
const normalize=value=>value.replace(/\\/g,'/').replace(/\/$/,'');
function identityPath(value){const normalized=normalize(value);return /^[a-z]:\//i.test(normalized)?normalized.toLowerCase():normalized;}
const patches=[
['  let base = "http://localhost";\n  if (windowImpl) {\n    base = windowImpl.location.origin !== "null" ? windowImpl.location.origin : windowImpl.location.href;\n  }',
'  invariant(windowImpl && windowImpl.location, "STAGING_ROUTER_WINDOW_REQUIRED");\n  let base = windowImpl.location.origin !== "null" ? windowImpl.location.origin : windowImpl.location.href;'],
['var DEFAULT_NAVIGATION_URL = new URL("http://localhost");',''],
['  try {\n    return new URL(navigator.createHref("/"), DEFAULT_NAVIGATION_URL);\n  } catch {\n    return DEFAULT_NAVIGATION_URL;\n  }','  throw new Error("STAGING_ROUTER_NAVIGATOR_REQUIRED");'],
['    target = new URL(destination, DEFAULT_NAVIGATION_URL);\n  } catch {\n    return;\n  }',
'    if (/^[\\\\/]{2}/.test(normalized)) {\n      invariant(typeof window !== "undefined" && window.location && window.location.href, "STAGING_ROUTER_WINDOW_REQUIRED");\n      target = new URL(destination, window.location.href);\n    } else {\n      target = new URL(destination);\n    }\n  } catch {\n    throw new Error("External navigation is not allowed");\n  }']
];
function transformRouter(source,{id,root,version}){
 if(version!=='7.18.7'||pins.routerVersion!==version)throw Error('STAGING_ROUTER_VERSION_REFUSED');
 if(identityPath(id)!==identityPath(normalize(root)+'/'+admitted))throw Error('STAGING_ROUTER_MODULE_REFUSED');
 const pin=pins.sources.find(s=>s.path===admitted);
 if(!pin||crypto.createHash('sha256').update(source).digest('hex')!==pin.sha256)throw Error('STAGING_ROUTER_SOURCE_REFUSED');
 let code=source,count=0;
 for(const [before,after]of patches){if(code.split(before).length-1!==1)throw Error('STAGING_ROUTER_CONTEXT_REFUSED');code=code.replace(before,after);count++;}
 if(count!==4||code.includes('DEFAULT_NAVIGATION_URL'))throw Error('STAGING_ROUTER_TRANSFORM_COUNT_REFUSED');
 return {code,map:null};
}
function stagingRouterPlugin({root,staging,command}){
 if(command!=='build'||staging!=='true')return null;
 let transformed=0;
 return {name:'cashback-staging-router',apply:'build',enforce:'pre',
 transform(source,id){
  if(identityPath(id)!==identityPath(normalize(root)+'/'+admitted))return null;
  const file=path.join(root,admitted);
  if(fs.lstatSync(file).isSymbolicLink())throw Error('STAGING_ROUTER_SYMLINK_REFUSED');
  const version=JSON.parse(fs.readFileSync(path.join(root,'node_modules/react-router/package.json'),'utf8')).version;
  const declared=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).dependencies['react-router'];
  if(declared!==version)throw Error('STAGING_ROUTER_VERSION_REFUSED');
  if(transformed!==0)throw Error('STAGING_ROUTER_DUPLICATE_TRANSFORM');
  const output=transformRouter(source,{id,root,version});transformed++;
  return output;
 },
 buildEnd(error){if(!error&&transformed!==1)throw Error('STAGING_ROUTER_TRANSFORM_COUNT_REFUSED');}
 };
}
module.exports={transformRouter,stagingRouterPlugin};
