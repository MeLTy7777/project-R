"use strict";
// Stage 5-B4: Themis の報酬イベント(開発用)の設定表。テスト専用で、ゲームには含まれない。組の構成(技・順番・最小ランク・目標レベル)は docs/ProjectR_HeroineCommunicationDesign.md 4.8 節の配分表のとおり。台詞は仮の文面。
const { defineRing } = require("./ProjectR_RingRewardConfig.cjs");
module.exports = defineRing({
    ring: "themis", cap: "Themis", ringName: "テミスの指輪", heroine: "Catherine", characterKey: "catherine_kingsley", rankVar: 103, mapId: 15, mapName: "DEV_ThemisReward",
    setA: [["themis_edict", "戒律の宣告"], ["themis_sin_mark", "罪科の刻印"], ["themis_verdict", "断罪の判決"]],
    setB: [["themis_chain", "審理の鎖"], ["themis_balance", "衡平の天秤"]],
    values: {
        themis_edict: { 2: { damageScale: 1.2 }, 3: { damageScale: 1.4 } },
        themis_sin_mark: { 2: { damageScale: 1, secondDamageScale: 1.1, thirdDamageScale: 1.3 }, 3: { damageScale: 1.1, secondDamageScale: 1.25, thirdDamageScale: 1.45 } },
        themis_verdict: { 2: { damageScale: 1.95 }, 3: { damageScale: 2.3 } },
        themis_chain: { 2: { immobilizeSeconds: 2, slowSeconds: 2, slowFactor: 0.75 }, 3: { immobilizeSeconds: 2.5, slowSeconds: 2.5, slowFactor: 0.7 } },
        themis_balance: { 2: { incomingReduction: 0.3 }, 3: { incomingReduction: 0.4 } }
    },
    groups: [
        { row: "| Themis-1 | 罪状を積んで裁く | Lv2 | 戒律の宣告、罪科の刻印、断罪の判決 | 3 | 指輪を主人公が所持 | Catherine |",
          texts: { scene: "Catherine と、罪状の積み方と裁く順番を確かめる。", final: "罪状の積み方と裁く順番を、確かめ終えた。", done: "罪状の積み方と裁く順番は、もう確かめた。" } },
        { row: "| Themis-2 | 拘束と守り | Lv2 | 審理の鎖、衡平の天秤 | 2 | 指輪を主人公が所持、変数 103 が 7 以上 | Catherine |",
          texts: { scene: "Catherine と、鎖で縛る相手と天秤で守る場面を決める。", final: "鎖で縛る相手と天秤で守る場面を、決め終えた。", done: "鎖で縛る相手と天秤で守る場面は、もう決めた。" } },
        { row: "| Themis-3 | 罪状を積んで裁く | Lv3 | 戒律の宣告、罪科の刻印、断罪の判決 | 3 | 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 103 が 9 以上 | Catherine |",
          texts: { scene: "Catherine と、罪状の組み直し方と裁く時を、自分で選ぶ。", final: "罪状の組み直し方と裁く時を、決め終えた。", done: "罪状の組み直し方と裁く時は、もう決めた。" } },
        { row: "| Themis-4 | 拘束と守り | Lv3 | 審理の鎖、衡平の天秤 | 2 | 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 103 が 10 以上 | Catherine |",
          texts: { scene: "Catherine と、拘束の使い方と守りの備えを、自分で選ぶ。", final: "拘束の使い方と守りの備えを、決め終えた。", done: "拘束の使い方と守りの備えは、もう決めた。" } }
    ]
});
