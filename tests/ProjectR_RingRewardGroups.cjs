"use strict";
// Stage 5-B4(Janus・Themis・Athena): 開発用の報酬イベント(4組 × 5技 × Lv2・Lv3)の共通のテスト。テスト専用で、ゲームには含まれない。
//   使い方: require("./ProjectR_RingRewardGroups.cjs")(設定)。設定は ProjectR_<指輪>RewardConfig.cjs(組の構成)。
//   実エンジン(本物の Game_Interpreter + 全plugin)で、実際のマップファイルのイベントを、決定キー(このプロジェクトは F)で実行する。
//   台本の検査と実行の補助は、Hermes・Apollo の報酬テストと共通の tests/ProjectR_HermesRewardFixture.cjs。型は、確認済みの Apollo の開発用マップ(Map013)の4組。
//   開発用マップは公開(配布用の出力)の前に除外または削除する(マップのメモ欄にも記載)。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { project, read, json, VAR, clone, hasLevel, branchOf, skillIds, level, setLevel, calls, giveToAlly, giveBack, snapshot, diff, save, load } = F;

const APOLLO_MAP = json("data/Map013.json");
const APOLLO_SET = { A: ["apollo_golden_volley", "apollo_eros_arrow", "apollo_plague_rain"], B: ["apollo_lyre_rhythm", "apollo_laurel_wreath"] };
const ALL_RINGS = ["hermes", "apollo", "janus", "themis", "athena"];
const NO_SKILL = "Lv2 の技がないので、まだ確かめられません。", INCOMPLETE = "そろっていない技があるので、完了にしません。";
const TOGGLE = { on: "入手の代わりを ON にしました。", off: "入手の代わりを OFF にしました。" };
const skipText = label => `${label}は Lv2 がまだなので、今回は飛ばします。`;
const failText = label => `${label}を強化できないので、ここで終わります。`;

module.exports = function runRingRewards(cfg) {
    const MAP = cfg.mapId, RING = cfg.ring, RV = cfg.rankVar, CAP = cfg.cap;
    const MAP_FILE = json(`data/Map0${MAP}.json`);
    const ALL_SKILLS = [...cfg.setA, ...cfg.setB];
    const ownerNone = `${cfg.ringName}を持っていない。`, ownerAlly = `${cfg.ringName}を主人公へ戻してから。`;

    // 台本の検査(fixture の検査に、「最初の命令は所持の確認で、持っていなければ(仲間が持っているときの案内を含めて)中断する」を足す。Lv3 の組では fixture も確かめる)
    const checkScript = (g, list) => {
        const problems = [...g.suite.checkReward(list)];
        const first = list.findIndex(c => ![108, 408].includes(c.code)), c = list[first];
        if (!c || c.code !== 111 || c.parameters[0] !== 12 || c.parameters[1] !== `!ProjectRCardDeck.hasPlayerRing("${RING}")`) problems.push("最初の命令が所持の確認でない");
        else {
            const branch = branchOf(list, first);
            if (!branch.then.some(x => x.code === 115)) problems.push("所持がなければ中断しない");
            if (!branch.then.some(x => x.code === 111 && x.parameters[1] === `String(ProjectRCardDeck.getRingOwner("${RING}")).startsWith("actor:")`)) problems.push("仲間が持っているときの案内がない");
        }
        return problems;
    };

    // 組ごとの道具(実行の補助・期待値)
    const G = cfg.groupList.map(g => {
        const suite = F({ reward: g.reward, standIn: g.standIn, skills: g.skills, target: g.target, ringId: RING, mapId: MAP, rankGate: g.minRank ? { variableId: RV, min: g.minRank } : null, storyGate: false });
        const IDS = suite.IDS, N = IDS.length, lo = g.target - 1;
        const ALL_LO = IDS.map(() => lo), ALL_T = IDS.map(() => g.target);
        const short = id => id.replace(`${RING}_`, "");
        return { ...g, suite, IDS, N, lo, ALL_LO, ALL_T, short, ALL_CALLS: IDS.map(id => `${short(id)}=1`),
            DONE_RUN: [g.texts.scene, ...g.skills.map(s => suite.raisedText(s[1])), g.texts.final],
            otherSkill: (g.n % 2 === 1 ? cfg.setB : cfg.setA)[0][0],
            baseLevels: g.target === 3 ? IDS.map(() => 2) : IDS.map(() => 1) };
    });

    let passed = 0;
    function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }
    // 4組すべてについて同じ検査をする(どの組で失敗したかを表示する)
    function eachGroup(name, fn, filter = () => true) {
        test(`${CAP} 全${G.filter(filter).length}組: ${name}`, () => {
            for (const g of G.filter(filter)) { try { fn(g); } catch (e) { console.error("★失敗した組: " + g.name); throw e; } }
        });
    }
    const selfKey = (event, ch) => `self.${MAP},${event},${ch}`;
    const rankOf = w => w.ctx.$gameVariables.value(RV);
    const setRank = (w, n) => { w.ctx.$gameVariables.setValue(RV, n); w.frames(3); };
    const setLevels = (w, g, list) => list.forEach((n, i) => setLevel(w, g.IDS[i], n));
    const onlyFromLo = (w, g, from = 0) => assert.ok(w.calls.slice(from).every(c => c.levelBefore === g.lo), `${g.name}: 呼ぶのは Lv${g.lo} の技だけ ` + JSON.stringify(w.calls));
    const design = read("docs/ProjectR_HeroineCommunicationDesign.md").split(/\r?\n/);

    // ---------------------------------------------------------------- 資料とデータ ----------------------------------------------------------------
    test(`${CAP} 資料とゲーム内の定義: 5技の ID・名前・指輪・最大Lv 3・Lv2/Lv3 で足される値が、強化の対象25技と配分表のとおり。組の行(技・数・前提・相手)も資料のまま。変数${RV} は ${cfg.heroine} の通信ランク`, () => {
        const w = G[0].suite.world({ prereq: false });
        assert.equal(skillIds(w).length, 25);
        const balance = w.ctx.$dataProjectRCardBalance.cards, file = json("data/ProjectR_CardBalance.json").cards;
        assert.deepEqual(Object.keys(cfg.values).sort(), ALL_SKILLS.map(s => s[0]).sort());
        for (const [id, name] of ALL_SKILLS) {
            const definition = w.ctx.ProjectRCardDeck.definitions.card(id);
            assert.deepEqual([skillIds(w).includes(id), definition.ringId, definition.maxLevel, balance[id].name, level(w, id)], [true, RING, 3, name, 1], id);
            assert.deepEqual([file[id].levels["2"], file[id].levels["3"]], [cfg.values[id][2], cfg.values[id][3]], id + " の Lv2・Lv3 で足される値");
        }
        for (const g of G) {
            assert.ok(design.includes(g.row), g.name + " の配分表の行");
            assert.ok(g.row.includes(g.skills.map(s => s[1]).join("、")), g.name + " の技の順番");
            assert.ok(g.row.includes(`| Lv${g.target} |`) && g.row.includes(`| ${g.N} |`));
            if (g.minRank) assert.ok(g.row.includes(`変数 ${RV} が ${g.minRank} 以上`), g.name + " のランク");
            else assert.ok(!g.row.includes("変数"), g.name + " はランクなし");
            assert.equal(g.row.includes("同じ技の Lv2 を取得済み"), g.target === 3, g.name + " の前提");
        }
        assert.equal(new Set(G.flatMap(g => g.IDS)).size, 5, "同じ指輪の5技を、2つの技のまとまりが分ける");
        const entry = w.ctx.ProjectRCommunicationRank.entries().find(e => e.key === cfg.characterKey);
        assert.deepEqual([entry.valid, entry.variableId, entry.maxRank], [true, RV, 10]);
    });

    test(`${CAP} データ: MapInfos の ${MAP}番 ${cfg.mapName} と Map0${MAP} が対応する。報酬と切り替えは 1〜8 番(2 × 4組)。出現条件は「自分のセルフスイッチB」(2〜4組目は変数${RV}の下限も)だけ。戦闘・遭遇・移動・指輪を渡す命令・ランクを書く命令はない`, () => {
        const infos = json("data/MapInfos.json");
        assert.deepEqual([infos[MAP].id, infos[MAP].name, infos[MAP].parentId], [MAP, cfg.mapName, 0]);
        infos.forEach((info, i) => { if (info) assert.equal(info.id, i, "MapInfos は番号の位置に置く"); });
        const orders = infos.filter(Boolean).map(i => i.order);
        assert.equal(new Set(orders).size, orders.length, "並び順は重ならない");
        assert.equal(MAP_FILE.displayName, cfg.mapName);
        assert.deepEqual([MAP_FILE.width, MAP_FILE.height, MAP_FILE.data.length, MAP_FILE.tilesetId], [17, 13, 17 * 13 * 6, 4]);
        assert.deepEqual(MAP_FILE.events.map(e => e && e.id), [null, 1, 2, 3, 4, 5, 6, 7, 8]);
        assert.deepEqual(MAP_FILE.events.slice(1).map(e => e.name), G.flatMap(g => [`${CAP}${g.n}_Reward`, `DEV_Gate_StandIn_${CAP}${g.n}`]));
        assert.deepEqual(MAP_FILE.encounterList, []);
        const names = MAP_FILE.events.filter(Boolean).map(e => e.name), spots = MAP_FILE.events.filter(Boolean).map(e => `${e.x},${e.y}`);
        assert.deepEqual([new Set(names).size, new Set(spots).size], [names.length, spots.length], "名前と位置は重ならない");
        for (const word of ["開発用マップ", "本編からは移動できません", "公開(配布用の出力)の前に", "除外または削除", `MapInfos の${MAP}番`, `ProjectR_${CAP}Reward.test.cjs`, `ProjectR_${CAP}RewardField.test.cjs`, `ProjectR_${CAP}RewardConfig.cjs`, "ProjectR_RingRewardGroups.cjs", "仮の代わり", "決めたものではありません", "指輪を渡す処理がありません", `変数${RV}が7以上・9以上・10以上`, "報酬イベントの仮の条件"]) assert.ok(MAP_FILE.note.includes(word), "メモ欄: " + word);
        assert.ok(!/[<>]/.test(MAP_FILE.note), "プラグインが読むメモのタグは付けない");
        assert.ok(json("data/Tilesets.json")[MAP_FILE.tilesetId]);
        for (const e of MAP_FILE.events.slice(1)) assert.ok(fs.existsSync(path.join(project, "img", "characters", e.pages[0].image.characterName + ".png")), e.name + " の絵");
        const conditions = p => [p.conditions.selfSwitchValid && p.conditions.selfSwitchCh, p.conditions.variableValid && [p.conditions.variableId, p.conditions.variableValue],
            p.conditions.switch1Valid || p.conditions.switch2Valid || p.conditions.itemValid || p.conditions.actorValid, p.trigger];
        for (const g of G) {
            assert.deepEqual(MAP_FILE.events[g.reward].pages.map(conditions), [["B", g.minRank ? [RV, g.minRank] : false, false, 0], ["A", false, false, 0]], g.name + " の出現条件");
            assert.deepEqual(MAP_FILE.events[g.standIn].pages.map(conditions), [[false, false, false, 0]], g.name + " の切り替えは、条件のない1ページ");
            assert.deepEqual(MAP_FILE.events[g.reward].pages[1].list.map(c => c.code), [101, 401, 0], g.name + " の完了後のページは台詞だけ");
        }
        const all = MAP_FILE.events.slice(1).flatMap(e => e.pages.flatMap(p => p.list));
        assert.ok(all.every(c => c.code !== 201 && c.code !== 121), "移動もスイッチの操作もない");
        assert.deepEqual([...new Set(all.filter(c => c.code === 357).map(c => c.parameters[0] + "." + c.parameters[1]))], ["ProjectR_RingRewards.RaiseSkillLevel"], "AcquireRing など、ほかのコマンドは呼ばない");
        assert.ok(all.filter(c => c.code === 122).every(c => c.parameters[0] === VAR && c.parameters[1] === VAR), "変数の操作は 0109 だけ");
        assert.ok(!/assignRingToPlayer|AcquireRing|RaiseRankToMinimum|ReadRank|\$gameVariables/.test(JSON.stringify(MAP_FILE.events)), "指輪の入手・ランクの操作はない");
        const w = G[0].suite.world(), map = w.ctx.$gameMap, walkable = (x, y) => [2, 4, 6, 8].some(d => map.isPassable(x, y, d));
        for (const event of MAP_FILE.events.filter(Boolean)) assert.ok(walkable(event.x, event.y) && walkable(event.x, event.y + 1), event.name + " の位置とその手前");
    });

    test(`${CAP} 開発用: 通常のプレイでこのマップへ行く経路がない(移動・乗り物・スクリプト・コマンドや設定のマップ番号・開始位置)。このマップから外への移動もない`, () => {
        const lists = [];
        for (const file of fs.readdirSync(path.join(project, "data")).filter(f => /^Map\d{3}\.json$/.test(f) && f !== `Map0${MAP}.json`))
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
            const dev = /^Map0(1[2-6])\.json$/.exec(where);                          // 別の開発用マップ(12 = Hermes、13〜16 = 各指輪)の仮の切り替えは、自分のマップのセルフスイッチだけを書く
            const own = !!dev && new RegExp("^\\$gameSelfSwitches\\.setValue\\(\\[" + dev[1] + (dev[1] === "12" ? ", \\d+, \"[BC]\"" : ", [1357], \"B\"") + "\\], (true|false)\\);$").test(script);
            assert.ok(own || !/reserveTransfer|gameSelfSwitches/.test(script), where + " のスクリプトが移動・セルフスイッチを操作している");
            if (c.code === 357) {
                const args = c.parameters[3] || {};
                assert.ok(!Object.entries(args).some(([k, v]) => /map/i.test(k) && String(v) === String(MAP)), `${where} のコマンドがマップ${MAP}を指定している`);
                assert.ok(!(c.parameters[1] === "ResetEventPages" && names.includes(String(args.eventName).trim())), where + " が開発用マップのイベント名を指定している");
            }
        }
        const sandbox = {}; new Function("s", read("js/plugins.js").replace("var $plugins", "s.$plugins"))(sandbox);
        const mapParameters = sandbox.$plugins.flatMap(p => Object.entries(p.parameters || {}).filter(([k, v]) => /map/i.test(k) && String(v).trim() === String(MAP)).map(([k]) => p.name + "." + k));
        assert.deepEqual(mapParameters, [], `プラグイン設定がマップ${MAP}を指定していない`);
    });

    // ---------------------------------------------------------------- 台本 ----------------------------------------------------------------
    eachGroup("台本の検査: 所持 →(Lv3 は Lv2 の技がある)→ 場面 → 技ごと(Lv3 は Lv2 取得済み → 0109 = 0 → 呼ぶ → 結果 1 と目標レベル)→ 全技 → 最後の台詞 → 完了。切り替えはテストプレイ専用で、自分の報酬イベントのセルフスイッチB だけを書く", g => {
        const { suite } = g, helperPages = MAP_FILE.events[g.standIn].pages, reward = MAP_FILE.events[g.reward];
        assert.deepEqual(checkScript(g, suite.rewardList), []);
        assert.deepEqual(suite.checkStandIn(helperPages[0].list), []);
        assert.equal(helperPages.length, 1);
        assert.ok(helperPages[0].list.every(c => c.code !== 123 && !(c.code === 111 && c.parameters[0] === 2)));
        assert.deepEqual(reward.pages.flatMap(p => p.list.filter(c => c.code === 123).map(c => c.parameters)), [["A", 0]], "報酬イベントが自分で書くのは A だけ");
        assert.ok(!reward.pages[0].list.some(c => c.code === 111 && c.parameters[0] === 2), "区切り(セルフスイッチの条件分岐)は使わない");
        const text = JSON.stringify([reward, MAP_FILE.events[g.standIn]]);
        assert.ok(!/hermes|apollo|ヘルメース|アポロン|M1/i.test(text), "ほかの指輪の技・仮の条件は書かない");
        for (const [id] of ALL_SKILLS.filter(s => !g.IDS.includes(s[0]))) assert.ok(!text.includes(id), "ほかの組の技を参照しない: " + id);
        for (const [, event] of text.matchAll(/setValue\(\[(?:\d+), (\d+),/g)) assert.equal(Number(event), g.reward, "ほかのイベントのセルフスイッチを書かない");
        for (const [, map] of text.matchAll(/setValue\(\[(\d+), \d+,/g)) assert.equal(Number(map), MAP, "ほかのマップを書かない");
    });

    eachGroup("台本の検査の検出力: ID・順番・0109・中断・完了の位置・Lv2 の確認の抜けや違い・所持の確認の抜けや違い・ランクの操作や条件の追加・区切りの追加・切り替えの行き先違いを見つける", g => {
        const { suite, IDS } = g, rewardList = suite.rewardList, target = g.target, last = IDS.length - 1;
        const replaceAll = (list, from, to) => JSON.parse(JSON.stringify(list).split(from).join(to));
        const find = (list, parameter) => list.findIndex(c => c.code === 111 && c.parameters[1] === parameter);
        const blockRange = (list, id) => { const start = find(list, `!(${hasLevel(id, target)})`); return [start, branchOf(list, start).end]; };
        const removeBranch = (list, at) => { list.splice(at, branchOf(list, at).end - at + 1); return list; };
        const unwrapPrerequisite = (list, id) => {
            const at = find(list, hasLevel(id, 2)), pre = branchOf(list, at);
            list.splice(at, pre.end - at + 1, ...pre.then.filter((c, i) => i < pre.then.length - 1).map(c => ({ ...c, indent: c.indent - 1 })));
            return list;
        };
        const OWN = `!ProjectRCardDeck.hasPlayerRing("${RING}")`;
        const mutations = {
            "呼び出しの ID だけ別の組の技": list => { list.find(c => c.code === 357).parameters[3].skillId = g.otherSkill; return list; },
            "呼び出しの ID だけ別の指輪の技": list => { list.find(c => c.code === 357).parameters[3].skillId = "hermes_sweep"; return list; },
            "1つ目の技をすべて別の組の技に": list => replaceAll(list, IDS[0], g.otherSkill),
            "存在しない ID": list => replaceAll(list, IDS[last], IDS[last] + "x"),
            "技の順番が逆": list => { const [a, b] = blockRange(list, IDS[0]), [c, d] = blockRange(list, IDS[last]); return [...list.slice(0, a), ...list.slice(c, d + 1), ...list.slice(a, b + 1), ...list.slice(d + 1)]; },
            "技を1つ削る": list => { const [a, b] = blockRange(list, IDS[last]); list.splice(a, b - a + 1); return list; },
            "0109 = 0 がない": list => { list.splice(list.findIndex(c => c.code === 122), 1); return list; },
            [`目標レベルが ${target === 3 ? 2 : 3}`]: list => { list.find(c => c.code === 357).parameters[3].targetLevel = String(target === 3 ? 2 : 3); return list; },
            "失敗しても中断しない": list => { list.splice(list.map(c => c.code).lastIndexOf(115), 1); return list; },
            "完了の記録が最後の台詞より前": list => { const i = list.findIndex(c => c.code === 123), [mark] = list.splice(i, 1); list.splice(i - 2, 0, mark); return list; },
            "本編のスイッチを操作する": list => { list.splice(1, 0, { code: 121, indent: 0, parameters: [1, 1, 0] }); return list; },
            "所持の確認がない": list => removeBranch(list, find(list, OWN)),
            "所持の確認が Hermes の指輪": list => replaceAll(list, `\\"${RING}\\"`, '\\"hermes\\"'),
            "通信ランクを書き換える": list => { list.splice(6, 0, { code: 122, indent: 0, parameters: [RV, RV, 0, 0, 10] }); return list; },
            "台本の中でランクの条件を足す": list => { list.splice(6, 0, { code: 111, indent: 0, parameters: [1, RV, 0, 9, 1] }, { code: 412, indent: 0, parameters: [] }); return list; },
            "区切り(セルフスイッチC)の確認を足す": list => { list.splice(6, 0, { code: 111, indent: 0, parameters: [2, "C", 1] }, { code: 115, indent: 1, parameters: [] }, { code: 412, indent: 0, parameters: [] }); return list; }
        };
        if (target === 3) Object.assign(mutations, {
            "Lv2 の確認がない(Lv1 から直接 Lv3)": list => unwrapPrerequisite(list, IDS[0]),
            "Lv2 の確認が Lv1 以上": list => { list[find(list, hasLevel(IDS[0], 2))].parameters[1] = hasLevel(IDS[0], 1); return list; },
            "Lv2 の確認が別の技": list => { list[find(list, hasLevel(IDS[last], 2))].parameters[1] = hasLevel(IDS[0], 2); return list; },
            "Lv2 がまだの側でも呼ぶ": list => { const at = find(list, hasLevel(IDS[0], 2)), elseAt = list.findIndex((c, i) => i > at && c.code === 411 && c.indent === list[at].indent), call = list.find(c => c.code === 357); list.splice(elseAt + 1, 0, { ...call, indent: list[elseAt].indent + 1 }); return list; },
            "Lv2 の技が無いときの中断がない": list => removeBranch(list, list.findIndex(c => c.code === 111 && String(c.parameters[1]).startsWith("!(((") && String(c.parameters[1]).includes(") || ("))),
            "所持の確認が最初でない": list => { const a = find(list, OWN), b = branchOf(list, a).end, at = list.findIndex(c => c.code === 101 && c.indent === 0); const block = list.splice(a, b - a + 1); list.splice(at - (b - a + 1), 0, ...block); return list; }
        });
        for (const [label, mutate] of Object.entries(mutations)) {
            const mutated = mutate(clone(rewardList));
            assert.notDeepEqual(mutated, rewardList, "変えられた: " + label);
            assert.ok(checkScript(g, mutated).length > 0, label);
        }
        const mine = `[${MAP}, ${g.reward}, "B"]`;
        for (const to of [`[${MAP}, ${g.reward}, "A"]`, `[${MAP}, ${g.reward}, "C"]`, `[$gameMap.mapId(), ${g.reward}, "B"]`, `[${MAP === 14 ? 15 : 14}, ${g.reward}, "B"]`, `[${MAP}, ${g.reward === 1 ? 3 : 1}, "B"]`]) {
            const helper = clone(MAP_FILE.events[g.standIn].pages[0].list);
            for (const c of helper) if (c.code === 355) c.parameters[0] = c.parameters[0].replace(mine, to);
            assert.ok(suite.checkStandIn(helper).length > 0, "切り替えの行き先 " + to);
        }
    });

    eachGroup("型の比較: 確認済みの Apollo の同じ番号の組(Map013 の同じ番号のイベント)と、技のID・名前・指輪・マップ番号・台詞・変数番号を置き換えると同じ形。位置・絵・出現条件・ページ数・命令の並びも同じ", g => {
        const apolloIds = g.n % 2 === 1 ? APOLLO_SET.A : APOLLO_SET.B;
        const shape = (event, ids, ringId, mapId) => JSON.stringify({
            at: [event.id, event.x, event.y],
            pages: event.pages.map(p => ({ ...p, conditions: { ...p.conditions, variableId: p.conditions.variableValid ? "<ランク>" : p.conditions.variableId },
                list: p.list.map(c => {
                    if ([401, 108, 408].includes(c.code)) return [c.code, c.indent, "<文>"];
                    let text = JSON.stringify(c.parameters);
                    ids.forEach((id, i) => { text = text.split(id).join(`<ID${i}>`); });
                    return [c.code, c.indent, text.split(`\\"${ringId}\\"`).join('\\"<指輪>\\"').split(`[${mapId}, `).join("[<マップ>, ")];
                }) }))
        });
        for (const [mine, theirs] of [[g.reward, g.reward], [g.standIn, g.standIn]]) {
            assert.equal(shape(MAP_FILE.events[mine], g.IDS, RING, MAP), shape(APOLLO_MAP.events[theirs], apolloIds, "apollo", 13), `${g.name}: ${MAP_FILE.events[mine].name} は Apollo と同じ形`);
        }
    });

    // ---------------------------------------------------------------- 出現条件 ----------------------------------------------------------------
    eachGroup(`ランクの境目: 下限の手前では出ず(F を押しても何も起きない)、下限ちょうどと 10 で出て完了する。どの場合も変数${RV} は書き換えない。1組目はランクに関係なく出る`, g => {
        const { suite } = g, { world, talk, pageOf, levels, selfSwitch } = suite;
        const ranks = g.minRank ? [...new Set([0, 5, 7, 9, g.minRank - 1].filter(r => r < g.minRank))] : [];       // ほかの組の下限(7・9)でも、この組は出ない
        for (const rank of ranks) {
            const w = world({ rank }), before = snapshot(w);
            assert.equal(pageOf(w), -1, "ランク " + rank);
            assert.deepEqual([talk(w), w.calls.length, levels(w), diff(before, snapshot(w)), rankOf(w)], [[], 0, g.baseLevels, [], rank], "ランク " + rank);
        }
        for (const rank of g.minRank ? [...new Set([g.minRank, 10])] : [0, 5, 10]) {
            const w = world(); setRank(w, rank);
            assert.equal(pageOf(w), 0, "ランク " + rank);
            talk(w);
            assert.deepEqual([levels(w), selfSwitch(w, "A"), rankOf(w)], [g.ALL_T, true, rank], "ランク " + rank);
        }
    });

    eachGroup(`通信ランクのコマンドで 下限-1 → 下限 にすると出る。開くのは変数${RV} だけで、ほかのヒロインの変数では開かない`, g => {
        const { suite } = g, { world, talk, pageOf, levels, selfSwitch } = suite;
        const w = world({ rank: g.minRank - 1 }), api = w.ctx.ProjectRCommunicationRank, others = [101, 102, 103, 104].filter(v => v !== RV);
        for (const id of others) w.ctx.$gameVariables.setValue(id, 10);
        w.frames(3);
        assert.equal(pageOf(w), -1);
        assert.equal(api.raiseRankToMinimum({ characterKey: cfg.characterKey, minimumRank: g.minRank }).ok, true);
        w.frames(3);
        assert.deepEqual([rankOf(w), pageOf(w)], [g.minRank, 0]);
        talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [g.ALL_T, true]);
        const alone = world({ rank: g.minRank });
        assert.deepEqual([others.map(id => alone.ctx.$gameVariables.value(id)), pageOf(alone)], [[0, 0, 0], 0], "ほかのヒロインのランクは不要");
    }, g => g.minRank > 0);

    eachGroup("出現条件の独立: 入手の代わり(自分のセルフスイッチB)が OFF なら、ランクが足りて指輪があっても出ない。ほかの組・ほかのマップ・Hermes の切り替えや同じ番号のセルフスイッチでは開かない。自分のBだけで開き、ほかの組は開かない", g => {
        const { suite } = g, { world, talk, pageOf } = suite;
        const w = world({ standIn: false, rank: 10 }), ctx = w.ctx;
        assert.equal(ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
        const sameMap = [1, 2, 3, 4, 5, 6, 7, 8].flatMap(e => ["B", "C", "D"].map(ch => [MAP, e, ch])).filter(([, e, ch]) => !(e === g.reward && ch === "B"));
        const otherMaps = [12, 13, 14, 15, 16, 4].filter(m => m !== MAP).flatMap(m => [1, 3, 5, 7].map(e => [m, e, "B"]));
        for (const keyOf of [...sameMap, ...otherMaps, [MAP, g.reward, "A"].map(x => x)].filter(k => k[2] !== "A")) ctx.$gameSelfSwitches.setValue(keyOf, true);
        w.frames(3);
        const before = snapshot(w);
        assert.deepEqual([pageOf(w), talk(w), w.calls.length, diff(before, snapshot(w))], [-1, [], 0, []]);
        ctx.$gameSelfSwitches.setValue([MAP, g.reward, "B"], true); w.frames(3);
        assert.equal(pageOf(w), 0);
        const only = world({ standIn: true, rank: 10 });
        assert.deepEqual(G.map(o => o.suite.pageOf(only, o.reward)), G.map(o => (o === g ? 0 : -1)), "自分のBだけで、自分の報酬イベントだけが出る");
    });

    eachGroup("仮の入手の切り替え(偶数番): テストプレイ以外では何も変えない。テストプレイで変わるのは自分の報酬イベントのセルフスイッチB だけで、指輪は渡さず、ランクも変えない。別のマップへ写して実行しても同じ", g => {
        const { suite } = g, { world, talk, pageOf } = suite;
        const rank = g.minRank ? g.minRank - 1 : 0;
        const normal = world({ standIn: false, ring: false, rank }), kept = snapshot(normal);
        assert.deepEqual(talk(normal, { target: g.standIn }), ["開発用のイベントです。テストプレイでだけ使えます。"]);
        assert.deepEqual([pageOf(normal), diff(kept, snapshot(normal))], [-1, []]);
        const w = world({ standIn: false, ring: false, playtest: true, rank }), before = snapshot(w);
        talk(w, { target: g.standIn, choose: 2 });
        assert.deepEqual(diff(before, snapshot(w)), [], "やめる");
        assert.equal(talk(w, { target: g.standIn, choose: 0 }).pop(), TOGGLE.on);
        assert.deepEqual([diff(before, snapshot(w)), w.ctx.ProjectRCardDeck.hasPlayerRing(RING), w.calls.length, rankOf(w)], [[`${selfKey(g.reward, "B")}: - -> true`], false, 0, rank], "指輪もランクも変わらない");
        if (g.minRank) { assert.equal(pageOf(w), -1, "ランクが足りないままでは出ない"); setRank(w, g.minRank); }
        assert.deepEqual([pageOf(w), talk(w), w.calls.length, suite.selfSwitch(w, "A")], [0, [ownerNone], 0, false], "入手の代わりが ON でも、所持がなければ強化しない");
        assert.equal(talk(w, { target: g.standIn, choose: 1 }).pop(), TOGGLE.off);
        assert.equal(pageOf(w), -1);
        assert.deepEqual(suite.runStandInElsewhere(), [`${MAP},${g.reward},B`]);
    });

    eachGroup("指輪の所持: 持っていなければ(ほかの指輪を持っていても)案内だけ。仲間が持っていれば戻すよう案内し、戻せば受け取れる。どちらも強化を呼ばず、何も変えない", g => {
        const { suite } = g, { world, talk, levels, selfSwitch } = suite;
        const none = world({ ring: false });
        assert.equal(none.ctx.ProjectRCardDeck.assignRingToPlayer("hermes").ok, true);
        none.frames(2);
        const before = snapshot(none);
        assert.deepEqual(talk(none), [ownerNone]);
        assert.deepEqual([none.calls.length, levels(none), selfSwitch(none, "A"), diff(before, snapshot(none))], [0, g.baseLevels, false, []]);
        const ally = world(); giveToAlly(ally, RING); const held = snapshot(ally);
        assert.ok(String(ally.ctx.ProjectRCardDeck.getRingOwner(RING)).startsWith("actor:"));
        assert.deepEqual(talk(ally), [ownerAlly]);
        assert.deepEqual([ally.calls.length, diff(held, snapshot(ally))], [0, []]);
        giveBack(ally, RING); talk(ally);
        assert.deepEqual([calls(ally), levels(ally), selfSwitch(ally, "A")], [g.ALL_CALLS, g.ALL_T, true]);
        onlyFromLo(ally, g);
    });

    // ---------------------------------------------------------------- Lv2 の前提(Lv3 の組) ----------------------------------------------------------------
    eachGroup("Lv2 の前提: すべて Lv1 なら、場面の前で終わる。何も呼ばず、何も変えない(Lv1 から Lv3 へは上げない)。", g => {
        const { suite } = g, { world, talk, levels, selfSwitch } = suite;
        const w = world({ prereq: false }), before = snapshot(w);
        assert.deepEqual(levels(w), g.IDS.map(() => 1));
        assert.deepEqual(talk(w), [NO_SKILL]);
        assert.deepEqual([w.calls.length, levels(w), selfSwitch(w, "A"), diff(before, snapshot(w))], [0, g.IDS.map(() => 1), false, []]);
    }, g => g.target === 3);

    eachGroup("Lv2 の前提(混在): 一部だけ Lv2 の全通りで、Lv2 の技だけが Lv3 になり、Lv1 の技は Lv1 のまま。完了にしない。残りを Lv2 にしてから話すと、残りだけを上げて完了する。途中の状態がセーブ・ロードで残る", g => {
        const { suite, IDS, N } = g, { world, talk, levels, selfSwitch, pageOf, raisedText } = suite;
        for (let mask = 1; mask < 2 ** N - 1; mask++) {
            const start = IDS.map((_, i) => (mask & (1 << i) ? 2 : 1)), label = `Lv ${start.join("/")}`;
            const w = world({ prereq: false }); setLevels(w, g, start);
            assert.deepEqual(talk(w), [g.texts.scene, ...g.skills.map((s, i) => (start[i] === 2 ? raisedText(s[1]) : skipText(s[1]))), INCOMPLETE], label);
            assert.deepEqual(calls(w), IDS.filter((_, i) => start[i] === 2).map(id => `${g.short(id)}=1`), label);
            assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [start.map(n => (n === 2 ? 3 : 1)), false, 0], label);
            const from = w.calls.length;
            assert.deepEqual([talk(w).includes(INCOMPLETE), w.calls.length], [true, from], label + ": もう一度話しても Lv1 の技は呼ばない");
            load(w, save(w));
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [start.map(n => (n === 2 ? 3 : 1)), false], label + ": セーブ・ロード");
            IDS.forEach((id, i) => { if (start[i] === 1) setLevel(w, id, 2); });
            assert.deepEqual(talk(w), [g.texts.scene, ...g.skills.filter((_, i) => start[i] === 1).map(s => raisedText(s[1])), g.texts.final], label + ": 残り");
            assert.deepEqual(calls(w).slice(from), IDS.filter((_, i) => start[i] === 1).map(id => `${g.short(id)}=1`), label);
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [g.ALL_T, true], label);
            onlyFromLo(w, g);
        }
    }, g => g.target === 3);

    eachGroup("Lv2 の確認は呼ぶ直前: 前の台詞の間に次の技が Lv1 に戻ったら、呼ばずに飛ばす(完了にしない)", g => {
        const { suite, IDS, N } = g, { world, talk, levels, selfSwitch, raisedText } = suite;
        for (let k = 0; k < N; k++) {
            const w = world(); let fired = false;
            const cue = k === 0 ? g.texts.scene : raisedText(g.skills[k - 1][1]);
            const messages = talk(w, { hook: text => { if (!fired && text.includes(cue)) { fired = true; setLevel(w, IDS[k], 1); } } });
            assert.ok(messages.includes(skipText(g.skills[k][1])) && messages[messages.length - 1] === INCOMPLETE, `${k + 1}番目`);
            assert.deepEqual(calls(w), IDS.filter((_, i) => i !== k).map(id => `${g.short(id)}=1`));
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [IDS.map((_, i) => (i === k ? 1 : 3)), false]);
            onlyFromLo(w, g);
        }
    }, g => g.target === 3);

    // ---------------------------------------------------------------- 実行 ----------------------------------------------------------------
    eachGroup("初回の完了(切り替えイベントから操作): 表の順に目標レベルへ上げ、呼ぶ直前の 0109 は毎回 0。完了は最後の台詞が終わった後。変わるのは技のレベルと自分のセルフスイッチA・B だけ", g => {
        const { suite } = g, { world, talk, levels, selfSwitch, pageOf, raisedEntries } = suite;
        const w = world({ standIn: false, playtest: true });
        w.ctx.$gameVariables.setValue(VAR, 1);
        const before = snapshot(w);
        talk(w, { target: g.standIn, choose: 0 });
        let duringFinal = null;
        const messages = talk(w, { hook: text => { if (text.includes(g.texts.final)) duringFinal = selfSwitch(w, "A"); } });
        assert.deepEqual(messages, g.DONE_RUN);
        assert.deepEqual(calls(w), g.ALL_CALLS);
        assert.ok(w.calls.every(c => c.name === "RaiseSkillLevel" && c.before === 0), JSON.stringify(w.calls));
        onlyFromLo(w, g);
        assert.equal(duringFinal, false, "最後の台詞の間は、まだ完了にしない");
        assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), rankOf(w)], [g.ALL_T, true, 1, g.minRank]);
        assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(g.IDS, before), `${selfKey(g.reward, "A")}: - -> true`, `${selfKey(g.reward, "B")}: - -> true`].sort());
    });

    eachGroup(`繰り返し: 完了後は何度話しかけても完了後の台詞だけで、強化を呼ばず、何も変えない。入手の代わりを OFF にし、変数${RV} を直接下げても完了は残る`, g => {
        const { suite } = g, { world, talk, pageOf } = suite;
        const w = world(); talk(w);
        const after = snapshot(w);
        for (let i = 0; i < 3; i++) assert.deepEqual(talk(w), [g.texts.done]);
        assert.deepEqual([w.calls.length, diff(after, snapshot(w))], [g.N, []]);
        w.ctx.$gameSelfSwitches.setValue([MAP, g.reward, "B"], false); setRank(w, 0);
        assert.deepEqual([pageOf(w), talk(w), w.calls.length], [1, [g.texts.done], g.N]);
    });

    eachGroup("セーブとロード: ランク・入手の代わり・レベル・完了の記録が保存される。強化の前のセーブを読むと、未完了に戻って、もう一度できる(ランク不足のセーブは、読んでも出ないまま)", g => {
        const { suite } = g, { world, talk, levels, selfSwitch, pageOf } = suite;
        const w = world(), early = save(w);
        talk(w);
        const done = save(w), after = snapshot(w);
        setRank(w, 0);
        load(w, done);
        assert.deepEqual([rankOf(w), levels(w), selfSwitch(w, "A"), selfSwitch(w, "B"), pageOf(w), w.ctx.ProjectRCardDeck.hasPlayerRing(RING)], [g.minRank, g.ALL_T, true, true, 1, true]);
        assert.deepEqual([talk(w), w.calls.length], [[g.texts.done], g.N]);
        assert.deepEqual(diff(after, snapshot(w)), []);
        load(w, early);
        assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w)], [g.baseLevels, false, 0]);
        talk(w);
        assert.deepEqual([levels(w), selfSwitch(w, "A"), calls(w).slice(g.N)], [g.ALL_T, true, g.ALL_CALLS]);
        onlyFromLo(w, g);
        if (g.minRank) {
            const low = world({ rank: g.minRank - 1 }), lowSave = save(low);
            setRank(low, g.minRank); assert.equal(pageOf(low), 0);
            load(low, lowSave);
            assert.deepEqual([rankOf(low), pageOf(low), talk(low)], [g.minRank - 1, -1, []]);
        }
    });

    eachGroup("途中の失敗(指輪が仲間へ。-6): どの技で失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", g => {
        for (let k = 0; k < g.N; k++) g.suite.partialFailure("ally", k, g.texts);
    });
    eachGroup("途中の失敗(戦闘中。-4): どの技で失敗しても、そこで止まり、済んだ分を残して(セーブ・ロードをはさんで)、後でやり直せる", g => {
        for (let k = 0; k < g.N; k++) g.suite.partialFailure("battle", k, g.texts);
    });

    eachGroup("結果 1 と目標レベルの両方が必要(全部の技の位置): 結果だけ 1・結果 2・何もしない(前の 1 が残っていても)・失敗の値は、どれも中断して完了にしない。その後のやり直しで完了する", g => {
        const { suite, IDS, N } = g, { world, talk, levels, selfSwitch } = suite;
        const fakes = [
            ["結果は 1 だがレベルが上がらない", w => w.ctx.$gameVariables.setValue(VAR, 1), name => `${name}のレベルを確認できないので、ここで終わります。`, 1],
            ["結果が 2(レベルは上がらない)", w => w.ctx.$gameVariables.setValue(VAR, 2), failText, 2],
            ["コマンドが何もしない", () => {}, failText, 0],
            ["結果が -9", w => w.ctx.$gameVariables.setValue(VAR, -9), failText, -9]];
        for (let k = 0; k < N; k++) for (const [label, effect, expected, after] of fakes) {
            const w = world(), tag = `${g.skills[k][1]}: ${label}`;
            w.ctx.$gameVariables.setValue(VAR, 1);
            w.fake = (name, args) => { if (args.skillId !== IDS[k]) return false; effect(w); return true; };
            const messages = talk(w);
            assert.deepEqual(w.calls.map(c => [c.skillId, c.before, c.after]), IDS.slice(0, k + 1).map((id, i) => [id, 0, i < k ? 1 : after]), tag);
            assert.ok(messages[messages.length - 1].includes(expected(g.skills[k][1])), tag + " " + messages[messages.length - 1]);
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [IDS.map((_, i) => (i < k ? g.target : g.lo)), false], tag);
            w.fake = null; talk(w);
            assert.deepEqual([levels(w), selfSwitch(w, "A")], [g.ALL_T, true], tag + " の後のやり直し");
        }
    });

    eachGroup("最後の台詞が終わる前に打ち切られた場合: 全技が上がっていても完了にしない。もう一度話すと、強化は呼ばず、最後の台詞の後で完了する", g => {
        const { suite } = g, { world, talk, levels, selfSwitch, pageOf } = suite;
        const w = world();
        talk(w, { abortOn: g.texts.final });
        assert.deepEqual([levels(w), selfSwitch(w, "A"), pageOf(w), w.calls.length], [g.ALL_T, false, 0, g.N]);
        assert.deepEqual([talk(w), w.calls.length, selfSwitch(w, "A"), pageOf(w)], [[g.texts.scene, g.texts.final], g.N, true, 1]);
    });

    eachGroup("すでに目標以上の技: 呼ばず、下げない。全技が目標以上なら、強化を呼ばずに場面と最後の台詞の後で完了する。(Lv3 の組は、Lv3 と Lv1 の混在でも Lv1 は呼ばない)", g => {
        const { suite, IDS, N } = g, { world, talk, levels, selfSwitch } = suite;
        const some = world(); setLevel(some, IDS[0], 3);
        talk(some);
        assert.deepEqual([calls(some), levels(some), selfSwitch(some, "A")], [IDS.slice(1).map(id => `${g.short(id)}=1`), IDS.map((_, i) => (i === 0 ? 3 : g.target)), true]);
        const all = world(); setLevels(all, g, g.ALL_T);
        assert.deepEqual([talk(all), all.calls.length, levels(all), selfSwitch(all, "A")], [[g.texts.scene, g.texts.final], 0, g.ALL_T, true]);
        const above = world(); setLevels(above, g, IDS.map(() => 3));
        assert.deepEqual([talk(above), above.calls.length, levels(above), selfSwitch(above, "A")], [[g.texts.scene, g.texts.final], 0, IDS.map(() => 3), true], "目標より上のレベルは下げない");
        if (g.target === 3) {
            const mixed = world({ prereq: false }), start = IDS.map((_, i) => (i === 0 ? 3 : 1)); setLevels(mixed, g, start);
            assert.deepEqual([talk(mixed).pop(), mixed.calls.length, levels(mixed), selfSwitch(mixed, "A")], [INCOMPLETE, 0, start, false]);
        }
        assert.ok(N >= 2);
    });

    const otherCount = 25 - G[0].N;
    eachGroup("ほかの技とほかのデータ: レベルや所持がまちまちな状態(同じ指輪のもう一方の技のまとまり、ほかの指輪の技も含む)でも、対象の技と完了の記録のほかは何も変わらない", g => {
        const { suite, IDS } = g, { world, talk, raisedEntries } = suite;
        const w = world(), d = w.ctx.ProjectRCardDeck, all = skillIds(w);
        const rest = all.filter(id => !IDS.includes(id));
        assert.deepEqual([all.length, rest.length], [25, 25 - g.N]);
        assert.ok(ALL_SKILLS.filter(s => !IDS.includes(s[0])).every(([id]) => rest.includes(id)));
        rest.forEach((id, i) => setLevel(w, id, (i % 3) + 1));
        for (const id of rest.filter((_, i) => i % 4 === 0)) assert.equal(d.setCardOwned(id, true).ok, true, id);
        for (const ring of ALL_RINGS.filter(r => r !== RING)) assert.equal(d.assignRingToPlayer(ring).ok, true, ring);
        for (const [id, value] of [[108, 4], [110, 5], ...[101, 102, 103, 104].filter(v => v !== RV).map(v => [v, 4])]) w.ctx.$gameVariables.setValue(id, value);
        w.ctx.$gameSwitches.setValue(3, true); w.ctx.$gameParty.gainGold(500); w.frames(3);
        const before = snapshot(w), levelsBefore = rest.map(id => level(w, id));
        talk(w);
        assert.deepEqual(rest.map(id => level(w, id)), levelsBefore, `ほかの${rest.length}技のレベル`);
        assert.deepEqual(diff(before, snapshot(w)), [...raisedEntries(IDS, before), `${selfKey(g.reward, "A")}: - -> true`, `var.${VAR}: - -> 1`].sort());
    });
    assert.ok(otherCount > 0);

    eachGroup("誤った技IDで実行した場合: 存在しない・大文字違い・空は -2 で何も上げない。別の指輪の技は -6。同じ指輪の別の技を呼ぶ誤りは対象の確認で中断するが、その技は上がってしまうので、台本の検査で止める", g => {
        const { suite, IDS } = g, { world, talk, levels, selfSwitch } = suite;
        const editCall = to => event => { event.pages[0].list.find(c => c.code === 357).parameters[3].skillId = to; };
        const upper = IDS[0].replace(/(^|_)([a-z])/g, (m, a, b) => a + b.toUpperCase());
        for (const wrong of [IDS[0] + "x", upper, ""]) {
            const w = world({ edit: editCall(wrong) }), all = skillIds(w), before = all.map(id => level(w, id));
            const messages = talk(w);
            assert.deepEqual(w.calls.map(c => c.after), [-2], `"${wrong}"`);
            assert.deepEqual(all.map(id => level(w, id)), before, `"${wrong}" は何も上げない`);
            assert.ok(!selfSwitch(w, "A") && messages[messages.length - 1].includes(`${g.skills[0][1]}を強化できない`), `"${wrong}"`);
        }
        const foreign = world({ edit: editCall("hermes_sweep") });
        talk(foreign);
        assert.deepEqual([foreign.calls.map(c => c.after), levels(foreign), level(foreign, "hermes_sweep"), selfSwitch(foreign, "A")], [[-6], g.baseLevels, 1, false]);
        const other = g.otherSkill, w = world({ edit: editCall(other) });
        talk(w);
        assert.deepEqual([calls(w), levels(w), selfSwitch(w, "A")], [[`${g.short(other)}=1`], g.baseLevels, false], "対象の技のレベル確認で中断する");
        assert.deepEqual([w.calls[0].levelBefore, level(w, other)], [1, g.target], "コマンドは Lv2 を先に必須にしないので、誤った呼び出し先は目標レベルまで上がってしまう");
        const mutated = clone(MAP_FILE.events[g.reward]); editCall(other)(mutated);
        assert.ok(checkScript(g, mutated.pages[0].list).length > 0, "台本の検査は見つける");
    });

    // ---------------------------------------------------------------- ほかの組との関係 ----------------------------------------------------------------
    eachGroup("Lv2 の組からの流れ: Lv2 の組(同じ技のまとまり)の前に Lv3 の組は進まない。Lv2 の組の完了は Lv3 の組の完了にならず、0109 に残った成功の値も成功にしない。その後で Lv3 の組が Lv3 にする。Lv2 の組を飛ばして技だけ Lv2 にした場合も、Lv3 の組は完了するが Lv2 の組は完了にならない", g => {
        const { suite } = g, { world, talk, levels, selfSwitch, pageOf } = suite, partner = G[g.n - 3], ps = partner.suite;
        const w = world({ prereq: false, rank: g.minRank });
        w.ctx.$gameSelfSwitches.setValue([MAP, partner.reward, "B"], true); w.frames(2);
        assert.deepEqual([talk(w), w.calls.length, levels(w)], [[NO_SKILL], 0, g.IDS.map(() => 1)]);
        ps.talk(w);
        assert.deepEqual([levels(w), ps.selfSwitch(w, "A"), selfSwitch(w, "A"), pageOf(w)], [g.IDS.map(() => 2), true, false, 0]);
        assert.equal(w.ctx.$gameVariables.value(VAR), 1, "0109 には Lv2 の組の成功の値が残っている");
        w.fake = () => true;
        assert.ok(talk(w).pop().includes(failText(g.skills[0][1])), "残っていた 1 を成功と読まない");
        assert.deepEqual([levels(w), selfSwitch(w, "A")], [g.IDS.map(() => 2), false]);
        w.fake = null;
        const from = w.calls.length;
        assert.deepEqual(talk(w), g.DONE_RUN);
        onlyFromLo(w, g, from);
        assert.deepEqual([levels(w), selfSwitch(w, "A"), ps.selfSwitch(w, "A")], [g.ALL_T, true, true]);
        assert.deepEqual([talk(w), ps.talk(w)], [[g.texts.done], [partner.texts.done]], "完了後の台詞もそれぞれ");
        const skipped = world({ rank: g.minRank });
        assert.deepEqual([ps.pageOf(skipped), ps.selfSwitch(skipped, "A")], [-1, false]);
        talk(skipped);
        assert.deepEqual([skipped.calls.length, levels(skipped), selfSwitch(skipped, "A"), ps.selfSwitch(skipped, "A")], [g.N, g.ALL_T, true, false]);
    }, g => g.target === 3);

    test(`${CAP} 独立: ${CAP}-1〜4 の完了の記録は別々。1つを完了しても、ほかは完了にならず、ほかの組の技は変わらない。順番を替えても、セーブ・ロードをはさんでも同じ。使うセルフスイッチは各組の A・B だけ。Lv2 の組を通らなければ、Lv3 の組は何もしない`, () => {
        const flagsOf = w => G.map(g => g.suite.selfSwitch(w, "A") === true);
        for (const order of [[0, 1, 2, 3], [1, 0, 3, 2], [0, 2, 1, 3], [1, 3, 0, 2]]) {           // Lv3 の組は、同じ技のまとまりの Lv2 の組の後(3 は 1 の後、4 は 2 の後)
            const w = G[3].suite.world({ prereq: false, rank: 10 });
            for (const g of G) w.ctx.$gameSelfSwitches.setValue([MAP, g.reward, "B"], true);
            w.frames(2);
            const done = new Set();
            for (const i of order) {
                const g = G[i];
                setRank(w, g.minRank);
                g.suite.talk(w); done.add(i);
                assert.deepEqual(flagsOf(w), G.map((_, j) => done.has(j)), `${order.join("→")}: ${g.name} の後`);
                const expectedLevels = id => { const owners = G.filter((o, j) => done.has(j) && o.IDS.includes(id)); return owners.length ? Math.max(...owners.map(o => o.target)) : 1; };
                assert.deepEqual(ALL_SKILLS.map(([id]) => level(w, id)), ALL_SKILLS.map(([id]) => expectedLevels(id)), `${order.join("→")}: ${g.name} の後の技のレベル`);
                load(w, save(w));
                assert.deepEqual(flagsOf(w), G.map((_, j) => done.has(j)), `${order.join("→")}: ${g.name} のセーブ・ロードの後も別々`);
            }
            assert.deepEqual(G.map(g => g.suite.talk(w)), G.map(g => [g.texts.done]), "完了後の台詞もそれぞれ");
            assert.deepEqual(Object.keys(w.ctx.$gameSelfSwitches._data).sort(), G.flatMap(g => ["A", "B"].map(ch => `${MAP},${g.reward},${ch}`)).sort(), "使うセルフスイッチは各組の A・B だけ");
            assert.deepEqual(ALL_SKILLS.map(([id]) => level(w, id)), ALL_SKILLS.map(() => 3));
        }
        const w = G[3].suite.world({ prereq: false, rank: 10 });
        for (const g of G) w.ctx.$gameSelfSwitches.setValue([MAP, g.reward, "B"], true);
        w.frames(2);
        assert.deepEqual([G[2].suite.talk(w), G[3].suite.talk(w)], [[NO_SKILL], [NO_SKILL]]);
        assert.deepEqual(flagsOf(w), [false, false, false, false]);
        assert.deepEqual(ALL_SKILLS.map(([id]) => level(w, id)), ALL_SKILLS.map(() => 1), "Lv2 の組を通らなければ、どの技も上がらない");
    });

    console.log(`passed ${passed}`);
};
