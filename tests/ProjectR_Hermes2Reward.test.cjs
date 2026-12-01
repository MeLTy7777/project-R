"use strict";
// Stage 5-B4-2: Hermes-2 の報酬イベント(絶・葦笛の Lv2)。開発用マップ DEV_Hermes1Reward(data/Map012.json)の3番と4番。
// 実エンジン(本物の Game_Interpreter + 全plugin)で、実際のマップファイルのイベントを、決定キー(このプロジェクトは F)で実行する。
// Map012 は開発専用。公開(配布用の出力)の前に除外または削除する。出現条件のセルフスイッチB は、本編の M1(指輪入手)がまだ無いための仮の代わり。
// 台本の検査と実行の補助は、Hermes-1 と共通の tests/ProjectR_HermesRewardFixture.cjs。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { json, MAP, VAR, TARGET, MAP_FILE, clone, hasLevel, branchOf, skillIds, level, setLevel, calls, giveToAlly, snapshot, diff, raisedEntries, save, load, raisedText, buildWorld } = F;

const REWARD = 3, STAND_IN = 4;
const SKILLS = [["hermes_zetsu", "絶"], ["hermes_reed_flute", "葦笛"]];                   // 資料 4.8 節の配分表の順
const H1_SKILLS = [["hermes_sweep", "薙ぎ払い"], ["hermes_issen", "一閃"], ["hermes_strength", "ストレングス"]];
const H1_IDS = H1_SKILLS.map(s => s[0]);
const suite = F({ reward: REWARD, standIn: STAND_IN, skills: SKILLS });
const first = F({ reward: 1, standIn: 2, skills: H1_SKILLS });                            // Hermes-1(型の比較と、独立の確認に使う)
const { IDS, rewardList, checkReward, checkStandIn, world, talk, levels, selfSwitch, pageOf } = suite;
const SCENE = "ひとりで、移動と眠りの技の使い方を確かめる。", FINAL = "二つの使い方を、確かめ終えた。", DONE_TALK = "二つの使い方は、もう確かめた。";
const H1_SCENE = "ひとりで、技の使い方を確かめる。", H1_FINAL = "三つの使い方を、確かめ終えた。", H1_DONE_TALK = "三つの使い方は、もう確かめた。";
const TOGGLE = { on: "Hermes-2 の M1 の代わりを ON にしました。", off: "Hermes-2 の M1 の代わりを OFF にしました。" };

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }
const selfKey = (event, ch) => `self.${MAP},${event},${ch}`;

test("資料とゲーム内の定義: 2技の ID・指輪・最大Lv・Lv2 の値が、強化の対象25技と配分表のとおり", () => {
    const w = world();
    assert.equal(skillIds(w).length, 25);
    for (const [id, name] of SKILLS) {
        const definition = w.ctx.ProjectRCardDeck.definitions.card(id), balance = w.ctx.$dataProjectRCardBalance.cards[id];
        assert.deepEqual([skillIds(w).includes(id), definition.ringId, definition.maxLevel, balance.name, level(w, id)], [true, "hermes", 3, name, 1], id);
        assert.ok(balance.levels[String(TARGET)] && Object.keys(balance.levels[String(TARGET)]).length > 0, id + " は Lv2 で値が変わる");
    }
    const design = F.read("docs/ProjectR_HeroineCommunicationDesign.md");
    assert.match(design, /\| Hermes-2 \| 移動と眠り \| Lv2 \| 絶、葦笛 \| 2 \| M1 の完了\(本編の入手\)、指輪を主人公が所持 \| Yuki のみ \|/);
});

test("データ: 3番(報酬)と4番(切り替え)は別のイベントで、出現条件は自分のセルフスイッチだけ。立つ位置は歩ける床。Hermes-1 の2つとは重ならない", () => {
    assert.deepEqual(MAP_FILE.events.slice(0, 5).map(e => e && e.id), [null, 1, 2, REWARD, STAND_IN]);    // 5番より後は、Lv3 の組のテストで確かめる
    assert.deepEqual([MAP_FILE.events[REWARD].name, MAP_FILE.events[STAND_IN].name], ["Hermes2_Reward", "DEV_M1_StandIn_Hermes2"]);
    const names = MAP_FILE.events.filter(Boolean).map(e => e.name), spots = MAP_FILE.events.filter(Boolean).map(e => `${e.x},${e.y}`);
    assert.deepEqual([new Set(names).size, new Set(spots).size], [names.length, spots.length]);
    assert.deepEqual(MAP_FILE.events[REWARD].pages.map(p => [p.conditions.selfSwitchValid && p.conditions.selfSwitchCh, p.conditions.switch1Valid || p.conditions.switch2Valid || p.conditions.variableValid, p.trigger]),
        [["B", false, 0], ["A", false, 0]]);
    assert.deepEqual(MAP_FILE.events[REWARD].pages[1].list.map(c => c.code), [101, 401, 0], "完了後のページは台詞だけ");
    const w = world(), map = w.ctx.$gameMap, walkable = (x, y) => [2, 4, 6, 8].some(d => map.isPassable(x, y, d));
    for (const event of MAP_FILE.events.filter(Boolean)) assert.ok(walkable(event.x, event.y + 1), event.name + " の手前");
});

test("台本の検査: 技の順番(絶 → 葦笛)と ID・呼ぶ直前の 0109 = 0・結果 1 と目標レベルの確認・失敗で中断・完了は最後の台詞の後。切り替えは3番のセルフスイッチB だけ。セルフスイッチの持ち主は3番", () => {
    assert.deepEqual(checkReward(rewardList), []);
    assert.deepEqual(checkStandIn(MAP_FILE.events[STAND_IN].pages[0].list), []);
    const helperPages = MAP_FILE.events[STAND_IN].pages;
    assert.equal(helperPages.length, 1);
    assert.equal(helperPages[0].conditions.selfSwitchValid, false);
    assert.ok(helperPages[0].list.every(c => c.code !== 123 && !(c.code === 111 && c.parameters[0] === 2)));
    assert.deepEqual(MAP_FILE.events[REWARD].pages.flatMap(p => p.list.filter(c => c.code === 123).map(c => c.parameters)), [["A", 0]]);
    const text = JSON.stringify([MAP_FILE.events[REWARD], MAP_FILE.events[STAND_IN]]);
    for (const id of H1_IDS) assert.ok(!text.includes(id), "Hermes-1 の技を参照しない: " + id);
    assert.ok(!/\[12, 1,/.test(text), "Hermes-1 のセルフスイッチを書かない");
});

test("台本の検査の検出力: 別の技(Hermes-1 の技を含む)の ID・順番の入れ替え・0109 を戻さない・中断がない・完了の位置・余計な命令・切り替えの行き先違いを見つける", () => {
    const replaceAll = (list, from, to) => JSON.parse(JSON.stringify(list).split(from).join(to));
    const blockRange = (list, id) => { const start = list.findIndex(c => c.code === 111 && c.parameters[1] === `!(${hasLevel(id, TARGET)})`); return [start, branchOf(list, start).end]; };
    const mutations = {
        "呼び出しの ID だけ Hermes-1 の技": list => { list.find(c => c.code === 357).parameters[3].skillId = "hermes_sweep"; return list; },
        "確認・呼び出し・最後の確認のすべてを Hermes-1 の技": list => replaceAll(list, "hermes_zetsu", "hermes_issen"),
        "存在しない ID": list => replaceAll(list, "hermes_reed_flute", "hermes_reed_fulte"),
        "技の順番が逆": list => { const [a, b] = blockRange(list, IDS[0]), [c, d] = blockRange(list, IDS[1]); return [...list.slice(0, a), ...list.slice(c, d + 1), ...list.slice(a, b + 1), ...list.slice(d + 1)]; },
        "技を1つ削る": list => { const [a, b] = blockRange(list, IDS[1]); list.splice(a, b - a + 1); return list; },
        "0109 = 0 がない": list => { list.splice(list.findIndex(c => c.code === 122), 1); return list; },
        "目標レベルが 3": list => { list.find(c => c.code === 357).parameters[3].targetLevel = "3"; return list; },
        "失敗しても中断しない": list => { list.splice(list.map(c => c.code).lastIndexOf(115), 1); return list; },
        "完了の記録が最後の台詞より前": list => { const i = list.findIndex(c => c.code === 123), [mark] = list.splice(i, 1); list.splice(i - 2, 0, mark); return list; },
        "本編のスイッチを操作する": list => { list.splice(1, 0, { code: 121, indent: 0, parameters: [1, 1, 0] }); return list; }
    };
    for (const [label, mutate] of Object.entries(mutations)) assert.ok(checkReward(mutate(clone(rewardList))).length > 0, label);
    for (const target of [`[12, 1, "B"]`, `[$gameMap.mapId(), 3, "B"]`, `[12, 3, "A"]`]) {
        const helper = clone(MAP_FILE.events[STAND_IN].pages[0].list);
        for (const c of helper) if (c.code === 355) c.parameters[0] = c.parameters[0].replace(`[12, 3, "B"]`, target);
        assert.ok(checkStandIn(helper).length > 0, "切り替えの行き先 " + target);
    }
});

test("型の比較: 所持の確認・技ごとのまとまり・完了の部分・切り替えイベントは、ID・名前・台詞を置き換えると Hermes-1 と同じ形", () => {
    const parts = (list, skills) => {
        const own = list.findIndex(c => c.code === 111 && c.parameters[1] === `!ProjectRCardDeck.hasPlayerRing("hermes")`);
        const blocks = skills.map(([id, label]) => {
            const start = list.findIndex(c => c.code === 111 && c.parameters[1] === `!(${hasLevel(id, TARGET)})`);
            return JSON.stringify(list.slice(start, branchOf(list, start).end + 1)).split(id).join("<ID>").split(`${label}`).join("<名前>");
        });
        const final = list.findIndex(c => c.code === 111 && c.parameters[1] === skills.map(([id]) => `(${hasLevel(id, TARGET)})`).join(" && "));
        const ending = list.slice(final).map(c => [c.code, c.indent, c.code === 111 ? "<全技>" : c.code === 401 ? "<台詞>" : c.parameters]);
        return { gate: JSON.stringify(list.slice(own, branchOf(list, own).end + 1)), blocks, ending: JSON.stringify(ending), codes: list.map(c => c.code) };
    };
    const one = parts(first.rewardList, H1_SKILLS), two = parts(rewardList, SKILLS);
    assert.equal(two.gate, one.gate, "所持の確認は同じ");
    assert.equal(new Set([...one.blocks, ...two.blocks]).size, 1, "5技のまとまりは、すべて同じ形: " + new Set([...one.blocks, ...two.blocks]).size);
    assert.equal(two.ending, one.ending, "最後の確認・最後の台詞・完了の記録・失敗の台詞の形は同じ");
    const blockLength = JSON.parse(one.blocks[0]).length;
    assert.equal(one.codes.length - two.codes.length, blockLength * (H1_SKILLS.length - SKILLS.length), "長さの違いは、技の数の分だけ");
    const helper = (event, reward) => JSON.stringify(MAP_FILE.events[event].pages[0].list.map(c => [c.code, c.indent, [401, 108, 408].includes(c.code) ? "<文>" : c.code === 355 ? c.parameters[0].replace(`[12, ${reward}, "B"]`, "<行き先>") : c.parameters]));
    assert.equal(helper(STAND_IN, REWARD), helper(2, 1), "切り替えイベントは、行き先と文章のほかは同じ");
});

test("M1 未達(新しく始めた状態)と、2つの仮の M1 の独立: 片方を ON にしても、もう片方の報酬イベントは出ない", () => {
    const w = world({ standIn: false }), before = snapshot(w);
    assert.deepEqual([pageOf(w), pageOf(w, 1)], [-1, -1]);
    assert.deepEqual([talk(w), w.calls.length, diff(before, snapshot(w))], [[], 0, []]);
    w.ctx.$gameSelfSwitches.setValue([MAP, 1, "B"], true); w.frames(2);
    assert.deepEqual([pageOf(w), pageOf(w, 1), talk(w)], [-1, 0, []], "Hermes-1 の仮の M1 は、Hermes-2 を出さない");
    w.ctx.$gameSelfSwitches.setValue([MAP, 1, "B"], false); w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], true); w.frames(2);
    assert.deepEqual([pageOf(w), pageOf(w, 1)], [0, -1], "Hermes-2 の仮の M1 は、Hermes-1 を出さない");
});

test("仮の M1 の切り替え(4番): テストプレイ専用。変わるのは3番のセルフスイッチB だけ。別のマップへ写して実行しても同じ", () => {
    const normal = world({ standIn: false }), kept = snapshot(normal);
    assert.deepEqual(talk(normal, { target: STAND_IN }), ["開発用のイベントです。テストプレイでだけ使えます。"]);
    assert.deepEqual([pageOf(normal), diff(kept, snapshot(normal))], [-1, []]);
    const w = world({ standIn: false, playtest: true }), before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 2 });
    assert.deepEqual(diff(before, snapshot(w)), [], "やめる");
    assert.equal(talk(w, { target: STAND_IN, choose: 0 }).pop(), TOGGLE.on);
    assert.deepEqual([diff(before, snapshot(w)), pageOf(w), pageOf(w, 1)], [[`${selfKey(REWARD, "B")}: - -> true`], 0, -1]);
    assert.equal(talk(w, { target: STAND_IN, choose: 1 }).pop(), TOGGLE.off);
    assert.deepEqual([diff(before, snapshot(w)), pageOf(w)], [[], -1]);
    assert.deepEqual(suite.runStandInElsewhere(), [`${MAP},${REWARD},B`]);
});

test("指輪の所持: 持っていなければ案内だけ。仲間が持っていれば戻すよう案内。どちらも強化を呼ばず、何も変えない", () => {
    const none = world({ ring: false }), before = snapshot(none);
    assert.deepEqual(talk(none), ["ヘルメースの指輪を持っていない。"]);
    assert.deepEqual([none.calls.length, selfSwitch(none, "A"), diff(before, snapshot(none))], [0, false, []]);
    const ally = world(); giveToAlly(ally); const held = snapshot(ally);
    assert.deepEqual(talk(ally), ["ヘルメースの指輪を主人公へ戻してから。"]);
    assert.deepEqual([ally.calls.length, diff(held, snapshot(ally))], [0, []]);
});

test("初回の完了(切り替えイベントから操作): 絶 → 葦笛の順に強化し、呼ぶ直前の 0109 は毎回 0。完了は最後の台詞が終わった後。変わるのは2技のレベルと3番のセルフスイッチA・B だけ", () => {
    const w = world({ standIn: false, playtest: true });
    w.ctx.$gameVariables.setValue(VAR, 1);
    const before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 0 });
    let duringFinal = null;
    const messages = talk(w, { hook: text => { if (text.includes(FINAL)) duringFinal = selfSwitch(w, "A"); } });
    assert.deepEqual(messages, [SCENE, ...SKILLS.map(s => raisedText(s[1])), FINAL]);
    assert.deepEqual(calls(w), ["zetsu=1", "reed_flute=1"]);
    assert.ok(w.calls.every(c => c.name === "RaiseSkillLevel" && c.before === 0), JSON.stringify(w.calls));
    assert.equal(duringFinal, false, "最後の台詞の間は、まだ完了にしない");
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [[2, 2], true, 1]);
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `${selfKey(REWARD, "B")}: - -> true`].sort());
});

test("繰り返し: 完了後は何度話しかけても完了後の台詞だけで、強化を呼ばず、何も変えない。仮の M1 を OFF にしても完了は残る", () => {
    const w = world(); talk(w);
    const after = snapshot(w);
    for (let i = 0; i < 3; i++) assert.deepEqual(talk(w), [DONE_TALK]);
    assert.deepEqual([w.calls.length, diff(after, snapshot(w))], [2, []]);
    w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], false); w.frames(2);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length], [1, [DONE_TALK], 2]);
});

test("セーブとロード: 仮の M1・レベル・完了の記録が保存される。完了後の再実行は何も変えない。強化の前のセーブを読むと、未完了に戻って、もう一度できる", () => {
    const w = world(), early = save(w);
    talk(w);
    const done = save(w), after = snapshot(w);
    load(w, done);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), selfSwitch(w, "B"), pageOf(w)], [[2, 2], true, true, 1]);
    assert.deepEqual([talk(w), w.calls.length], [[DONE_TALK], 2]);
    assert.deepEqual(diff(after, snapshot(w)), []);
    load(w, early);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [[1, 1], false, 0]);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), calls(w).slice(2)], [[2, 2], true, ["zetsu=1", "reed_flute=1"]]);
});

test("途中の失敗(指輪が仲間へ。-6): 1・2番目のどこで失敗しても、そこで止まり、済んだ分を残して、後でやり直せる", () => {
    for (let k = 0; k < SKILLS.length; k++) suite.partialFailure("ally", k, { scene: SCENE, final: FINAL });
});
test("途中の失敗(戦闘中。-4): 1・2番目のどこで失敗しても、そこで止まり、済んだ分を残して、後でやり直せる", () => {
    for (let k = 0; k < SKILLS.length; k++) suite.partialFailure("battle", k, { scene: SCENE, final: FINAL });
});

test("結果 1 と目標レベルの両方が必要(1・2番目の両方): 結果だけ 1・結果 2・何もしない(前の 1 が残っていても)・失敗の値は、どれも中断して完了にしない", () => {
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

test("目標以上の技: 呼ばず、下げない。2技とも Lv2 以上なら、強化を呼ばずに場面と最後の台詞の後で完了する", () => {
    const some = world(); setLevel(some, "hermes_zetsu", 3);
    talk(some);
    assert.deepEqual([calls(some), levels(some), selfSwitch(some, "A")], [["reed_flute=1"], [3, 2], true]);
    const both = world(); setLevel(both, IDS[0], 2); setLevel(both, IDS[1], 3);
    assert.deepEqual([talk(both), both.calls.length, levels(both), selfSwitch(both, "A")], [[SCENE, FINAL], 0, [2, 3], true]);
});

test("ほかの23技とほかのデータ: レベルや所持がまちまちな状態(Hermes-1 の技も含む)でも、対象の2技と完了の記録のほかは何も変わらない", () => {
    const w = world(), d = w.ctx.ProjectRCardDeck, all = skillIds(w);
    const others = all.filter(id => !IDS.includes(id));
    assert.deepEqual([all.length, others.length], [25, 23]);
    assert.ok(H1_IDS.every(id => others.includes(id)));
    others.forEach((id, i) => setLevel(w, id, (i % 3) + 1));
    for (const id of others.filter((_, i) => i % 4 === 0)) assert.equal(d.setCardOwned(id, true).ok, true, id);
    for (const ring of ["janus", "athena"]) assert.equal(d.assignRingToPlayer(ring).ok, true, ring);
    for (const [id, value] of [[101, 7], [108, 4], [110, 5]]) w.ctx.$gameVariables.setValue(id, value);
    w.ctx.$gameSwitches.setValue(3, true); w.ctx.$gameParty.gainGold(500); w.frames(3);
    const before = snapshot(w), levelsBefore = others.map(id => level(w, id));
    talk(w);
    assert.deepEqual(others.map(id => level(w, id)), levelsBefore, "ほかの23技のレベル");
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `var.${VAR}: - -> 1`].sort());
});

test("誤った技IDで実行した場合: 存在しない・大文字違い・指輪の技でないカードは -2 で止まり何も上げない。別の技を呼ぶだけなら中断。全部そろえて別の技にした誤りは実行では見抜けないので、台本の検査で止める", () => {
    const editAll = (from, to) => event => { event.pages[0].list = JSON.parse(JSON.stringify(event.pages[0].list).split(from).join(to)); };
    const editCall = to => event => { event.pages[0].list.find(c => c.code === 357).parameters[3].skillId = to; };
    for (const wrong of ["hermes_zetu", "Hermes_Zetsu", "hermes_sword_attack", ""]) {
        const w = world({ edit: editCall(wrong) }), all = skillIds(w), before = all.map(id => level(w, id));
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => c.after), [-2], `"${wrong}"`);
        assert.deepEqual(all.map(id => level(w, id)), before, `"${wrong}" は何も上げない`);
        assert.ok(!selfSwitch(w, "A") && messages[messages.length - 1].includes("絶を強化できない"), `"${wrong}"`);
    }
    const other = world({ edit: editCall("hermes_sweep") });          // Hermes-1 の技を呼んでしまう誤り
    talk(other);
    assert.deepEqual([calls(other), levels(other), level(other, "hermes_sweep"), selfSwitch(other, "A")], [["sweep=1"], [1, 1], 2, false], "対象の技のレベル確認で中断する");
    const everywhere = editAll("hermes_zetsu", "hermes_issen"), hidden = world({ edit: everywhere });
    talk(hidden);
    assert.deepEqual([levels(hidden), level(hidden, "hermes_issen"), selfSwitch(hidden, "A")], [[1, 2], 2, true], "実行では完了してしまう");
    const mutated = clone(MAP_FILE.events[REWARD]); everywhere(mutated);
    assert.ok(checkReward(mutated.pages[0].list).length > 0, "台本の検査は見つける");
});

test("独立: Hermes-1 と Hermes-2 の完了は別々。共有する 0109 に前の成功の値が残っていても、もう片方の成功にはならない。順番を逆にしても、途中の失敗やセーブ・ロードをはさんでも同じ", () => {
    const openBoth = w => { w.ctx.$gameSelfSwitches.setValue([MAP, 1, "B"], true); w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], true); w.frames(2); };
    const state = w => ({ one: [first.levels(w), first.selfSwitch(w, "A"), pageOf(w, 1)], two: [levels(w), selfSwitch(w, "A"), pageOf(w)] });
    // Hermes-1 → Hermes-2
    const w = world(); openBoth(w);
    first.talk(w);
    assert.deepEqual(state(w), { one: [[2, 2, 2], true, 1], two: [[1, 1], false, 0] }, "Hermes-1 を完了しても、Hermes-2 は未完了");
    assert.equal(w.ctx.$gameVariables.value(VAR), 1, "0109 には Hermes-1 の成功の値が残っている");
    w.fake = () => true;                                            // コマンドが何もしない状態で Hermes-2 を実行
    const blocked = talk(w);
    assert.ok(blocked[blocked.length - 1].includes("絶を強化できない"), "残っていた 1 を成功と読まない");
    assert.deepEqual(state(w), { one: [[2, 2, 2], true, 1], two: [[1, 1], false, 0] });
    w.fake = null; talk(w);
    assert.deepEqual(state(w), { one: [[2, 2, 2], true, 1], two: [[2, 2], true, 1] });
    assert.deepEqual([talk(w), first.talk(w)], [[DONE_TALK], [H1_DONE_TALK]], "完了後の台詞もそれぞれ");
    // Hermes-2 → Hermes-1(途中の失敗とセーブ・ロードをはさむ)
    const r = world(); openBoth(r);
    talk(r);
    assert.deepEqual(state(r), { one: [[1, 1, 1], false, 0], two: [[2, 2], true, 1] }, "Hermes-2 を完了しても、Hermes-1 は未完了");
    let fired = false;
    first.talk(r, { hook: text => { if (!fired && text.includes(raisedText("薙ぎ払い"))) { fired = true; r.ctx.$gameParty._inBattle = true; } } });
    r.ctx.$gameParty._inBattle = false;
    assert.deepEqual(state(r), { one: [[2, 1, 1], false, 0], two: [[2, 2], true, 1] });
    load(r, save(r));
    assert.deepEqual(state(r), { one: [[2, 1, 1], false, 0], two: [[2, 2], true, 1] }, "セーブ・ロードの後も別々");
    const from = r.calls.length, retry = first.talk(r);
    assert.deepEqual([calls(r).slice(from), retry], [["issen=1", "strength=1"], [H1_SCENE, raisedText("一閃"), raisedText("ストレングス"), H1_FINAL]]);
    assert.deepEqual(state(r), { one: [[2, 2, 2], true, 1], two: [[2, 2], true, 1] });
    assert.deepEqual(Object.keys(r.ctx.$gameSelfSwitches._data).sort(), [`${MAP},1,A`, `${MAP},1,B`, `${MAP},${REWARD},A`, `${MAP},${REWARD},B`], "使うセルフスイッチは4つだけ");
});

console.log(`passed ${passed}`);
