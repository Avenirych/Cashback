'use strict';
process.env.BABEL_ENV = 'test';
process.env.NODE_ENV = 'test';
process.env.PUBLIC_URL = '';
const args = process.argv.slice(2);
if (!process.env.CI && !args.some(arg => /^--watch(?:All)?(?:=|$)/.test(arg))) args.push('--watch');
require('jest').run(args);
