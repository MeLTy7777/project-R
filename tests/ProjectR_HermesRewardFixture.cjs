"use strict";
// Hermes の Lv2・Lv3 報酬イベント(開発用マップ DEV_Hermes1Reward = data/Map012.json)のテストの共通部品。テスト専用で、ゲームには含まれない。
//   台本の静的な検査と、実エンジン(本物の Game_Interpreter + 全plugin)でイベントを実行する補助。
//   使い方: require("./ProjectR_HermesRewardFixture.cjs")({ reward: 報酬イベント番号, standIn: M1の切り替えイベント番号, skills: [[技ID, 名前], ...](処理する順) })
//   Lv3 の組は target: 3 を足す。台本に「区切りの仮の条件(セルフスイッチC)」と「同じ技の Lv2 を取得済み」の確認があることも調べる。
//   ほかの指輪の組は ringId と mapId を足す(指定がなければ Hermes と Map012)。例: Apollo-1 は ringId: "apollo", mapId: 13。
//   通信ランクの下限がある組は rankGate: { variableId, min } を足す(world() が既定でそのランクにする。rank で変える。出現条件の中身は、組のテストで確かめる)。
//   Lv3 の組のうち「追加の本編の区切り(セルフスイッチC)」を持たない組(Apollo-3)は storyGate: false を足す(既定は、Lv3 なら true)。その組は、最初に所持の確認で始まる。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildWorld } = require("./RealEngineHarness.cjs");

const project = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(project, file), "utf8");
const json = file => JSON.parse(read(file));
const MAP = 12, VAR = 109, TARGET = 2;
const MAP_FILE = json("data/Map012.json");
const clone = v => JSON.parse(JSON.stringify(v));
const hasLevel = (id, n) => `(ProjectRCardDeck.getPersistentData().cardOwnership["${id}"] || {}).level >= ${n}`;

// 分岐(111)の、then と else の範囲
function branchOf(list, at) {
    const indent = list[at].indent; let elseAt = -1;
    for (let i = at + 1; i < list.length; i++) {
        if (list[i].indent !== indent) continue;
        if (list[i].code === 411) elseAt = i;
        if (list[i].code === 412) return { then: list.slice(at + 1, elseAt < 0 ? i : elseAt), otherwise: elseAt < 0 ? null : list.slice(elseAt + 1, i), end: i };
    }
    throw new Error("分岐の終わりがない");
}
const isScript = (c, code) => !!c && c.code === 111 && c.parameters[0] === 12 && c.parameters[1] === code;
const stops = commands => !!commands && commands.some(c => c.code === 115);

const skillIds = w => Array.from(w.ctx.ProjectRRingRewards.validSkillIds());
const level = (w, id) => (w.ctx.ProjectRCardDeck.getPersistentData().cardOwnership[id] || {}).level || 1;
const setLevel = (w, id, n) => assert.equal(w.ctx.ProjectRCardDeck.setCardLevel(id, n).ok, true, id);
const shortId = id => id.replace(/^(hermes|apollo|janus|themis|athena)_/, "");
const calls = w => w.calls.map(c => `${shortId(c.skillId)}=${c.after}`);
const giveToAlly = (w, ringId = "hermes") => { w.ctx.$gameSystem._projectRCardDeckData.ringOwnershipState[ringId] = "actor:2"; };   // 製品の指輪は仲間へ渡せないので、保存データを直接書き換える
const giveBack = (w, ringId = "hermes") => assert.equal(w.ctx.ProjectRCardDeck.assignRingToPlayer(ringId).ok, true);
// 保存される状態の全体を平らにして比べる(予定外の変化を見つける)
function snapshot(w) {
    const ctx = w.ctx, out = {};
    const flat = (value, key) => { if (value && typeof value === "object") for (const k of Object.keys(value).filter(k => k !== "@")) flat(value[k], key + "." + k);   // "@" はセーブ形式が付けるクラス名の印
        else if (value !== undefined && value !== null && value !== 0 && value !== false && value !== "") out[key] = value; };
    flat(clone(ctx.$gameSystem), "system"); flat(clone(ctx.$gameParty), "party"); flat(clone(ctx.$gameActors), "actors");
    flat(clone(ctx.$gameVariables._data), "var"); flat(clone(ctx.$gameSwitches._data), "switch"); flat(clone(ctx.$gameSelfSwitches._data), "self");
    for (const id of skillIds(w)) out["level:" + id] = level(w, id);
    return out;
}
const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).sort().map(k => `${k}: ${a[k] === undefined ? "-" : a[k]} -> ${b[k] === undefined ? "-" : b[k]}`);
// 強化で変わってよいもの: その技の保存レベルだけ(保存データの場所と、読み出した値の両方に現れる)
const raisedEntriesFor = (target, ids, before) => ids.flatMap(id => [`system._projectRCardDeckData.cardOwnership.${id}.level: ${before["system._projectRCardDeckData.cardOwnership." + id + ".level"] ?? "-"} -> ${target}`, `level:${id}: ${before["level:" + id]} -> ${target}`]);
const raisedEntries = (ids, before) => raisedEntriesFor(TARGET, ids, before);
const save = w => w.ctx.JsonEx.stringify(w.ctx.DataManager.makeSaveContents());
function load(w, text) {
    const ctx = w.ctx;
    ctx.DataManager.createGameObjects(); ctx.DataManager.extractSaveContents(ctx.JsonEx.parse(text));
    ctx.$gameMap.clearCustomEventHitboxCaches(); ctx.$gameMap.clearPassageCache(); ctx.$gameMap.initializePassCache();      // 実機の Scene_Map.start と同じ作り直し
    ctx.$gameTemp.initCharacterTempDatas(); ctx.$gameMap.initMapCharactersCache(); ctx.$gamePlayer.setupCollideTriggerEventIds();
    ctx.$gameMap.requestRefresh(); w.frames(3);
}
const raisedTextFor = (target, label) => `${label}が Lv${target} になった。`;
const raisedText = label => raisedTextFor(TARGET, label);

module.exports = function rewardSuite({ reward, standIn, skills, target = TARGET, ringId = "hermes", mapId = MAP, rankGate = null, storyGate = target === 3 }) {
    const suiteMap = mapId === MAP ? MAP_FILE : json(`data/Map${String(mapId).padStart(3, "0")}.json`);
    const IDS = skills.map(s => s[0]);
    const prerequisite = target === 3 ? 2 : null;                     // Lv3 は、同じ技の Lv2 を取得済みであること
    const allSkillsScript = IDS.map(id => `(${hasLevel(id, target)})`).join(" && ");
    const anyPrerequisiteScript = prerequisite && `!(${IDS.map(id => `(${hasLevel(id, prerequisite)})`).join(" || ")})`;
    const raised = label => raisedTextFor(target, label);

    // 報酬イベント(1ページ目)の問題を列挙する。空なら、決めた順番・ID・完了の位置のとおり。
    function checkReward(list) {
        const problems = [], bad = text => problems.push(text);
        const ALLOWED = new Set([0, 101, 401, 108, 408, 111, 411, 412, 115, 122, 123, 357, 657]);   // 台詞・分岐・中断・変数・セルフスイッチ・Pluginコマンドだけ
        for (const c of list) if (!ALLOWED.has(c.code)) bad("使わないはずの命令 " + c.code);
        const scripts = [`!ProjectRCardDeck.hasPlayerRing("${ringId}")`, `String(ProjectRCardDeck.getRingOwner("${ringId}")).startsWith("actor:")`,
            ...IDS.flatMap(id => [`!(${hasLevel(id, target)})`, hasLevel(id, target)]), allSkillsScript,
            ...(prerequisite ? [anyPrerequisiteScript, ...IDS.map(id => hasLevel(id, prerequisite))] : [])];
        for (const c of list) if (c.code === 111 && c.parameters[0] === 12 && !scripts.includes(c.parameters[1])) bad("想定外の条件 " + c.parameters[1]);
        // スクリプト以外の条件は「0109 の値」と、Lv3 の「区切りの仮の条件(セルフスイッチC が OFF)」だけ
        const STORY_GATE = JSON.stringify([2, "C", 1]);
        for (const c of list) if (c.code === 111 && ![1, 12].includes(c.parameters[0]) && !(prerequisite && storyGate && JSON.stringify(c.parameters) === STORY_GATE)) bad("想定外の条件の種類 " + JSON.stringify(c.parameters));
        if (prerequisite) {
            const first = list.findIndex(c => ![108, 408].includes(c.code));
            if (storyGate) {
                if (!list[first] || list[first].code !== 111 || JSON.stringify(list[first].parameters) !== STORY_GATE || !stops(branchOf(list, first).then)) bad("最初に、区切りの仮の条件が OFF なら中断する");
            } else if (!isScript(list[first], `!ProjectRCardDeck.hasPlayerRing("${ringId}")`) || !stops(branchOf(list, first).then)) bad("区切りの確認がない組は、最初に、所持の確認(持っていなければ中断)");
            const gates = list.map((c, i) => [c, i]).filter(([c]) => isScript(c, anyPrerequisiteScript));
            const scene = list.findIndex(c => c.code === 101 && c.indent === 0), call = list.findIndex(c => c.code === 357);
            if (gates.length !== 1 || !stops(branchOf(list, gates[0][1]).then) || !(branchOf(list, gates[0][1]).end < scene && scene < call)) bad(`場面の前に、Lv${prerequisite} の技が1つも無ければ中断する`);
        }
        for (const c of list) if (c.code === 111 && c.parameters[0] === 1 && !(c.parameters[1] === VAR && c.parameters[2] === 0 && c.parameters[4] === 0)) bad("変数の条件は「0109 が定数と同じ」だけ " + JSON.stringify(c.parameters));
        for (const c of list) if (c.code === 122 && JSON.stringify(c.parameters) !== JSON.stringify([VAR, VAR, 0, 0, 0])) bad("変数の操作は 0109 = 0 だけ " + JSON.stringify(c.parameters));
        const found = list.map((c, i) => [c, i]).filter(([c]) => c.code === 357);
        if (found.length !== IDS.length) bad(`強化の呼び出しは${IDS.length}回: ` + found.length);
        found.forEach(([c, i], k) => {
            const id = IDS[k], [plugin, command, , args] = c.parameters;
            if (plugin !== "ProjectR_RingRewards" || command !== "RaiseSkillLevel") bad(`呼び出し${k + 1}のコマンド`);
            if (JSON.stringify(args) !== JSON.stringify({ skillId: id, targetLevel: String(target), resultVariableId: String(VAR), completedSwitchId: "0" })) bad(`呼び出し${k + 1}の引数 ${JSON.stringify(args)}`);
            const reset = list[i - 1], guard = list[i - (prerequisite ? 3 : 2)];
            if (!reset || reset.code !== 122 || JSON.stringify(reset.parameters) !== JSON.stringify([VAR, VAR, 0, 0, 0])) bad(`呼び出し${k + 1}の直前に 0109 = 0 がない`);
            if (!isScript(guard, `!(${hasLevel(id, target)})`)) bad(`呼び出し${k + 1}の前のレベル確認が ${id} でない`);
            if (prerequisite) {                                       // 0109 = 0 と呼び出しは「同じ技の Lv2 を取得済み」の分岐の中。外側(else)では呼ばず、止めない
                if (!isScript(list[i - 2], hasLevel(id, prerequisite))) bad(`呼び出し${k + 1}の前に ${id} の Lv${prerequisite} の確認がない`);
                else {
                    const pre = branchOf(list, i - 2), other = pre.otherwise;
                    if (!(pre.end > i && pre.then.includes(c))) bad(`呼び出し${k + 1}が Lv${prerequisite} の確認の中にない`);
                    if (!other || other.some(x => [122, 357, 115, 123].includes(x.code)) || !other.some(x => x.code === 101)) bad(`呼び出し${k + 1}: Lv${prerequisite} がまだの技は、案内だけして飛ばす`);
                }
            }
            let n = i + 1; while (list[n] && list[n].code === 657) n++;
            const result = list[n];
            if (!result || result.code !== 111 || JSON.stringify(result.parameters) !== JSON.stringify([1, VAR, 0, 1, 0])) { bad(`呼び出し${k + 1}の直後に「0109 が 1」の分岐がない`); return; }
            const outer = branchOf(list, n);
            if (!stops(outer.otherwise)) bad(`呼び出し${k + 1}の失敗で中断しない`);
            if (!isScript(list[n + 1], hasLevel(id, target))) { bad(`呼び出し${k + 1}の後のレベル確認が ${id} でない`); return; }
            if (!stops(branchOf(list, n + 1).otherwise)) bad(`呼び出し${k + 1}のレベル確認の失敗で中断しない`);
        });
        const finals = list.map((c, i) => [c, i]).filter(([c]) => isScript(c, allSkillsScript));
        const marks = list.map((c, i) => [c, i]).filter(([c]) => c.code === 123);
        if (finals.length !== 1) bad("全技の最後の確認は1回");
        if (marks.length !== 1 || JSON.stringify(marks[0][0].parameters) !== JSON.stringify(["A", 0])) bad("完了の記録はセルフスイッチA を1回");
        if (finals.length === 1 && marks.length === 1) {
            const body = branchOf(list, finals[0][1]).then.filter(c => c.code !== 0);
            const last = body[body.length - 1];
            if (!last || last.code !== 123 || !body.slice(0, -1).some(c => c.code === 101)) bad("完了の記録は、最後の台詞の後(成功の分岐の最後)");
            if (found.length && !(finals[0][1] > found[found.length - 1][1])) bad("最後の確認は、すべての強化の後");
        }
        return problems;
    }
    // 仮の条件の切り替えイベント(B = M1、C = 区切り): テストプレイ専用で、この報酬イベントの1つのセルフスイッチだけを固定の番号で書き換える
    function checkStandIn(list, letter = "B") {
        const problems = [], ALLOWED = new Set([0, 101, 401, 102, 402, 404, 108, 408, 111, 412, 115, 355]);
        for (const c of list) if (!ALLOWED.has(c.code)) problems.push("使わないはずの命令 " + c.code);
        const first = list.findIndex(c => ![108, 408].includes(c.code));
        if (!isScript(list[first], "!$gameTemp.isPlaytest()") || !stops(branchOf(list, first).then)) problems.push("最初にテストプレイ以外を中断する");
        const scripts = list.filter(c => c.code === 355).map(c => c.parameters[0]);
        const expected = [true, false].map(on => `$gameSelfSwitches.setValue([${mapId}, ${reward}, "${letter}"], ${on});`);
        if (JSON.stringify(scripts) !== JSON.stringify(expected)) problems.push(`書き換えは自分の組の報酬イベントのセルフスイッチ${letter}だけ ` + JSON.stringify(scripts));
        return problems;
    }
    const rewardList = suiteMap.events[reward].pages[0].list;

    // standIn = M1 の仮の代わり。story(区切りの仮の代わり)と prereq(技の保存レベルを Lv2 にする)は、Lv3 の組だけで使う
    function world({ ring = true, standIn: gate = true, story = true, prereq = true, playtest = false, edit = null, rank = rankGate && rankGate.min } = {}) {
        const w = buildWorld({ playtest });                             // 試験環境の既定はテストプレイなので、毎回指定する(ロードで作り直される Game_Temp にも反映)
        assert.deepEqual(w.failures, [], "全プラグインが読み込める");
        const spot = suiteMap.events[reward];
        w.enterMap(mapId, spot.x, spot.y + 1);
        const ctx = w.ctx;
        if (edit) {                                                   // 書き間違いの試験: 読み込んだイベントをメモリ上だけで差し替える
            const event = clone(suiteMap.events[reward]); edit(event);
            ctx.$dataMap.events[reward] = w.run(`(${JSON.stringify(event)})`); ctx.DataManager.extractMetadata(ctx.$dataMap.events[reward]);
            ctx.$gameMap._events[reward] = new ctx.Game_Event(mapId, reward); ctx.$gameTemp.initCharacterTempDatas(); ctx.$gameMap.initMapCharactersCache(); ctx.$gamePlayer.setupCollideTriggerEventIds();
        }
        if (ring) assert.equal(ctx.ProjectRCardDeck.assignRingToPlayer(ringId).ok, true);
        assert.equal(ctx.$gameTemp.isPlaytest(), playtest);
        if (gate) ctx.$gameSelfSwitches.setValue([mapId, reward, "B"], true);
        if (rankGate && rank !== null) ctx.$gameVariables.setValue(rankGate.variableId, rank);
        if (prerequisite && storyGate && story) ctx.$gameSelfSwitches.setValue([mapId, reward, "C"], true);
        if (prerequisite && prereq) for (const id of IDS) setLevel(w, id, prerequisite);
        w.frames(3);
        w.calls = []; w.fake = null;
        const original = ctx.PluginManager.callCommand;
        ctx.PluginManager.callCommand = function(interpreter, plugin, name, args) {
            const before = ctx.$gameVariables.value(VAR), levelBefore = plugin === "ProjectR_RingRewards" ? level(w, args.skillId) : null;
            const result = w.fake && w.fake(name, args) ? undefined : original.apply(this, arguments);
            if (plugin === "ProjectR_RingRewards") w.calls.push({ name, skillId: args.skillId, before, after: ctx.$gameVariables.value(VAR), levelBefore });
            return result;
        };
        return w;
    }
    // 対象のイベントの1マス下に立って上を向き、F で話しかける。台詞は1つずつ送る(hook で台詞の途中の出来事を起こせる。choose は選択肢の番号)。
    function talk(w, { target = reward, choose = null, hook = null, abortOn = null } = {}) {
        const ctx = w.ctx, spot = suiteMap.events[target], messages = [];
        w.placePlayer(spot.x, spot.y + 1); ctx.$gamePlayer.setDirection(8); w.frames(2);
        assert.equal(ctx.Input.keyMapper[70], "ok");
        w.keyDown("KeyF", 70); w.frames(1); w.keyUp("KeyF", 70);
        let idle = 0;
        for (let i = 0; i < 900 && idle < 4; i++) {
            if (ctx.$gameMessage.isBusy()) {
                const text = ctx.$gameMessage.allText(); messages.push(text.replace(/^【開発用[^】]*】/, ""));
                if (hook) hook(text, w);
                if (abortOn && text.includes(abortOn)) {               // イベントがここで打ち切られた(完了まで進まない)場合
                    ctx.$gameMap._interpreter.clear(); ctx.$gameMessage.clear(); ctx.$gameMap.event(target).unlock(); w.frames(2); return messages;
                }
                if (ctx.$gameMessage.isChoice()) { assert.notEqual(choose, null, "選択肢"); ctx.$gameMessage.onChoice(choose); }
                ctx.$gameMessage.clear();
            }
            w.frames(1);
            idle = ctx.$gameMap.isEventRunning() || ctx.$gameMap.isAnyEventStarting() || ctx.$gameMessage.isBusy() ? 0 : idle + 1;
        }
        assert.ok(idle >= 4, "イベントが終わる");
        return messages;
    }
    const levels = w => IDS.map(id => level(w, id));
    const selfSwitch = (w, ch, event = reward) => w.ctx.$gameSelfSwitches.value([mapId, event, ch]);
    const pageOf = (w, event = reward) => w.ctx.$gameMap.event(event)._pageIndex;

    // 切り替えイベントの台本を別のマップ(4番)で実行して、書き込まれたセルフスイッチの一覧を返す(エディターで写して使った場合)
    function runStandInElsewhere(helper = standIn) {
        const copy = buildWorld({ playtest: true }); copy.enterMap(4, 12, 25); copy.frames(3);
        copy.ctx.$gameMap._interpreter.setup(copy.run(`(${JSON.stringify(suiteMap.events[helper].pages[0].list)})`), 1);
        for (let i = 0; i < 200 && (copy.ctx.$gameMap._interpreter.isRunning() || copy.ctx.$gameMessage.isBusy()); i++) {
            if (copy.ctx.$gameMessage.isBusy()) { if (copy.ctx.$gameMessage.isChoice()) copy.ctx.$gameMessage.onChoice(0); copy.ctx.$gameMessage.clear(); }
            copy.frames(1);
        }
        assert.equal(copy.ctx.$gameMap.mapId(), 4);
        return Object.keys(copy.ctx.$gameSelfSwitches._data);
    }

    // 途中の失敗: k 番目の技の直前に出る台詞(1番目は場面、2番目以降は前の技の成功)の間に原因を起こす → 止まる → セーブ・ロード → やり直し
    function partialFailure(kind, k, { scene, final }) {
        const w = world(); let fired = false;
        const cue = k === 0 ? scene : raised(skills[k - 1][1]);
        const cause = { ally: () => giveToAlly(w, ringId), battle: () => { w.ctx.$gameParty._inBattle = true; } }[kind];
        const code = { ally: -6, battle: -4 }[kind];
        const messages = talk(w, { hook: text => { if (!fired && text.includes(cue)) { fired = true; cause(); } } });
        const label = `${kind} ${k + 1}番目`;
        const doneBefore = IDS.map((_, i) => (i < k ? target : target - 1));
        assert.deepEqual(calls(w), IDS.slice(0, k + 1).map((id, i) => `${shortId(id)}=${i < k ? 1 : code}`), label + ": 失敗で止まり、後の技は呼ばない");
        assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [doneBefore, false, 0], label + ": 済んだ分は残り、完了にしない");
        assert.ok(messages.includes(kind === "ally" ? "指輪を主人公へ戻してから、もう一度。" : "戦闘の後で、もう一度。"), label);
        assert.ok(messages[messages.length - 1].includes(`${skills[k][1]}を強化できないので、ここで終わります。`), label);
        assert.ok(!messages.includes(final), label);
        if (kind === "battle") w.ctx.$gameParty._inBattle = false;
        const midway = save(w); load(w, midway);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [doneBefore, false], label + ": 途中の状態がセーブ・ロードで残る");
        if (kind === "ally") giveBack(w, ringId);
        const from = w.calls.length;
        const retry = talk(w);
        assert.deepEqual(calls(w).slice(from), IDS.slice(k).map(id => `${shortId(id)}=1`), label + ": やり直しは残りの技だけ");
        assert.deepEqual(retry, [scene, ...skills.slice(k).map(s => raised(s[1])), final], label);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [IDS.map(() => target), true], label);
        assert.ok(w.calls.every(c => c.levelBefore === target - 1), label + ": 呼ぶのは、1つ下のレベルの技だけ");
    }

    return { reward, standIn, skills, IDS, target, rewardList, checkReward, checkStandIn, world, talk, levels, selfSwitch, pageOf, runStandInElsewhere, partialFailure,
        raisedText: raised, raisedEntries: (ids, before) => raisedEntriesFor(target, ids, before) };
};

Object.assign(module.exports, { project, read, json, MAP, VAR, TARGET, MAP_FILE, clone, hasLevel, branchOf, skillIds, level, setLevel, calls, giveToAlly, giveBack, snapshot, diff, raisedEntries, save, load, raisedText, buildWorld });
