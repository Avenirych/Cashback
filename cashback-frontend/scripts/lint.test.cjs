'use strict';
process.env.NODE_ENV='test';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {ESLint}=require('eslint');
const {sourceGraph,shouldFail}=require('./lint.cjs');
test('lint scope follows entry imports and includes lazy routes without compiling tests',()=>{
 const files=sourceGraph().map(file=>file.replaceAll('\\','/'));
 assert.ok(files.some(file=>file.endsWith('/src/App.tsx')));
 for(const name of ['Login','Register','Profile','TopicsPage','ModerationCenter'])assert.ok(files.some(file=>new RegExp('/pages/'+name+'\\.[jt]sx?$').test(file)),name);
 assert.ok(!files.some(file=>/\.(test|spec)\.|setupTests|setupProxy/.test(file)));
});
test('CRA errors always fail; warnings fail in CI without bypass flags',()=>{
 assert.equal(shouldFail(1,0,undefined),true);assert.equal(shouldFail(1,0,'false'),true);
 assert.equal(shouldFail(0,1,'true'),true);assert.equal(shouldFail(0,1,'false'),false);
 assert.equal(shouldFail(0,0,'true'),false);
});
test('original React hooks and dangerous-code lint rules remain effective',async()=>{
 const engine=new ESLint({cwd:path.resolve(__dirname,'..'),cache:false,fix:false});
 const [result]=await engine.lintText('import {useState} from "react"; export default function Example({flag}) { if(flag) useState(0); eval("1+1"); return null; }',{filePath:'src/LintSynthetic.tsx'});
 assert.ok(result.messages.some(m=>m.ruleId==='react-hooks/rules-of-hooks'&&m.severity===2));
 assert.ok(result.messages.some(m=>m.ruleId==='no-eval'&&m.severity===1));
 assert.equal(shouldFail(result.errorCount,result.warningCount,'true'),true);
});
