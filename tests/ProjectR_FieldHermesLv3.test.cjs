"use strict";
// Stage 5-B4-3a: Hermes の残りの Lv3 効果(一閃・ストレングス・絶・葦笛)が、フィールド戦闘で実際に効くかを、同じ条件の Lv2 と比べる。
// 実エンジン(実Map004 + 全plugin)。指輪ロードアウトの枠に入れ、本物のキー(Shift / E / X / C)と本物のマウスの左クリック(薙ぎ払い = 武器の命中)で操作する。
// 葦笛の後の一閃の1件だけは特性テスト(今の動きの記録。優先の決まりは未決定)。
// 乱数は「自然なクリティカルが出ない値」に固定し、ダメージのばらつきは中央値にする。戦闘のコードとバランスの値は変えない。実機(MZ)の見た目・操作感と、銃の弾は扱わない。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./ProjectR_HermesB1Fixture.cjs");
const { buildWorld, plain, attachHpBars, placePolar, parkOthers, aimDegree, lost, resetHp, ENEMIES, HP } = fx;

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }

const ISSEN = "hermes_issen", STRENGTH = "hermes_strength", ZETSU = "hermes_zetsu", FLUTE = "hermes_reed_flute", SWEEP = "hermes_sweep";
const TARGETS = [ISSEN, STRENGTH, ZETSU, FLUTE];
const HERMES = [SWEEP, ...TARGETS];
const SLOTS = { lmb: SWEEP, shift: ZETSU, e: ISSEN, x: FLUTE, c: STRENGTH };
const KEYS = { [ZETSU]: ["ShiftLeft", 16], [ISSEN]: ["KeyE", 69], [FLUTE]: ["KeyX", 88], [STRENGTH]: ["KeyC", 67] };
const CHASE = { chase: true, reach: 1.2, windupFrames: 36, cooldownFrames: 60, sightTiles: 14, aggroTiles: 14 };
const SLEEP = 32;

const FC = w => w.ctx.ProjectRFieldCombat, D = w => w.ctx.ProjectRCardDeck, CM = w => w.ctx.ProjectRCardModifiers, SW = w => w.ctx.ProjectRSwordSystem;
const frames = (w, n) => { for (let i = 0; i < n; i++) w.frames(1); };
const event = (w, id) => w.ctx.$gameMap.event(id);
const battler = (w, id) => w.ctx.SgetBattlerForH(event(w, id));
const savedLevels = w => Object.fromEntries(Array.from(w.ctx.ProjectRRingRewards.validSkillIds()).map(id => [id, (D(w).getPersistentData().cardOwnership[id] || {}).level || 1]));
const hits = (w, from) => plain(CM(w).getWeaponHitLog()).filter(e => e.type === "hit" && e.seq > from);
const logSeq = w => Math.max(0, ...CM(w).getWeaponHitLog().map(e => e.seq));
const levelsWith = (...three) => Object.fromEntries(HERMES.map(id => [id, three.includes(id) ? 3 : 2]));
const round3 = v => Math.round(v * 1000) / 1000;

function world(levels) {
    const w = buildWorld();
    assert.deepEqual(w.failures, [], "全pluginが本番順で読み込める");
    w.enterMap(4, 12, 25);
    w.frames(3);
    w.ctx.Graphics._canvas = { offsetLeft: 0, offsetTop: 0 }; w.ctx.Graphics._realScale = 1;      // 画面(canvas)がないので、マウスの座標の変換に要る値だけを置く
    w.mouse(700, 300);
    FC(w).setLoadoutSource("auto");
    assert.equal(D(w).assignRingToPlayer("hermes").ok, true);
    for (const [id, lv] of Object.entries(levels)) assert.equal(D(w).setCardLevel(id, lv).ok, true, id);
    assert.equal(w.ctx.ProjectRRingLoadout.equipRing("hermes").ok, true);
    for (const [slot, id] of Object.entries(SLOTS)) assert.equal(w.ctx.ProjectRRingLoadout.setSkill(slot, id).ok, true, slot + "=" + id);
    attachHpBars(w, ENEMIES, HP);
    w.run("Math.random = () => 0.999; Game_Action.prototype.applyVariance = function(damage) { return damage; };");
    const begun = FC(w).begin(); assert.equal(begun.ok, true, JSON.stringify(begun));
    frames(w, 2);
    return w;
}
// 敵を [距離, 向き(0=上・時計回り)] に置いて、照準を aim 度へ向け、HP を戻す。ほかの敵は遠くへ。
function arrange(w, spots, aim = 0) {
    const p = w.ctx.$gamePlayer; p.center(p._realX, p._realY);      // 試験環境では瞬間移動(絶)の後に画面が追従せず、マウスが画面の外になる(クリックが無視される)
    parkOthers(w, Object.keys(spots).map(Number));
    for (const [id, [r, degree]] of Object.entries(spots)) placePolar(w, Number(id), r, degree);
    aimDegree(w, aim, 4);
    resetHp(w);
}
const cooldown = (w, id) => round3(plain(FC(w).getCooldowns())[id] || 0);
// 本物のキーで指輪の技を使う。使えたことは、フィールド戦闘の直近の結果で確かめる。
function press(w, id) {
    const [code, keyCode] = KEYS[id];
    w.keyDown(code, keyCode); w.frames(1); w.keyUp(code, keyCode);
    const result = plain(FC(w).getLastResult());
    assert.deepEqual([result.ok, result.skillId], [true, id], `${code}: ${JSON.stringify(result)}`);
}
// 本物のマウスの左クリックを1回(薙ぎ払い)。斬撃がちょうど1回出ることも確かめる。
function click(w, wait = 22) {
    const before = SW(w).status().swings;
    assert.equal(w.ctx.Graphics.isInsideCanvas(w.ctx.TouchInput._x, w.ctx.TouchInput._y), true, "マウスは画面の中");
    const mouse = () => ({ button: 0, pageX: w.ctx.TouchInput._x, pageY: w.ctx.TouchInput._y, preventDefault() {} });
    w.ctx.TouchInput._onMouseDown(mouse()); frames(w, 2); w.ctx.TouchInput._onMouseUp(mouse()); frames(w, wait);
    assert.equal(SW(w).status().swings, before + 1, "クリック1回で斬撃が1回");
}
// 1回の斬撃で、敵ごとに減った HP と、命中の記録を返す(命中の記録は、効果のフックが働いた命中にだけ残る。ダメージの値は常に HP で確かめる)
function swing(w, spots) {
    arrange(w, spots);
    const seq = logSeq(w);
    click(w);
    return { lost: Object.keys(spots).map(id => lost(w, Number(id))), crit: hits(w, seq).map(h => h.critical === true), flat: hits(w, seq).map(h => h.flat || 0) };
}
const afterCombo = w => frames(w, 60);                              // コンボの受付時間を過ぎて、次は1段目から
const waitZetsu = w => { for (let i = 0; i < 40; i++) { if (CM(w).getWeaponHitBonus()) return i; w.frames(1); } throw new Error("絶が確定しない"); };

// ---------------------------------------------------------------- 技ごとの場面(結果を値にまとめて返す。Lv の違いの比較と「ほかの技が変わらない」確認の両方で使う) ----------------------------------------------------------------
const SCENARIOS = {
    // 薙ぎ払い: 何も使わずに3段コンボ(ほかの技のレベルの影響を受けないことを見る)
    [SWEEP](w) {
        const steps = [1, 2, 3].map(() => swing(w, { 4: [1.5, 0] }));
        return { damage: steps.map(s => s.lost[0]), crit: steps.map(s => s.crit[0]) };
    },
    // 一閃: 右(90度)から追ってくる敵(4番)と、斬撃の線から外れた敵(5番)。4秒間の移動量を 0.5秒ごとに測る
    [ISSEN](w) {
        FC(w).setPerception({ enabled: false });
        arrange(w, { 4: [10, 90], 5: [10, 270] }, 90);
        for (const id of [4, 5]) assert.equal(FC(w).attachEnemy(id, CHASE).ok, true, "attach " + id);
        frames(w, 20);
        arrange(w, { 4: [10, 90], 5: [10, 270] }, 90);
        w.frames(1);
        const walked = () => ({ 4: [event(w, 4)._realX, event(w, 4)._realY], 5: [event(w, 5)._realX, event(w, 5)._realY] });
        const before = walked();
        w.frames(10);
        const normal = [4, 5].map(id => round3(Math.hypot(walked()[id][0] - before[id][0], walked()[id][1] - before[id][1])));
        press(w, ISSEN);
        const cd = cooldown(w, ISSEN), factorAtCast = [4, 5].map(id => CM(w).characterSpeedFactor(event(w, id)));
        let last = walked();
        const move = { 4: [], 5: [] };
        let slowFrames = factorAtCast[0] < 1 ? 1 : 0;
        for (let f = 0; f < 240; f++) {
            w.frames(1);
            const now = walked();
            for (const id of [4, 5]) { const k = Math.floor(f / 30); move[id][k] = (move[id][k] || 0) + Math.hypot(now[id][0] - last[id][0], now[id][1] - last[id][1]); }
            if (CM(w).characterSpeedFactor(event(w, 4)) < 1) slowFrames++;
            last = now;
        }
        return { cooldown: cd, normal, factorAtCast, slowFrames, move: [4, 5].map(id => move[id].map(round3)), lost: [lost(w, 4), lost(w, 5)], factorAfter: [4, 5].map(id => CM(w).characterSpeedFactor(event(w, id))) };
    },
    // ストレングス: 蓄えてから、2体に当たる1回の斬撃 → もう1回
    [STRENGTH](w) {
        const spots = { 3: [1.5, 340], 4: [1.5, 20] };
        arrange(w, spots);
        const defBefore = [3, 4].map(id => battler(w, id).def);
        press(w, STRENGTH);
        const cd = cooldown(w, STRENGTH), pending = plain(w.ctx.ProjectRHermesStrength.getPending());
        frames(w, 10);
        const first = swing(w, spots);
        const left = plain(w.ctx.ProjectRHermesStrength.getPending()), attack = plain(w.ctx.ProjectRHermesStrength.getLastAttack());
        afterCombo(w);
        const second = swing(w, spots);
        return { cooldown: cd, pending, first: first.lost, left, usedIgnoreDefense: attack.ignoreDefense, second: second.lost, defBefore, defAfter: [3, 4].map(id => battler(w, id).def) };
    },
    // 絶: 瞬間移動 → 直後の斬撃と次の斬撃。別の回で、使った直後に歩いた距離(0.5秒ごと)と、強化が残る長さ
    [ZETSU](w, again) {
        arrange(w, { 4: [1.5, 0] });
        const start = [w.ctx.$gamePlayer._realX, w.ctx.$gamePlayer._realY];
        press(w, ZETSU);
        const cd = cooldown(w, ZETSU);
        waitZetsu(w);
        const landing = [round3(w.ctx.$gamePlayer._realX - start[0]), round3(w.ctx.$gamePlayer._realY - start[1])];
        const bonus = CM(w).getWeaponHitBonus().multiplier;
        frames(w, 2);
        const first = swing(w, { 4: [1.5, 0] });
        const bonusLeft = CM(w).getWeaponHitBonus();
        afterCombo(w);
        const second = swing(w, { 4: [1.5, 0] });
        // 移動: 敵を遠ざけて、絶の直後に A キーを押し続ける
        const m = again();
        parkOthers(m, []); aimDegree(m, 90, 4);
        press(m, ZETSU); waitZetsu(m);
        const speedFactor = CM(m).moveSpeedFactor(), walk = [];
        let x = m.ctx.$gamePlayer._realX, sum = 0;
        m.keyDown("KeyA", 65);
        for (let f = 1; f <= 120; f++) { m.frames(1); sum += Math.abs(m.ctx.$gamePlayer._realX - x); x = m.ctx.$gamePlayer._realX; if (f % 30 === 0) { walk.push(round3(sum)); sum = 0; } }
        m.keyUp("KeyA", 65);
        // 強化が残る長さ(攻撃しないで待つ)
        const t = again();
        arrange(t, { 4: [6, 0] });
        press(t, ZETSU); waitZetsu(t);
        let lasts = 0; while (CM(t).getWeaponHitBonus() && lasts < 200) { t.frames(1); lasts++; }
        return { cooldown: cd, landing, bonus, first: first.lost[0], bonusLeft: bonusLeft && bonusLeft.multiplier, second: second.lost[0], speedFactor, walk, speedAfter: CM(m).moveSpeedFactor(), lasts };
    },
    // 葦笛: 2体を眠らせる(6番は眠らせない場所)→ 眠った2体を1回の斬撃で起こす → もう1回
    [FLUTE](w) {
        arrange(w, { 3: [1.5, 340], 4: [1.5, 20], 6: [12, 180] });
        press(w, FLUTE);
        const cd = cooldown(w, FLUTE), asleep = [3, 4, 6].map(id => w.ctx.hasState(id, SLEEP) === true);
        frames(w, 30);
        const first = swing(w, { 3: [1.5, 340], 4: [1.5, 20] });
        const awake = [3, 4].map(id => w.ctx.hasState(id, SLEEP) === true);
        afterCombo(w);
        const second = swing(w, { 3: [1.5, 340], 4: [1.5, 20] });
        return { cooldown: cd, asleep, first, awake, second };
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
const ALL2 = levelsWith();
const pair = id => [result(id, ALL2), result(id, levelsWith(id))];                       // [Lv2, その技だけ Lv3]
const without = (object, ...keys) => Object.fromEntries(Object.entries(object).filter(([k]) => !keys.includes(k)));

// ---------------------------------------------------------------- テスト ----------------------------------------------------------------
test("定義: 4技の Lv3 で足される値はバランス表のとおりで、配分表の Lv3 の説明と合う(指輪の枠から本物のキーで使う技)", () => {
    const cards = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../data/ProjectR_CardBalance.json"), "utf8")).cards;
    assert.deepEqual(Object.fromEntries(TARGETS.map(id => [id, cards[id].levels["3"]])), {
        [ISSEN]: { slowFactor: 0.5, slowSeconds: 3 }, [STRENGTH]: { ignoreDefense: true },
        [ZETSU]: { hitMultiplier: 3, speedFactor: 2, speedSeconds: 1 }, [FLUTE]: { guaranteedCritical: true } });
    const doc = fs.readFileSync(path.resolve(__dirname, "../docs/ProjectR_HeroineCommunicationDesign.md"), "utf8").split("\n");
    for (const [id, words] of [[ISSEN, ["鈍足", "0.5", "3 秒"]], [STRENGTH, ["防御を無視"]], [ZETSU, ["2→3 倍", "移動速度 2 倍(1 秒)"]], [FLUTE, ["クリティカル確定"]]]) {
        const row = doc.find(line => line.includes(`(\`${id}\`) | Lv3 |`));
        for (const word of words) assert.ok(row && row.includes(word), id + " " + word);
    }
});

test("一閃: Lv3 だけが、当てた敵の実際の移動を約3秒間半分にする。外れた敵は変わらない。直接と分割のダメージ・Cooldown は Lv2 と同じ", () => {
    const [two, three] = pair(ISSEN);
    assert.deepEqual([two.lost, three.lost], [[300, 0], [300, 0]], "直接200 + 分割100。線から外れた敵は0");
    assert.deepEqual(without(two, "factorAtCast", "slowFrames", "move"), without(three, "factorAtCast", "slowFrames", "move"));
    assert.deepEqual([two.factorAtCast, two.slowFrames, three.factorAtCast], [[1, 1], 0, [0.5, 1]]);
    const [normal] = two.move[0];
    assert.ok(normal > 0.8 && two.move[0].every(v => Math.abs(v - normal) < 0.02), "Lv2: 追う速さは変わらない " + two.move[0]);
    assert.ok(three.move[0].slice(0, 5).every(v => Math.abs(v - normal / 2) < 0.02), "Lv3: 最初の2.5秒は半分 " + three.move[0]);
    assert.ok(three.move[0].slice(6).every(v => Math.abs(v - normal) < 0.02), "Lv3: 3秒より後は元の速さ " + three.move[0]);
    assert.ok(three.slowFrames >= 178 && three.slowFrames <= 181, "鈍足は約180フレーム: " + three.slowFrames);
    assert.deepEqual([three.move[1], three.factorAfter], [two.move[1], [1, 1]], "外れた敵の移動は同じ。終わった後は係数が残らない");
});

test("ストレングス: Lv3 だけが、蓄えた次の斬撃で敵の防御を無視する。同じ斬撃の2体に効き、次の斬撃は元どおり。敵の防御の値は残して書き換えない", () => {
    const [two, three] = pair(STRENGTH);
    const w = world(ALL2), atk = w.ctx.$gameParty.leader().atk, def = battler(w, 4).def;
    assert.ok(def > 0);
    const base = atk * 4 - def * 2;
    assert.deepEqual(two.first, Array(2).fill(Math.round(atk * 1.15 * 4 - def * 2)), "Lv2: 攻撃力 +15%、防御はそのまま");
    assert.deepEqual(three.first, Array(2).fill(Math.round(atk * 1.15 * 4)), "Lv3: 攻撃力 +15% で、防御を 0 として計算");
    assert.ok(three.first[0] > two.first[0]);
    for (const r of [two, three]) {
        assert.deepEqual([r.left, r.second], [null, [base, base]], "1回の斬撃で使い切り、次は通常のダメージ");
        assert.deepEqual(r.defAfter, r.defBefore);
    }
    assert.deepEqual([two.pending.ignoreDefense, two.usedIgnoreDefense, three.pending.ignoreDefense, three.usedIgnoreDefense], [false, false, true, true]);
    assert.deepEqual(without(two, "pending", "first", "usedIgnoreDefense"), without(three, "pending", "first", "usedIgnoreDefense"));
    assert.deepEqual(without(two.pending, "ignoreDefense"), without(three.pending, "ignoreDefense"));
});

test("ストレングス(今の対象の範囲。Lv2・Lv3 共通): フィールドでは武器の命中に乗る。固定ダメージの一閃には乗らず、蓄えは残る", () => {
    for (const levels of [ALL2, levelsWith(STRENGTH)]) {
        const w = world(levels);
        arrange(w, { 4: [4, 0] });
        press(w, STRENGTH); frames(w, 10);
        press(w, ISSEN); frames(w, 2);
        assert.equal(lost(w, 4), 200, "一閃の直接ダメージは変わらない");
        assert.equal(plain(w.ctx.ProjectRHermesStrength.getPending()).stacks, 1, "蓄えは残る");
    }
});

test("絶: 直後の斬撃は Lv2 が2倍、Lv3 が3倍。Lv3 だけ、実際の移動が約1秒間2倍になる。着地点・強化の長さ(約0.8秒)・Cooldown・次の斬撃は同じ", () => {
    const [two, three] = pair(ZETSU);
    const base = result(SWEEP, ALL2).damage[0];
    assert.deepEqual([two.bonus, two.first, three.bonus, three.first], [2, base * 2, 3, base * 3]);
    for (const r of [two, three]) assert.deepEqual([r.bonusLeft, r.second, r.speedAfter], [null, base, 1]);
    assert.deepEqual([two.speedFactor, three.speedFactor], [1, 2]);
    const [normal] = two.walk;
    assert.ok(normal > 1.8 && two.walk.every(v => Math.abs(v - normal) < 1e-6), "Lv2: 歩く速さは変わらない " + two.walk);
    assert.ok(Math.abs(three.walk[0] - normal * 2) < 1e-6, "Lv3: 最初の0.5秒は2倍 " + three.walk);
    assert.ok(Math.abs(three.walk[1] - normal * 2) < 0.1, "Lv3: 次の0.5秒も(終わりの1フレームを除き)2倍 " + three.walk);
    assert.ok(three.walk.slice(2).every(v => Math.abs(v - normal) < 1e-6), "Lv3: 1秒より後は元の速さ " + three.walk);
    assert.ok(two.lasts >= 45 && two.lasts <= 48, "強化は約0.8秒: " + two.lasts);
    assert.deepEqual(without(two, "bonus", "first", "speedFactor", "walk"), without(three, "bonus", "first", "speedFactor", "walk"));
});

test("葦笛: Lv3 だけ、眠らせた敵への斬撃がクリティカル確定(3倍の後に +50)。2体に1回ずつ効き、起きた後は元どおり。眠り方・+50・Cooldown は Lv2 と同じ", () => {
    const [two, three] = pair(FLUTE);
    const base = result(SWEEP, ALL2).damage[0];
    for (const r of [two, three]) {
        assert.deepEqual([r.asleep, r.awake], [[true, true, false], [false, false]], "範囲内の2体が眠り、斬撃で起きる。範囲外は眠らない");
        assert.deepEqual([r.first.flat, r.second.lost, r.second.crit.some(Boolean), r.second.flat.some(Boolean)], [[50, 50], [base, base], false, false]);
    }
    assert.deepEqual([two.first.lost, two.first.crit], [[base + 50, base + 50], [false, false]]);
    assert.deepEqual([three.first.lost, three.first.crit], [[base * 3 + 50, base * 3 + 50], [true, true]]);
    assert.deepEqual(without(two, "first"), without(three, "first"));
});

test("葦笛 Lv3 は、眠っていない敵にはクリティカルを足さない", () => {
    const w = world(levelsWith(FLUTE)), base = result(SWEEP, ALL2).damage[0];
    const hit = swing(w, { 4: [1.5, 0] });
    assert.deepEqual([hit.lost, hit.crit.some(Boolean), hit.flat.some(Boolean)], [[base], false, false]);
});

// 特性テスト(characterization): 今の動きを書き留めるだけで、決まった仕様の確認ではない。
// 葦笛の確定クリティカルと一閃の critical:false のどちらを優先するかは未決定(設計書 4.12 節・D36)。
// これが失敗したら「今の動きが変わった」という知らせで、それだけでは不具合とは言えない。優先の決まりを決めたら、その内容に合わせて書き直す。
test("【特性テスト・未決定(D36)。承認した仕様ではない】現在の動き: 葦笛で眠らせた敵に一閃を当てると、+50 は付くが、葦笛が Lv3 でもクリティカルにならず、そこで起きる", () => {
    for (const levels of [ALL2, levelsWith(FLUTE)]) {
        const w = world(levels);
        arrange(w, { 4: [3, 0] });
        press(w, FLUTE); frames(w, 30);
        arrange(w, { 4: [3, 0] });
        const seq = logSeq(w);
        press(w, ISSEN); frames(w, 2);
        assert.deepEqual(hits(w, seq).filter(h => h.source === ISSEN).map(h => [h.dealt, h.critical, h.flat]), [[250, false, 50]]);
        assert.equal(w.ctx.hasState(4, SLEEP), false, "一閃の直接ダメージで起きる");
    }
});

test("ほかの技は変わらない: 4技のうち1つだけを Lv3 にしても、ほかの4つの場面(薙ぎ払いを含む)の結果は、全部 Lv2 のときと完全に同じ", () => {
    let compared = 0;
    for (const raised of TARGETS) {
        for (const id of HERMES) {
            if (id === raised) continue;
            assert.deepEqual(result(id, levelsWith(raised)), result(id, ALL2), `${raised} だけ Lv3: ${id} の場面`);
            compared++;
        }
        assert.notDeepEqual(result(raised, levelsWith(raised)), result(raised, ALL2), `${raised} 自身の場面は変わる(比較が働いている)`);
    }
    assert.equal(compared, 16);
});

console.log(`passed ${passed}`);
