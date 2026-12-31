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
