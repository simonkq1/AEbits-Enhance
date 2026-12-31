// Usage: node sample.js <set> [limit=50]   Sets: see `sets` below.
// One page, sequential input edits, one record per finished battle. Any site
// refusal ends the run: do not add retries or work around a challenge.
import {chromium} from 'playwright-core';
import {readFileSync,appendFileSync,existsSync} from 'node:fs';
import {plan} from './cases.js';

const root = new URL('../../../../',import.meta.url);
const file = new URL('tests/fixtures/aebits-v5.jsonl',root);
const [set,limit = '50'] = process.argv.slice(2);
const sets = ['calibrate','holdout','reserve','capital','capitalHoldout'];
if (!sets.includes(set)) throw new Error('Choose '+sets.join(', '));
const cap = 360;
const lines = existsSync(file) ? readFileSync(file,'utf8').trim().split('\n').filter(Boolean) : [];
const done = new Set(lines.map(line => JSON.parse(line).id));
const budget = cap-lines.length;
// Interleave categories, so even a partial run covers each of them.
const order = c => +c.id.split('-').at(-1);
const todo = plan(set).sort((a,b) => order(a)-order(b)).filter(c => !done.has(c.id)).slice(0,Math.min(+limit,50,budget));
if (!todo.length) { console.log('Nothing to sample. Recorded',lines.length); process.exit(); }

const source = ['search','calculator'].map(name =>
    readFileSync(new URL('src/'+name+'.js',root),'utf8').replace(/^export /gm,'')).join('\n');
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome',headless:true});
let saved = 0;
try {
    const page = await browser.newPage();
    await page.addInitScript(source+`
    window.__calibrate = async c => {
        const state = snapshot(document);
        for (const id of [...fleetIds,...statIds,'levelA','levelD']) state[id] = '0';
        state['battle-until-won'] = false;
        // Defender weapons do not affect the attacking hit; satisfy unit minima.
        for (const k of ['laser','missiles','plasma','ion','photon','disruptor']) state[defendId(k)] = '40';
        for (const [k,v] of Object.entries(c.at)) state[attackId(k)] = String(v);
        for (const [k,v] of Object.entries(c.dt)) state[defendId(k)] = String(v);
        for (const [k,v] of Object.entries(c.def)) state[defendId(k)] = String(v);
        for (const m of [c.mod ?? []].flat()) state[m.id] = m.value;
        const expected = candidate(state,craft.map((_,i) => i === c.craft ? c.count : 0));
        let note;
        // 'unknown' also covers a displayed count above the entered one.
        try { await simulate(document,expected,ships,() => {}); }
        catch (e) {
            if (e.message === 'mismatch') {
                const now = snapshot(document);
                throw new Error('mismatch '+Object.keys(now).filter(k => now[k] !== expected[k])
                    .map(k => k+' '+expected[k]+'->'+now[k]).join(', '));
            }
            if (e.message !== 'unknown') throw e;
            note = e.message;
        }
        const text = (id,i) => cell(document,id,i).textContent.trim();
        return {note,power:text(attackId(craft[c.craft].name),3),units:Object.fromEntries(Object.keys(c.def).map(name =>
            [name,[text(defendId(name),4),text(defendId(name),5),remaining(cell(document,defendId(name),2))]]))};
    };`);
    await page.goto('https://aebits.win/en/aeBattleCalc?gv=5',{waitUntil:'domcontentloaded'});
    await page.locator('#battle-until-won').waitFor({state:'attached',timeout:25000});
    await page.waitForTimeout(3000);
    for (const c of todo) {
        const next = Date.now()+1500;
        if (c.prior) {
            await page.evaluate(c => window.__calibrate(c),{...c,...c.prior});
            await page.waitForTimeout(1500);
        }
        const seen = await page.evaluate(c => window.__calibrate(c),c);
        appendFileSync(file,JSON.stringify({...c,seen})+'\n');
        saved++;
        await page.waitForTimeout(Math.max(0,next-Date.now()));
    }
} catch (error) {
    console.log('STOPPED:',error.message.split('\n')[0]);
    process.exitCode = 1;
} finally { await browser.close(); }
console.log(`${set}: saved ${saved}/${todo.length}; recorded ${lines.length+saved}/${cap}`);
