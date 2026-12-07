'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const pins=require('./bundle-context-pins.json');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function sourceIdentity(root){
 const installed=JSON.parse(fs.readFileSync(path.join(root,'node_modules/react-router/package.json'),'utf8'));
 const declared=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 if(installed.version!==pins.routerVersion||declared.dependencies['react-router']!==pins.routerVersion)throw Error('STAGING_ROUTER_IDENTITY_REFUSED');
 for(const source of pins.sources){
  const file=path.join(root,source.path);
  if(fs.lstatSync(file).isSymbolicLink())throw Error('STAGING_ROUTER_IDENTITY_REFUSED');
  let bytes=fs.readFileSync(file);
  if(source.canonicalLF)bytes=Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'));
  if(hash(bytes)!==source.sha256)throw Error('STAGING_ROUTER_IDENTITY_REFUSED');
 }
}
function approvedContext(bytes,matches,root){
 // A complete, reviewed artifact identity binds ALL callers and consumers, not
 // merely a function name, a vendor label, a nearby new URL, or a source map.
 const approval=pins.artifacts.find(item=>item.sha256===hash(bytes)&&item.bytes===bytes.length);
 if(!approval||matches.length!==approval.literalOffsets.length)return false;
 if(matches.some((item,i)=>item.index!==approval.literalOffsets[i]||item[0]!=='http://localhost'))return false;
 sourceIdentity(root);
 return true;
}
function scan(dir,root=process.cwd()){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,e.name);
  if(e.isSymbolicLink())throw Error('STAGING_SYMLINK_REFUSED');
  if(e.isDirectory())scan(file,root);
  else if(e.name.endsWith('.map'))throw Error('STAGING_SOURCEMAP_REFUSED');
  else if(/\.(js|html|json)$/.test(e.name)){
   const bytes=fs.readFileSync(file),matches=[...bytes.toString('utf8').matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1)(?=[:/"'])/gi)];
   if(matches.length&&!approvedContext(bytes,matches,root))throw Error('STAGING_LOOPBACK_URL_IN_BUNDLE');
  }
 }
 return true;
}
module.exports={scan,sourceIdentity};
if(require.main===module)scan(process.argv[2],process.argv[3]);
