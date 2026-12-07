'use strict';
const path=require('node:path');
// Apply Vite's actual resolved file policy before Windows cross-drive static
// fallback, public-file middleware, and the unchanged local API proxy.
function filePolicyStatus(url,root,isAllowed){
 let pathname;
 try{pathname=decodeURIComponent(new URL(url,'http://dev-fixture.invalid').pathname);}
 catch{return 400;}
 if(pathname.includes('\0'))return 400;
 const file=pathname.startsWith('/@fs/')?pathname.slice(5):path.resolve(root,'.'+pathname);
 return isAllowed(file)?null:403;
}
module.exports={filePolicyStatus};
