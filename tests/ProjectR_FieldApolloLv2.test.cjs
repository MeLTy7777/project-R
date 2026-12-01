"use strict";
// Stage 5-B4-4a: Apollo-1 の3技(黄金の矢・エロスの矢・疫病の矢)の Lv2 の効果が、フィールド戦闘で実際に効くかを、同じ条件の Lv1 と比べる。
// 実エンジン(実Map004 + 全plugin)。指輪ロードアウトの枠に入れ、本物のキー(E / X / C)で使う。乱数は固定し、ダメージのばらつきは中央値にする。戦闘のコードとバランスの値は変えない。
// 敵は動かさない。味方への回復(エロスの矢)・敵の AI が動いている状態・強敵やボス・実機(MZ)の見た目と操作感は扱わない。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./ProjectR_HermesB1Fixture.cjs");
const { buildWorld, plain, attachHpBars, placePolar, parkOthers, aimDegree, lost, resetHp, ENEMIES, HP } = fx;

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }

const VOLLEY = "apollo_golden_volley", EROS = "apollo_eros_arrow", PLAGUE = "apollo_plague_rain";
const TARGETS = [VOLLEY, EROS, PLAGUE];
const SLOTS = { e: VOLLEY, x: EROS, c: PLAGUE };
const KEYS = { [VOLLEY]: ["KeyE", 69], [EROS]: ["KeyX", 88], [PLAGUE]: ["KeyC", 67] };
const balance = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../data/ProjectR_CardBalance.json"), "utf8")).cards;

const FC = w => w.ctx.ProjectRFieldCombat, D = w => w.ctx.ProjectRCardDeck;
const GV = w => w.ctx.ProjectRApolloGoldenVolley, EA = w => w.ctx.ProjectRApolloErosArrow, PR = w => w.ctx.ProjectRApolloPlagueRain;
const savedLevels = w => Object.fromEntries(Array.from(w.ctx.ProjectRRingRewards.validSkillIds()).map(id => [id, (D(w).getPersistentData().cardOwnership[id] || {}).level || 1]));
const levelsWith = (...two) => Object.fromEntries(TARGETS.map(id => [id, two.includes(id) ? 2 : 1]));
const LV1 = levelsWith();

function world(levels) {
    const w = buildWorld();
    assert.deepEqual(w.failures, [], "全pluginが本番順で読み込める");
    w.enterMap(4, 12, 25);                                                                     // 22〜27行目は横に広い通路(21行目と28行目に壁がある)
    w.frames(3);
    w.ctx.Graphics._canvas = { offsetLeft: 0, offsetTop: 0 }; w.ctx.Graphics._realScale = 1;      // 画面(canvas)がないので、マウスの座標の変換に要る値だけを置く
    w.mouse(700, 300);
    FC(w).setLoadoutSource("auto");
    assert.equal(D(w).assignRingToPlayer("apollo").ok, true);
    for (const [id, lv] of Object.entries(levels)) assert.equal(D(w).setCardLevel(id, lv).ok, true, id);
    assert.equal(w.ctx.ProjectRRingLoadout.equipRing("apollo").ok, true);
    for (const [slot, id] of Object.entries(SLOTS)) assert.equal(w.ctx.ProjectRRingLoadout.setSkill(slot, id).ok, true, slot + "=" + id);
    attachHpBars(w, ENEMIES, HP);
    w.run("Math.random = () => 0.999; Game_Action.prototype.applyVariance = function(damage) { return damage; };");
    const begun = FC(w).begin(); assert.equal(begun.ok, true, JSON.stringify(begun));
    w.frames(2);
    return w;
}
// 敵を [距離, 向き(0=上・時計回り)] に置いて、照準を aim 度へ向け、HP を戻す。ほかの敵は遠くへ。
function arrange(w, spots, aim) {
    parkOthers(w, Object.keys(spots).map(Number));
    for (const [id, [r, degree]] of Object.entries(spots)) placePolar(w, Number(id), r, degree);
    aimDegree(w, aim, aim === 0 ? 6 : 4);
    resetHp(w);
}
// 本物のキーで指輪の技を使う。使えたことは、フィールド戦闘の直近の結果で確かめる。
function press(w, id) {
    const [code, keyCode] = KEYS[id];
    w.keyDown(code, keyCode); w.frames(1); w.keyUp(code, keyCode);
    const result = plain(FC(w).getLastResult());
    assert.deepEqual([result.ok, result.skillId], [true, id], `${code}: ${JSON.stringify(result)}`);
}
const lostOf = (w, ids) => ids.map(id => lost(w, id));
const timeline = (w, ids, frames, marks, each = null) => { const rows = {}; for (let f = 1; f <= frames; f++) { w.frames(1); if (each) each(f); if (marks.includes(f)) rows[f] = lostOf(w, ids); } return rows; };
const cooldown = (w, id) => Math.round((plain(FC(w).getCooldowns())[id] || 0) * 10) / 10;

// ---------------------------------------------------------------- 技ごとの場面(結果を値にまとめて返す。Lv の違いの比較と「ほかの技が変わらない」確認の両方で使う) ----------------------------------------------------------------
const SCENARIOS = {
    // 黄金の矢: 右(90度)に撃つ。Lv1 の扇(±15度)より外の ±30度に敵を置く。別に、中央の矢の線から横にずれた敵を1体ずつ撃つ
    [VOLLEY](w, again) {
        arrange(w, { 3: [4.5, 60], 4: [4.5, 90], 5: [4.5, 120] }, 90);
        press(w, VOLLEY);
        const arrows = plain(GV(w).getActiveArrows()).map(a => [Math.round(a.degree), a.thick === true]).sort((a, b) => a[0] - b[0]);
        const rows = timeline(w, [3, 4, 5], 420, [40, 220, 360, 420]);
        const hit = plain(GV(w).getLastResult()).hits.map(h => [h.eventId, h.thick === true, h.damage]).sort((a, b) => a[0] - b[0]);
        const width = [0.3, 0.5, 0.7, 0.8, 1.0].map(offset => {
            const x = again();
            arrange(x, { 4: [Math.hypot(offset, 8), 90 + Math.atan2(offset, 8) * 180 / Math.PI] }, 90);
            press(x, VOLLEY); x.frames(40);
            return [offset, lost(x, 4)];
        });
        return { cooldown: cooldown(w, VOLLEY), arrows, rows, hit, slipsLeft: GV(w).getActiveSlips().length, width };
    },
    // エロスの矢: 上(0度)に撃つ。左右80度にも敵を置く(追尾3マスでは届かない離れ方)
    [EROS](w) {
        arrange(w, { 3: [8, 280], 4: [8, 0], 5: [8, 80] }, 0);
        press(w, EROS);
        let afterHit = null;
        const rows = timeline(w, [3, 4, 5], 240, [60, 120, 240], f => { if (f === 90) afterHit = cooldown(w, EROS); });
        const emitted = plain(EA(w).getEmissionLog());
        return { cooldown: afterHit, rows, emitted: emitted.length, directions: [...new Set(emitted.map(e => Math.round(e.degree)))].sort((a, b) => a - b), hits: plain(EA(w).getHitLog()).length, left: EA(w).getActiveArrows().length };
    },
    // 疫病の矢: 狙った敵(4番。直撃する)・同じサークル内の敵(5番)・離れた敵(6番)
    [PLAGUE](w) {
        arrange(w, { 4: [6, 0], 5: [6.8, 20], 6: [12, 90] }, 0);
        press(w, PLAGUE);
        let maxRats = 0, firstRat = null, lastRat = null, cd = null, previous = 0;
        const damage = [];
        const rows = timeline(w, [4, 5, 6], 480, [30, 90, 330, 480], f => {
            const n = PR(w).getRats().length; maxRats = Math.max(maxRats, n);
            if (n > 0) { if (firstRat === null) firstRat = f; lastRat = f; }
            const total = lost(w, 4); if (total !== previous) { damage.push(total - previous); previous = total; }
            if (f === 90) cd = cooldown(w, PLAGUE);
        });
        return { cooldown: cd, rows, maxRats, ratFrames: firstRat === null ? 0 : lastRat - firstRat + 1, ratsLeft: PR(w).getRats().length, damage, circlesLeft: PR(w).getCircles().length };
    }
};
function run(id, levels) {
    const w = world(levels), before = savedLevels(w);
    const result = SCENARIOS[id](w, () => world(levels));
    assert.deepEqual(savedLevels(w), before, id + ": 戦闘で使っても、保存レベルは25技とも変わらない");
    return plain(result);
}
const cache = new Map();
const result = (id, levels) => { const key = id + JSON.stringify(levels); if (!cache.has(key)) cache.set(key, run(id, levels)); return cache.get(key); };
const pair = id => [result(id, LV1), result(id, levelsWith(id))];                       // [Lv1, その技だけ Lv2]

// ---------------------------------------------------------------- テスト ----------------------------------------------------------------
test("定義: 3技はフィールド戦闘の指輪の枠に入り、Lv2 で足される・変わる値はバランス表のとおり", () => {
    assert.deepEqual(TARGETS.map(id => balance[id].levels["2"]), [
        { projectileCount: 5, thickWidthTiles: 0.9, splitTotal: 100 },
        { directionCount: 3, directionSpacingDegrees: 80, arrowsPerDirection: 7 },
        { ratCount: 3, ratDamage: 50, ratAttackSeconds: 1, ratSpeed: 4, ratReach: 1 }]);
    const w = world(levelsWith(...TARGETS));
    assert.deepEqual(TARGETS.map(id => savedLevels(w)[id]), [2, 2, 2]);
});

test("黄金の矢: 矢は Lv1 が3本・Lv2 が5本(15度間隔)で、Lv2 は中央の1本だけが太い。±30度の敵に当たるのは Lv2 だけ。1本50ダメージは同じ", () => {
    const [one, two] = pair(VOLLEY);
    assert.deepEqual(one.arrows, [[75, false], [90, false], [105, false]]);
    assert.deepEqual(two.arrows, [[60, false], [75, false], [90, true], [105, false], [120, false]]);
    assert.deepEqual(one.hit, [[4, false, 50]]);
    assert.deepEqual(two.hit, [[3, false, 50], [4, true, 50], [5, false, 50]]);
    assert.deepEqual(one.cooldown, two.cooldown);
});

test("黄金の矢: Lv2 だけ、中央の太い矢が当たった敵に、約5秒で合計100の継続ダメージ。横の矢が当たった敵には付かない。当たる横幅も広がる(距離8で、横ずれ 0.7〜0.8 マスは Lv2 だけ)", () => {
    const [one, two] = pair(VOLLEY);
    assert.deepEqual(Object.values(one.rows), [[0, 50, 0], [0, 50, 0], [0, 50, 0], [0, 50, 0]], "Lv1: 継続ダメージなし");
    assert.deepEqual(two.rows["40"], [50, 50, 50]);
    assert.ok(two.rows["220"][1] > 50 && two.rows["220"][1] < 150, "途中は少しずつ: " + two.rows["220"]);
    assert.deepEqual([two.rows["360"], two.rows["420"], two.slipsLeft], [[50, 150, 50], [50, 150, 50], 0], "合計100で終わる。横の2体は50のまま");
    assert.deepEqual(one.width, [[0.3, 50], [0.5, 50], [0.7, 0], [0.8, 0], [1, 0]]);
    assert.deepEqual(two.width, [[0.3, 50], [0.5, 50], [0.7, 50], [0.8, 50], [1, 0]]);
});

test("エロスの矢: Lv1 は1方向10本、Lv2 は80度間隔の3方向×7本(計21本)。左右80度の敵に届くのは Lv2 だけ。1本20ダメージと Cooldown は同じ", () => {
    const [one, two] = pair(EROS);
    assert.deepEqual([one.emitted, one.directions, one.hits, one.left], [10, [0], 10, 0]);
    assert.deepEqual([two.emitted, two.directions, two.hits, two.left], [21, [0, 80, 280], 21, 0]);
    assert.deepEqual(one.rows["240"], [0, 200, 0], "10本 × 20");
    assert.deepEqual(two.rows["240"], [140, 140, 140], "各方向 7本 × 20(1体あたりは Lv1 より少なく、合計は多い)");
    assert.equal(one.cooldown, two.cooldown);
});

test("疫病の矢: 直撃100は同じ。Lv2 だけネズミ3匹が約1秒ごとに攻撃し(1回 50 に病の被ダメージ +5% が乗って 53)、サークルが終わると消える。直撃していない敵は、この配置では変わらない", () => {
    const [one, two] = pair(PLAGUE);
    assert.deepEqual([one.maxRats, one.ratFrames, one.damage], [0, 0, [100]]);
    assert.deepEqual(Object.values(one.rows), Array(4).fill([100, 0, 0]));
    const bite = Math.round(balance[PLAGUE].levels["2"].ratDamage * balance[PLAGUE].constants.plagueDamageTaken);
    assert.equal(bite, 53);
    assert.deepEqual([two.maxRats, two.ratsLeft, two.circlesLeft], [3, 0, 0]);
    assert.ok(two.ratFrames >= 270 && two.ratFrames <= 302, "ネズミがいるのは約5秒以内: " + two.ratFrames);
    const total = two.damage.reduce((s, v) => s + v, 0);
    assert.deepEqual([total, two.rows["480"]], [100 + 15 * bite, [100 + 15 * bite, 0, 0]], "3匹 × 5回: " + two.damage);
    assert.ok(two.damage.every((v, i) => (i === 0 ? v >= 100 && (v - 100) % bite === 0 : v % bite === 0)), "直撃100 と、ネズミの53の整数倍だけ: " + two.damage);
    assert.equal(one.cooldown, two.cooldown);
});

test("ほかの技は変わらない: 3技のうち1つだけを Lv2 にしても、ほかの2技の場面の結果は、全部 Lv1 のときと完全に同じ", () => {
    let compared = 0;
    for (const raised of TARGETS) {
        for (const id of TARGETS) {
            if (id === raised) continue;
            assert.deepEqual(result(id, levelsWith(raised)), result(id, LV1), `${raised} だけ Lv2: ${id} の場面`);
            compared++;
        }
        assert.notDeepEqual(result(raised, levelsWith(raised)), result(raised, LV1), `${raised} 自身の場面は変わる(比較が働いている)`);
    }
    assert.equal(compared, 6);
});

console.log(`passed ${passed}`);
