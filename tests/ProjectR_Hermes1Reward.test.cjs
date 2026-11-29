"use strict";
// Stage 5-B4-1: Hermes-1 の報酬イベント(薙ぎ払い・一閃・ストレングスの Lv2)。開発用マップ DEV_Hermes1Reward(data/Map012.json)。
// 実エンジン(本物の Game_Interpreter + 全plugin)で、実際のマップファイルのイベントを、決定キー(このプロジェクトは F)で実行する。
// Map012 は開発専用。公開(配布用の出力)の前に除外または削除する(マップのメモ欄にも記載)。
// 出現条件のセルフスイッチB は、本編の M1(指輪入手)がまだ無いための仮の代わり。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildWorld } = require("./RealEngineHarness.cjs");

const project = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(project, file), "utf8");
const json = file => JSON.parse(read(file));

const MAP = 12, REWARD = 1, STAND_IN = 2, VAR = 109, TARGET = 2;
const SKILLS = [["hermes_sweep", "薙ぎ払い"], ["hermes_issen", "一閃"], ["hermes_strength", "ストレングス"]];
const IDS = SKILLS.map(s => s[0]);
const ZETSU = "hermes_zetsu";
const hasLevel = (id, n) => `(ProjectRCardDeck.getPersistentData().cardOwnership["${id}"] || {}).level >= ${n}`;
const MAP_FILE = json("data/Map012.json");
const clone = v => JSON.parse(JSON.stringify(v));

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }

// ---------------------------------------------------------------- 台本の静的な検査 ----------------------------------------------------------------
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

// 報酬イベント(1ページ目)の問題を列挙する。空なら、決めた順番・ID・完了の位置のとおり。
function checkReward(list) {
    const problems = [], bad = text => problems.push(text);
    const ALLOWED = new Set([0, 101, 401, 108, 408, 111, 411, 412, 115, 122, 123, 357, 657]);   // 台詞・分岐・中断・変数・セルフスイッチ・Pluginコマンドだけ
    for (const c of list) if (!ALLOWED.has(c.code)) bad("使わないはずの命令 " + c.code);
    const scripts = [`!ProjectRCardDeck.hasPlayerRing("hermes")`, `String(ProjectRCardDeck.getRingOwner("hermes")).startsWith("actor:")`,
        ...IDS.flatMap(id => [`!(${hasLevel(id, TARGET)})`, hasLevel(id, TARGET)]), IDS.map(id => `(${hasLevel(id, TARGET)})`).join(" && ")];
    for (const c of list) if (c.code === 111 && c.parameters[0] === 12 && !scripts.includes(c.parameters[1])) bad("想定外の条件 " + c.parameters[1]);
    for (const c of list) if (c.code === 122 && JSON.stringify(c.parameters) !== JSON.stringify([VAR, VAR, 0, 0, 0])) bad("変数の操作は 0109 = 0 だけ " + JSON.stringify(c.parameters));
    const calls = list.map((c, i) => [c, i]).filter(([c]) => c.code === 357);
    if (calls.length !== IDS.length) bad("強化の呼び出しは3回: " + calls.length);
    calls.forEach(([c, i], k) => {
        const id = IDS[k], [plugin, command, , args] = c.parameters;
        if (plugin !== "ProjectR_RingRewards" || command !== "RaiseSkillLevel") bad(`呼び出し${k + 1}のコマンド`);
        if (JSON.stringify(args) !== JSON.stringify({ skillId: id, targetLevel: String(TARGET), resultVariableId: String(VAR), completedSwitchId: "0" })) bad(`呼び出し${k + 1}の引数 ${JSON.stringify(args)}`);
        const reset = list[i - 1], guard = list[i - 2];
        if (!reset || reset.code !== 122 || JSON.stringify(reset.parameters) !== JSON.stringify([VAR, VAR, 0, 0, 0])) bad(`呼び出し${k + 1}の直前に 0109 = 0 がない`);
        if (!isScript(guard, `!(${hasLevel(id, TARGET)})`)) bad(`呼び出し${k + 1}の前のレベル確認が ${id} でない`);
        let n = i + 1; while (list[n] && list[n].code === 657) n++;
        const result = list[n];
        if (!result || result.code !== 111 || JSON.stringify(result.parameters) !== JSON.stringify([1, VAR, 0, 1, 0])) { bad(`呼び出し${k + 1}の直後に「0109 が 1」の分岐がない`); return; }
        const outer = branchOf(list, n);
        if (!stops(outer.otherwise)) bad(`呼び出し${k + 1}の失敗で中断しない`);
        if (!isScript(list[n + 1], hasLevel(id, TARGET))) { bad(`呼び出し${k + 1}の後のレベル確認が ${id} でない`); return; }
        if (!stops(branchOf(list, n + 1).otherwise)) bad(`呼び出し${k + 1}のレベル確認の失敗で中断しない`);
    });
    const finals = list.map((c, i) => [c, i]).filter(([c]) => isScript(c, IDS.map(id => `(${hasLevel(id, TARGET)})`).join(" && ")));
    const marks = list.map((c, i) => [c, i]).filter(([c]) => c.code === 123);
    if (finals.length !== 1) bad("3技の最後の確認は1回");
    if (marks.length !== 1 || JSON.stringify(marks[0][0].parameters) !== JSON.stringify(["A", 0])) bad("完了の記録はセルフスイッチA を1回");
    if (finals.length === 1 && marks.length === 1) {
        const body = branchOf(list, finals[0][1]).then.filter(c => c.code !== 0);
        const last = body[body.length - 1];
        if (!last || last.code !== 123 || !body.slice(0, -1).some(c => c.code === 101)) bad("完了の記録は、最後の台詞の後(成功の分岐の最後)");
        if (calls.length && !(finals[0][1] > calls[calls.length - 1][1])) bad("最後の確認は、3回の強化の後");
    }
    return problems;
}
function checkStandIn(list) {
    const problems = [], ALLOWED = new Set([0, 101, 401, 102, 402, 404, 108, 408, 111, 412, 115, 355]);
    for (const c of list) if (!ALLOWED.has(c.code)) problems.push("使わないはずの命令 " + c.code);
    const first = list.findIndex(c => ![108, 408].includes(c.code));
    if (!isScript(list[first], "!$gameTemp.isPlaytest()") || !stops(branchOf(list, first).then)) problems.push("最初にテストプレイ以外を中断する");
    const scripts = list.filter(c => c.code === 355).map(c => c.parameters[0]);
    const expected = [true, false].map(on => `$gameSelfSwitches.setValue([${MAP}, ${REWARD}, "B"], ${on});`);          // 書き込み先は固定の番号
    if (JSON.stringify(scripts) !== JSON.stringify(expected)) problems.push("書き換えは報酬イベントのセルフスイッチBだけ " + JSON.stringify(scripts));
    return problems;
}
const rewardList = MAP_FILE.events[REWARD].pages[0].list;

// ---------------------------------------------------------------- 実行の補助 ----------------------------------------------------------------
function world({ ring = true, standIn = true, playtest = false, edit = null } = {}) {
    const w = buildWorld({ playtest });                             // 試験環境の既定はテストプレイなので、毎回指定する(ロードで作り直される Game_Temp にも反映)
    assert.deepEqual(w.failures, [], "全プラグインが読み込める");
    w.enterMap(MAP, 11, 6);
    const ctx = w.ctx;
    if (edit) {                                                   // 書き間違いの試験: 読み込んだイベントをメモリ上だけで差し替える
        const event = clone(MAP_FILE.events[REWARD]); edit(event);
        ctx.$dataMap.events[REWARD] = w.run(`(${JSON.stringify(event)})`); ctx.DataManager.extractMetadata(ctx.$dataMap.events[REWARD]);
        ctx.$gameMap._events[REWARD] = new ctx.Game_Event(MAP, REWARD); ctx.$gameTemp.initCharacterTempDatas(); ctx.$gameMap.initMapCharactersCache(); ctx.$gamePlayer.setupCollideTriggerEventIds();
    }
    if (ring) assert.equal(ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
    assert.equal(ctx.$gameTemp.isPlaytest(), playtest);
    if (standIn) ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], true);
    w.frames(3);
    w.calls = []; w.fake = null;
    const original = ctx.PluginManager.callCommand;
    ctx.PluginManager.callCommand = function(interpreter, plugin, name, args) {
        const before = ctx.$gameVariables.value(VAR);
        const result = w.fake && w.fake(name, args) ? undefined : original.apply(this, arguments);
        if (plugin === "ProjectR_RingRewards") w.calls.push({ name, skillId: args.skillId, before, after: ctx.$gameVariables.value(VAR) });
        return result;
    };
    return w;
}
// 対象のイベントの1マス下に立って上を向き、F で話しかける。台詞は1つずつ送る(hook で台詞の途中の出来事を起こせる。choose は選択肢の番号)。
function talk(w, { target = REWARD, choose = null, hook = null, abortOn = null } = {}) {
    const ctx = w.ctx, spot = MAP_FILE.events[target], messages = [];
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
const skillIds = w => Array.from(w.ctx.ProjectRRingRewards.validSkillIds());
const level = (w, id) => (w.ctx.ProjectRCardDeck.getPersistentData().cardOwnership[id] || {}).level || 1;
const levels = w => IDS.map(id => level(w, id));
const setLevel = (w, id, n) => assert.equal(w.ctx.ProjectRCardDeck.setCardLevel(id, n).ok, true, id);
const selfSwitch = (w, ch, event = REWARD) => w.ctx.$gameSelfSwitches.value([MAP, event, ch]);
const pageOf = w => w.ctx.$gameMap.event(REWARD)._pageIndex;
const calls = w => w.calls.map(c => `${c.skillId.replace("hermes_", "")}=${c.after}`);
const giveToAlly = w => { w.ctx.$gameSystem._projectRCardDeckData.ringOwnershipState.hermes = "actor:2"; };   // 製品の指輪は仲間へ渡せないので、保存データを直接書き換える
const giveBack = w => assert.equal(w.ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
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
const raisedEntries = (ids, before) => ids.flatMap(id => [`system._projectRCardDeckData.cardOwnership.${id}.level: ${before["system._projectRCardDeckData.cardOwnership." + id + ".level"] ?? "-"} -> ${TARGET}`, `level:${id}: ${before["level:" + id]} -> ${TARGET}`]);
const save = w => w.ctx.JsonEx.stringify(w.ctx.DataManager.makeSaveContents());
function load(w, text) {
    const ctx = w.ctx;
    ctx.DataManager.createGameObjects(); ctx.DataManager.extractSaveContents(ctx.JsonEx.parse(text));
    ctx.$gameMap.clearCustomEventHitboxCaches(); ctx.$gameMap.clearPassageCache(); ctx.$gameMap.initializePassCache();      // 実機の Scene_Map.start と同じ作り直し
    ctx.$gameTemp.initCharacterTempDatas(); ctx.$gameMap.initMapCharactersCache(); ctx.$gamePlayer.setupCollideTriggerEventIds();
    ctx.$gameMap.requestRefresh(); w.frames(3);
}
const SCENE = "ひとりで、技の使い方を確かめる。", FINAL = "三つの使い方を、確かめ終えた。", DONE_TALK = "三つの使い方は、もう確かめた。";
const raisedText = label => `${label}が Lv${TARGET} になった。`;

// ---------------------------------------------------------------- テスト ----------------------------------------------------------------
test("データ: MapInfos の 12番 DEV_Hermes1Reward と Map012 が対応し、イベントは2つ。戦闘・遭遇の設定はない", () => {
    const infos = json("data/MapInfos.json");
    assert.deepEqual([infos[MAP].id, infos[MAP].name], [MAP, "DEV_Hermes1Reward"]);
    infos.forEach((info, i) => { if (info) assert.equal(info.id, i, "MapInfos は番号の位置に置く"); });
    const orders = infos.filter(Boolean).map(i => i.order);
    assert.equal(new Set(orders).size, orders.length, "並び順は重ならない");
    assert.equal(MAP_FILE.data.length, MAP_FILE.width * MAP_FILE.height * 6);
    assert.deepEqual(MAP_FILE.events.map(e => e && e.id), [null, REWARD, STAND_IN]);
    assert.deepEqual(MAP_FILE.encounterList, []);
    assert.ok(MAP_FILE.note.includes("開発用マップ") && MAP_FILE.note.includes("公開(配布用の出力)の前に") && MAP_FILE.note.includes("除外または削除"), "開発専用の注意書き");
    assert.ok(!/[<>]/.test(MAP_FILE.note), "プラグインが読むメモのタグ(戦闘マップなど)は付けない");
    assert.ok(json("data/Tilesets.json")[MAP_FILE.tilesetId]);
    for (const e of MAP_FILE.events.slice(1)) assert.ok(fs.existsSync(path.join(project, "img", "characters", e.pages[0].image.characterName + ".png")), e.name + " の絵");
    const reward = MAP_FILE.events[REWARD];
    assert.deepEqual(reward.pages.map(p => [p.conditions.selfSwitchValid && p.conditions.selfSwitchCh, p.conditions.switch1Valid || p.conditions.switch2Valid || p.conditions.variableValid, p.trigger]),
        [["B", false, 0], ["A", false, 0]], "出現条件はこのイベントのセルフスイッチだけ(本編のスイッチ・変数を使わない)。決定キーで開始");
});

test("開発用: 通常のプレイでこのマップへ行く経路がない(移動・乗り物・スクリプト・コマンドや設定のマップ番号・開始位置)。このマップから外への移動もない", () => {
    const lists = [];
    for (const file of fs.readdirSync(path.join(project, "data")).filter(f => /^Map\d{3}\.json$/.test(f) && f !== "Map012.json"))
        for (const e of json("data/" + file).events || []) if (e) for (const p of e.pages) lists.push([file, p.list]);
    for (const ce of json("data/CommonEvents.json")) if (ce) lists.push(["CommonEvents", ce.list]);
    for (const [where, list] of lists) for (const c of list) assert.ok(!(c.code === 201 && c.parameters[0] === 0 && c.parameters[1] === MAP), where + " から移動している");
    const system = json("data/System.json");
    assert.notEqual(system.startMapId, MAP);
    for (const vehicle of ["boat", "ship", "airship"]) assert.notEqual(system[vehicle].startMapId, MAP, vehicle);
    const names = MAP_FILE.events.filter(Boolean).map(e => e.name);
    for (const [where, list] of lists) for (const c of list) {
        assert.ok(!(c.code === 202 && c.parameters[1] === 0 && c.parameters[2] === MAP), where + " 乗り物の位置");
        const script = [355, 655].includes(c.code) ? c.parameters[0] : c.code === 111 && c.parameters[0] === 12 ? c.parameters[1] : c.code === 122 && c.parameters[3] === 4 ? c.parameters[4] : "";
        assert.ok(!/reserveTransfer|gameSelfSwitches/.test(String(script)), where + " のスクリプトが移動・セルフスイッチを操作している");
        if (c.code === 357) {
            const args = c.parameters[3] || {};
            assert.ok(!Object.entries(args).some(([k, v]) => /map/i.test(k) && String(v) === String(MAP)), where + " のコマンドがマップ12を指定している");
            assert.ok(!(c.parameters[1] === "ResetEventPages" && names.includes(String(args.eventName).trim())), where + " が開発用マップのイベント名を指定している");
        }
    }
    const sandbox = {}; new Function("s", read("js/plugins.js").replace("var $plugins", "s.$plugins"))(sandbox);
    const mapParameters = sandbox.$plugins.flatMap(p => Object.entries(p.parameters || {}).filter(([k, v]) => /map/i.test(k) && String(v).trim() === String(MAP)).map(([k]) => p.name + "." + k));
    assert.deepEqual(mapParameters, [], "プラグイン設定がマップ12を指定していない");
    assert.ok(MAP_FILE.events.slice(1).every(e => e.pages.every(p => p.list.every(c => c.code !== 201))));
    assert.ok(system.variables.length > VAR, "0109 を使える");
});

test("台本の検査: 技の順番と ID・呼ぶ直前の 0109 = 0・結果 1 と目標レベルの確認・失敗で中断・完了は最後の台詞の後。切り替えイベントはテストプレイ専用で、セルフスイッチB だけを書き換える", () => {
    assert.deepEqual(checkReward(rewardList), []);
    assert.deepEqual(checkStandIn(MAP_FILE.events[STAND_IN].pages[0].list), []);
    assert.deepEqual(MAP_FILE.events[REWARD].pages[1].list.map(c => c.code), [101, 401, 0], "完了後のページは台詞だけ");
    // セルフスイッチの持ち主: A も B も報酬イベント(1番)のもの。切り替えイベント(2番)は自分のセルフスイッチを持たず、読まず、書かない
    const helperPages = MAP_FILE.events[STAND_IN].pages;
    assert.equal(helperPages.length, 1);
    assert.equal(helperPages[0].conditions.selfSwitchValid, false, "切り替えイベントの出現条件にセルフスイッチはない");
    assert.ok(helperPages.every(p => p.list.every(c => c.code !== 123 && !(c.code === 111 && c.parameters[0] === 2))), "切り替えイベントはセルフスイッチの命令を使わない");
    assert.deepEqual(MAP_FILE.events[REWARD].pages.flatMap(p => p.list.filter(c => c.code === 123).map(c => c.parameters)), [["A", 0]], "報酬イベントが自分で書くのは A だけ(B は切り替えイベントが書く)");
});

test("台本の検査の検出力: 技IDの書き間違い(別の正しい技に3か所そろえた場合も)・0109 を戻さない・中断がない・完了の位置・余計な命令を見つける", () => {
    const replaceAll = (list, from, to) => JSON.parse(JSON.stringify(list).split(from).join(to));
    const mutations = {
        "呼び出しの ID だけ別の技": list => { list.find(c => c.code === 357).parameters[3].skillId = ZETSU; return list; },
        "確認・呼び出し・最後の確認のすべてを別の正しい技": list => replaceAll(list, "hermes_sweep", ZETSU),
        "存在しない ID": list => replaceAll(list, "hermes_issen", "hermes_isen"),
        "0109 = 0 がない": list => { list.splice(list.findIndex(c => c.code === 122), 1); return list; },
        "目標レベルが 3": list => { list.find(c => c.code === 357).parameters[3].targetLevel = "3"; return list; },
        "失敗しても中断しない": list => { list.splice(list.map(c => c.code).lastIndexOf(115), 1); return list; },
        "完了の記録が最後の台詞より前": list => { const i = list.findIndex(c => c.code === 123), [mark] = list.splice(i, 1); list.splice(i - 2, 0, mark); return list; },
        "本編のスイッチを操作する": list => { list.splice(1, 0, { code: 121, indent: 0, parameters: [1, 1, 0] }); return list; },
        "完了の記録が2か所": list => { list.splice(1, 0, { code: 123, indent: 0, parameters: ["A", 0] }); return list; }
    };
    for (const [label, mutate] of Object.entries(mutations)) assert.ok(checkReward(mutate(clone(rewardList))).length > 0, label);
});

test("M1 未達(新しく始めた状態): 報酬イベントは出ず、F を押しても何も起きない", () => {
    const w = world({ standIn: false }), before = snapshot(w);
    assert.equal(pageOf(w), -1);
    assert.deepEqual([talk(w), w.calls.length, diff(before, snapshot(w))], [[], 0, []]);
});

test("M1 の仮の代わり: テストプレイ以外では何も変えない。テストプレイでは ON / OFF / やめる を選べ、変わるのは報酬イベントのセルフスイッチB だけ", () => {
    const normal = world({ standIn: false }), kept = snapshot(normal);
    assert.deepEqual(talk(normal, { target: STAND_IN }), ["開発用のイベントです。テストプレイでだけ使えます。"]);
    assert.deepEqual([pageOf(normal), diff(kept, snapshot(normal))], [-1, []]);
    const w = world({ standIn: false, playtest: true }), before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 2 });
    assert.deepEqual(diff(before, snapshot(w)), [], "やめる");
    talk(w, { target: STAND_IN, choose: 0 });
    assert.deepEqual(diff(before, snapshot(w)), [`self.${MAP},${REWARD},B: - -> true`]);
    assert.equal(pageOf(w), 0);
    talk(w, { target: STAND_IN, choose: 1 });
    assert.deepEqual([diff(before, snapshot(w)), pageOf(w)], [[], -1], "OFF で元に戻る");
    // 切り替えイベントを別のマップで実行しても(エディターで写して使った場合)、そのマップのセルフスイッチは変わらない
    const copy = buildWorld({ playtest: true }); copy.enterMap(4, 12, 25); copy.frames(3);
    copy.ctx.$gameMap._interpreter.setup(copy.run(`(${JSON.stringify(MAP_FILE.events[STAND_IN].pages[0].list)})`), 1);
    for (let i = 0; i < 200 && (copy.ctx.$gameMap._interpreter.isRunning() || copy.ctx.$gameMessage.isBusy()); i++) {
        if (copy.ctx.$gameMessage.isBusy()) { if (copy.ctx.$gameMessage.isChoice()) copy.ctx.$gameMessage.onChoice(0); copy.ctx.$gameMessage.clear(); }
        copy.frames(1);
    }
    assert.equal(copy.ctx.$gameMap.mapId(), 4);
    assert.deepEqual(Object.keys(copy.ctx.$gameSelfSwitches._data), [`${MAP},${REWARD},B`], "書くのは12番マップの1番イベントのBだけ");
});

test("指輪の所持: 持っていなければ案内だけ。仲間が持っていれば戻すよう案内。どちらも強化を呼ばず、何も変えない", () => {
    const none = world({ ring: false }), before = snapshot(none);
    assert.deepEqual(talk(none), ["ヘルメースの指輪を持っていない。"]);
    assert.deepEqual([none.calls.length, selfSwitch(none, "A"), diff(before, snapshot(none))], [0, false, []]);
    const ally = world(); giveToAlly(ally); const held = snapshot(ally);
    assert.deepEqual(talk(ally), ["ヘルメースの指輪を主人公へ戻してから。"]);
    assert.deepEqual([ally.calls.length, diff(held, snapshot(ally))], [0, []]);
});

test("初回の完了(切り替えイベントから操作): 3技を順に強化し、呼ぶ直前の 0109 は毎回 0。完了は最後の台詞が終わった後。変わるのは3技のレベル・0109・セルフスイッチA と B だけ", () => {
    const w = world({ standIn: false, playtest: true });
    w.ctx.$gameVariables.setValue(VAR, 1);                         // 前の結果が残っていても、呼ぶ前に 0 へ戻る
    const before = snapshot(w);
    talk(w, { target: STAND_IN, choose: 0 });
    let duringFinal = null;
    const messages = talk(w, { hook: text => { if (text.includes(FINAL)) duringFinal = selfSwitch(w, "A"); } });
    assert.deepEqual(messages, [SCENE, ...SKILLS.map(s => raisedText(s[1])), FINAL]);
    assert.deepEqual(calls(w), ["sweep=1", "issen=1", "strength=1"]);
    assert.ok(w.calls.every(c => c.name === "RaiseSkillLevel" && c.before === 0), JSON.stringify(w.calls));
    assert.equal(duringFinal, false, "最後の台詞の間は、まだ完了にしない");
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [[2, 2, 2], true, 1]);
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `self.${MAP},${REWARD},A: - -> true`, `self.${MAP},${REWARD},B: - -> true`].sort());   // 0109 は 1 → 1 で差に出ない
    assert.equal(w.ctx.$gameVariables.value(VAR), 1);
});

test("繰り返し: 完了後は何度話しかけても完了後の台詞だけで、強化を呼ばず、何も変えない。仮の M1 を OFF にしても完了は残る", () => {
    const w = world(); talk(w);
    const after = snapshot(w);
    for (let i = 0; i < 3; i++) assert.deepEqual(talk(w), [DONE_TALK]);
    assert.deepEqual([w.calls.length, diff(after, snapshot(w))], [3, []]);
    w.ctx.$gameSelfSwitches.setValue([MAP, REWARD, "B"], false); w.frames(2);
    assert.deepEqual([pageOf(w), talk(w), w.calls.length], [1, [DONE_TALK], 3]);
});

test("セーブとロード: 仮の M1・レベル・完了の記録が保存される。完了後の再実行は何も変えない。強化の前のセーブを読むと、未完了に戻って、もう一度できる", () => {
    const w = world(), early = save(w);
    talk(w);
    const done = save(w), after = snapshot(w);
    load(w, done);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), selfSwitch(w, "B"), pageOf(w)], [[2, 2, 2], true, true, 1]);
    assert.deepEqual([talk(w), w.calls.length], [[DONE_TALK], 3]);
    assert.deepEqual(diff(after, snapshot(w)), [], "ロードの後の再実行で、ゲームの状態は変わらない");
    load(w, early);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [[1, 1, 1], false, 0]);
    talk(w);
    assert.deepEqual([levels(w), selfSwitch(w, "A"), calls(w).slice(3)], [[2, 2, 2], true, ["sweep=1", "issen=1", "strength=1"]]);
});

// 失敗を起こす場所: k 番目の技の直前に出る台詞(1番目は場面、2番目以降は前の技の成功)
const cueBefore = k => (k === 0 ? SCENE : raisedText(SKILLS[k - 1][1]));
function partialFailure(kind, k) {
    const w = world(); let fired = false;
    const cause = { ally: () => giveToAlly(w), battle: () => { w.ctx.$gameParty._inBattle = true; } }[kind];
    const code = { ally: -6, battle: -4 }[kind];
    const messages = talk(w, { hook: text => { if (!fired && text.includes(cueBefore(k))) { fired = true; cause(); } } });
    const label = `${kind} ${k + 1}番目`;
    const doneBefore = IDS.map((_, i) => (i < k ? 2 : 1));
    assert.deepEqual(calls(w), IDS.slice(0, k + 1).map((id, i) => `${id.replace("hermes_", "")}=${i < k ? 1 : code}`), label + ": 失敗で止まり、後の技は呼ばない");
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [doneBefore, false, 0], label + ": 済んだ分は残り、完了にしない");
    assert.ok(messages.includes(kind === "ally" ? "指輪を主人公へ戻してから、もう一度。" : "戦闘の後で、もう一度。"), label);
    assert.ok(messages[messages.length - 1].includes(`${SKILLS[k][1]}を強化できないので、ここで終わります。`), label);
    assert.ok(!messages.includes(FINAL), label);
    if (kind === "battle") w.ctx.$gameParty._inBattle = false;
    const midway = save(w); load(w, midway);
    assert.deepEqual([levels(w), selfSwitch(w, "A")], [doneBefore, false], label + ": 途中の状態がセーブ・ロードで残る");
    if (kind === "ally") giveBack(w);
    const from = w.calls.length;
    const retry = talk(w);
    assert.deepEqual(calls(w).slice(from), IDS.slice(k).map(id => `${id.replace("hermes_", "")}=1`), label + ": やり直しは残りの技だけ");
    assert.deepEqual(retry, [SCENE, ...SKILLS.slice(k).map(s => raisedText(s[1])), FINAL], label);
    assert.deepEqual([levels(w), selfSwitch(w, "A")], [[2, 2, 2], true], label);
}
test("途中の失敗(指輪が仲間へ。-6): 1・2・3番目のどこで失敗しても、そこで止まり、済んだ分を残して、後でやり直せる", () => {
    for (let k = 0; k < 3; k++) partialFailure("ally", k);
});
test("途中の失敗(戦闘中。-4): 1・2・3番目のどこで失敗しても、そこで止まり、済んだ分を残して、後でやり直せる", () => {
    for (let k = 0; k < 3; k++) partialFailure("battle", k);
});

test("結果 1 と目標レベルの両方が必要: 結果だけ 1・結果 2・コマンドが何もしない(前の 1 が残っていても)・失敗の値は、どれも中断して完了にしない", () => {
    const fakes = [
        ["結果は 1 だがレベルが上がらない", w => w.ctx.$gameVariables.setValue(VAR, 1), "一閃のレベルを確認できないので、ここで終わります。", 1],
        ["結果が 2(レベルは上がらない)", w => w.ctx.$gameVariables.setValue(VAR, 2), "一閃を強化できないので、ここで終わります。", 2],
        ["コマンドが何もしない", () => {}, "一閃を強化できないので、ここで終わります。", 0],
        ["結果が -9", w => w.ctx.$gameVariables.setValue(VAR, -9), "一閃を強化できないので、ここで終わります。", -9]];
    for (const [label, effect, expected, after] of fakes) {
        const w = world();
        w.ctx.$gameVariables.setValue(VAR, 1);
        w.fake = (name, args) => { if (args.skillId !== IDS[1]) return false; effect(w); return true; };
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => [c.skillId, c.before, c.after]), [[IDS[0], 0, 1], [IDS[1], 0, after]], label);
        assert.ok(messages[messages.length - 1].includes(expected), label + " " + messages[messages.length - 1]);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [[2, 1, 1], false], label);
        w.fake = null; talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [[2, 2, 2], true], label + " の後のやり直し");
    }
});

test("最後の台詞が終わる前に打ち切られた場合: 3技は上がっていても完了にしない。もう一度話すと、強化は呼ばず、最後の台詞の後で完了する", () => {
    const w = world();
    talk(w, { abortOn: FINAL });
    assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), w.calls.length], [[2, 2, 2], false, 0, 3]);
    const again = talk(w);
    assert.deepEqual([again, w.calls.length, selfSwitch(w, "A"), pageOf(w)], [[SCENE, FINAL], 3, true, 1]);
});

test("目標以上の技: 呼ばず、下げない。3技とも Lv2 以上なら、強化を呼ばずに場面と最後の台詞の後で完了する", () => {
    const some = world(); setLevel(some, "hermes_strength", 3);
    talk(some);
    assert.deepEqual([calls(some), levels(some), selfSwitch(some, "A")], [["sweep=1", "issen=1"], [2, 2, 3], true]);
    const all = world(); setLevel(all, IDS[0], 2); setLevel(all, IDS[1], 3); setLevel(all, IDS[2], 2);
    assert.deepEqual([talk(all), all.calls.length, levels(all), selfSwitch(all, "A")], [[SCENE, FINAL], 0, [2, 3, 2], true]);
});

test("ほかの22技とほかのデータ: レベルや所持がまちまちな状態でも、対象の3技と完了の記録のほかは何も変わらない", () => {
    const w = world(), d = w.ctx.ProjectRCardDeck, all = skillIds(w);
    const others = all.filter(id => !IDS.includes(id));
    assert.deepEqual([all.length, others.length], [25, 22]);
    others.forEach((id, i) => setLevel(w, id, (i % 3) + 1));
    for (const id of others.filter((_, i) => i % 4 === 0)) assert.equal(d.setCardOwned(id, true).ok, true, id);
    for (const ring of ["janus", "athena"]) assert.equal(d.assignRingToPlayer(ring).ok, true, ring);
    for (const [id, value] of [[101, 7], [108, 4], [110, 5]]) w.ctx.$gameVariables.setValue(id, value);
    w.ctx.$gameSwitches.setValue(3, true); w.ctx.$gameParty.gainGold(500); w.frames(3);
    const before = snapshot(w), levelsBefore = others.map(id => level(w, id));
    talk(w);
    assert.deepEqual(others.map(id => level(w, id)), levelsBefore, "ほかの22技のレベル");
    assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `self.${MAP},${REWARD},A: - -> true`, `var.${VAR}: - -> 1`].sort());
});

test("誤った技IDで実行した場合: 存在しない・大文字違い・指輪の技でないカードは -2 で止まり何も上げない。別の技を呼ぶだけなら中断して完了にしない。全部そろえて別の技にした誤りは実行では見抜けないので、台本の検査で止める", () => {
    const editAll = (from, to) => event => { event.pages[0].list = JSON.parse(JSON.stringify(event.pages[0].list).split(from).join(to)); };
    const editCall = to => event => { event.pages[0].list.find(c => c.code === 357).parameters[3].skillId = to; };
    for (const wrong of ["hermes_swep", "Hermes_Sweep", "hermes_sword_attack", ""]) {
        const w = world({ edit: editCall(wrong) }), all = skillIds(w), before = all.map(id => level(w, id));
        const messages = talk(w);
        assert.deepEqual(w.calls.map(c => c.after), [-2], `"${wrong}"`);
        assert.deepEqual(all.map(id => level(w, id)), before, `"${wrong}" は何も上げない`);
        assert.ok(!selfSwitch(w, "A") && messages[messages.length - 1].includes("薙ぎ払いを強化できない"), `"${wrong}"`);
    }
    const other = world({ edit: editCall(ZETSU) });
    talk(other);
    assert.deepEqual([calls(other), levels(other), level(other, ZETSU), selfSwitch(other, "A")], [["zetsu=1"], [1, 1, 1], 2, false], "呼び出しだけ別の技: レベルの確認で中断する");
    const everywhere = editAll("hermes_sweep", ZETSU), hidden = world({ edit: everywhere });
    talk(hidden);
    assert.deepEqual([levels(hidden), level(hidden, ZETSU), selfSwitch(hidden, "A")], [[1, 2, 2], 2, true], "実行では完了してしまう");
    const mutated = clone(MAP_FILE.events[REWARD]); everywhere(mutated);
    assert.ok(checkReward(mutated.pages[0].list).length > 0, "台本の検査は見つける");
});

console.log(`passed ${passed}`);
