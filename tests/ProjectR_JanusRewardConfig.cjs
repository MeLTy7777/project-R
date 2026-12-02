"use strict";
// Stage 5-B4: Janus の報酬イベント(開発用)の設定表。テスト専用で、ゲームには含まれない。組の構成(技・順番・最小ランク・目標レベル)は docs/ProjectR_HeroineCommunicationDesign.md 4.8 節の配分表のとおり。台詞は仮の文面。
const { defineRing } = require("./ProjectR_RingRewardConfig.cjs");
module.exports = defineRing({
    ring: "janus", cap: "Janus", ringName: "ヤヌスの指輪", heroine: "Charlotte", characterKey: "charlotte_winchester", rankVar: 102, mapId: 14, mapName: "DEV_JanusReward",
    setA: [["janus_dual_gate", "双門"], ["janus_reflection", "反照"], ["janus_boundary_slash", "境界断ち"]],
    setB: [["janus_closed_gate", "閉門"], ["janus_inversion", "表裏転化"]],
    values: {
        janus_dual_gate: { 2: { damageScale: 1.08, secondDamageScale: 1.35 }, 3: { damageScale: 1.15, secondDamageScale: 1.5 } },
        janus_reflection: { 2: { counterWindowSeconds: 0.5, damageScale: 1.25 }, 3: { counterWindowSeconds: 0.6, damageScale: 1.5 } },
        janus_boundary_slash: { 2: { damageScale: 2.1 }, 3: { damageScale: 2.4 } },
        janus_closed_gate: { 2: { immobilizeSeconds: 2, slowSeconds: 2, slowFactor: 0.75 }, 3: { immobilizeSeconds: 2.5, slowSeconds: 2.5, slowFactor: 0.7 } },
        janus_inversion: { 2: { rangeTiles: 3 }, 3: { rangeTiles: 3.5 } }
    },
    groups: [
        { row: "| Janus-1 | 斬撃と返し | Lv2 | 双門、反照、境界断ち | 3 | 指輪を主人公が所持 | 合同: Charlotte と稽古の相手役 |",
          texts: { scene: "Charlotte と稽古の相手役と、斬る順番と返し方を確かめる。", final: "斬る順番と返し方を、確かめ終えた。", done: "斬る順番と返し方は、もう確かめた。" } },
        { row: "| Janus-2 | 足止めと入れ替え | Lv2 | 閉門、表裏転化 | 2 | 指輪を主人公が所持、変数 102 が 7 以上 | Charlotte |",
          texts: { scene: "Charlotte と、足を止める時間と入れ替える先を決める。", final: "足を止める時間と入れ替える先を、決め終えた。", done: "足を止める時間と入れ替える先は、もう決めた。" } },
        { row: "| Janus-3 | 斬撃と返し | Lv3 | 双門、反照、境界断ち | 3 | 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 102 が 9 以上 | Charlotte |",
          texts: { scene: "Charlotte と、斬り込む間と返す言葉を、自分で選ぶ。", final: "斬り込む間と返す言葉を、決め終えた。", done: "斬り込む間と返す言葉は、もう決めた。" } },
        { row: "| Janus-4 | 足止めと入れ替え | Lv3 | 閉門、表裏転化 | 2 | 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 102 が 10 以上 | Charlotte |",
          texts: { scene: "Charlotte と、止めた時間と距離の取り方を、自分で選ぶ。", final: "止めた時間と距離の取り方を、決め終えた。", done: "止めた時間と距離の取り方は、もう決めた。" } }
    ]
,
});
