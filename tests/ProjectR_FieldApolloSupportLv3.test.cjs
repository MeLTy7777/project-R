"use strict";
// Stage 5-B4-4d: Apollo-4 の2技(竪琴・月桂冠)の Lv3 の効果が、フィールド戦闘で実際に効くかを、同じ条件の Lv2 と比べる。
// 実エンジン(実Map004 + 全plugin)。指輪ロードアウトの枠に入れ、本物のキー(X = 竪琴・C = 月桂冠・E = 黄金の矢)で使う。音符は本物の攻撃入力(J キー・左クリック)で選ぶ。
// 月桂冠の「敵の遠距離攻撃」は、製品の敵が撃つ弾はまだ無いので、本物の予約と実行の部品(ProjectREnemyAttack / ProjectRTestEnemies)で、本物のHendrixの弾を撃たせる。
// 乱数は固定し、ダメージのばらつきは中央値にする。戦闘のコードとバランスの値は変えない。
// 【暫定】竪琴 Lv3 の「5 回すべて同じ音符のときだけ画面全体・状態の解除」は、現在の実装の動きを記録したもので、承認した恒久の設計ではない(資料は「選べる回数 3→5」だけを定めている)。変える場合は、その2つのテストの期待値を直す。
// 扱わないもの: 味方(製品のフィールド戦闘に出る仲間はいない)・敵の AI が動いている状態・強敵やボス・実機(MZ)の見た目と操作感。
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
const TE = w => w.ctx.ProjectRTestEnemies, EA = w => w.ctx.ProjectREnemyAttack;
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
// 音符を選ぶ: [種類, 何個目か, ラインに届く瞬間からのずれ(frame)]。ずれが判定の幅(Lv1〜2は前後6frame・Lv3は前後4frame)より大きいと外れ。押下の結果を返す。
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
const same = (kind, n) => Array.from({ length: n }, (_, i) => [kind, i]);                      // 同じ種類の n 個(Lv1〜2 の最大は3・Lv3 の最大は5)
const pressCount = w => plain(LY(w).getLog()).filter(e => e.type === "press").length;
// 病と精神安定を付けてから、竪琴を使い、指定の回数を押す
function perform(w, picks, input = "J") {
    for (const id of [DISEASE, CALM]) leader(w).addState(id);
    assert.deepEqual(states(w), [DISEASE, CALM]);
    press(w, LYRE);
    return picks.map(p => pick(w, p, input));
}

// 竪琴の場面: 敵3 = 半径5の中(左3マス)/ 敵4 = 半径の外で画面の中(右7マス)/ 敵5 = 画面の外(右12マス)
const LYRE_SPOTS = { 3: [3, 270], 4: [7, 90], 5: [12, 90] };
function lyreScene(levels, picks = same("plague", 3)) {
    const w = world(levels);
    arrange(w, LYRE_SPOTS);
    const screen = { left: w.ctx.$gameMap.displayX(), right: w.ctx.$gameMap.displayX() + w.ctx.Graphics.width / 48 };
    const x = id => w.ctx.$gameMap.event(id)._realX + 0.5;
    assert.ok(x(3) > screen.left && x(4) < screen.right && x(5) > screen.right, "敵3・4は画面の中、敵5は画面の外");
    const results = perform(w, picks);
    const afterPlague = ENEMIES.slice(0, 3).map(id => w.ctx.ProjectRApolloStatus.has(w.ctx.ProjectRApolloStatus.targetKeyOfEvent(id), "lyre_plague"));
    const remaining = states(w);
    w.frames(40); resetHp(w); aimDegree(w, 90, 4);
    press(w, VOLLEY); w.frames(60);
    return plain({ presses: results.map(r => ({ wide: r.wide, enemies: r.enemies, cleansed: r.cleansed || 0, members: r.members })), diseased: afterPlague, states: remaining, golden: [3, 4, 5].map(id => lost(w, id)) });
}

// 月桂冠の場面(敵の弾なし): 敵3 = 右4マス(根の中)/ 敵4 = 右8マス(根の外)。主人公は動かさず、根が消えるまで見る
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
    return plain({ rows, hits, hp: leader(w).hp, patches: LW(w).getPatches().length, walls: LW(w).getWalls().length, factor: factor(w) });
}
// 本物の移動キー(D)を 16frame 押して、右へ進んだ距離
function walk(w) {
    const x = player(w)._realX;
    w.keyDown("KeyD", 68); w.frames(16); w.keyUp("KeyD", 68); w.frames(1);
    return round(player(w)._realX - x);
}

// 月桂冠の「敵の遠距離攻撃」の場面。敵3 が、本物の予約(溜め20frame)→ 実行で、本物のHendrixの弾を撃つ。主人公は満タンから始める(回復と区別するため、ダメージは「軽減後の本物の値」で見る)。
// options: cast(月桂冠を使うか)/ distance(敵3 の距離。右へ置く)/ growSeconds(根が増える時間の上書き。0 で、使った場所だけ)/ wait(使ってから撃つまでの frame)
function boltScene(levels, { cast = true, distance = 12, growSeconds = null, wait = 5, melee = false } = {}) {
    const w = world(levels);
    parkOthers(w, [3]);
    if (growSeconds !== null) w.ctx.ProjectRCardBalance.setOverride(LAUREL, "constant", "growSeconds", growSeconds);
    placePolar(w, 3, distance, 90); centerCamera(w); resetHp(w);
    if (melee) { placePolar(w, 3, 1, 90); assert.equal(plain(TE(w).attach(3, "melee", { windupFrames: 10 })).ok, true); }
    else assert.equal(plain(TE(w).attach(3, "ranged", { windupFrames: 20 })).ok, true);
    leader(w).setHp(leader(w).mhp);
    if (cast) press(w, LAUREL);
    w.frames(wait);
    return w;
}
// 1回撃たせて、弾が消えるまで(最大 400frame)待つ。主人公の失ったHPと、結果を返す。
function shoot(w, id = 3) {
    const hp0 = leader(w).hp, a = plain(TE(w).attackNow(id));
    assert.equal(a.ok, true, JSON.stringify(a));
    let projectile = null;
    for (let i = 0; i < 400; i++) {
        w.frames(1);
        const o = EA(w).getOutcome(a.id);
        if (o && o.state === "fired" && projectile === null) projectile = o.projectileId;
        const bolt = projectile !== null ? w.ctx.$gameMap.event(projectile) : null;
        if (projectile !== null && (!bolt || bolt._erased)) break;
    }
    const outcome = plain(EA(w).getOutcome(a.id));
    assert.equal(outcome.state, "fired", JSON.stringify(outcome));
    return { lost: hp0 - leader(w).hp, damaged: outcome.damaged === true, projectile, stats: plain(LW(w).getStats()), walls: plain(LW(w).getWalls()) };
}
const blockedLog = w => plain(LW(w).getLog()).filter(e => e.type === "blocked");

const LV1 = { [LYRE]: 1, [LAUREL]: 1 }, LYRE2 = { [LYRE]: 2, [LAUREL]: 1 }, LYRE3 = { [LYRE]: 3, [LAUREL]: 1 };
const LAUREL2 = { [LYRE]: 1, [LAUREL]: 2 }, LAUREL3 = { [LYRE]: 1, [LAUREL]: 3 };

// ---------------------------------------------------------------- 竪琴 ----------------------------------------------------------------
test("定義: 2技はフィールド戦闘の指輪の枠に入り、Lv3 で足される値はバランス表のとおり(竪琴は選べる回数 3→5 だけ・月桂冠は壁だけ)。Lv3 は Lv2 の効果を引き継ぐ", () => {
    assert.deepEqual([balance[LYRE].levels["3"], balance[LAUREL].levels["3"]], [{ maxPresses: 5 }, { projectileWall: 1 }]);
    const w = world({ [LYRE]: 3, [LAUREL]: 3 });
    assert.deepEqual([savedLevels(w)[LYRE], savedLevels(w)[LAUREL]], [3, 3]);
    const cfg = level => plain(LY(w).config(level));
    assert.deepEqual([1, 2, 3].map(l => cfg(l).maxPresses), [3, 3, 5]);
    assert.deepEqual([1, 2, 3].map(l => [cfg(l).screenWide, cfg(l).cleanse]), [[false, false], [true, true], [true, true]], "Lv3 は Lv2 の「画面全体・状態の解除」を引き継ぐ");
    assert.deepEqual([1, 2, 3].map(l => cfg(l).rhythmSeconds), [3, 3, 3], "3 秒の演奏は変わらない");
    const lw = level => plain(LW(w).config(level));
    assert.deepEqual([1, 2, 3].map(l => lw(l).wall), [false, false, true]);
    assert.deepEqual([lw(3).wallSeconds, lw(3).wallRadius, lw(3).radius, lw(3).speedBonus, lw(3).thornDps, lw(3).healPerSecond], [1.5, 0.8, 5, 0.2, 30, 50], "Lv3 は Lv1〜2 を引き継ぐ");
});

test("竪琴の音符: 3 秒の間に選べる回数は Lv1〜2 の 3 → Lv3 の 5。Lv3 は音符が 12 → 20 個(4 種が 5 個ずつ。9frame おき)で、判定の幅は前後 6 → 4frame。最後の音符も、演奏の 3 秒の中に届く", () => {
    const grid = levels => {
        const w = world(levels); arrange(w, LYRE_SPOTS);
        press(w, LYRE);
        const session = plain(LY(w).getSession()), notes = plain(LY(w).getNotes()), start = session.frame;
        let n = 0; while (LY(w).getSession() && n < 400) { w.frames(1); n++; }
        return { maxPresses: session.maxPresses, notes: notes.length, perKind: KINDS.map(k => notes.filter(x => x.kind === k).length), first: notes[0].arrive, last: notes[notes.length - 1].arrive,
            gaps: [...new Set(notes.slice(1).map((x, i) => x.arrive - notes[i].arrive))].sort((a, b) => a - b), end: start + n, window: plain(LY(w).config(session.level)).windowFrames };
    };
    const lv2 = grid(LYRE2), lv3 = grid(LYRE3);
    assert.deepEqual(lv2, { maxPresses: 3, notes: 12, perKind: [3, 3, 3, 3], first: 36, last: 201, gaps: [15], end: 237, window: 6 });
    assert.deepEqual(lv3, { maxPresses: 5, notes: 20, perKind: [5, 5, 5, 5], first: 36, last: 207, gaps: [9], end: 237, window: 4 });
    assert.ok((lv3.last - lv3.first) / 60 <= 3 && (lv3.end - 36) / 60 >= 3, "最初の音符から最後の音符まで 3 秒以内(2.85 秒)。演奏は届くまでの 0.6 秒の後の 3 秒を含む");
    assert.deepEqual(grid(LV1), { ...lv2, window: 6 }, "Lv1 の音符は Lv2 と同じ");
});

test("【暫定の実装・承認した設計ではない】竪琴: Lv3 は同じ音符を 5 回そろえた 5 回目だけが画面の中の全部に届き、主人公の病の状態を解除する(精神安定は残る)。4 回目までは半径5の中だけ。3 回で止めても画面全体にならない(Lv2 は 3 回目)", () => {
    for (const kind of KINDS) {
        const lv3 = world(LYRE3), lv2 = world(LYRE2), stop3 = world(LYRE3);
        arrange(lv3, LYRE_SPOTS); arrange(lv2, LYRE_SPOTS); arrange(stop3, LYRE_SPOTS);
        assert.deepEqual(perform(lv3, same(kind, 5)).map(brief), [[true, kind, false, 0], [true, kind, false, 0], [true, kind, false, 0], [true, kind, false, 0], [true, kind, true, 1]], kind + " Lv3");
        assert.deepEqual(perform(lv2, same(kind, 3)).map(brief), [[true, kind, false, 0], [true, kind, false, 0], [true, kind, true, 1]], kind + " Lv2");
        assert.deepEqual(perform(stop3, same(kind, 3)).map(brief), [[true, kind, false, 0], [true, kind, false, 0], [true, kind, false, 0]], kind + " Lv3 を 3 回で止める");
        assert.deepEqual([states(lv3), states(lv2), states(stop3)], [[CALM], [CALM], [DISEASE, CALM]], kind);
    }
    const lv3 = lyreScene(LYRE3, same("plague", 5)), lv2 = lyreScene(LYRE2, same("plague", 3)), stop3 = lyreScene(LYRE3, same("plague", 3));
    assert.deepEqual(lv3.presses.map(p => [p.wide, p.enemies, p.cleansed]), [[false, [3], 0], [false, [3], 0], [false, [3], 0], [false, [3], 0], [true, [3, 4], 1]]);
    assert.deepEqual(lv2.presses.map(p => [p.wide, p.enemies, p.cleansed]), [[false, [3], 0], [false, [3], 0], [true, [3, 4], 1]]);
    assert.deepEqual(stop3.presses.map(p => [p.wide, p.enemies]), [[false, [3]], [false, [3]], [false, [3]]]);
    assert.deepEqual([lv3.diseased, lv2.diseased, stop3.diseased], [[true, true, false], [true, true, false], [true, false, false]], "画面の外の敵5 には届かない");
    assert.deepEqual(lv3.presses[4].members, ["player"], "味方は主人公だけ");
    // 病の効果が実際のダメージに乗る: 半径の外の敵4への黄金の矢(1本50)は、重なりの数だけ増える(Lv2 は 3 段階 +15%・Lv3 は 5 段階 +25%。端数は四捨五入の差が出る)
    assert.deepEqual([lv2.golden, lv3.golden, stop3.golden], [[0, 57, 0], [0, 63, 0], [0, 50, 0]]);
});

test("竪琴の入力の境目: 最大回数を使い切った後の入力は音符にならない(Lv3 は 6 回目・Lv2 は 4 回目)。外した入力も 1 回に数える。判定の幅は Lv3 が前後 4frame・Lv2 が前後 6frame。同じ音符は 2 度選べない", () => {
    const lv3 = world(LYRE3), lv2 = world(LYRE2);
    arrange(lv3, LYRE_SPOTS); arrange(lv2, LYRE_SPOTS);
    perform(lv3, same("plague", 5)); perform(lv2, same("plague", 3));
    for (const [w, max] of [[lv3, 5], [lv2, 3]]) {
        const before = pressCount(w);
        w.frames(6); INPUT.J(w); w.frames(3); INPUT.click(w); w.frames(3);
        assert.deepEqual([plain(LY(w).getResults()).length, pressCount(w), plain(LY(w).getSession()).presses], [max, before, max], `${max} 回の後の入力は数えない`);
    }
    // 外した入力も 1 回を使う: 4 回そろえて、1 回外すと、5 回目の「全部同じ」にならない
    const missed = world(LYRE3); arrange(missed, LYRE_SPOTS);
    const rs = perform(missed, [...same("plague", 4), ["plague", 4, 5]]);
    assert.deepEqual(rs.map(brief), [[true, "plague", false, 0], [true, "plague", false, 0], [true, "plague", false, 0], [true, "plague", false, 0], [false, null, false, 0]]);
    assert.deepEqual([rs[4].reason, states(missed)], ["timing", [DISEASE, CALM]], "画面全体にならず、状態も解除しない");
    assert.deepEqual([rs[4].press, plain(LY(missed).getSession()).presses], [5, 5], "外した入力も 5 回の 1 回に数える");
    // 外した入力が 1 回を使うので、最初に外すと、残りは 4 回(全部同じ種類でも 5 回にならない)
    const early = world(LYRE3); arrange(early, LYRE_SPOTS);
    const re = perform(early, [["attack", 0, -5], ...same("plague", 4)]);
    assert.deepEqual([re[0].hit, re.map(r => r.press), re.some(r => r.wide === true)], [false, [1, 2, 3, 4, 5], false]);
    // 種類が 1 つでも違うと、5 回目でも画面全体にならない
    const mixed = world(LYRE3); arrange(mixed, LYRE_SPOTS);
    assert.deepEqual(perform(mixed, [...same("plague", 4), ["heal", 4]]).map(r => r.wide === true), [false, false, false, false, false]);
    assert.deepEqual(states(mixed), [DISEASE, CALM]);
    // 判定の幅: Lv3 は ±4 まで当たり ±5 は外れ / Lv2 は ±6 まで当たり ±7 は外れ(幅の端でも、5 回(3 回)すべて当たれば、そろえた扱いになる)
    const edge3 = world(LYRE3); arrange(edge3, LYRE_SPOTS);
    const r3 = perform(edge3, [["plague", 0, 4], ["plague", 1, -4], ["plague", 2, 0], ["plague", 3, 4], ["plague", 4, -4]]);
    assert.deepEqual([r3.map(r => r.offset), r3.map(r => r.hit), r3[4].wide, states(edge3)], [[4, -4, 0, 4, -4], [true, true, true, true, true], true, [CALM]]);
    const edge2 = world(LYRE2); arrange(edge2, LYRE_SPOTS);
    const r2 = perform(edge2, [["plague", 0, 6], ["plague", 1, -6], ["plague", 2, 6]]);
    assert.deepEqual([r2.map(r => r.offset), r2.map(r => r.hit), r2[2].wide], [[6, -6, 6], [true, true, true], true]);
    for (const [levels, spot] of [[LYRE3, ["attack", 0, -5]], [LYRE3, ["plague", 4, 5]], [LYRE2, ["plague", 0, 7]], [LYRE2, ["plague", 0, -7]]]) {     // Lv3 は最初の音符の 5frame 前・最後の音符の 5frame 後(その外側には隣の音符が無い)
        const w = world(levels); arrange(w, LYRE_SPOTS);
        const [r] = perform(w, [spot]);
        assert.deepEqual([r.hit, r.reason], [false, "timing"], `Lv${levels[LYRE]} ${spot}`);
    }
    // Lv3 は音符の間隔(9frame)が判定の幅の 2 倍(4+4)に 1frame 足りるだけなので、間のどこを押しても、どれかの音符に当たる。5frame ずれると、隣の音符(別の種類)を選んでしまう
    const slip = world(LYRE3); arrange(slip, LYRE_SPOTS);
    perform(slip, []);
    const later = pick(slip, ["plague", 0, 5]);
    assert.deepEqual([later.hit, later.kind, later.offset, later.index], [true, "attack", -4, 4], "plague の 5frame 後 = 次の音符(attack)の 4frame 前");
    const slip2 = world(LYRE3); arrange(slip2, LYRE_SPOTS);
    perform(slip2, []);
    const back = pick(slip2, ["plague", 0, -5]);
    assert.deepEqual([back.hit, back.kind, back.offset, back.index], [true, "heal", 4, 2], "plague の 5frame 前 = 前の音符(heal)の 4frame 後");
    // 同じ音符は 2 度選べない(連続で 2 回押すと、2 回目は隣の音符が遠すぎて外れ)
    const twice = world(LYRE3); arrange(twice, LYRE_SPOTS);
    perform(twice, [["plague", 0]]);
    twice.frames(2); INPUT.J(twice);
    const results = plain(LY(twice).getResults());
    assert.deepEqual([results.length, results[1].hit, results[1].reason], [2, false, "timing"]);
});

test("【暫定の実装・承認した設計ではない】竪琴: 左クリックでも、Lv3 の 5 回を選べて、画面全体の効果が出る(5 回目)。4 種類のどれでも同じ", () => {
    const w = world(LYRE3); arrange(w, LYRE_SPOTS);
    const results = perform(w, same("heal", 5), "click");
    assert.deepEqual(results.map(brief), [[true, "heal", false, 0], [true, "heal", false, 0], [true, "heal", false, 0], [true, "heal", false, 0], [true, "heal", true, 1]]);
    assert.deepEqual(states(w), [CALM]);
});

test("竪琴: 重ねられる数も 5 まで増える。火力 = 攻撃力・魔力の倍率が 1.1 → 1.5・速度 = 移動 +10% ずつで 1.5・回復 = 1 回 100 ずつ・病 = 受けるダメージ 5%・弱点 3% ずつ(Lv2 は 3 回で 1.3 など)", () => {
    const run = (levels, kind, n) => {
        const w = world(levels); arrange(w, LYRE_SPOTS);
        const results = perform(w, same(kind, n));
        return { results, w };
    };
    const lv3 = run(LYRE3, "attack", 5), lv2 = run(LYRE2, "attack", 3);
    assert.deepEqual(lv3.results.map(r => round(r.attackRate)), [1.1, 1.2, 1.3, 1.4, 1.5]);
    assert.deepEqual([round(leader(lv3.w).paramRate(2)), round(leader(lv2.w).paramRate(2))], [1.5, 1.3], "攻撃力の倍率に実際に掛かる");
    const speed3 = run(LYRE3, "speed", 5), speed2 = run(LYRE2, "speed", 3);
    assert.deepEqual([round(factor(speed3.w)), round(factor(speed2.w))], [1.5, 1.3], "移動速度に実際に掛かる");
    const plague3 = run(LYRE3, "plague", 5);
    assert.deepEqual(plague3.results.map(r => r.plagueStacks), [1, 2, 3, 4, 5]);
    const heal3 = world(LYRE3), heal2 = world(LYRE2);
    for (const w of [heal3, heal2]) arrange(w, LYRE_SPOTS);
    leader(heal3).setHp(1); leader(heal2).setHp(1);
    const h3 = perform(heal3, same("heal", 5)).map(r => r.healed), h2 = perform(heal2, same("heal", 3)).map(r => r.healed);
    assert.deepEqual([h3.slice(0, 3), h2.slice(0, 3)], [[100, 100, 100], [100, 100, 100]], "1 回ごとに 100(満タンまで)");
    assert.ok(h3.length === 5 && h2.length === 3 && leader(heal3).hp >= leader(heal2).hp, `回復: ${h3} / ${h2}`);
});

// ---------------------------------------------------------------- 月桂冠 ----------------------------------------------------------------
test("月桂冠: 敵の遠距離攻撃(本物の弾)は、根の範囲(半径5)に入った瞬間に消える。根の壁(1.5 秒)ができ、主人公はダメージを受けない。壁は 1.5 秒で消える", () => {
    const w = boltScene(LAUREL3);
    const center = player(w).centerPositionPoint();
    const r = shoot(w);
    assert.deepEqual([r.lost, r.damaged, r.stats.blocked, r.walls.length], [0, false, 1, 1], JSON.stringify(r));
    const wall = r.walls[0], distance = Math.hypot(wall.x - center.x, wall.y - center.y);
    assert.ok(Math.abs(distance - 5) < 0.3, "壁は根の範囲のふち(中心から 5 マス)にできる: " + distance);
    assert.ok(wall.framesLeft > 0 && wall.framesLeft <= 90, "壁の残り: " + wall.framesLeft);
    assert.deepEqual(blockedLog(w).map(e => [e.eventId, e.wall]), [[r.projectile, false]], "防いだのは、敵の弾 1 つ(根に入って消えた)");
    const bolt = w.ctx.$gameMap.event(r.projectile);
    assert.ok(!bolt || bolt._erased, "弾は残らない");
    w.frames(wall.framesLeft + 2);
    assert.equal(plain(LW(w).getWalls()).length, 0, "壁は 1.5 秒で消える");
    assert.equal(plain(LW(w).getPatches()).length, 1, "根はまだある(7 秒)");
});

test("月桂冠: 防げない場合 = Lv2 で使った・Lv3 でも使っていない・根が消えた後・根の外にいるとき・近接の攻撃は、主人公に届いてダメージを受ける(防いだ数も壁もない)", () => {
    const hit = (label, r, hurt = true) => assert.deepEqual([r.damaged, hurt ? r.lost > 0 : true, r.stats.blocked, r.walls.length], [true, true, 0, 0], label + " " + JSON.stringify(r));
    hit("Lv2 で使う", shoot(boltScene(LAUREL2)));
    hit("Lv3 で使わない", shoot(boltScene(LAUREL3, { cast: false })));
    const expired = boltScene(LAUREL3, { wait: 480 });                                         // 7 秒(420frame)で根は消える
    assert.equal(plain(LW(expired).getPatches()).length, 0, "根は消えた");
    hit("根が消えた後", shoot(expired));
    // 根の外: 根が増えない設定(0 秒)で使い、そのまま 10 マス右へ移動した主人公へ、さらに右 6 マスの敵が撃つ(弾の通り道は根の範囲の外)
    const away = boltScene(LAUREL3, { growSeconds: 0, distance: 6 });
    away.placePlayer(22, 25); centerCamera(away); parkOthers(away, [3]); placePolar(away, 3, 6, 90); away.frames(3);
    assert.deepEqual([plain(LW(away).getPatches()).length, plain(LW(away).getPatches())[0].x], [1, 12.5], "根は使った場所だけ");
    hit("根の外に出た主人公", shoot(away));
    // 近接(判定のEvent)は弾ではないので、根の中でも防がない
    hit("近接(根の回復で、待っている間に戻るので、ダメージを受けたことは「当たった」記録で見る)", shoot(boltScene(LAUREL3, { melee: true })), false);
});

test("月桂冠: 壁が立っている間に続けて撃たれた弾も(根の中でも壁の近くでも)消える。壁は増えない。壁が消えた後の弾は、また根の範囲で止められ、新しい壁ができる", () => {
    const w = boltScene(LAUREL3);
    parkOthers(w, [3, 4]); placePolar(w, 4, 12, 90);                                           // 敵4 も同じ場所から撃つ。敵3 の 30frame(約 2 マス)後ろを弾が追う
    assert.equal(plain(TE(w).attach(4, "ranged", { windupFrames: 20 })).ok, true);
    const hp0 = leader(w).hp, ids = [TE(w).attackNow(3), (w.frames(30), TE(w).attackNow(4))].map(r => plain(r).id);
    for (let i = 0; i < 500 && ids.some(id => !EA(w).getOutcome(id) || (w.ctx.$gameMap.event(EA(w).getOutcome(id).projectileId) && !w.ctx.$gameMap.event(EA(w).getOutcome(id).projectileId)._erased)); i++) w.frames(1);
    const outcomes = ids.map(id => plain(EA(w).getOutcome(id)));
    assert.deepEqual([outcomes.map(o => o.state), outcomes.some(o => o.damaged === true), leader(w).hp - hp0], [["fired", "fired"], false, 0], "2 発とも防ぐ(ダメージなし)");
    const first = plain(LW(w).getWalls());
    assert.deepEqual([plain(LW(w).getStats()).blocked, first.length], [2, 1], "2 発を防いだが、壁は 1 つのまま");
    assert.deepEqual(blockedLog(w).map(e => [e.eventId, e.wall]), [[outcomes[0].projectileId, false], [outcomes[1].projectileId, true]], "1 発目は根の範囲で止まって壁を作り、2 発目はその壁に防がれた(新しい壁は作らない)");
    w.frames(first[0].framesLeft + 5);                                                          // 壁が消える(根は残っている)
    assert.deepEqual([plain(LW(w).getWalls()).length, plain(LW(w).getPatches()).length], [0, 1]);
    const third = shoot(w);
    assert.deepEqual([third.lost, third.damaged, third.stats.blocked, third.walls.length], [0, false, 3, 1], JSON.stringify(third));
    assert.notEqual(third.walls[0].id, first[0].id, "壁が消えた後の弾は、根の範囲で止められ、新しい壁ができる");
    assert.deepEqual(blockedLog(w).map(e => e.wall), [false, true, false]);
});

test("月桂冠: Lv3 は Lv2 の効果を引き継ぐ(根の上の移動 +20%・敵への継続ダメージ 30/秒)。弾を撃たない敵では、Lv2 と同じ結果", () => {
    const measure = levels => {
        const w = world(levels); parkOthers(w, []);
        const before = walk(w);
        press(w, LAUREL); w.frames(3);
        const onRoot = walk(w), onFactor = factor(w);
        return [before, onRoot, round(onFactor)];
    };
    assert.deepEqual([measure(LAUREL2), measure(LAUREL3)], [[1, 1.2, 1.2], [1, 1.2, 1.2]]);
    const two = laurelScene(LAUREL2), three = laurelScene(LAUREL3);
    assert.deepEqual(three, two, "敵の弾が無ければ、Lv3 の壁は何も起こさない");
    assert.deepEqual(three.rows, { 40: [15, 0], 130: [60, 0], 250: [120, 0], 430: [210, 0], 480: [210, 0] });
});

test("もう片方の技は変わらない: 竪琴だけを Lv3 にしても月桂冠の場面は同じ、月桂冠だけを Lv3 にしても竪琴の場面は同じ。戦闘で使っても、保存レベルは25技とも変わらない", () => {
    const lyreBase = lyreScene(LV1), laurelBase = laurelScene(LV1);
    assert.deepEqual(laurelScene(LYRE3), laurelBase);
    assert.deepEqual(lyreScene(LAUREL3), lyreBase);
    assert.notDeepEqual(lyreScene(LYRE3, same("plague", 5)), lyreBase, "自身の場面は変わる(比較が働いている)");
    const bolt1 = shoot(boltScene(LV1)), bolt3 = shoot(boltScene(LAUREL3));
    assert.notDeepEqual([bolt1.damaged, bolt1.stats.blocked], [bolt3.damaged, bolt3.stats.blocked], "月桂冠の自身の場面は変わる");
    assert.ok(worlds.length > 20);
    for (const [w, before] of worlds) assert.deepEqual(savedLevels(w), before);
});

console.log(`passed ${passed}`);
