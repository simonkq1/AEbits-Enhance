// AEBits v5 game tables. Keep DOM identifiers independent of translated unit names.
export const ships = [
    'fighters', 'bombers', 'heavyBombers', 'ionBombers', 'corvette', 'recycler',
    'destroyer', 'frigate', 'ionFrigate', 'scoutShip', 'outpostShip', 'cruiser',
    'carrier', 'heavyCruiser', 'battleship', 'fleetCarrier', 'dreadnought', 'titan',
    'leviathan', 'deathStar'
];
// Each level clears its ship and everything listed before it. CR and CA share one.
export const levels = ships.slice(12);
export const targetsOf = level => ships.slice(0, ships.indexOf(level) + 1);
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
    {name:'bombers',      code:'BO', price:10, power:5,  pierce:0.01, tech:{missiles:1}},
    {name:'heavyBombers', code:'HB', price:30, power:10, pierce:0.01, tech:{plasma:14}},
    {name:'ionBombers',   code:'IB', price:60, power:12, pierce:0.50, tech:{ion:10, shielding:10}}
];
export const cost = units => units.reduce((sum, n, i) => sum + n * craft[i].price, 0);
// `before` holds the selected targets only.
export function classify(before, after) {
    const active = Object.keys(before).filter(name => before[name] > 0);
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
    const {pierce} = craft[i];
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

// CR, CA and HC are reported in tenths, so 0.05 left already reads as zero.
const tenths = ['cruiser', 'carrier', 'heavyCruiser'];
const cleared = (hit, targets) => hit.every(({name,left}) => !targets.includes(name)
    || left <= (tenths.includes(name) ? 0.05 : 0));

export function estimate(defense, power, targets) {
    return power.map((p,i) => {
        let low = 0, high = 1;
        while (!cleared(firstHit(defense,p,i,high),targets)) { low = high; high *= 2; }
        while (high-low > 1) {
            const middle = Math.floor((low+high)/2);
            if (cleared(firstHit(defense,p,i,middle),targets)) high = middle;
            else low = middle;
        }
        return high;
    });
}

// The strongest target shield above the attack power. Ion weapons pierce half
// of any shield, so IB is exempt.
export function shielded(defense, power, targets) {
    return power.map((p,i) => craft[i].pierce >= 0.5 ? null : defense
        .filter(d => targets.includes(d.name) && d.n > 0 && roundDamage(d.shield) > p)
        .map(d => ({name:d.name, shield:roundDamage(d.shield), power:p}))
        .sort((a,b) => b.shield-a.shield)[0] ?? null);
}

// One single-unit option per craft. A short stock still shows what is needed,
// and a shielded option stays usable; neither counts as the lowest cost.
export function options({needs,caps,shields}) {
    const rows = needs.map((need,i) => {
        const units = craft.map((_,j) => i === j ? need : 0);
        return {units, need, cost:cost(units), short:need > caps[i], shield:shields[i]};
    });
    const usable = row => !row.short && !row.shield;
    const best = Math.min(...rows.filter(usable).map(row => row.cost));
    return rows.map(row => ({...row, best:usable(row) && row.cost === best}));
}
