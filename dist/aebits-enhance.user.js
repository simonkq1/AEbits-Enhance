// ==UserScript==
// @name         AEBits Enhance
// @name:en      AEBits Enhance
// @namespace    simonkq1.aebits
// @version      0.3.0
// @description AEBits 增强工具，计算 BO、HB、IB 单一舰种清除 CR、CA 至 DS 各等级目标的方案。
// @description:en  Calculate single-unit BO, HB or IB drops for targets from Cruiser and Carrier up to Death Star.
// @author       simonkq1
// @license      MIT
// @downloadURL  https://raw.githubusercontent.com/simonkq1/AEbits-Enhance/master/dist/aebits-enhance.user.js
// @updateURL    https://raw.githubusercontent.com/simonkq1/AEbits-Enhance/master/dist/aebits-enhance.user.js
// @match        https://aebits.win/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(() => {
'use strict';

// AEBits v5 game tables. Keep DOM identifiers independent of translated unit names.
const ships = [
    'fighters', 'bombers', 'heavyBombers', 'ionBombers', 'corvette', 'recycler',
    'destroyer', 'frigate', 'ionFrigate', 'scoutShip', 'outpostShip', 'cruiser',
    'carrier', 'heavyCruiser', 'battleship', 'fleetCarrier', 'dreadnought', 'titan',
    'leviathan', 'deathStar'
];
// Each level clears its ship and everything listed before it. CR and CA share one.
const levels = ships.slice(12);
const targetsOf = level => ships.slice(0, ships.indexOf(level) + 1);
// Base [armour, shield]. The page's own cells can be stale or may or may not
// include the fleet bonus, depending on the order of edits. Never read those.
const units = {
    fighters:[2,0], bombers:[2,0], heavyBombers:[5,0], ionBombers:[5,1], corvette:[5,0],
    recycler:[2,0], destroyer:[8,0], frigate:[12,0], ionFrigate:[12,1], scoutShip:[2,0],
    outpostShip:[4,0], cruiser:[24,2], carrier:[24,2], heavyCruiser:[48,4], battleship:[128,12],
    fleetCarrier:[96,10], dreadnought:[512,20], titan:[2048,30], leviathan:[6600,40], deathStar:[15000,60],
    barracks:[4,0], laserTurrets:[8,0], missileTurrets:[16,0], plasmaTurrets:[24,0], ionTurrets:[40,2],
    photonTurrets:[80,6], disruptorTurrets:[320,8], deflectionShields:[640,16],
    planetaryShield:[2000,20], planetaryRing:[1000,12]
};
// Drop + attackers are independent of the full defending fleet and restore data.
const craft = [
    {name:'bombers',      code:'BO', price:10, power:5,  pierce:0.01, tech:{missiles:1}},
    {name:'heavyBombers', code:'HB', price:30, power:10, pierce:0.01, tech:{plasma:14}},
    {name:'ionBombers',   code:'IB', price:60, power:12, pierce:0.50, tech:{ion:10, shielding:10}}
];
const cost = units => units.reduce((sum, n, i) => sum + n * craft[i].price, 0);
// `before` holds the selected targets only.
function classify(before, after) {
    const active = Object.keys(before).filter(name => before[name] > 0);
    if (!active.length) return 'empty';
    if (active.some(name => !Number.isFinite(after[name]) || after[name] < 0)) return 'unknown';
    return active.some(name => after[name] > 0) ? 'miss' : 'clear';
}

// Round to hundredths, with exact ties going to even. The tolerance only absorbs
// binary noise around a tie; it must not round the value a second time.
function roundDamage(raw) {
    const scaled = raw * 100;
    const lower = Math.floor(scaled);
    const tie = Math.abs(scaled - lower - 0.5) < 1e-7;
    return (tie ? lower + lower % 2 : Math.round(scaled)) / 100;
}

function unitStats(name, n, {armour,shielding,defense = 0}) {
    const [a,s] = units[name];
    return {name, n, shield:s*(1+0.05*shielding),
        armour:roundDamage(a*(1+0.05*armour)*(ships.includes(name) ? 1 : 1+0.01*defense))};
}
function attackPower({power,tech}, level) {
    const weapon = Object.keys(tech)[0];
    return roundDamage(power*(1+0.05*Math.max(level(weapon),tech[weapon]))
        *(1+0.05*level('commandCenters')+0.01*level('tactical')));
}

// Replay AEBits' first hit. Fire is shared by raw damage ** 0.85; an exhausted
// group stops absorbing and the rest is shared again. Shots and survivors are
// kept to hundredths, with the cost of an exhausted group rounded up.
function firstHit(defense, power, i, count) {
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

function estimate(defense, power, targets) {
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
function shielded(defense, power, targets) {
    return power.map((p,i) => craft[i].pierce >= 0.5 ? null : defense
        .filter(d => targets.includes(d.name) && d.n > 0 && roundDamage(d.shield) > p)
        .map(d => ({name:d.name, shield:roundDamage(d.shield), power:p}))
        .sort((a,b) => b.shield-a.shield)[0] ?? null);
}

// One single-unit option per craft. A short stock still shows what is needed,
// and a shielded option stays usable; neither counts as the lowest cost.
function options({needs,caps,shields}) {
    const rows = needs.map((need,i) => {
        const units = craft.map((_,j) => i === j ? need : 0);
        return {units, need, cost:cost(units), short:need > caps[i], shield:shields[i]};
    });
    const usable = row => !row.short && !row.shield;
    const best = Math.min(...rows.filter(usable).map(row => row.cost));
    return rows.map(row => ({...row, best:usable(row) && row.cost === best}));
}

const defenses = ['barracks','laserTurrets','missileTurrets','plasmaTurrets','ionTurrets',
    'photonTurrets','disruptorTurrets','deflectionShields','planetaryShield','planetaryRing'];
const techs = ['armour','laser','missiles','plasma','shielding','ion','photon','disruptor',
    'commandCenters','tactical'];
const attackId = name => 'attacker-' + name + '-quantity';
const defendId = name => 'defender-' + name + '-quantity';
const defenderUnits = [...ships,...defenses];
const statIds = [...techs.map(attackId),...techs.map(defendId),defendId('defense')];
const fleetIds = [...ships.map(attackId),...defenderUnits.map(defendId)];
const fieldIds = [...fleetIds,...statIds,'base-economy','base-income','base-count',
    'defender-hoursSinceLastPillage','repair-fleet','battle-until-won'];
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
function requireState(ok,code = 'layout') {
    if (!ok) throw new Error(code);
}

function version5(doc) {
    return [...doc.querySelectorAll('button')].some(button =>
        /^(Game Version|游戏版本)\s*[:：]\s*5$/i.test(button.textContent.trim()));
}

function fields(doc) {
    const entries = fieldIds.map(id => [id,doc.getElementById(id)]);
    // Both levels on the current site use id="attacker-level".
    const levels = doc.querySelectorAll('[id="attacker-level"],[id="defender-level"]');
    requireState(levels.length === 2 && entries.every(([,el]) => el?.tagName === 'INPUT'));
    return Object.fromEntries([...entries,['levelA',levels[0]],['levelD',levels[1]]]);
}

function snapshot(doc) {
    const state = {};
    for (const [id,el] of Object.entries(fields(doc))) {
        requireState(!el.validity.badInput && (el.type === 'checkbox' || Number.isFinite(+el.value)), 'input');
        state[id] = el.type === 'checkbox' ? el.checked : el.value;
    }
    for (const id of fleetIds) requireState(+state[id] >= 0,'input');
    return state;
}

function sameState(a,b) {
    return Object.keys(a).every(id => a[id] === b[id]);
}

function candidate(base,units) {
    const state = {...base,'battle-until-won':false, 'repair-fleet':false};
    for (const name of ships) state[attackId(name)] = '0';
    const index = units.findIndex(n => n > 0);
    const {name,tech} = craft[index];
    state[attackId(name)] = String(units[index]);
    for (const [field,value] of Object.entries(tech)) {
        const id = attackId(field);
        if (+state[id] < value) state[id] = String(value);
    }
    return state;
}

// Use the site's public input controls. A single synchronous edit batch lets the
// calculator debounce changes. Keep the tech values last to restore prior minima.
function fill(doc,state,attackOnly = false) {
    const controls = fields(doc);
    for (const [id,input] of Object.entries(controls)) {
        if (attackOnly && !id.startsWith('attacker-') &&
            !['levelA','battle-until-won','repair-fleet'].includes(id)) continue;
        if (input.type === 'checkbox') {
            if (input.checked !== state[id]) input.click();
        } else if (input.value !== state[id]) {
            input.value = state[id];
            for (const type of ['input','change']) {
                input.dispatchEvent(new doc.defaultView.Event(type,{bubbles:true}));
            }
        }
    }
}

function cell(doc,id,index) {
    const el = doc.getElementById(id)?.closest('tr')?.cells[index];
    requireState(el);
    return el;
}
function decimal(value) {
    const text = value.trim().replaceAll(',', '');
    return /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN;
}
function remaining(td) {
    // The nested "Lost" span is a delta. Only read the direct remaining count.
    const label = td.querySelector('span') || td;
    if (label.classList.contains('sr-only')) return NaN;
    return decimal([...label.childNodes].filter(n => n.nodeType === 3)
        .map(n => n.nodeValue).join(''));
}
function loading(td) {
    return Boolean(td.querySelector('.sr-only,[role="status"],[aria-busy="true"]'))
        || /Loading|加载中|載入中/.test(td.textContent);
}
function problem(doc) {
    const message = doc.querySelector('[role="alert"]')?.textContent || '';
    if (/429|too many requests|rate limit|请求过多/i.test(message)) throw new Error('rate');
    if (doc.querySelector('#challenge-running, #challenge-stage') ||
        /captcha|验证码|verify you are human/i.test(message)) throw new Error('captcha');
    if ([...doc.querySelectorAll('iframe[src*="challenges.cloudflare.com"]')].some(frame =>
        frame.getBoundingClientRect().height > 40 && frame.getBoundingClientRect().width > 150 &&
        doc.defaultView.getComputedStyle(frame).visibility !== 'hidden')) throw new Error('captcha');
}

function battleData(base,limited,targets) {
    const before = Object.fromEntries(targets.map(name => [name,+base[defendId(name)]]));
    requireState(classify(before,{}) !== 'empty','empty');
    const defense = defenderUnits.filter(name => +base[defendId(name)] > 0).map(name =>
        unitStats(name,+base[defendId(name)],{armour:+base[defendId('armour')],
            shielding:+base[defendId('shielding')],defense:+base[defendId('defense')]}));
    const power = craft.map(unit => attackPower(unit,name => +base[attackId(name)]));
    const caps = craft.map(({name}) => limited ? Math.floor(+base[attackId(name)]) : Infinity);
    requireState(caps.some(n => n >= 1),'stock');
    return {before, caps, needs:estimate(defense,power,targets), shields:shielded(defense,power,targets)};
}

async function simulate(doc,expected,targets,guard,attackOnly = false) {
    const first = targets.find(name => +expected[defendId(name)] > 0);
    const result = () => cell(doc,defendId(first),2);
    let busy = false;
    const observe = () => { if (loading(result())) busy = true; };
    const observer = new MutationObserver(() => { if (doc.documentElement?.isConnected && doc.getElementById(defendId(first))) observe(); });
    observer.observe(result(),{subtree:true,childList:true,characterData:true});
    try {
        guard();
        problem(doc);
        requireState(version5(doc),'version');
        requireState(!loading(result()),'busy');
        const unchanged = sameState(expected,snapshot(doc));
        if (!unchanged) fill(doc,expected,attackOnly);
        const deadline = Date.now()+12000;
        while (Date.now()<deadline) {
            await sleep(70);
            guard();
            problem(doc);
            observe();
            if (!(busy || (unchanged && attackOnly)) || loading(result())) continue;
            requireState(version5(doc),'version');
            requireState(sameState(expected,snapshot(doc)),'mismatch');
            const after = {};
            for (const name of targets) {
                if (+expected[defendId(name)] <= 0) continue;
                const n = remaining(cell(doc,defendId(name),2));
                requireState(Number.isFinite(n) && n <= Math.ceil(+expected[defendId(name)]),'unknown');
                after[name] = n;
            }
            return after;
        }
        throw new Error('timeout');
    } finally { observer.disconnect(); }
}

const messages = {
    layout:['Calculator controls changed.','计算器栏位已变更。'],
    input:['Check fleet quantities.','请检查舰队数量。'],
    empty:['No targets to clear.','没有需要清除的目标。'],
    stock:['No BO, HB or IB available.','现有舰队中没有可用的 BO、HB 或 IB。'],
    short:['Current fleet cannot clear all targets.','现有舰队数量不足以清除全部目标。'],
    version:['Select game version 5.','请切换到游戏版本 5。'],
    timeout:['Calculator timed out.','计算器响应超时。'],
    unknown:['Incomplete result. Check the calculator.','战果不完整，请检查计算器。'],
    failed:['The estimated drop did not clear all targets. Restore your fleet and check the inputs.','公式预估未达标，仍有目标存活。请还原舰队并检查输入。'],
    changed:['Inputs changed. Search again.','输入已变更，请重新搜索。'],
    mismatch:['Calculator settings differ from the expected values.','计算器设置与预期不一致。'],
    captcha:['Human verification required.','需要人机验证。'],
    rate:['Request limit reached.','请求受限。'],
    busy:['Wait for the current calculation.','请等待当前试算完成。'],
    stale:['Report not refreshed. Check the calculator.','战报未更新，请检查计算器。']
};

const codes = {cruiser:'CR', carrier:'CA', heavyCruiser:'HC', battleship:'BS', fleetCarrier:'FC',
    dreadnought:'DN', titan:'TI', leviathan:'LE', deathStar:'DS'};

function nativeDrop(doc) {
    return [...doc.querySelectorAll('button')].find(button => button.textContent.trim() === 'Drop'
        || button.querySelector('[data-icon="jet-fighter"]') && /投放/.test(button.textContent));
}

function mountDrop(anchor) {
    const zh = document.documentElement.lang.startsWith('zh') || location.pathname.startsWith('/zh/');
    const t = (en,cn) => zh ? cn : en;
    const msg = key => (messages[key] || messages.layout)[Number(zh)];
    const host = document.createElement('div');
    host.id = 'aebits-enhance-drop';
    const root = host.attachShadow({mode:'open'});
    root.innerHTML = `
    <style>
        :host{display:block;margin:10px 0;text-align:left;font:14px/1.5 system-ui,sans-serif;color:#e6effa}
        *{box-sizing:border-box} [hidden]{display:none!important}
        button{cursor:pointer;color:#e3f2ff;background:#234561;border:1px solid #487195;border-radius:6px;
            font:inherit;font-weight:600;padding:5px 11px;white-space:nowrap}
        button:hover:enabled{background:#346188} button:disabled{opacity:.5;cursor:default}
        button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #ffc068;outline-offset:3px}
        #toggle{background:#132f4a;border-color:#407399}
        #toggle b{color:#6ee4d1;margin-right:8px}
        section{background:#102337;border-radius:8px;border:1px solid #33526e;padding:12px;margin-top:6px}
        .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
        #go{background:#76e1c6;color:#072a31;border-color:#76e1c6}
        #go:hover{background:#a1f4e0} select{color:#e3f2ff;background:#234561;border:1px solid #487195;
            border-radius:6px;font:inherit;padding:4px 6px} input{accent-color:#76e1c6;vertical-align:middle}
        label{cursor:pointer} label:last-of-type{margin-right:auto} #info{color:#bed4e8;margin:9px 0;overflow-wrap:anywhere}
        #results{overflow:auto} table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
        td,th{padding:6px 5px;border-top:1px solid #29435e;text-align:right}
        td:first-child,th:first-child{text-align:left} th{color:#aac3dc;font-weight:500}
        .best{color:#74eed5;background:#123b41} td button{padding:3px 7px;margin:2px}
        small{color:#a3bed7;display:block;margin-top:8px} .warn{color:#ffb86b} td small{color:inherit;margin:0}
    </style>
    <button type="button" id="toggle" aria-expanded="false"><b>Drop +</b></button>
    <section hidden>
        <div class="row">
            <label>${t('Targets','目标')} <select id="level">${levels.map(name => `<option value="${name}">${
                name === 'carrier' ? 'CR + CA' : codes[name]} ${t('and below','及以下')}</option>`).join('')}</select></label>
            <label><input id="limit" type="checkbox"> ${t('Limit to current fleet','限制使用现有舰队')}</label>
            <button type="button" id="go">${t('Search','搜索')}</button>
            <button type="button" id="restore" hidden>${t('Restore fleet','还原搜索前舰队')}</button>
        </div>
        <div id="info" role="status" aria-live="polite"></div>
        <div id="results"></div>
        <small>${t('First hit only · Calculated locally. Apply checks the result on this page.','仅限第一击 · 本机计算，套用时会在本页核对战果。')}</small>
    </section>`;
    const $ = selector => root.querySelector(selector);
    const toggle = $('#toggle'), panel = $('section'), limit = $('#limit'), level = $('#level');
    const go = $('#go'), restore = $('#restore'), info = $('#info');
    const results = $('#results');
    const toolbar = anchor.parentElement.parentElement;
    toolbar.after(host);
    const format = n => n.toLocaleString('en-US');
    let batch, disposed = false, applying = false;
    info.textContent = t('Compare single-unit drops: BO, HB or IB.','分别计算 BO、HB、IB 的单一舰种方案。');
    toggle.onclick = () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded',String(!panel.hidden));
    };
    function buttons() {
        go.disabled = applying;
        restore.hidden = !batch?.applied;
        restore.disabled = applying;
        limit.disabled = level.disabled = applying;
    }
    function invalidate(code) {
        if (batch) batch.invalid = true;
        results.replaceChildren();
        info.textContent = msg(code);
        buttons();
    }
    function render() {
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();
        for (const title of [t('Drop','方案'),t('Count','数量'),t('Cost','造价'),t('Result','战果'),'']) {
            const th = document.createElement('th');
            th.textContent = title;
            header.append(th);
        }
        const body = table.createTBody();
        batch.rows.forEach((row,i) => {
            const tr = body.insertRow();
            for (const text of [craft[i].code,format(row.need),format(row.cost),
                row.short ? t('Not enough ships','兵力不足') : row.shield ? t('Not recommended','不推荐')
                    : row.best ? t('Lowest estimated cost','预估最低价')
                    : t('Estimated clear','预估可清除')]) tr.insertCell().textContent = text;
            if (row.shield) {
                const {name,shield,power} = row.shield;
                const reason = document.createElement('small');
                reason.textContent = codes[name] + t(' shield ',' 护盾 ') + shield + ' > ' + t('power ','攻击力 ') + power;
                tr.cells[3].className = 'warn';
                tr.cells[3].append(reason);
            }
            const action = tr.insertCell();
            if (row.best) tr.className = 'best';
            if (row.short) return;
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = t('Apply','套用');
            button.disabled = applying;
            button.onclick = () => apply(row.units);
            action.append(button);
        });
        results.replaceChildren(table);
    }
    function checkCurrent() {
        if (!batch || batch.invalid || disposed || applying) return;
        try {
            if (!version5(document) || !sameState(batch.current,snapshot(document))) invalidate('changed');
        } catch { invalidate('layout'); }
    }
    limit.onchange = level.onchange = () => invalidate('changed');
    // Invalidate synchronously when a user edits, even if the value changes back before the next poll.
    const onEdit = event => {
        if (!applying && batch && !batch.invalid && event.target.matches?.('input[id]') &&
            (fieldIds.includes(event.target.id) || ['attacker-level','defender-level'].includes(event.target.id))) {
            invalidate('changed');
        }
    };
    document.addEventListener('input',onEdit,true);
    const timer = setInterval(checkCurrent,400);

    go.onclick = () => {
        if (applying) return;
        try {
            checkCurrent();
            requireState(version5(document),'version');
            requireState(!loading(cell(document,attackId('fighters'),2)),'busy');
            const base = snapshot(document);
            const targets = targetsOf(level.value);
            const data = battleData(base,limit.checked,targets);
            if (batch?.applied && !confirm(t('Use current fleet for a new search and replace the restore point?',
                '以当前舰队开始新搜索并替换原还原点？'))) return;
            batch = {base, targets, current:base, before:data.before, rows:options(data)};
            buttons();
            render();
            info.textContent = batch.rows.some(row => !row.short) ? t('Calculated locally.','本机计算完成。') : msg('short');
        } catch (error) { invalidate(error.message); }
    };

    async function apply(units) {
        checkCurrent();
        if (!batch || batch.invalid || applying) return;
        applying = true;
        buttons();
        render();
        info.textContent = t('Applying…','正在套用…');
        const state = candidate(batch.base,units);
        try {
            requireState(!loading(cell(document,attackId('fighters'),2)),'busy');
            batch.applied = true;
            const after = await simulate(document,state,batch.targets,() => requireState(!disposed),true);
            batch.current = snapshot(document);
            requireState(classify(batch.before,after) === 'clear','failed');
            info.textContent = t('Applied · All targets cleared on first hit.','已套用 · 第一击已清除全部目标。');
        } catch (err) {
            invalidate(err.message);
        } finally {
            applying = false;
            buttons();
            if (!batch.invalid) render();
        }
    }
    restore.onclick = async () => {
        if (!batch?.applied || applying) return;
        try {
            const current = snapshot(document);
            const original = batch.base;
            if (!sameState(batch.current,current) && !confirm(t('Restore the original attack fleet, technology and battle options over your edits?',
                '还原将覆盖手动修改的攻方舰队、科技和战斗选项，继续？'))) return;
            applying = true;
            buttons();
            fill(document,original,true);
            await sleep(250);
            const deadline = Date.now()+12000;
            while (!disposed && loading(cell(document,attackId('fighters'),2)) && Date.now()<deadline) await sleep(120);
            const actual = snapshot(document);
            requireState(ships.every(name => actual[attackId(name)] === original[attackId(name)])
                && techs.every(name => actual[attackId(name)] === original[attackId(name)])
                && actual.levelA === original.levelA
                && actual['battle-until-won'] === original['battle-until-won']
                && actual['repair-fleet'] === original['repair-fleet'],'mismatch');
            batch.applied = false;
            batch.current = original;
            info.textContent = loading(cell(document,attackId('fighters'),2)) ? msg('stale') :
                t('Search-start fleet restored.','已还原搜索前舰队。');
        } catch (e) { invalidate(e.message); }
        finally { applying = false; buttons(); checkCurrent(); }
    };
    return {host, dispose() {
        disposed = true;
        clearInterval(timer);
        document.removeEventListener('input',onEdit,true);
        host.remove();
    }};
}

// Site entry point. Each feature chooses its own DOM anchor; navigation within
// AEBits may replace the view without ever dispatching a new load event.
function startSite(features) {
    const active = new Map();
    let queued = false;
    function sync() {
        queued = false;
        for (const feature of features) {
            const previous = active.get(feature);
            const anchor = feature.find(document);
            const locale = document.documentElement.lang;
            if (previous && previous.anchor === anchor && previous.host.isConnected &&
                previous.locale === locale) continue;
            previous?.dispose();
            active.delete(feature);
            if (anchor) active.set(feature,{anchor,locale,...feature.mount(anchor)});
        }
    }
    const observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        queueMicrotask(sync);
    });
    const start = () => {
        observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['lang']});
        sync();
    };
    window.addEventListener('pagehide',() => {
        observer.disconnect();
        for (const view of active.values()) view.dispose();
        active.clear();
    });
    window.addEventListener('pageshow',start);
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded',start,{once:true});
}

if (window.top === window && location.hostname === 'aebits.win' && !window.__aebitsEnhance) {
    window.__aebitsEnhance = true;
    startSite([{
        find: doc => doc.getElementById(attackId('fighters')) && doc.getElementById(defendId('carrier'))
            && doc.getElementById('battle-until-won') && nativeDrop(doc),
        mount: mountDrop
    }]);
}
})();
