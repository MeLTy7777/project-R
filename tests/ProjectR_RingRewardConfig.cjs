"use strict";
// Stage 5-B4(Janus・Themis・Athena): 開発用の報酬イベントの設定表の共通の道具。テスト専用で、ゲームには含まれない。
//   指輪ごとの設定は ProjectR_<指輪>RewardConfig.cjs。tests/ProjectR_RingRewardGroups.cjs(報酬イベントの共通のテスト)と tests/ProjectR_RingRewardField.cjs(フィールド戦闘の共通の確認)が、その設定を受け取って使う。
// 開発用マップの番号: Hermes = 12(別の構成)、Apollo = 13、Janus = 14、Themis = 15、Athena = 16。公開(配布用の出力)の前に、すべて除外または削除する。
const GROUPS = [[1, 2, 0], [2, 2, 7], [3, 3, 9], [4, 3, 10]];          // [組の番号, 目標レベル, 通信ランクの下限(0 = なし)]

function defineRing(cfg) {
    cfg.groupList = GROUPS.map(([n, target, minRank], i) => ({
        n, target, minRank, name: `${cfg.cap}-${n}`, reward: 2 * n - 1, standIn: 2 * n,
        skills: n % 2 === 1 ? cfg.setA : cfg.setB, ...cfg.groups[i]
    }));
    return cfg;
}

module.exports = { defineRing, GROUPS };
