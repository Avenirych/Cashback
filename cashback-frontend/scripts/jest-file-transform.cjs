'use strict';
const path = require('node:path');
module.exports = {
  process(_source, filename) {
    const name = JSON.stringify(path.basename(filename));
    if (filename.endsWith('.svg')) {
      return {code: `const React=require('react');module.exports={__esModule:true,default:${name},ReactComponent:React.forwardRef((props,ref)=>React.createElement('svg',{...props,ref}))};`};
    }
    return {code: `module.exports=${name};`};
  },
};
