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

function battleData(doc,base,limited) {
    const stat = (id,index) => decimal(cell(doc,id,index).textContent);
    const before = Object.fromEntries(targets.map(name => [name,+base[defendId(name)]]));
    requireState(classify(before,{}) !== 'empty','empty');
    const defense = defenderUnits.filter(name => +base[defendId(name)] > 0).map(name => ({
        name,n:+base[defendId(name)],armour:stat(defendId(name),4),shield:stat(defendId(name),5)
    }));
    const power = craft.map(({name}) => stat(attackId(name),3));
    requireState(defense.every(d => d.armour > 0 && d.shield >= 0) && power.every(p => p > 0));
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
