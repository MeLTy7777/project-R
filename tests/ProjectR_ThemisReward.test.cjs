"use strict";
// Stage 5-B4-6: Themis-1〜4 の報酬イベント(戒律の宣告・罪科の刻印・断罪の判決・審理の鎖・衡平の天秤の Lv2・Lv3)。開発用マップ DEV_ThemisReward(data/Map015.json)の1〜8番。
// 検査の中身は tests/ProjectR_RingRewardGroups.cjs(Janus・Themis・Athena で共通)、組の構成は tests/ProjectR_ThemisRewardConfig.cjs(共通の道具は tests/ProjectR_RingRewardConfig.cjs)。フィールド戦闘への反映は tests/ProjectR_ThemisRewardField.test.cjs。
// Map015 は開発専用。公開(配布用の出力)の前に除外または削除する(マップのメモ欄にも記載)。実機(MZ)の起動・見た目は Node では扱わない。
require("./ProjectR_RingRewardGroups.cjs")(require("./ProjectR_ThemisRewardConfig.cjs"));
