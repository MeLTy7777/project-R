"use strict";
// Hermes の Lv3 報酬イベント(Hermes-3・Hermes-4)で共通のテスト項目。テスト専用で、ゲームには含まれない。
//   ProjectR_Hermes3Reward.test.cjs・ProjectR_Hermes4Reward.test.cjs から、組ごとの設定を渡して実行する。
//   実エンジン(本物の Game_Interpreter + 全plugin)で、実際のマップファイル data/Map012.json のイベントを、決定キー(このプロジェクトは F)で実行する。
//   Map012 は開発専用。セルフスイッチB(M1)と C(追加の本編の区切り。未定)は、本編の条件がまだ無いための仮の代わり。実機(MZ)の起動・見た目は扱わない。
const assert = require("node:assert/strict");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { MAP, VAR, MAP_FILE, clone, hasLevel, branchOf, skillIds, level, setLevel, calls, giveToAlly, snapshot, diff, save, load, buildWorld } = F;

const selfKey = (event, ch) => `self.${MAP},${event},${ch}`;
const short = id => id.replace("hermes_", "");

// group = { number, reward, skills, texts: { scene, final, done }, base(同じ技の Lv2 の組), others(独立を確かめるほかの組) }
// ほかの組 = { name, reward, m1, story(Lv3 の組だけ), skills, texts, target }
module.exports = function lv3Cases(group) {
    const { number, reward: REWARD, skills: SKILLS, texts, base, others } = group;
    const M1 = REWARD + 1, STORY = REWARD + 2, NAME = `Hermes-${number}`;
    const suite = F({ reward: REWARD, standIn: M1, skills: SKILLS, target: 3 });
    const { IDS, rewardList, checkReward, checkStandIn, world, talk, levels, selfSwitch, pageOf, raisedText, raisedEntries } = suite;
    const baseSuite = F({ reward: base.reward, standIn: base.m1, skills: base.skills, target: 2 });
    const N = SKILLS.length, ALL1 = IDS.map(() => 1), ALL2 = IDS.map(() => 2), ALL3 = IDS.map(() => 3);
    const otherSkillCount = 25 - N;
    const skipText = label => `${label}は Lv2 がまだなので、今回は飛ばします。`;
    const INCOMPLETE = "そろっていない技があるので、完了にしません。";
    const NO_SKILL = "Lv2 の技がないので、まだ稽古できません。";
    const NO_STORY = "本編の区切り(仮)が、まだです。";
    const TOGGLES = [{ event: M1, letter: "B", on: `${NAME} の M1 の代わりを ON にしました。`, off: `${NAME} の M1 の代わりを OFF にしました。` },
        { event: STORY, letter: "C", on: `${NAME} の区切りの代わりを ON にしました。`, off: `${NAME} の区切りの代わりを OFF にしました。` }];
    const DONE_RUN = [texts.scene, ...SKILLS.map(s => raisedText(s[1])), texts.final];
    // どの呼び出しも、呼ぶ前の保存レベルがちょうど 2(Lv1 から Lv3 へは上げない)
    const onlyFromLv2 = (w, from = 0) => assert.ok(w.calls.slice(from).every(c => c.levelBefore === 2), "呼ぶのは Lv2 の技だけ " + JSON.stringify(w.calls));
    const setLevels = (w, list) => list.forEach((n, i) => setLevel(w, IDS[i], n));

    let passed = 0;
    function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }

    test(`資料とゲーム内の定義: ${N}技の ID・指輪・最大Lv 3・Lv3 で変わる値があり、配分表の ${NAME} の行は「M1・所持・同じ技の Lv2・追加の本編の区切り」`, () => {
        const w = world({ prereq: false });
        assert.equal(skillIds(w).length, 25);
        for (const [id, name] of SKILLS) {
            const definition = w.ctx.ProjectRCardDeck.definitions.card(id), balance = w.ctx.$dataProjectRCardBalance.cards[id];
            assert.deepEqual([skillIds(w).includes(id), definition.ringId, definition.maxLevel, balance.name, level(w, id)], [true, "hermes", 3, name, 1], id);
            assert.ok(balance.levels["3"] && Object.keys(balance.levels["3"]).length > 0, id + " は Lv3 で値が変わる");
        }
        const row = F.read("docs/ProjectR_HeroineCommunicationDesign.md").split("\n").find(l => l.startsWith(`| ${NAME} |`));
        for (const part of ["| Lv3 |", SKILLS.map(s => s[1]).join("、"), `| ${N} |`, "M1 の完了(本編の入手)", "指輪を主人公が所持", "同じ技の Lv2 を取得済み", "追加の本編の区切り(未定)"]) assert.ok(row && row.includes(part), part);
    });

    test(`データ: ${REWARD}番(報酬)・${M1}番(仮の M1)・${STORY}番(仮の区切り)。報酬の出現条件は自分のセルフスイッチだけで、本編のスイッチ・変数を使わない。立つ位置は歩ける床で、位置と名前は重ならない`, () => {
        assert.deepEqual([REWARD, M1, STORY].map(i => [MAP_FILE.events[i].id, MAP_FILE.events[i].name]),
            [[REWARD, `Hermes${number}_Reward`], [M1, `DEV_M1_StandIn_Hermes${number}`], [STORY, `DEV_Story_StandIn_Hermes${number}`]]);
        MAP_FILE.events.forEach((e, i) => assert.equal(e ? e.id : null, i ? i : null, "イベントは番号の位置に置く"));
        const all = MAP_FILE.events.filter(Boolean);
        assert.deepEqual([new Set(all.map(e => e.name)).size, new Set(all.map(e => `${e.x},${e.y}`)).size], [all.length, all.length]);
        assert.deepEqual(MAP_FILE.events[REWARD].pages.map(p => [p.conditions.selfSwitchValid && p.conditions.selfSwitchCh, p.conditions.switch1Valid || p.conditions.switch2Valid || p.conditions.variableValid, p.trigger]),
            [["B", false, 0], ["A", false, 0]]);
        assert.deepEqual(MAP_FILE.events[REWARD].pages[1].list.map(c => c.code), [101, 401, 0], "完了後のページは台詞だけ");
        for (const helper of [M1, STORY]) {
            const pages = MAP_FILE.events[helper].pages, c = pages[0].conditions;
            assert.deepEqual([pages.length, c.selfSwitchValid || c.switch1Valid || c.switch2Valid || c.variableValid, pages[0].trigger], [1, false, 0]);
        }
        assert.ok(MAP_FILE.note.includes("Hermes4Reward.test.cjs") && MAP_FILE.note.includes("HermesLv3RewardCases.cjs"), "メモ欄の削除手順にテストがある");
        assert.ok(MAP_FILE.note.includes("セルフスイッチC") && MAP_FILE.note.includes("仮の代わり"), "仮の条件の注意書き");
        const w = world(), map = w.ctx.$gameMap, walkable = (x, y) => [2, 4, 6, 8].some(d => map.isPassable(x, y, d));
        for (const event of all) assert.ok(walkable(event.x, event.y + 1), event.name + " の手前");
    });

    test("台本の検査: 区切り → 所持 → Lv2 の技がある → 場面 → 技ごと(Lv3 未満 → Lv2 取得済み → 0109 = 0 → 呼ぶ → 結果 1 と Lv3)→ 全技 → 完了。切り替えは、それぞれ自分の組の B か C だけ", () => {
        assert.deepEqual(checkReward(rewardList), []);
        assert.deepEqual(checkStandIn(MAP_FILE.events[M1].pages[0].list, "B"), []);
        assert.deepEqual(checkStandIn(MAP_FILE.events[STORY].pages[0].list, "C"), []);
        assert.deepEqual(MAP_FILE.events[REWARD].pages.flatMap(p => p.list.filter(c => c.code === 123).map(c => c.parameters)), [["A", 0]]);
        const text = JSON.stringify([REWARD, M1, STORY].map(i => MAP_FILE.events[i]));
        const mine = new Set(IDS);
        for (const id of ["hermes_sweep", "hermes_issen", "hermes_strength", "hermes_zetsu", "hermes_reed_flute"]) if (!mine.has(id)) assert.ok(!text.includes(id), "ほかの組の技を参照しない: " + id);
        for (const [, event] of text.matchAll(/setValue\(\[12, (\d+),/g)) assert.equal(Number(event), REWARD, "ほかのイベントのセルフスイッチを書かない");
    });

    test("台本の検査の検出力: ID・順番・0109・中断・完了の位置・Lv2 の確認の抜けや違い・区切りの確認の抜けや逆・切り替えの行き先違いを見つける", () => {
        const replaceAll = (list, from, to) => JSON.parse(JSON.stringify(list).split(from).join(to));
        const find = (list, parameter) => list.findIndex(c => c.code === 111 && c.parameters[1] === parameter);
        const blockRange = (list, id) => { const start = find(list, `!(${hasLevel(id, 3)})`); return [start, branchOf(list, start).end]; };
        const removeBranch = (list, at) => { list.splice(at, branchOf(list, at).end - at + 1); return list; };
        const unwrapPrerequisite = (list, id) => {                      // Lv2 の確認を外して、直接呼ぶ(= Lv1 から Lv3 に上げられてしまう)
            const at = find(list, hasLevel(id, 2)), pre = branchOf(list, at);
            list.splice(at, pre.end - at + 1, ...pre.then.filter((c, i) => i < pre.then.length - 1).map(c => ({ ...c, indent: c.indent - 1 })));
            return list;
        };
        const other = IDS[0] === "hermes_sweep" ? "hermes_zetsu" : "hermes_sweep";
        const mutations = {
            "呼び出しの ID だけ別の組の技": list => { list.find(c => c.code === 357).parameters[3].skillId = other; return list; },
            "1つ目の技をすべて別の組の技に": list => replaceAll(list, IDS[0], other),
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
            "区切りの確認がない": list => removeBranch(list, list.findIndex(c => c.code === 111 && c.parameters[0] === 2)),
            "区切りの確認が逆(ON で中断)": list => { list.find(c => c.code === 111 && c.parameters[0] === 2).parameters[2] = 0; return list; },
            "区切りの確認で中断しない": list => { const at = list.findIndex(c => c.code === 111 && c.parameters[0] === 2); list.splice(list.findIndex((c, i) => i > at && c.code === 115), 1); return list; },
            "区切りの確認が M1 の B": list => { list.find(c => c.code === 111 && c.parameters[0] === 2).parameters[1] = "B"; return list; },
            "Lv2 の技が無いときの中断がない": list => removeBranch(list, list.findIndex(c => c.code === 111 && String(c.parameters[1]).startsWith("!(((") && String(c.parameters[1]).includes(") || (")))
        };
        for (const [label, mutate] of Object.entries(mutations)) assert.ok(checkReward(mutate(clone(rewardList))).length > 0, label);
        for (const [helper, letter, wrongLetter] of [[M1, "B", "C"], [STORY, "C", "B"]]) {
            const otherReward = REWARD === 5 ? 8 : 5;
            for (const target of [`[12, ${base.reward}, "${letter}"]`, `[12, ${otherReward}, "${letter}"]`, `[$gameMap.mapId(), ${REWARD}, "${letter}"]`, `[12, ${REWARD}, "${wrongLetter}"]`, `[12, ${REWARD}, "A"]`]) {
                const list = clone(MAP_FILE.events[helper].pages[0].list);
                for (const c of list) if (c.code === 355) c.parameters[0] = c.parameters[0].replace(`[12, ${REWARD}, "${letter}"]`, target);
                assert.ok(checkStandIn(list, letter).length > 0, `${letter} の切り替えの行き先 ${target}`);
            }
        }
    });

    test(`型の比較: ${base.name} の型に「区切りの確認」「Lv2 の技がある確認」「技ごとの Lv2 の確認」を足した形。強化の本体・所持の確認・完了の部分・切り替えイベントは同じ形`, () => {
        const find = (list, parameter) => list.findIndex(c => c.code === 111 && c.parameters[1] === parameter);
        const slice = (list, at) => list.slice(at, branchOf(list, at).end + 1);
        const OWN = '!ProjectRCardDeck.hasPlayerRing("hermes")';
        assert.deepEqual(slice(rewardList, find(rewardList, OWN)), slice(baseSuite.rewardList, find(baseSuite.rewardList, OWN)), "所持の確認は同じ");
        const bodies = new Set();
        for (const [i, [id, label]] of base.skills.entries()) {
            const lv2 = branchOf(baseSuite.rewardList, find(baseSuite.rewardList, `!(${hasLevel(id, 2)})`)).then;
            const pre = branchOf(rewardList, find(rewardList, hasLevel(IDS[i], 2)));
            const lv3 = pre.then.map(c => ({ ...c, indent: c.indent - 1 }));
            const normalized = JSON.parse(JSON.stringify(lv3).split(IDS[i]).join(id).split("Lv3").join("Lv2").split(".level >= 3").join(".level >= 2").split('"targetLevel":"3"').join('"targetLevel":"2"'));
            assert.deepEqual(normalized, lv2, `${label} の強化の本体`);
            bodies.add(JSON.stringify(lv3).split(IDS[i]).join("<ID>").split(SKILLS[i][1]).join("<名前>"));
            assert.deepEqual(pre.otherwise.map(c => c.code), [101, 401, 0], "Lv2 がまだの側は、案内だけ");
        }
        assert.equal(bodies.size, 1, "技ごとの本体はすべて同じ形");
        const ending = (list, ids, target) => list.slice(find(list, ids.map(id => `(${hasLevel(id, target)})`).join(" && "))).map(c => [c.code, c.indent, c.code === 111 ? "<全技>" : c.code === 401 ? "<台詞>" : c.parameters]);
        assert.deepEqual(ending(rewardList, IDS, 3), ending(baseSuite.rewardList, base.skills.map(s => s[0]), 2), "最後の確認・最後の台詞・完了の記録の形は同じ");
        const shape = (event, rewardId, letter) => JSON.stringify(MAP_FILE.events[event].pages[0].list.map(c => [c.code, c.indent,
            [401, 108, 408].includes(c.code) ? "<文>" : c.code === 355 ? c.parameters[0].replace(`[12, ${rewardId}, "${letter}"]`, "<行き先>") : [102, 402].includes(c.code) ? JSON.stringify(c.parameters).replace(/(M1|区切り)の代わりを/g, "<名前>を") : c.parameters]));
        assert.equal(shape(M1, REWARD, "B"), shape(base.m1, base.reward, "B"), "仮の M1 の切り替えは同じ形");
        assert.equal(shape(STORY, REWARD, "C"), shape(base.m1, base.reward, "B"), "仮の区切りの切り替えも同じ形");
    });

    test("条件の分離: 仮の M1 だけ・区切りだけでは強化しない。両方そろった場合だけ進む。本編のスイッチ・変数では開かない", () => {
        for (const [m1, story] of [[false, false], [true, false], [false, true]]) {
            const w = world({ standIn: m1, story }), before = snapshot(w), label = `M1=${m1} 区切り=${story}`;
            assert.equal(pageOf(w), m1 ? 0 : -1, label);
            assert.deepEqual(talk(w), m1 ? [NO_STORY] : [], label);
            assert.deepEqual([w.calls.length, levels(w), selfSwitch(w, "A"), diff(before, snapshot(w))], [0, ALL2, false, []], label);
        }
        const w = world({ standIn: false, story: false });
        for (let i = 1; i <= 20; i++) w.ctx.$gameSwitches.setValue(i, true);
        for (let i = 101; i <= 110; i++) if (i !== VAR) w.ctx.$gameVariables.setValue(i, 99);
        w.frames(3);
        assert.deepEqual([pageOf(w), talk(w), w.calls.length], [-1, [], 0]);
        w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], true); w.frames(2);
        assert.deepEqual([talk(w), w.calls.length], [[NO_STORY], 0], "スイッチ・変数は区切りの代わりにならない");
        w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "C"], true); w.frames(2);
        talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [ALL3, true]);
    });

    test(`条件の分離(ほかの組): ほかの組の仮の条件をすべて ON にしても ${NAME} は開かない。${NAME} の条件を ON にしても、ほかの組は開かない`, () => {
        const w = world({ standIn: false, story: false });
        const openOthers = on => { for (const o of others) for (const ch of o.story ? ["B", "C"] : ["B"]) w.ctx.$gameSelfSwitches.setValue([MAP, o.reward, ch], on); w.frames(2); };
        openOthers(true);
        assert.deepEqual([pageOf(w), talk(w), w.calls.length], [-1, [], 0]);
        w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], true); w.frames(2);
        assert.deepEqual([talk(w), w.calls.length], [[NO_STORY], 0], "ほかの組の区切りは使わない");
        openOthers(false);
        w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "C"], true); w.frames(2);
        assert.equal(pageOf(w), 0);
        for (const o of others) assert.equal(pageOf(w, o.reward), -1, o.name);
    });

    test("仮の条件の切り替え(2つ): テストプレイ専用。変わるのは、自分の組の B か C の片方だけ。別のマップへ写して実行しても同じ", () => {
        for (const t of TOGGLES) {
            const normal = world({ standIn: false, story: false }), kept = snapshot(normal);
            assert.deepEqual(talk(normal, { target: t.event }), ["開発用のイベントです。テストプレイでだけ使えます。"]);
            assert.deepEqual([pageOf(normal), diff(kept, snapshot(normal))], [-1, []]);
            const w = world({ standIn: false, story: false, playtest: true }), before = snapshot(w);
            talk(w, { target: t.event, choose: 2 });
            assert.deepEqual(diff(before, snapshot(w)), [], "やめる");
            assert.equal(talk(w, { target: t.event, choose: 0 }).pop(), t.on);
            assert.deepEqual(diff(before, snapshot(w)), [`${selfKey(REWARD, t.letter)}: - -> true`]);
            assert.equal(talk(w, { target: t.event, choose: 1 }).pop(), t.off);
            assert.deepEqual(diff(before, snapshot(w)), []);
            assert.deepEqual(suite.runStandInElsewhere(t.event), [`${MAP},${REWARD},${t.letter}`]);
        }
    });

    test("指輪の所持: 仮の条件がそろい Lv2 でも、持っていなければ案内だけ。仲間が持っていれば戻すよう案内。どちらも強化を呼ばない", () => {
        const none = world({ ring: false }), before = snapshot(none);
        assert.deepEqual(talk(none), ["ヘルメースの指輪を持っていない。"]);
        assert.deepEqual([none.calls.length, levels(none), selfSwitch(none, "A"), diff(before, snapshot(none))], [0, ALL2, false, []]);
        const ally = world(); giveToAlly(ally); const held = snapshot(ally);
        assert.deepEqual(talk(ally), ["ヘルメースの指輪を主人公へ戻してから。"]);
        assert.deepEqual([ally.calls.length, diff(held, snapshot(ally))], [0, []]);
    });

    test(`Lv2 の前提: ${N}技とも Lv1 なら、場面の前で終わる。何も呼ばず、何も変えない(Lv1 から Lv3 へは上げない)`, () => {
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
            assert.deepEqual(messages, [texts.scene, ...SKILLS.map((s, i) => (start[i] === 2 ? raisedText(s[1]) : skipText(s[1]))), INCOMPLETE], label);
            assert.deepEqual(calls(w), IDS.filter((_, i) => start[i] === 2).map(id => `${short(id)}=1`), label);
            assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [start.map(n => (n === 2 ? 3 : 1)), false, 0], label);
            const from = w.calls.length;
            assert.deepEqual([talk(w).includes(INCOMPLETE), w.calls.length], [true, from], label + ": もう一度話しても Lv1 の技は呼ばない");
            load(w, save(w));
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [start.map(n => (n === 2 ? 3 : 1)), false], label + ": 途中の状態がセーブ・ロードで残る");
            IDS.forEach((id, i) => { if (start[i] === 1) setLevel(w, id, 2); });
            assert.deepEqual(talk(w), [texts.scene, ...SKILLS.filter((_, i) => start[i] === 1).map(s => raisedText(s[1])), texts.final], label + ": 残り");
            assert.deepEqual(calls(w).slice(from), IDS.filter((_, i) => start[i] === 1).map(id => `${short(id)}=1`), label);
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [ALL3, true], label);
            onlyFromLv2(w);
        }
    });

    test("Lv2 の確認は呼ぶ直前: 前の台詞の間に次の技が Lv1 に戻ったら、呼ばずに飛ばす(完了にしない)", () => {
        for (let k = 0; k < N; k++) {
            const w = world(); let fired = false;
            const cue = k === 0 ? texts.scene : raisedText(SKILLS[k - 1][1]);
            const messages = talk(w, { hook: text => { if (!fired && text.includes(cue)) { fired = true; setLevel(w, IDS[k], 1); } } });
            assert.ok(messages.includes(skipText(SKILLS[k][1])) && messages[messages.length - 1] === INCOMPLETE, `${k + 1}番目`);
            assert.deepEqual(calls(w), IDS.filter((_, i) => i !== k).map(id => `${short(id)}=1`));
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [IDS.map((_, i) => (i === k ? 1 : 3)), false]);
            onlyFromLv2(w);
        }
    });

    test(`初回の完了(切り替えイベント2つから操作): 表の順に Lv3 へ上げ、呼ぶ直前の 0109 は毎回 0。完了は最後の台詞が終わった後。変わるのは${N}技のレベルと${REWARD}番のセルフスイッチA・B・C だけ`, () => {
        const w = world({ standIn: false, story: false, playtest: true });
        w.ctx.$gameVariables.setValue(VAR, 1);
        const before = snapshot(w);
        for (const t of TOGGLES) talk(w, { target: t.event, choose: 0 });
        let duringFinal = null;
        const messages = talk(w, { hook: text => { if (text.includes(texts.final)) duringFinal = selfSwitch(w, "A"); } });
        assert.deepEqual(messages, DONE_RUN);
        assert.deepEqual(calls(w), IDS.map(id => `${short(id)}=1`));
        assert.ok(w.calls.every(c => c.name === "RaiseSkillLevel" && c.before === 0), JSON.stringify(w.calls));
        onlyFromLv2(w);
        assert.equal(duringFinal, false, "最後の台詞の間は、まだ完了にしない");
        assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [ALL3, true, 1]);
        assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), ...["A", "B", "C"].map(ch => `${selfKey(REWARD, ch)}: - -> true`)].sort());
    });

    test("繰り返し: 完了後は完了後の台詞だけで、強化を呼ばず、何も変えない。仮の条件を OFF にしても完了は残る", () => {
        const w = world(); talk(w);
        const after = snapshot(w);
        for (let i = 0; i < 3; i++) assert.deepEqual(talk(w), [texts.done]);
        assert.deepEqual([w.calls.length, diff(after, snapshot(w))], [N, []]);
        for (const ch of ["B", "C"]) w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, ch], false);
        w.frames(2);
        assert.deepEqual([pageOf(w), talk(w), w.calls.length], [1, [texts.done], N]);
    });

    test("セーブとロード: 仮の条件2つ・レベル・完了の記録が保存される。強化の前のセーブを読むと、未完了に戻って、もう一度できる", () => {
        const w = world(), early = save(w);
        talk(w);
        const done = save(w), after = snapshot(w);
        load(w, done);
        assert.deepEqual([levels(w), ["A", "B", "C"].map(ch => selfSwitch(w, ch)), pageOf(w)], [ALL3, [true, true, true], 1]);
        assert.deepEqual([talk(w), w.calls.length], [[texts.done], N]);
        assert.deepEqual(diff(after, snapshot(w)), []);
        load(w, early);
        assert.deepEqual([levels(w), ["A", "B", "C"].map(ch => selfSwitch(w, ch) === true), pageOf(w)], [ALL2, [false, true, true], 0]);
        talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A"), calls(w).slice(N)], [ALL3, true, IDS.map(id => `${short(id)}=1`)]);
        onlyFromLv2(w);
    });

    test(`途中の失敗(指輪が仲間へ。-6): 1〜${N}番目のどこで失敗しても、そこで止まり、済んだ分を残して、後でやり直せる`, () => {
        for (let k = 0; k < N; k++) suite.partialFailure("ally", k, texts);
    });
    test(`途中の失敗(戦闘中。-4): 1〜${N}番目のどこで失敗しても、そこで止まり、済んだ分を残して、後でやり直せる`, () => {
        for (let k = 0; k < N; k++) suite.partialFailure("battle", k, texts);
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
        talk(w, { abortOn: texts.final });
        assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), w.calls.length], [ALL3, false, 0, N]);
        assert.deepEqual([talk(w), w.calls.length, selfSwitch(w, "A"), pageOf(w)], [[texts.scene, texts.final], N, true, 1]);
    });

    test("すでに Lv3 の技: 呼ばず、下げない。全技 Lv3 なら、強化を呼ばずに場面と最後の台詞の後で完了する。Lv3 と Lv1 の混在でも Lv1 は呼ばない", () => {
        const some = world(); setLevel(some, IDS[0], 3);
        talk(some);
        assert.deepEqual([calls(some), levels(some), selfSwitch(some, "A")], [IDS.slice(1).map(id => `${short(id)}=1`), ALL3, true]);
        const all = world(); setLevels(all, ALL3);
        assert.deepEqual([talk(all), all.calls.length, levels(all), selfSwitch(all, "A")], [[texts.scene, texts.final], 0, ALL3, true]);
        const mixed = world(); setLevels(mixed, IDS.map((_, i) => (i === 0 ? 3 : 1)));
        assert.deepEqual([talk(mixed).pop(), mixed.calls.length, levels(mixed), selfSwitch(mixed, "A")], [INCOMPLETE, 0, IDS.map((_, i) => (i === 0 ? 3 : 1)), false]);
    });

    test(`ほかの${otherSkillCount}技とほかのデータ: レベルや所持がまちまちな状態でも、対象の${N}技と完了の記録のほかは何も変わらない`, () => {
        const w = world(), d = w.ctx.ProjectRCardDeck, all = skillIds(w);
        const rest = all.filter(id => !IDS.includes(id));
        assert.deepEqual([all.length, rest.length], [25, otherSkillCount]);
        rest.forEach((id, i) => setLevel(w, id, (i % 3) + 1));
        for (const id of rest.filter((_, i) => i % 4 === 0)) assert.equal(d.setCardOwned(id, true).ok, true, id);
        for (const ring of ["janus", "athena"]) assert.equal(d.assignRingToPlayer(ring).ok, true, ring);
        for (const [id, value] of [[101, 7], [108, 4], [110, 5]]) w.ctx.$gameVariables.setValue(id, value);
        w.ctx.$gameSwitches.setValue(3, true); w.ctx.$gameParty.gainGold(500); w.frames(3);
        const before = snapshot(w), levelsBefore = rest.map(id => level(w, id));
        talk(w);
        assert.deepEqual(rest.map(id => level(w, id)), levelsBefore, `ほかの${otherSkillCount}技のレベル`);
        assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(REWARD, "A")}: - -> true`, `var.${VAR}: - -> 1`].sort());
    });

    test("誤った技IDで実行した場合: 存在しない ID は -2 で何も上げない。別の技を呼ぶ誤りは、Lv2 の確認を通っても対象の確認で中断するが、別の技は上がる(Lv1 からでも)ので、台本の検査で止める", () => {
        const editCall = to => event => { event.pages[0].list.find(c => c.code === 357).parameters[3].skillId = to; };
        for (const wrong of [IDS[0] + "x", IDS[0].toUpperCase(), "hermes_sword_attack", ""]) {
            const w = world({ edit: editCall(wrong) }), all = skillIds(w), before = all.map(id => level(w, id));
            const messages = talk(w);
            assert.deepEqual(w.calls.map(c => c.after), [-2], `"${wrong}"`);
            assert.deepEqual(all.map(id => level(w, id)), before, `"${wrong}" は何も上げない`);
            assert.ok(!selfSwitch(w, "A") && messages[messages.length - 1].includes(`${SKILLS[0][1]}を強化できない`), `"${wrong}"`);
        }
        const other = IDS[0] === "hermes_sweep" ? "hermes_zetsu" : "hermes_sweep";
        const w = world({ edit: editCall(other) });
        talk(w);
        assert.deepEqual([calls(w), levels(w), selfSwitch(w, "A")], [[`${short(other)}=1`], ALL2, false], "対象の技のレベル確認で中断する");
        // コマンドは Lv2 を先に必須にしない(資料 4.6 節)。イベントの Lv2 の確認は「台本に書いた ID」を調べるので、呼び出しの ID の誤りは防げない
        assert.deepEqual([w.calls[0].levelBefore, level(w, other)], [1, 3], "誤った呼び出し先は Lv1 から Lv3 になってしまう");
        const mutated = clone(MAP_FILE.events[REWARD]); editCall(other)(mutated);
        assert.ok(checkReward(mutated.pages[0].list).length > 0, "台本の検査は見つける");
    });

    // ---- ほかの組との独立 ----
    const suiteOf = o => F({ reward: o.reward, standIn: o.m1, skills: o.skills, target: o.target });
    const openGates = (w, list) => { for (const o of list) for (const ch of o.story ? ["B", "C"] : ["B"]) w.ctx.$gameSelfSwitches.setValue([MAP, o.reward, ch], true); w.frames(2); };

    test(`Lv2 の組からの流れ: ${base.name} の前に ${NAME} は進まない。${base.name} の完了は ${NAME} の完了にならず、0109 に残った成功の値も成功にしない。その後で ${NAME} が Lv3 にする`, () => {
        const w = world({ prereq: false }); openGates(w, [base]);
        assert.deepEqual([talk(w), w.calls.length, levels(w)], [[NO_SKILL], 0, ALL1]);
        baseSuite.talk(w);
        assert.deepEqual([levels(w), baseSuite.selfSwitch(w, "A"), selfSwitch(w, "A"), pageOf(w)], [ALL2, true, false, 0]);
        assert.equal(w.ctx.$gameVariables.value(VAR), 1, "0109 には Lv2 の組の成功の値が残っている");
        w.fake = () => true;
        assert.ok(talk(w).pop().includes(`${SKILLS[0][1]}を強化できない`), "残っていた 1 を成功と読まない");
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [ALL2, false]);
        w.fake = null;
        const from = w.calls.length;
        assert.deepEqual(talk(w), DONE_RUN);
        onlyFromLv2(w, from);
        assert.deepEqual([levels(w), selfSwitch(w, "A"), baseSuite.selfSwitch(w, "A")], [ALL3, true, true]);
        assert.deepEqual([talk(w), baseSuite.talk(w)], [[texts.done], [base.texts.done]], "完了後の台詞もそれぞれ");
    });

    test(`独立: ${[...others.map(o => o.name), NAME].join("・")} の完了の記録は別々。1つを完了しても、ほかは完了にならない`, () => {
        // 下の組(同じ技の Lv2)より先には進めないので、Lv2 の組 → Lv3 の組の順で、組の並びを2通り試す
        const self = { name: NAME, reward: REWARD, m1: M1, story: true, skills: SKILLS, texts, target: 3 };
        const groups = [...others, self];
        for (const order of [[...groups].sort((a, b) => a.target - b.target || a.reward - b.reward), [...groups].sort((a, b) => a.target - b.target || b.reward - a.reward)]) {
            const w = world({ prereq: false }); openGates(w, groups);
            const done = new Set();
            const flags = () => groups.map(g => suiteOf(g).selfSwitch(w, "A") === true);
            for (const g of order) {
                const s = suiteOf(g), runnable = g.target === 2 || g.skills.some(([id]) => level(w, id) >= 2);
                assert.ok(runnable, g.name);
                s.talk(w); done.add(g.name);
                assert.deepEqual(flags(), groups.map(x => done.has(x.name)), `${order.map(o => o.name).join("→")}: ${g.name} の後`);
                assert.deepEqual(s.levels(w), g.skills.map(() => g.target), g.name);
                load(w, save(w));
                assert.deepEqual(flags(), groups.map(x => done.has(x.name)), g.name + ": セーブ・ロードの後も別々");
            }
            for (const g of groups) assert.deepEqual(suiteOf(g).talk(w), [g.texts.done], g.name);
            assert.deepEqual(Object.keys(w.ctx.$gameSelfSwitches._data).sort(), groups.flatMap(g => (g.story ? ["A", "B", "C"] : ["A", "B"]).map(ch => `${MAP},${g.reward},${ch}`)).sort(), "使うセルフスイッチは、各組の分だけ");
        }
    });

    return { suite, test, count: () => passed };
};
