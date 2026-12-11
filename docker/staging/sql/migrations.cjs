'use strict';
// Offline compiler/collector only. The two existing TypeORM up() methods are the SQL authority.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..');
const migrations=['1793836800000-AddSessionVersion','1793836801000-AddPasswordRecovery'];
const migrationIdentity=source=>crypto.createHash('sha256').update(source.replace(/\r\n/g,'\n')).digest('hex');
async function capture(readSource=name=>fs.readFileSync(path.join(root,'src/migrations',name+'.ts'),'utf8')){const queries=[],identities=[];for(const name of migrations){const source=readSource(name),exports={};
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{exports},{timeout:1000});const classes=Object.values(exports);if(classes.length!==1)throw Error('MIGRATION_EXPORT_REFUSED');
 await new classes[0]().up({query:async sql=>{if(typeof sql!=='string')throw Error('MIGRATION_QUERY_REFUSED');queries.push(sql.trim().replace(/;?\s*$/,';'));return[];}});
 identities.push(name+' SHA256 '+migrationIdentity(source));}
 return {queries,sql:'-- Generated from exact TypeORM up() queries; validate.cjs must pass immediately before manual apply.\n-- '+identities.join('\n-- ')+'\nSET LOCAL ROLE cashback_staging_schema;\n'+queries.join('\n')+'\nRESET ROLE;\n'};}
module.exports={capture,migrations,migrationIdentity};
