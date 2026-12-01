"use strict";
// Stage 5-B4-3: Hermes-4 の報酬イベント(絶・葦笛の Lv3)。開発用マップ DEV_Hermes1Reward(data/Map012.json)の8〜10番。
// テスト項目は Hermes-3 と共通の tests/ProjectR_HermesLv3RewardCases.cjs。Map012 は開発専用。公開(配布用の出力)の前に除外または削除する。
// 仮の条件(セルフスイッチB = 本編の M1、C = 追加の本編の区切り)と台詞は仮。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const { MAP_FILE } = require("./ProjectR_HermesRewardFixture.cjs");
const lv3Cases = require("./ProjectR_HermesLv3RewardCases.cjs");

const H1 = { name: "Hermes-1", reward: 1, m1: 2, target: 2, skills: [["hermes_sweep", "薙ぎ払い"], ["hermes_issen", "一閃"], ["hermes_strength", "ストレングス"]],
    texts: { scene: "ひとりで、技の使い方を確かめる。", final: "三つの使い方を、確かめ終えた。", done: "三つの使い方は、もう確かめた。" } };
const H2 = { name: "Hermes-2", reward: 3, m1: 4, target: 2, skills: [["hermes_zetsu", "絶"], ["hermes_reed_flute", "葦笛"]],
    texts: { scene: "ひとりで、移動と眠りの技の使い方を確かめる。", final: "二つの使い方を、確かめ終えた。", done: "二つの使い方は、もう確かめた。" } };
const H3 = { name: "Hermes-3", reward: 5, m1: 6, story: true, target: 3, skills: H1.skills,
    texts: { scene: "稽古を想定して、三つの技をもう一段確かめる。", final: "三つの技の稽古を、終えた。", done: "三つの技の稽古は、もう終えた。" } };

const cases = lv3Cases({ number: 4, reward: 8, skills: H2.skills, base: H2, others: [H1, H2, H3],
    texts: { scene: "稽古を想定して、移動と眠りの技をもう一段確かめる。", final: "二つの技の稽古を、終えた。", done: "二つの技の稽古は、もう終えた。" } });

cases.test("開発用マップの全体: イベントは1〜10番(4つの組の報酬4件と、仮の条件の切り替え6件)。出現条件に本編のスイッチ・変数はなく、スクリプトは自分の組の仮の条件を書くだけ", () => {
    assert.deepEqual(MAP_FILE.events.map(e => e && e.id), [null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const events = MAP_FILE.events.filter(Boolean);
    for (const e of events) for (const p of e.pages) assert.ok(!p.conditions.switch1Valid && !p.conditions.switch2Valid && !p.conditions.variableValid, e.name);
    assert.ok(events.every(e => e.pages.every(p => p.list.every(c => ![117, 121, 201, 202, 203].includes(c.code)))), "共通イベント・スイッチ・移動の命令はない");
    const writes = events.flatMap(e => e.pages.flatMap(p => p.list.filter(c => c.code === 355 || c.code === 655).map(c => [e.id, c.parameters[0]])));
    const expected = [[2, 1, "B"], [4, 3, "B"], [6, 5, "B"], [7, 5, "C"], [9, 8, "B"], [10, 8, "C"]]
        .flatMap(([helper, reward, letter]) => [true, false].map(on => [helper, `$gameSelfSwitches.setValue([12, ${reward}, "${letter}"], ${on});`]));
    assert.deepEqual(writes, expected);
    const raises = events.flatMap(e => e.pages.flatMap(p => p.list.filter(c => c.code === 357).map(c => `${e.id}:${c.parameters[3].skillId}:${c.parameters[3].targetLevel}`)));
    assert.deepEqual(raises, ["1:hermes_sweep:2", "1:hermes_issen:2", "1:hermes_strength:2", "3:hermes_zetsu:2", "3:hermes_reed_flute:2",
        "5:hermes_sweep:3", "5:hermes_issen:3", "5:hermes_strength:3", "8:hermes_zetsu:3", "8:hermes_reed_flute:3"], "5技 × Lv2・Lv3 が1回ずつ");
});

console.log(`passed ${cases.count()}`);
