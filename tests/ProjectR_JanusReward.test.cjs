"use strict";
// Stage 5-B4-5: Janus-1〜4 の報酬イベント(双門・閉門・反照・表裏転化・境界断ちの Lv2・Lv3)。開発用マップ DEV_JanusReward(data/Map014.json)の1〜8番。
// 検査の中身は tests/ProjectR_RingRewardGroups.cjs(Janus・Themis・Athena で共通)、組の構成は tests/ProjectR_JanusRewardConfig.cjs(共通の道具は tests/ProjectR_RingRewardConfig.cjs)。フィールド戦闘への反映は tests/ProjectR_JanusRewardField.test.cjs。
// Map014 は開発専用。公開(配布用の出力)の前に除外または削除する(マップのメモ欄にも記載)。実機(MZ)の起動・見た目は Node では扱わない。
require("./ProjectR_RingRewardGroups.cjs")(require("./ProjectR_JanusRewardConfig.cjs"));
