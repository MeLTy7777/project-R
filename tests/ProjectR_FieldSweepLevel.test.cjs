"use strict";
// Stage 5-B4-0e: フィールド版の薙ぎ払い(指輪ロードアウトの hermes_sweep の3段コンボ)のレベル効果。
//   Lv1 = 3段コンボのまま / Lv2 = 3段目を扇の先端に当てると +50(敵ごとに1回。クリティカルなどの倍率の後) / Lv3 = さらに全3段の自然なクリティカル率 x1.5(加算の効果より先。上限100%)。
//   +50 はフィールド版だけの値(カード版の設定とは独立)。
// 実エンジン(実Map004 + 全plugin)。主な確認は、本物のマウスのイベント(TouchInput の押す・離す)→ Hendrix の攻撃(共通イベント1の予約)→ FieldCombat → SwordSystem → ダメージ の経路を通す。
// 実機(MZ)の見た目・操作感は Node では扱わない。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const fx = require("./ProjectR_HermesB1Fixture.cjs");
const { buildWorld, plain, attachHpBars, placePolar, parkOthers, aimDegree, lost, resetHp, barHp, player, ENEMIES, HP } = fx;

let passed = 0;
function test(name, fn) { fn(); console.log(`ok ${++passed} - ${name}`); }

const SWEEP = "hermes_sweep";
const TARGET = ENEMIES[1];                       // 1体だけを相手にするときの敵(Event 4)
const INNER = 1.5, TIP = 3.5;                    // プレイヤー中心からの距離(タイル)。3.5 は扇の先端(外側1マス)に触れる
const FC = w => w.ctx.ProjectRFieldCombat, D = w => w.ctx.ProjectRCardDeck, RL = w => w.ctx.ProjectRRingLoadout, SW = w => w.ctx.ProjectRSwordSystem;
const frames = (w, n) => { for (let i = 0; i < n; i++) w.frames(1); };

// 乱数を固定し、ダメージのばらつきは中央値にする。回避(< 敵のEVA 0.05)とクリティカル(< 確率)の抽選は、固定した値で決まる。
const fix = (w, random) => w.run(`Math.random = () => ${random}; Game_Action.prototype.applyVariance = function(damage) { return damage; };`);

function ringWorld({ level = 1, slots = { lmb: SWEEP }, levels = {}, rings = ["hermes"], source = "auto", random = 0.999, criAdd = 0, cevAdd = 0, begin = true } = {}) {
    const w = buildWorld();
    assert.deepEqual(w.failures, [], "全pluginが本番順で読み込める");
    w.enterMap(4, 12, 25);
    w.frames(3);
    screenGeometry(w);
    w.mouse(700, 300);
    FC(w).setLoadoutSource(source);
    for (const ring of rings) assert.equal(D(w).assignRingToPlayer(ring).ok, true, ring);
    assert.equal(D(w).setCardLevel(SWEEP, level).ok, true);
    for (const [id, lv] of Object.entries(levels)) assert.equal(D(w).setCardLevel(id, lv).ok, true, id);
    if (source === "auto") {
        for (const ring of rings) assert.equal(RL(w).equipRing(ring).ok, true, "equip " + ring);
        for (const [slot, id] of Object.entries(slots)) assert.equal(RL(w).setSkill(slot, id).ok, true, slot + "=" + id);
    }
    if (criAdd) w.ctx.$dataClasses[w.ctx.$gameParty.leader()._classId].traits.push({ code: 22, dataId: 2, value: criAdd });
    attachHpBars(w, ENEMIES, HP);
    if (cevAdd) for (const data of new Set(ENEMIES.map(id => w.ctx.SgetBattlerForH(w.ctx.$gameMap.event(id)).enemy()))) data.traits.push({ code: 22, dataId: 3, value: cevAdd });
    if (random !== null) fix(w, random);
    if (begin) { const b = FC(w).begin(); assert.equal(b.ok, true, JSON.stringify(b)); frames(w, 2); }
    return w;
}

// ハーネスには画面(canvas)がないので、座標の変換に要る値だけを置く(左上 0,0・拡大率1 = ページの座標がそのままゲーム画面の座標)。無いとマウスの座標がすべて 0,0 になる。
function screenGeometry(w) { w.ctx.Graphics._canvas = { offsetLeft: 0, offsetTop: 0 }; w.ctx.Graphics._realScale = 1; }
// 本物のマウスのイベント(MZ の TouchInput が DOM から受け取るのと同じ形)。座標は、いまの照準の位置。
const mouseEvent = w => ({ button: 0, pageX: w.ctx.TouchInput._x, pageY: w.ctx.TouchInput._y, preventDefault() {} });
const mouseDown = w => w.ctx.TouchInput._onMouseDown(mouseEvent(w));
const mouseUp = w => w.ctx.TouchInput._onMouseUp(mouseEvent(w));

// 敵を置く: spots = [[距離, 向き(0=上・時計回り)], ...]。照準は上(0度)。戻り値は敵のEvent ID。
function arrange(w, spots, ids = null) {
    const used = ids || (spots.length === 1 ? [TARGET] : ENEMIES.slice(0, spots.length));
    parkOthers(w, used);
    spots.forEach(([r, degree], i) => placePolar(w, used[i], r, degree));
    aimDegree(w, 0, 3);
    resetHp(w);
    return used;
}
const base = (w, id = TARGET) => w.ctx.$gameParty.leader().atk * 4 - w.ctx.SgetBattlerForH(w.ctx.$gameMap.event(id)).def * 2;
const FIELD_TIP = 50;                            // フィールド版の先端の追加(カード版の設定から読まず、期待値もここに固定する)
const hitLog = w => plain(w.ctx.ProjectRCardModifiers.getWeaponHitLog()).filter(e => e.type === "hit");
const logSeq = w => Math.max(0, ...w.ctx.ProjectRCardModifiers.getWeaponHitLog().map(e => e.seq));

// マウスを1回クリックして、命中まで待つ。斬撃が1回出たことも確かめる。
function mouseSwing(w) {
    const before = SW(w).status().swings;
    mouseDown(w); frames(w, 2); mouseUp(w); frames(w, 22);
    assert.equal(SW(w).status().swings, before + 1, "クリック1回で斬撃が1回");
    const degree = SW(w).status().last.degree;
    assert.ok(Math.min(degree, 360 - degree) < 1, "マウスの狙い(上 = 0度)の向きに振る: " + degree);
}
// 本物のマウスで3段コンボ。spots の敵ごとのダメージを、段ごとに返す。beforeStep[段] はその段の直前に実行する。
function mouseCombo(w, spots, beforeStep = {}) {
    const damage = [], chance = [], flats = [];
    for (let step = 1; step <= 3; step++) {
        const ids = arrange(w, spots);
        if (beforeStep[step]) { beforeStep[step](w); arrange(w, spots); }
        const seq = logSeq(w);
        mouseSwing(w);
        assert.equal(FC(w).getComboState().last.step, step, "段が進む");
        damage.push(ids.map(id => lost(w, id)));
        const entries = hitLog(w).filter(e => e.seq > seq);
        chance.push(entries.length ? entries[entries.length - 1].critChance : null);
        flats.push(entries.filter(e => e.flat > 0).map(e => e.eventId));
    }
    frames(w, 40);                                // 受付時間(0.5秒 / 0.8秒)を過ぎて、次は1段目から
    return { damage, chance, flats, one: damage.map(row => row[0]) };
}
const near = (actual, expected, message) => assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, `${message}: ${actual} != ${expected}`);

test("実入力 Lv1〜3(クリティカルなし): 内側は全レベルで同じ3段コンボ。先端は Lv2・Lv3 の3段目だけ +50(2倍にならない)。Lv1 は何も足さない", () => {
    for (const level of [1, 2, 3]) {
        const w = ringWorld({ level }), b = base(w), t = FIELD_TIP;
        assert.deepEqual(mouseCombo(w, [[INNER, 0]]).one, [b, b, b * 2], `Lv${level} 内側`);
        const tip = mouseCombo(w, [[TIP, 0]]);
        assert.deepEqual(tip.one, [b, b, b * 2 + (level >= 2 ? t : 0)], `Lv${level} 先端`);
        assert.deepEqual(tip.flats.map(f => f.length), [0, 0, level >= 2 ? 1 : 0], `Lv${level} 追加は3段目だけ1回`);
    }
});

test("実入力 クリティカル: Lv3 は全3段が自然な率10% x 1.5 = 15%(境界の乱数)。Lv1・Lv2 は10%のまま。+50はクリティカル倍率の後で、3倍にならない", () => {
    for (const [random, expect] of [[0.099, [true, true, true]], [0.101, [false, false, true]], [0.149, [false, false, true]], [0.151, [false, false, false]]]) {
        const [naturalCrit, , boostedCrit] = expect;
        for (const level of [1, 2, 3]) {
            const w = ringWorld({ level, random }), b = base(w), crit = level >= 3 ? boostedCrit : naturalCrit, m = crit ? 3 : 1;
            assert.deepEqual(mouseCombo(w, [[INNER, 0]]).one, [b * m, b * m, b * 2 * m], `乱数${random} Lv${level} 内側`);
            const tip = mouseCombo(w, [[TIP, 0]]);
            assert.deepEqual(tip.one, [b * m, b * m, b * 2 * m + (level >= 2 ? 50 : 0)], `乱数${random} Lv${level} 先端`);
            if (level >= 3) tip.chance.forEach((c, i) => near(c, 0.15, `Lv3 ${i + 1}段目の実効率`));
        }
    }
});

test("回避された斬撃には +50 も付かない", () => {
    const w = ringWorld({ level: 3, random: 0.01 });
    assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, [0, 0, 0]);
});

test("クリティカルの重なり: (自然な率 x 1.5) + 加算の効果。上限100%。自然な率が0なら0のまま。装備などの CRI・敵の CEV は自然な率に含まれる", () => {
    for (const [label, extra, want] of [["加算 +50ポイント", { critChanceBonus: 0.5 }, 0.65], ["加算 +90ポイント(上限)", { critChanceBonus: 0.9 }, 1], ["別の倍率 1.5", { critChanceScale: 1.5 }, 0.225], ["倍率と加算", { critChanceScale: 1.5, critChanceBonus: 0.5 }, 0.725]]) {
        const w = ringWorld({ level: 3, random: 0.999 });
        w.ctx.ProjectRCardModifiers.registerHitHook("testCrit", { prepare: () => ({ ...extra }) });
        mouseCombo(w, [[INNER, 0]]).chance.forEach((c, i) => near(c, want, `${label} ${i + 1}段目`));
    }
    for (const [label, options, want] of [["CRI 0", { criAdd: -0.1 }, 0], ["CRI 0.8(上限)", { criAdd: 0.7 }, 1], ["敵CEV 0.5", { cevAdd: 0.5 }, 0.075]]) {
        const w = ringWorld({ level: 3, ...options });
        mouseCombo(w, [[INNER, 0]]).chance.forEach((c, i) => near(c, want, `${label} ${i + 1}段目`));
    }
});

// 技を使い、蓄えができてから次へ(コンボの受付時間を切らさない)
const castStrength = w => { const r = FC(w).useAbility("card1"); assert.equal(r.ok, true, JSON.stringify(plain(r))); let n = 0; while (!w.ctx.ProjectRHermesStrength.getPending()) { frames(w, 1); assert.ok(++n < 60, "ストレングスの蓄え"); } };
function strengthCombo(level, strengthLevel, at, random) {
    const w = ringWorld({ level, slots: { lmb: SWEEP, x: "hermes_strength" }, levels: { hermes_strength: strengthLevel }, random });
    const damage = [];
    for (let step = 1; step <= 3; step++) {
        arrange(w, [[TIP, 0]]);
        if (step === at) { castStrength(w); arrange(w, [[TIP, 0]]); }
        const before = SW(w).status().swings;
        // 技の直後は攻撃の間隔が残ることがあるので、受け付けられるまで押し直す
        for (let n = 0; n < 12 && SW(w).status().swings === before; n++) { mouseDown(w); frames(w, 1); mouseUp(w); frames(w, 1); }
        assert.equal(SW(w).status().swings, before + 1, "斬撃が1回だけ出る");
        frames(w, step + 1 === at ? 9 : 22);
        damage.push(lost(w, TARGET));
    }
    assert.equal(w.ctx.ProjectRHermesStrength.getPending(), null, "ストレングスを使い切る");
    return damage;
}
test("ストレングス(実際の技): 強化されるのは基礎ダメージだけで、+50 は増えない。Lv3 のクリティカル率は強化中の段でも働く", () => {
    for (const strengthLevel of [1, 3]) for (const at of [1, 3]) {
        const one = strengthCombo(1, strengthLevel, at, 0.999), two = strengthCombo(2, strengthLevel, at, 0.999), three = strengthCombo(3, strengthLevel, at, 0.999);
        assert.deepEqual(two, [one[0], one[1], one[2] + 50], `ストレングスLv${strengthLevel} ${at}段目`);
        assert.deepEqual(three, two);
        const boosted = strengthCombo(3, strengthLevel, at, 0.12);
        // エンジンは丸める前の値を3倍するので、強化中は「通常の値 x 3」と数ダメージずれることがある
        [one[0] * 3, one[1] * 3, one[2] * 3 + 50].forEach((want, i) => assert.ok(Math.abs(boosted[i] - want) <= 3, `${i + 1}段目はクリティカル(3段目は + 50): ${boosted[i]} / ${want}`));
    }
});

test("確定クリティカル(葦笛Lv3・実際の技)と、クリティカルを止める強化(絶の窓口): 二重に掛からず、+50 はそのまま", () => {
    const rear = level => {                                          // 真後ろの敵には、3段目(一回転)だけが届く
        const w = ringWorld({ level, slots: { lmb: SWEEP, x: "hermes_reed_flute" }, levels: { hermes_reed_flute: 3 } });
        arrange(w, [[TIP, 180]]);
        assert.equal(FC(w).useAbility("card1").ok, true); frames(w, 60);
        assert.equal(w.ctx.hasState(TARGET, 32), true, "眠っている");
        return mouseCombo(w, [[TIP, 180]]).one;
    };
    const lv1 = rear(1);
    assert.deepEqual(lv1.slice(0, 2), [0, 0]);
    for (const level of [2, 3]) assert.deepEqual(rear(level), [0, 0, lv1[2] + 50], `葦笛 Lv${level}`);
    const zetsu = level => {
        const w = ringWorld({ level, random: 0.08 });                 // 本来はクリティカルになる乱数
        return mouseCombo(w, [[TIP, 0]], { 3: x => assert.equal(x.ctx.ProjectRCardModifiers.armWeaponHitBonus({ id: "zetsuTest", multiplier: 1.5, seconds: 5, source: "test" }).ok, true) }).one;
    };
    const z1 = zetsu(1);
    assert.deepEqual(zetsu(3), [z1[0], z1[1], z1[2] + 50]);
});

test("複数の敵: +50 は3段目の1回の斬撃につき敵ごとに1回。扇の境目(±90度)も1回。後ろの敵は3段目だけ", () => {
    const spots = [[TIP, 0], [TIP, 90], [TIP, 180], [TIP, 270]];
    const w = ringWorld({ level: 3 }), b = ENEMIES.map(id => base(w, id));
    const m = mouseCombo(w, spots);
    assert.deepEqual(m.damage[0], [b[0], b[1], 0, b[3]]);
    assert.deepEqual(m.damage[1], [b[0], b[1], 0, b[3]]);
    assert.deepEqual(m.damage[2], b.map(v => v * 2 + 50));
    assert.deepEqual(m.flats.map(f => f.length), [0, 0, 4]);
    assert.equal(new Set(m.flats[2]).size, 4, "同じ敵に2回足さない");
    const mixed = ringWorld({ level: 2 });                            // 内側2体 + 先端2体: 先端の敵だけに足す
    const r = mouseCombo(mixed, [[INNER, -60], [INNER, 60], [TIP, -20], [TIP, 20]]);
    assert.deepEqual(r.damage[2], [b[0] * 2, b[1] * 2, b[2] * 2 + 50, b[3] * 2 + 50]);
});

test("拒否されたクリックの連打(実際のマウス + API): 段の情報は受け付けられた斬撃ごと。3段目の +50 とレベル効果が消えない", () => {
    for (const [random, crit] of [[0.999, 1], [0.12, 3]]) {
        const w = ringWorld({ level: 3, random }), b = base(w);
        arrange(w, [[TIP, 0]]);
        const start = SW(w).status().swings, rejectedStart = FC(w).getComboState().rejected;
        const dealt = []; let previous = barHp(w, TARGET), pressed = false;
        for (let f = 0; f < 460; f++) {
            arrange_keep(w);
            if (pressed) { mouseUp(w); pressed = false; } else { mouseDown(w); pressed = true; }      // 1フレームおきに押して離す
            FC(w).attackClick("spam");                                                                // さらに毎フレーム API でも押す
            frames(w, 1);
            const now = barHp(w, TARGET); if (now < previous) dealt.push(previous - now); previous = now;
        }
        const swings = SW(w).status().swings - start, rejected = FC(w).getComboState().rejected - rejectedStart;
        assert.ok(swings >= 15, "斬撃 " + swings);
        assert.ok(rejected > swings * 5, `拒否されたクリックが多い: ${rejected} / ${swings}`);
        assert.ok(dealt.length === swings || dealt.length === swings - 1, `命中の数は斬撃の数と同じ(最後の1回は未命中でもよい): ${dealt.length} / ${swings}`);
        const pattern = [b * crit, b * crit, b * 2 * crit + 50];
        dealt.forEach((d, i) => assert.equal(d, pattern[i % 3], `乱数${random} ${i + 1}回目の命中`));
    }
});
function arrange_keep(w) { placePolar(w, TARGET, TIP, 0); aimDegree(w, 0, 3); }

test("指輪ロードアウトの薙ぎ払いなら、どの枠でも同じ(Shift の枠・実際のキー)", () => {
    const w = ringWorld({ level: 3, slots: { shift: SWEEP }, random: 0.12 }), b = base(w);
    const damage = [];
    for (let step = 1; step <= 3; step++) {
        arrange(w, [[TIP, 0]]);
        w.keyDown("ShiftLeft", 16); frames(w, 2); w.keyUp("ShiftLeft", 16); frames(w, 22);
        damage.push(lost(w, TARGET));
    }
    assert.deepEqual(damage, [b * 3, b * 3, b * 6 + 50]);
});

test("レベルは保存データから、斬撃が受け付けられた時に読む: 戦闘中の変更は次の斬撃から。出ている斬撃は受け付けた時のレベルのまま", () => {
    const w = ringWorld({ level: 1, random: 0.12 }), b = base(w);
    assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, [b, b, b * 2]);
    assert.equal(D(w).setCardLevel(SWEEP, 3).ok, true);
    assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, [b * 3, b * 3, b * 6 + 50]);
    arrange(w, [[TIP, 0]]);
    mouseDown(w); frames(w, 1); mouseUp(w);                       // Lv3 で受け付ける → 命中の前に Lv1 へ
    assert.equal(lost(w, TARGET), 0, "まだ命中していない");
    assert.equal(D(w).setCardLevel(SWEEP, 1).ok, true);
    frames(w, 22);
    assert.equal(lost(w, TARGET), b * 3, "受け付けた時の Lv3");
});

test("保存の互換: セーブ→ロード後も保存されたレベルで働く。レベルの記録がない・範囲外のデータは 1〜3 に丸める。攻撃してもセーブの中身に新しい項目は増えない", () => {
    const w = ringWorld({ level: 3, random: 0.12, begin: false });
    const saved = w.ctx.JsonEx.stringify(w.ctx.DataManager.makeSaveContents());
    assert.equal(D(w).setCardLevel(SWEEP, 1).ok, true);
    w.ctx.DataManager.extractSaveContents(w.ctx.JsonEx.parse(saved));
    assert.equal(D(w).getPersistentData().cardOwnership[SWEEP].level, 3);
    // 実際の Scene_Map.start と同じ作り直し
    w.ctx.$gameMap.clearCustomEventHitboxCaches(); w.ctx.$gameMap.clearPassageCache(); w.ctx.$gameMap.initializePassCache();
    w.ctx.$gameTemp.initCharacterTempDatas(); w.ctx.$gameMap.initMapCharactersCache(); w.ctx.$gamePlayer.setupCollideTriggerEventIds();
    attachHpBars(w, ENEMIES, HP);
    assert.equal(FC(w).begin().ok, true); frames(w, 2);
    const keys = () => JSON.stringify({ system: Object.keys(w.ctx.$gameSystem).sort(), owned: Object.keys(D(w).getPersistentData().cardOwnership[SWEEP]).sort() });
    const before = keys(), b = base(w);
    assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, [b * 3, b * 3, b * 6 + 50]);
    assert.equal(keys(), before, "セーブする項目は増えない");
    for (const [stored, expected] of [[undefined, [b, b, b * 2]], ["abc", [b, b, b * 2]], [0, [b, b, b * 2]], [9, [b * 3, b * 3, b * 6 + 50]]]) {
        const owned = w.ctx.$gameSystem._projectRCardDeckData.cardOwnership[SWEEP];          // 保存されるデータそのもの(getPersistentData は写し)
        if (stored === undefined) delete owned.level; else owned.level = stored;
        assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, expected, "保存値 " + stored);
    }
});

test("対象外: 旧い固定の左クリック(指輪ロードアウトでない)は、保存レベルが3でも変わらない(実際のマウス)", () => {
    const w = ringWorld({ level: 3, source: "legacy", random: 0.12 }), b = base(w);
    assert.equal(FC(w).getLoadoutMode(), "legacy");
    const m = mouseCombo(w, [[TIP, 0]]);
    assert.deepEqual(m.one, [b, b, b * 2]);
    assert.deepEqual(m.flats.map(f => f.length), [0, 0, 0]);
});

test("対象外: コンボの外の剣の斬撃(ProjectRSwordSystem を直接使う攻撃)には、直前の薙ぎ払いの情報が移らない", () => {
    const w = ringWorld({ level: 3, random: 0.12 }), b = base(w);
    assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, [b * 3, b * 3, b * 6 + 50]);
    arrange(w, [[INNER, 0]]);
    const seq = logSeq(w);
    const direct = SW(w).swing("attack", { anyWeapon: true, sector: { radius: 4, arc: 190, frames: 15 } });
    assert.equal(direct.ok, true, JSON.stringify(plain(direct)));
    frames(w, 40);
    assert.equal(lost(w, TARGET), b, "クリティカル率も +50 も付かない");
    assert.equal(hitLog(w).filter(e => e.seq > seq && (e.flat > 0 || e.critChance !== null)).length, 0);
});

test("対象外: 同じ戦闘で先に薙ぎ払いを振っても、ほかの指輪の基本攻撃と一閃は、薙ぎ払いの保存レベルが 1 でも 3 でも同じ(15%なら出る乱数でも、倍率が漏れない)", () => {
    const basics = level => ["janus_dual_gate", "themis_sin_mark", "athena_spear_throw"].map(id => {
        const ring = id.split("_")[0], w = ringWorld({ level, slots: { lmb: id, shift: SWEEP }, rings: ["hermes", ring], random: 0.12 }), b = base(w);
        const first = [];                                            // 先に Shift の枠の薙ぎ払いを3段(斬撃の記録が残る)
        for (let step = 1; step <= 3; step++) { arrange(w, [[TIP, 0]]); w.keyDown("ShiftLeft", 16); frames(w, 2); w.keyUp("ShiftLeft", 16); frames(w, 22); first.push(lost(w, TARGET)); }
        assert.deepEqual(first, level >= 3 ? [b * 3, b * 3, b * 6 + FIELD_TIP] : [b, b, b * 2], id + " の前の薙ぎ払い");
        frames(w, 60);
        const out = [];
        for (let i = 0; i < 4; i++) { arrange(w, [[INNER, 0]]); mouseDown(w); frames(w, 2); mouseUp(w); frames(w, 30); out.push(lost(w, TARGET)); }
        assert.ok(out.every(v => v > 0), id + " " + out);
        return out;
    });
    assert.deepEqual(basics(3), basics(1));
    const issen = level => {
        const w = ringWorld({ level, slots: { lmb: SWEEP, e: "hermes_issen" }, random: 0.12 });
        mouseCombo(w, [[TIP, 0]]);
        arrange(w, [[TIP, 0]]);
        assert.equal(FC(w).useAbility("special").ok, true); frames(w, 300);
        return lost(w, TARGET);
    };
    const one = issen(1); assert.ok(one > 0); assert.equal(issen(3), one);
});

test("対象外: カード版の薙ぎ払い(手札)は変わらない(Lv2 先端 +50 / Lv3 はクリティカル率 +50ポイント)", () => {
    const card = (level, r, random) => { const w = fx.hermesWorld({ card: SWEEP, level, random }); screenGeometry(w); arrange(w, [[r, 0]]); assert.equal(fx.useCard(w).ok, true); frames(w, 30); return lost(w, TARGET); };
    assert.deepEqual([card(1, INNER, 0.999), card(1, TIP, 0.999), card(2, INNER, 0.999), card(2, TIP, 0.999)], [50, 50, 50, 100]);
    assert.deepEqual([card(3, INNER, 0.3), card(3, TIP, 0.3), card(3, INNER, 0.65)], [150, 200, 50]);
});

test("変わらないもの: 攻撃の間隔・命中の時刻・命中する範囲・Cooldown は、Lv1 と Lv3 で同じ", () => {
    const trace = level => {
        const w = ringWorld({ level });
        arrange(w, [[TIP, 0]]);
        const events = []; let swings = SW(w).status().swings, hp = barHp(w, TARGET), pressed = false;
        for (let f = 0; f < 300; f++) {
            arrange_keep(w);
            if (pressed) { mouseUp(w); pressed = false; } else { mouseDown(w); pressed = true; }
            frames(w, 1);
            if (SW(w).status().swings > swings) { swings = SW(w).status().swings; events.push(`${f}:${FC(w).getComboState().last.step || "-"}`); }
            if (barHp(w, TARGET) < hp) { events.push("hit@" + f); hp = barHp(w, TARGET); }
        }
        return { events: events.join(" "), cooldowns: JSON.stringify(plain(FC(w).getCooldowns())), combo: JSON.stringify(plain(FC(w).getComboConfig())) };
    };
    const one = trace(1);
    assert.ok(one.events.includes("hit@"));
    assert.deepEqual(trace(3), one);
    const range = level => {
        const w = ringWorld({ level });
        const out = [];
        for (const degree of [0, 45, 90, 180]) for (let r = 1.5; r <= 4.91; r += 0.4) out.push(`${degree}/${r.toFixed(1)}:${mouseCombo(w, [[r, degree]]).one.map(d => (d > 0 ? 1 : 0)).join("")}`);
        return out.join(" ");
    };
    assert.equal(range(3), range(1));
});

// カード版の設定そのものを差し替える(開発用に用意されている注入 + 読み込み直し。このテストの世界の中だけで、ファイルは書き換えない)
function setCardTip(w, value) {
    const text = fs.readFileSync(path.join(__dirname, "..", "data", "ProjectR_CardBalance.json"), "utf8");
    const data = w.run(`JSON.parse(${JSON.stringify(text)})`);          // ゲーム側の世界のオブジェクトとして作る
    data.cards[SWEEP].levels["2"].tipBonus = value;
    w.ctx.$dataProjectRCardBalance = data;
    assert.equal(w.ctx.ProjectRCardBalance.reload(), true, "差し替えた設定を読み込める");
    assert.equal(w.ctx.ProjectRCardBalance.effects(SWEEP, 2).tipBonus, value, "差し替えが効いている");
}
test("独立: カード版の設定(Lv2 の tipBonus)を変えても、読めなくても、フィールド版の +50 は変わらない。カード版は設定に従う", () => {
    for (const value of [10, 999]) {
        for (const level of [1, 2, 3]) {
            const w = ringWorld({ level }), b = base(w);
            setCardTip(w, value);
            assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, [b, b, b * 2 + (level >= 2 ? FIELD_TIP : 0)], `カード版 tipBonus=${value} フィールド Lv${level} 先端`);
            assert.deepEqual(mouseCombo(w, [[INNER, 0]]).one, [b, b, b * 2], "内側");
        }
        const card = r => { const w = fx.hermesWorld({ card: SWEEP, level: 2, random: 0.999 }); screenGeometry(w); setCardTip(w, value); arrange(w, [[r, 0]]); assert.equal(fx.useCard(w).ok, true); frames(w, 30); return lost(w, TARGET); };
        assert.deepEqual([card(INNER), card(TIP)], [50, 50 + value], `カード版は設定どおり(tipBonus=${value})`);
    }
    const w = ringWorld({ level: 2 }), b = base(w), real = w.ctx.ProjectRCardBalance;
    w.ctx.ProjectRCardBalance = Object.assign({}, real, { effects: () => { throw new Error("カード版の効果が読めない"); } });
    assert.deepEqual(mouseCombo(w, [[TIP, 0]]).one, [b, b, b * 2 + FIELD_TIP], "カード版の効果が読めなくても +50");
});

console.log(`passed ${passed}`);
