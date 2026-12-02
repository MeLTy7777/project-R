"use strict";
// Stage 5-B4-4c: Apollo-3 の3技(黄金の矢・エロスの矢・疫病の矢)の Lv3 の効果が、フィールド戦闘で実際に効くかを、同じ条件の Lv2 と比べる。
// 実エンジン(実Map004 + 全plugin)。指輪ロードアウトの枠に入れ、本物のキー(E = 黄金の矢・X = エロスの矢・C = 疫病の矢)で使う。ダメージのばらつきは中央値にする。戦闘のコードとバランスの値は変えない。
// 乱数は 0.999 に固定する(自然なクリティカルや回避で結果が揺れない)。ただし疫病の矢の分裂は、着弾の直前の1フレームだけ台本の乱数にして、4本が別々の方向へ飛ぶようにする。
// 技の中身(カード戦闘の環境での詳しい確認)は ProjectR_ApolloA6C(エロスの矢)・ProjectR_ApolloA7Plague(疫病の矢)・ProjectR_FieldCombat.goldenBeam(黄金の矢の長押し)にある。ここは、フィールド戦闘の入力で、Lv2 と Lv3 の差が出ることを確かめる。
// 扱わないもの: 味方(製品のフィールド戦闘に出る仲間はいない。エロスの矢のビームの回復は確かめられない)・敵の AI が動いている状態・強敵やボス・実機(MZ)の見た目と操作感。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./ProjectR_HermesB1Fixture.cjs");
const { buildWorld, plain, attachHpBars, placePolar, placeEnemy, parkOthers, aimDegree, lost, resetHp, ENEMIES, HP } = fx;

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
const levelsWith = (levels, ...three) => Object.fromEntries(TARGETS.map(id => [id, three.includes(id) ? 3 : levels]));
const ALL2 = levelsWith(2);
const round = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

const worlds = [];
function world(levels) {
    const w = buildWorld();
    assert.deepEqual(w.failures, [], "全pluginが本番順で読み込める");
    w.enterMap(4, 12, 25);                                                                     // 22〜27行目は横に広い通路(21行目と28行目に壁がある)
    w.frames(3);
    w.ctx.Graphics._canvas = { offsetLeft: 0, offsetTop: 0 }; w.ctx.Graphics._realScale = 1;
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
    worlds.push([w, savedLevels(w)]);
    return w;
}
const player = w => w.ctx.$gamePlayer;
const centerCamera = w => player(w).center(player(w)._realX, player(w)._realY);
// 敵を [距離, 向き(0=上・時計回り)] に置き、照準を aim 度へ向け、HP を戻す。ほかの敵は遠くへ。
function arrange(w, spots, aim) {
    parkOthers(w, Object.keys(spots).map(Number));
    for (const [id, [r, degree]] of Object.entries(spots)) placePolar(w, Number(id), r, degree);
    centerCamera(w); aimDegree(w, aim, 4); resetHp(w);
}
const down = (w, id) => w.keyDown(...KEYS[id]);
const up = (w, id) => w.keyUp(...KEYS[id]);
function press(w, id) {                                                                         // 押して、すぐ離す
    down(w, id); w.frames(1); up(w, id);
    return plain(FC(w).getLastResult());
}
const lastHold = w => plain(FC(w).getHoldState().log.slice(-1))[0] || null;
const arrowAngles = w => plain(GV(w).getActiveArrows().map(a => [Math.round(a.degree), a.thick === true])).sort((a, b) => a[0] - b[0]);
const lostOf = (w, ids) => ids.map(id => lost(w, id));
// 黄金の矢 Lv3 のビームの Cooldown(6秒)は、通常の Cooldown(getCooldowns)とは別に、ビームの状態が持つ
const beamCooldown = w => round(plain(FC(w).getBeamState()).cooldowns[VOLLEY] || 0, 1);

// ---------------------------------------------------------------- 場面(結果を値にまとめて返す。Lv の違いの比較と「ほかの技が変わらない」確認の両方で使う) ----------------------------------------------------------------
// 黄金の矢: 右(90度)へ。±50度の位置(Lv3 の外側の矢の線の上。Lv2 の外側の矢は ±30度)と、真ん中(4.5マス先)に敵。短く押す。
function golden(levels) {
    const w = world(levels);
    arrange(w, { 3: [3, 40], 4: [4.5, 90], 5: [3, 140] }, 90);
    down(w, VOLLEY); w.frames(3);
    const whileHeld = { arrows: GV(w).getActiveArrows().length, cooldown: round(plain(FC(w).getCooldowns())[VOLLEY]) };
    up(w, VOLLEY); w.frames(1);
    const arrows = arrowAngles(w), outcome = (lastHold(w) || {}).outcome || null;
    w.frames(300);
    return plain({ whileHeld, arrows, outcome, lost: lostOf(w, [3, 4, 5]) });
}
// 黄金の矢: 押し続ける。手前6マスの敵(横ずれ 0 / 1.3 / 2.4 マス)と、9マス先の敵。
function goldenHold(levels, frames) {
    const w = world(levels), off = d => 90 + Math.atan2(d, 6) * 180 / Math.PI;
    arrange(w, { 3: [6, 90], 4: [Math.hypot(6, 1.3), off(1.3)], 5: [Math.hypot(6, 2.4), off(2.4)], 6: [9, 90] }, 90);
    down(w, VOLLEY);
    const rows = {}; let speedDuring = null;
    for (let f = 1; f <= frames; f++) { w.frames(1); if (f === 70) speedDuring = round(plain(FC(w).getBeamState()).speedFactor); if ([53, 60, 100, 140].includes(f)) rows[f] = lostOf(w, [3, 4, 5, 6]); }
    const during = plain(FC(w).getBeamState());
    up(w, VOLLEY); w.frames(1);
    const record = lastHold(w);
    w.frames(30);
    return plain({ rows, speedDuring, beamCooldown: beamCooldown(w), speedAfter: round(plain(FC(w).getBeamState()).speedFactor), activeDuring: during.active, outcome: record && record.outcome, hits: record && record.hits, damage: record && record.damage, arrowsAfter: GV(w).getActiveArrows().length });
}
// エロスの矢: 9マス先の真上に敵(側面の矢の追尾 7 の外 = ビームだけが届く)。
function erosBeam(levels, offset = 0) {
    const w = world(levels);
    arrange(w, { 3: [9, Math.atan2(offset, 9) * 180 / Math.PI] }, 0);
    const first = press(w, EROS), rows = {};
    for (let f = 1; f <= 240; f++) { w.frames(1); if ([6, 30, 90, 179, 240].includes(f)) rows[f] = lost(w, 3); }
    const log = plain(EA(w).getEmissionLog());
    return plain({ ok: first.ok, rows, emitted: log.length, directions: [...new Set(log.map(e => Math.round(e.degree)))].sort((a, b) => a - b), beam: plain(EA(w).getBeam()) });
}
// 疫病の矢: 右へ4マス(主着弾は (16.5, 25.5))。着弾の直前の1フレームだけ乱数を台本にして、分裂の4本を 0 / 72 / 144 / 216 度へ、3.375 マス飛ばす。その4点に敵を置く。
const SCRIPT = [0.0, 0.5, 0.2, 0.5, 0.4, 0.5, 0.6, 0.5], SPLIT_DEGREES = [0, 72, 144, 216], SPLIT_DISTANCE = 5 * (0.35 + 0.65 * 0.5);
const landingPoint = degree => [16.5 + SPLIT_DISTANCE * Math.sin(degree * Math.PI / 180), 25.5 - SPLIT_DISTANCE * Math.cos(degree * Math.PI / 180)];
function plague(levels) {
    const w = world(levels);
    parkOthers(w, [3, 4, 5, 6]);
    SPLIT_DEGREES.forEach((d, i) => placeEnemy(w, 3 + i, ...landingPoint(d)));
    centerCamera(w); aimDegree(w, 90, 4); resetHp(w);
    press(w, PLAGUE);
    for (let f = 0; f < 200; f++) {
        const main = plain(PR(w).getArrows()).find(a => a.kind === "main");
        if (main && main.dist - main.travelled <= 0.31) {                                        // 次の1フレームで主着弾 → 分裂の乱数をここだけ台本にする
            w.run(`(() => { const s = ${JSON.stringify(SCRIPT)}; let i = 0; Math.random = () => s[i++ % s.length]; })();`);
            w.frames(1); w.run("Math.random = () => 0.999;");
            break;
        }
        w.frames(1);
        assert.ok(f < 199, "主着弾が見つからない");
    }
    let maxCircles = 0, maxRats = 0, maxArrows = 0;
    for (let f = 0; f < 700; f++) { w.frames(1); maxCircles = Math.max(maxCircles, PR(w).getCircles().length); maxRats = Math.max(maxRats, PR(w).getRats().length); maxArrows = Math.max(maxArrows, PR(w).getArrows().length); }
    const result = plain(PR(w).getLastResult());
    return plain({ landings: result.landings.map(l => ({ kind: l.kind, heading: round(l.heading, 1), x: round(l.x), y: round(l.y), direct: l.direct, inside: l.inside })), arrowsTotal: result.arrowsTotal, directTotal: result.direct, maxCircles, maxRats, maxArrows, committed: result.committed });
}
const cache = new Map();
const scene = (name, fn, levels, ...rest) => { const key = name + JSON.stringify(levels) + JSON.stringify(rest); if (!cache.has(key)) cache.set(key, fn(levels, ...rest)); return cache.get(key); };

// ---------------------------------------------------------------- テスト ----------------------------------------------------------------
test("定義: 3技はフィールド戦闘の指輪の枠に入り、Lv3 で足される・変わる値はバランス表のとおり", () => {
    assert.deepEqual(TARGETS.map(id => balance[id].levels["3"]), [
        { projectileCount: 11, spreadDegrees: 10 },
        { homingRadiusTiles: 7, beamDurationSeconds: 3, beamHealPerSecond: 300, beamDamagePerSecond: 80, beamTickSeconds: 0.1, beamWidthTiles: 0.9, bowBeamRangeTiles: 0 },
        { splitCount: 4, splitRadiusTiles: 5 }]);
    const w = world(levelsWith(3, ...TARGETS));
    assert.deepEqual(TARGETS.map(id => savedLevels(w)[id]), [3, 3, 3]);
});

test("黄金の矢: Lv2 は押した瞬間に5本。Lv3 は押しても出ず(Cooldown もなし)、短く離すと11本(10度間隔)。±50度の敵に当たるのは Lv3 だけ。1本50ダメージ・中央の太い矢は同じ", () => {
    const two = scene("golden", golden, ALL2), three = scene("golden", golden, { ...ALL2, [VOLLEY]: 3 });
    assert.deepEqual(two.whileHeld, { arrows: 5, cooldown: 0 }, "Lv2: 押した瞬間に撃つ");
    assert.deepEqual(two.arrows, [[60, false], [75, false], [90, true], [105, false], [120, false]]);
    assert.deepEqual(three.whileHeld, { arrows: 0, cooldown: 0 }, "Lv3: 押している間は撃たない・Cooldown もない");
    assert.deepEqual(three.arrows, [40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140].map(d => [d, d === 90]));
    assert.equal(three.outcome, "tap");
    assert.deepEqual(two.lost, [0, 130, 0]);
    assert.deepEqual(three.lost, [100, 180, 100], "±50度の敵は外側の2本(40・50度)が当たり、1本50");
});

test("黄金の矢 Lv3 の押す長さ: 14更新 = 通常の11本 / 20更新・53更新 = 取り消し(撃たず・Cooldown なし)/ 54更新 = ビーム(0.9秒)。Lv2 の長押しはビームにならない", () => {
    const hold = (levels, n) => {
        const w = world(levels); arrange(w, { 4: [6, 90] }, 90);
        down(w, VOLLEY); w.frames(n); up(w, VOLLEY); w.frames(2);
        return plain({ outcome: (lastHold(w) || {}).outcome || null, arrows: GV(w).getActiveArrows().length, cooldown: round(plain(FC(w).getCooldowns())[VOLLEY], 1), beamCooldown: beamCooldown(w), beamActive: plain(FC(w).getBeamState()).active });
    };
    const three = { ...ALL2, [VOLLEY]: 3 };
    assert.deepEqual(hold(three, 14), { outcome: "tap", arrows: 11, cooldown: 0, beamCooldown: 0, beamActive: false });
    for (const n of [20, 53]) assert.deepEqual(hold(three, n), { outcome: "cancel", arrows: 0, cooldown: 0, beamCooldown: 0, beamActive: false }, n + "更新");
    const beam = hold(three, 54);
    assert.deepEqual([beam.outcome, beam.arrows], ["beam", 0], "54更新");
    assert.ok(beam.beamCooldown > 5 && beam.beamCooldown <= 6 && beam.cooldown === 0, "ビームの後は6秒の Cooldown(通常の Cooldown は 0 のまま): " + JSON.stringify(beam));
    const lv2 = hold(ALL2, 60);
    assert.deepEqual([lv2.outcome, lv2.beamActive, lv2.beamCooldown], [null, false, 0], "Lv2: 長押しでも押下の記録もビームもない(押した瞬間に5本撃つだけ)");
});

test("黄金の矢 Lv3 の長押しビーム: 0.9秒で自動開始・最大1.5秒。幅3マス(横 1.3 は当たり・2.4 は外れ)で、同じ敵へ 0.2秒に1回 50 = 1.5秒で最大 8回 400。ビーム中の移動は 50%、終わると 100%。扇は出ない", () => {
    const b = scene("goldenHold", goldenHold, { ...ALL2, [VOLLEY]: 3 }, 140);
    assert.equal(b.outcome, "beam");
    assert.deepEqual(b.rows["53"], [0, 0, 0, 0], "0.9秒(54更新)まではビームなし");
    assert.deepEqual(b.rows["60"], [50, 50, 0, 50], "横 1.3 は当たり・2.4 は外れ。9マス先にも届く");
    assert.deepEqual(b.rows["100"], [200, 200, 0, 200]);
    assert.deepEqual(b.rows["140"], [420, 420, 0, 420], "ビームの8回(400)+ Lv2 から引き継ぐスリップ(最初のヒットの約1秒後から1秒ごとに20)の最初の1回");
    assert.deepEqual([b.hits, b.damage], [24, 1200], "ビームだけの記録は、3体 x 最大8回 x 50");
    assert.deepEqual([b.speedDuring, b.speedAfter, b.arrowsAfter], [0.5, 1, 0], "ビーム中は50%・終わると100%・扇は出ない");
    assert.ok(b.beamCooldown > 5 && b.beamCooldown <= 6, "ビームの Cooldown は6秒: " + b.beamCooldown);
});

test("エロスの矢: Lv2 は21本・3方向(0・80・280度)。Lv3 は中央の方向がビームに変わり、矢は左右80度の14本。追尾は Lv3 だけ 7(側面の矢から5マス外れた敵に、Lv2 は外れ・Lv3 は当たる)", () => {
    const aimAt = levels => {
        const w = world(levels);
        parkOthers(w, [3]); const c = fx.center(w), h = 80 * Math.PI / 180, u = { x: Math.sin(h), y: -Math.cos(h) }, n = { x: Math.cos(h), y: Math.sin(h) };
        placeEnemy(w, 3, c.x + u.x * 8 + n.x * 5, c.y + u.y * 8 + n.y * 5);                      // 80度の側面の矢の進路の8マス先から、垂直に5マス外れた敵
        centerCamera(w); aimDegree(w, 0, 4); resetHp(w);
        press(w, EROS); w.frames(300);
        const log = plain(EA(w).getEmissionLog());
        return plain({ lost: lost(w, 3), emitted: log.length, directions: [...new Set(log.map(e => Math.round(e.degree)))].sort((a, b) => a - b) });
    };
    const two = aimAt(ALL2), three = aimAt({ ...ALL2, [EROS]: 3 });
    assert.deepEqual([two.emitted, two.directions, two.lost], [21, [0, 80, 280], 0], "Lv2: 追尾3 では曲がれず外れる");
    assert.deepEqual([three.emitted, three.directions], [14, [80, 280]], "Lv3: 中央の矢はビームに変わる");
    assert.ok(three.lost >= 20 && three.lost % 20 === 0, "Lv3: 追尾7で曲がって当たる(1本20): " + three.lost);
});

test("エロスの矢 Lv3 のビーム: 中央の矢(Lv2 は7本で合計140)がビームに変わり、3秒間、0.1秒ごとに敵へ 8(毎秒80)= 30回で合計 240。幅 0.9(横 0.9 まで当たり・1.3 は外れ)。ビームの回復(毎秒300)は味方がいないので確かめられない", () => {
    const two = scene("erosBeam", erosBeam, ALL2), three = scene("erosBeam", erosBeam, { ...ALL2, [EROS]: 3 });
    assert.equal(two.beam, null);
    assert.deepEqual([two.emitted, two.directions, two.rows[240]], [21, [0, 80, 280], 140], "Lv2: 真上の中央の7本(1本20)が当たる(ビームではない)");
    assert.deepEqual([three.emitted, three.beam.ticks, three.beam.maxTicks, three.beam.active], [14, 30, 30, false]);
    assert.deepEqual(three.rows, { 6: 8, 30: 40, 90: 120, 179: 240, 240: 240 }, "0.1秒ごとに8・3秒で30回");
    assert.equal(three.beam.damageTotal, 240);
    for (const [offset, expected] of [[0.3, 240], [0.6, 240], [0.9, 240], [1.3, 0]]) assert.equal(scene("erosBeam", erosBeam, { ...ALL2, [EROS]: 3 }, offset).rows[240], expected, "横ずれ " + offset);
});

test("エロスの矢 Lv3 のビーム: 壁の向こうの敵にも届く(壁越え)。マウスの向きに毎更新追従する(3秒のうち、向きを変えた後の分が、向いた先の敵に入る)。ビームの間は同じ技を撃てない", () => {
    const w = world({ ...ALL2, [EROS]: 3 });
    w.placePlayer(18, 25); w.frames(2);
    arrange(w, { 3: [9, 0] }, 0);                                                              // 真上9マス = 21行目の壁の向こう
    const from = player(w).centerPositionPoint(), event = w.ctx.$gameMap.event(3);
    assert.equal(w.ctx.ProjectR.CombatOcclusion.firstBlockerBetween({ x: from.x, y: from.y }, { x: event._realX + 0.5, y: event._realY + 0.5 })?.kind, "tile", "間に壁がある");
    press(w, EROS);
    w.frames(40);
    assert.equal(press(w, EROS).ok, false, "ビーム(と連射)の間は撃てない");
    w.frames(220);
    assert.equal(lost(w, 3), 240, "壁の向こうでも240");
    const f = world({ ...ALL2, [EROS]: 3 });
    arrange(f, { 3: [9, 0], 4: [9, 180] }, 0);
    press(f, EROS); f.frames(60);
    const before = lostOf(f, [3, 4]);
    aimDegree(f, 180, 4); f.frames(200);
    assert.deepEqual([before, lostOf(f, [3, 4])], [[80, 0], [80, 160]], "最初の1秒は上の敵に(10回 x 8)、向きを変えた後の2秒は下の敵に(20回 x 8)");
});

test("疫病の矢: Lv2 は着弾1か所(サークル1つ・ネズミ3匹)。Lv3 は主着弾のあと4本に分裂し(台本の乱数で 0・72・144・216度へ)、それぞれ別の敵に直撃して、サークルは最大5つ。ネズミは主着弾の3匹だけ", () => {
    const two = scene("plague", plague, ALL2), three = scene("plague", plague, { ...ALL2, [PLAGUE]: 3 });
    assert.deepEqual([two.landings.map(l => l.kind), two.arrowsTotal, two.maxCircles, two.maxRats, two.directTotal], [["main"], 1, 1, 3, 0]);
    assert.deepEqual(three.landings.map(l => l.kind), ["main", "fragment", "fragment", "fragment", "fragment"]);
    assert.deepEqual([three.arrowsTotal, three.maxCircles, three.maxRats, three.maxArrows, three.committed], [5, 5, 3, 4, true]);
    const [main, ...fragments] = three.landings;
    assert.deepEqual([main.x, main.y, main.direct], [16.5, 25.5, null], "主着弾はマウスの位置");
    fragments.forEach((l, i) => {
        assert.equal(l.direct, 3 + i, `分裂${i + 1}本目は、置いた敵 ${3 + i} に直撃`);
        assert.ok(Math.hypot(l.x - main.x, l.y - main.y) <= 5 + 1e-6, "着弾点から5マス以内: " + JSON.stringify(l));
        assert.ok(l.inside.includes(3 + i), "その敵はサークルの中");
    });
    assert.equal(new Set(fragments.map(l => `${l.x},${l.y}`)).size, 4, "4本は別々の点に着弾");
    assert.equal(three.directTotal, 4, "直撃は分裂の4本(メインは外れ)");
});

test("疫病の矢: 乱数が一定のときは、分裂の4本は同じ点に着弾する(現在の動き。乱数を使って散らす仕様どおり)", () => {
    const w = world({ ...ALL2, [PLAGUE]: 3 });
    arrange(w, { 4: [6, 90] }, 90);                                                            // 主着弾(4マス先)から2マス = サークルの中
    press(w, PLAGUE); w.frames(700);
    const landings = plain(PR(w).getLastResult().landings);
    assert.equal(landings.length, 5);
    assert.equal(new Set(landings.slice(1).map(l => `${round(l.x)},${round(l.y)}`)).size, 1, "乱数が 0.999 一定なら、4本とも同じ方向・同じ距離");
});

test("ほかの技は変わらない: 3技のうち1つだけを Lv3 にしても、ほかの2技の場面の結果は、全部 Lv2 のときと完全に同じ。戦闘で使っても、保存レベルは25技とも変わらない", () => {
    const scenes = { [VOLLEY]: golden, [EROS]: l => erosBeam(l, 0), [PLAGUE]: plague };
    let compared = 0;
    for (const raised of TARGETS) {
        const levels = { ...ALL2, [raised]: 3 };
        for (const id of TARGETS) {
            if (id === raised) continue;
            assert.deepEqual(scene("same" + id, scenes[id], levels), scene("same" + id, scenes[id], ALL2), `${raised} だけ Lv3: ${id} の場面`);
            compared++;
        }
        assert.notDeepEqual(scene("same" + raised, scenes[raised], levels), scene("same" + raised, scenes[raised], ALL2), `${raised} 自身の場面は変わる(比較が働いている)`);
    }
    assert.equal(compared, 6);
    assert.ok(worlds.length > 20);
    for (const [w, before] of worlds) assert.deepEqual(savedLevels(w), before);
});

console.log(`passed ${passed}`);
