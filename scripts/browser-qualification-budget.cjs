'use strict';
// Synthetic browser harness only. This does not alter application/security policy.
class RequestBudget {
 constructor({origin,paths,documents}) {
  const u=new URL(origin);
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.origin!==origin)throw Error('BROWSER_BUDGET_ORIGIN');
  this.origin=origin;this.paths=new Set(paths);this.documents=[...documents];
  if(!this.paths.size||this.paths.size>512||!this.documents.length||this.documents.length>7)throw Error('BROWSER_BUDGET_DOMAIN');
  if([...this.paths].some(p=>typeof p!=='string'||!p.startsWith('/')||p.length>2048))throw Error('BROWSER_BUDGET_PATH');
  this.apiPaths=new Set(['/forum/reviews','/forum/topics']);
  // At most two GETs for each known resource per document (StrictMode/search),
  // plus two GET and two OPTIONS per mock API path, one document and one HMR socket.
  this.httpCeiling=this.documents.length*(2*this.paths.size+4*this.apiPaths.size+1);
  this.ceiling=this.httpCeiling+this.documents.length;
  this.http=0;this.sockets=0;this.counts=new Map();this.seenDocuments=new Set();this.failure=null;
 }
 fail(code){this.failure??=Error(code);throw this.failure;}
 observe({url,method,type,document}) {
  this.http++;
  if(this.failure)throw this.failure;
  if(this.http>this.httpCeiling||this.http+this.sockets>this.ceiling)this.fail('BROWSER_REQUEST_CEILING');
  if(typeof url!=='string'||url.length>4096)this.fail('BROWSER_REQUEST_URL');
  let u;try{u=new URL(url);}catch{this.fail('BROWSER_REQUEST_URL');}
  if(!Number.isInteger(document)||document<1||document>this.documents.length)this.fail('BROWSER_DOCUMENT_BOUND');
  if(u.username||u.password)this.fail('BROWSER_REQUEST_CREDENTIALS');
  const own=u.origin===this.origin;
  const mock=u.origin==='https://synthetic-api.invalid'&&this.apiPaths.has(u.pathname)&&!u.search;
  if(!own&&!mock)this.fail('BROWSER_REQUEST_DESTINATION');
  if(type==='Document'){
   if(!own||method!=='GET'||u.pathname+u.search!==this.documents[document-1]||this.seenDocuments.has(document))this.fail('BROWSER_DOCUMENT_SEQUENCE');
   this.seenDocuments.add(document);return;
  }
  let pathname;try{pathname=decodeURIComponent(u.pathname);}catch{this.fail('BROWSER_REQUEST_URL');}
  if(own){
   if(method!=='GET'||!this.paths.has(pathname))this.fail('BROWSER_REQUEST_NAMESPACE');
   for(const [key,value]of u.searchParams)if(!((key==='v'&&/^[a-z0-9]+$/i.test(value))||(['import','url','raw'].includes(key)&&value==='')))this.fail('BROWSER_REQUEST_QUERY');
  }else if(!['GET','OPTIONS'].includes(method))this.fail('BROWSER_REQUEST_METHOD');
  const key=JSON.stringify([document,u.origin,method,pathname]);
  const n=(this.counts.get(key)||0)+1;this.counts.set(key,n);
  if(n>2)this.fail('BROWSER_REQUEST_REPEAT');
 }
 websocket(url){
  this.sockets++;
  if(this.failure)throw this.failure;
  let u;try{u=new URL(url);}catch{this.fail('BROWSER_WEBSOCKET_DESTINATION');}
  if(u.origin!==this.origin.replace(/^http:/,'ws:')||u.pathname!=='/'||u.username||u.password)this.fail('BROWSER_WEBSOCKET_DESTINATION');
  if(this.sockets>this.documents.length||this.http+this.sockets>this.ceiling)this.fail('BROWSER_WEBSOCKET_CEILING');
 }
}
function canceledInterception(error,receipt){
 return error?.code===-32602&&error?.message==='Invalid InterceptionId.'&&receipt?.canceled===true&&receipt?.errorText==='net::ERR_ABORTED';
}
module.exports={RequestBudget,canceledInterception};
