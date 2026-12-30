// AEBits v5 game tables. Keep DOM identifiers independent of translated unit names.
export const ships = [
    'fighters', 'bombers', 'heavyBombers', 'ionBombers', 'corvette', 'recycler',
    'destroyer', 'frigate', 'ionFrigate', 'scoutShip', 'outpostShip', 'cruiser',
    'carrier', 'heavyCruiser', 'battleship', 'fleetCarrier', 'dreadnought', 'titan',
    'leviathan', 'deathStar'
];
export const targets = ships.slice(0, 13);
// Drop + attackers are independent of the full defending fleet and restore data.
export const craft = [
    {name:'bombers',      code:'BO', price:10, minPower:5.25, tech:{missiles:1}},
    {name:'heavyBombers', code:'HB', price:30, minPower:17,   tech:{plasma:14}},
    {name:'ionBombers',   code:'IB', price:60, minPower:18,   tech:{ion:10, shielding:10}}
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

// Stats are given to hundredths. Keep four decimals through penetration,
// then round each hit to hundredths, with exact ties going to even.
export function roundDamage(raw) {
    const scaled = Math.round(raw * 10000);
    const lower = Math.floor(scaled / 100);
    const remainder = scaled % 100;
    const up = remainder > 50 || (remainder === 50 && lower % 2 === 1);
    return (lower + Number(up)) / 100;
}

// AEBits' v5 armour cells include technology. The defender's fleet bonus is
// separate and applies to ships only. A Death Star supersedes a Leviathan.
export function estimate(defense, power) {
    const present = defense.filter(d => d.n > 0);
    const has = name => present.some(d => d.name === name);
    const bonus = has('deathStar') ? 1.10 : has('leviathan') ? 1.05 : 1;
    return power.map((p,i) => {
        const strength = Math.max(p, craft[i].minPower);
        const pierce = craft[i].code === 'IB' ? 0.50 : 0.01;
        let fullThreshold = 0;
        let displayThreshold = 0;
        const groups = present.map(({name,n,armour,shield}) => {
            const raw = Math.max(strength-shield,0) + pierce*Math.min(strength,shield);
            const weight = raw ** 0.85;
            const shots = armour * (ships.includes(name) ? bonus : 1) / roundDamage(raw);
            if (name === 'cruiser' || name === 'carrier') {
                // AEBits still reports 0.1 at exactly 0.055 remaining.
                displayThreshold = Math.max(displayThreshold,(n-0.055)*shots/weight);
            } else if (targets.includes(name)) {
                fullThreshold = Math.max(fullThreshold,n*shots/weight);
            }
            return {weight, full:n*shots};
        });
        // All defenders share fire; an exhausted group takes no more shots.
        const threshold = Math.max(fullThreshold,displayThreshold);
        const total = groups.reduce((sum,g) => sum + Math.min(g.full,threshold*g.weight),0);
        // Only a binding CR/CA threshold must be strictly exceeded.
        const epsilon = Math.max(1e-9,8 * Number.EPSILON * total);
        return displayThreshold >= fullThreshold
            ? Math.floor(total + epsilon) + 1
            : Math.ceil(total - epsilon);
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

// Verify the local prediction and its neighbour before spending any trials
// on corrections. A known nonempty target set rules out zero attackers.
function advance(row,i,record,cap) {
    const count = record.units[i];
    const cleared = record.status === 'clear';
    if (cleared && count <= row.low) throw new Error('conflict');
    row.probes++;
    if (cleared) row.best = record;
    else row.low = Math.max(row.low,count);
    row.status = row.best ? 'clear' : 'miss';
    row.last = record.units;
    row.current = null;

    if (row.probes === 1 && row.start > 1) {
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
        // Both probes agreed: first check the closest untested integer, then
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
