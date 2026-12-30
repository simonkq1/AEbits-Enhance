// AEBits v5 game tables. Keep DOM identifiers independent of translated unit names.
export const ships = [
    'fighters', 'bombers', 'heavyBombers', 'ionBombers', 'corvette', 'recycler',
    'destroyer', 'frigate', 'ionFrigate', 'scoutShip', 'outpostShip', 'cruiser',
    'carrier', 'heavyCruiser', 'battleship', 'fleetCarrier', 'dreadnought', 'titan',
    'leviathan', 'deathStar'
];
export const targets = ships.slice(0, 13);
// Base [armour, shield]. The page's own cells can be stale or may or may not
// include the fleet bonus, depending on the order of edits. Never read those.
export const units = {
    fighters:[2,0], bombers:[2,0], heavyBombers:[5,0], ionBombers:[5,1], corvette:[5,0],
    recycler:[2,0], destroyer:[8,0], frigate:[12,0], ionFrigate:[12,1], scoutShip:[2,0],
    outpostShip:[4,0], cruiser:[24,2], carrier:[24,2], heavyCruiser:[48,4], battleship:[128,12],
    fleetCarrier:[96,10], dreadnought:[512,20], titan:[2048,30], leviathan:[6600,40], deathStar:[15000,60],
    barracks:[4,0], laserTurrets:[8,0], missileTurrets:[16,0], plasmaTurrets:[24,0], ionTurrets:[40,2],
    photonTurrets:[80,6], disruptorTurrets:[320,8], deflectionShields:[640,16],
    planetaryShield:[2000,20], planetaryRing:[1000,12]
};
// Drop + attackers are independent of the full defending fleet and restore data.
export const craft = [
    {name:'bombers',      code:'BO', price:10, power:5,  tech:{missiles:1}},
    {name:'heavyBombers', code:'HB', price:30, power:10, tech:{plasma:14}},
    {name:'ionBombers',   code:'IB', price:60, power:12, tech:{ion:10, shielding:10}}
];
export const cost = units => units.reduce((sum, n, i) => sum + n * craft[i].price, 0);
export const allowed = (units, caps) => units.length === craft.length && units.filter(n => n > 0).length === 1
    && units.every((n,i) => Number.isSafeInteger(n) && n >= 0 && n <= caps[i])
    && Number.isSafeInteger(cost(units));

export function classify(before, after) {
    const active = targets.filter(name => before[name] > 0);
    if (!active.length) return 'empty';
    if (active.some(name => !Number.isFinite(after[name]) || after[name] < 0)) return 'unknown';
    return active.some(name => after[name] > 0) ? 'miss' : 'clear';
}

// Round to hundredths, with exact ties going to even. The tolerance only absorbs
// binary noise around a tie; it must not round the value a second time.
export function roundDamage(raw) {
    const scaled = raw * 100;
    const lower = Math.floor(scaled);
    const tie = Math.abs(scaled - lower - 0.5) < 1e-7;
    return (tie ? lower + lower % 2 : Math.round(scaled)) / 100;
}

export function unitStats(name, n, {armour,shielding,defense = 0}) {
    const [a,s] = units[name];
    return {name, n, shield:s*(1+0.05*shielding),
        armour:roundDamage(a*(1+0.05*armour)*(ships.includes(name) ? 1 : 1+0.01*defense))};
}
export function attackPower({power,tech}, level) {
    const weapon = Object.keys(tech)[0];
    return roundDamage(power*(1+0.05*Math.max(level(weapon),tech[weapon]))
        *(1+0.05*level('commandCenters')+0.01*level('tactical')));
}

// Replay AEBits' first hit. Fire is shared by raw damage ** 0.85; an exhausted
// group stops absorbing and the rest is shared again. Shots and survivors are
// kept to hundredths, with the cost of an exhausted group rounded up.
export function firstHit(defense, power, i, count) {
    const present = defense.filter(d => d.n > 0);
    const has = name => present.some(d => d.name === name);
    const bonus = has('deathStar') ? 1.10 : has('leviathan') ? 1.05 : 1;
    const pierce = craft[i].code === 'IB' ? 0.50 : 0.01;
    const groups = present.map(({name,n,armour,shield}) => {
        const raw = Math.max(power-shield,0) + pierce*Math.min(power,shield);
        const each = roundDamage(armour * (ships.includes(name) ? bonus : 1)) / roundDamage(raw);
        return {name, n, each, weight:raw ** 0.85, full:Math.ceil(n*each*100-1e-7)/100, shots:0};
    });
    let live = groups;
    while (count > 1e-9 && live.length) {
        const weight = live.reduce((sum,g) => sum+g.weight,0);
        const share = Math.min(count/weight,...live.map(g => (g.full-g.shots)/g.weight));
        for (const g of live) g.shots += share*g.weight;
        count -= share*weight;
        live = live.filter(g => g.full-g.shots > 1e-9*g.full);
    }
    return groups.map(({name,n,each,shots}) =>
        ({name, n, left:roundDamage(Math.max(0,n-roundDamage(shots)/each))}));
}

// CR and CA are reported in tenths, so 0.05 left already reads as zero.
const cleared = hit => hit.every(({name,left}) => !targets.includes(name)
    || left <= (name === 'cruiser' || name === 'carrier' ? 0.05 : 0));

export function estimate(defense, power) {
    return power.map((p,i) => {
        let low = 0, high = 1;
        while (!cleared(firstHit(defense,p,i,high))) { low = high; high *= 2; }
        while (high-low > 1) {
            const middle = Math.floor((low+high)/2);
            if (cleared(firstHit(defense,p,i,middle))) high = middle;
            else low = middle;
        }
        return high;
    });
}

function single(i,n) {
    return craft.map((_,j) => i === j ? n : 0);
}

export const trialLimit = 14;

function initialRows(needs,caps) {
    return craft.map((_,i) => {
        const start = Math.min(caps[i],needs[i]);
        return {
            status:start ? 'pending' : 'unavailable',
            estimate:needs[i], start, next:start, probes:0, low:0, step:1
        };
    });
}

// Verify the local prediction, then one fewer only if it cleared. After a miss,
// fewer attackers cannot clear, so search upwards at once.
// A known nonempty target set rules out zero attackers.
function advance(row,i,record,cap) {
    const count = record.units[i];
    const cleared = record.status === 'clear';
    row.probes++;
    if (cleared) row.best = record;
    else row.low = Math.max(row.low,count);
    row.status = row.best ? 'clear' : 'miss';
    row.last = record.units;
    row.current = null;

    if (cleared && row.probes === 1 && row.start > 1) {
        row.next = row.start - 1;
        return;
    }
    const high = row.best?.units[i];
    row.bracket = high === row.low + 1;
    if (row.bracket || row.low >= cap) {
        row.next = 0;
    } else if (high && row.low > 0) {
        row.next = row.low + Math.floor((high-row.low)/2);
    } else {
        // No opposite bound yet: first check the closest untested integer, then
        // widen the interval geometrically until a real opposite bound exists.
        row.next = high ? Math.max(1,high-row.step) : Math.min(cap,row.low+row.step);
        row.step *= 4;
    }
}

export async function search({before, caps, needs, verify, update, limit = trialLimit, previous, focus}) {
    const records = [];
    const rows = previous ?? initialRows(needs,caps);
    if (!targets.some(k => before[k] > 0)) return {rows, records};

    async function trial(i,row) {
        const units = single(i,row.next);
        if (!allowed(units,caps)) throw new Error('input');
        row.current = units;
        update(rows,records.length,i);
        const after = await verify(units);
        const status = classify(before,after);
        if (status === 'unknown') throw new Error('unknown');
        const record = {units,cost:cost(units),status};
        advance(row,i,record,caps[i]);
        records.push(record);
        update(rows,records.length,-1);
    }

    // Finish each pair first, then share the remaining budget across mismatches.
    const selected = rows.map((_,i)=>i).filter(i=>focus === undefined || focus === i);
    for (const i of selected) {
        const row = rows[i];
        while (row.next && row.probes < 2 && records.length < limit) await trial(i,row);
    }
    while (records.length < limit && selected.some(i=>rows[i].next)) {
        for (const i of selected) {
            if (records.length >= limit) break;
            if (rows[i].next) await trial(i,rows[i]);
        }
    }
    return {rows,records};
}
