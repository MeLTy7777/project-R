"use strict";
// Stage 5-B4: Athena の報酬イベント(開発用)の設定表。テスト専用で、ゲームには含まれない。組の構成(技・順番・最小ランク・目標レベル)は docs/ProjectR_HeroineCommunicationDesign.md 4.8 節の配分表のとおり。台詞は仮の文面。
const { defineRing } = require("./ProjectR_RingRewardConfig.cjs");
module.exports = defineRing({
    ring: "athena", cap: "Athena", ringName: "アテナの指輪", heroine: "Sophia", characterKey: "sophia_bancroft", rankVar: 104, mapId: 16, mapName: "DEV_AthenaReward",
    setA: [["athena_spear_throw", "断陣の投槍"], ["athena_spear_circle", "護槍旋陣"], ["athena_shield_charge", "破陣の盾衝"]],
    setB: [["athena_aegis", "アイギスの加護"], ["athena_counter", "女神の迎撃"]],
    values: {
        athena_spear_throw: { 2: { damageScale: 0.95, secondDamageScale: 1.15, holdDamageScale: 1.9 }, 3: { damageScale: 1.05, secondDamageScale: 1.3, holdDamageScale: 2.2 } },
        athena_spear_circle: { 2: { damageScale: 0.8 }, 3: { damageScale: 0.9 } },
        athena_shield_charge: { 2: { damageScale: 1.7, staggerSeconds: 0.6 }, 3: { damageScale: 2, staggerSeconds: 0.8 } },
        athena_aegis: { 2: { incomingReduction: 0.35 }, 3: { incomingReduction: 0.45 } },
        athena_counter: { 2: { counterWindowSeconds: 0.7, incomingReduction: 0.75, damageScale: 1.2 }, 3: { counterWindowSeconds: 0.8, incomingReduction: 0.9, damageScale: 1.4 } }
    },
    groups: [
        { row: "| Athena-1 | 槍と盾の攻め | Lv2 | 断陣の投槍、護槍旋陣、破陣の盾衝 | 3 | 指輪を主人公が所持 | 合同: Sophia と稽古の相手役 |",
          texts: { scene: "Sophia と稽古の相手役と、槍の使い分けと盾の止まる場所を確かめる。", final: "槍の使い分けと盾の止まる場所を、確かめ終えた。", done: "槍の使い分けと盾の止まる場所は、もう確かめた。" } },
        { row: "| Athena-2 | 守りと迎撃 | Lv2 | アイギスの加護、女神の迎撃 | 2 | 指輪を主人公が所持、変数 104 が 7 以上 | Sophia |",
          texts: { scene: "Sophia と、加護を受ける場面と迎え撃つ構えを決める。", final: "加護を受ける場面と迎え撃つ構えを、決め終えた。", done: "加護を受ける場面と迎え撃つ構えは、もう決めた。" } },
        { row: "| Athena-3 | 槍と盾の攻め | Lv3 | 断陣の投槍、護槍旋陣、破陣の盾衝 | 3 | 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 104 が 9 以上 | 合同: Sophia と稽古の相手役 |",
          texts: { scene: "Sophia と稽古の相手役と、槍を放つ順番と前へ出る理由を、自分で選ぶ。", final: "槍を放つ順番と前へ出る理由を、決め終えた。", done: "槍を放つ順番と前へ出る理由は、もう決めた。" } },
        { row: "| Athena-4 | 守りと迎撃 | Lv3 | アイギスの加護、女神の迎撃 | 2 | 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 104 が 10 以上 | Sophia |",
          texts: { scene: "Sophia と、守りの固め方と迎撃の間を、自分で選ぶ。", final: "守りの固め方と迎撃の間を、決め終えた。", done: "守りの固め方と迎撃の間は、もう決めた。" } }
    ]
});
