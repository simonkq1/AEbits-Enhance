// Usage: node compare.js [--case <id>]   Offline; never contacts AEBits.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {craft,ships,targetsOf,estimate,firstHit,roundDamage} from '../../../../src/search.js';
import {defenseOf,powerOf} from './cases.js';

const file = new URL('../../../../tests/fixtures/aebits-v5.jsonl',import.meta.url);
const number = text => Number(String(text).replaceAll(',',''));

// Each survivor count is first rounded to hundredths. All base defenses then
// report the same percentage: the cost-weighted average.
// This affects only their reported survivors, never the targets.
const defenseCost = {barracks:5,laserTurrets:10,missileTurrets:20,plasmaTurrets:100,ionTurrets:250,
    photonTurrets:1000,disruptorTurrets:4000,deflectionShields:4000,planetaryShield:25000,planetaryRing:50000};

// What the page displays for one simulated hit.
const tenths = ['cruiser','carrier','heavyCruiser'];
export function report(hit) {
    const base = hit.filter(g => !ships.includes(g.name));
    const value = key => base.reduce((sum,g) => sum+g[key]*defenseCost[g.name],0);
    const kept = value('left')/value('n');
    return Object.fromEntries(hit.map(({name,n,left}) => {
        if (!ships.includes(name)) return [name,roundDamage(n*kept)];
        if (tenths.includes(name)) return [name,roundDamage(left/10)*10];
        return [name,ships.indexOf(name) < 11 ? Math.ceil(left) : left];
    }));
}

export function load() {
    return readFileSync(file,'utf8').trim().split('\n').map(line => JSON.parse(line));
}
export function check(c) {
    const defense = defenseOf(c);
    const power = powerOf(c);
    const powerOk = power === number(c.seen.power);
    const model = report(firstHit(defense,power,c.craft,c.count));
    const targets = targetsOf(c.level ?? 'carrier');
    const need = estimate(defense,craft.map((_,i) => i === c.craft ? power : 20),targets)[c.craft];
    const rows = Object.entries(c.def).map(([name,n]) => ({name,n,model:model[name],seen:c.seen.units[name][2],
        ok:Math.abs(model[name]-c.seen.units[name][2]) < 1e-6}));
    const cleared = rows.every(r => !targets.includes(r.name) || r.seen === 0);
    return {id:c.id,cat:c.cat,craft:craft[c.craft].code,count:c.count,power,need,cleared,
        verdict:cleared === (c.count >= need),rows,defense,powerOk};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const results = load().map(check);
    const at = process.argv.indexOf('--case');
    if (at > 0) console.log(JSON.stringify(results.find(r => r.id === process.argv[at+1]),null,1));
    else {
        for (const key of new Set(results.map(r => r.id.replace(/-\d+$/,'')))) {
            const list = results.filter(r => r.id.startsWith(key+'-'));
            console.log(key,'verdict',list.filter(r => r.verdict).length+'/'+list.length,
                'survivors',list.filter(r => r.rows.every(x => x.ok)).length+'/'+list.length);
        }
        const bad = results.filter(r => !r.verdict || !r.powerOk || r.rows.some(x => !x.ok));
        console.log('Differences:',bad.length,'of',results.length);
        for (const r of bad.slice(0,5)) console.log(r.id,r.craft,r.count,'need',r.need,r.verdict ? '' : 'WRONG VERDICT',r.powerOk ? '' : 'WRONG POWER',
            r.rows.filter(x => !x.ok).slice(0,3).map(x => `${x.name} model ${+x.model.toFixed(4)} seen ${x.seen}`).join('; '));
        if (bad.length) process.exitCode = 1;
    }
}
