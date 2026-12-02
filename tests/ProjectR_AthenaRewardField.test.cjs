"use strict";
// Stage 5-B4: Athena-1〜4 の報酬イベントで上げた Lv2・Lv3 が、実際のフィールド戦闘の効果に反映されることの確認。
// 検査の流れは tests/ProjectR_RingRewardField.cjs(Janus・Themis・Athena で共通)。このファイルは、Athena の5技の確認(技ごとの測り方)。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const runField = require("./ProjectR_RingRewardField.cjs");
const { FC, RL, D, frames, near, use, down, up, press, last, ev, speed, mouseAtEnemy, target, enemyHit, hit, plain, placePolar, aimDegree, resetHp, lost, W } = runField.helpers;
const cfg = require("./ProjectR_AthenaRewardConfig.cjs");

const probes = {
    api: w => w.ctx.ProjectRAthenaSkills,
    slots: { lmb: "athena_spear_throw", shift: "athena_shield_charge", e: "athena_aegis", x: "athena_counter", c: "athena_spear_circle" },
    athena_spear_throw(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 1.0, 0); resetHp(w); press(w); frames(w, 30);
        assert.equal(last(w).step, 1); near(last(w).scale, exp.damageScale, 1e-9, "1段目の倍率"); hit(w, 3, exp.damageScale, 1, "1段目");
        placePolar(w, 3, 1.2, 0); resetHp(w); press(w); frames(w, 30);
        assert.equal(last(w).step, 2); near(last(w).scale, exp.secondDamageScale, 1e-9, "2段目の倍率"); hit(w, 3, exp.secondDamageScale, 1, "2段目");
        placePolar(w, 3, 1.5, 0); resetHp(w); down(w, "lmb"); frames(w, 18);
        hit(w, 3, exp.holdDamageScale, 1, "長押しの投擲"); assert.equal(last(w).throw, true);
        frames(w, 40); up(w, "lmb"); frames(w, 30); hit(w, 3, exp.holdDamageScale, 1, "離しても二重に撃たない");
    },
    athena_shield_charge(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 2.4, 0); resetHp(w);
        assert.equal(use(w, "shift").ok, true); frames(w, 22);
        hit(w, 3, exp.damageScale, 1, "ダメージ");
        const st = w.ctx.ProjectRAthenaSkills.getState().staggers.find(s => s.eventId === 3); assert.ok(st, "通常の敵は怯む"); near(st.remaining, exp.staggerSeconds, 0.1, "怯みの時間");
    },
    athena_aegis(w, exp) {
        assert.equal(use(w, "e").ok, true);
        near(plain(w.ctx.ProjectRAthenaSkills.getLastResult("aegis")).reduction, exp.incomingReduction, 1e-9, "軽減");
        near(plain(w.ctx.ProjectRAthenaSkills.getState().aegis).reduction, exp.incomingReduction, 1e-9, "効果中の軽減");
    },
    athena_counter(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 2.0, 0); resetHp(w);
        assert.equal(use(w, "x").ok, true);
        const state = plain(w.ctx.ProjectRAthenaSkills.getState().counter);
        near(state.remaining, exp.counterWindowSeconds, 1e-9, "受付の時間"); near(state.reduction, exp.incomingReduction, 1e-9, "軽減"); near(state.scale, exp.damageScale, 1e-9, "反撃の倍率");
        enemyHit(w, 3); hit(w, 3, exp.damageScale, 1, "反撃のダメージ");
    },
    athena_spear_circle(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 1.2, 0); resetHp(w);
        assert.equal(use(w, "c").ok, true); frames(w, 3);
        hit(w, 3, exp.damageScale, 1, "1回目");
        frames(w, 22); near(lost(w, 3), 2 * Math.round(W * exp.damageScale), 2, "2回目で合計2回");
    }
};

runField(cfg, probes);
