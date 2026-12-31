# AEBits Enhance

![Version](https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsimonkq1%2FAEbits-Enhance%2Fmaster%2Fdist%2Faebits-enhance.user.js&search=%2F%2F%5Cs*%40version%5Cs%2B%28%5CS%2B%29&replace=%241&label=version&color=09675d)
![Tampermonkey](https://img.shields.io/badge/userscript-Tampermonkey-333333)
![Chrome and Firefox](https://img.shields.io/badge/browsers-Chrome%20%7C%20Firefox-2864b4)

AEBits 整站使用者腳本。第一個功能 **Drop +** 在 BattleCalc v5 以本機公式計算 BO、HB、IB 三種單一艦種，找出第一擊能清除所選目標等級的最低數量與造價。目標可選 CR + CA 至 DS。可獨立使用，也可接續 Astro Empires Enhance 匯入的艦隊。

## 安裝與使用

### Chrome 必要設定

Chrome 須另外允許 Tampermonkey 執行腳本，否則腳本即使已安裝也不會運作。依 Chrome 版本開啟其中一項：

- **Chrome 138 以上：** 在 Tampermonkey 圖示按右鍵，選「管理擴充功能」（Manage Extension），開啟「允許使用者指令碼」（Allow User Scripts）。也可以從 `chrome://extensions` 點選 Tampermonkey 的「詳細資料」（Details）進入。
- **Chrome 137 以下：** 開啟 `chrome://extensions` 右上角的「開發人員模式」（Developer mode）。

設定後重新整理 AEBits 分頁。Edge 請在 `edge://extensions` 進行對應設定。這兩個開關只適用 Chrome 系瀏覽器，Firefox 沒有這項設定。詳見 [Tampermonkey 官方說明](https://www.tampermonkey.net/faq.php?q=Q209)。

沒有看到 Drop + 時，依序檢查：

1. 上述開關是否已開啟。若由公司或學校管理而無法變更，請洽管理員。
2. Tampermonkey 與 AEBits Enhance 是否都已啟用。
3. Tampermonkey 詳細資料頁的「網站存取權」（Site access）是否包含 `aebits.win`。
4. 目前頁面是否為 BattleCalc，且設定後已重新整理。

### 使用步驟

1. 安裝 Tampermonkey 並完成 [Chrome 必要設定](#chrome-必要設定)後，點選 **[直接安裝 AEBits Enhance](https://raw.githubusercontent.com/simonkq1/AEbits-Enhance/master/dist/aebits-enhance.user.js)**，依提示完成安裝。也可以手動匯入 [dist/aebits-enhance.user.js](./dist/aebits-enhance.user.js)，或把檔案全文貼進新腳本並儲存。安裝後請重新整理已開啟的 AEBits 分頁。
2. 直接開啟 [中文計算器](https://aebits.win/zh/aeBattleCalc) 或 [英文計算器](https://aebits.win/en/aeBattleCalc)，也可從同站其他工具切入。選擇遊戲版本 5，填入雙方科技、加成與守方兵力。
3. 在攻方原有 Drop 下方展開 **Drop +**，在「目标」選擇要清除的等級，預設為 CR + CA 及以下。勾選「限制使用现有舰队」時，各機種以當下攻方輸入的完整艘數為上限，空白或零即不可用。預設關閉。
4. 按搜尋，立即得到三種方案。計算完全在本機進行，不開分頁，也不改動頁面輸入。
5. 每個方案只出擊一種艦船。比較數量和造價，點選「套用」在原頁載入編隊，AEBits 會以第一擊重新模擬，腳本再核對是否全部清除。攻方其他艦種會暫時清空。可來回切換本次結果。
6. 限制兵力時，數量不足的艦種仍會顯示所需艘數，但不可套用，也不參與最低價比較。
7. 「还原搜索前舰队」恢復原頁攻方完整兵力、科技及戰鬥選項。守方維持原值。還原資料只保留在本次頁面記憶體中，離開頁面、重新整理或確認建立新的還原點後就無法再還原上一批。

### 自動更新

`@downloadURL` 和 `@updateURL` 均指向 GitHub `master` 分支的 [單檔安裝程式](https://raw.githubusercontent.com/simonkq1/AEbits-Enhance/master/dist/aebits-enhance.user.js)。發布新版時，更新 `package.json` 的版本號並重新建置，將安裝檔與原始碼一起發布至該分支。

## 判定與成本

Drop + 略過攻方 FT，只計算 BO、HB、IB。開啟兵力限制後，若三者皆不可用，就直接提示並停止。原頁的 FT 會在套用方案時暫時清空，還原時恢復。AEBits 原生 Drop 不受影響。

- 目標等級依序為 CR + CA、HC、BS、FC、DN、TI、LE、DS，每級都包含前面的等級，以及 FT、BO、HB、IB、CV、RC、DE、FR、IF、SS、OS。範圍外的艦種及基地防禦仍會分走火力，存活不影響判定。AEBits 回報任何目標剩餘 0.01 艘仍未達標。原頁即使開啟連戰，套用時也只看第一擊。
- 以 [AEBits v5 單位表](https://aebits.win/en/game-tables) 的出擊總造價比較 BO × 10、HB × 30、IB × 60。這個數字不扣除倖存兵力、回收及戰利品。
- 「数量」為本機計算的最低艘數，「预估最低价」只比較兵力足夠且未標示「不推荐」的方案。套用後 AEBits 第一擊回報所有目標歸零，才會顯示已清除。
- 範圍內任一實際存在的目標護盾大於 BO 或 HB 的攻擊力時，該方案標示「不推荐」並列出護盾最高的艦種。此時只剩 1% 穿盾傷害，所需艘數會大增。方案仍可套用。IB 可穿透 50% 護盾，不受此限制。

## 本機計算與核對

[Drop + 出擊數量計算公式](./FORMULAS.md) 說明火力分配、取捨規則與歸零邊界。腳本重現 AEBits 的第一擊，再以二分搜尋找出能清除所有目標的最小整數艘數。

公式以 360 筆 AEBits 實站戰果校準與驗收，包含 120 筆在公式凍結後才取得的混合戰況，涵蓋全部 8 個目標等級。所有清除判定與每種守軍顯示的剩餘量完全相同，詳見 [驗收紀錄](./VERIFICATION.md)。這不保證涵蓋所有戰況，因此套用時仍會核對原頁戰果。若顯示「公式预估未达标」，請先還原，並回報該組戰況。

攻擊力、裝甲與護盾一律由科技、指揮中心、指揮官與兵力輸入計算，不讀頁面上的單位數值。該欄位會因編輯順序而含或不含 LE、DS 加成，也可能停在修改前的科技。

修改輸入、切換兵力限制或離開計算器會使舊結果失效。套用時若遇到驗證碼、限流、逾時或設定不一致，會停止並提示，請先在 AEBits 完成必要操作。

## 整站架構

安裝範圍為 `https://aebits.win/*`。AEBits 站內切換工具時可能沿用同一份文件。[入口](./src/main.js) 監看頁面節點與語言變化，依各功能提供的 `find` 和 `mount` 載入，節點消失時呼叫 `dispose` 停止工作並移除控制項。要新增排名、單位表等工具，可在同一入口註冊其他功能。

目前只有 Drop +。缺少計算器欄位和原生 Drop 時不顯示按鈕。腳本不需要額外的 Tampermonkey 權限，不會操作遊戲或將資料送到其他服務。搜尋不產生網路請求，只有套用與還原會讓 AEBits 照常重算。

## 開發與驗證

使用 Node.js 24、npm 和已安裝的 Google Chrome。安裝腳本本身無需 Node.js。

```sh
npm ci
npm run build
npm run check
npm run test:browser
```

- [公式與成本](./src/search.js)、[計算器讀寫](./src/calculator.js)、[中英文介面](./src/drop.js) 和整站入口按順序合成可讀的單檔，無執行期套件。
- `check` 會比對建置結果、檢查語法並執行 [單元測試](./tests/core.test.js)。[瀏覽器測試](./tests/browser.js) 在獨立 Chrome 使用合成頁面，攔截所有連線，不會自動向實站送出試算。
- [校準 skill](./.claude/skills/calibrate-drop/SKILL.md) 提供實站取樣與離線比對工具。[樣本](./tests/fixtures/aebits-v5.jsonl) 會在 `npm test` 逐筆重播。只有取樣工具會連線 AEBits，且須手動執行。
- [驗收紀錄與實站複測方式](./VERIFICATION.md) 列出已測範圍和限制。
- Greasy Fork 腳本頁說明：[英文](./docs/greasyfork.en.md)、[簡體中文](./docs/greasyfork.zh-CN.md)。功能或介面文字改變時須一併更新，再手動貼到 Greasy Fork。

## 授權

本專案採用 [MIT License](./LICENSE)。
