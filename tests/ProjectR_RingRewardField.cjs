"use strict";
// Stage 5-B4(Janus・Themis・Athena): 報酬イベントで上げたレベルが、実際のフィールド戦闘の効果に反映されることの確認(共通)。テスト専用で、ゲームには含まれない。
//   使い方: require("./ProjectR_RingRewardField.cjs")(設定, 技ごとの確認)。設定は ProjectR_<指輪>RewardConfig.cjs、技ごとの確認は ProjectR_<指輪>RewardField.test.cjs の中。
//   流れ: 開発用マップの報酬イベント(4組)を実際に実行して、保存データ(JsonEx)にする → 新しい世界へ読み込み → 実マップ(Map004)の戦闘で、5技の効果を測る。
//   段階: 1 = 報酬の前(Lv1)/ 2 = 1・2組目の後(Lv2)/ 3 = 3・4組目の後(Lv3)。技のレベルは setCardLevel では上げず、イベントだけで上げる。
//   測る値は、既存の技のテスト(ProjectR_Janus.* / Themis.* / Athena.*)と同じ方法(基礎ダメージ W = 100・乱数固定)。各技の数値の詳細は、それらのテストが Lv1〜3 で確かめている。
//   既存の動作と数値表の食い違いは、ここでは直さず、見つかったらテスト内に記録する(戦闘バランスは変えない)。
const assert = require("node:assert/strict");
const fx = require("./ProjectR_HermesB1Fixture.cjs");
const F = require("./ProjectR_HermesRewardFixture.cjs");
const { buildWorld, plain, attachHpBars, placePolar, center, parkOthers, aimDegree, lost, resetHp, ENEMIES, HP } = fx;
const { level, save } = F;

const FC = w => w.ctx.ProjectRFieldCombat, RL = w => w.ctx.ProjectRRingLoadout, D = w => w.ctx.ProjectRCardDeck;
const frames = (w, n) => { for (let i = 0; i < n; i++) w.frames(1); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""} ${a} vs ${b}`);
const SLOT_OF = { lmb: "attack", shift: "mobility", e: "special", x: "card1", c: "card2" };
const KEY = { shift: ["ShiftLeft", 16, { shiftKey: true }], e: ["KeyE", 69], x: ["KeyX", 88], c: ["KeyC", 67] };
const UPKEY = { shift: ["ShiftLeft", 16], e: ["KeyE", 69], x: ["KeyX", 88], c: ["KeyC", 67] };
const W = 100;
const use = (w, slot) => plain(FC(w).useAbility(SLOT_OF[slot]));
const down = (w, slot) => { if (slot === "lmb") { w.ctx.TouchInput._mousePressed = true; w.attackClick(); } else w.keyDown(...KEY[slot]); };
const up = (w, slot) => { if (slot === "lmb") w.ctx.TouchInput._mousePressed = false; else w.keyUp(...UPKEY[slot]); };
const press = (w, slot = "lmb", hold = 3) => { down(w, slot); frames(w, hold); up(w, slot); frames(w, 1); };
const last = w => plain(FC(w).getLastResult());
const ev = (w, id) => w.ctx.$gameMap.event(id);
const speed = (w, id) => w.ctx.ProjectRCardModifiers.characterSpeedFactor(ev(w, id));
const mouseAtEnemy = (w, id) => {
    const m = w.ctx.$gameMap, p = w.ctx.ProjectR.CombatOcclusion.eventPolygon(ev(w, id));
    const px = p.reduce((s, q) => s + q.x, 0) / p.length, py = p.reduce((s, q) => s + q.y, 0) / p.length;
    w.mouse((px - m.displayX()) * m.tileWidth(), (py - m.displayY()) * m.tileHeight());
};
const target = (w, id, dist, deg) => { placePolar(w, id, dist, deg); mouseAtEnemy(w, id); };
const enemyHit = (w, eventId, value = "-50") => { const i = new w.ctx.Game_Interpreter(); i._eventId = eventId; w.ctx.PluginManager.callCommand(i, "Hendrix_Action_Engine", "UpdateEventHp", { eventId: "player", value, exceedMaxHealth: "false" }); frames(w, 2); };
const hit = (w, id, scale, tol = 1, msg = "") => near(lost(w, id), Math.round(W * scale), tol, msg);

function runRingRewardField(cfg, probes) {
    const ALL = [...cfg.setA, ...cfg.setB].map(s => s[0]);
    const G = cfg.groupList.map(g => ({ ...g, suite: F({ reward: g.reward, standIn: g.standIn, skills: g.skills, target: g.target, ringId: cfg.ring, mapId: cfg.mapId, rankGate: g.minRank ? { variableId: cfg.rankVar, min: g.minRank } : null, storyGate: false }) }));
    const { VAR } = F;
    let passed = 0;
    function test(name, fn) { const t0 = Date.now(); fn(); console.log(`ok ${++passed} - ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }
    assert.deepEqual(Object.keys(probes.slots).map(s => probes.slots[s]).sort(), ALL.slice().sort(), "5技すべてを確かめる");

    // 段階ごとの保存データ(報酬イベントを実際に実行して作る)
    function stageSave(stage) {
        const w = G[0].suite.world({ prereq: false });
        w.ctx.$gameVariables.setValue(cfg.rankVar, 10);
        for (const g of G) w.ctx.$gameSelfSwitches.setValue([cfg.mapId, g.reward, "B"], true);
        w.frames(3);
        const run = gs => gs.forEach(g => { g.suite.talk(w); assert.equal(g.suite.selfSwitch(w, "A"), true, `${g.name} は完了する`); });
        if (stage >= 2) run([G[0], G[1]]);
        if (stage >= 3) run([G[2], G[3]]);
        assert.deepEqual(ALL.map(id => level(w, id)), ALL.map(() => stage), `段階 ${stage} の技のレベル`);
        assert.equal(w.ctx.$gameVariables.value(VAR), stage === 1 ? 0 : 1);
        return save(w);
    }
    const saves = {};
    const arena = (stage, slots) => {
        const w = buildWorld(); assert.deepEqual(w.failures, [], "全pluginが本番順で読み込める");
        // 実マップへ移った後(移ると新しい世界になる)、報酬イベントを実行した世界の保存データのうち、指輪・カードの所持とレベル(Core の保存データ)だけを戻す
        w.enterMap(4, 12, 25); w.frames(3); w.mouse(700, 300);
        const saved = w.ctx.JsonEx.parse(saves[stage]);
        w.ctx.$gameSystem._projectRCardDeckData = saved.system._projectRCardDeckData;
        assert.deepEqual(ALL.map(id => level(w, id)), ALL.map(() => stage), "戻した保存データの技のレベル");
        FC(w).setLoadoutSource("auto");
        assert.equal(D(w).hasPlayerRing(cfg.ring), true, "指輪は保存データから来る");
        assert.equal(RL(w).equipRing(cfg.ring).ok, true);
        for (const id of ALL) assert.equal(D(w).setCardOwned(id, true).ok, true, id);          // 所持にするだけ。レベルは変えない
        assert.deepEqual(ALL.map(id => level(w, id)), ALL.map(() => stage), "所持にしても技のレベルは変わらない");
        for (const [slot, id] of Object.entries(slots)) assert.equal(RL(w).setSkill(slot, id).ok, true, slot + "=" + id);
        attachHpBars(w, ENEMIES, HP); w.run("Math.random = () => 0.999;");
        const b = FC(w).begin(); assert.equal(b.ok, true, JSON.stringify(b)); frames(w, 2); FC(w).setPerception({ enabled: false }); parkOthers(w, []);
        return w;
    };

    for (const stage of [1, 2, 3]) {
        test(`${cfg.cap} Lv${stage}${stage === 1 ? "(報酬の前)" : stage === 2 ? "(1・2組目の報酬の後)" : "(3・4組目の報酬の後)"}: 5技の効果の数値が保存データのレベルから読まれ、実際のフィールド戦闘の結果が数値表のとおり`, () => {
            saves[stage] = stageSave(stage);
            for (const [slot, id] of Object.entries(probes.slots)) {
                const w = arena(stage, { [slot]: id });
                const balance = w.ctx.ProjectRCardBalance, exp = plain(balance.effects(id, stage));
                if (stage > 1) for (const [k, v] of Object.entries(cfg.values[id][stage])) near(exp[k], v, 1e-9, `${id} 数値表 Lv${stage} ${k}`);
                const got = plain(probes.api(w).effectsOf(id));
                for (const [k, v] of Object.entries(exp)) near(got[k], v, 1e-9, `${id} のプラグインが読む値 ${k}`);
                try { probes[id](w, exp); } catch (e) { console.error(`★失敗した技: ${id} Lv${stage}`); throw e; }
                FC(w).end("test");
            }
        });
    }
    test(`${cfg.cap} 段階の差: Lv1 → Lv2 → Lv3 で、技ごとに少なくとも1つの効果の値が変わる(同じ値のままレベルだけ上がっていない)`, () => {
        const w = buildWorld(); w.enterMap(4, 12, 25); w.frames(3);
        for (const id of ALL) {
            const e = n => plain(w.ctx.ProjectRCardBalance.effects(id, n)), a = JSON.stringify(e(1)), b = JSON.stringify(e(2)), c = JSON.stringify(e(3));
            assert.ok(a !== b && b !== c, id + ": " + [a, b, c].join(" / "));
        }
    });
    console.log(`passed ${passed}`);
}

runRingRewardField.helpers = { FC, RL, D, frames, near, use, down, up, press, last, ev, speed, mouseAtEnemy, target, enemyHit, hit, plain, placePolar, aimDegree, resetHp, lost, W };
module.exports = runRingRewardField;
