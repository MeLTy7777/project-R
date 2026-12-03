"use strict";
// Stage 5-B5-1: 本編統合の状態の契約(docs/ProjectR_Stage5B5_StateContract.json)と、予約したグローバルスイッチ 2〜11 の確認。
//   【A】契約と System.json: 予約の番号・名前・用途が一致する
//   【B】衝突なし: データ・プラグインの設定・コードに、予約した番号の参照が無い(本編のイベントを作るまでは 1 つも ON にしない)
//   【C】スキャナの確認: 参照の書き方ごとに、本当に見つけられる(空振りしていない)
//   【D】20 組: 設計書の表・開発用マップ(12〜16)と一致する
//   【E】本編のイベントの枠: まだ未割当。割り当てた後は、実在・重複なし・開発用マップでないこと
//   【F】取得ランクは承認していない
//   【G】Hermes の指輪を渡すイベントは、一覧にあるものだけ
//   【H】状態の分離(実エンジン): 新しいゲーム・セーブ/ロード・開発用の入手・指輪の入手・セルフスイッチ
//   ゲームのファイルは書き換えない。git の状態は読まない。Node の確認で、実機・手動のテストプレイの代わりではない。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { scanProject } = require("./ProjectR_SwitchRefs.cjs");
const fx = require("./ProjectR_HermesB1Fixture.cjs");
const { save, load } = require("./ProjectR_HermesRewardFixture.cjs");
const { buildWorld, plain } = fx;

const project = path.resolve(__dirname, "..");
const read = f => fs.readFileSync(path.join(project, f), "utf8");
const json = f => JSON.parse(read(f));
const CONTRACT = json("docs/ProjectR_Stage5B5_StateContract.json");
const SYSTEM = json("data/System.json");
const RINGS = ["hermes", "apollo", "janus", "themis", "athena"], OPTIONAL = RINGS.slice(1);
const RESERVED = CONTRACT.switches.map(s => s.id);
const DEV_MAP_NAME = /^(DEV|TEST)_/;
const pad = id => String(id).padStart(3, "0");
const maps = () => fs.readdirSync(path.join(project, "data")).filter(f => /^Map\d{3}\.json$/.test(f)).map(f => [Number(f.slice(3, 6)), json("data/" + f)]);

let passed = 0;
function test(name, fn) { const t0 = Date.now(); fn(); console.log(`ok ${++passed} - ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }

// ---------------------------------------------------------------- 【A】契約と System.json ----------------------------------------------------------------
test("【A】予約は 10 個(2〜11)で、番号・キー・名前が重ならず、System.json の名前と一致する。スイッチの最大数(20)は変えていない", () => {
    assert.deepEqual(RESERVED, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const field of ["key", "name"]) assert.equal(new Set(CONTRACT.switches.map(s => s[field])).size, 10, field);
    assert.equal(SYSTEM.switches.length, 21, "最大 20 個のまま");
    for (const s of CONTRACT.switches) { assert.equal(SYSTEM.switches[s.id], s.name, "スイッチ " + s.id); assert.ok(s.name.startsWith("PR本編_") && s.purpose && s.setBy, "名前の接頭辞・用途・ON にする場所: " + s.id); }
    const named = SYSTEM.switches.filter(Boolean);
    assert.equal(new Set(named).size, named.length, "System.json の名前は重ならない");
    assert.ok(!RESERVED.includes(1), "1 番は使わない(コモンイベントの起動条件の初期値が 1 番のため)");
    const permit = OPTIONAL.map(r => CONTRACT.acquisition[r].permissionSwitchId), done = OPTIONAL.map(r => CONTRACT.acquisition[r].completedSwitchId);
    assert.deepEqual([permit, done], [[4, 5, 6, 7], [8, 9, 10, 11]]);
    for (const r of OPTIONAL) assert.deepEqual([CONTRACT.switches.find(s => s.id === CONTRACT.acquisition[r].permissionSwitchId).key, CONTRACT.switches.find(s => s.id === CONTRACT.acquisition[r].completedSwitchId).key], [r + "Permission", r + "Acquired"]);
});

// ---------------------------------------------------------------- 【B】衝突なし ----------------------------------------------------------------
const assigned = () => CONTRACT.events.filter(e => e.mapId !== null);
const insideAssigned = where => assigned().some(e => where.startsWith(`Map${pad(e.mapId)}.json EV${e.eventId} `));

test("【B】予約した番号 2〜11 を参照しているのは、契約に割り当てた本編のイベントだけ(今は 1 件も割り当てていないので、参照は 0)", () => {
    const { refs } = scanProject(project);
    const outside = refs.filter(r => RESERVED.includes(r.id) && !insideAssigned(r.where));
    assert.deepEqual(outside.map(r => `${r.id}: ${r.kind} ${r.where}`), []);
    if (!assigned().length) assert.deepEqual(refs.filter(r => RESERVED.includes(r.id)), [], "未割当の間は、どこも ON にしない");
});

test("【B2】名前で一括に OFF にするコマンド(QuickSwitchVariableReset)が、予約した名前に当たらない。実行中に番号を決めるプラグインは、既知のものだけ", () => {
    const keywords = [];
    const lists = [...maps().flatMap(([, m]) => (m.events || []).filter(Boolean).flatMap(e => e.pages.map(p => p.list))), ...json("data/CommonEvents.json").filter(Boolean).map(c => c.list), ...json("data/Troops.json").filter(Boolean).flatMap(t => t.pages.map(p => p.list))];
    for (const list of lists) for (const c of list) if (c.code === 357 && c.parameters[1] === "QuickSwitchVariableReset") keywords.push(String((c.parameters[3] || {}).keyword || "").trim().toLowerCase());
    for (const k of keywords.filter(Boolean)) for (const s of CONTRACT.switches) assert.ok(!s.name.toLowerCase().includes(k), `一括 OFF の言葉「${k}」が ${s.name} に当たる`);
    const files = [...new Set(scanProject(project).dynamic.map(d => d.where.replace("js/plugins/", "")))].sort();
    assert.deepEqual(files, ["Hendrix_Action_Engine.js", "Hendrix_Animation_Solution.js", "Hendrix_Hotbar_Creator.js", "ProjectR_BattleHUD.js", "ProjectR_BossFramework.js",
        "ProjectR_CharacterPresentation.js", "ProjectR_CombatSession.js", "ProjectR_CommunicationRank.js", "ProjectR_FullscreenDialogueChoices.js", "ProjectR_RingRewards.js"],
        "新しいファイルが増えたら、番号の元(設定・引数)を確かめて、この一覧を直す");
});

test("【B3】セルフスイッチの文字は A〜D だけ(SW_ で始まる文字は、Hendrix がグローバルスイッチへ書き写すので使わない)", () => {
    for (const [id, m] of maps()) for (const e of (m.events || []).filter(Boolean)) for (const p of e.pages) {
        if (p.conditions.selfSwitchValid) assert.match(p.conditions.selfSwitchCh, /^[A-D]$/, `Map${id} EV${e.id}`);
        for (const c of p.list) if (c.code === 123) assert.match(c.parameters[0], /^[A-D]$/, `Map${id} EV${e.id}`);
    }
});

// ---------------------------------------------------------------- 【C】スキャナの確認 ----------------------------------------------------------------
test("【C】スキャナは、参照の書き方ごとに番号を見つける(作った小さなプロジェクトで確かめる。実プロジェクトは触らない)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pr-switchscan-"));
    try {
        const write = (file, content) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), typeof content === "string" ? content : JSON.stringify(content)); };
        const cond = (o = {}) => ({ switch1Valid: false, switch1Id: 1, switch2Valid: false, switch2Id: 1, ...o });
        write("data/Map001.json", { note: "", events: [null, { id: 1, note: "", pages: [{
            conditions: cond({ switch1Valid: true, switch1Id: 2, switch2Valid: true, switch2Id: 3 }),
            moveRoute: { list: [{ code: 27, parameters: [4] }, { code: 45, parameters: ["$gameSwitches.setValue(5, true)"] }] },
            list: [
                { code: 121, parameters: [6, 7, 0] },
                { code: 111, parameters: [0, 8, 0] },
                { code: 111, parameters: [12, "$gameSwitches.value(9)"] },
                { code: 122, parameters: [1, 1, 0, 4, "$gameSwitches.value(10) ? 1 : 0"] },
                { code: 205, parameters: [-1, { list: [{ code: 28, parameters: [11] }] }] },
                { code: 355, parameters: ["$gameSwitches.setValue("] }, { code: 655, parameters: ["  12, true)"] },
                { code: 357, parameters: ["X", "Cmd", "", { completedSwitchId: "13", list: "[{\"startSwitch\":\"14\"}]", typed: "15" }] }
            ] }] }] });
        write("data/CommonEvents.json", [null, { id: 1, trigger: 1, switchId: 16, list: [] }, { id: 2, trigger: 0, switchId: 99, list: [] }]);
        write("data/Troops.json", [null, { id: 1, pages: [{ conditions: { switchValid: true, switchId: 17 }, list: [] }] }]);
        write("data/Enemies.json", [null, { id: 1, note: "", actions: [{ conditionType: 6, conditionParam1: 18 }] }]);
        write("data/ProjectR_X.json", { gate: { unlockSwitchId: 19 } });
        write("js/plugins.js", "var $plugins = [{\"name\":\"X\",\"status\":true,\"parameters\":{\"VisibleSwitchId\":\"20\"}}];");
        write("js/plugins/X.js", "/*:\n * @param typed\n * @type switch\n * @param hidden\n * @type switch\n * @default 21\n * @command Cmd\n * @arg typed\n * @type switch\n */\n$gameSwitches.value(22); $gameSwitches.setValue(id, true);");
        const { refs, dynamic } = scanProject(root);
        assert.deepEqual([...new Set(refs.map(r => r.id))].sort((a, b) => a - b), Array.from({ length: 21 }, (_, i) => i + 2), "2〜22 のすべて(99 は起動条件の無いコモンイベントなので数えない)");
        assert.ok(dynamic.some(d => d.where === "js/plugins/X.js"), "番号が分からない呼び出しは dynamic");
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- 【D】20 組 ----------------------------------------------------------------
const balance = json("data/ProjectR_CardBalance.json").cards;
test("【D】20 組: 設計書 4.8 節の表と、組・目標レベル・技・ランクの下限・Lv2 の前提が一致する。Hermes は M1(2)、Lv3 は区切り(3)も必要", () => {
    const design = read("docs/ProjectR_HeroineCommunicationDesign.md").split(/\r?\n/);
    const rows = design.slice(design.findIndex(l => l.startsWith("#### 推奨する 20 イベントの配分"))).map(l => l.split("|").map(s => s.trim())).filter(c => /^(Hermes|Apollo|Janus|Themis|Athena)-[1-4]$/.test(c[1] || "")).slice(0, 20);
    assert.equal(rows.length, 20);
    const expected = rows.map(c => {
        const ring = c[1].split("-")[0].toLowerCase(), rank = /変数 (\d+) が (\d+) 以上/.exec(c[6]);
        return [c[1].toLowerCase(), Number(c[3].slice(2)), c[4].split("、"), rank ? [Number(rank[1]), Number(rank[2])] : null, c[6].includes("同じ技の Lv2 を取得済み")];
    });
    assert.deepEqual(CONTRACT.rewardGroups.map(g => [g.key, g.targetLevel, g.skills.map(id => balance[id].name), g.rank ? [g.rank.variableId, g.rank.min] : null, g.requiresLv2]), expected);
    for (const g of CONTRACT.rewardGroups) {
        assert.ok(g.skills.every(id => id.startsWith(g.ring + "_")), g.key);
        assert.deepEqual(g.switches, g.ring === "hermes" ? (g.group >= 3 ? [2, 3] : [2]) : [], g.key + ": 必要なグローバルスイッチ(出現条件の 2 つまでに収まる)");
        assert.deepEqual([g.event, g.completion, g.requiresOwnRing], ["reward-" + g.key, "selfSwitchA", true]);
        if (g.rank) assert.equal(g.rank.variableId, CONTRACT.variables.rank[g.ring]);
    }
    assert.equal(CONTRACT.rewardGroups.reduce((n, g) => n + g.skills.length, 0), 50);
});

test("【D2】20 組は、開発用マップ(12〜16)の試作の呼び出し(技・目標レベル・順番・ランクの下限)と一致する", () => {
    RINGS.forEach((ring, i) => {
        const events = json(`data/Map0${12 + i}.json`).events.filter(e => e && e.pages[0].list.some(c => c.code === 357 && c.parameters[1] === "RaiseSkillLevel"));
        const groups = CONTRACT.rewardGroups.filter(g => g.ring === ring);
        assert.equal(events.length, 4, ring);
        events.forEach((e, k) => {
            const calls = e.pages[0].list.filter(c => c.code === 357 && c.parameters[1] === "RaiseSkillLevel").map(c => [c.parameters[3].skillId, Number(c.parameters[3].targetLevel)]);
            assert.deepEqual(calls, groups[k].skills.map(id => [id, groups[k].targetLevel]), groups[k].key);
            const c = e.pages[0].conditions;
            assert.deepEqual(c.variableValid ? [c.variableId, c.variableValue] : null, groups[k].rank ? [groups[k].rank.variableId, groups[k].rank.min] : null, groups[k].key);
        });
    });
});

// ---------------------------------------------------------------- 【E】本編のイベントの枠 ----------------------------------------------------------------
test("【E】本編のイベントの枠は 29(M1 1・通信 4・入手 4・報酬 20)で、キーが重ならない。割り当てた枠は、本編の実在のイベントで、重複も使い回しもない", () => {
    const keys = CONTRACT.events.map(e => e.key);
    assert.equal(keys.length, 29); assert.equal(new Set(keys).size, 29);
    assert.deepEqual(["storyAcquisition", "communicationRank", "ringAcquisition", "reward"].map(k => CONTRACT.events.filter(e => e.kind === k).length), [1, 4, 4, 20]);
    for (const g of CONTRACT.rewardGroups) assert.ok(keys.includes(g.event), g.event);
    for (const r of OPTIONAL) assert.ok(keys.includes(CONTRACT.acquisition[r].event) && keys.includes("comm-" + r), r);
    const infos = json("data/MapInfos.json"), used = new Set(CONTRACT.retiredEventSlots.map(s => `${s.mapId}:${s.eventId}`));
    for (const e of CONTRACT.events) {
        assert.equal(e.mapId === null, e.eventId === null, e.key + ": マップ ID とイベント ID は、両方そろえて割り当てる");
        if (e.mapId === null) continue;
        assert.ok(infos[e.mapId] && !DEV_MAP_NAME.test(infos[e.mapId].name), e.key + ": 開発用でない実在のマップ");
        const event = json(`data/Map${pad(e.mapId)}.json`).events[e.eventId];
        assert.ok(event && event.id === e.eventId, e.key + ": 実在のイベント");
        assert.ok(!used.has(`${e.mapId}:${e.eventId}`), e.key + ": 番号の重複・使い回し");
        used.add(`${e.mapId}:${e.eventId}`);
    }
});

// ---------------------------------------------------------------- 【F】取得ランク ----------------------------------------------------------------
test("【F】取得ランクは承認していない: 必要ランクは空(null)で、仮の値 6 / 6 / 5 / 7 は設計書の仮の推奨と同じ", () => {
    const design = read("docs/ProjectR_HeroineCommunicationDesign.md");
    for (const r of OPTIONAL) {
        const a = CONTRACT.acquisition[r], name = r[0].toUpperCase() + r.slice(1);
        assert.deepEqual([a.approved, a.requiredRank, a.rankVariableId], [false, null, CONTRACT.variables.rank[r]], r);
        assert.match(design, new RegExp(`\\| ${name} \\| \\*\\*${a.provisionalRank}\\*\\* \\| \\*\\*未承認\\*\\*`), r);
    }
});

// ---------------------------------------------------------------- 【G】Hermes を渡すイベント ----------------------------------------------------------------
test("【G】Hermes の指輪を渡すイベントのコマンドは、一覧にある開発用のものだけ(本編の M1 は未作成)。新しいゲームでは、どの指輪も持っていない", () => {
    const found = [];
    const isGrant = c => c.code === 357 && ((c.parameters[0] === "ProjectR_HermesProductionDeck" && c.parameters[1] === "AcquireHermesRing") || (c.parameters[0] === "ProjectR_MenuIntegration" && c.parameters[1] === "GrantRing" && String(c.parameters[3].ringId).trim() === "hermes"));
    for (const [id, m] of maps()) for (const e of (m.events || []).filter(Boolean)) if (e.pages.some(p => p.list.some(isGrant))) found.push(`${id}:${e.id}`);
    for (const c of json("data/CommonEvents.json").filter(Boolean)) assert.ok(!c.list.some(isGrant), "コモンイベント " + c.id);
    const m1 = CONTRACT.events.find(e => e.key === "hermes-m1");
    const known = CONTRACT.knownHermesGrantEvents.map(k => `${k.mapId}:${k.eventId}`).concat(m1.mapId === null ? [] : [`${m1.mapId}:${m1.eventId}`]);
    assert.deepEqual(found.filter(f => !known.includes(f)), [], "一覧に無い入手の経路");
    for (const k of CONTRACT.knownHermesGrantEvents.filter(k => k.committed)) assert.ok(found.includes(`${k.mapId}:${k.eventId}`), `Map${k.mapId} EV${k.eventId} が無くなった: 一覧を直す`);
    const w = world();
    for (const ring of RINGS) assert.equal(w.ctx.ProjectRCardDeck.getRingOwner(ring), "unowned", ring);
});

// ---------------------------------------------------------------- 【H】状態の分離(実エンジン) ----------------------------------------------------------------
function world() { const w = buildWorld(); assert.deepEqual(w.failures, [], "全pluginが本番順で読み込める"); w.enterMap(4, 12, 25); w.frames(3); return w; }
const on = w => Array.from({ length: 20 }, (_, i) => i + 1).filter(i => w.ctx.$gameSwitches.value(i));
const command = (w, plugin, name, args) => { const i = new w.ctx.Game_Interpreter(); i._eventId = 0; w.ctx.PluginManager.callCommand(i, plugin, name, args); };
const owner = (w, r) => w.ctx.ProjectRCardDeck.getRingOwner(r);
const selfKeys = w => Object.keys(plain(w.ctx.$gameSelfSwitches._data)).filter(k => k !== "@").sort();

test("【H1】新しいゲーム: 予約のスイッチはすべて OFF・通信ランクは 0・実エンジンのデータにも予約の名前がある", () => {
    const w = world();
    assert.deepEqual(on(w), []);
    for (const v of Object.values(CONTRACT.variables.rank)) assert.equal(w.ctx.$gameVariables.value(v), 0);
    for (const s of CONTRACT.switches) assert.equal(w.ctx.$dataSystem.switches[s.id], s.name);
});

test("【H2】開発用の Hermes の入手(2 つのコマンド)は、指輪の所持だけを変え、M1(スイッチ 2)を含むどのスイッチも ON にしない", () => {
    for (const [plugin, name, args] of [["ProjectR_HermesProductionDeck", "AcquireHermesRing", {}], ["ProjectR_MenuIntegration", "GrantRing", { ringId: "hermes" }]]) {
        const w = world();
        command(w, plugin, name, args);
        assert.equal(owner(w, "hermes"), "player", name);
        assert.deepEqual(on(w), [], name + ": 所持と本編の M1 は別");
        assert.deepEqual(selfKeys(w), [], name);
    }
});

test("【H3】任意の 4 指輪: AcquireRing が ON にするのは、その指輪の入手完了スイッチだけ(許可・M1・ほかの指輪は変わらない)。足りないランクでは何も ON にしない。仲間に渡しても ON のまま", () => {
    for (const ring of OPTIONAL) {
        const w = world(), a = CONTRACT.acquisition[ring];
        const args = { ringId: ring, rankVariableId: String(a.rankVariableId), requiredRank: String(a.provisionalRank), resultVariableId: "109", completedSwitchId: String(a.completedSwitchId) };   // 仮のランクは試験の値としてだけ使う
        w.ctx.$gameVariables.setValue(a.rankVariableId, a.provisionalRank - 1);
        const warn = console.warn; console.warn = () => {};
        try { command(w, "ProjectR_RingRewards", "AcquireRing", args); } finally { console.warn = warn; }
        assert.deepEqual([w.ctx.$gameVariables.value(109), owner(w, ring), on(w)], [-3, "unowned", []], ring);
        w.ctx.$gameVariables.setValue(a.rankVariableId, a.provisionalRank);
        command(w, "ProjectR_RingRewards", "AcquireRing", args);
        assert.deepEqual([w.ctx.$gameVariables.value(109), owner(w, ring), on(w), selfKeys(w)], [1, "player", [a.completedSwitchId], []], ring);
        command(w, "ProjectR_RingRewards", "AcquireRing", args);
        assert.deepEqual([w.ctx.$gameVariables.value(109), on(w)], [2, [a.completedSwitchId]], ring + ": 繰り返し");
        w.ctx.$gameSystem._projectRCardDeckData.ringOwnershipState[ring] = "actor:2";
        assert.deepEqual([w.ctx.ProjectRCardDeck.hasPlayerRing(ring), on(w)], [false, [a.completedSwitchId]], ring + ": 所持の確認と「入手済み」は別");
    }
});

test("【H4】ランクの引き上げと技の強化は、完了スイッチ 0 ならスイッチもセルフスイッチも変えない", () => {
    const w = world();
    command(w, "ProjectR_CommunicationRank", "RaiseRankToMinimum", { characterKey: "tsukune_kurage_celestial", minimumRank: "3", resultVariableId: "109", completedSwitchId: "0" });
    assert.deepEqual([w.ctx.$gameVariables.value(101), w.ctx.$gameVariables.value(109)], [3, 1]);
    assert.equal(w.ctx.ProjectRCardDeck.assignRingToPlayer("apollo").ok, true);
    const skill = CONTRACT.rewardGroups.find(g => g.key === "apollo-1").skills[0];
    command(w, "ProjectR_RingRewards", "RaiseSkillLevel", { skillId: skill, targetLevel: "2", resultVariableId: "109", completedSwitchId: "0" });
    assert.deepEqual([w.ctx.$gameVariables.value(109), w.ctx.ProjectRCardDeck.getPersistentData().cardOwnership[skill].level], [1, 2]);
    assert.deepEqual([on(w), selfKeys(w)], [[], []]);
});

test("【H5】セーブ → ロード: 予約のスイッチ・組ごとのセルフスイッチ A・ランク・保存レベルが、そのまま 1 つずつ戻る。ON にしていないものは増えない", () => {
    const w = world();
    const switches = [2, 5, 8, 11], keys = [[17, 1, "A"], [17, 3, "A"], [18, 1, "A"]];           // 17・18 は試験の値(本編のマップは未作成)
    for (const id of switches) w.ctx.$gameSwitches.setValue(id, true);
    for (const key of keys) w.ctx.$gameSelfSwitches.setValue(key, true);
    w.ctx.$gameVariables.setValue(101, 7);
    assert.equal(w.ctx.ProjectRCardDeck.setCardLevel("apollo_golden_arrow", 2).ok, true);
    const text = save(w), fresh = world();
    load(fresh, text);
    assert.deepEqual(on(fresh), switches);
    assert.deepEqual(selfKeys(fresh), ["17,1,A", "17,3,A", "18,1,A"]);
    for (const other of [[17, 2, "A"], [18, 3, "A"], [17, 1, "B"]]) assert.equal(fresh.ctx.$gameSelfSwitches.value(other), false, other.join());
    assert.deepEqual([fresh.ctx.$gameVariables.value(101), fresh.ctx.ProjectRCardDeck.getPersistentData().cardOwnership.apollo_golden_arrow.level], [7, 2]);
});

test("【H6】予約より前のセーブ(何も ON にしていない)を読むと、予約のスイッチはすべて OFF。開発で Hermes を持っているセーブも、M1 は OFF のまま", () => {
    const w = world();
    command(w, "ProjectR_HermesProductionDeck", "AcquireHermesRing", {});
    const text = save(w), fresh = world();
    for (const id of RESERVED) fresh.ctx.$gameSwitches.setValue(id, true);        // 読み込みで、保存の内容に置き換わることを確かめる
    load(fresh, text);
    assert.deepEqual([owner(fresh, "hermes"), on(fresh)], ["player", []]);
});

console.log(`passed ${passed}`);
