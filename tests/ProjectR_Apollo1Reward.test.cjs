"use strict";
// Stage 5-B4-4a: Apollo-1 の報酬イベント(黄金の矢・エロスの矢・疫病の矢の Lv2)。開発用マップ DEV_Apollo1Reward(data/Map013.json)の1番と2番。
// 実エンジン(本物の Game_Interpreter + 全plugin)で、実際のマップファイルのイベントを、決定キー(このプロジェクトは F)で実行する。
// Map013 は開発専用。公開(配布用の出力)の前に除外または削除する(マップのメモ欄にも記載)。
// 出現条件のセルフスイッチB は、Apollo の指輪の入手の仮の代わり。本編の入手の条件・使用の許可・解放ランクは決めていない。実機(MZ)の起動・見た目は Node では扱わない。
// 台本の検査と実行の補助は、Hermes の報酬テストと共通の tests/ProjectR_HermesRewardFixture.cjs(指輪とマップを指定して使う)。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { project, read, json, VAR, TARGET, clone, hasLevel, branchOf, skillIds, level, setLevel, calls, giveToAlly, giveBack, snapshot, diff, raisedEntries, save, load, raisedText } = F;

const MAP = 13, RING = "apollo", REWARD = 1, STAND_IN = 2;
const SKILLS = [["apollo_golden_volley", "黄金の矢"], ["apollo_eros_arrow", "エロスの矢"], ["apollo_plague_rain", "疫病の矢"]];      // 資料 4.8 節の配分表の順
const H1_SKILLS = [["hermes_sweep", "薙ぎ払い"], ["hermes_issen", "一閃"], ["hermes_strength", "ストレングス"]];
const MAP_FILE = json("data/Map013.json");
const suite = F({ reward: REWARD, standIn: STAND_IN, skills: SKILLS, ringId: RING, mapId: MAP });
const hermes = F({ reward: 1, standIn: 2, skills: H1_SKILLS });                          // Hermes-1(型の比較と、独立の確認に使う)
const { IDS, rewardList, checkReward, checkStandIn, world, talk, levels, selfSwitch, pageOf } = suite;
const SCENE = "Tsukune と、矢の使い方を確かめる。", FINAL = "三つの矢の使い方を、確かめ終えた。", DONE_TALK = "三つの矢の使い方は、もう確かめた。";
const TOGGLE = { on: "入手の代わりを ON にしました。", off: "入手の代わりを OFF にしました。" };
const ALL_CALLS = ["golden_volley=1", "eros_arrow=1", "plague_rain=1"];

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }
const selfKey = (event, ch) => `self.${MAP},${event},${ch}`;
const owner = w => w.ctx.ProjectRCardDeck.getRingOwner(RING);

// ---------------------------------------------------------------- データ ----------------------------------------------------------------
test("資料とゲーム内の定義: 3技の ID・名前・指輪・最大Lv が、強化の対象25技と配分表のとおり。Lv2 で変わる値は、配分表の説明の値。似た名前の旧カードは対象外", () => {
    const w = world();
    assert.equal(skillIds(w).length, 25);
    const cards = json("data/ProjectR_CardBalance.json").cards;
    for (const [id, name] of SKILLS) {
        const definition = w.ctx.ProjectRCardDeck.definitions.card(id), balance = w.ctx.$dataProjectRCardBalance.cards[id];
        assert.deepEqual([skillIds(w).includes(id), definition.ringId, definition.maxLevel, balance.name, level(w, id)], [true, RING, 3, name, 1], id);
    }
    assert.deepEqual(IDS.map(id => cards[id].levels["2"]), [
        { projectileCount: 5, thickWidthTiles: 0.9, splitTotal: 100 },
        { directionCount: 3, directionSpacingDegrees: 80, arrowsPerDirection: 7 },
        { ratCount: 3, ratDamage: 50, ratAttackSeconds: 1, ratSpeed: 4, ratReach: 1 }]);
    assert.deepEqual([cards[IDS[0]].levels["1"].projectileCount, cards[IDS[1]].levels["1"].directionCount, cards[IDS[1]].levels["1"].arrowsPerDirection, cards[IDS[2]].levels["1"].ratCount], [3, 1, 10, undefined], "Lv1 の値");
    assert.ok(w.ctx.ProjectRCardDeck.definitions.card("apollo_golden_arrow") && !skillIds(w).includes("apollo_golden_arrow"), "旧カード apollo_golden_arrow は強化の対象でない");
    const design = read("docs/ProjectR_HeroineCommunicationDesign.md").split("\n");
    assert.ok(design.some(l => l.startsWith("| Apollo-1 | 3 種類の矢 | Lv2 | 黄金の矢、エロスの矢、疫病の矢 | 3 | 指輪を主人公が所持 | Tsukune |")), "配分表の Apollo-1");
    for (const [id, name, words] of [[IDS[0], "黄金の矢", ["矢 3→5 本", "幅 0.9 マス", "継続ダメージ 100"]], [IDS[1], "エロスの矢", ["発射の方向 1→3", "間隔 80 度", "10→7 本"]], [IDS[2], "疫病の矢", ["ネズミ 3 匹", "50 ダメージ"]]]) {
        const row = design.find(l => l.startsWith(`| ${name}(\`${id}\`) | Lv2 |`));
        assert.ok(row && row.includes("Apollo-1: 指輪を主人公が所持 |"), name + " の行と前提条件");
        for (const word of words) assert.ok(row.includes(word), name + " " + word);
    }
});

test("データ: MapInfos の 13番 DEV_Apollo1Reward と Map013 が対応する。Apollo-1 は1番(報酬)と2番(仮の切り替え)。戦闘・遭遇の設定はなく、指輪を渡す命令もない", () => {
    const infos = json("data/MapInfos.json");
    assert.deepEqual([infos[MAP].id, infos[MAP].name], [MAP, "DEV_Apollo1Reward"]);
    infos.forEach((info, i) => { if (info) assert.equal(info.id, i, "MapInfos は番号の位置に置く"); });
    const orders = infos.filter(Boolean).map(i => i.order);
    assert.equal(new Set(orders).size, orders.length, "並び順は重ならない");
    assert.equal(MAP_FILE.displayName, "DEV_Apollo1Reward");
    assert.equal(MAP_FILE.data.length, MAP_FILE.width * MAP_FILE.height * 6);
    assert.deepEqual(MAP_FILE.events.slice(0, 3).map(e => e && e.id), [null, REWARD, STAND_IN]);    // 3番より後は、Apollo-2 のテストで確かめる
    assert.deepEqual(MAP_FILE.events.slice(1, 3).map(e => e.name), ["Apollo1_Reward", "DEV_Gate_StandIn_Apollo1"]);
    assert.deepEqual(MAP_FILE.encounterList, []);
    for (const word of ["開発用マップ", "本編からは移動できません", "公開(配布用の出力)の前に", "除外または削除", "仮の代わり", "決めたものではありません", "指輪を渡す処理がありません"]) assert.ok(MAP_FILE.note.includes(word), "メモ欄: " + word);
    assert.ok(!/[<>]/.test(MAP_FILE.note), "プラグインが読むメモのタグは付けない");
    assert.ok(json("data/Tilesets.json")[MAP_FILE.tilesetId]);
    for (const e of MAP_FILE.events.slice(1)) assert.ok(fs.existsSync(path.join(project, "img", "characters", e.pages[0].image.characterName + ".png")), e.name + " の絵");
    assert.deepEqual(MAP_FILE.events[REWARD].pages.map(p => [p.conditions.selfSwitchValid && p.conditions.selfSwitchCh, p.conditions.switch1Valid || p.conditions.switch2Valid || p.conditions.variableValid || p.conditions.itemValid || p.conditions.actorValid, p.trigger]),
        [["B", false, 0], ["A", false, 0]], "出現条件はこのイベントのセルフスイッチだけ(本編のスイッチ・通信ランクの変数を使わない)。決定キーで開始");
    const all = MAP_FILE.events.slice(1).flatMap(e => e.pages.flatMap(p => p.list));
    assert.ok(all.every(c => c.code !== 201 && c.code !== 121), "移動もスイッチの操作もない");
    assert.deepEqual([...new Set(all.filter(c => c.code === 357).map(c => c.parameters[0] + "." + c.parameters[1]))], ["ProjectR_RingRewards.RaiseSkillLevel"], "AcquireRing など、ほかのコマンドは呼ばない");
    assert.ok(!/assignRingToPlayer|AcquireRing|RaiseRankToMinimum|ReadRank/.test(JSON.stringify(MAP_FILE.events)), "指輪の入手・ランクの操作はない");
    const w = world(), map = w.ctx.$gameMap, walkable = (x, y) => [2, 4, 6, 8].some(d => map.isPassable(x, y, d));
    for (const event of MAP_FILE.events.filter(Boolean)) assert.ok(walkable(event.x, event.y + 1), event.name + " の手前");
});

test("開発用: 通常のプレイでこのマップへ行く経路がない(移動・乗り物・スクリプト・コマンドや設定のマップ番号・開始位置)。このマップから外への移動もない", () => {
    const lists = [];
    for (const file of fs.readdirSync(path.join(project, "data")).filter(f => /^Map\d{3}\.json$/.test(f) && f !== "Map013.json"))
        for (const e of json("data/" + file).events || []) if (e) for (const p of e.pages) lists.push([file, p.list]);
    for (const ce of json("data/CommonEvents.json")) if (ce) lists.push(["CommonEvents", ce.list]);
    for (const troop of json("data/Troops.json")) if (troop) for (const p of troop.pages) lists.push(["Troops", p.list]);
    const system = json("data/System.json");
    assert.notEqual(system.startMapId, MAP);
    for (const vehicle of ["boat", "ship", "airship"]) assert.notEqual(system[vehicle].startMapId, MAP, vehicle);
    const names = MAP_FILE.events.filter(Boolean).map(e => e.name);
    for (const [where, list] of lists) for (const c of list) {
        assert.ok(!(c.code === 201 && c.parameters[0] === 0 && c.parameters[1] === MAP), where + " から移動している");
        assert.ok(!(c.code === 202 && c.parameters[1] === 0 && c.parameters[2] === MAP), where + " 乗り物の位置");
        const script = String([355, 655].includes(c.code) ? c.parameters[0] : c.code === 111 && c.parameters[0] === 12 ? c.parameters[1] : c.code === 122 && c.parameters[3] === 4 ? c.parameters[4] : "");
        const hermesGate = where === "Map012.json" && /^\$gameSelfSwitches\.setValue\(\[12, \d+, "[BC]"\], (true|false)\);$/.test(script);       // 12番の仮の切り替えは、自分のマップだけを書く
        const devMap = /^Map0(1[4-6])\.json$/.exec(where);                                                  // 開発用マップ14〜16(Janus・Themis・Athena)。それぞれ自分のマップの奇数番の報酬イベントのBだけを書く
        const ringGate = !!devMap && new RegExp("^\\$gameSelfSwitches\\.setValue\\(\\[" + devMap[1] + ", [1357], \"B\"\\], (true|false)\\);$").test(script);
        assert.ok(hermesGate || ringGate || !/reserveTransfer|gameSelfSwitches/.test(script), where + " のスクリプトが移動・セルフスイッチを操作している");
        if (c.code === 357) {
            const args = c.parameters[3] || {};
            assert.ok(!Object.entries(args).some(([k, v]) => /map/i.test(k) && String(v) === String(MAP)), where + " のコマンドがマップ13を指定している");
            assert.ok(!(c.parameters[1] === "ResetEventPages" && names.includes(String(args.eventName).trim())), where + " が開発用マップのイベント名を指定している");
        }
    }
    const sandbox = {}; new Function("s", read("js/plugins.js").replace("var $plugins", "s.$plugins"))(sandbox);
    assert.deepEqual(sandbox.$plugins.flatMap(p => Object.entries(p.parameters || {}).filter(([k, v]) => /map/i.test(k) && String(v).trim() === String(MAP)).map(([k]) => p.name + "." + k)), [], "プラグイン設定がマップ13を指定していない");
    assert.ok(system.variables.length > VAR, "0109 を使える");
});

// ---------------------------------------------------------------- 台本 ----------------------------------------------------------------
test("台本の検査: 技の順番(黄金の矢 → エロスの矢 → 疫病の矢)と ID・呼ぶ直前の 0109 = 0・結果 1 と目標レベルの確認・失敗で中断・完了は最後の台詞の後。切り替えはテストプレイ専用で、13番の1番のセルフスイッチB だけを書く", () => {
    assert.deepEqual(checkReward(rewardList), []);
    assert.deepEqual(checkStandIn(MAP_FILE.events[STAND_IN].pages[0].list), []);
    assert.deepEqual(MAP_FILE.events[REWARD].pages[1].list.map(c => c.code), [101, 401, 0], "完了後のページは台詞だけ");
    const helperPages = MAP_FILE.events[STAND_IN].pages;
    assert.equal(helperPages.length, 1);
    assert.equal(helperPages[0].conditions.selfSwitchValid, false);
    assert.ok(helperPages[0].list.every(c => c.code !== 123 && !(c.code === 111 && c.parameters[0] === 2)));
    assert.deepEqual(MAP_FILE.events[REWARD].pages.flatMap(p => p.list.filter(c => c.code === 123).map(c => c.parameters)), [["A", 0]], "報酬イベントが自分で書くのは A だけ");
    assert.ok(!/hermes|ヘルメース|M1|\[12, \d/.test(JSON.stringify(MAP_FILE.events)), "Hermes の ID・M1・12番のセルフスイッチは使わない");
});

test("台本の検査の検出力: 別の技(同じ指輪の対象外の技・旧カードを含む)の ID・順番の入れ替え・所持の確認の指輪違い・0109 を戻さない・中断がない・完了の位置・余計な命令・切り替えの行き先違いを見つける", () => {
    const replaceAll = (list, from, to) => JSON.parse(JSON.stringify(list).split(from).join(to));
    const blockRange = (list, id) => { const start = list.findIndex(c => c.code === 111 && c.parameters[1] === `!(${hasLevel(id, TARGET)})`); return [start, branchOf(list, start).end]; };
    const mutations = {
        "呼び出しの ID だけ別の技": list => { list.find(c => c.code === 357).parameters[3].skillId = "apollo_lyre_rhythm"; return list; },
        "確認・呼び出し・最後の確認のすべてを旧カード": list => replaceAll(list, "apollo_golden_volley", "apollo_golden_arrow"),
        "確認・呼び出し・最後の確認のすべてを同じ指輪の対象外の技": list => replaceAll(list, "apollo_eros_arrow", "apollo_laurel_wreath"),
        "存在しない ID": list => replaceAll(list, "apollo_plague_rain", "apollo_plague_rian"),
        "技の順番が逆": list => { const [a, b] = blockRange(list, IDS[0]), [c, d] = blockRange(list, IDS[1]); return [...list.slice(0, a), ...list.slice(c, d + 1), ...list.slice(a, b + 1), ...list.slice(d + 1)]; },
        "技を1つ削る": list => { const [a, b] = blockRange(list, IDS[2]); list.splice(a, b - a + 1); return list; },
        "所持の確認が Hermes の指輪": list => replaceAll(list, '\\"apollo\\"', '\\"hermes\\"'),
        "0109 = 0 がない": list => { list.splice(list.findIndex(c => c.code === 122), 1); return list; },
        "目標レベルが 3": list => { list.find(c => c.code === 357).parameters[3].targetLevel = "3"; return list; },
        "失敗しても中断しない": list => { list.splice(list.map(c => c.code).lastIndexOf(115), 1); return list; },
        "完了の記録が最後の台詞より前": list => { const i = list.findIndex(c => c.code === 123), [mark] = list.splice(i, 1); list.splice(i - 2, 0, mark); return list; },
        "本編のスイッチを操作する": list => { list.splice(1, 0, { code: 121, indent: 0, parameters: [1, 1, 0] }); return list; },
        "通信ランクの変数を条件にする": list => { list.splice(4, 0, { code: 111, indent: 0, parameters: [1, 101, 0, 6, 1] }, { code: 412, indent: 0, parameters: [] }); return list; }
    };
    for (const [label, mutate] of Object.entries(mutations)) {
        const mutated = mutate(clone(rewardList));
        assert.notDeepEqual(mutated, rewardList, "変えられた: " + label);
        assert.ok(checkReward(mutated).length > 0, label);
    }
    for (const target of [`[12, 1, "B"]`, `[$gameMap.mapId(), 1, "B"]`, `[13, 1, "A"]`]) {
        const helper = clone(MAP_FILE.events[STAND_IN].pages[0].list);
        for (const c of helper) if (c.code === 355) c.parameters[0] = c.parameters[0].replace(`[13, 1, "B"]`, target);
        assert.ok(checkStandIn(helper).length > 0, "切り替えの行き先 " + target);
    }
});

test("型の比較: 所持の確認・技ごとのまとまり・完了の部分・切り替えイベントは、指輪・ID・名前・台詞を置き換えると、確認済みの Hermes-1 と同じ形", () => {
    const parts = (list, skills, ringId) => {
        const own = list.findIndex(c => c.code === 111 && c.parameters[1] === `!ProjectRCardDeck.hasPlayerRing("${ringId}")`);
        const blocks = skills.map(([id, label]) => {
            const start = list.findIndex(c => c.code === 111 && c.parameters[1] === `!(${hasLevel(id, TARGET)})`);
            return JSON.stringify(list.slice(start, branchOf(list, start).end + 1)).split(id).join("<ID>").split(label).join("<名前>");
        });
        const final = list.findIndex(c => c.code === 111 && c.parameters[1] === skills.map(([id]) => `(${hasLevel(id, TARGET)})`).join(" && "));
        const ending = list.slice(final).map(c => [c.code, c.indent, c.code === 111 ? "<全技>" : c.code === 401 ? "<台詞>" : c.parameters]);
        const gate = JSON.stringify(list.slice(own, branchOf(list, own).end + 1)).split(`\\"${ringId}\\"`).join("<指輪>").split(ringId === "apollo" ? "アポロンの指輪" : "ヘルメースの指輪").join("<指輪名>");
        return { gate, blocks, ending: JSON.stringify(ending), codes: list.map(c => [c.code, c.indent]) };
    };
    const one = parts(hermes.rewardList, H1_SKILLS, "hermes"), two = parts(rewardList, SKILLS, RING);
    assert.equal(two.gate, one.gate, "所持の確認");
    assert.equal(new Set([...one.blocks, ...two.blocks]).size, 1, "6技のまとまりは、すべて同じ形");
    assert.equal(two.ending, one.ending, "最後の確認・完了の記録");
    assert.deepEqual(two.codes, one.codes, "命令の並びと深さ");
    const hermesMap = json("data/Map012.json");
    const helper = (events, map) => JSON.stringify(events[2].pages[0].list.map(c => [c.code, c.indent, [401, 108, 408].includes(c.code) ? "<文>" : c.code === 355 ? c.parameters[0].replace(`[${map}, 1, "B"]`, "<行き先>") : c.code === 102 ? [c.parameters[0].length, ...c.parameters.slice(1)] : c.code === 402 ? c.parameters[0] : c.parameters]));
    assert.equal(helper(MAP_FILE.events, MAP), helper(hermesMap.events, 12), "切り替えイベントは、行き先と文章のほかは同じ");
});

// ---------------------------------------------------------------- 出現条件と所持 ----------------------------------------------------------------
test("仮の入手の代わりが OFF(新しく始めた状態): 指輪を持っていても報酬イベントは出ず、F を押しても何も起きない", () => {
    const w = world({ standIn: false }), before = snapshot(w);
    assert.equal(pageOf(w), -1);
    assert.deepEqual([talk(w), w.calls.length, diff(before, snapshot(w))], [[], 0, []]);
});

test("出現条件の独立: Hermes の仮の M1・ほかのマップの同じ番号のセルフスイッチ・通信ランクの変数・指輪の所持では開かない。開くのは13番の1番の B だけ。ランクの値は結果に影響せず、書き換えない", () => {
    const w = world({ standIn: false }), ctx = w.ctx;
    assert.equal(ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
    for (const key of [[12, 1, "B"], [12, 3, "B"], [4, 1, "B"], [13, 2, "B"], [13, 1, "C"], [13, 1, "D"]]) ctx.$gameSelfSwitches.setValue(key, true);
    for (const id of [101, 102, 103, 104]) ctx.$gameVariables.setValue(id, 10);
    w.frames(3);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length], [-1, [], 0]);
    for (const rank of [0, 5, 6, 10]) {
        const x = world(); x.ctx.$gameVariables.setValue(101, rank); x.frames(2);
        talk(x);
        assert.deepEqual([levels(x), selfSwitch(x, "A"), x.ctx.$gameVariables.value(101)], [[2, 2, 2], true, rank], "変数101 = " + rank);
    }
});

test("仮の入手の切り替え(2番): テストプレイ以外では何も変えない。テストプレイで変わるのは1番のセルフスイッチB だけで、指輪は渡さない。別のマップへ写して実行しても同じ", () => {
    const normal = world({ standIn: false, ring: false }), kept = snapshot(normal);
    assert.deepEqual(talk(normal, { target: STAND_IN }), ["開発用のイベントです。テストプレイでだけ使えます。"]);
    assert.deepEqual([pageOf(normal), diff(kept, snapshot(normal))], [-1, []]);
    const w = world({ standIn: false, ring: false, playtest: true }), before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 2 });
    assert.deepEqual(diff(before, snapshot(w)), [], "やめる");
    assert.equal(talk(w, { target: STAND_IN, choose: 0 }).pop(), TOGGLE.on);
    assert.deepEqual([diff(before, snapshot(w)), pageOf(w), w.ctx.ProjectRCardDeck.hasPlayerRing(RING), w.calls.length], [[`${selfKey(REWARD, "B")}: - -> true`], 0, false, 0], "指輪は持っていないまま");
    assert.deepEqual([talk(w), w.calls.length, selfSwitch(w, "A")], [["アポロンの指輪を持っていない。"], 0, false], "入手の代わりが ON でも、所持がなければ強化しない");
    assert.equal(talk(w, { target: STAND_IN, choose: 1 }).pop(), TOGGLE.off);
    assert.deepEqual([diff(before, snapshot(w)), pageOf(w)], [[], -1]);
    assert.deepEqual(suite.runStandInElsewhere(), [`${MAP},${REWARD},B`]);
});

test("指輪の所持: 持っていなければ(ほかの指輪を持っていても)案内だけ。仲間が持っていれば戻すよう案内し、戻せば受け取れる。どちらも強化を呼ばず、何も変えない", () => {
    const none = world({ ring: false });
    assert.equal(none.ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
    none.frames(2);
    const before = snapshot(none);
    assert.deepEqual(talk(none), ["アポロンの指輪を持っていない。"]);
    assert.deepEqual([none.calls.length, selfSwitch(none, "A"), diff(before, snapshot(none))], [0, false, []]);
    const ally = world(); giveToAlly(ally, RING); const held = snapshot(ally);
    assert.ok(String(owner(ally)).startsWith("actor:"));
    assert.deepEqual(talk(ally), ["アポロンの指輪を主人公へ戻してから。"]);
    assert.deepEqual([ally.calls.length, diff(held, snapshot(ally))], [0, []]);
    giveBack(ally, RING); talk(ally);
    assert.deepEqual([calls(ally), levels(ally), selfSwitch(ally, "A")], [ALL_CALLS, [2, 2, 2], true]);
});

// ---------------------------------------------------------------- 実行 ----------------------------------------------------------------
test("初回の完了(切り替えイベントから操作): 3技を順に強化し、呼ぶ直前の 0109 は毎回 0。完了は最後の台詞が終わった後。変わるのは3技のレベルと1番のセルフスイッチA・B だけ", () => {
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
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [[2, 2, 2], true, 1]);
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `${selfKey(REWARD, "B")}: - -> true`].sort());
});

test("繰り返し: 完了後は何度話しかけても完了後の台詞だけで、強化を呼ばず、何も変えない。仮の入手の代わりを OFF にしても完了は残る", () => {
    const w = world(); talk(w);
    const after = snapshot(w);
    for (let i = 0; i < 3; i++) assert.deepEqual(talk(w), [DONE_TALK]);
    assert.deepEqual([w.calls.length, diff(after, snapshot(w))], [3, []]);
    w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], false); w.frames(2);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length], [1, [DONE_TALK], 3]);
});

test("セーブとロード: 仮の入手の代わり・指輪の所持・レベル・完了の記録が保存される。完了後の再実行は何も変えない。強化の前のセーブを読むと、未完了に戻って、もう一度できる", () => {
    const w = world(), early = save(w);
    talk(w);
    const done = save(w), after = snapshot(w);
    load(w, done);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), selfSwitch(w, "B"), pageOf(w), w.ctx.ProjectRCardDeck.hasPlayerRing(RING)], [[2, 2, 2], true, true, 1, true]);
    assert.deepEqual([talk(w), w.calls.length], [[DONE_TALK], 3]);
    assert.deepEqual(diff(after, snapshot(w)), []);
    load(w, early);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [[1, 1, 1], false, 0]);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), calls(w).slice(3)], [[2, 2, 2], true, ALL_CALLS]);
});

test("途中の失敗(指輪が仲間へ。-6): 1・2・3番目のどこで失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", () => {
    for (let k = 0; k < SKILLS.length; k++) suite.partialFailure("ally", k, { scene: SCENE, final: FINAL });
});
test("途中の失敗(戦闘中。-4): 1・2・3番目のどこで失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", () => {
    for (let k = 0; k < SKILLS.length; k++) suite.partialFailure("battle", k, { scene: SCENE, final: FINAL });
});

test("結果 1 と目標レベルの両方が必要(1・2・3番目のすべて): 結果だけ 1・結果 2・何もしない(前の 1 が残っていても)・失敗の値は、どれも中断して完了にしない", () => {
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
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [[2, 2, 2], true], tag + " の後のやり直し");
    }
});

test("最後の台詞が終わる前に打ち切られた場合: 3技は上がっていても完了にしない。もう一度話すと、強化は呼ばず、最後の台詞の後で完了する", () => {
    const w = world();
    talk(w, { abortOn: FINAL });
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), w.calls.length], [[2, 2, 2], false, 0, 3]);
    assert.deepEqual([talk(w), w.calls.length, selfSwitch(w, "A"), pageOf(w)], [[SCENE, FINAL], 3, true, 1]);
});

test("目標以上の技: 呼ばず、下げない。3技とも Lv2 以上なら、強化を呼ばずに場面と最後の台詞の後で完了する(強化の状態と物語の完了は別)", () => {
    const some = world(); setLevel(some, IDS[1], 3);
    talk(some);
    assert.deepEqual([calls(some), levels(some), selfSwitch(some, "A")], [["golden_volley=1", "plague_rain=1"], [2, 3, 2], true]);
    const all = world(); setLevel(all, IDS[0], 2); setLevel(all, IDS[1], 2); setLevel(all, IDS[2], 3);
    assert.equal(selfSwitch(all, "A"), false, "レベルがそろっていても、場面の前は未完了");
    assert.deepEqual([talk(all), all.calls.length, levels(all), selfSwitch(all, "A")], [[SCENE, FINAL], 0, [2, 2, 3], true]);
});

test("ほかの22技とほかのデータ: レベルや所持がまちまちな状態(同じ指輪の竪琴・月桂冠、ほかの指輪の技も含む)でも、対象の3技と完了の記録のほかは何も変わらない", () => {
    const w = world(), d = w.ctx.ProjectRCardDeck, all = skillIds(w);
    const others = all.filter(id => !IDS.includes(id));
    assert.deepEqual([all.length, others.length], [25, 22]);
    assert.ok(["apollo_lyre_rhythm", "apollo_laurel_wreath", ...H1_SKILLS.map(s => s[0])].every(id => others.includes(id)));
    others.forEach((id, i) => setLevel(w, id, (i % 3) + 1));
    for (const id of others.filter((_, i) => i % 4 === 0)) assert.equal(d.setCardOwned(id, true).ok, true, id);
    for (const ring of ["hermes", "janus", "athena"]) assert.equal(d.assignRingToPlayer(ring).ok, true, ring);
    for (const [id, value] of [[101, 7], [108, 4], [110, 5]]) w.ctx.$gameVariables.setValue(id, value);
    w.ctx.$gameSwitches.setValue(3, true); w.ctx.$gameParty.gainGold(500); w.frames(3);
    const before = snapshot(w), levelsBefore = others.map(id => level(w, id));
    talk(w);
    assert.deepEqual(others.map(id => level(w, id)), levelsBefore, "ほかの22技のレベル");
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `var.${VAR}: - -> 1`].sort());
});

test("誤った技IDで実行した場合: 存在しない・大文字違い・旧カードは -2 で止まり何も上げない。別の技を呼ぶだけなら中断して完了にしない。全部そろえて別の技にした誤りは実行では見抜けないので、台本の検査で止める。持っていない指輪の技は -6", () => {
    const editAll = (from, to) => event => { event.pages[0].list = JSON.parse(JSON.stringify(event.pages[0].list).split(from).join(to)); };
    const editCall = to => event => { event.pages[0].list.find(c => c.code === 357).parameters[3].skillId = to; };
    for (const wrong of ["apollo_golden_voley", "Apollo_Golden_Volley", "apollo_golden_arrow", ""]) {
        const w = world({ edit: editCall(wrong) }), all = skillIds(w), before = all.map(id => level(w, id));
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => c.after), [-2], `"${wrong}"`);
        assert.deepEqual(all.map(id => level(w, id)), before, `"${wrong}" は何も上げない`);
        assert.ok(!selfSwitch(w, "A") && messages[messages.length - 1].includes("黄金の矢を強化できない"), `"${wrong}"`);
    }
    const foreign = world({ edit: editCall("hermes_sweep") });        // Hermes の指輪を持っていない状態で、Hermes の技を呼んでしまう誤り
    talk(foreign);
    assert.deepEqual([foreign.calls.map(c => c.after), levels(foreign), level(foreign, "hermes_sweep"), selfSwitch(foreign, "A")], [[-6], [1, 1, 1], 1, false]);
    const other = world({ edit: editCall("apollo_lyre_rhythm") });    // 同じ指輪の対象外の技を呼んでしまう誤り(レベルは上がる)
    talk(other);
    assert.deepEqual([calls(other), levels(other), level(other, "apollo_lyre_rhythm"), selfSwitch(other, "A")], [["lyre_rhythm=1"], [1, 1, 1], 2, false], "対象の技のレベル確認で中断する");
    const everywhere = editAll(IDS[0], "apollo_lyre_rhythm"), hidden = world({ edit: everywhere });
    talk(hidden);
    assert.deepEqual([levels(hidden), level(hidden, "apollo_lyre_rhythm"), selfSwitch(hidden, "A")], [[1, 2, 2], 2, true], "実行では完了してしまう");
    const mutated = clone(MAP_FILE.events[REWARD]); everywhere(mutated);
    assert.ok(checkReward(mutated.pages[0].list).length > 0, "台本の検査は見つける");
});

test("独立: Apollo-1 と Hermes-1 の完了と出現条件は別々。共有する 0109 に前の成功の値が残っていても、もう片方の成功にはならない。順番を逆にしても、セーブ・ロードをはさんでも同じ", () => {
    const H = 12, spot = id => json(`data/Map${String(id).padStart(3, "0")}.json`).events[1];
    // 試験環境の enterMap はゲームを作り直すので、状態を保ったまま、MZ の場所移動の処理(performTransfer)で行き来する(テストだけの移動。ゲームには経路がない)
    const go = (w, map) => {
        const ctx = w.ctx;
        ctx.$dataMap = w.run(`(${JSON.stringify(json(`data/Map${String(map).padStart(3, "0")}.json`))})`); ctx.DataManager.onLoad(ctx.$dataMap);
        ctx.$gamePlayer.reserveTransfer(map, spot(map).x, spot(map).y + 1, 8, 0); ctx.$gamePlayer.performTransfer();
        ctx.$gameMap.clearCustomEventHitboxCaches(); ctx.$gameMap.clearPassageCache(); ctx.$gameMap.initializePassCache();
        ctx.$gameTemp.initCharacterTempDatas(); ctx.$gameMap.initMapCharactersCache(); ctx.$gamePlayer.setupCollideTriggerEventIds();
        w.frames(3);
        assert.equal(ctx.$gameMap.mapId(), map);
    };
    const prepare = () => { const w = world(); assert.equal(w.ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true); w.ctx.$gameSelfSwitches.setValue([H, 1, "B"], true); return w; };
    const state = w => ({ apollo: [levels(w), selfSwitch(w, "A")], hermes: [hermes.levels(w), hermes.selfSwitch(w, "A")] });
    // Apollo-1 → Hermes-1
    const w = prepare();
    talk(w);
    assert.deepEqual(state(w), { apollo: [[2, 2, 2], true], hermes: [[1, 1, 1], false] });
    assert.equal(w.ctx.$gameVariables.value(VAR), 1, "0109 には Apollo-1 の成功の値が残っている");
    go(w, H);
    assert.equal(w.ctx.$gameMap.event(1)._pageIndex, 0, "Hermes-1 は未完了のページ");
    w.fake = () => true;
    const blocked = hermes.talk(w);
    assert.ok(blocked[blocked.length - 1].includes("薙ぎ払いを強化できない"), "残っていた 1 を成功と読まない");
    assert.deepEqual(state(w), { apollo: [[2, 2, 2], true], hermes: [[1, 1, 1], false] });
    w.fake = null; hermes.talk(w);
    assert.deepEqual(state(w), { apollo: [[2, 2, 2], true], hermes: [[2, 2, 2], true] });
    load(w, save(w));
    assert.deepEqual(state(w), { apollo: [[2, 2, 2], true], hermes: [[2, 2, 2], true] }, "セーブ・ロードの後も別々");
    go(w, MAP);
    assert.deepEqual(talk(w), [DONE_TALK]);
    // Hermes-1 → Apollo-1
    const r = prepare();
    go(r, H); hermes.talk(r);
    assert.deepEqual(state(r), { apollo: [[1, 1, 1], false], hermes: [[2, 2, 2], true] }, "Hermes-1 を完了しても、Apollo-1 は未完了");
    go(r, MAP);
    assert.equal(pageOf(r), 0);
    talk(r);
    assert.deepEqual(state(r), { apollo: [[2, 2, 2], true], hermes: [[2, 2, 2], true] });
    assert.deepEqual(Object.keys(r.ctx.$gameSelfSwitches._data).sort(), [`${H},1,A`, `${H},1,B`, `${MAP},${REWARD},A`, `${MAP},${REWARD},B`].sort(), "使うセルフスイッチは4つだけ");
});

console.log(`passed ${passed}`);
