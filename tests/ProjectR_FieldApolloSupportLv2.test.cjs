"use strict";
// Stage 5-B4-4b: Apollo-2 の2技(竪琴・月桂冠)の Lv2 の効果が、フィールド戦闘で実際に効くかを、同じ条件の Lv1 と比べる。
// 実エンジン(実Map004 + 全plugin)。指輪ロードアウトの枠に入れ、本物のキー(X = 竪琴・C = 月桂冠・E = 黄金の矢)で使う。音符は本物の攻撃入力(J キー・左クリック)で選ぶ。
// 乱数は固定し、ダメージのばらつきは中央値にする。戦闘のコードとバランスの値は変えない。
// 扱わないもの: 味方(製品のフィールド戦闘に出る仲間はいない)・敵の AI が動いている状態・強敵やボス・実機(MZ)の見た目と操作感。
// 竪琴の「異常状態の解除」は、敵が主人公に状態を付ける処理が今のデータに見つからないので、状態をテストで直接付けて確かめる。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./ProjectR_HermesB1Fixture.cjs");
const { buildWorld, plain, attachHpBars, placePolar, parkOthers, aimDegree, lost, resetHp, ENEMIES, HP } = fx;

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }

const LYRE = "apollo_lyre_rhythm", LAUREL = "apollo_laurel_wreath", VOLLEY = "apollo_golden_volley";
const SLOTS = { e: VOLLEY, x: LYRE, c: LAUREL };                                                // 黄金の矢(Lv1 のまま)は、病で「受けるダメージ」が増えたかを測るため
const KEYS = { [VOLLEY]: ["KeyE", 69], [LYRE]: ["KeyX", 88], [LAUREL]: ["KeyC", 67] };
const DISEASE = 33, CALM = 34;                                                                  // 病(解除の対象)・精神安定(解除しない)
const KINDS = ["attack", "speed", "heal", "plague"];
const balance = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../data/ProjectR_CardBalance.json"), "utf8")).cards;

const FC = w => w.ctx.ProjectRFieldCombat, D = w => w.ctx.ProjectRCardDeck;
const LY = w => w.ctx.ProjectRApolloLyreRhythm, LW = w => w.ctx.ProjectRApolloLaurelWreath;
const player = w => w.ctx.$gamePlayer, leader = w => w.ctx.$gameParty.leader();
const savedLevels = w => Object.fromEntries(Array.from(w.ctx.ProjectRRingRewards.validSkillIds()).map(id => [id, (D(w).getPersistentData().cardOwnership[id] || {}).level || 1]));
const factor = w => w.ctx.ProjectRCardModifiers.moveSpeedFactor();
const states = w => [...leader(w)._states].sort((a, b) => a - b);
const round = v => Math.round(v * 10000) / 10000;

const worlds = [];
function world(levels = {}) {
    const w = buildWorld();
    assert.deepEqual(w.failures, [], "全pluginが本番順で読み込める");
    w.enterMap(4, 12, 25);                                                                     // 22〜27行目は横に広い通路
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
const centerCamera = w => player(w).center(player(w)._realX, player(w)._realY);               // 試験環境のカメラは置き直した主人公を追わないので、画面の中心を合わせる
// 敵を [距離, 向き(0=上・時計回り)] に置いて、照準を右(90度)へ向け、HP を戻す。ほかの敵は遠くへ。
function arrange(w, spots) {
    parkOthers(w, Object.keys(spots).map(Number));
    for (const [id, [r, degree]] of Object.entries(spots)) placePolar(w, Number(id), r, degree);
    centerCamera(w); aimDegree(w, 90, 4); resetHp(w);
}
function press(w, id) {
    const [code, keyCode] = KEYS[id];
    w.keyDown(code, keyCode); w.frames(1); w.keyUp(code, keyCode);
    const result = plain(FC(w).getLastResult());
    assert.deepEqual([result.ok, result.skillId], [true, id], `${code}: ${JSON.stringify(result)}`);
}
const INPUT = {
    J: w => { w.keyDown("KeyJ", 74); w.frames(1); w.keyUp("KeyJ", 74); },
    click: w => { const event = { button: 0, pageX: 700, pageY: 300, preventDefault() {} }; w.ctx.TouchInput._onMouseDown(event); w.frames(1); w.ctx.TouchInput._onMouseUp(event); }
};
// 音符を選ぶ: [種類, 何個目か, ラインに届く瞬間からのずれ(frame)]。ずれが判定の幅(前後6frame)より大きいと外れ。押下の結果を返す。
function pick(w, [kind, nth, offset = 0], input = "J") {
    const note = plain(LY(w).getNotes()).filter(n => n.kind === kind)[nth];
    const target = note.arrive + offset - 1;
    assert.ok(LY(w).getSession().frame <= target, "押す時刻を過ぎていない");
    while (LY(w).getSession().frame < target) w.frames(1);
    const before = plain(LY(w).getResults()).length;
    INPUT[input](w);
    const added = plain(LY(w).getResults()).slice(before);
    assert.equal(added.length, 1, `${input} の1回で、音符の入力は1回`);
    return added[0];
}
const brief = r => [r.hit, r.kind || null, r.wide === true, r.cleansed || 0];
const three = kind => [[kind, 0], [kind, 1], [kind, 2]];
// 病と精神安定を付けてから、竪琴を使い、指定の3回を押す
function perform(w, picks, input = "J") {
    for (const id of [DISEASE, CALM]) leader(w).addState(id);
    assert.deepEqual(states(w), [DISEASE, CALM]);
    press(w, LYRE);
    return picks.map(p => pick(w, p, input));
}

// 竪琴の場面: 敵3 = 半径5の中(左3マス)/ 敵4 = 半径の外で画面の中(右7マス)/ 敵5 = 画面の外(右12マス)
const LYRE_SPOTS = { 3: [3, 270], 4: [7, 90], 5: [12, 90] };
function lyreScene(levels) {
    const w = world(levels);
    arrange(w, LYRE_SPOTS);
    const screen = { left: w.ctx.$gameMap.displayX(), right: w.ctx.$gameMap.displayX() + w.ctx.Graphics.width / 48 };
    const x = id => w.ctx.$gameMap.event(id)._realX + 0.5;
    assert.ok(x(3) > screen.left && x(4) < screen.right && x(5) > screen.right, "敵3・4は画面の中、敵5は画面の外");
    const results = perform(w, three("plague"));
    const afterPlague = ENEMIES.slice(0, 3).map(id => w.ctx.ProjectRApolloStatus.has(w.ctx.ProjectRApolloStatus.targetKeyOfEvent(id), "lyre_plague"));
    const remaining = states(w);
    w.frames(40); resetHp(w); aimDegree(w, 90, 4);
    press(w, VOLLEY); w.frames(60);
    return plain({ presses: results.map(r => ({ wide: r.wide, enemies: r.enemies, cleansed: r.cleansed || 0, members: r.members })), diseased: afterPlague, states: remaining, golden: [3, 4, 5].map(id => lost(w, id)) });
}

// 月桂冠の場面: 敵3 = 右4マス(根の中)/ 敵4 = 右8マス(根の外)。主人公は動かさず、根が消えるまで見る
const LAUREL_SPOTS = { 3: [4, 90], 4: [8, 90] };
function laurelScene(levels) {
    const w = world(levels);
    arrange(w, LAUREL_SPOTS);
    leader(w).setHp(100);
    press(w, LAUREL);
    const rows = {}, hits = [];
    let previous = 0;
    for (let f = 1; f <= 480; f++) {
        w.frames(1);
        const total = lost(w, 3); if (total !== previous) { hits.push([f, total - previous]); previous = total; }
        if ([40, 130, 250, 430, 480].includes(f)) rows[f] = [lost(w, 3), lost(w, 4)];
    }
    return plain({ rows, hits, hp: leader(w).hp, patches: LW(w).getPatches().length, factor: factor(w) });
}
// 本物の移動キー(D)を 16frame 押して、右へ進んだ距離
function walk(w) {
    const x = player(w)._realX;
    w.keyDown("KeyD", 68); w.frames(16); w.keyUp("KeyD", 68); w.frames(1);
    return round(player(w)._realX - x);
}

const LV1 = { [LYRE]: 1, [LAUREL]: 1 }, LYRE2 = { [LYRE]: 2, [LAUREL]: 1 }, LAUREL2 = { [LYRE]: 1, [LAUREL]: 2 };

// ---------------------------------------------------------------- テスト ----------------------------------------------------------------
test("定義: 2技はフィールド戦闘の指輪の枠に入り、Lv2 で足される値はバランス表のとおり", () => {
    assert.deepEqual([balance[LYRE].levels["2"], balance[LAUREL].levels["2"]], [{ screenWide: 1, cleanse: 1 }, { speedBonus: 0.2, thornDamagePerSecond: 30 }]);
    const w = world({ [LYRE]: 2, [LAUREL]: 2 });
    assert.deepEqual([savedLevels(w)[LYRE], savedLevels(w)[LAUREL]], [2, 2]);
    assert.deepEqual([LY(w).config(2).screenWide, LY(w).config(2).cleanse, LY(w).config(1).screenWide, LY(w).config(1).cleanse], [true, true, false, false]);
    assert.deepEqual([LW(w).config(2).speedBonus, LW(w).config(2).thornDps, LW(w).config(1).speedBonus, LW(w).config(1).thornDps], [0.2, 30, 0, 0]);
});

test("竪琴: 同じ音符(病)を3回。Lv2 の3回目だけが画面の中の全部に届き(半径5の外の敵にも病。画面の外には届かない)、主人公の病の状態を解除する(精神安定は残る)。Lv1 は半径5の中だけで、解除しない", () => {
    const one = lyreScene(LV1), two = lyreScene(LYRE2);
    assert.deepEqual(one.presses.map(p => [p.wide, p.enemies, p.cleansed]), [[false, [3], 0], [false, [3], 0], [false, [3], 0]]);
    assert.deepEqual(two.presses.map(p => [p.wide, p.enemies, p.cleansed]), [[false, [3], 0], [false, [3], 0], [true, [3, 4], 1]]);
    assert.deepEqual([one.diseased, two.diseased], [[true, false, false], [true, true, false]]);
    assert.deepEqual([one.states, two.states], [[DISEASE, CALM], [CALM]]);
    assert.deepEqual(two.presses[2].members, ["player"], "味方は主人公だけ");
    // 病の効果が実際のダメージに乗る: 半径の外の敵4への黄金の矢(1本50)は、Lv2 だけ病の3段階分(+15%)で増える
    assert.deepEqual(one.golden, [0, 50, 0]);
    assert.deepEqual(two.golden, [0, 57, 0]);
});

test("竪琴: どの種類の音符でも、3回そろえると Lv2 の3回目は画面全体の扱いになり、状態を解除する。Lv1 はならない", () => {
    for (const kind of KINDS) {
        const one = world(LV1), two = world(LYRE2);
        arrange(one, LYRE_SPOTS); arrange(two, LYRE_SPOTS);
        assert.deepEqual(perform(one, three(kind)).map(brief), [[true, kind, false, 0], [true, kind, false, 0], [true, kind, false, 0]], kind + " Lv1");
        assert.deepEqual(perform(two, three(kind)).map(brief), [[true, kind, false, 0], [true, kind, false, 0], [true, kind, true, 1]], kind + " Lv2");
        assert.deepEqual([states(one), states(two)], [[DISEASE, CALM], [CALM]], kind);
    }
});

test("竪琴: Lv2 でも、種類が混ざる・3回のうち1回でも外すと、画面全体にならず、状態を解除しない", () => {
    const cases = {
        "3回目だけ違う種類": [["plague", 0], ["plague", 1], ["heal", 2]],
        "1回目を外す": [["plague", 0, 7], ["plague", 1], ["plague", 2]],
        "2回目を外す": [["plague", 0], ["plague", 1, 7], ["plague", 2]],
        "3回目を外す": [["plague", 0], ["plague", 1], ["plague", 2, 7]]
    };
    for (const [label, picks] of Object.entries(cases)) {
        const w = world(LYRE2); arrange(w, LYRE_SPOTS);
        const results = perform(w, picks);
        assert.deepEqual(results.map(r => [r.wide === true, r.cleansed || 0]), [[false, 0], [false, 0], [false, 0]], label);
        assert.equal(results.filter(r => !r.hit).length, label.includes("外す") ? 1 : 0, label);
        assert.deepEqual(states(w), [DISEASE, CALM], label);
        assert.equal(w.ctx.ProjectRApolloStatus.has(w.ctx.ProjectRApolloStatus.targetKeyOfEvent(4), "lyre_plague"), false, label + ": 半径の外の敵には届かない");
    }
});

test("竪琴: 左クリックでも、同じように音符を選べて、Lv2 の効果が出る。3回を使い切った後の左クリックは、音符の入力にならない", () => {
    const w = world(LYRE2); arrange(w, LYRE_SPOTS);
    const results = perform(w, three("heal"), "click");
    assert.deepEqual(results.map(brief), [[true, "heal", false, 0], [true, "heal", false, 0], [true, "heal", true, 1]]);
    assert.deepEqual(states(w), [CALM]);
    w.frames(5); INPUT.click(w); w.frames(2);
    assert.equal(LY(w).getResults().length, 3);
});

test("月桂冠: 根の上の移動は、Lv2 だけ +20%(本物の移動キーで、16frame に 1.0 → 1.2 マス)。使う前と、根が消えた後は同じ速さ", () => {
    const measure = levels => {
        const w = world(levels); parkOthers(w, []);
        const before = walk(w);
        press(w, LAUREL); w.frames(3);
        const onRoot = walk(w), onFactor = factor(w);
        w.frames(900);
        assert.equal(LW(w).getPatches().length, 0, "根は消えた");
        w.placePlayer(12, 25); w.frames(2);
        return [before, onRoot, onFactor, walk(w), factor(w)];
    };
    assert.deepEqual(measure(LV1), [1, 1, 1, 1, 1]);
    assert.deepEqual(measure(LAUREL2), [1, 1.2, 1.2, 1, 1]);
});

test("月桂冠: 根が残っていても、根の外へ出ると Lv2 の移動の +20% はすぐ外れ、根へ戻ると付く", () => {
    const w = world(LAUREL2); parkOthers(w, []);
    press(w, LAUREL);
    w.frames(300);
    w.placePlayer(15, 25); w.frames(3);                                                        // 根が増える期間の内側で3マス移動 → 新しい根(この根は、最初の根より後まで残る)
    assert.equal(LW(w).getPatches().length, 2);
    w.frames(135);                                                                             // 使ってから7秒を過ぎ、根は増えない。最初の根は消え、2つ目は残る
    const patches = plain(LW(w).getPatches());
    assert.deepEqual([patches.length, patches[0].x, LW(w).getStats().growFramesLeft], [1, 15.5, 0]);
    assert.equal(factor(w), 1.2, "根の中");
    w.placePlayer(25, 25); w.frames(2);                                                        // 根の中心から10マス
    assert.deepEqual([factor(w), LW(w).getPatches().length], [1, 1]);
    w.placePlayer(15, 25); w.frames(2);
    assert.equal(factor(w), 1.2, "戻ると付く");
});

test("月桂冠: 根の中の敵への継続ダメージは Lv2 だけ(30/秒 = 0.5秒ごとに15・7秒で210)。根の外の敵には当たらない。Lv1 の回復は、Lv2 でも同じ", () => {
    const one = laurelScene(LV1), two = laurelScene(LAUREL2);
    assert.deepEqual(Object.values(one.rows), Array(5).fill([0, 0]));
    assert.deepEqual(two.rows, { 40: [15, 0], 130: [60, 0], 250: [120, 0], 430: [210, 0], 480: [210, 0] });
    assert.ok(two.hits.length === 14 && two.hits.every(h => h[1] === 15), JSON.stringify(two.hits));
    const gaps = two.hits.slice(1).map((h, i) => h[0] - two.hits[i][0]);
    assert.ok(gaps.every(g => g === 30), "30frame ごと: " + gaps);
    assert.deepEqual([one.hp, one.patches, one.factor, two.patches, two.factor], [two.hp, 0, 1, 0, 1]);
    assert.ok(one.hp > 100, "回復している: " + one.hp);
});

test("月桂冠: 接触の扱いは「敵の中心が根の範囲(半径5)の中」。後から根に入った敵にもダメージが始まり、出ると止まる(体がぶつかる必要はない)", () => {
    const w = world(LAUREL2);
    arrange(w, { 4: [8, 90] });
    press(w, LAUREL); w.frames(90);
    assert.equal(lost(w, 4), 0, "外にいる間");
    placePolar(w, 4, 4.8, 90); w.frames(65);
    const inside = lost(w, 4);
    assert.ok(inside >= 30 && inside % 15 === 0, "入ると始まる: " + inside);
    placePolar(w, 4, 5.3, 90); w.frames(35);
    const left = lost(w, 4); w.frames(90);
    assert.ok(left - inside <= 15 && lost(w, 4) === left, `出ると止まる: ${inside} → ${left} → ${lost(w, 4)}`);
});

test("【特性テスト・不一致の記録。承認した仕様ではない】現在の動き: 月桂冠のカード定義は「壁越え いいえ」だが、根の継続ダメージは、壁の向こうの敵にも届く(距離だけで判定している)", () => {
    // 戦闘のコードは変えていない。直すと決めた場合は、この期待値を直す。
    for (const document of ["docs/ProjectR_ApolloLaurelWreath.md", "js/plugins/ProjectR_ApolloLaurelWreath.js"]) assert.ok(fs.readFileSync(path.resolve(__dirname, "..", document), "utf8").includes("壁越え いいえ"), document);
    const measure = levels => {
        const w = world(levels);
        w.placePlayer(18, 25); w.frames(2);
        parkOthers(w, [3, 4]);
        fx.placeEnemy(w, 3, 18.5, 29.5); fx.placeEnemy(w, 4, 18.5, 20.5);                          // 28行目と21行目は、この辺りが横一列の壁。敵3は下の壁の向こう、敵4は上の壁の向こう
        const from = player(w).centerPositionPoint();
        for (const to of [{ x: 18.5, y: 29.5 }, { x: 18.5, y: 20.5 }]) assert.equal(w.ctx.ProjectR.CombatOcclusion.firstBlockerBetween({ x: from.x, y: from.y }, to)?.kind, "tile", "間に壁がある " + to.y);
        resetHp(w); press(w, LAUREL); w.frames(480);
        return [lost(w, 3), lost(w, 4)];
    };
    assert.deepEqual(measure(LV1), [0, 0]);
    assert.deepEqual(measure(LAUREL2), [210, 210]);
});

test("もう片方の技は変わらない:竪琴だけを Lv2 にしても月桂冠の場面は同じ、月桂冠だけを Lv2 にしても竪琴の場面は同じ。戦闘で使っても、保存レベルは25技とも変わらない", () => {
    const lyreBase = lyreScene(LV1), laurelBase = laurelScene(LV1);
    assert.deepEqual(laurelScene(LYRE2), laurelBase);
    assert.deepEqual(lyreScene(LAUREL2), lyreBase);
    assert.notDeepEqual(lyreScene(LYRE2), lyreBase, "自身の場面は変わる(比較が働いている)");
    assert.notDeepEqual(laurelScene(LAUREL2), laurelBase);
    assert.ok(worlds.length > 10);
    for (const [w, before] of worlds) assert.deepEqual(savedLevels(w), before);
});

console.log(`passed ${passed}`);
