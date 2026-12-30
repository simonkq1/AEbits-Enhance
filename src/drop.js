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
    conflict:['Inconsistent results. Search again.','相邻数量的战果矛盾，请重新搜索。'],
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
            const data = refining ? batch.data : battleData(document,base,limit.checked);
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
            if (['changed','conflict'].includes(error.message)) invalidate(error.message);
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
