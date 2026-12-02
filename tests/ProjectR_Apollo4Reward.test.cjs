"use strict";
// Stage 5-B4-4d: Apollo-4 の報酬イベント(竪琴・月桂冠の Lv3)。開発用マップ DEV_Apollo1Reward(data/Map013.json)の7番と8番。
// 実エンジン(本物の Game_Interpreter + 全plugin)で、実際のマップファイルのイベントを、決定キー(このプロジェクトは F)で実行する。
// Map013 は開発専用。公開(配布用の出力)の前に除外または削除する(経路がないことの確認は、Apollo-1 のテストが Map013 の全イベントについて行う)。
// 出現条件は2つ: 7番のセルフスイッチB(Apollo の指輪の入手の仮の代わり)と、変数101(Tsukune の通信ランク)が10以上。どちらも報酬イベントの仮の条件で、指輪の解放ランクは決めていない。
// そのうえで、台本が「所持」と「技ごとの保存レベルが Lv2 以上」を確かめる。Lv1 の技は呼ばずに飛ばし(完了にしない)、Lv1 から Lv3 へは上げない。本編の別の区切りは使わない。
// 台本の検査と実行の補助は、Hermes の報酬テストと共通の tests/ProjectR_HermesRewardFixture.cjs。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { read, json, VAR, clone, hasLevel, branchOf, skillIds, level, setLevel, calls, giveToAlly, giveBack, snapshot, diff, save, load } = F;

const MAP = 13, RING = "apollo", REWARD = 7, STAND_IN = 8;
const RANK_VAR = 101, MIN_RANK = 10, TSUKUNE = "tsukune_kurage_celestial";
const SKILLS = [["apollo_lyre_rhythm", "竪琴"], ["apollo_laurel_wreath", "月桂冠"]];                                                   // 資料 4.8 節の配分表の順
const A1_SKILLS = [["apollo_golden_volley", "黄金の矢"], ["apollo_eros_arrow", "エロスの矢"], ["apollo_plague_rain", "疫病の矢"]];       // Apollo-1(Lv2)・Apollo-3(Lv3)の技
const MAP_FILE = json("data/Map013.json");
const suite = F({ reward: REWARD, standIn: STAND_IN, skills: SKILLS, target: 3, ringId: RING, mapId: MAP, rankGate: { variableId: RANK_VAR, min: MIN_RANK }, storyGate: false });
const apollo1 = F({ reward: 1, standIn: 2, skills: A1_SKILLS, ringId: RING, mapId: MAP });                                             // Lv2 の組(Apollo-1)
const apollo2 = F({ reward: 3, standIn: 4, skills: SKILLS, ringId: RING, mapId: MAP, rankGate: { variableId: RANK_VAR, min: 7 } });   // Lv2 の組(Apollo-2。同じ2技の Lv2)
const apollo3 = F({ reward: 5, standIn: 6, skills: A1_SKILLS, target: 3, ringId: RING, mapId: MAP, rankGate: { variableId: RANK_VAR, min: 9 }, storyGate: false });
const { IDS, rewardList, checkReward, checkStandIn, world, talk, levels, selfSwitch, pageOf, raisedText, raisedEntries } = suite;
const N = SKILLS.length, ALL1 = IDS.map(() => 1), ALL2 = IDS.map(() => 2), ALL3 = IDS.map(() => 3);
const TEXTS = { scene: "Tsukune と、合わせる回数と守る場所を、自分で選ぶ。", final: "合わせる回数と守る場所を、決め終えた。", done: "合わせる回数と守る場所は、もう決めた。" };
const A1_DONE = "三つの矢の使い方は、もう確かめた。", A2_DONE = "音と根の道筋は、もう決めた。", A3_DONE = "三つの矢の選び方は、もう決めた。";
const NO_SKILL = "Lv2 の技がないので、まだ確かめられません。", INCOMPLETE = "そろっていない技があるので、完了にしません。";
const skipText = label => `${label}は Lv2 がまだなので、今回は飛ばします。`;
const TOGGLE = { on: "入手の代わりを ON にしました。", off: "入手の代わりを OFF にしました。" };
const DONE_RUN = [TEXTS.scene, ...SKILLS.map(s => raisedText(s[1])), TEXTS.final];
const short = id => id.replace("apollo_", "");
const ALL_CALLS = IDS.map(id => `${short(id)}=1`);
const otherSkillCount = 25 - N;

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }
const selfKey = (event, ch) => `self.${MAP},${event},${ch}`;
const rankOf = w => w.ctx.$gameVariables.value(RANK_VAR);
const setRank = (w, n) => { w.ctx.$gameVariables.setValue(RANK_VAR, n); w.frames(3); };
const setLevels = (w, list) => list.forEach((n, i) => setLevel(w, IDS[i], n));
// どの呼び出しも、呼ぶ前の保存レベルがちょうど 2(Lv1 から Lv3 へは上げない)
const onlyFromLv2 = (w, from = 0) => assert.ok(w.calls.slice(from).every(c => c.levelBefore === 2), "呼ぶのは Lv2 の技だけ " + JSON.stringify(w.calls));

// ---------------------------------------------------------------- データ ----------------------------------------------------------------
test("資料とゲーム内の定義: 2技の ID・名前・指輪・最大Lv 3 と、Lv3 で足される値が、強化の対象25技と配分表のとおり。似た名前の旧カードは対象外。変数101 は Tsukune の通信ランク", () => {
    const w = world({ prereq: false });
    assert.equal(skillIds(w).length, 25);
    for (const [id, name] of SKILLS) {
        const definition = w.ctx.ProjectRCardDeck.definitions.card(id), balance = w.ctx.$dataProjectRCardBalance.cards[id];
        assert.deepEqual([skillIds(w).includes(id), definition.ringId, definition.maxLevel, balance.name, level(w, id)], [true, RING, 3, name, 1], id);
    }
    const cards = json("data/ProjectR_CardBalance.json").cards;
    assert.deepEqual(IDS.map(id => cards[id].levels["3"]), [{ maxPresses: 5 }, { projectileWall: 1 }]);
    assert.equal(cards[IDS[0]].levels["1"].maxPresses, 3, "Lv1 の入力回数は 3");
    assert.equal(cards[IDS[0]].constants.rhythmSeconds, 3, "リズムの時間は 3 秒");
    assert.ok(w.ctx.ProjectRCardDeck.definitions.card("apollo_lyre_calm") && !skillIds(w).includes("apollo_lyre_calm"), "旧カード apollo_lyre_calm は強化の対象でない");
    const design = read("docs/ProjectR_HeroineCommunicationDesign.md").split("\n");
    assert.ok(design.some(l => l.startsWith("| Apollo-4 | 調べと月桂樹の支え | Lv3 | 竪琴、月桂冠 | 2 | 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 101 が 10 以上 | Tsukune |")), "配分表の Apollo-4");
    for (const [id, name, words] of [[IDS[0], "竪琴", ["3 秒の間に選べる音符 3→5 回"]], [IDS[1], "月桂冠", ["根が敵の遠距離攻撃を壁で防ぐ"]]]) {
        const row = design.find(l => l.startsWith(`| ${name}(\`${id}\`) | Lv3 |`));
        assert.ok(row && row.includes("Apollo-4: 指輪を主人公が所持、同じ技の Lv2 を取得済み、変数 101 が 10 以上 |"), name + " の行と前提条件");
        for (const word of words) assert.ok(row.includes(word), name + " " + word);
    }
    const entry = w.ctx.ProjectRCommunicationRank.entries().find(e => e.key === TSUKUNE);
    assert.deepEqual([entry.valid, entry.variableId, entry.maxRank], [true, RANK_VAR, 10]);
});

test("データ: 7番(報酬)と8番(切り替え)は、Apollo-1・Apollo-2・Apollo-3 の6つと別のイベント。1ページ目の出現条件は「7番のセルフスイッチB」と「変数101が10以上」だけ、2ページ目はセルフスイッチA だけ。指輪やランクを書き換える命令はない", () => {
    assert.deepEqual(MAP_FILE.events.slice(0, 9).map(e => e && e.id), [null, 1, 2, 3, 4, 5, 6, REWARD, STAND_IN]);
    assert.deepEqual([MAP_FILE.events[REWARD].name, MAP_FILE.events[STAND_IN].name], ["Apollo4_Reward", "DEV_Gate_StandIn_Apollo4"]);
    const names = MAP_FILE.events.filter(Boolean).map(e => e.name), spots = MAP_FILE.events.filter(Boolean).map(e => `${e.x},${e.y}`);
    assert.deepEqual([new Set(names).size, new Set(spots).size], [names.length, spots.length], "名前と位置は重ならない");
    const conditions = p => [p.conditions.selfSwitchValid && p.conditions.selfSwitchCh, p.conditions.variableValid && [p.conditions.variableId, p.conditions.variableValue],
        p.conditions.switch1Valid || p.conditions.switch2Valid || p.conditions.itemValid || p.conditions.actorValid, p.trigger];
    assert.deepEqual(MAP_FILE.events[REWARD].pages.map(conditions), [["B", [RANK_VAR, MIN_RANK], false, 0], ["A", false, false, 0]]);
    assert.deepEqual(MAP_FILE.events[1].pages.map(conditions), [["B", false, false, 0], ["A", false, false, 0]], "Apollo-1 の出現条件は変わっていない");
    assert.deepEqual(MAP_FILE.events[3].pages.map(conditions), [["B", [RANK_VAR, 7], false, 0], ["A", false, false, 0]], "Apollo-2 の出現条件は変わっていない");
    assert.deepEqual(MAP_FILE.events[5].pages.map(conditions), [["B", [RANK_VAR, 9], false, 0], ["A", false, false, 0]], "Apollo-3 の出現条件は変わっていない");
    assert.deepEqual(MAP_FILE.events[REWARD].pages[1].list.map(c => c.code), [101, 401, 0], "完了後のページは台詞だけ");
    const mine = [REWARD, STAND_IN].flatMap(i => MAP_FILE.events[i].pages.flatMap(p => p.list));
    assert.deepEqual([...new Set(mine.filter(c => c.code === 357).map(c => c.parameters[0] + "." + c.parameters[1]))], ["ProjectR_RingRewards.RaiseSkillLevel"]);
    assert.ok(mine.every(c => c.code !== 201 && c.code !== 121));
    assert.ok(mine.filter(c => c.code === 122).every(c => c.parameters[0] === VAR && c.parameters[1] === VAR), "変数の操作は 0109 だけ");
    assert.ok(!/assignRingToPlayer|AcquireRing|RaiseRankToMinimum|ReadRank|\$gameVariables/.test(JSON.stringify([MAP_FILE.events[REWARD], MAP_FILE.events[STAND_IN]])));
    for (const word of ["変数101が10以上", "報酬イベントの仮の条件", "指輪の解放ランクを決めたものではありません", "ProjectR_Apollo4Reward.test.cjs", "ProjectR_Apollo3Reward.test.cjs", "ProjectR_Apollo2Reward.test.cjs"]) assert.ok(MAP_FILE.note.includes(word), "メモ欄: " + word);
    assert.ok(!/[<>]/.test(MAP_FILE.note), "プラグインが読むメモのタグは付けない");
    const w = world(), map = w.ctx.$gameMap, walkable = (x, y) => [2, 4, 6, 8].some(d => map.isPassable(x, y, d));
    for (const event of MAP_FILE.events.filter(Boolean)) assert.ok(walkable(event.x, event.y) && walkable(event.x, event.y + 1), event.name + " の位置とその手前");
});

// ---------------------------------------------------------------- 台本 ----------------------------------------------------------------
test("台本の検査: 所持 → Lv2 の技がある → 場面 → 技ごと(Lv3 未満 → Lv2 取得済み → 0109 = 0 → 呼ぶ → 結果 1 と Lv3)→ 全技 → 完了。切り替えはテストプレイ専用で、13番の7番のセルフスイッチB だけを書く", () => {
    assert.deepEqual(checkReward(rewardList), []);
    assert.deepEqual(checkStandIn(MAP_FILE.events[STAND_IN].pages[0].list), []);
    const helperPages = MAP_FILE.events[STAND_IN].pages;
    assert.equal(helperPages.length, 1);
    assert.deepEqual([helperPages[0].conditions.selfSwitchValid, helperPages[0].conditions.variableValid, helperPages[0].trigger], [false, false, 0]);
    assert.ok(helperPages[0].list.every(c => c.code !== 123 && !(c.code === 111 && c.parameters[0] === 2)));
    assert.deepEqual(MAP_FILE.events[REWARD].pages.flatMap(p => p.list.filter(c => c.code === 123).map(c => c.parameters)), [["A", 0]], "報酬イベントが自分で書くのは A だけ");
    assert.ok(!MAP_FILE.events[REWARD].pages[0].list.some(c => c.code === 111 && c.parameters[0] === 2), "区切り(セルフスイッチの条件分岐)は使わない");
    const text = JSON.stringify([MAP_FILE.events[REWARD], MAP_FILE.events[STAND_IN]]);
    assert.ok(!/hermes|ヘルメース|M1|\[12, \d|\[13, [1-6],/.test(text), "Hermes・Apollo-1〜3 のセルフスイッチは書かない");
    for (const [id] of A1_SKILLS) assert.ok(!text.includes(id), "Apollo-1・Apollo-3 の技を参照しない: " + id);
    for (const [, event] of text.matchAll(/setValue\(\[13, (\d+),/g)) assert.equal(Number(event), REWARD, "ほかのイベントのセルフスイッチを書かない");
});

test("台本の検査の検出力: ID・順番・0109・中断・完了の位置・Lv2 の確認の抜けや違い・所持の確認の抜けや違い・ランクの操作や条件の追加・区切りの追加・切り替えの行き先違いを見つける", () => {
    const replaceAll = (list, from, to) => JSON.parse(JSON.stringify(list).split(from).join(to));
    const find = (list, parameter) => list.findIndex(c => c.code === 111 && c.parameters[1] === parameter);
    const blockRange = (list, id) => { const start = find(list, `!(${hasLevel(id, 3)})`); return [start, branchOf(list, start).end]; };
    const removeBranch = (list, at) => { list.splice(at, branchOf(list, at).end - at + 1); return list; };
    const unwrapPrerequisite = (list, id) => {                      // Lv2 の確認を外して、直接呼ぶ(= Lv1 から Lv3 に上げられてしまう)
        const at = find(list, hasLevel(id, 2)), pre = branchOf(list, at);
        list.splice(at, pre.end - at + 1, ...pre.then.filter((c, i) => i < pre.then.length - 1).map(c => ({ ...c, indent: c.indent - 1 })));
        return list;
    };
    const other = "apollo_golden_volley";
    const OWN = '!ProjectRCardDeck.hasPlayerRing("apollo")';
    const mutations = {
        "呼び出しの ID だけ別の組の技": list => { list.find(c => c.code === 357).parameters[3].skillId = other; return list; },
        "1つ目の技をすべて別の組の技に": list => replaceAll(list, IDS[0], other),
        "1つ目の技をすべて旧カードに": list => replaceAll(list, IDS[0], "apollo_lyre_calm"),
        "存在しない ID": list => replaceAll(list, IDS[1], IDS[1] + "x"),
        "技の順番が逆": list => { const [a, b] = blockRange(list, IDS[0]), [c, d] = blockRange(list, IDS[1]); return [...list.slice(0, a), ...list.slice(c, d + 1), ...list.slice(a, b + 1), ...list.slice(d + 1)]; },
        "技を1つ削る": list => { const [a, b] = blockRange(list, IDS[1]); list.splice(a, b - a + 1); return list; },
        "0109 = 0 がない": list => { list.splice(list.findIndex(c => c.code === 122), 1); return list; },
        "目標レベルが 2": list => { list.find(c => c.code === 357).parameters[3].targetLevel = "2"; return list; },
        "失敗しても中断しない": list => { list.splice(list.map(c => c.code).lastIndexOf(115), 1); return list; },
        "完了の記録が最後の台詞より前": list => { const i = list.findIndex(c => c.code === 123), [mark] = list.splice(i, 1); list.splice(i - 2, 0, mark); return list; },
        "本編のスイッチを操作する": list => { list.splice(1, 0, { code: 121, indent: 0, parameters: [1, 1, 0] }); return list; },
        "Lv2 の確認がない(Lv1 から直接 Lv3)": list => unwrapPrerequisite(list, IDS[0]),
        "Lv2 の確認が Lv1 以上": list => { list[find(list, hasLevel(IDS[0], 2))].parameters[1] = hasLevel(IDS[0], 1); return list; },
        "Lv2 の確認が別の技": list => { list[find(list, hasLevel(IDS[1], 2))].parameters[1] = hasLevel(IDS[0], 2); return list; },
        "Lv2 がまだの側でも呼ぶ": list => { const at = find(list, hasLevel(IDS[0], 2)), elseAt = list.findIndex((c, i) => i > at && c.code === 411 && c.indent === list[at].indent), call = list.find(c => c.code === 357); list.splice(elseAt + 1, 0, { ...call, indent: list[elseAt].indent + 1 }); return list; },
        "Lv2 の技が無いときの中断がない": list => removeBranch(list, list.findIndex(c => c.code === 111 && String(c.parameters[1]).startsWith("!(((") && String(c.parameters[1]).includes(") || ("))),
        "所持の確認がない": list => removeBranch(list, find(list, OWN)),
        "所持の確認が Hermes の指輪": list => replaceAll(list, '\\"apollo\\"', '\\"hermes\\"'),
        "所持の確認が最初でない": list => { const [a, b] = [find(list, OWN), branchOf(list, find(list, OWN)).end], at = list.findIndex(c => c.code === 101 && c.indent === 0); const block = list.splice(a, b - a + 1); list.splice(at - (b - a + 1), 0, ...block); return list; },
        "通信ランクを書き換える": list => { list.splice(6, 0, { code: 122, indent: 0, parameters: [RANK_VAR, RANK_VAR, 0, 0, 10] }); return list; },
        "台本の中でランクの条件を足す": list => { list.splice(6, 0, { code: 111, indent: 0, parameters: [1, RANK_VAR, 0, 9, 1] }, { code: 412, indent: 0, parameters: [] }); return list; },
        "区切り(セルフスイッチC)の確認を足す": list => { list.splice(6, 0, { code: 111, indent: 0, parameters: [2, "C", 1] }, { code: 115, indent: 1, parameters: [] }, { code: 412, indent: 0, parameters: [] }); return list; }
    };
    for (const [label, mutate] of Object.entries(mutations)) {
        const mutated = mutate(clone(rewardList));
        assert.notDeepEqual(mutated, rewardList, "変えられた: " + label);
        assert.ok(checkReward(mutated).length > 0, label);
    }
    for (const target of [`[13, 1, "B"]`, `[13, 3, "B"]`, `[13, 5, "B"]`, `[$gameMap.mapId(), 7, "B"]`, `[13, 7, "A"]`, `[13, 7, "C"]`]) {
        const helper = clone(MAP_FILE.events[STAND_IN].pages[0].list);
        for (const c of helper) if (c.code === 355) c.parameters[0] = c.parameters[0].replace(`[13, 7, "B"]`, target);
        assert.ok(checkStandIn(helper).length > 0, "切り替えの行き先 " + target);
    }
});

test("型の比較: Lv2 の組(Apollo-2。同じ2技)の型に「Lv2 の技がある確認」「技ごとの Lv2 の確認」を足した形。強化の本体・所持の確認・完了の部分は同じ形。切り替えイベントは Apollo-3 と同じ形", () => {
    const find = (list, parameter) => list.findIndex(c => c.code === 111 && c.parameters[1] === parameter);
    const slice = (list, at) => list.slice(at, branchOf(list, at).end + 1);
    const OWN = '!ProjectRCardDeck.hasPlayerRing("apollo")';
    assert.deepEqual(slice(rewardList, find(rewardList, OWN)), slice(apollo2.rewardList, find(apollo2.rewardList, OWN)), "所持の確認は同じ");
    const bodies = new Set();
    for (const [i, [id, label]] of SKILLS.entries()) {
        const lv2 = branchOf(apollo2.rewardList, find(apollo2.rewardList, `!(${hasLevel(id, 2)})`)).then;
        const pre = branchOf(rewardList, find(rewardList, hasLevel(IDS[i], 2)));
        const lv3 = pre.then.map(c => ({ ...c, indent: c.indent - 1 }));
        const normalized = JSON.parse(JSON.stringify(lv3).split("Lv3").join("Lv2").split(".level >= 3").join(".level >= 2").split('"targetLevel":"3"').join('"targetLevel":"2"'));
        assert.deepEqual(normalized, lv2, `${label} の強化の本体`);
        bodies.add(JSON.stringify(lv3).split(IDS[i]).join("<ID>").split(label).join("<名前>"));
        assert.deepEqual(pre.otherwise.map(c => c.code), [101, 401, 0], "Lv2 がまだの側は、案内だけ");
    }
    assert.equal(bodies.size, 1, "技ごとの本体はすべて同じ形");
    const ending = (list, ids, target) => list.slice(find(list, ids.map(id => `(${hasLevel(id, target)})`).join(" && "))).map(c => [c.code, c.indent, c.code === 111 ? "<全技>" : c.code === 401 ? "<台詞>" : c.parameters]);
    assert.deepEqual(ending(rewardList, IDS, 3), ending(apollo2.rewardList, IDS, 2), "最後の確認・最後の台詞・完了の記録の形は同じ");
    const shape = (event, rewardId) => JSON.stringify(MAP_FILE.events[event].pages[0].list.map(c => [c.code, c.indent, [401, 108, 408].includes(c.code) ? "<文>" : c.code === 355 ? c.parameters[0].replace(`[13, ${rewardId}, "B"]`, "<行き先>") : c.parameters]));
    assert.equal(shape(STAND_IN, REWARD), shape(6, 5), "切り替えイベントは、行き先と文章のほかは同じ");
    // 同じ形の Apollo-3(3技)とも、技ごとの本体は同じ
    const [id3, label3] = A1_SKILLS[0], body3 = JSON.stringify(branchOf(apollo3.rewardList, find(apollo3.rewardList, hasLevel(id3, 2))).then.map(c => ({ ...c, indent: c.indent - 1 }))).split(id3).join("<ID>").split(label3).join("<名前>");
    assert.deepEqual([...bodies], [body3], "Apollo-3 と同じ技ごとの本体");
});

// ---------------------------------------------------------------- 出現条件 ----------------------------------------------------------------
test("ランクの境目: 0・5・7・8・9 ではイベントが出ず(Apollo-3 の9では出ない)、F を押しても何も起きない。10 で出て完了する。どの場合も変数101 は書き換えない", () => {
    for (const rank of [0, 5, 7, 8, 9]) {
        const w = world({ rank }), before = snapshot(w);
        assert.equal(pageOf(w), -1, "ランク " + rank);
        assert.deepEqual([talk(w), w.calls.length, levels(w), diff(before, snapshot(w)), rankOf(w)], [[], 0, ALL2, [], rank], "ランク " + rank);
    }
    const w = world({ rank: 10 });
    assert.equal(pageOf(w), 0);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), rankOf(w)], [ALL3, true, 10]);
});

test("通信ランクのコマンドで 9 → 10 にすると出る。開くのは変数101 だけで、ほかのヒロインの変数では開かない", () => {
    const w = world({ rank: 9 }), api = w.ctx.ProjectRCommunicationRank;
    for (const id of [102, 103, 104]) w.ctx.$gameVariables.setValue(id, 10);
    w.frames(3);
    assert.equal(pageOf(w), -1);
    assert.equal(api.raiseRankToMinimum({ characterKey: TSUKUNE, minimumRank: 10 }).ok, true);
    w.frames(3);
    assert.deepEqual([rankOf(w), pageOf(w)], [10, 0]);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A")], [ALL3, true]);
    const alone = world({ rank: 10 });
    assert.deepEqual([[102, 103, 104].map(id => alone.ctx.$gameVariables.value(id)), pageOf(alone)], [[0, 0, 0], 0], "ほかのヒロインのランクは不要");
});

test("出現条件の独立: ランクが足りていても、7番の仮の入手の代わりが OFF なら出ない。Apollo-1〜3・Hermes の切り替えや、ほかのマップや文字の同じ番号のセルフスイッチでは開かない。7番を開けても Apollo-1〜3 は開かない", () => {
    const w = world({ standIn: false, rank: 10 }), ctx = w.ctx;
    assert.equal(ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
    for (const key of [[13, 1, "B"], [13, 3, "B"], [13, 5, "B"], [13, 2, "B"], [13, 4, "B"], [13, 6, "B"], [13, 8, "B"], [13, 7, "C"], [13, 7, "D"], [12, 7, "B"], [4, 7, "B"]]) ctx.$gameSelfSwitches.setValue(key, true);
    w.frames(3);
    const before = snapshot(w);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length, diff(before, snapshot(w))], [-1, [], 0, []]);
    ctx.$gameSelfSwitches.setValue([13, 7, "B"], true); w.frames(3);
    assert.equal(pageOf(w), 0);
    const only = world({ standIn: true, rank: 10 });                                           // 7番の B だけ ON(rank 10)なら、Apollo-1〜3 は開かない
    assert.deepEqual([pageOf(only, 1), pageOf(only, 3), pageOf(only, 5), pageOf(only)], [-1, -1, -1, 0]);
});

test("仮の入手の切り替え(8番): テストプレイ以外では何も変えない。テストプレイで変わるのは7番のセルフスイッチB だけで、指輪は渡さず、ランクも変えない。別のマップへ写して実行しても同じ", () => {
    const normal = world({ standIn: false, ring: false, rank: 9 }), kept = snapshot(normal);
    assert.deepEqual(talk(normal, { target: STAND_IN }), ["開発用のイベントです。テストプレイでだけ使えます。"]);
    assert.deepEqual([pageOf(normal), diff(kept, snapshot(normal))], [-1, []]);
    const w = world({ standIn: false, ring: false, playtest: true, rank: 9 }), before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 2 });
    assert.deepEqual(diff(before, snapshot(w)), [], "やめる");
    assert.equal(talk(w, { target: STAND_IN, choose: 0 }).pop(), TOGGLE.on);
    assert.deepEqual([diff(before, snapshot(w)), pageOf(w), rankOf(w), w.ctx.ProjectRCardDeck.hasPlayerRing(RING), w.calls.length], [[`${selfKey(REWARD, "B")}: - -> true`], -1, 9, false, 0], "ランク9 のままでは出ない");
    setRank(w, 10);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length, selfSwitch(w, "A")], [0, ["アポロンの指輪を持っていない。"], 0, false], "入手の代わりが ON でも、所持がなければ強化しない");
    assert.equal(talk(w, { target: STAND_IN, choose: 1 }).pop(), TOGGLE.off);
    assert.equal(pageOf(w), -1);
    assert.deepEqual(suite.runStandInElsewhere(), [`${MAP},${REWARD},B`]);
});

test("指輪の所持: ランクが足りて Lv2 でも、持っていなければ(ほかの指輪を持っていても)案内だけ。仲間が持っていれば戻すよう案内し、戻せば受け取れる。どちらも強化を呼ばず、何も変えない", () => {
    const none = world({ ring: false });
    assert.equal(none.ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
    setLevels(none, ALL2); none.frames(2);
    const before = snapshot(none);
    assert.deepEqual(talk(none), ["アポロンの指輪を持っていない。"]);
    assert.deepEqual([none.calls.length, levels(none), selfSwitch(none, "A"), diff(before, snapshot(none))], [0, ALL2, false, []]);
    const ally = world(); giveToAlly(ally, RING); const held = snapshot(ally);
    assert.deepEqual(talk(ally), ["アポロンの指輪を主人公へ戻してから。"]);
    assert.deepEqual([ally.calls.length, diff(held, snapshot(ally))], [0, []]);
    giveBack(ally, RING); talk(ally);
    assert.deepEqual([calls(ally), levels(ally), selfSwitch(ally, "A")], [ALL_CALLS, ALL3, true]);
    onlyFromLv2(ally);
});

// ---------------------------------------------------------------- Lv2 の前提 ----------------------------------------------------------------
test("Lv2 の前提: 2技とも Lv1 なら、場面の前で終わる。何も呼ばず、何も変えない(Lv1 から Lv3 へは上げない)", () => {
    const w = world({ prereq: false }), before = snapshot(w);
    assert.deepEqual(levels(w), ALL1);
    assert.deepEqual(talk(w), [NO_SKILL]);
    assert.deepEqual([w.calls.length, levels(w), selfSwitch(w, "A"), diff(before, snapshot(w))], [0, ALL1, false, []]);
});

test(`Lv2 の前提(混在): 一部だけ Lv2 の全 ${2 ** N - 2} 通りで、Lv2 の技だけが Lv3 になり、Lv1 の技は Lv1 のまま。完了にしない。残りを Lv2 にしてから話すと、残りだけを上げて完了する`, () => {
    for (let mask = 1; mask < 2 ** N - 1; mask++) {
        const start = IDS.map((_, i) => (mask & (1 << i) ? 2 : 1)), label = `Lv ${start.join("/")}`;
        const w = world({ prereq: false }); setLevels(w, start);
        const messages = talk(w);
        assert.deepEqual(messages, [TEXTS.scene, ...SKILLS.map((s, i) => (start[i] === 2 ? raisedText(s[1]) : skipText(s[1]))), INCOMPLETE], label);
        assert.deepEqual(calls(w), IDS.filter((_, i) => start[i] === 2).map(id => `${short(id)}=1`), label);
        assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [start.map(n => (n === 2 ? 3 : 1)), false, 0], label);
        const from = w.calls.length;
        assert.deepEqual([talk(w).includes(INCOMPLETE), w.calls.length], [true, from], label + ": もう一度話しても Lv1 の技は呼ばない");
        load(w, save(w));
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [start.map(n => (n === 2 ? 3 : 1)), false], label + ": 途中の状態がセーブ・ロードで残る");
        IDS.forEach((id, i) => { if (start[i] === 1) setLevel(w, id, 2); });
        assert.deepEqual(talk(w), [TEXTS.scene, ...SKILLS.filter((_, i) => start[i] === 1).map(s => raisedText(s[1])), TEXTS.final], label + ": 残り");
        assert.deepEqual(calls(w).slice(from), IDS.filter((_, i) => start[i] === 1).map(id => `${short(id)}=1`), label);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [ALL3, true], label);
        onlyFromLv2(w);
    }
});

test("Lv2 の確認は呼ぶ直前: 前の台詞の間に次の技が Lv1 に戻ったら、呼ばずに飛ばす(完了にしない)", () => {
    for (let k = 0; k < N; k++) {
        const w = world(); let fired = false;
        const cue = k === 0 ? TEXTS.scene : raisedText(SKILLS[k - 1][1]);
        const messages = talk(w, { hook: text => { if (!fired && text.includes(cue)) { fired = true; setLevel(w, IDS[k], 1); } } });
        assert.ok(messages.includes(skipText(SKILLS[k][1])) && messages[messages.length - 1] === INCOMPLETE, `${k + 1}番目`);
        assert.deepEqual(calls(w), IDS.filter((_, i) => i !== k).map(id => `${short(id)}=1`));
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [IDS.map((_, i) => (i === k ? 1 : 3)), false]);
        onlyFromLv2(w);
    }
});

// ---------------------------------------------------------------- 実行 ----------------------------------------------------------------
test("初回の完了(切り替えイベントから操作): 表の順に Lv3 へ上げ、呼ぶ直前の 0109 は毎回 0。完了は最後の台詞が終わった後。変わるのは2技のレベルと7番のセルフスイッチA・B だけ", () => {
    const w = world({ standIn: false, playtest: true });
    w.ctx.$gameVariables.setValue(VAR, 1);
    const before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 0 });
    let duringFinal = null;
    const messages = talk(w, { hook: text => { if (text.includes(TEXTS.final)) duringFinal = selfSwitch(w, "A"); } });
    assert.deepEqual(messages, DONE_RUN);
    assert.deepEqual(calls(w), ALL_CALLS);
    assert.ok(w.calls.every(c => c.name === "RaiseSkillLevel" && c.before === 0), JSON.stringify(w.calls));
    onlyFromLv2(w);
    assert.equal(duringFinal, false, "最後の台詞の間は、まだ完了にしない");
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), rankOf(w)], [ALL3, true, 1, MIN_RANK]);
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `${selfKey(REWARD, "B")}: - -> true`].sort());
});

test("繰り返し: 完了後は何度話しかけても完了後の台詞だけで、強化を呼ばず、何も変えない。仮の入手の代わりを OFF にし、変数101 を直接下げても完了は残る", () => {
    const w = world(); talk(w);
    const after = snapshot(w);
    for (let i = 0; i < 3; i++) assert.deepEqual(talk(w), [TEXTS.done]);
    assert.deepEqual([w.calls.length, diff(after, snapshot(w))], [N, []]);
    w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], false); setRank(w, 0);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length], [1, [TEXTS.done], N]);
});

test("セーブとロード: ランク・仮の入手の代わり・レベル・完了の記録が保存される。強化の前のセーブを読むと、未完了に戻って、もう一度できる。ランク9 のセーブは、読んでも出ないまま", () => {
    const w = world(), early = save(w);
    talk(w);
    const done = save(w), after = snapshot(w);
    setRank(w, 0);
    load(w, done);
    assert.deepEqual([rankOf(w), levels(w), selfSwitch(w, "A"), selfSwitch(w, "B"), pageOf(w), w.ctx.ProjectRCardDeck.hasPlayerRing(RING)], [MIN_RANK, ALL3, true, true, 1, true]);
    assert.deepEqual([talk(w), w.calls.length], [[TEXTS.done], N]);
    assert.deepEqual(diff(after, snapshot(w)), []);
    load(w, early);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [ALL2, false, 0]);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), calls(w).slice(N)], [ALL3, true, ALL_CALLS]);
    onlyFromLv2(w);
    const low = world({ rank: 9 }), lowSave = save(low);
    setRank(low, 10); assert.equal(pageOf(low), 0);
    load(low, lowSave);
    assert.deepEqual([rankOf(low), pageOf(low), talk(low)], [9, -1, []]);
});

test("途中の失敗(指輪が仲間へ。-6): 1・2番目のどちらで失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", () => {
    for (let k = 0; k < N; k++) suite.partialFailure("ally", k, TEXTS);
});
test("途中の失敗(戦闘中。-4): 1・2番目のどちらで失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", () => {
    for (let k = 0; k < N; k++) suite.partialFailure("battle", k, TEXTS);
});

test("結果 1 と Lv3 の両方が必要(全部の技の位置): 結果だけ 1・結果 2・何もしない(前の 1 が残っていても)・失敗の値は、どれも中断して完了にしない", () => {
    const fakes = [
        ["結果は 1 だがレベルが 2 のまま", w => w.ctx.$gameVariables.setValue(VAR, 1), name => `${name}のレベルを確認できないので、ここで終わります。`, 1],
        ["結果が 2(レベルは上がらない)", w => w.ctx.$gameVariables.setValue(VAR, 2), name => `${name}を強化できないので、ここで終わります。`, 2],
        ["コマンドが何もしない", () => {}, name => `${name}を強化できないので、ここで終わります。`, 0],
        ["結果が -9", w => w.ctx.$gameVariables.setValue(VAR, -9), name => `${name}を強化できないので、ここで終わります。`, -9]];
    for (let k = 0; k < N; k++) for (const [label, effect, expected, after] of fakes) {
        const w = world(), tag = `${SKILLS[k][1]}: ${label}`;
        w.ctx.$gameVariables.setValue(VAR, 1);
        w.fake = (name, args) => { if (args.skillId !== IDS[k]) return false; effect(w); return true; };
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => [c.skillId, c.before, c.after]), IDS.slice(0, k + 1).map((id, i) => [id, 0, i < k ? 1 : after]), tag);
        assert.ok(messages[messages.length - 1].includes(expected(SKILLS[k][1])), tag + " " + messages[messages.length - 1]);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [IDS.map((_, i) => (i < k ? 3 : 2)), false], tag);
        w.fake = null; talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [ALL3, true], tag + " の後のやり直し");
    }
});

test("最後の台詞が終わる前に打ち切られた場合: 全技が上がっていても完了にしない。もう一度話すと、強化は呼ばず、最後の台詞の後で完了する", () => {
    const w = world();
    talk(w, { abortOn: TEXTS.final });
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), w.calls.length], [ALL3, false, 0, N]);
    assert.deepEqual([talk(w), w.calls.length, selfSwitch(w, "A"), pageOf(w)], [[TEXTS.scene, TEXTS.final], N, true, 1]);
});

test("すでに Lv3 の技: 呼ばず、下げない。全技 Lv3 なら、強化を呼ばずに場面と最後の台詞の後で完了する。Lv3 と Lv1 の混在でも Lv1 は呼ばない", () => {
    const some = world(); setLevel(some, IDS[0], 3);
    talk(some);
    assert.deepEqual([calls(some), levels(some), selfSwitch(some, "A")], [IDS.slice(1).map(id => `${short(id)}=1`), ALL3, true]);
    const all = world(); setLevels(all, ALL3);
    assert.deepEqual([talk(all), all.calls.length, levels(all), selfSwitch(all, "A")], [[TEXTS.scene, TEXTS.final], 0, ALL3, true]);
    const mixed = world(); setLevels(mixed, IDS.map((_, i) => (i === 0 ? 3 : 1)));
    assert.deepEqual([talk(mixed).pop(), mixed.calls.length, levels(mixed), selfSwitch(mixed, "A")], [INCOMPLETE, 0, IDS.map((_, i) => (i === 0 ? 3 : 1)), false]);
});

test(`ほかの${otherSkillCount}技とほかのデータ: レベルや所持がまちまちな状態(Apollo-1・Apollo-3 の技、ほかの指輪の技も含む)でも、対象の${N}技と完了の記録のほかは何も変わらない`, () => {
    const w = world(), d = w.ctx.ProjectRCardDeck, all = skillIds(w);
    const rest = all.filter(id => !IDS.includes(id));
    assert.deepEqual([all.length, rest.length], [25, otherSkillCount]);
    assert.ok(A1_SKILLS.every(([id]) => rest.includes(id)));
    rest.forEach((id, i) => setLevel(w, id, (i % 3) + 1));
    for (const id of rest.filter((_, i) => i % 4 === 0)) assert.equal(d.setCardOwned(id, true).ok, true, id);
    for (const ring of ["hermes", "janus", "athena"]) assert.equal(d.assignRingToPlayer(ring).ok, true, ring);
    for (const [id, value] of [[102, 4], [108, 4], [110, 5]]) w.ctx.$gameVariables.setValue(id, value);
    w.ctx.$gameSwitches.setValue(3, true); w.ctx.$gameParty.gainGold(500); w.frames(3);
    const before = snapshot(w), levelsBefore = rest.map(id => level(w, id));
    talk(w);
    assert.deepEqual(rest.map(id => level(w, id)), levelsBefore, `ほかの${otherSkillCount}技のレベル`);
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `var.${VAR}: - -> 1`].sort());
});

test("誤った技IDで実行した場合: 存在しない・大文字違い・旧カードは -2 で何も上げない。別の技を呼ぶ誤りは、Lv2 の確認を通っても対象の確認で中断するが、別の技は上がる(Lv1 からでも)ので、台本の検査で止める", () => {
    const editCall = to => event => { event.pages[0].list.find(c => c.code === 357).parameters[3].skillId = to; };
    for (const wrong of [IDS[0] + "x", "Apollo_Lyre_Rhythm", "apollo_lyre_calm", ""]) {
        const w = world({ edit: editCall(wrong) }), all = skillIds(w), before = all.map(id => level(w, id));
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => c.after), [-2], `"${wrong}"`);
        assert.deepEqual(all.map(id => level(w, id)), before, `"${wrong}" は何も上げない`);
        assert.ok(!selfSwitch(w, "A") && messages[messages.length - 1].includes(`${SKILLS[0][1]}を強化できない`), `"${wrong}"`);
    }
    const foreign = world({ edit: editCall("hermes_sweep") });         // Hermes の指輪を持っていない状態で、Hermes の技を呼んでしまう誤り
    talk(foreign);
    assert.deepEqual([foreign.calls.map(c => c.after), levels(foreign), level(foreign, "hermes_sweep"), selfSwitch(foreign, "A")], [[-6], ALL2, 1, false]);
    const other = "apollo_golden_volley", w = world({ edit: editCall(other) });     // 同じ指輪の別の組の技を呼んでしまう誤り
    talk(w);
    assert.deepEqual([calls(w), levels(w), selfSwitch(w, "A")], [[`${short(other)}=1`], ALL2, false], "対象の技のレベル確認で中断する");
    // コマンドは Lv2 を先に必須にしない(資料 4.6 節)。イベントの Lv2 の確認は「台本に書いた ID」を調べるので、呼び出しの ID の誤りは防げない
    assert.deepEqual([w.calls[0].levelBefore, level(w, other)], [1, 3], "誤った呼び出し先は Lv1 から Lv3 になってしまう");
    const mutated = clone(MAP_FILE.events[REWARD]); editCall(other)(mutated);
    assert.ok(checkReward(mutated.pages[0].list).length > 0, "台本の検査は見つける");
});

// ---------------------------------------------------------------- ほかの報酬との独立 ----------------------------------------------------------------
test("Lv2 の組からの流れ: Apollo-2 の前に Apollo-4 は進まない。Apollo-2 の完了は Apollo-4 の完了にならず、0109 に残った成功の値も成功にしない。その後で Apollo-4 が Lv3 にする。Apollo-2 を飛ばして技を Lv2 にした場合も、Apollo-4 は完了するが Apollo-2 は完了にならない", () => {
    const w = world({ prereq: false, rank: 10 });
    w.ctx.$gameSelfSwitches.setValue([MAP, 3, "B"], true); w.frames(2);
    assert.deepEqual([talk(w), w.calls.length, levels(w)], [[NO_SKILL], 0, ALL1]);
    apollo2.talk(w);
    assert.deepEqual([levels(w), apollo2.selfSwitch(w, "A"), selfSwitch(w, "A"), pageOf(w)], [ALL2, true, false, 0]);
    assert.equal(w.ctx.$gameVariables.value(VAR), 1, "0109 には Lv2 の組の成功の値が残っている");
    w.fake = () => true;
    assert.ok(talk(w).pop().includes(`${SKILLS[0][1]}を強化できない`), "残っていた 1 を成功と読まない");
    assert.deepEqual([levels(w), selfSwitch(w, "A")], [ALL2, false]);
    w.fake = null;
    const from = w.calls.length;
    assert.deepEqual(talk(w), DONE_RUN);
    onlyFromLv2(w, from);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), apollo2.selfSwitch(w, "A")], [ALL3, true, true]);
    assert.deepEqual([talk(w), apollo2.talk(w)], [[TEXTS.done], [A2_DONE]], "完了後の台詞もそれぞれ");
    const skipped = world({ rank: 10 });                                                       // Apollo-2 を通らず、技だけ Lv2(prereq の既定)
    assert.deepEqual([apollo2.pageOf(skipped), apollo2.selfSwitch(skipped, "A")], [-1, false]);
    talk(skipped);
    assert.deepEqual([skipped.calls.length, levels(skipped), selfSwitch(skipped, "A"), apollo2.selfSwitch(skipped, "A")], [N, ALL3, true, false]);
});

test("独立: Apollo-1・Apollo-2・Apollo-3・Apollo-4 の完了の記録は別々。1つを完了しても、ほかは完了にならない。順番を替えても、セーブ・ロードをはさんでも同じ。使うセルフスイッチは各組の A・B だけ", () => {
    const groups = [{ name: "Apollo-1", s: apollo1, reward: 1, done: A1_DONE }, { name: "Apollo-2", s: apollo2, reward: 3, done: A2_DONE },
        { name: "Apollo-3", s: apollo3, reward: 5, done: A3_DONE }, { name: "Apollo-4", s: suite, reward: 7, done: TEXTS.done }];
    const RANKS = [0, 7, 9, 10];                                                                // それぞれの組の下限(Apollo-1 はランク不要)。組ごとに、その下限ちょうどで実行する
    for (const order of [[0, 1, 2, 3], [1, 0, 3, 2], [0, 2, 1, 3], [1, 3, 0, 2]]) {           // Lv3 の組は、同じ技の Lv2 の組の後(Apollo-3 は Apollo-1 の後、Apollo-4 は Apollo-2 の後)
        const w = world({ prereq: false, rank: 10 });
        for (const g of groups) w.ctx.$gameSelfSwitches.setValue([MAP, g.reward, "B"], true);
        w.frames(2);
        const flags = () => groups.map(g => g.s.selfSwitch(w, "A") === true);
        const done = new Set();
        for (const i of order) {
            const g = groups[i];
            setRank(w, RANKS[i]);
            g.s.talk(w); done.add(i);
            assert.deepEqual(flags(), groups.map((_, j) => done.has(j)), `${order.join("→")}: ${g.name} の後`);
            load(w, save(w));
            assert.deepEqual(flags(), groups.map((_, j) => done.has(j)), `${order.join("→")}: ${g.name} のセーブ・ロードの後も別々`);
        }
        assert.deepEqual(groups.map(g => g.s.talk(w)), groups.map(g => [g.done]), "完了後の台詞もそれぞれ");
        assert.deepEqual(Object.keys(w.ctx.$gameSelfSwitches._data).sort(), groups.flatMap(g => ["A", "B"].map(ch => `${MAP},${g.reward},${ch}`)).sort(), "使うセルフスイッチは各組の A・B だけ");
        assert.deepEqual([IDS.map(id => level(w, id)), A1_SKILLS.map(([id]) => level(w, id))], [ALL3, [3, 3, 3]]);
    }
    const w = world({ prereq: false, rank: 10 });                                              // Lv2 の組を通らない場合は、Lv3 の組は何もしない(場面の前で終わる)
    for (const g of groups) w.ctx.$gameSelfSwitches.setValue([MAP, g.reward, "B"], true);
    w.frames(2);
    assert.deepEqual([apollo3.talk(w), talk(w)], [[NO_SKILL], [NO_SKILL]]);
    assert.deepEqual(groups.map(g => g.s.selfSwitch(w, "A") === true), [false, false, false, false]);
});

console.log(`passed ${passed}`);
