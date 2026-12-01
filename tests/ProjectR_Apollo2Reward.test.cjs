"use strict";
// Stage 5-B4-4b: Apollo-2 の報酬イベント(竪琴・月桂冠の Lv2)。開発用マップ DEV_Apollo1Reward(data/Map013.json)の3番と4番。
// 実エンジン(本物の Game_Interpreter + 全plugin)で、実際のマップファイルのイベントを、決定キー(このプロジェクトは F)で実行する。
// Map013 は開発専用。公開(配布用の出力)の前に除外または削除する(経路がないことの確認は、Apollo-1 のテストが Map013 の全イベントについて行う)。
// 出現条件は2つ: 3番のセルフスイッチB(Apollo の指輪の入手の仮の代わり)と、変数101(Tsukune の通信ランク)が7以上。どちらも報酬イベントの仮の条件で、指輪の解放ランクは決めていない。
// 台本の検査と実行の補助は、Hermes の報酬テストと共通の tests/ProjectR_HermesRewardFixture.cjs。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { read, json, VAR, TARGET, clone, hasLevel, branchOf, skillIds, level, setLevel, calls, giveToAlly, giveBack, snapshot, diff, raisedEntries, save, load, raisedText } = F;

const MAP = 13, RING = "apollo", REWARD = 3, STAND_IN = 4;
const RANK_VAR = 101, MIN_RANK = 7, TSUKUNE = "tsukune_kurage_celestial";
const SKILLS = [["apollo_lyre_rhythm", "竪琴"], ["apollo_laurel_wreath", "月桂冠"]];      // 資料 4.8 節の配分表の順
const A1_SKILLS = [["apollo_golden_volley", "黄金の矢"], ["apollo_eros_arrow", "エロスの矢"], ["apollo_plague_rain", "疫病の矢"]];
const MAP_FILE = json("data/Map013.json");
const suite = F({ reward: REWARD, standIn: STAND_IN, skills: SKILLS, ringId: RING, mapId: MAP, rankGate: { variableId: RANK_VAR, min: MIN_RANK } });
const apollo1 = F({ reward: 1, standIn: 2, skills: A1_SKILLS, ringId: RING, mapId: MAP });   // Apollo-1(型の比較と、独立の確認に使う)
const { IDS, rewardList, checkReward, checkStandIn, world, talk, levels, selfSwitch, pageOf } = suite;
const SCENE = "Tsukune と、そろえる音と根の道筋を決める。", FINAL = "音と根の道筋を、決め終えた。", DONE_TALK = "音と根の道筋は、もう決めた。";
const A1_DONE_TALK = "三つの矢の使い方は、もう確かめた。";
const TOGGLE = { on: "入手の代わりを ON にしました。", off: "入手の代わりを OFF にしました。" };
const ALL_CALLS = ["lyre_rhythm=1", "laurel_wreath=1"];

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }
const selfKey = (event, ch) => `self.${MAP},${event},${ch}`;
const rankOf = w => w.ctx.$gameVariables.value(RANK_VAR);
const setRank = (w, n) => { w.ctx.$gameVariables.setValue(RANK_VAR, n); w.frames(3); };

// ---------------------------------------------------------------- データ ----------------------------------------------------------------
test("資料とゲーム内の定義: 2技の ID・名前・指輪・最大Lv が、強化の対象25技と配分表のとおり。Lv2 で足される値は、配分表の説明の値。似た名前の旧カードは対象外。変数101 は Tsukune の通信ランク", () => {
    const w = world();
    assert.equal(skillIds(w).length, 25);
    for (const [id, name] of SKILLS) {
        const definition = w.ctx.ProjectRCardDeck.definitions.card(id), balance = w.ctx.$dataProjectRCardBalance.cards[id];
        assert.deepEqual([skillIds(w).includes(id), definition.ringId, definition.maxLevel, balance.name, level(w, id)], [true, RING, 3, name, 1], id);
    }
    const cards = json("data/ProjectR_CardBalance.json").cards;
    assert.deepEqual(IDS.map(id => cards[id].levels["2"]), [{ screenWide: 1, cleanse: 1 }, { speedBonus: 0.2, thornDamagePerSecond: 30 }]);
    assert.ok(w.ctx.ProjectRCardDeck.definitions.card("apollo_lyre_calm") && !skillIds(w).includes("apollo_lyre_calm"), "旧カード apollo_lyre_calm は強化の対象でない");
    const design = read("docs/ProjectR_HeroineCommunicationDesign.md").split("\n");
    assert.ok(design.some(l => l.startsWith("| Apollo-2 | 調べと月桂樹の支え | Lv2 | 竪琴、月桂冠 | 2 | 指輪を主人公が所持、変数 101 が 7 以上 | Tsukune |")), "配分表の Apollo-2");
    for (const [id, name, words] of [[IDS[0], "竪琴", ["同じ音符", "画面全体", "異常状態を解除"]], [IDS[1], "月桂冠", ["移動速度 +20%", "毎秒 30 ダメージ"]]]) {
        const row = design.find(l => l.startsWith(`| ${name}(\`${id}\`) | Lv2 |`));
        assert.ok(row && row.includes("Apollo-2: 指輪を主人公が所持、変数 101 が 7 以上 |"), name + " の行と前提条件");
        for (const word of words) assert.ok(row.includes(word), name + " " + word);
    }
    const entry = w.ctx.ProjectRCommunicationRank.entries().find(e => e.key === TSUKUNE);
    assert.deepEqual([entry.valid, entry.variableId, entry.maxRank], [true, RANK_VAR, 10]);
});

test("データ: 3番(報酬)と4番(切り替え)は、Apollo-1 の2つと別のイベント。1ページ目の出現条件は「3番のセルフスイッチB」と「変数101が7以上」だけ、2ページ目はセルフスイッチA だけ。指輪やランクを書き換える命令はない", () => {
    assert.deepEqual(MAP_FILE.events.slice(0, 5).map(e => e && e.id), [null, 1, 2, REWARD, STAND_IN]);
    assert.deepEqual([MAP_FILE.events[REWARD].name, MAP_FILE.events[STAND_IN].name], ["Apollo2_Reward", "DEV_Gate_StandIn_Apollo2"]);
    const names = MAP_FILE.events.filter(Boolean).map(e => e.name), spots = MAP_FILE.events.filter(Boolean).map(e => `${e.x},${e.y}`);
    assert.deepEqual([new Set(names).size, new Set(spots).size], [names.length, spots.length]);
    const conditions = p => [p.conditions.selfSwitchValid && p.conditions.selfSwitchCh, p.conditions.variableValid && [p.conditions.variableId, p.conditions.variableValue],
        p.conditions.switch1Valid || p.conditions.switch2Valid || p.conditions.itemValid || p.conditions.actorValid, p.trigger];
    assert.deepEqual(MAP_FILE.events[REWARD].pages.map(conditions), [["B", [RANK_VAR, MIN_RANK], false, 0], ["A", false, false, 0]]);
    assert.deepEqual(MAP_FILE.events[1].pages.map(conditions), [["B", false, false, 0], ["A", false, false, 0]], "Apollo-1 の出現条件にランクはない");
    assert.deepEqual(MAP_FILE.events[REWARD].pages[1].list.map(c => c.code), [101, 401, 0], "完了後のページは台詞だけ");
    const mine = [REWARD, STAND_IN].flatMap(i => MAP_FILE.events[i].pages.flatMap(p => p.list));
    assert.deepEqual([...new Set(mine.filter(c => c.code === 357).map(c => c.parameters[0] + "." + c.parameters[1]))], ["ProjectR_RingRewards.RaiseSkillLevel"]);
    assert.ok(mine.every(c => c.code !== 201 && c.code !== 121));
    assert.ok(mine.filter(c => c.code === 122).every(c => c.parameters[0] === VAR && c.parameters[1] === VAR), "変数の操作は 0109 だけ");
    assert.ok(!/assignRingToPlayer|AcquireRing|RaiseRankToMinimum|ReadRank|\$gameVariables/.test(JSON.stringify([MAP_FILE.events[REWARD], MAP_FILE.events[STAND_IN]])));
    for (const word of ["変数101が7以上", "報酬イベントの仮の条件", "指輪の解放ランクを決めたものではありません", "変数101を書き換えません", "ProjectR_Apollo2Reward.test.cjs"]) assert.ok(MAP_FILE.note.includes(word), "メモ欄: " + word);
    const w = world(), map = w.ctx.$gameMap, walkable = (x, y) => [2, 4, 6, 8].some(d => map.isPassable(x, y, d));
    for (const event of MAP_FILE.events.filter(Boolean)) assert.ok(walkable(event.x, event.y + 1), event.name + " の手前");
});

// ---------------------------------------------------------------- 台本 ----------------------------------------------------------------
test("台本の検査: 技の順番(竪琴 → 月桂冠)と ID・呼ぶ直前の 0109 = 0・結果 1 と目標レベルの確認・失敗で中断・完了は最後の台詞の後。切り替えはテストプレイ専用で、13番の3番のセルフスイッチB だけを書く", () => {
    assert.deepEqual(checkReward(rewardList), []);
    assert.deepEqual(checkStandIn(MAP_FILE.events[STAND_IN].pages[0].list), []);
    const helperPages = MAP_FILE.events[STAND_IN].pages;
    assert.equal(helperPages.length, 1);
    assert.equal(helperPages[0].conditions.selfSwitchValid, false);
    assert.equal(helperPages[0].conditions.variableValid, false);
    assert.ok(helperPages[0].list.every(c => c.code !== 123 && !(c.code === 111 && c.parameters[0] === 2)));
    assert.deepEqual(MAP_FILE.events[REWARD].pages.flatMap(p => p.list.filter(c => c.code === 123).map(c => c.parameters)), [["A", 0]], "報酬イベントが自分で書くのは A だけ");
    const text = JSON.stringify([MAP_FILE.events[REWARD], MAP_FILE.events[STAND_IN]]);
    assert.ok(!/hermes|ヘルメース|M1|\[12, \d|\[13, 1,/.test(text), "Hermes と Apollo-1 のセルフスイッチは書かない");
    for (const [id] of A1_SKILLS) assert.ok(!text.includes(id), "Apollo-1 の技を参照しない: " + id);
});

test("台本の検査の検出力: 別の技(旧カードを含む)の ID・順番の入れ替え・技の欠け・所持の確認の指輪違い・0109 を戻さない・中断がない・完了の位置・ランクの操作や条件の追加・切り替えの行き先違いを見つける", () => {
    const replaceAll = (list, from, to) => JSON.parse(JSON.stringify(list).split(from).join(to));
    const blockRange = (list, id) => { const start = list.findIndex(c => c.code === 111 && c.parameters[1] === `!(${hasLevel(id, TARGET)})`); return [start, branchOf(list, start).end]; };
    const mutations = {
        "呼び出しの ID だけ別の技": list => { list.find(c => c.code === 357).parameters[3].skillId = "apollo_eros_arrow"; return list; },
        "確認・呼び出し・最後の確認のすべてを旧カード": list => replaceAll(list, "apollo_lyre_rhythm", "apollo_lyre_calm"),
        "確認・呼び出し・最後の確認のすべてを Apollo-1 の技": list => replaceAll(list, "apollo_laurel_wreath", "apollo_plague_rain"),
        "存在しない ID": list => replaceAll(list, "apollo_laurel_wreath", "apollo_laurel_wreth"),
        "技の順番が逆": list => { const [a, b] = blockRange(list, IDS[0]), [c, d] = blockRange(list, IDS[1]); return [...list.slice(0, a), ...list.slice(c, d + 1), ...list.slice(a, b + 1), ...list.slice(d + 1)]; },
        "技を1つ削る": list => { const [a, b] = blockRange(list, IDS[1]); list.splice(a, b - a + 1); return list; },
        "所持の確認が Hermes の指輪": list => replaceAll(list, '\\"apollo\\"', '\\"hermes\\"'),
        "0109 = 0 がない": list => { list.splice(list.findIndex(c => c.code === 122), 1); return list; },
        "目標レベルが 3": list => { list.find(c => c.code === 357).parameters[3].targetLevel = "3"; return list; },
        "失敗しても中断しない": list => { list.splice(list.map(c => c.code).lastIndexOf(115), 1); return list; },
        "完了の記録が最後の台詞より前": list => { const i = list.findIndex(c => c.code === 123), [mark] = list.splice(i, 1); list.splice(i - 2, 0, mark); return list; },
        "通信ランクを書き換える": list => { list.splice(4, 0, { code: 122, indent: 0, parameters: [RANK_VAR, RANK_VAR, 0, 0, 10] }); return list; },
        "台本の中でランクの条件を足す": list => { list.splice(4, 0, { code: 111, indent: 0, parameters: [1, RANK_VAR, 0, 6, 1] }, { code: 412, indent: 0, parameters: [] }); return list; }
    };
    for (const [label, mutate] of Object.entries(mutations)) {
        const mutated = mutate(clone(rewardList));
        assert.notDeepEqual(mutated, rewardList, "変えられた: " + label);
        assert.ok(checkReward(mutated).length > 0, label);
    }
    for (const target of [`[13, 1, "B"]`, `[$gameMap.mapId(), 3, "B"]`, `[13, 3, "A"]`]) {
        const helper = clone(MAP_FILE.events[STAND_IN].pages[0].list);
        for (const c of helper) if (c.code === 355) c.parameters[0] = c.parameters[0].replace(`[13, 3, "B"]`, target);
        assert.ok(checkStandIn(helper).length > 0, "切り替えの行き先 " + target);
    }
});

test("型の比較: 所持の確認・技ごとのまとまり・完了の部分・切り替えイベントは、ID・名前・台詞・行き先を置き換えると、確認済みの Apollo-1 と同じ形", () => {
    const parts = (list, skills) => {
        const own = list.findIndex(c => c.code === 111 && c.parameters[1] === `!ProjectRCardDeck.hasPlayerRing("${RING}")`);
        const blocks = skills.map(([id, label]) => {
            const start = list.findIndex(c => c.code === 111 && c.parameters[1] === `!(${hasLevel(id, TARGET)})`);
            return JSON.stringify(list.slice(start, branchOf(list, start).end + 1)).split(id).join("<ID>").split(label).join("<名前>");
        });
        const final = list.findIndex(c => c.code === 111 && c.parameters[1] === skills.map(([id]) => `(${hasLevel(id, TARGET)})`).join(" && "));
        return { gate: JSON.stringify(list.slice(own, branchOf(list, own).end + 1)), blocks,
            ending: JSON.stringify(list.slice(final).map(c => [c.code, c.indent, c.code === 111 ? "<全技>" : c.code === 401 ? "<台詞>" : c.parameters])) };
    };
    const one = parts(apollo1.rewardList, A1_SKILLS), two = parts(rewardList, SKILLS);
    assert.equal(two.gate, one.gate, "所持の確認");
    assert.equal(new Set([...one.blocks, ...two.blocks]).size, 1, "5技のまとまりは、すべて同じ形");
    assert.equal(two.ending, one.ending, "最後の確認・完了の記録");
    const helper = (n, event) => JSON.stringify(MAP_FILE.events[n].pages[0].list.map(c => [c.code, c.indent, [401, 108, 408].includes(c.code) ? "<文>" : c.code === 355 ? c.parameters[0].replace(`[13, ${event}, "B"]`, "<行き先>") : c.parameters]));
    assert.equal(helper(STAND_IN, REWARD), helper(2, 1), "切り替えイベントは、行き先と文章のほかは同じ");
});

// ---------------------------------------------------------------- 出現条件 ----------------------------------------------------------------
test("ランクの境目: 0・5・6 ではイベントが出ず、F を押しても何も起きない。7・8・10 では出て完了する。どの場合も変数101 は書き換えない", () => {
    for (const rank of [0, 5, 6]) {
        const w = world({ rank }), before = snapshot(w);
        assert.equal(pageOf(w), -1, "ランク " + rank);
        assert.deepEqual([talk(w), w.calls.length, diff(before, snapshot(w)), rankOf(w)], [[], 0, [], rank], "ランク " + rank);
    }
    for (const rank of [7, 8, 10]) {
        const w = world({ rank });
        assert.equal(pageOf(w), 0, "ランク " + rank);
        talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A"), rankOf(w)], [[2, 2], true, rank], "ランク " + rank);
    }
});

test("通信ランクのコマンドで 6 → 7 にすると出る。開くのは変数101 だけで、ほかのヒロインの変数や指輪の所持では開かない", () => {
    const w = world({ rank: 6 }), api = w.ctx.ProjectRCommunicationRank;
    for (const id of [102, 103, 104]) w.ctx.$gameVariables.setValue(id, 10);
    w.frames(3);
    assert.equal(pageOf(w), -1);
    assert.equal(api.raiseRankToMinimum({ characterKey: TSUKUNE, minimumRank: 7 }).ok, true);
    w.frames(3);
    assert.deepEqual([rankOf(w), pageOf(w)], [7, 0]);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A")], [[2, 2], true]);
    const alone = world({ rank: 7 });
    assert.deepEqual([[102, 103, 104].map(id => alone.ctx.$gameVariables.value(id)), pageOf(alone)], [[0, 0, 0], 0], "ほかのヒロインのランクは不要");
});

test("出現条件の独立: ランクが足りていても、3番の仮の入手の代わりが OFF なら出ない。Apollo-1・Hermes の切り替え・ほかのマップや文字の同じ番号のセルフスイッチでは開かない", () => {
    const w = world({ standIn: false, rank: 10 }), ctx = w.ctx;
    assert.equal(ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
    for (const key of [[13, 1, "B"], [13, 4, "B"], [13, 3, "C"], [13, 3, "D"], [12, 3, "B"], [4, 3, "B"]]) ctx.$gameSelfSwitches.setValue(key, true);
    w.frames(3);
    const before = snapshot(w);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length, diff(before, snapshot(w))], [-1, [], 0, []]);
    ctx.$gameSelfSwitches.setValue([13, 3, "B"], true); w.frames(3);
    assert.equal(pageOf(w), 0);
});

test("仮の入手の切り替え(4番): テストプレイ以外では何も変えない。テストプレイで変わるのは3番のセルフスイッチB だけで、指輪は渡さず、ランクも変えない。別のマップへ写して実行しても同じ", () => {
    const normal = world({ standIn: false, ring: false, rank: 6 }), kept = snapshot(normal);
    assert.deepEqual(talk(normal, { target: STAND_IN }), ["開発用のイベントです。テストプレイでだけ使えます。"]);
    assert.deepEqual([pageOf(normal), diff(kept, snapshot(normal))], [-1, []]);
    const w = world({ standIn: false, ring: false, playtest: true, rank: 6 }), before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 2 });
    assert.deepEqual(diff(before, snapshot(w)), [], "やめる");
    assert.equal(talk(w, { target: STAND_IN, choose: 0 }).pop(), TOGGLE.on);
    assert.deepEqual([diff(before, snapshot(w)), pageOf(w), rankOf(w), w.ctx.ProjectRCardDeck.hasPlayerRing(RING), w.calls.length], [[`${selfKey(REWARD, "B")}: - -> true`], -1, 6, false, 0], "ランク6 のままでは出ない");
    setRank(w, 7);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length, selfSwitch(w, "A")], [0, ["アポロンの指輪を持っていない。"], 0, false], "入手の代わりが ON でも、所持がなければ強化しない");
    assert.equal(talk(w, { target: STAND_IN, choose: 1 }).pop(), TOGGLE.off);
    assert.equal(pageOf(w), -1);
    assert.deepEqual(suite.runStandInElsewhere(), [`${MAP},${REWARD},B`]);
});

test("指輪の所持: ランクが足りていても、持っていなければ(ほかの指輪を持っていても)案内だけ。仲間が持っていれば戻すよう案内し、戻せば受け取れる。どちらも強化を呼ばず、何も変えない", () => {
    const none = world({ ring: false });
    assert.equal(none.ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
    none.frames(2);
    const before = snapshot(none);
    assert.deepEqual(talk(none), ["アポロンの指輪を持っていない。"]);
    assert.deepEqual([none.calls.length, selfSwitch(none, "A"), diff(before, snapshot(none))], [0, false, []]);
    const ally = world(); giveToAlly(ally, RING); const held = snapshot(ally);
    assert.deepEqual(talk(ally), ["アポロンの指輪を主人公へ戻してから。"]);
    assert.deepEqual([ally.calls.length, diff(held, snapshot(ally))], [0, []]);
    giveBack(ally, RING); talk(ally);
    assert.deepEqual([calls(ally), levels(ally), selfSwitch(ally, "A")], [ALL_CALLS, [2, 2], true]);
});

// ---------------------------------------------------------------- 実行 ----------------------------------------------------------------
test("初回の完了(切り替えイベントから操作): 2技を順に強化し、呼ぶ直前の 0109 は毎回 0。完了は最後の台詞が終わった後。変わるのは2技のレベルと3番のセルフスイッチA・B だけ", () => {
    const w = world({ standIn: false, playtest: true });
    w.ctx.$gameVariables.setValue(VAR, 1);
    const before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 0 });
    let duringFinal = null;
    const messages = talk(w, { hook: text => { if (text.includes(FINAL)) duringFinal = selfSwitch(w, "A"); } });
    assert.deepEqual(messages, [SCENE, ...SKILLS.map(s => raisedText(s[1])), FINAL]);
    assert.deepEqual(calls(w), ALL_CALLS);
    assert.ok(w.calls.every(c => c.name === "RaiseSkillLevel" && c.before === 0 && c.levelBefore === 1), JSON.stringify(w.calls));
    assert.equal(duringFinal, false, "最後の台詞の間は、まだ完了にしない");
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), rankOf(w)], [[2, 2], true, 1, MIN_RANK]);
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `${selfKey(REWARD, "B")}: - -> true`].sort());
});

test("繰り返し: 完了後は何度話しかけても完了後の台詞だけで、強化を呼ばず、何も変えない。仮の入手の代わりを OFF にし、変数101 を直接下げても完了は残る", () => {
    const w = world(); talk(w);
    const after = snapshot(w);
    for (let i = 0; i < 3; i++) assert.deepEqual(talk(w), [DONE_TALK]);
    assert.deepEqual([w.calls.length, diff(after, snapshot(w))], [2, []]);
    w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], false); setRank(w, 0);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length], [1, [DONE_TALK], 2]);
});

test("セーブとロード: ランク・仮の入手の代わり・指輪の所持・レベル・完了の記録が保存される。完了後の再実行は何も変えない。強化の前のセーブを読むと、未完了に戻って、もう一度できる。ランク6 のセーブは、読んでも出ないまま", () => {
    const w = world(), early = save(w);
    talk(w);
    const done = save(w), after = snapshot(w);
    setRank(w, 0);
    load(w, done);
    assert.deepEqual([rankOf(w), levels(w), selfSwitch(w, "A"), selfSwitch(w, "B"), pageOf(w), w.ctx.ProjectRCardDeck.hasPlayerRing(RING)], [MIN_RANK, [2, 2], true, true, 1, true]);
    assert.deepEqual([talk(w), w.calls.length], [[DONE_TALK], 2]);
    assert.deepEqual(diff(after, snapshot(w)), []);
    load(w, early);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [[1, 1], false, 0]);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), calls(w).slice(2)], [[2, 2], true, ALL_CALLS]);
    const low = world({ rank: 6 }), lowSave = save(low);
    setRank(low, 7); assert.equal(pageOf(low), 0);
    load(low, lowSave);
    assert.deepEqual([rankOf(low), pageOf(low), talk(low)], [6, -1, []]);
});

test("途中の失敗(指輪が仲間へ。-6): 1・2番目のどこで失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", () => {
    for (let k = 0; k < SKILLS.length; k++) suite.partialFailure("ally", k, { scene: SCENE, final: FINAL });
});
test("途中の失敗(戦闘中。-4): 1・2番目のどこで失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", () => {
    for (let k = 0; k < SKILLS.length; k++) suite.partialFailure("battle", k, { scene: SCENE, final: FINAL });
});

test("結果 1 と目標レベルの両方が必要(1・2番目のどちらも): 結果だけ 1・結果 2・何もしない(前の 1 が残っていても)・失敗の値は、どれも中断して完了にしない", () => {
    const fakes = [
        ["結果は 1 だがレベルが上がらない", w => w.ctx.$gameVariables.setValue(VAR, 1), name => `${name}のレベルを確認できないので、ここで終わります。`, 1],
        ["結果が 2(レベルは上がらない)", w => w.ctx.$gameVariables.setValue(VAR, 2), name => `${name}を強化できないので、ここで終わります。`, 2],
        ["コマンドが何もしない", () => {}, name => `${name}を強化できないので、ここで終わります。`, 0],
        ["結果が -9", w => w.ctx.$gameVariables.setValue(VAR, -9), name => `${name}を強化できないので、ここで終わります。`, -9]];
    for (let k = 0; k < SKILLS.length; k++) for (const [label, effect, expected, after] of fakes) {
        const w = world(), tag = `${SKILLS[k][1]}: ${label}`;
        w.ctx.$gameVariables.setValue(VAR, 1);
        w.fake = (name, args) => { if (args.skillId !== IDS[k]) return false; effect(w); return true; };
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => [c.skillId, c.before, c.after]), IDS.slice(0, k + 1).map((id, i) => [id, 0, i < k ? 1 : after]), tag);
        assert.ok(messages[messages.length - 1].includes(expected(SKILLS[k][1])), tag + " " + messages[messages.length - 1]);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [IDS.map((_, i) => (i < k ? 2 : 1)), false], tag);
        w.fake = null; talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [[2, 2], true], tag + " の後のやり直し");
    }
});

test("最後の台詞が終わる前に打ち切られた場合: 2技は上がっていても完了にしない。もう一度話すと、強化は呼ばず、最後の台詞の後で完了する", () => {
    const w = world();
    talk(w, { abortOn: FINAL });
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), w.calls.length], [[2, 2], false, 0, 2]);
    assert.deepEqual([talk(w), w.calls.length, selfSwitch(w, "A"), pageOf(w)], [[SCENE, FINAL], 2, true, 1]);
});

test("目標以上の技: 呼ばず、下げない。2技とも Lv2 以上なら、強化を呼ばずに場面と最後の台詞の後で完了する(強化の状態と物語の完了は別)", () => {
    const some = world(); setLevel(some, IDS[0], 3);
    talk(some);
    assert.deepEqual([calls(some), levels(some), selfSwitch(some, "A")], [["laurel_wreath=1"], [3, 2], true]);
    const all = world(); setLevel(all, IDS[0], 2); setLevel(all, IDS[1], 3);
    assert.equal(selfSwitch(all, "A"), false, "レベルがそろっていても、場面の前は未完了");
    assert.deepEqual([talk(all), all.calls.length, levels(all), selfSwitch(all, "A")], [[SCENE, FINAL], 0, [2, 3], true]);
});

test("ほかの23技とほかのデータ: レベルや所持がまちまちな状態(Apollo-1 の3技、ほかの指輪の技も含む)でも、対象の2技と完了の記録のほかは何も変わらない", () => {
    const w = world(), d = w.ctx.ProjectRCardDeck, all = skillIds(w);
    const others = all.filter(id => !IDS.includes(id));
    assert.deepEqual([all.length, others.length], [25, 23]);
    assert.ok(A1_SKILLS.every(([id]) => others.includes(id)));
    others.forEach((id, i) => setLevel(w, id, (i % 3) + 1));
    for (const id of others.filter((_, i) => i % 4 === 0)) assert.equal(d.setCardOwned(id, true).ok, true, id);
    for (const ring of ["hermes", "janus", "athena"]) assert.equal(d.assignRingToPlayer(ring).ok, true, ring);
    for (const [id, value] of [[101, 9], [102, 4], [108, 4], [110, 5]]) w.ctx.$gameVariables.setValue(id, value);
    w.ctx.$gameSwitches.setValue(3, true); w.ctx.$gameParty.gainGold(500); w.frames(3);
    const before = snapshot(w), levelsBefore = others.map(id => level(w, id));
    talk(w);
    assert.deepEqual(others.map(id => level(w, id)), levelsBefore, "ほかの23技のレベル");
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `var.${VAR}: - -> 1`].sort());
});

test("誤った技IDで実行した場合: 存在しない・大文字違い・旧カードは -2 で止まり何も上げない。別の技を呼ぶだけなら中断して完了にしない。全部そろえて別の技にした誤りは実行では見抜けないので、台本の検査で止める。持っていない指輪の技は -6", () => {
    const editAll = (from, to) => event => { event.pages[0].list = JSON.parse(JSON.stringify(event.pages[0].list).split(from).join(to)); };
    const editCall = to => event => { event.pages[0].list.find(c => c.code === 357).parameters[3].skillId = to; };
    for (const wrong of ["apollo_lyre_rythm", "Apollo_Lyre_Rhythm", "apollo_lyre_calm", ""]) {
        const w = world({ edit: editCall(wrong) }), all = skillIds(w), before = all.map(id => level(w, id));
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => c.after), [-2], `"${wrong}"`);
        assert.deepEqual(all.map(id => level(w, id)), before, `"${wrong}" は何も上げない`);
        assert.ok(!selfSwitch(w, "A") && messages[messages.length - 1].includes("竪琴を強化できない"), `"${wrong}"`);
    }
    const foreign = world({ edit: editCall("hermes_zetsu") });        // Hermes の指輪を持っていない状態で、Hermes の技を呼んでしまう誤り
    talk(foreign);
    assert.deepEqual([foreign.calls.map(c => c.after), levels(foreign), level(foreign, "hermes_zetsu"), selfSwitch(foreign, "A")], [[-6], [1, 1], 1, false]);
    const other = world({ edit: editCall("apollo_eros_arrow") });     // 同じ指輪の別の組の技を呼んでしまう誤り(レベルは上がる)
    talk(other);
    assert.deepEqual([calls(other), levels(other), level(other, "apollo_eros_arrow"), selfSwitch(other, "A")], [["eros_arrow=1"], [1, 1], 2, false], "対象の技のレベル確認で中断する");
    const everywhere = editAll(IDS[0], "apollo_eros_arrow"), hidden = world({ edit: everywhere });
    talk(hidden);
    assert.deepEqual([levels(hidden), level(hidden, "apollo_eros_arrow"), selfSwitch(hidden, "A")], [[1, 2], 2, true], "実行では完了してしまう");
    const mutated = clone(MAP_FILE.events[REWARD]); everywhere(mutated);
    assert.ok(checkReward(mutated.pages[0].list).length > 0, "台本の検査は見つける");
});

test("報酬の独立: Apollo-1 と Apollo-2 は、どちらを先にしても、もう片方の完了が要らず、変えない。出現条件も別々。0109 に残った前の成功の値は、もう片方の成功にならない。セーブ・ロードの後も別々", () => {
    const a1 = w => [apollo1.levels(w), apollo1.selfSwitch(w, "A"), apollo1.pageOf(w)];
    const a2 = w => [levels(w), selfSwitch(w, "A"), pageOf(w)];
    const open1 = w => { w.ctx.$gameSelfSwitches.setValue([MAP, 1, "B"], true); w.frames(3); };
    // Apollo-2 → Apollo-1(Apollo-1 は未完了のまま先に Apollo-2)
    const w = world();
    assert.deepEqual([a1(w), a2(w)], [[[1, 1, 1], false, -1], [[1, 1], false, 0]], "3番の切り替えでは、1番は出ない");
    talk(w);
    assert.deepEqual([a1(w), a2(w)], [[[1, 1, 1], false, -1], [[2, 2], true, 1]]);
    assert.equal(w.ctx.$gameVariables.value(VAR), 1);
    open1(w);
    w.fake = () => true;
    const blocked = apollo1.talk(w);
    assert.ok(blocked[blocked.length - 1].includes("黄金の矢を強化できない"), "残っていた 1 を成功と読まない");
    assert.deepEqual(a1(w), [[1, 1, 1], false, 0]);
    w.fake = null; apollo1.talk(w);
    assert.deepEqual([a1(w), a2(w)], [[[2, 2, 2], true, 1], [[2, 2], true, 1]]);
    load(w, save(w));
    assert.deepEqual([a1(w), a2(w)], [[[2, 2, 2], true, 1], [[2, 2], true, 1]]);
    assert.deepEqual([talk(w), apollo1.talk(w)], [[DONE_TALK], [A1_DONE_TALK]]);
    // Apollo-1 → Apollo-2。Apollo-1 はランクが無くても完了し、Apollo-2 はランク6 では出ないまま
    const r = world({ rank: 6 });
    open1(r); apollo1.talk(r);
    assert.deepEqual([a1(r), a2(r), rankOf(r)], [[[2, 2, 2], true, 1], [[1, 1], false, -1], 6], "Apollo-1 を完了しても、Apollo-2 はランクが条件");
    setRank(r, 7);
    assert.deepEqual(a2(r), [[1, 1], false, 0]);
    talk(r);
    assert.deepEqual([a1(r), a2(r)], [[[2, 2, 2], true, 1], [[2, 2], true, 1]]);
    assert.deepEqual(Object.keys(r.ctx.$gameSelfSwitches._data).sort(), [`${MAP},1,A`, `${MAP},1,B`, `${MAP},${REWARD},A`, `${MAP},${REWARD},B`].sort(), "使うセルフスイッチは4つだけ");
});

console.log(`passed ${passed}`);
