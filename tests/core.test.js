import test from 'node:test';
import assert from 'node:assert/strict';
import {craft,ships,levels,classify,cost,options,shielded,targetsOf,estimate as estimateFor,roundDamage} from '../src/search.js';
import {load,check} from '../.claude/skills/calibrate-drop/scripts/compare.js';

const targets = targetsOf('carrier');
const none = [null,null,null];
const estimate = (defense,power) => estimateFor(defense,power,targets);

for (const name of targets) {
    test('Survivor: '+name,() => {
        const all = Object.fromEntries(targets.map(k => [k,1]));
        const zero = Object.fromEntries(targets.map(k => [k,0]));
        assert.equal(classify(all,{...zero,[name]:0.01}),'miss');
        assert.equal(classify(all,{...zero,heavyCruiser:1,fleetCarrier:30,barracks:200}),'clear');
        delete zero[name];
        assert.equal(classify(all,zero),'unknown');
    });
}
test('Missing data, no targets and v5 costs',()=>{
    assert.equal(targets.length,13);
    assert.equal(classify({carrier:1},{carrier:NaN}),'unknown');
    assert.equal(classify({cruiser:0},{}),'empty');
    assert.equal(cost([20,30,40]),3500);
    assert.equal(Math.ceil(estimate([{name:'cruiser',n:1,armour:36,shield:2.2}],[5.25,17,18])[0]),12);
});

function v5Defense() {
    return [
        ['fighters',22826,6,0], ['bombers',2787,6,0], ['corvette',1455,15,0],
        ['destroyer',1492,24,0], ['cruiser',704,72,6], ['carrier',317,72,6],
        ['heavyCruiser',96,144,12], ['battleship',59,384,36], ['dreadnought',13,1536,60],
        ['titan',2,6144,90], ['leviathan',1,19800,120], ['photonTurrets',11.26,240,18],
        ['disruptorTurrets',9.66,960,24], ['deflectionShields',8.05,1920,48]
    ].map(([name,n,armour,shield])=>({name,n,armour,shield}));
}

test('Adding one DS to the v5 LE fleet matches all three live thresholds',()=>{
    const defense=[...v5Defense(),{name:'deathStar',n:1,armour:45000,shield:180}];
    assert.deepEqual(estimate(defense,[10.75,20,18]),[42557,21444,36395]);
});

test('Full v5 roster matches the observed BO, HB and IB thresholds and costs',()=>{
    const needs=estimate(v5Defense(),[10.75,20,18]);
    assert.deepEqual(needs,[40185,20325,30447]);
    const rows=options({needs,caps:[Infinity,Infinity,Infinity],shields:none});
    assert.deepEqual(rows.map(r=>r.cost),[401850,609750,1826820]);
    assert.deepEqual(rows.map(r=>r.best),[true,false,false]);
    assert.deepEqual(rows[1].units,[0,20325,0]);
});

test('A short stock keeps the required count but is never the best option',()=>{
    const rows=options({needs:[10,5,1],caps:[9,5,1],shields:none});
    assert.deepEqual(rows.map(r=>r.short),[true,false,false]);
    assert.deepEqual(rows.map(r=>r.best),[false,false,true]);
    assert.equal(rows[0].need,10);
    assert.ok(options({needs:[10,5,1],caps:[0,0,0],shields:none}).every(r=>r.short && !r.best));
});

test('Per-hit damage rounds to hundredths with ties to even',()=>{
    const cases=[
        [0.0525,0.05],[0.055,0.06],[0.0575,0.06],[0.065,0.06],[0.075,0.08],
        [0.102,0.10],[0.795,0.80],[1.785,1.78],[0.25*0.5,0.12]
    ];
    for (const [raw,expected] of cases) assert.equal(roundDamage(raw),expected);
    const remaining=1000-50000*roundDamage(5.25*0.01)/3/(72*1.1);
    assert.equal(remaining.toFixed(1),'989.5');
});

test('CR and CA at exactly 0.055 still require one more shot',()=>{
    for (const name of ['cruiser','carrier']) {
        const unit={name,n:1,armour:72,shield:6};
        assert.equal(estimate([unit],[6,20,18])[0],1135);
        assert.equal(estimate([unit],[5.25,20,18])[0],1361);
        assert.equal(estimate([{...unit,n:1000}],[5.25,20,18])[0],1439921);
    }
});

test('HB and IB match live CR/CA boundaries at and around 0.055',()=>{
    for(const name of ['cruiser','carrier']) {
        assert.equal(estimate([{name,n:2,armour:72,shield:6}],[5.25,21.5,18])[1],10);
        assert.equal(estimate([{name,n:1,armour:60,shield:5.4}],[5.25,17,21.6])[2],4);
    }
    for(const [n,armour,shield,hb,ib,index,expected] of [
        [19,68.4,6,20.5,18,1,178], [7,51.6,6,17.5,18,1,63],
        [3,56.4,5.8,17,18,2,22], [8,63.6,5.8,17,19.2,2,63]
    ]) {
        const defense=['cruiser','carrier'].map(name=>({name,n,armour,shield}));
        assert.equal(estimate(defense,[5.25,hb,ib])[index],expected);
    }
});

test('HB and IB per-hit rounding reproduces single-target live losses',()=>{
    for(const [raw,shots,armour,lost] of [
        [12.545,7200,72,1254],[11.555,7200,72,1156],
        [17.225,15000,15,17220],[17.175,15000,15,17180],
        [0.175,38400,384,18],[0.185,38400,384,18],
        [9,3840,384,90],[9.3,3840,384,93]
    ]) assert.equal(roundDamage(raw),lost*armour/shots);
});

test('Shared CR and CA thresholds match the live first hit for fractional and large fleets',()=>{
    for (const [n,armour,power,expected] of [
        [1,60,5.25,2269],[1.5,60,5.25,3469],[1000,72,6,2399869],[1,72,5.25,2722]
    ]) {
        const defense=['cruiser','carrier'].map(name=>({name,n,armour,shield:6}));
        assert.equal(estimate(defense,[power,20,18])[0],expected);
    }
});

test('A fully cleared light unit can set an inclusive threshold even with CR present',()=>{
    const roster=[{name:'cruiser',n:1,armour:10,shield:0},{name:'fighters',n:10,armour:2,shield:0}];
    assert.equal(estimate(roster,[10,20,18])[0],3);
});

test('Mixed defenders share fire by raw damage and absorb rounded hits',()=>{
    for(const [name,shield,n,expected] of [
        ['cruiser',5,1,279],['carrier',5.2,1,1068],
        ['cruiser',5,1000,294534],['carrier',5.2,1000,1129348]
    ]) {
        const def=[{name,n,armour:72,shield},{name:'heavyCruiser',n:1000,armour:144,shield:2*shield}];
        assert.equal(estimate(def,[5.25,20,18])[0],expected);
    }
});

test('Piercing applies to blocked damage; weight only redistributes to live groups',()=>{
    const defense = [{name:'fighters',n:1000,armour:6,shield:3}];
    assert.deepEqual(estimate(defense,[10,20,18]),[
        Math.ceil(6000/7.03),Math.ceil(6000/17.03),Math.ceil(6000/16.5)
    ]);
    const target={name:'fighters',n:10000,armour:6,shield:0};
    const heavy={name:'heavyCruiser',n:1000,armour:144,shield:12};
    assert.deepEqual(estimate([target,heavy],[10.75,20,18]),[5693,4395,5695]);
    assert.deepEqual(estimate([target,{name:'destroyer',n:1,armour:24,shield:0}],[10,20,18]),
        [6003,3002,3335]);
});

test('Fleet armour bonus applies only to ships and is not stacked',()=>{
    const ships=[{name:'fighters',n:1000,armour:10,shield:0}];
    const le={name:'leviathan',n:1,armour:10000,shield:0};
    const ds={name:'deathStar',n:1,armour:10000,shield:0};
    const base={name:'barracks',n:100,armour:10,shield:0};
    for(const [units,expected] of [[[le],2200],[[ds],2300],[[le,ds],3400]]) {
        assert.equal(estimate([...ships,base,...units],[10,20,18])[0],expected);
    }
});

test('CR/CA uses bombers only, while FT remains a required target',()=>{
    assert.deepEqual(craft.map(c=>c.code),['BO','HB','IB']);
    assert.deepEqual(craft.map(c=>c.name),['bombers','heavyBombers','ionBombers']);
    assert.deepEqual(craft.map(c=>c.price),[10,30,60]);
    assert.equal(classify({fighters:3,cruiser:1,carrier:1},{fighters:1,cruiser:0,carrier:0}),'miss');
    assert.deepEqual(estimate([{name:'carrier',n:1,armour:90,shield:30}],[10,20,18]),[851,426,10]);
});

test('Eight cumulative target levels run from CR + CA to DS',()=>{
    assert.deepEqual(levels,['carrier','heavyCruiser','battleship','fleetCarrier','dreadnought','titan','leviathan','deathStar']);
    assert.deepEqual(levels.map(level=>targetsOf(level).length),[13,14,15,16,17,18,19,20]);
    assert.deepEqual(targetsOf('deathStar'),ships);
});

test('Ships above the selected level absorb fire but need not die',()=>{
    const fleet=[{name:'cruiser',n:10,armour:72,shield:6},{name:'heavyCruiser',n:50,armour:144,shield:12}];
    const [low,high]=['carrier','heavyCruiser'].map(level=>estimateFor(fleet,[10.75,20,18],targetsOf(level)));
    assert.ok(low.every((n,i)=>n<high[i]));
    // HC shows tenths, so 0.05 left is clear. Heavier ships show hundredths.
    const one=name=>estimateFor([{name,n:1,armour:144,shield:0}],[10,20,18],targetsOf('deathStar'))[0];
    assert.equal(one('heavyCruiser'),14);
    assert.equal(one('battleship'),15);
});

test('A target shield above the attack power flags BO and HB, never IB',()=>{
    const ship=(name,shield,n=1)=>({name,n,armour:100,shield});
    const level=targetsOf('battleship');
    assert.deepEqual(shielded([ship('heavyCruiser',12)],[12,12.01,11],level),none);
    assert.deepEqual(shielded([ship('heavyCruiser',12),ship('battleship',36)],[10,40,18],level),
        [{name:'battleship',shield:36,power:10},null,null]);
    // Out of range, absent, base defenses and binary noise do not count.
    assert.deepEqual(shielded([ship('titan',90),ship('battleship',36,0),ship('photonTurrets',90),
        ship('cruiser',2*1.15)],[2.3,2.3,1],level),none);
});

test('A shielded option is never the lowest cost, but IB still can be',()=>{
    const shield={name:'titan',shield:90,power:10};
    const pick=caps=>options({needs:[10,5,40],caps,shields:[shield,shield,null]});
    assert.deepEqual(pick([Infinity,Infinity,Infinity]).map(r=>r.best),[false,false,true]);
    assert.ok(pick([99,99,39]).every(r=>!r.best));
});

test('Every recorded AEBits battle is reproduced exactly',()=>{
    const results=load().map(check);
    assert.ok(results.length>=360);
    assert.deepEqual(results.filter(r=>!r.verdict || !r.powerOk || r.rows.some(x=>!x.ok)).map(r=>r.id),[]);
});
