# AEBits Enhance

![Version](https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Fraw.githubusercontent.com%2Fsimonkq1%2FAEbits-Enhance%2Fmaster%2Fdist%2Faebits-enhance.user.js&search=%2F%2F%5Cs*%40version%5Cs%2B%28%5CS%2B%29&replace=%241&label=version&color=09675d)
![Tampermonkey](https://img.shields.io/badge/userscript-Tampermonkey-333333)
![Chrome and Firefox](https://img.shields.io/badge/browsers-Chrome%20%7C%20Firefox-2864b4)

为 [AEBits](https://aebits.win/zh/aeBattleCalc) 战斗计算器加入 **Drop +**，计算第一击清除所有目标需要多少 BO、HB 或 IB，以及各方案的造价。

## 功能

- 立即得出 BO、HB、IB 三种单一舰种方案
- 八个目标等级：CR + CA、HC、BS、FC、DN、TI、LE、DS，每级都包含以下舰种
- 标出预估最低价
- 攻击力低于目标护盾时给出提示
- 可限制使用现有舰队
- 一键套用方案，并可还原原来的舰队
- 支持中文和英文页面

## 安装前设置

Chrome 需要另外允许 Tampermonkey 运行脚本，否则脚本即使已安装也不会生效。请根据 Chrome 版本开启其中一项：

- **Chrome 138 及以上**：右键点击 Tampermonkey 图标，选择**管理扩展程序**，开启**允许运行用户脚本**。也可以在 `chrome://extensions` 点击 Tampermonkey 的**详情**进入。
- **Chrome 137 及以下**：打开 `chrome://extensions`，开启右上角的**开发者模式**。

设置后请刷新 AEBits 页面。Edge 请在 `edge://extensions` 进行对应设置。这两个开关只适用于 Chrome 系浏览器，Firefox 没有这项设置。详见 [Tampermonkey 官方说明](https://www.tampermonkey.net/faq.php?locale=zh&q=Q209)。

如果没有看到 **Drop +**，请依次检查：

1. 上述开关是否已开启。如果由公司或学校管理而无法更改，请联系管理员。
2. Tampermonkey 和 AEBits Enhance 是否都已启用。
3. Tampermonkey 详情页的**有权访问的网站**是否包含 `aebits.win`。
4. 当前页面是否为战斗计算器，并且设置后已刷新。

## 使用方法

1. 打开 [AEBits 战斗计算器](https://aebits.win/zh/aeBattleCalc)，选择**游戏版本：5**。
2. 填入科技、加成和守方舰队。
3. 展开原有投放按钮下方的 **Drop +**。
4. 选择**目标**。如果只想使用已填入的舰船，请勾选**限制使用现有舰队**。
5. 点击**搜索**，再**套用**想要的方案。AEBits 会重新模拟战斗，脚本会提示是否已清除全部目标。
6. 点击**还原搜索前舰队**，恢复原来的攻方舰队、科技和战斗选项。

## 结果说明

- **预估最低价**：兵力足够且未标示“不推荐”的方案中，造价最低的一个。
- **不推荐**：所选范围内有目标的护盾高于 BO 或 HB 的攻击力，只能造成 1% 的穿盾伤害。方案仍可套用，但不参与最低价比较。IB 可穿透 50% 护盾，不受此限制。
- **兵力不足**：现有舰队数量不够，仍会显示所需数量。

高于所选等级的舰船和基地防御仍会分担火力，但不必摧毁。

## 准确性与限制

- 数量由本机计算。公式重现了测试取样的全部 360 场 AEBits 战斗，但不能保证适用于所有战斗，因此**套用**时会核对页面战果。
- 仅支持游戏版本 5，且只计算第一击。
- 造价按出击舰船计算，不扣除幸存舰船、残骸和战利品。
- 离开或刷新页面后，将无法再还原搜索前舰队。

## 隐私

脚本不需要特殊权限（`@grant none`），只在 `aebits.win` 运行。搜索不会发出网络请求；套用或还原舰队时，AEBits 会照常重新计算。脚本不会操作游戏，也不会将数据发送到其他服务。

## 链接

- [源代码](https://github.com/simonkq1/AEbits-Enhance)
- [反馈问题](https://github.com/simonkq1/AEbits-Enhance/issues)。如果套用后仍有目标存活，请附上战斗设置。
- 许可证：[MIT](https://github.com/simonkq1/AEbits-Enhance/blob/master/LICENSE)
