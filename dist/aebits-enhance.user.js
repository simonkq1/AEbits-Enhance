// ==UserScript==
// @name         AEBits Enhance
// @namespace    simonkq1.aebits
// @version      0.1.1
// @description  AEBits 增强工具，分别验证 BO、HB、IB 单一舰种清除 CR、CA 及以下舰种的方案。
// @description:en Verify single-unit BO, HB or IB drops through Cruiser and Carrier.
// @author       simonkq1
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
const targets = ships.slice(0, 13);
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
    {name:'bombers',      code:'BO', price:10, power:5,  tech:{missiles:1}},
    {name:'heavyBombers', code:'HB', price:30, power:10, tech:{plasma:14}},
    {name:'ionBombers',   code:'IB', price:60, power:12, tech:{ion:10, shielding:10}}
];
const cost = units => units.reduce((sum, n, i) => sum + n * craft[i].price, 0);
const allowed = (units, caps) => units.length === craft.length && units.filter(n => n > 0).length === 1
    && units.every((n,i) => Number.isSafeInteger(n) && n >= 0 && n <= caps[i])
    && Number.isSafeInteger(cost(units));

function classify(before, after) {
    const active = targets.filter(name => before[name] > 0);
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

function estimate(defense, power) {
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

const trialLimit = 14;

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

async function search({before, caps, needs, verify, update, limit = trialLimit, previous, focus}) {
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

function battleData(base,limited) {
    const before = Object.fromEntries(targets.map(name => [name,+base[defendId(name)]]));
    requireState(classify(before,{}) !== 'empty','empty');
    const defense = defenderUnits.filter(name => +base[defendId(name)] > 0).map(name =>
        unitStats(name,+base[defendId(name)],{armour:+base[defendId('armour')],
            shielding:+base[defendId('shielding')],defense:+base[defendId('defense')]}));
    const power = craft.map(unit => attackPower(unit,name => +base[attackId(name)]));
    const caps = craft.map(({name}) => limited ? Math.floor(+base[attackId(name)]) : Infinity);
    requireState(caps.some(n => n >= 1),'stock');
    return {before, caps, needs:estimate(defense,power)};
}

async function readyWindow(win,guard) {
    const deadline = Date.now()+18000;
    while (Date.now()<deadline) {
        guard();
        requireState(!win.closed,'closed');
        const doc = win.document;
        problem(doc);
        if (doc.readyState === 'complete' && doc.getElementById('battle-until-won')
            && !loading(cell(doc,attackId('fighters'),2)) && nativeDrop(doc)) {
            await sleep(300);
            guard();
            requireState(version5(doc),'version');
            snapshot(doc);
            return doc;
        }
        await sleep(100);
    }
    throw new Error('timeout');
}

async function simulate(doc,expected,guard,attackOnly = false) {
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
                requireState(Number.isFinite(n) && n <= +expected[defendId(name)],'unknown');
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
    version:['Select game version 5.','请切换到游戏版本 5。'],
    blocked:['Allow the verification tab, then try again.','请允许打开验证分页后重试。'],
    closed:['Verification tab closed.','验证分页已关闭。'],
    timeout:['Verification timed out.','验证超时。'],
    unknown:['Incomplete result. No ranking for this trial.','战果不完整，本次试算不参与排名。'],
    changed:['Inputs changed. Search again.','输入已变更，请重新搜索。'],
    mismatch:['Trial settings differ from the original.','试算条件与原始输入不一致。'],
    captcha:['Human verification required. Search stopped.','需要人机验证，已停止搜索。'],
    rate:['Request limit reached. Search stopped.','请求受限，已停止搜索。'],
    busy:['Wait for the current calculation.','请等待当前试算完成。'],
    canceled:['Search canceled.','已取消搜索。'],
    unavailable:['Unavailable','不可用'],
    pending:['Unverified','未验证'],
    miss:['Not cleared','未清除'],
    clear:['Cleared','已清除'],
    stale:['Report not refreshed. Check the calculator.','战报未更新，请检查计算器。']
};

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
        button:focus-visible,input:focus-visible{outline:2px solid #ffc068;outline-offset:3px}
        #toggle{background:#132f4a;border-color:#407399}
        #toggle b{color:#6ee4d1;margin-right:8px}
        section{background:#102337;border-radius:8px;border:1px solid #33526e;padding:12px;margin-top:6px}
        .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
        #go{background:#76e1c6;color:#072a31;border-color:#76e1c6}
        #go:hover{background:#a1f4e0} input{accent-color:#76e1c6;vertical-align:middle}
        label{margin-right:auto;cursor:pointer} #info{color:#bed4e8;margin:9px 0;overflow-wrap:anywhere}
        #results{overflow:auto} table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
        td,th{padding:6px 5px;border-top:1px solid #29435e;text-align:right}
        td:first-child,th:first-child{text-align:left} th{color:#aac3dc;font-weight:500}
        .best{color:#74eed5;background:#123b41} td button{padding:3px 7px;margin:2px}
        small{color:#a3bed7;display:block;margin-top:8px}
    </style>
    <button type="button" id="toggle" aria-expanded="false"><b>Drop +</b> CR + CA ${t('and below','（含以下）')}</button>
    <section hidden>
        <div class="row">
            <label><input id="limit" type="checkbox"> ${t('Limit to current fleet','限制使用现有舰队')}</label>
            <button type="button" id="go">${t('Search','搜索')}</button>
            <button type="button" id="cancel" hidden>${t('Cancel','取消')}</button>
            <button type="button" id="restore" hidden>${t('Restore fleet','还原搜索前舰队')}</button>
        </div>
        <div id="info" role="status" aria-live="polite"></div>
        <div id="results"></div>
        <small>${t('First hit only · Check the estimate and one fewer in a separate tab.','仅限第一击 · 在独立分页验证预估数量和少一艘的结果。')}</small>
    </section>`;
    const $ = selector => root.querySelector(selector);
    const toggle = $('#toggle'), panel = $('section'), limit = $('#limit');
    const go = $('#go'), cancel = $('#cancel'), restore = $('#restore'), info = $('#info');
    const results = $('#results');
    const toolbar = anchor.parentElement.parentElement;
    toolbar.after(host);
    const format = n => n.toLocaleString('en-US');
    let batch, work, disposed = false, applying = false;
    info.textContent = t('Compare single-unit drops: BO, HB or IB.','分别计算 BO、HB、IB 的单一舰种方案。');
    toggle.onclick = () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded',String(!panel.hidden));
    };
    function buttons() {
        go.disabled = applying || !!work;
        cancel.hidden = !work;
        restore.hidden = !batch?.applied;
        restore.disabled = applying || !!work;
        limit.disabled = applying;
    }
    function closeTrial(job) {
        if (job?.win && !job.win.closed) job.win.close();
        if (work === job) work = null;
    }
    function invalidate(code) {
        if (work) closeTrial(work);
        if (batch) batch.invalid = true;
        results.replaceChildren();
        info.textContent = msg(code);
        buttons();
    }
    function render(rows,count,active) {
        const best = Math.min(...rows.map(row => row.best?.cost ?? Infinity));
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();
        for (const title of [t('Drop','方案'),t('Local','本机预估'),t('Count','数量'),t('Cost','造价'),t('Result','战果'),'']) {
            const th = document.createElement('th');
            th.textContent = title;
            header.append(th);
        }
        const body = table.createTBody();
        rows.forEach((row,i) => {
            const tr = body.insertRow();
            const v = row.best?.units || row.current || row.last;
            tr.insertCell().textContent = craft[i].code;
            tr.insertCell().textContent = format(row.estimate);
            tr.insertCell().textContent = v ? format(v[i]) : '—';
            tr.insertCell().textContent = v ? format(cost(v)) : '—';
            const status = tr.insertCell();
            status.textContent = i === active && !row.best ? t('Testing…','验证中…') : msg(row.status);

            const action = tr.insertCell();
            if (row.best) {
                if (row.best.cost === best) {
                    tr.className = 'best';
                    status.textContent = t('Best verified','已验证最低价');
                }
                const detail = document.createElement('small');
                detail.textContent = row.bracket
                    ? t('Threshold verified','已验证临界值')
                    : t('Range: ','范围：') + format(row.low+1) + '–' + format(v[i]);
                status.append(detail);
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = t('Apply','套用');
                button.disabled = !!work || applying;
                button.onclick = () => apply(row.best.units);
                action.append(button);
            }
            if (!work && !applying && row.next > 0 && batch.canRefine) {
                const refine = document.createElement('button');
                refine.type = 'button';
                refine.dataset.refine = craft[i].code;
                refine.textContent = t('Refine','精算');
                refine.onclick = () => runSearch(i);
                action.append(refine);
            }
        });
        results.replaceChildren(table);
        if (work) info.textContent = t('Verified trials: ','已验证次数：') + count + ' / ' + trialLimit;
    }
    function checkCurrent() {
        if (!batch || batch.invalid || disposed || applying) return;
        try {
            if (!version5(document) || !sameState(batch.current,snapshot(document))) invalidate('changed');
        } catch { invalidate('layout'); }
    }
    limit.onchange = () => invalidate('changed');
    cancel.onclick = () => invalidate('canceled');
    // Invalidate synchronously when a user edits, even if the value changes back before the next poll.
    const onEdit = event => {
        if (!applying && batch && !batch.invalid && event.target.matches?.('input[id]') &&
            (fieldIds.includes(event.target.id) || ['attacker-level','defender-level'].includes(event.target.id))) {
            invalidate('changed');
        }
    };
    document.addEventListener('input',onEdit,true);
    const timer = setInterval(checkCurrent,400);

    go.onclick = () => runSearch();
    async function runSearch(focus) {
        const refining = focus !== undefined;
        if (work || applying) return;
        const job = {};
        try {
            checkCurrent();
            requireState(version5(document),'version');
            requireState(!loading(cell(document,attackId('fighters'),2)),'busy');
            if (refining && (!batch?.canRefine || batch.invalid)) return;
            const base = refining ? batch.base : snapshot(document);
            const data = refining ? batch.data : battleData(base,limit.checked);
            if (!refining && batch?.applied && !confirm(t('Use current fleet for a new search and replace the restore point?',
                '以当前舰队开始新搜索并替换原还原点？'))) return;
            const url = new URL('/'+(zh?'zh':'en')+'/aeBattleCalc?gv=5#aebits-verification',location.origin);
            job.win = window.open(url.href,'_blank');
            requireState(job.win,'blocked');
            work = job;
            if (!refining) batch = {base,current:base, data, before:data.before, rows:initialRows(data.needs,data.caps)};
            batch.canRefine = false;
            buttons();
            render(batch.rows,0,-1);
            info.textContent = t('Preparing verification…','准备验证中…');
            const guard = () => {
                requireState(!disposed && work === job,'canceled');
                requireState(!job.win.closed,'closed');
                requireState(version5(document) && sameState(batch.current,snapshot(document)),'changed');
            };
            const doc = await readyWindow(job.win,guard);
            let next = 0;
            const verify = async units => {
                await sleep(Math.max(0,next-Date.now()));
                guard();
                requireState(doc === job.win.document,'closed');
                next = Date.now()+1500;
                const after = await simulate(doc,candidate(base,units),guard);
                guard();
                return after;
            };
            const update = (rows,count,active) => {
                guard();
                batch.rows = rows;
                render(rows,count,active);
            };
            const {rows,records} = await search({
                ...data,verify,update,focus,previous:batch.rows
            });
            guard();
            batch.canRefine = true;
            const found = rows.some(row => row.best);
            const summary = found ? t('Verified drops','已验证达标方案') : t('No verified solution found','本次未找到已验证的方案');
            info.textContent = summary + ' · ' + records.length + t(' trials this round',' 次试算（本轮）');
            if (rows.some(row => row.next > 0)) {
                info.textContent += t('. Refine a row to narrow its range.','。点击精算可继续缩小该舰种的范围。');
            }
        } catch (error) {
            if (work !== job && job.win) return;
            if (error.message === 'changed') invalidate(error.message);
            else info.textContent = msg(error.message);
        } finally {
            if (work === job) {
                closeTrial(job);
                buttons();
                if (batch.rows.length) {
                    for (const row of batch.rows) row.current = null;
                    render(batch.rows,0,-1);
                }
            }
        }
    }

    async function apply(units) {
        checkCurrent();
        if (!batch || batch.invalid || work || applying) return;
        applying = true;
        buttons();
        render(batch.rows,0,-1);
        info.textContent = t('Applying…','正在套用…');
        const state = candidate(batch.base,units);
        try {
            requireState(!loading(cell(document,attackId('fighters'),2)),'busy');
            batch.applied = true;
            const after = await simulate(document,state,() => requireState(!disposed,'canceled'),true);
            requireState(classify(batch.before,after) === 'clear','mismatch');
            batch.current = snapshot(document);
            info.textContent = t('Applied · All targets cleared on first hit.','已套用 · 第一击已清除全部目标。');
        } catch (err) {
            invalidate(err.message);
        } finally {
            applying = false;
            buttons();
            if (!batch.invalid) render(batch.rows,0,-1);
        }
    }
    restore.onclick = async () => {
        if (!batch?.applied || applying || work) return;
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
        closeTrial(work);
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

if (window.top === window && location.hostname === 'aebits.win' &&
    location.hash !== '#aebits-verification' && !window.__aebitsEnhance) {
    window.__aebitsEnhance = true;
    startSite([{
        find: doc => doc.getElementById(attackId('fighters')) && doc.getElementById(defendId('carrier'))
            && doc.getElementById('battle-until-won') && nativeDrop(doc),
        mount: mountDrop
    }]);
}
})();
