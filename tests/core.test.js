import test from 'node:test';
import assert from 'node:assert/strict';
import {craft,allowed,classify,cost,targets,search,trialLimit,estimate,roundDamage} from '../src/search.js';
import {load,check} from '../.claude/skills/calibrate-drop/scripts/compare.js';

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
    assert.equal(classify({heavyCruiser:100},{}),'empty');
    assert.equal(cost([20,30,40]),3500);
    assert.equal(allowed([8000,0,0],[5000,1,0]),false);
    assert.equal(allowed([8000,0,0],[Infinity,1,0]),true);
    assert.equal(allowed([1.2,0,0],[5,0,0]),false);
    assert.equal(Math.ceil(estimate([{name:'cruiser',n:1,armour:36,shield:2.2}],[5.25,17,18])[0]),12);
});

function experiment({needs=[5,3,2],caps=[10,10,10],...overrides}={}) {
    return search({before:{cruiser:1},caps,needs,update(){},
        verify: async units => ({cruiser: +((units.reduce((sum,n,i) => sum+n/needs[i],0)) < 1)}),
        ...overrides});
}
test('Singles test both sides of the threshold; every trial is unique',async()=>{
    const {rows,records} = await experiment();
    assert.deepEqual(rows.map((r,i)=>r.best.units[i]),[5,3,2]);
    assert.ok(rows.every(r=>r.bracket));
    assert.ok(records.length <= trialLimit);
    assert.equal(new Set(records.map(r=>String(r.units))).size,records.length);
    assert.equal(rows.length,3);
    assert.ok(records.every(r => r.units.filter(Boolean).length === 1));
});
test('No targets or insufficient stock',async()=>{
    assert.equal((await experiment({before:{}})).records.length,0);
    assert.equal((await experiment({caps:[0,0,0]})).records.length,0);
    const {records,rows}=await experiment({caps:[1,0,0]});
    assert.equal(records.length,1);
    assert.ok(rows.slice(1).every(row=>row.status==='unavailable'));
    assert.equal(rows[0].best,undefined);
});
test('Stop on stale or invalid result', async()=>{
    await assert.rejects(experiment({verify:()=>({})}),/unknown/);
    let calls=0;
    await assert.rejects(experiment({verify(){calls++;throw Error('canceled')}}),/canceled/);
    assert.equal(calls,1);
});
test('Reject mixed, empty and over-cap fleets before verification', async()=>{
    const caps=[20,0,1];
    assert.equal(allowed([1,1,0],caps),false);
    assert.equal(allowed([0,0,0],caps),false);
    const {rows,records}=await experiment({needs:[15,10,8],caps});
    assert.ok(records.every(r=>allowed(r.units,caps)));
    assert.equal(rows[0].best.cost,150);
    assert.ok(rows.filter(r=>r.best).length===1);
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

test('Full v5 roster matches the observed BO, HB and IB thresholds in exactly six trials',async()=>{
    const needs=estimate(v5Defense(),[10.75,20,18]);
    assert.deepEqual(needs,[40185,20325,30447]);
    const before={cruiser:704,carrier:317,fighters:22826};
    const verify=([bo,hb,ib])=>({
        cruiser:bo && bo<40185 ? 0.1 : 0,carrier:0,
        fighters:(hb && hb<20325 || ib && ib<30447) ? 1 : 0
    });
    const {rows,records}=await experiment({needs,before,verify,caps:[Infinity,Infinity,Infinity]});
    assert.deepEqual(records.map(r=>r.units),[
        [40185,0,0],[40184,0,0],[0,20325,0],[0,20324,0],[0,0,30447],[0,0,30446]
    ]);
    assert.ok(rows.every(row=>row.bracket && row.next===0));
    assert.deepEqual(rows.map(row=>row.best.cost),[401850,609750,1826820]);
    const limited=await experiment({needs,before,verify,caps:[84378,0,0]});
    assert.deepEqual(limited.records.map(r=>r.units[0]),[40185,40184]);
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

test('Shared CR and CA thresholds match the live first hit for fractional and large fleets',async()=>{
    for (const [n,armour,power,expected] of [
        [1,60,5.25,2269],[1.5,60,5.25,3469],[1000,72,6,2399869],[1,72,5.25,2722]
    ]) {
        const defense=['cruiser','carrier'].map(name=>({name,n,armour,shield:6}));
        const needs=estimate(defense,[power,20,18]);
        assert.equal(needs[0],expected);
        const {records,rows}=await experiment({needs,caps:[Infinity,0,0],before:{cruiser:n,carrier:n},
            verify:([bo])=>({cruiser:bo<expected?0.1:0,carrier:bo<expected?0.1:0})});
        assert.deepEqual(records.map(r=>r.units[0]),[expected,expected-1]);
        assert.ok(rows[0].bracket);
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

test('A prediction off by one goes straight up after a miss',async()=>{
    for (const threshold of [9,11]) {
        const {rows,records}=await experiment({needs:[10,3,4],caps:[30,0,0],
            verify:([bo])=>({cruiser:bo>=threshold?0:0.1})});
        assert.deepEqual(records.map(r=>r.units[0]),threshold===9?[10,9,8]:[10,11]);
        assert.equal(rows[0].best.units[0],threshold);
        assert.ok(rows[0].bracket);
    }
});

test('Refinement resumes only the selected craft without repeating the pair',async()=>{
    const options={needs:[160,10,12],caps:[200,30,40],
        verify:([bo,hb,ib])=>({cruiser:bo>=35 || hb>=10 || ib>=12 ? 0 : 1})};
    const first=await experiment({...options,limit:6});
    const prior=structuredClone(first.rows.slice(1));
    assert.equal(first.rows[0].bracket,false);
    const next=await experiment({...options,previous:first.rows,focus:0});
    assert.deepEqual(next.rows.slice(1),prior);
    assert.equal(next.rows[0].best.units[0],35);
    assert.ok(next.rows[0].bracket);
    const all=first.records.concat(next.records);
    assert.equal(new Set(all.map(r=>r.units.join())).size,all.length);
    assert.ok(next.records.every(r=>r.units[0]>0));
});

test('A cap below the estimate is honoured and zero is never sent',async()=>{
    const {rows,records}=await experiment({needs:[8,8,8],caps:[1,0,4],
        verify:([bo])=>({cruiser:bo===1?0:0.1})});
    assert.deepEqual(records.map(r=>r.units),[[1,0,0],[0,0,4]]);
    assert.equal(rows[0].bracket,true);
    assert.equal(rows[2].best,undefined);
    assert.equal(rows[2].next,0);
});

test('Each craft independently converges from an under- or over-estimate',async()=>{
    for(const [i,n] of [80,35,42].entries()) {
        const caps=[0,0,0];
        caps[i]=200;
        const {rows,records}=await experiment({caps,needs:[25,160,35],
            verify:v=>({cruiser:v[i]>=n?0:0.5})});
        assert.equal(rows[i].best.units[i],n);
        assert.equal(rows[i].bracket,true);
        assert.equal(new Set(records.map(r=>r.units.join())).size,records.length);
    }
});

test('CR/CA uses bombers only, while FT remains a required target',()=>{
    assert.deepEqual(craft.map(c=>c.code),['BO','HB','IB']);
    assert.deepEqual(craft.map(c=>c.name),['bombers','heavyBombers','ionBombers']);
    assert.deepEqual(craft.map(c=>c.price),[10,30,60]);
    assert.equal(classify({fighters:3,cruiser:1,carrier:1},{fighters:1,cruiser:0,carrier:0}),'miss');
    assert.equal(allowed([1,0,0,0],[1,0,0,0]),false);
    assert.deepEqual(estimate([{name:'carrier',n:1,armour:90,shield:30}],[10,20,18]),[851,426,10]);
});

test('Every recorded AEBits battle is reproduced exactly',()=>{
    const results=load().map(check);
    assert.ok(results.length>=240);
    assert.deepEqual(results.filter(r=>!r.verdict || !r.powerOk || r.rows.some(x=>!x.ok)).map(r=>r.id),[]);
});
