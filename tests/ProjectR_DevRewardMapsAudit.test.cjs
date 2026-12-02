"use strict";
// Stage 5-B4 最終監査: 5つの指輪の開発用報酬マップ(Map012〜016)を、設計書 docs/ProjectR_HeroineCommunicationDesign.md の「推奨する 20 イベントの配分」と突き合わせる。
//   設計書の表から、グループ・目標レベル・技(日本語名 → data/ProjectR_CardBalance.json の名前で ID に変換)・ランクの下限を読み取り、マップのデータと、実エンジンでの動きの両方を調べる。
//   各指輪の個別のテスト(ProjectR_Hermes*Reward / Apollo*Reward / Janus・Themis・AthenaReward)とは別に、設定表(Config)を使わず、設計書とデータだけから期待値を作る。
//   この監査は、開発用マップが「本編のゲームから到達できないこと」(場所移動・プラグイン・データの参照)も調べる。公開前の除外は tools/check_release_dev_maps.cjs(別のテスト)。
//   Node の自動確認であり、RPGツクールMZのエディタや実機(NW.js)でのテストプレイの代わりにはならない(手動確認は docs/ProjectR_Stage5B4_ReleaseChecklist.md)。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { json, read, level, save, load, buildWorld } = F;

const project = path.resolve(__dirname, "..");
const RINGS = ["hermes", "apollo", "janus", "themis", "athena"];
const MAPS = { hermes: 12, apollo: 13, janus: 14, themis: 15, athena: 16 };
const DEV_IDS = Object.values(MAPS);
const RANK_VAR = { apollo: 101, janus: 102, themis: 103, athena: 104 };
const RESULT_VAR = 109;
const pad = id => String(id).padStart(3, "0");
const mapData = id => json(`data/Map${pad(id)}.json`);
const plain = v => JSON.parse(JSON.stringify(v));

let passed = 0;
function test(name, fn) { const t0 = Date.now(); fn(); console.log(`ok ${++passed} - ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }

// ---------------------------------------------------------------- 設計書の表(期待値) ----------------------------------------------------------------
const design = read("docs/ProjectR_HeroineCommunicationDesign.md").split(/\r?\n/);
const tableStart = design.findIndex(l => l.startsWith("#### 推奨する 20 イベントの配分"));
assert.ok(tableStart > 0, "設計書に 20 イベントの配分の表がある");
const rows = [];
for (let i = tableStart + 1; i < design.length; i++) {
    const l = design[i];
    if (rows.length && !l.startsWith("|")) break;
    const c = l.split("|").map(s => s.trim());
    if (/^(Hermes|Apollo|Janus|Themis|Athena)-[1-4]$/.test(c[1])) rows.push(c);
}
const balance = json("data/ProjectR_CardBalance.json").cards;
const nameToId = (ring, name) => {
    const hits = Object.keys(balance).filter(id => id.startsWith(ring + "_") && balance[id].name === name);
    assert.equal(hits.length, 1, `${ring} の技「${name}」のIDが1つに決まる: ${hits}`);
    return hits[0];
};
const EXPECT = rows.map(c => {
    const [ring, n] = c[1].toLowerCase().split("-");
    const skills = c[4].split("、").map(name => [nameToId(ring, name), name]);
    const rank = /変数 (\d+) が (\d+) 以上/.exec(c[6]);
    return {
        name: c[1], ring, n: Number(n), target: Number(/^Lv(\d)$/.exec(c[3])[1]), skills, count: Number(c[5]),
        rank: rank ? { variableId: Number(rank[1]), min: Number(rank[2]) } : null,
        needsLv2: c[6].includes("同じ技の Lv2 を取得済み"), story: c[6].includes("追加の本編の区切り"), ownership: c[6].includes("指輪を主人公が所持")
    };
});
const groupsOf = ring => EXPECT.filter(g => g.ring === ring);

// ---------------------------------------------------------------- マップのデータの読み取り ----------------------------------------------------------------
const isRaise = c => c.code === 357 && c.parameters[0] === "ProjectR_RingRewards";
function rewardEvents(ring) {
    const m = mapData(MAPS[ring]);
    return m.events.filter(e => e && e.pages.some(p => p.list.some(isRaise)));
}
const commandsOf = e => e.pages[0].list;
const scriptOf = c => String(c.parameters[1]);
const hasLevelScript = (id, n) => `(ProjectRCardDeck.getPersistentData().cardOwnership["${id}"] || {}).level >= ${n}`;

test("設計書の表: 20 グループ・指輪ごとに 4 グループ・件数 3+2+3+2 = 10・合計 50 件", () => {
    assert.equal(EXPECT.length, 20);
    for (const ring of RINGS) assert.deepEqual(groupsOf(ring).map(g => [g.n, g.target, g.skills.length]), [[1, 2, 3], [2, 2, 2], [3, 3, 3], [4, 3, 2]], ring);
    assert.equal(EXPECT.reduce((s, g) => s + g.skills.length, 0), 50);
    for (const g of EXPECT) assert.equal(g.skills.length, g.count, g.name + " の件数の列と技の数");
    assert.deepEqual(EXPECT.filter(g => g.rank).map(g => `${g.name}:${g.rank.variableId}>=${g.rank.min}`),
        ["Apollo-2:101>=7", "Apollo-3:101>=9", "Apollo-4:101>=10", "Janus-2:102>=7", "Janus-3:102>=9", "Janus-4:102>=10", "Themis-2:103>=7", "Themis-3:103>=9", "Themis-4:103>=10", "Athena-2:104>=7", "Athena-3:104>=9", "Athena-4:104>=10"], "ランクの下限");
    assert.deepEqual(EXPECT.filter(g => g.story).map(g => g.name), ["Hermes-3", "Hermes-4"], "追加の本編の区切りがあるのは Hermes-3・4 だけ");
    for (const g of EXPECT) assert.equal(g.needsLv2, g.target === 3, g.name + " の Lv2 の前提は Lv3 の組だけ");
    for (const g of EXPECT) assert.equal(g.ownership, true, g.name + " は指輪の所持が前提");
    const ids = EXPECT.flatMap(g => g.skills.map(s => s[0]));
    assert.equal(new Set(ids).size, 25, "25 個の技。同じ技は Lv2 の組と Lv3 の組の 2 回だけ");
    for (const id of new Set(ids)) assert.equal(ids.filter(x => x === id).length, 2, id);
    for (const id of ids) assert.ok(balance[id].levels && balance[id].levels["2"] && balance[id].levels["3"], id + " は Lv2・Lv3 の数値表がある");
});

test("マップのデータ: MapInfos の名前と番号、5 マップ × 4 組の報酬イベントの技ID・目標レベル・順番(設計書の表のとおり)・50 件", () => {
    const infos = json("data/MapInfos.json");
    assert.deepEqual(DEV_IDS.map(id => [id, infos[id].name, infos[id].parentId]), [[12, "DEV_Hermes1Reward", 0], [13, "DEV_Apollo1Reward", 0], [14, "DEV_JanusReward", 0], [15, "DEV_ThemisReward", 0], [16, "DEV_AthenaReward", 0]]);
    let total = 0;
    for (const ring of RINGS) {
        const evs = rewardEvents(ring), groups = groupsOf(ring);
        assert.equal(evs.length, 4, ring + " の報酬イベントは 4 つ");
        evs.forEach((e, i) => {
            const g = groups[i];
            const calls = commandsOf(e).filter(isRaise);
            assert.deepEqual(calls.map(c => c.parameters[1]), calls.map(() => "RaiseSkillLevel"), g.name + ": 報酬のコマンドは RaiseSkillLevel だけ(指輪の入手などは呼ばない)");
            assert.deepEqual(calls.map(c => [c.parameters[3].skillId, Number(c.parameters[3].targetLevel)]), g.skills.map(s => [s[0], g.target]), `${g.name}: 技のID・目標レベル・順番`);
            for (const c of calls) assert.deepEqual([c.parameters[3].resultVariableId, c.parameters[3].completedSwitchId], [String(RESULT_VAR), "0"], g.name + ": 結果は変数 109 だけ。完了スイッチは使わない");
            total += calls.length;
        });
    }
    assert.equal(total, 50);
});

test("イベントの条件: ランクの下限(変数と値)・セルフスイッチ B / A・グローバルスイッチを使わない・Hermes の本編の区切りは C", () => {
    for (const ring of RINGS) {
        const evs = rewardEvents(ring), groups = groupsOf(ring);
        evs.forEach((e, i) => {
            const g = groups[i], [p0, p1] = e.pages, c0 = p0.conditions, c1 = p1.conditions;
            assert.equal(e.pages.length, 2, g.name + ": 2 ページ");
            assert.deepEqual([c0.selfSwitchValid, c0.selfSwitchCh, c0.switch1Valid, c0.switch2Valid, c0.itemValid, c0.actorValid], [true, "B", false, false, false, false], g.name + ": 1ページ目はセルフスイッチ B だけ(仮の取得条件)");
            assert.deepEqual([c0.variableValid, c0.variableValid ? c0.variableId : null, c0.variableValid ? c0.variableValue : null], g.rank ? [true, g.rank.variableId, g.rank.min] : [false, null, null], g.name + ": ランクの下限");
            assert.deepEqual([c1.selfSwitchValid, c1.selfSwitchCh, c1.variableValid, c1.switch1Valid, c1.switch2Valid], [true, "A", false, false, false], g.name + ": 2ページ目(完了後)はセルフスイッチ A");
            const storyGate = commandsOf(e).some(c => c.code === 111 && c.parameters[0] === 2 && c.parameters[1] === "C");
            assert.equal(storyGate, g.story, g.name + ": 仮の区切り(セルフスイッチ C)");
            if (g.rank) assert.equal(g.rank.variableId, RANK_VAR[ring]);
        });
    }
});

test("台本の流れ: 最初に指輪の所持の確認 → (Lv3)Lv2 の取得済みの確認 → 技ごとに「変数109を0に戻す → 呼び出し → 結果1と目標レベルの確認」→ 最後の1回だけセルフスイッチ A を ON", () => {
    for (const ring of RINGS) {
        rewardEvents(ring).forEach((e, i) => {
            const g = groupsOf(ring)[i], list = commandsOf(e);
            const firstRaise = list.findIndex(isRaise), ownership = list.findIndex(c => c.code === 111 && c.parameters[0] === 12 && scriptOf(c) === `!ProjectRCardDeck.hasPlayerRing("${ring}")`);
            assert.ok(ownership >= 0 && ownership < firstRaise, g.name + ": 指輪の所持の確認が最初の呼び出しより前");
            const beforeOwnership = list.slice(0, ownership).filter(c => ![108, 408].includes(c.code));                       // 本編の区切りの確認(条件分岐 + 「まだ」の台詞 + 中断)だけ
            assert.ok(beforeOwnership.every(c => [0, 111, 101, 401, 115, 412].includes(c.code)) && beforeOwnership.filter(c => c.code === 111).length === (g.story ? 1 : 0) && beforeOwnership.filter(c => c.code === 115).length === (g.story ? 1 : 0), g.name + ": 所持の確認より前に実行するのは(あれば)本編の区切りの確認と中断だけ");
            const anyLv2 = `!(${g.skills.map(s => `(${hasLevelScript(s[0], 2)})`).join(" || ")})`;
            const anyAt = list.findIndex(c => c.code === 111 && c.parameters[0] === 12 && scriptOf(c) === anyLv2);
            assert.equal(anyAt >= 0 && anyAt < firstRaise, g.needsLv2, g.name + ": Lv3 の組は、どの技も Lv2 でないなら始めない確認がある");
            list.forEach((c, k) => {
                if (!isRaise(c)) return;
                const id = c.parameters[3].skillId;
                assert.deepEqual([list[k - 1].code, list[k - 1].parameters.slice(0, 5)], [122, [RESULT_VAR, RESULT_VAR, 0, 0, 0]], `${g.name} ${id}: 呼び出しの直前に変数 109 を 0 に戻す`);
                const guard = list[k - 2];
                assert.equal(guard.code, 111, `${g.name} ${id}: 直前の確認`);
                assert.equal(scriptOf(guard), g.target === 3 ? hasLevelScript(id, 2) : `!(${hasLevelScript(id, 2)})`,`${g.name} ${id}: Lv3 は「その技の Lv2 を取得済み」、Lv2 は「Lv2 に届いていない」場合だけ呼ぶ`);
                const after = list.slice(k + 1, k + 40);
                const check = after.find(x => x.code === 111 && x.parameters[0] === 1 && x.parameters[1] === RESULT_VAR);
                assert.ok(check, `${g.name} ${id}: 結果の変数 109 を確かめる`);
                assert.ok(after.some(x => x.code === 111 && x.parameters[0] === 12 && scriptOf(x) === hasLevelScript(id, g.target)), `${g.name} ${id}: 目標レベルに届いたことを保存データで確かめる`);
            });
            const done = list.map((c, k) => [c, k]).filter(([c]) => c.code === 123);
            assert.deepEqual(done.map(([c]) => c.parameters.slice(0, 2)), [["A", 0]], g.name + ": セルフスイッチ A を ON にするのは 1 回だけ");
            assert.ok(done[0][1] > list.map((c, k) => isRaise(c) ? k : -1).filter(k => k >= 0).pop(), g.name + ": 完了は最後の呼び出しより後");
        });
    }
});

test("開発用の切り替えイベント(M1・本編の区切りの代わり): テストプレイ専用で、書き込むのは同じマップの報酬イベントのセルフスイッチ B / C だけ", () => {
    for (const ring of RINGS) {
        const m = mapData(MAPS[ring]), rewardIds = rewardEvents(ring).map(e => e.id);
        const helpers = m.events.filter(e => e && !rewardIds.includes(e.id));
        assert.equal(helpers.length, ring === "hermes" ? 6 : 4, ring + " の切り替えイベントの数");
        for (const e of helpers) {
            const list = e.pages.flatMap(p => p.list);
            assert.equal(e.pages.length, 1);
            assert.ok(list.some(c => c.code === 111 && c.parameters[0] === 12 && scriptOf(c) === "!$gameTemp.isPlaytest()"), e.name + ": テストプレイ以外では何もしない");
            const scripts = list.filter(c => c.code === 355 || c.code === 655).map(c => String(c.parameters[0]));
            for (const s of scripts) {
                const w = /^\$gameSelfSwitches\.setValue\(\[(\d+), (\d+), "([BC])"\], (true|false)\);$/.exec(s);
                assert.ok(w, e.name + ": 書き込む内容が決まった形: " + s);
                assert.ok(Number(w[1]) === MAPS[ring] && rewardIds.includes(Number(w[2])), e.name + ": 同じマップの報酬イベントだけ");
                assert.ok(w[3] === "B" || ring === "hermes", e.name + ": C は Hermes だけ");
            }
            assert.ok(scripts.length > 0, e.name);
        }
        const writes = helpers.flatMap(e => e.pages.flatMap(p => p.list)).filter(c => c.code === 355).map(c => /\[\d+, (\d+), "([BC])"\], true/.exec(String(c.parameters[0]))).filter(Boolean).map(m => m[1] + m[2]).sort();
        const need = rewardIds.map(id => id + "B").concat(ring === "hermes" ? [5, 8].map(id => id + "C") : []).sort();
        assert.deepEqual(writes, need, ring + ": 切り替えイベントが ON にするのは、各報酬イベントの B(と Hermes-3・4 の C)だけ");
        const globalSwitchWrites = m.events.filter(Boolean).flatMap(e => e.pages.flatMap(p => p.list)).filter(c => c.code === 121);
        assert.deepEqual(globalSwitchWrites, [], ring + ": グローバルスイッチを書き換えない");
    }
});

// ---------------------------------------------------------------- 実エンジンでの動き ----------------------------------------------------------------
const SUITE = {};
for (const ring of RINGS) {
    const evs = rewardEvents(ring);
    SUITE[ring] = groupsOf(ring).map((g, i) => ({
        ...g, reward: evs[i].id,
        suite: F({ reward: evs[i].id, standIn: evs[i].id + 1, skills: g.skills, target: g.target, ringId: ring, mapId: MAPS[ring], rankGate: g.rank, storyGate: g.story })
    }));
}
const ALL_IDS = RINGS.flatMap(r => groupsOf(r).slice(0, 2).flatMap(g => g.skills.map(s => s[0])));
const prepare = (ring, { rank = 10, ownRing = true } = {}) => {
    const G = SUITE[ring], w = G[0].suite.world({ ring: ownRing, prereq: false });
    if (RANK_VAR[ring]) w.ctx.$gameVariables.setValue(RANK_VAR[ring], rank);
    for (const g of G) { w.ctx.$gameSelfSwitches.setValue([MAPS[ring], g.reward, "B"], true); if (g.story) w.ctx.$gameSelfSwitches.setValue([MAPS[ring], g.reward, "C"], true); }
    w.frames(3);
    return w;
};
const levelsOf = (w, ids) => ids.map(id => level(w, id));
const raiseCalls = w => w.calls.filter(c => c.name === "RaiseSkillLevel");
const A = (G, w) => G.map(g => g.suite.selfSwitch(w, "A"));
const run = (G, w, ns) => ns.forEach(n => G[n - 1].suite.talk(w));

test("実エンジン(5 指輪を順に): 4 組を順に実行 → 途中でセーブ・ロード → 5 技が Lv1 → Lv2 → Lv3。ほかの指輪の技・ほかのマップのセルフスイッチは変わらず、呼び出しは 1 指輪につき 10 回すべて結果 1", () => {
    let carried = {}, calls = 0;
    for (const ring of RINGS) {
        const G = SUITE[ring], own = G.flatMap(g => g.skills.map(s => s[0])).filter((x, i, a) => a.indexOf(x) === i), others = ALL_IDS.filter(id => !own.includes(id));
        let w = prepare(ring);
        for (const [id, v] of Object.entries(carried)) w.ctx.ProjectRCardDeck.setCardLevel(id, v);                       // 先の指輪の結果を引き継いだ世界(指輪どうしが影響しないことの確認)
        const before = levelsOf(w, others), swBefore = JSON.stringify(Object.keys(w.ctx.$gameSelfSwitches._data).filter(k => !k.startsWith(MAPS[ring] + ",")));
        assert.deepEqual(levelsOf(w, own), own.map(() => 1), ring + ": 最初は Lv1");
        run(G, w, [1, 2]);
        assert.deepEqual([levelsOf(w, own), A(G, w)], [own.map(() => 2), [true, true, false, false]], ring + ": 1・2 組目の後は Lv2");
        assert.equal(raiseCalls(w).length, 5, ring + ": 1・2 組目の呼び出しは 5 回");
        assert.ok(raiseCalls(w).every(c => c.after === 1 && c.levelBefore === 1), ring + ": 結果は 1、呼び出す前は Lv1");
        calls += 5;
        const text = save(w);
        w = prepare(ring); load(w, text);                                                                              // 保存データから読み直した世界で続ける
        assert.deepEqual([levelsOf(w, own), A(G, w)], [own.map(() => 2), [true, true, false, false]], ring + ": セーブ・ロードの後も、Lv2 と完了の記録が残る");
        w.calls = [];
        run(G, w, [1, 2]);                                                                                           // 完了済みのイベントは、もう呼び出さない
        assert.deepEqual([raiseCalls(w).length, levelsOf(w, own)], [0, own.map(() => 2)], ring + ": 完了後の再実行は何も変えない");
        run(G, w, [3, 4]);
        assert.deepEqual([levelsOf(w, own), A(G, w)], [own.map(() => 3), [true, true, true, true]], ring + ": 3・4 組目の後は Lv3");
        assert.equal(raiseCalls(w).length, 5, ring + ": 3・4 組目の呼び出しは 5 回");
        assert.ok(raiseCalls(w).every(c => c.after === 1 && c.levelBefore === 2), ring + ": 結果は 1、呼び出す前の保存レベルは 2(Lv1 → Lv3 はない)");
        calls += 5;
        assert.deepEqual(levelsOf(w, others), before, ring + ": ほかの指輪の技は変わらない");
        assert.equal(JSON.stringify(Object.keys(w.ctx.$gameSelfSwitches._data).filter(k => !k.startsWith(MAPS[ring] + ","))), swBefore, ring + ": ほかのマップのセルフスイッチは変わらない");
        const text2 = save(w), w2 = prepare(ring); load(w2, text2);
        assert.deepEqual([levelsOf(w2, own), A(G, w2)], [own.map(() => 3), [true, true, true, true]], ring + ": 最後のセーブ・ロードでも Lv3 と完了が残る");
        for (const id of own) carried[id] = 3;
    }
    assert.equal(Object.keys(carried).length, 25);
    assert.equal(calls, 50, "Lv2 の 25 回 + Lv3 の 25 回 = 合計 50 件。すべて結果 1");
});

test("実エンジン(組の独立): 2 組目 → 4 組目だけ実行しても、1・3 組目は完了にならず、その技は Lv1 のまま。続けて 1 → 3 組目を実行すると全部そろう", () => {
    for (const ring of RINGS) {
        const G = SUITE[ring], setA = G[0].skills.map(s => s[0]), setB = G[1].skills.map(s => s[0]), w = prepare(ring);
        run(G, w, [2, 4]);
        assert.deepEqual([levelsOf(w, setA), levelsOf(w, setB), A(G, w)], [setA.map(() => 1), setB.map(() => 3), [false, true, false, true]], ring + ": 2・4 組目だけ");
        run(G, w, [1, 3]);
        assert.deepEqual([levelsOf(w, setA), levelsOf(w, setB), A(G, w)], [setA.map(() => 3), setB.map(() => 3), [true, true, true, true]], ring + ": 全部そろう");
    }
});

test("実エンジン(前提): 3 組目は、同じ技の Lv2 の前(1 組目の前)には進まない / 指輪を持っていなければ何も上がらない / ランクの下限の手前では出現しない", () => {
    for (const ring of RINGS) {
        const G = SUITE[ring];
        let w = prepare(ring);
        const set3 = G[2].skills.map(s => s[0]);
        G[2].suite.talk(w);
        assert.deepEqual([levelsOf(w, set3), G[2].suite.selfSwitch(w, "A"), raiseCalls(w).length], [set3.map(() => 1), false, 0], ring + ": Lv2 の前に Lv3 の組は進まない");
        w = prepare(ring, { ownRing: false });
        const ids = G.flatMap(g => g.skills.map(s => s[0])), before = levelsOf(w, ids);
        G[0].suite.talk(w); G[1].suite.talk(w);
        assert.deepEqual([levelsOf(w, ids), A(G, w), raiseCalls(w).length], [before, [false, false, false, false], 0], ring + ": 指輪を持っていない");
        if (!RANK_VAR[ring]) continue;
        for (const g of G.filter(g => g.rank)) {
            const t = prepare(ring, { rank: g.rank.min - 1 }), pageLow = g.suite.pageOf(t);
            t.ctx.$gameVariables.setValue(g.rank.variableId, g.rank.min); t.frames(3);
            assert.deepEqual([pageLow, g.suite.pageOf(t)], [-1, 0], `${g.name}: ランク ${g.rank.min - 1} では出現せず、${g.rank.min} で出現する`);
        }
    }
});

// ---------------------------------------------------------------- 本編からの到達の可否 ----------------------------------------------------------------
const walk = (value, visit, trail = "") => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, visit, trail + "[" + i + "]"));
    else if (value && typeof value === "object") for (const k of Object.keys(value)) walk(value[k], visit, trail + "." + k);
    visit(value, trail);
};
const dataFiles = fs.readdirSync(path.join(project, "data")).filter(f => f.endsWith(".json"));
const normalMaps = dataFiles.filter(f => /^Map\d+\.json$/.test(f) && !DEV_IDS.includes(Number(f.slice(3, 6))));

test("到達できない(データ): 本編のマップ・コモンイベント・敵グループの場所移動は、開発用マップへ向かわない。変数で行き先を決める移動もない。開始位置・乗り物の開始位置も開発用マップではない", () => {
    const hits = [], variable = [];
    const scan = (list, where) => { for (const c of list || []) if (c.code === 201) (c.parameters[0] === 0 ? (DEV_IDS.includes(c.parameters[1]) ? hits : []) : variable).push(where); };
    for (const f of normalMaps) for (const e of json("data/" + f).events.filter(Boolean)) for (const p of e.pages) scan(p.list, `${f} ev${e.id}`);
    json("data/CommonEvents.json").filter(Boolean).forEach(c => scan(c.list, "CommonEvent" + c.id));
    json("data/Troops.json").filter(Boolean).forEach(t => t.pages.forEach(p => scan(p.list, "Troop" + t.id)));
    assert.deepEqual([hits, variable], [[], []]);
    const sys = json("data/System.json");
    assert.ok([sys.startMapId, sys.boat.startMapId, sys.ship.startMapId, sys.airship.startMapId].every(id => !DEV_IDS.includes(id)), "開始位置");
    // 開発用マップの出口もない(開発用マップの中の場所移動もない)
    for (const id of DEV_IDS) for (const e of mapData(id).events.filter(Boolean)) for (const p of e.pages) assert.ok(!p.list.some(c => c.code === 201), `Map${id} ev${e.id}`);
});

test("到達できない(データ・スクリプト): 本編のイベント・コモンイベントのスクリプトとプラグインコマンドが、場所移動や開発用マップの番号を使っていない", () => {
    const sources = [];
    for (const f of normalMaps) for (const e of json("data/" + f).events.filter(Boolean)) for (const p of e.pages) sources.push([`${f} ev${e.id}`, p.list]);
    json("data/CommonEvents.json").filter(Boolean).forEach(c => sources.push(["CommonEvent" + c.id, c.list]));
    const found = { transferScripts: [], devMapArgs: [], battleMap: [] };
    for (const [where, list] of sources) for (const c of list) {
        if (c.code === 355 || c.code === 655 || (c.code === 111 && c.parameters[0] === 12)) {
            const s = scriptOfAny(c);
            if (/reserveTransfer|setupTransfer|performTransfer|\$gameMap\.setup|SceneManager\.(goto|push)\(\s*Scene_Map/.test(s)) found.transferScripts.push(where + ": " + s.slice(0, 80));
        }
        if (c.code === 357) walk(c.parameters[3] || {}, (v, trail) => { if (/map/i.test(trail) && /^\d+$/.test(String(v)) && DEV_IDS.includes(Number(v))) found.devMapArgs.push(`${where} ${c.parameters[0]}.${c.parameters[1]}${trail}=${v}`); });
        if (c.code === 357 && c.parameters[3] && c.parameters[3].battleMapId !== undefined) found.battleMap.push(Number(c.parameters[3].battleMapId));
    }
    assert.deepEqual([found.transferScripts, found.devMapArgs], [[], []]);
    assert.ok(found.battleMap.every(id => !DEV_IDS.includes(id)), "戦闘の移動先(battleMapId)に開発用の報酬マップはない: " + found.battleMap);
});
function scriptOfAny(c) { return String(c.code === 111 ? c.parameters[1] : c.parameters[0]); }

test("到達できない(プラグイン): 場所移動を始める箇所(reserveTransfer / setupTransfer)は既知の 4 つのプラグインだけで、行き先は固定の番号(テスト用アリーナ 4・5、SOUL ステージ 6、SOUL テスト入口の設定 7)か戦闘マップの指定(battleMapId)。performTransfer を包むだけのプラグインは移動を始めない", () => {
    const plugins = path.join(project, "js", "plugins"), found = {};
    for (const f of fs.readdirSync(plugins).filter(f => f.endsWith(".js"))) {
        const n = (fs.readFileSync(path.join(plugins, f), "utf8").match(/\breserveTransfer\(|\bsetupTransfer\(/g) || []).length;
        if (n) found[f] = n;
    }
    assert.deepEqual(found, {
        "ProjectR_CombatTestArena.js": 1, "ProjectR_FieldCombat.js": 2, "ProjectR_SoulBattleStage.js": 1, "ProjectR_SoulTestEntry.js": 2
    }, "新しく場所移動を行うプラグインが増えたら、行き先が開発用の報酬マップ(12〜16)にならないか確認して、この一覧を更新する");
    const src = f => fs.readFileSync(path.join(plugins, f), "utf8");
    assert.deepEqual([/ARENA_MAP_ID = (\d+)/.exec(src("ProjectR_CombatTestArena.js"))[1], /TRANSFER_ROOM_MAP_ID = (\d+)/.exec(src("ProjectR_CombatTestArena.js"))[1], /STAGE_MAP_ID = (\d+)/.exec(src("ProjectR_SoulBattleStage.js"))[1]], ["4", "5", "6"]);
    assert.match(src("ProjectR_SoulTestEntry.js"), /mapId: int\(params\.TestMapId, 7, 1\)/, "SOUL テスト入口の既定の行き先は 7");
    const params = new Function("var $plugins; " + read("js/plugins.js").replace(/^[\s\S]*?var \$plugins\s*=/, "$plugins =") + "; return $plugins;")();
    const entry = params.find(p => p.name === "ProjectR_SoulTestEntry");
    assert.ok(!entry || !DEV_IDS.includes(Number((entry.parameters || {}).TestMapId)), "SOUL テスト入口の設定");
    for (const p of params) walk(p.parameters || {}, (v, trail) => { if (/map/i.test(trail) && /^\d+$/.test(String(v))) assert.ok(!DEV_IDS.includes(Number(v)), `plugins.js ${p.name}${trail}=${v}`); });
    // 戦闘マップへの移動(FieldCombat)は、MapInfos にある番号なら受け付ける。報酬マップは、いまは MapInfos にあるため受け付けうる → データで指定がないことを上の確認で守る(下の注)
    assert.match(src("ProjectR_FieldCombat.js"), /const validMap = id => Number\.isInteger\(id\) && id > 0 && .*!!\$dataMapInfos\[id\]/);
});

test("到達できない(開発用マップの印): 各マップのメモに【開発用マップ】と公開前の除外の手順がある", () => {
    for (const id of DEV_IDS) {
        const note = mapData(id).note;
        assert.ok(note.startsWith("【開発用マップ】本編からは移動できません。"), `Map${id} のメモ`);
        assert.ok(note.includes(`MapInfos の${id}番を除外または削除`), `Map${id} の除外の指示`);
    }
});

console.log(`passed ${passed}`);
