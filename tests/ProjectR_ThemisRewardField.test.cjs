"use strict";
// Stage 5-B4: Themis-1〜4 の報酬イベントで上げた Lv2・Lv3 が、実際のフィールド戦闘の効果に反映されることの確認。
// 検査の流れは tests/ProjectR_RingRewardField.cjs(Janus・Themis・Athena で共通)。このファイルは、Themis の5技の確認(技ごとの測り方)。実機(MZ)の起動・見た目は Node では扱わない。
const assert = require("node:assert/strict");
const runField = require("./ProjectR_RingRewardField.cjs");
const { FC, RL, D, frames, near, use, down, up, press, last, ev, speed, mouseAtEnemy, target, enemyHit, hit, plain, placePolar, aimDegree, resetHp, lost, W } = runField.helpers;
const cfg = require("./ProjectR_ThemisRewardConfig.cjs");

const probes = {
    api: w => w.ctx.ProjectRThemisSkills,
    slots: { lmb: "themis_sin_mark", shift: "themis_chain", e: "themis_edict", x: "themis_balance", c: "themis_verdict" },
    themis_sin_mark(w, exp) {
        aimDegree(w, 0, 3); placePolar(w, 3, 1.0, 0);
        [["damageScale", 1], ["secondDamageScale", 2], ["thirdDamageScale", 3]].forEach(([key, step]) => {
            resetHp(w); press(w); frames(w, 30);
            assert.equal(last(w).step, step, `${step}段目`); near(last(w).scale, exp[key], 1e-9, `${step}段目の倍率`); hit(w, 3, exp[key], 1, `${step}段目のダメージ`);
        });
    },
    themis_chain(w, exp) {
        target(w, 3, 3.0, 0);
        assert.equal(use(w, "shift").ok, true);
        near(plain(w.ctx.ProjectRThemisSkills.getLastResult("chain")).seconds, exp.immobilizeSeconds, 1e-9, "拘束の秒数");
        frames(w, Math.round(exp.immobilizeSeconds * 60) - 6); assert.ok(speed(w, 3) < 0.001, "まだ拘束");
        frames(w, 12); assert.equal(speed(w, 3), 1, "解除");
    },
    themis_edict(w, exp) {
        target(w, 3, 2.5, 0); resetHp(w);
        assert.equal(use(w, "e").ok, true); frames(w, 3);
        near(plain(w.ctx.ProjectRThemisSkills.getLastResult("edict")).damageScale, exp.damageScale, 1e-9, "倍率"); hit(w, 3, exp.damageScale, 1, "ダメージ");
    },
    themis_balance(w, exp) {
        placePolar(w, 3, 2.0, 0);
        const h0 = w.ctx.$gameParty.leader().hp; enemyHit(w, 3, "-50"); const plainLoss = h0 - w.ctx.$gameParty.leader().hp; assert.ok(plainLoss > 0);
        w.ctx.$gameParty.leader().setHp(h0); frames(w, 2);
        assert.equal(use(w, "x").ok, true);
        near(plain(w.ctx.ProjectRThemisSkills.getLastResult("balance")).reduction, exp.incomingReduction, 1e-9, "軽減");
        const h1 = w.ctx.$gameParty.leader().hp; enemyHit(w, 3, "-50"); near(h1 - w.ctx.$gameParty.leader().hp, plainLoss * (1 - exp.incomingReduction), 1.01, "実際の軽減");
    },
    themis_verdict(w, exp) {
        target(w, 3, 3.0, 0); resetHp(w);
        assert.equal(use(w, "c").ok, true); frames(w, 3);
        near(plain(w.ctx.ProjectRThemisSkills.getLastResult("verdict")).damageScale, exp.damageScale, 1e-9, "罪状 0 の倍率"); hit(w, 3, exp.damageScale, 1.01, "ダメージ");
    }
};

runField(cfg, probes);
