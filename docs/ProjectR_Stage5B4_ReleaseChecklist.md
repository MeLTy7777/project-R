# Stage 5-B4 開発用の報酬マップ: 公開前のチェックリスト

対象は、スキル強化の報酬を試すための**開発専用マップ 5 つ**です(Map012〜016)。この文書は、公開の前に何をするか、まだ決まっていないこと、手動で確かめることをまとめたものです。本編のイベントや取得条件は、ここでは決めていません。

| 指輪 | マップ | 名前 | 組 | 技の件数 |
|---|---|---|---|---|
| Hermes | `data/Map012.json` | DEV_Hermes1Reward | 4(Lv2 が 2 組、Lv3 が 2 組) | 10 |
| Apollo | `data/Map013.json` | DEV_Apollo1Reward | 4 | 10 |
| Janus | `data/Map014.json` | DEV_JanusReward | 4 | 10 |
| Themis | `data/Map015.json` | DEV_ThemisReward | 4 | 10 |
| Athena | `data/Map016.json` | DEV_AthenaReward | 4 | 10 |

合計 20 組・50 件です。設計書は `docs/ProjectR_HeroineCommunicationDesign.md` の 4.7・4.8 節です。

## 1. 自動で確認済みのこと(Node のテスト。手動のテストプレイの代わりではありません)

| 確認 | テスト |
|---|---|
| 設計書の表と、マップのデータが一致する(20 組・50 件・技 ID・目標レベル・順番・ランクの下限・仮の条件・指輪の所持・Lv2 の前提) | `tests/ProjectR_DevRewardMapsAudit.test.cjs`(設定表を使わず、設計書とデータだけから期待値を作る) |
| 実エンジンで 5 指輪 × 4 組を実行する(Lv1 → Lv2 → Lv3、途中のセーブ・ロード、完了後の再実行、組の独立、指輪なし、ランクの境界) | 同上 |
| 開発用マップへ本編から到達できない(場所移動・変数指定の移動・スクリプト・プラグインコマンド・プラグインの移動の箇所・開始位置) | 同上 |
| 指輪ごとの詳しい確認(失敗時の中断、再試行、誤った技 ID、ほかの技の保護など) | `ProjectR_Hermes1〜4Reward`、`ProjectR_Apollo1〜4Reward`、`ProjectR_Janus/Themis/AthenaReward`(`...RewardField` はフィールド戦闘への反映) |
| 公開物に開発用の報酬マップが入っていない | `tools/check_release_dev_maps.cjs` と、そのテスト `tests/ProjectR_ReleaseDevMapGuard.test.cjs` |

## 2. 公開前の手順(この順番で行う)

RPG ツクール MZ の「配布(デプロイ)」は、使っていないマップを自動では取り除きません(確認していない部分は 4 章)。このリポジトリには、配布を自動で行う仕組みはありません。次の手順で行います。

1. **開発のフォルダでは、マップを消しません。** 公開用に、プロジェクトのフォルダを丸ごとコピーして作業します(コピーに対してだけ、次を行う)。
2. コピーのプロジェクトを RPG ツクール MZ のエディタで開き、マップツリーの `DEV_Hermes1Reward`・`DEV_Apollo1Reward`・`DEV_JanusReward`・`DEV_ThemisReward`・`DEV_AthenaReward`(12〜16 番)を**削除**する。保存する。
3. 削除の結果、次になっていることを確かめる。
   - `data/Map012.json` 〜 `data/Map016.json` の 5 ファイルが無い。
   - `data/MapInfos.json` の 12〜16 番が `null`(エディタが自動で行う)。
4. エディタで配布(ファイル → デプロイメント)を行い、出力フォルダを作る。
5. 出力フォルダを確認する。

```powershell
node tools/check_release_dev_maps.cjs <出力フォルダ>
```

   - 終了コード 0(「OK」)のときだけ、公開に進む。1(NG)や 2(確認できない)なら、公開しない。
   - 「注意」の行(別の開発用マップ)は、この確認の対象外。公開してよいかは別に決める(4 章)。
6. 公開物をエディタ・実機(NW.js)で起動して、手動で確かめる(3 章)。

**開発のフォルダの側でマップを消す場合**(公開専用のブランチなど)は、次のテストとデータも直す必要があります。消さないほうが安全です。
- `tests/ProjectR_Hermes1〜4Reward.test.cjs`、`ProjectR_HermesRewardFixture.cjs`、`ProjectR_HermesLv3RewardCases.cjs`、`ProjectR_Apollo1〜4Reward.test.cjs`、`ProjectR_JanusReward*.cjs`・`ProjectR_ThemisReward*.cjs`・`ProjectR_AthenaReward*.cjs`、`ProjectR_RingRewardConfig.cjs`・`ProjectR_RingRewardGroups.cjs`・`ProjectR_RingRewardField.cjs`、`ProjectR_DevRewardMapsAudit.test.cjs` は、マップが無いと動かない(削除する)。
- `tests/ProjectR_Hermes1Reward.test.cjs` と `ProjectR_Apollo1Reward.test.cjs` の、「開発用マップの番号の範囲」の例外を直す。
- `tests/ProjectR_SoulEncounter.test.cjs` のマップ一覧(`[12, "DEV_Hermes1Reward"]` 〜 `[16, "DEV_AthenaReward"]`)から 5 つを外す。
- `tests/ProjectR_ReleaseDevMapGuard.test.cjs` の最初のテスト(開発中のプロジェクトでは見つかる)は、マップが無くなると失敗する。取り除いた後の状態に合わせて直す。

## 3. 手動のテストプレイで確かめること(未実施。自動テストでは確かめられません)

- [ ] 各開発マップ(Map012〜016)を、エディタの「テストプレイ」で開く(開発の場合のみ。本編からは移動できない)。
- [ ] 切り替えイベント(DEV_…_StandIn)で、報酬イベントの出現条件(セルフスイッチ B、Hermes-3・4 は C)が切り替わる。
- [ ] 各報酬イベントに F キーで話しかけ、台詞が最後まで表示され、スキルのレベルが上がる。文章の見た目・長さ・文字の欠け。
- [ ] ランクの下限(変数 102〜104 が 7 / 9 / 10)の境界を、デバッグ画面(F9)で変数を変えて確かめる。
- [ ] 実際のセーブ画面でセーブし、ロードして、レベルと完了の状態が残る。
- [ ] 強化後のスキルを実際に使い、効果が Lv2・Lv3 の表のとおりに見える(数値は自動テストで確認済み。見た目と手応えは手動)。
- [ ] 本編のゲームを最初から進めて、開発マップへ入れる経路がない(入口・扉・コモンイベント・デバッグの操作)。
- [ ] 公開物(出力フォルダ)を NW.js で起動し、開発用マップが無くてエラーにならない。マップ一覧(MapInfos)に開発用の行がない。

## 4. 未解決の点

**設計(設計書の「9. 未決定事項」。いずれも決めていません。仮の実装で決めたことにはしません)**

- 担当・条件・時期(D6・D27・D28)、合同の場面(D31)、グループのランク下限 7 / 9 / 10 は**仮**です。台詞・場所・稽古の相手役の人物も仮です。
- 取得条件: Hermes の本編の入手(M1)と追加の区切り(D29)は、セルフスイッチ B / C の仮の代わりです。ほかの指輪の取得の条件・本編の入口(D11・D33)・完了の目印の持ち方(D30)・先に上がっていた技の台詞(D32)・Lv2 の物語の完了を Lv3 の条件にするか(D34)・失敗後に残りの技を続けるか(D35)は未決定です。
- 本編への組み込みは、これらが決まるまで行いません。

**戦闘バランス・スキルの動き**

- 今回の作業で、戦闘バランスと技の動作は変えていません。Janus・Themis・Athena の Lv2・Lv3 は、実マップのフィールド戦闘で数値表のとおりに反映されることを確認しました。既存の動作と数値表の食い違いは見つかっていません。
- **D36(葦笛の Lv3 の確定クリティカルと、一閃の「クリティカルを掛けない(暫定)」の優先)は未決定**です。今は一閃の指定が優先され、クリティカルになりません。

**開発用マップの扱い**

- 公開の確認(`tools/check_release_dev_maps.cjs`)の対象は、報酬の開発用マップ(12〜16)だけです。ほかの開発用マップ(4〜11: DEV_CombatTestArena・DEV_CombatTransferRoom・DEV_SoulBattleStage・TEST_SOUL・DEV_FieldBattle・DEV_FieldStrongEnemy・DEV_FieldMiniboss・DEV_FieldBoss)は対象外で、公開するかどうかは別に決める必要があります(確認の出力に「注意」として出ます)。
- **既存の注意点(今回は変更していません)**: 本編のマップ `data/Map001.json` のイベントのプラグインコマンドが、戦闘マップとして Map008(DEV_FieldBattle)を指定しています。戦闘マップの移動は MapInfos にある番号なら受け付けるため(`ProjectR_FieldCombat.js` の `validMap`)、本編から開発用のマップ 8 へ移動できる可能性があります。公開する前に、この指定と Map008 の扱いを決めてください。報酬の開発用マップ(12〜16)を指定するデータはありません(自動テストで確認済み)。
- MZ の配布が、使っていないマップを出力から除くかどうかは、確認していません(RPG ツクール MZ を起動していない)。2 章の手順は、どちらの場合でも安全なように、出力の確認で止める形にしています。

**確認していないこと**

- RPG ツクール MZ のエディタ・テストプレイ・NW.js・配布の出力は、一度も起動していません。上の自動確認の結果を、手動のテストプレイの合格として扱わないでください。
