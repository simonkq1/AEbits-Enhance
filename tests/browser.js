import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {ships} from '../src/search.js';

// Synthetic public controls only. All requests, including the verification tab,
// are fulfilled by Playwright. No connection to AEBits is needed.
const tech = ['armour','laser','missiles','plasma','shielding','ion','photon','disruptor','commandCenters','tactical'];
const defenses = ['barracks','laserTurrets','missileTurrets','plasmaTurrets','ionTurrets',
    'photonTurrets','disruptorTurrets','deflectionShields','planetaryShield','planetaryRing'];
function fixture(lang,worker,mode) {
    const input = (id,v='0') => `<input id="${id}" type="number" value="${v}">`;
    const side = who => {
        const prefix = n => who+'-'+n+'-quantity';
        const names = who==='attacker'?ships:[...ships,...defenses];
        const settings = [...tech,...(who==='defender'?['defense']:[])];
        return settings.map(k=>input(prefix(k),'20')).join('')+input('attacker-level',who==='attacker'?'4':'5')
            + '<table>'+names.map(n => {
                const id=prefix(n);
                const values={'attacker-fighters-quantity':500,'attacker-bombers-quantity':2,
                    'attacker-heavyBombers-quantity':2,'attacker-ionBombers-quantity':2,
                    'attacker-cruiser-quantity':337.9,'attacker-scoutShip-quantity':'',
                    'defender-cruiser-quantity':1};
                return `<tr><td>${n}</td><td>${input(id,worker?'0':values[id]??0)}</td><td><span>0</span></td><td>10</td><td>10</td><td>0</td></tr>`;
            }).join('')+'</table>';
    };
    return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><body>
        <div id="app"><button>${lang==='zh'?'游戏版本':'Game Version'}: 5</button>
        ${side('attacker')}${side('defender')}
        ${['base-economy','base-income','base-count','defender-hoursSinceLastPillage'].map(id=>input(id)).join('')}
        <input id="battle-until-won" type="checkbox" ${worker?'':'checked'}>
        <input id="repair-fleet" type="checkbox" ${worker?'':'checked'}>
        <div><div><button>Drop</button></div></div></div>
        <script>
        const app=document.querySelector('#app');
        const original=app.innerHTML;
        window.leave=()=>{clearTimeout(timeout);history.pushState({},'','/${lang}/rankings');app.replaceChildren()};
        window.backToCalc=()=>{history.pushState({},'','/${lang}/aeBattleCalc');app.innerHTML=original};
        let timeout;
        const read=id=>+document.getElementById(id).value;
        addEventListener('input',()=>{
            const td=document.getElementById('defender-cruiser-quantity').closest('tr').cells[2];
            td.innerHTML='<span class="sr-only">Loading</span>';
            clearTimeout(timeout);
            timeout=setTimeout(()=>{
                if ('${mode}'==='captcha') {
                    const alert=document.createElement('div');
                    alert.setAttribute('role','alert'); alert.textContent='captcha'; app.append(alert);return;
                }
                if ('${mode}'==='rate') {app.insertAdjacentHTML('beforeend','<div role="alert">429</div>');return}
                if ('${mode}'==='timeout') return;
                const counts=['fighters','bombers','heavyBombers','ionBombers'].map(n=>read('attacker-'+n+'-quantity'));
                if (location.hash==='#aebits-verification' && (counts[0]!==0 || counts.filter(Boolean).length!==1)) throw Error('Invalid drop');
                const total=Math.max(...counts);
                const threshold=read('defender-cruiser-quantity')===64 ? 28 : 2;
                const value='${mode}'==='incomplete'?'?':total>=threshold?'0':'0.01';
                td.innerHTML='<span>'+value+'<span title="Lost">(-1)</span></span>';
            },130);
        });
        </script></body></html>`;
}

const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome', headless:true});
try {
    const ctx=await browser.newContext();
    let mode='ok';
    const errors=[];
    ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    let page;
    await ctx.route('**/*', async route=>{
        const request=route.request();
        const lang=new URL(request.url()).pathname.split('/')[1];
        if (!request.isNavigationRequest()) return route.abort();
        const worker=new URL(request.url()).searchParams.get('gv')==='5';
        await route.fulfill({contentType:'text/html; charset=utf-8',body:fixture(lang,worker,worker?mode:'ok')});
    });
    await ctx.addInitScript({path:'dist/aebits-enhance.user.js'});
    page=await ctx.newPage();
    page.setDefaultTimeout(22000);
    const ui=page.locator('#aebits-enhance-drop');
    const get=id=>ui.locator('#'+id);
    const click=id=>get(id).click();
    const done=()=>get('cancel').waitFor({state:'hidden',timeout:36000});
    const snapshot=()=>page.locator('#app input').evaluateAll(inputs=>inputs.map(el=>[el.id,el.value,el.checked]));
    for(const lang of ['en','zh']) {
        await page.goto('https://aebits.win/'+lang+'/aeBattleCalc');
        await ui.waitFor();
        assert.equal(await ui.count(),1);
        await page.evaluate(()=>window.leave());
        assert.equal(await ui.count(),0);
        await page.evaluate(()=>window.backToCalc());
        await click('toggle');
        assert.equal(await get('limit').isChecked(),false);
        await click('limit');
        const saved=await snapshot();
        await click('go');
        assert.deepEqual(await ui.locator('tbody td:nth-child(2)').allTextContents(),['3','2','1']);
        await done();
        assert.deepEqual(await ui.locator('tbody td:nth-child(3)').allTextContents(),['2','2','2']);
        assert.deepEqual(await snapshot(),saved);
        const actions=ui.locator('td button');
        assert.deepEqual(await ui.locator('tbody td:first-child').allTextContents(),['BO','HB','IB']);
        assert.equal(await actions.count(),3,await get('info').innerText());
        assert.equal(await ui.locator('tr.best td:first-child').innerText(),'BO');
        for (const [index,name] of ['bombers','heavyBombers','ionBombers'].entries()) {
            const action=actions.nth(index);
            await action.click();
            await get('go').waitFor();
            await page.waitForFunction(()=>!document.querySelector('#aebits-enhance-drop').shadowRoot.querySelector('#go').disabled);
            const fleet = await page.locator('#app input[id^=attacker-][id$=-quantity]').evaluateAll(
                (inputs,names) => names.map(name => +inputs.find(e=>e.id==='attacker-'+name+'-quantity').value),ships);
            assert.deepEqual(fleet, ships.map(ship=>ship===name ? 2 : 0));
            assert.equal(await page.locator('#battle-until-won').isChecked(),false);
        }
        await click('restore');
        await get('restore').waitFor({state:'hidden'});
        assert.deepEqual(await snapshot(),saved);
        console.log(lang,'SPA navigation, limit, three single-unit rows, apply, switch and restore passed');
    }
    for(const name of ['bombers','heavyBombers','ionBombers']) {
        await page.locator('#attacker-'+name+'-quantity').fill('0');
    }
    await page.waitForTimeout(200);
    const tabs=ctx.pages().length;
    await click('go');
    assert.match(await get('info').innerText(),/没有可用的 BO、HB 或 IB/);
    assert.equal(ctx.pages().length,tabs);
    console.log('FT-only stock does not start verification');
    await click('limit');
    await page.locator('#defender-cruiser-quantity').fill('64');
    await page.waitForTimeout(200);
    await click('go'); await done();
    const row=ui.locator('tbody tr').first();
    assert.match(await row.innerText(),/范围/);
    const hb=await ui.locator('tbody tr').nth(1).innerText();
    await row.locator('[data-refine="BO"]').click(); await done();
    assert.equal(await row.locator('td').nth(1).innerText(),'171');
    assert.equal(await row.locator('td').nth(2).innerText(),'28');
    assert.match(await row.innerText(),/已验证临界值/);
    assert.equal(await ui.locator('tbody tr').nth(1).innerText(),hb);
    assert.equal(await row.locator('[data-refine]').count(),0);
    console.log('Focused BO refinement preserves other rows and verifies the boundary');
    for(const [kind,pattern] of [['captcha',/人机/],['rate',/受限/],['incomplete',/不完整/],['timeout',/超时/]]) {
        mode=kind;
        await click('go');await done();
        assert.match(await get('info').innerText(),pattern);
        assert.equal(await ui.locator('td button').count(),0);
        console.log(kind,'passed');
    }
    mode='ok';
    const child=ctx.waitForEvent('page');
    await click('go'); await (await child).close(); await done();
    assert.match(await get('info').innerText(),/关闭/);
    await click('go');await click('cancel');await done();
    assert.match(await get('info').innerText(),/取消/);
    await click('go');
    await page.locator('#attacker-bombers-quantity').fill('1');
    await done();
    assert.match(await get('info').innerText(),/变更/);
    await click('go'); await click('limit'); await done();
    assert.equal(await ui.locator('td button').count(),0);
    await click('go');await page.evaluate(()=>window.leave());
    await page.waitForTimeout(500);
    assert.equal(ctx.pages().length,1);
    assert.equal(await ui.count(),0);
    assert.deepEqual(errors,[]);
    console.log('Cancellation, input change, toggle, navigation cleanup passed');
} finally { await browser.close(); }
