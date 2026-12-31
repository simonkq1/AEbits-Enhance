// Deterministic synthetic battles. Recorded samples keep their own inputs, so
// changing the formula later never invalidates fixtures already collected.
import {craft,ships,levels,targetsOf,units,unitStats,attackPower,estimate,firstHit,roundDamage} from '../../../../src/search.js';

// The site raises [armour, shielding] to these minima when a unit is present.
const required = {
    ionBombers:[0,10], corvette:[2,0], recycler:[2,0], destroyer:[6,0], frigate:[8,0], ionFrigate:[8,10],
    cruiser:[10,2], carrier:[10,2], heavyCruiser:[12,4], battleship:[16,8], fleetCarrier:[14,6],
    dreadnought:[20,10], titan:[22,14], leviathan:[24,16], deathStar:[26,18], plasmaTurrets:[6,0],
    ionTurrets:[10,2], photonTurrets:[14,6], disruptorTurrets:[18,8], deflectionShields:[0,10],
    planetaryShield:[0,14], planetaryRing:[22,12]
};
const weapon = ['missiles','plasma','ion'];
const minTech = [1,14,10];
const bases = Object.keys(units).slice(20);
const targets = targetsOf('carrier');
const small = targets.filter(n => n !== 'cruiser' && n !== 'carrier');

function random(seed) {
    return () => {
        seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15,1 | seed);
        t = t + Math.imul(t ^ t >>> 7,61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
const mods = c => [c.mod ?? []].flat();
const mod = (c,side,name) => +(mods(c).find(m => m.id === side+'-'+name+'-quantity')?.value ?? 0);
export const defenseOf = c => Object.entries(c.def).map(([name,n]) =>
    unitStats(name,n,{...c.dt,defense:mod(c,'defender','defense')}));
export const powerOf = c => attackPower(craft[c.craft],name => c.at[name] ?? mod(c,'attacker',name));
const each = c => {
    const [d] = defenseOf(c), p = powerOf(c), pierce = c.craft === 2 ? 0.5 : 0.01;
    return d.armour/(Math.max(p-d.shield,0)+pierce*Math.min(p,d.shield));
};
const needed = c => estimate(defenseOf(c),craft.map((_,i) => i === c.craft ? powerOf(c) : 20),targetsOf(c.level ?? 'carrier'))[c.craft];

export function plan(set) {
    const r = random({calibrate:101,holdout:202,reserve:303,capital:404,capitalHoldout:505}[set]);
    const int = (a,b) => a+Math.floor(r()*(b-a+1));
    const pick = list => list[int(0,list.length-1)];
    const some = (list,k) => [...list].sort(() => r()-0.5).slice(0,k);
    const count = digits => Math.max(1,Math.floor(10 ** (r()*digits)));
    const out = [];
    const tech = (def,k) => int(Math.max(0,...Object.keys(def).map(name => required[name]?.[k] ?? 0)),40);
    const make = (cat,i,def,extra = {}) => ({id:set+'-'+cat+'-'+String(out.filter(c => c.cat === cat).length+1).padStart(2,'0'),
        cat, craft:i, count:1, at:{[weapon[i]]:int(minTech[i],35)}, dt:{armour:tech(def,0),shielding:tech(def,1)}, def, ...extra});
    const push = (c,n) => { c.count = Math.max(1,Math.round(n)); out.push(c); };
    const mixed = (digits,k = int(3,9)) => Object.fromEntries(
        [pick(targets),...some(Object.keys(units),k)].map(name => [name,count(digits)]));

    if (set === 'capital') {
        // One capital ship type left with a chosen fraction of its last ship.
        for (const [k,name] of ships.slice(13).entries())
            for (const [j,want] of [0.004,0.006,0.03,0.048,0.054,0.056,0.4].entries()) {
                let best;
                for (let t=0; t<1500; t++) {
                    const c = make('edge',(k+j)%3,{[name]:int(1,4)},{level:name});
                    const probe = count => firstHit(defenseOf(c),powerOf(c),c.craft,count)[0].left;
                    const n = c.def[name], full = needed(c);
                    const shots = Math.round(full*(n-want)/n);
                    const error = Math.abs(probe(shots)-roundDamage(want))*100+Math.abs(shots/full-(n-want)/n)*n;
                    if (shots > 0 && (!best || error < best.error)) best = {c,shots,error};
                }
                push(best.c,best.shots);
            }
        // Does the fleet bonus survive the death of the LE or DS that grants it?
        for (let i=0; i<5; i++) {
            const c = make('boss',i%3,{[i%2 ? 'deathStar' : 'leviathan']:1,titan:int(8,40),heavyCruiser:int(5,50)},{level:'deathStar'});
            push(c,needed(c)-(i>>1)%2);
        }
        for (let i=0; i<6; i++) {
            const c = make('fleet',i%3,Object.fromEntries(some(ships.slice(11),5).map(name => [name,int(1,60)])),{level:levels[2+i]});
            c.def[c.level] ??= int(1,9);
            c.dt = {armour:tech(c.def,0),shielding:tech(c.def,1)};
            push(c,needed(c)-i%2);
        }
        return out;
    }
    if (set === 'capitalHoldout') {
        for (let i=0; i<60; i++) {
            const level = levels[i%8];
            const def = Object.fromEntries([i%3 ? level : pick(targetsOf(level)),...some(Object.keys(units),int(1,7))]
                .map(name => [name,count(pick([1,2,2.5]))]));
            const c = make('mixed',int(0,2),def,{level});
            if (i%5 === 0) c.mod = [['attacker','commandCenters'],['attacker','tactical'],['defender','defense']]
                .map(([who,name]) => ({id:who+'-'+name+'-quantity',value:String(int(0,20))}));
            push(c,needed(c)-int(0,1));
        }
        return out;
    }
    if (set !== 'calibrate') {
        for (let i=0; i<60; i++) {
            const def = mixed(pick([2,3,4]));
            if (i%4 === 0) for (const name of bases) if (def[name]) def[name] = +(def[name]*r()+0.01).toFixed(2);
            if (i%6 === 0) def[pick(['cruiser','carrier'])] = +(r()*500+0.1).toFixed(1);
            const c = make('mixed',i%3,def);
            if (i%5 === 0) c.mod = [['attacker','commandCenters'],['attacker','tactical'],['defender','defense'],['defender','commandCenters']]
                .map(([who,name]) => ({id:who+'-'+name+'-quantity',value:String(int(0,20))}));
            push(c,needed(c)-(i>>1)%2);
        }
        return out;
    }
    // Leave a chosen theoretical fraction of the last unit. Take the best of
    // many technology/count combinations, because one hit is a coarse step.
    const leave = (cat,name,want,i) => {
        let best;
        for (let k=0; k<4000; k++) {
            const c = make(cat,i,{[name]:int(1,60)});
            const g = {n:c.def[name],shots:each(c)};
            const shots = Math.round((g.n-want)*g.shots);
            const error = Math.abs(g.n-shots/g.shots-want);
            if (shots > 0 && (!best || error < best.error)) best = {c,shots,error};
        }
        push(best.c,best.shots);
    };
    for (const [k,name] of small.entries())
        for (const [j,want] of [0.7,0.45,0.2,0.07,0.03].entries()) leave('zero',name,want,(k+j)%3);
    for (const [j,want] of [0.52,0.48,0.012,0.004,0.002].entries()) leave('zero',pick(small),want,j%3);
    // Stale cells: change technology or fleets after the first calculation.
    for (let k=9; k>1; k--) out.splice(k*5,1);
    for (let i=0; i<8; i++) {
        const boss = i%2 ? 'deathStar' : 'leviathan';
        const c = make('edited',i%3,{cruiser:int(20,300),destroyer:int(20,300),leviathan:1,...(i%2 ? {deathStar:1} : {})});
        if (i>5) { delete c.def.deathStar; }
        c.prior = i<4 ? {dt:{armour:40,shielding:40}} : {def:{...c.def,[i>5 ? 'deathStar' : boss]:i>5 ? 1 : 3}};
        push(c,needed(c)-(i>>1)%2);
    }
    for (let i=0; i<35; i++) {
        const c = make('shared',i%3,mixed(pick([2,3,4])));
        push(c,needed(c)*(i%2 ? 0.1+r()*0.85 : 1)-(i%4 === 0 ? 1 : 0));
    }
    for (let i=0; i<20; i++) {
        const name = i<8 ? pick(['cruiser','carrier']) : pick(targets);
        const c = make('fraction',i%3,{[name]:+(r()*20+0.02).toFixed(i%2+1),
            ...(i%4 > 1 ? {[pick(bases)]:+(r()*20+0.02).toFixed(2)} : {})});
        push(c,needed(c)*(i%2 ? r() : 1));
    }
    const modifiers = [['defender','commandCenters'],['defender','tactical'],['defender','defense'],
        ['attacker','commandCenters'],['attacker','tactical'],['level','levelA'],['level','levelD']];
    for (let i=0; i<20; i++) {
        const [who,key] = modifiers[i%7];
        const c = make('modifier',i%3,{cruiser:int(50,900),destroyer:int(50,900),plasmaTurrets:int(5,90)});
        c.mod = {id:who === 'level' ? key : who+'-'+key+'-quantity',value:String(who === 'level' ? int(20,200) : int(5,20))};
        push(c,needed(c)*0.5);
    }
    for (let i=0; i<15; i++) {
        const def = {[pick(targets)]:count(3)};
        for (const name of some([...bases.slice(4),'battleship','titan','leviathan','deathStar'],3)) def[name] = count(2);
        const c = make('shield',i%3,def);
        push(c,needed(c)*(i%2 ? 0.3+r()*0.6 : 1));
    }
    for (let i=0; i<15; i++) {
        const c = make('mintech',i%3,mixed(3,2),{at:{[weapon[i%3]]:int(0,minTech[i%3]-1)}});
        if (i>8) c.mod = ['tactical','commandCenters'].map(name => ({id:'attacker-'+name+'-quantity',value:String(int(3,20))}));
        push(c,needed(c)*(i%2 ? 0.6 : 1));
    }
    for (let i=0; i<15; i++) {
        const def = i<8 ? mixed(6,5) : {cruiser:int(1,30),carrier:int(1,30),frigate:int(1,60)};
        const c = make('extreme',i%3,def);
        push(c,needed(c)-(i%2));
    }
    return out;
}
