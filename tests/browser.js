import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {ships,units} from '../src/search.js';

// Synthetic public controls only. Playwright fulfils every request, so no
// connection to AEBits is made. Scenarios use separate contexts and run together.
const tech = ['armour','laser','missiles','plasma','shielding','ion','photon','disruptor','commandCenters','tactical'];
const defenses = Object.keys(units).filter(name => !ships.includes(name));
const bombers = ['bombers','heavyBombers','ionBombers'];
// 1 CR at armour and shielding 20 (48/4) against technology, command and
// tactical 20: power 22, 44 and 52.8 need 3 BO, 2 HB or 1 IB.
const needs = [3,2,1];
// Adding 1 HC (96/8) as a target takes 9.11, 3.71 and 2.81 shots, so 10, 4 and 3.
function fixture(lang) {
    const input = (id,v='0') => `<input id="${id}" type="number" value="${v}">`;
    const values = {'attacker-fighters-quantity':500,'attacker-bombers-quantity':500,
        'attacker-heavyBombers-quantity':1,'attacker-ionBombers-quantity':2,
        'attacker-cruiser-quantity':337.9,'attacker-scoutShip-quantity':'','defender-cruiser-quantity':1};
    const side = who => {
        const settings = [...tech,...(who==='defender'?['defense']:[])];
        return settings.map(k=>input(who+'-'+k+'-quantity','20')).join('')+input('attacker-level','4')
            + '<table>'+(who==='attacker'?ships:[...ships,...defenses]).map(n => {
                const id=who+'-'+n+'-quantity';
                // Deliberately wrong cells: the script must not read them.
                return `<tr><td>${n}</td><td>${input(id,values[id]??0)}</td><td><span>0</span></td><td>999</td><td>999</td><td>999</td></tr>`;
            }).join('')+'</table>';
    };
    return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><body>
        <div id="app"><button>${lang==='zh'?'游戏版本':'Game Version'}: 5</button>
        ${side('attacker')}${side('defender')}
        ${['base-economy','base-income','base-count','defender-hoursSinceLastPillage'].map(id=>input(id)).join('')}
        <input id="battle-until-won" type="checkbox" checked><input id="repair-fleet" type="checkbox" checked>
        <div><div><button>Drop</button></div></div></div>
        <script>
        const app=document.querySelector('#app'), original=app.innerHTML;
        let timer;
        window.mode='ok';
        window.leave=()=>{clearTimeout(timer);history.pushState({},'','/${lang}/rankings');app.replaceChildren()};
        window.backToCalc=()=>{history.pushState({},'','/${lang}/aeBattleCalc');app.innerHTML=original};
        addEventListener('input',()=>{
            const td=document.getElementById('defender-cruiser-quantity').closest('tr').cells[2];
            td.innerHTML='<span class="sr-only">Loading</span>';
            clearTimeout(timer);
            timer=setTimeout(()=>{
                if (mode==='timeout') return;
                if (mode==='captcha' || mode==='rate') {
                    app.insertAdjacentHTML('beforeend','<div role="alert">'+(mode==='rate'?'429':'captcha')+'</div>');
                    return;
                }
                const hc=document.getElementById('defender-heavyCruiser-quantity');
                hc.closest('tr').cells[2].innerHTML='<span>'+(mode==='hc'?'0':hc.value)+'</span>';
                const clear=${JSON.stringify(bombers)}.some((n,i)=>
                    +document.getElementById('attacker-'+n+'-quantity').value>=${JSON.stringify(needs)}[i]);
                td.innerHTML='<span>'+(mode==='incomplete'?'?':clear && mode!=='survivor'?'0':'0.1')+'<span title="Lost">(-1)</span></span>';
            },130);
        });
        </script></body></html>`;
}

const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome', headless:true});
async function scenario(name,lang,run) {
    const ctx=await browser.newContext();
    try {
        const errors=[];
        ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
        await ctx.route('**/*',route=>route.request().isNavigationRequest()
            ? route.fulfill({contentType:'text/html; charset=utf-8',body:fixture(lang)}) : route.abort());
        await ctx.addInitScript({path:'dist/aebits-enhance.user.js'});
        const page=await ctx.newPage();
        page.setDefaultTimeout(22000);
        await page.goto('https://aebits.win/'+lang+'/aeBattleCalc');
        const ui=page.locator('#aebits-enhance-drop');
        await ui.waitFor();
        const get=id=>ui.locator('#'+id);
        await get('toggle').click();
        await run({page,ui,get,
            click:id=>get(id).click(),
            info:()=>get('info').innerText(),
            column:n=>ui.locator(`tbody td:nth-child(${n})`).allTextContents(),
            idle:()=>page.waitForFunction(()=>!document.querySelector('#aebits-enhance-drop').shadowRoot.querySelector('#go').disabled),
            snapshot:()=>page.locator('#app input').evaluateAll(els=>els.map(el=>[el.id,el.value,el.checked]))});
        assert.equal(ctx.pages().length,1,'no extra tab');
        assert.deepEqual(errors,[]);
        console.log(name,lang,'passed');
    } finally { await ctx.close(); }
}

const flow = async ({page,ui,get,click,column,idle,snapshot,info})=>{
    await page.evaluate(()=>window.leave());
    await ui.waitFor({state:'detached'});
    await page.evaluate(()=>window.backToCalc());
    await click('toggle');
    assert.equal(await get('limit').isChecked(),false);
    const saved=await snapshot();
    await click('go');
    assert.deepEqual(await column(1),['BO','HB','IB']);
    assert.deepEqual(await column(2),['3','2','1']);
    assert.deepEqual(await column(3),['30','60','60']);
    assert.equal(await ui.locator('tr.best td:first-child').innerText(),'BO');
    assert.deepEqual(await snapshot(),saved);
    for (const [index,name] of bombers.entries()) {
        await ui.locator('td button').nth(index).click();
        await idle();
        assert.match(await info(),/Applied|已套用/);
        const fleet=await page.evaluate(names=>names.map(n=>+document.getElementById('attacker-'+n+'-quantity').value),ships);
        assert.deepEqual(fleet,ships.map(ship=>ship===name ? needs[index] : 0));
        assert.equal(await page.locator('#battle-until-won').isChecked(),false);
    }
    await click('restore');
    await get('restore').waitFor({state:'hidden'});
    assert.deepEqual(await snapshot(),saved);
};
const refusal = (mode,pattern) => scenario('Apply: '+mode,'zh',async ({page,ui,get,click,idle,info,snapshot})=>{
    const saved=await snapshot();
    await click('go');
    await page.evaluate(m=>{window.mode=m},mode);
    await ui.locator('td button').first().click();
    await idle();
    assert.match(await info(),pattern);
    assert.equal(await ui.locator('td button').count(),0);
    assert.ok(await get('restore').isVisible());
    if (mode!=='survivor') return;
    await page.evaluate(()=>{window.mode='ok'});
    await click('restore');
    await get('restore').waitFor({state:'hidden'});
    assert.deepEqual(await snapshot(),saved);
});

try {
    const runs = await Promise.allSettled([
        scenario('Search, apply, switch and restore','en',flow),
        scenario('Search, apply, switch and restore','zh',flow),
        scenario('Stock limit','zh',async ({page,ui,click,column,info})=>{
            await click('limit'); await click('go');
            assert.deepEqual(await column(2),['3','2','1']);
            assert.match((await column(4))[1],/兵力不足/);
            assert.equal(await ui.locator('td button').count(),2);
            await page.locator('#attacker-bombers-quantity').fill('2');
            assert.match(await info(),/变更/);
            await page.locator('#attacker-ionBombers-quantity').fill('0');
            await page.waitForTimeout(200);
            await click('go');
            assert.match(await info(),/不足以清除/);
            assert.equal(await ui.locator('td button').count()+await ui.locator('tr.best').count(),0);
            for(const name of bombers) await page.locator('#attacker-'+name+'-quantity').fill('0');
            await page.waitForTimeout(200);
            await click('go');
            assert.match(await info(),/没有可用的 BO、HB 或 IB/);
        }),
        scenario('Input changes and navigation cleanup','zh',async ({page,ui,click,info})=>{
            await click('go');
            await page.locator('#defender-cruiser-quantity').fill('64');
            assert.match(await info(),/变更/);
            assert.equal(await ui.locator('td button').count(),0);
            await page.waitForTimeout(200);
            await click('go'); await click('limit');
            assert.equal(await ui.locator('td button').count(),0);
            await page.locator('#defender-cruiser-quantity').fill('0');
            await page.waitForTimeout(200);
            await click('go');
            assert.match(await info(),/没有需要清除/);
            await page.evaluate(()=>window.leave());
            await ui.waitFor({state:'detached'});
        }),
        scenario('Target level and shield warning','zh',async ({page,ui,get,click,info,column,idle})=>{
            assert.equal(await get('level').locator('option').count(),8);
            assert.equal(await get('level').inputValue(),'carrier');
            await page.locator('#defender-heavyCruiser-quantity').fill('1');
            await page.waitForTimeout(200);
            // HC is out of range: it survives, yet the CR + CA drop succeeds.
            await click('go');
            assert.equal(await ui.locator('.warn').count(),0);
            await ui.locator('td button').first().click(); await idle();
            assert.match(await info(),/已套用/);
            await click('restore'); await get('restore').waitFor({state:'hidden'});
            await click('go');
            await get('level').selectOption('heavyCruiser');
            assert.match(await info(),/变更/);
            assert.equal(await ui.locator('td button').count(),0);
            await click('go');
            assert.deepEqual(await column(2),['10','4','3']);
            await page.waitForTimeout(200); // The fixture also reacts to the menu's event.
            await ui.locator('td button').first().click(); await idle();
            assert.match(await info(),/公式预估未达标/);
            await click('restore'); await get('restore').waitFor({state:'hidden'});
            // Missiles 1 without modifiers: power 5.25 against HC shield 8.
            for (const [k,v] of [['missiles','1'],['commandCenters','0'],['tactical','0']])
                await page.locator('#attacker-'+k+'-quantity').fill(v);
            await page.evaluate(()=>{window.mode='hc'});
            await page.locator('#defender-heavyCruiser-quantity').fill('2');
            await page.waitForTimeout(200);
            await click('go');
            assert.match((await column(4))[0],/不推荐HC 护盾 8 > 攻击力 5.25/);
            assert.equal(await ui.locator('.warn').count(),1);
            assert.notEqual(await ui.locator('tr.best td:first-child').innerText(),'BO');
            await ui.locator('td button').first().click(); await idle();
            assert.match(await info(),/已套用/);
        }),
        refusal('survivor',/公式预估未达标/), refusal('captcha',/人机/), refusal('rate',/受限/),
        refusal('incomplete',/不完整/), refusal('timeout',/超时/)
    ]);
    for (const run of runs) if (run.status==='rejected') { console.error(run.reason); process.exitCode=1; }
} finally { await browser.close(); }
