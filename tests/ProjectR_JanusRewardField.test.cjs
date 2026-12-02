"use strict";
// Stage 5-B4: Janus-1〜4 の報酬イベントで上げた Lv2・Lv3 が、実際のフィールド戦闘の効果に反映されることの確認。
// 検査の流れは tests/ProjectR_RingRewardField.cjs(Janus・Themis・Athena で共通)。このファイルは、Janus の5技の確認(技ごとの測り方)。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const runField = require("./ProjectR_RingRewardField.cjs");
const { FC, RL, D, frames, near, use, down, up, press, last, ev, speed, mouseAtEnemy, target, enemyHit, hit, plain, placePolar, aimDegree, resetHp, lost, W } = runField.helpers;
const cfg = require("./ProjectR_JanusRewardConfig.cjs");

const probes = {
    api: w => w.ctx.ProjectRJanusSkills,
    slots: { lmb: "janus_dual_gate", shift: "janus_closed_gate", e: "janus_reflection", x: "janus_inversion", c: "janus_boundary_slash" },
    janus_dual_gate(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 1.0, 0); resetHp(w); press(w); frames(w, 30);
        assert.equal(last(w).step, 1); near(last(w).scale, exp.damageScale, 1e-9, "1段目の倍率"); hit(w, 3, exp.damageScale, 1, "1段目");
        placePolar(w, 3, 1.2, 0); resetHp(w); press(w); frames(w, 30);
        assert.equal(last(w).step, 2); near(last(w).scale, exp.secondDamageScale, 1e-9, "2段目の倍率"); hit(w, 3, exp.secondDamageScale, 1, "2段目");
    },
    janus_closed_gate(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 3.0, 0);
        assert.equal(use(w, "shift").ok, true);
        const info = plain(w.ctx.ProjectRJanusSkills.getLastResult("closed")); near(info.seconds, exp.immobilizeSeconds, 1e-9, "拘束の秒数");
        frames(w, Math.round(exp.immobilizeSeconds * 60) - 6); assert.ok(speed(w, 3) < 0.001, "まだ拘束");
        frames(w, 12); assert.equal(speed(w, 3), 1, "解除");
    },
    janus_reflection(w, exp) {
        placePolar(w, 3, 2.0, 0); resetHp(w);
        assert.equal(use(w, "e").ok, true);
        const armed = plain(w.ctx.ProjectRJanusSkills.getState().armed); near(armed.remaining, exp.counterWindowSeconds, 1e-9, "受付の時間"); near(armed.scale, exp.damageScale, 1e-9, "反撃の倍率");
        enemyHit(w, 3); hit(w, 3, exp.damageScale, 1, "反撃のダメージ");
    },
    janus_inversion(w, exp) {
        const range = exp.rangeTiles;
        target(w, 3, range + 0.3, 90);
        const far = use(w, "x"); assert.equal(far.ok, false, JSON.stringify(far)); assert.equal(far.detail, "outOfRange", "範囲の少し外は届かない");
        target(w, 3, range - 0.2, 90);
        const near2 = use(w, "x"); assert.equal(near2.ok, true, "範囲の少し内は届く " + JSON.stringify(near2));
    },
    janus_boundary_slash(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 1.5, 0); resetHp(w);
        assert.equal(use(w, "c").ok, true);
        near(plain(w.ctx.ProjectRJanusSkills.getState().slashPending).scale, exp.damageScale, 1e-9, "予備動作の倍率");
        frames(w, 20); hit(w, 3, exp.damageScale, 1, "斬撃のダメージ");
    }
};

runField(cfg, probes);
