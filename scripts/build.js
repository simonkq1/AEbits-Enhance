import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const {version} = JSON.parse(read('package.json'));
const sources = ['search','calculator','drop','main'].map(name =>
    read('src/' + name + '.js').replace(/^export /gm, '').trim());
const file = 'dist/aebits-enhance.user.js';
const userscriptUrl = 'https://raw.githubusercontent.com/simonkq1/AEbits-Enhance/master/' + file;
const output = `// ==UserScript==
// @name         AEBits Enhance
// @name:en      AEBits Enhance
// @namespace    simonkq1.aebits
// @version      ${version}
// @description AEBits 增强工具，计算 BO、HB、IB 单一舰种清除 CR、CA 至 DS 各等级目标的方案。
// @description:en  Calculate single-unit BO, HB or IB drops for targets from Cruiser and Carrier up to Death Star.
// @author       simonkq1
// @license      MIT
// @downloadURL  ${userscriptUrl}
// @updateURL    ${userscriptUrl}
// @match        https://aebits.win/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(() => {
'use strict';

${sources.join('\n\n')}
})();
`;
if (process.argv.includes('--check')) {
    if (read(file) !== output) throw new Error('Run npm run build');
} else {
    mkdirSync('dist',{recursive:true});
    writeFileSync(file, output);
}
