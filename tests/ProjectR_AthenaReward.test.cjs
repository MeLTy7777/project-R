"use strict";
// Stage 5-B4-7: Athena-1〜4 の報酬イベント(断陣の投槍・護槍旋陣・破陣の盾衝・アイギスの加護・女神の迎撃の Lv2・Lv3)。開発用マップ DEV_AthenaReward(data/Map016.json)の1〜8番。
// 検査の中身は tests/ProjectR_RingRewardGroups.cjs(Janus・Themis・Athena で共通)、組の構成は tests/ProjectR_AthenaRewardConfig.cjs(共通の道具は tests/ProjectR_RingRewardConfig.cjs)。フィールド戦闘への反映は tests/ProjectR_AthenaRewardField.test.cjs。
// Map016 は開発専用。公開(配布用の出力)の前に除外または削除する(マップのメモ欄にも記載)。実機(MZ)の起動・見た目は Node では扱わない。
require("./ProjectR_RingRewardGroups.cjs")(require("./ProjectR_AthenaRewardConfig.cjs"));
