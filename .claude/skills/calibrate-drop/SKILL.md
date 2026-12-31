---
name: calibrate-drop
description: 校準或驗證 Drop + 的 BO、HB、IB 出擊數量公式。當使用者回報預估未達標、AEBits 規則疑似改變、要修改 src/search.js 的傷害或分配公式，或要新增實站樣本時使用。
---

# 校準 Drop + 公式

以腳本取樣與比對，只讀摘要。**不要**把 `tests/fixtures/aebits-v5.jsonl`、整頁文字或 API 回應讀進對話。

## 指令（在專案根目錄執行）

```sh
node .claude/skills/calibrate-drop/scripts/compare.js                # 離線重播，約 10 行摘要
node .claude/skills/calibrate-drop/scripts/compare.js --case <id>    # 單筆細節
node .claude/skills/calibrate-drop/scripts/sample.js <批次> 50
```

`compare.js` 有任何差異時以代碼 1 結束。`npm test` 也會重播全部樣本。

## 流程

1. 先跑 `compare.js`。使用者回報的戰況若不在樣本內，將其加入 `cases.js` 的新類別，不要改動既有案例的產生順序。
2. 向 AEBits 取樣前先取得使用者同意並說明次數。每筆試算至少間隔 1.5 秒，單一分頁依序執行，不可同時開多個取樣程序。`edited` 類別每筆會多算一次。
3. 依差異找出可重現的規則，再修改 `src/search.js`。不為單筆案例加特例。
4. 凍結公式後才跑保留測試。若因此再改公式，該批改作校準資料，並換一批新種子重新驗收。
5. 執行 `npm run build`，再同時執行 `npm run check` 與 `npm run test:browser`。

## 停止條件

`sample.js` 遇到限流、驗證碼、版本不符、欄位被改動或逾時就會停止。已完成的樣本會保留，再次執行會接續。不要自動重試或繞過驗證，先回報使用者。

上限 360 筆已用完，追加前須取得使用者同意，再調高 `sample.js` 的 `cap`。

| 批次 | 筆數 | 用途 |
| --- | ---: | --- |
| `calibrate` | 180 | CR、CA 及以下校準 |
| `holdout` | 60 | CR、CA 及以下保留測試 |
| `capital` | 60 | HC 至 DS 歸零邊界 |
| `capitalHoldout` | 60 | 8 個目標等級的保留測試 |
| `reserve` | 0／60 | 未使用 |

## 達標規則

- 所有樣本的清除判定，以及每種守軍顯示的剩餘量，都必須完全相同。
- 最後一批保留測試全數通過。60/60 只表示同類戰況的錯誤率約低於 5%（95% 信心）。
- 未達標時不要發布公式，先回報不吻合的條件。

## 已知陷阱

- 不要讀頁面的裝甲欄位。它會因編輯順序而含或不含 LE／DS 加成，也可能停在舊科技。數值一律由輸入計算。
- 網站會自動補足守方各兵種的最低科技，案例低於下限會得到 `mismatch`。
- 基地防禦顯示的是依造價平均的剩餘比例，不能用來反推火力分配。
