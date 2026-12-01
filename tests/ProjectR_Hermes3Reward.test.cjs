"use strict";
// Stage 5-B4-3: Hermes-3 の報酬イベント(薙ぎ払い・一閃・ストレングスの Lv3)。開発用マップ DEV_Hermes1Reward(data/Map012.json)の5〜7番。
// テスト項目は Hermes-4 と共通の tests/ProjectR_HermesLv3RewardCases.cjs。Map012 は開発専用。公開(配布用の出力)の前に除外または削除する。
// 仮の条件(セルフスイッチB = 本編の M1、C = 追加の本編の区切り)と台詞は仮。実機(MZ)の起動・見た目は Node では扱わない。
const lv3Cases = require("./ProjectR_HermesLv3RewardCases.cjs");

const H1 = { name: "Hermes-1", reward: 1, m1: 2, target: 2, skills: [["hermes_sweep", "薙ぎ払い"], ["hermes_issen", "一閃"], ["hermes_strength", "ストレングス"]],
    texts: { scene: "ひとりで、技の使い方を確かめる。", final: "三つの使い方を、確かめ終えた。", done: "三つの使い方は、もう確かめた。" } };
const H2 = { name: "Hermes-2", reward: 3, m1: 4, target: 2, skills: [["hermes_zetsu", "絶"], ["hermes_reed_flute", "葦笛"]],
    texts: { scene: "ひとりで、移動と眠りの技の使い方を確かめる。", final: "二つの使い方を、確かめ終えた。", done: "二つの使い方は、もう確かめた。" } };

const cases = lv3Cases({ number: 3, reward: 5, skills: H1.skills, base: H1, others: [H1, H2],
    texts: { scene: "稽古を想定して、三つの技をもう一段確かめる。", final: "三つの技の稽古を、終えた。", done: "三つの技の稽古は、もう終えた。" } });

console.log(`passed ${cases.count()}`);
