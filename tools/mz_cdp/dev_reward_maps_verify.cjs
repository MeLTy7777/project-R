// Stage 5-B4 実機確認: 開発用の報酬マップ(Map012〜016)を、実際の RPG ツクール MZ(NW.js の Playtest)と、本物のイベント実行器(Game_Interpreter)で確かめる。
//   1つの指輪 = 1つのNWセッション。MZ_RING=hermes|apollo|janus|themis|athena(省略時は janus)。実機の F キー(CDP の実キー)で、報酬イベントと切り替えイベントに話しかけて進める。
//   D0 読み込み・マップの印   D1 出現(切り替えイベントを実際に実行 → ページの切り替わり・ランクの境界・Hermes の仮の区切り)   D2 指輪の所持(未所持・仲間が所持)   D3 Lv2 の前提
//   D4 失敗と再試行(戦闘中は -4 で何も変えない → 戦闘が終われば成功)   D5 4組の実行(1→2→3→4・Lv2/Lv3・完了・完了後の再実行)   D6 保存と読込(実際のセーブファイル + 実行中の状態)   D7 実機のキー・マウスでのスキル(戦闘の動作)   D8 Console のエラーなし
// 使い方: 隔離したプロジェクトのコピー(save/ が空)で、新しい NW を起動して実行する。
//   nw.exe <コピーのプロジェクト> test --remote-debugging-port=9222  →  MZ_OUT=<出力> MZ_RING=janus node tools/mz_cdp/dev_reward_maps_verify.cjs
//   本物の save/ には書かない: セーブの保存先がこのリポジトリの save/ なら、saveObject を差し替えてブロックし、実際のセーブファイルの確認(D6b)は行わない(コピーの save/ のときだけ行う)。ゲームのファイルは書かない。
//   これは Node の自動テスト(tests/)とは別の、実機(NW.js 0.48.4 / Chromium 85)の確認。人間の手動のテストプレイの代わりではない。
const { session } = require("./lib.cjs");
const D = "ProjectRCardDeck", FC = "ProjectRFieldCombat", RL = "ProjectRRingLoadout", BAL = "ProjectRCardBalance";
const RING = process.env.MZ_RING || "janus";
const MAP = { hermes: 12, apollo: 13, janus: 14, themis: 15, athena: 16 }[RING];
const RANK_VAR = { apollo: 101, janus: 102, themis: 103, athena: 104 }[RING] || 0;
const SK = (...names) => names.map(n => RING + "_" + n);
// 設計書の表(4.8 節)のとおりの期待値。報酬イベントの番号・位置はマップのデータの 357 から実行時に読み、ここの技・目標レベル・ランクの下限と照合する
const GROUPS = {
  hermes: [[2, 0, SK("sweep", "issen", "strength")], [2, 0, SK("zetsu", "reed_flute")], [3, 0, SK("sweep", "issen", "strength")], [3, 0, SK("zetsu", "reed_flute")]],
  apollo: [[2, 0, SK("golden_volley", "eros_arrow", "plague_rain")], [2, 7, SK("lyre_rhythm", "laurel_wreath")], [3, 9, SK("golden_volley", "eros_arrow", "plague_rain")], [3, 10, SK("lyre_rhythm", "laurel_wreath")]],
  janus: [[2, 0, SK("dual_gate", "reflection", "boundary_slash")], [2, 7, SK("closed_gate", "inversion")], [3, 9, SK("dual_gate", "reflection", "boundary_slash")], [3, 10, SK("closed_gate", "inversion")]],
  themis: [[2, 0, SK("edict", "sin_mark", "verdict")], [2, 7, SK("chain", "balance")], [3, 9, SK("edict", "sin_mark", "verdict")], [3, 10, SK("chain", "balance")]],
  athena: [[2, 0, SK("spear_throw", "spear_circle", "shield_charge")], [2, 7, SK("aegis", "counter")], [3, 9, SK("spear_throw", "spear_circle", "shield_charge")], [3, 10, SK("aegis", "counter")]]
}[RING];
const G = GROUPS.map(([target, rank, skills], i) => ({ n: i + 1, name: RING + "-" + (i + 1), target, rank, skills }));
const ALL = G.flatMap(g => g.skills).filter((x, i, a) => a.indexOf(x) === i);
const SETA = G[0].skills, SETB = G[1].skills;
const STORY = RING === "hermes";                                   // Hermes-3・4 は、仮の本編の区切り(セルフスイッチ C)も必要
const OUTDIR = process.env.MZ_OUT || "mz_out";

(async () => {
  const s = await session({ field: true, ring: true }); const { ev, c, rec, sleep } = s;
  const json = expr => ev(`JSON.stringify(${expr}) || 'null'`).then(JSON.parse);
  const wait = async (cond, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(cond)) return true; await sleep(30); } return false; };
  const waitMap = id => wait(`$gameMap.mapId() === ${id} && !$gamePlayer.isTransferring() && !!SceneManager._scene._spriteset && !$gameMap.isEventRunning()`, 30000);
  const level = id => ev(`(function(){ var e = ${D}.getPersistentData().cardOwnership['${id}']; return e ? e.level : 1; })()`);
  const levels = ids => Promise.all(ids.map(level));
  const sw = (event, ch) => ev(`$gameSelfSwitches.value([${MAP}, ${event}, '${ch}'])`);
  const page = event => ev(`$gameMap.event(${event})._pageIndex`);
  const res = () => ev("$gameVariables.value(109)");
  const calls = () => json("window.__rr");
  const owner = () => ev(`${D}.getRingOwner('${RING}')`);
  const messages = [];                                              // 画面に出たすべての台詞(ログ)
  const shot = name => s.shot(`${RING}_${name}`);
  const state = async () => ({ lv: await levels(ALL), A: await Promise.all(G.map(g => sw(g.reward, "A"))), v109: await res() });

  // ---- 準備: 読み込み・新しいゲーム・本物の保存先の確認 ----
  await wait("typeof DataManager !== 'undefined' && !!SceneManager._scene && DataManager.isDatabaseLoaded()", 30000);
  await wait("SceneManager._scene instanceof Scene_Title && !SceneManager.isSceneChanging() && !!ColorManager._windowskin && ColorManager._windowskin.isReady()", 30000);
  const saveDir = await ev("StorageManager.fileDirectoryPath()");
  const isolated = !/ProjectR_Rebuild[\\/]save[\\/]?$/i.test(saveDir);
  console.log("NW", await ev("process.versions.chromium + ' / nw ' + process.versions.nw"), "| saveDir", saveDir, "| isolated", isolated);
  await ev("DataManager._globalInfo = DataManager._globalInfo || []; DataManager.setupNewGame(); SceneManager.goto(Scene_Map); 'ok'");
  await waitMap(1); await sleep(1200);
  await ev(`window.__writes = 0; window.__realSaveOk = ${isolated}; if (!window.__realSaveOk) StorageManager.saveObject = function() { window.__writes++; return Promise.reject(new Error('blocked by test')); }; 'ok'`);
  // RaiseSkillLevel の呼び出しの記録(コマンドの前後の結果の変数)
  await ev(`window.__rr = []; (function(){ var orig = PluginManager.callCommand; PluginManager.callCommand = function(i, plugin, name, args) { var before = $gameVariables.value(109); var r = orig.apply(this, arguments); if (plugin === 'ProjectR_RingRewards') window.__rr.push({ name: name, skillId: args.skillId, target: args.targetLevel, before: before, after: $gameVariables.value(109), lv: (${D}.getPersistentData().cardOwnership[args.skillId] || {}).level || 1 }); return r; }; })(); 'ok'`);

  // ---- 実機の操作の部品 ----
  const goMap = async (id, x, y, dir = 8) => { await ev(`$gamePlayer.reserveTransfer(${id}, ${x}, ${y}, ${dir}, 0); 'ok'`); const ok = await waitMap(id); await sleep(900); return ok; };
  const evPos = id => json(`(function(){ var e = $gameMap.event(${id}); return { x: e.x, y: e.y }; })()`);
  const stand = async id => { const p = await evPos(id); await ev(`$gamePlayer.locate(${p.x}, ${p.y + 1}); $gamePlayer._realX = ${p.x}; $gamePlayer._realY = ${p.y + 1}; $gamePlayer.setDirection(8); $gamePlayer.center(${p.x}, ${p.y + 1}); 'ok'`); await sleep(250); };
  // 台詞・選択肢を、実機の F キーで進める。イベントが終わるまで(止まって 3 回続けて何も無くなるまで)。台詞のテキストを集めて返す
  // 台詞が最後まで表示された(文字送りが終わって ▼ が出た・選択肢が出た)ときの、台詞ウィンドウの状態。F を押す前に読む(F は早送り・次へなので、押すと途中の状態を見逃す)。
    //   converted = MZ の本物の変換(\V[n] などの置き換え)後の文。w/h = その文の描画の大きさ(textSizeEx)、iw/ih = ウィンドウの内側の大きさ。クリップ(はみ出し)の判定に使う。
  const MSG_INSPECT = `(function(){ var mw = SceneManager._scene._messageWindow, cw = SceneManager._scene._choiceListWindow, raw = $gameMessage.allText(), conv = mw.convertEscapeCharacters(raw), sz = mw.textSizeEx(raw);
    return { complete: !!((mw.pause === true && !mw._textState) || (!mw._textState && cw && cw.active)), converted: conv, w: sz.width, h: sz.height, iw: mw.innerWidth, ih: mw.innerHeight, rows: conv.split('\\n').length, maxRows: Math.floor(mw.innerHeight / mw.lineHeight()),
      winOk: mw.x >= 0 && mw.y >= 0 && mw.x + mw.width <= Graphics.width && mw.y + mw.height <= Graphics.height && mw.openness === 255, win: [mw.x, mw.y, mw.width, mw.height, mw.openness], v109: $gameVariables.value(109) }; })()`;
  const waitMessage = async () => { const t0 = Date.now(); let info = null; while (Date.now() - t0 < 8000) { info = await json(MSG_INSPECT); if (info.complete) break; await sleep(40); } info = info || {}; info.waitedMs = Date.now() - t0; return info; };
  require("fs").mkdirSync(`${process.env.MZ_OUT || "mz_out"}/dialog`, { recursive: true });
  let dialogN = 0;
  const drive = async (tag, maxMs = 90000, { shotAt = null } = {}) => {
    const got = []; let last = "", idle = 0, shots = 0; const t0 = Date.now();
    while (Date.now() - t0 < maxMs && idle < 4) {
      const st = await json("({ busy: $gameMessage.isBusy(), run: $gameMap.isEventRunning(), start: $gameMap.isAnyEventStarting(), text: $gameMessage.allText(), choice: $gameMessage.isChoice() })");
      if (st.busy) {
        if (st.text && st.text !== last) {
          const info = await waitMessage();                                              // 最後まで表示されるのを待つ(F を押さずに)
          got.push(st.text); messages.push({ tag, text: st.text, choice: st.choice, ...info }); last = st.text;
          await s.shot(`dialog/${RING}_${String(++dialogN).padStart(3, "0")}_${tag}`);   // 全台詞の、完了した状態のスクリーンショット
          if (shotAt && shotAt.test(st.text) && shots++ < 1) await shot(`${tag}_msg`);
        }
        idle = 0; await c.tap("F", 70); await sleep(120);
      } else if (st.run || st.start) { idle = 0; last = ""; await sleep(80); }
      else { idle++; await sleep(120); }
    }
    return got;
  };
  const talk = async (event, tag, opts) => { await stand(event); await c.tap("F", 80); return drive(tag, 90000, opts); };
  const calm = () => wait("!ProjectRCombatPresence.isCombatActive()", 20000);
  const reload = async text => {                                                                       // 実行中の状態を保存データから戻す(実機のロードと同じ: マップを読み直す)
    await ev(`(function(){ var c = JsonEx.parse(${JSON.stringify(text)}); DataManager.extractSaveContents(c); $gamePlayer.reserveTransfer($gameMap.mapId(), $gamePlayer.x, $gamePlayer.y); $gamePlayer.requestMapReload(); SceneManager.goto(Scene_Map); return 'ok'; })()`);
    await sleep(800); const ok = await waitMap(MAP); await sleep(1200); return ok;
  };
  // 実機の Scene_Save → 状態を壊す → Scene_Load の経路で、実際のセーブファイル(隔離コピーの save/ だけ)へ保存して読み込む
  const realRoundtrip = async (slot, breakFn) => {
    // 実機の Scene_Save の経路(executeSave が $gameSystem.onBeforeSave を呼んでから保存する)
    await ev("window.__saveDone = null; SceneManager.push(Scene_Save); 'ok'"); await wait("SceneManager._scene instanceof Scene_Save && !SceneManager.isSceneChanging()", 15000); await sleep(500);
    await ev(`(function(){ var sc = SceneManager._scene, ok = sc.onSaveSuccess, ng = sc.onSaveFailure; sc.onSaveSuccess = function() { window.__saveDone = 'ok'; return ok.apply(this, arguments); }; sc.onSaveFailure = function() { window.__saveDone = 'failure'; return ng.apply(this, arguments); }; sc.executeSave(${slot}); })(); 'ok'`);
    await wait("window.__saveDone !== null", 15000); const sres = await ev("window.__saveDone");
    const file = await ev(`require('fs').existsSync(StorageManager.fileDirectoryPath() + 'file${slot}.rmmzsave')`);
    await wait("SceneManager._scene instanceof Scene_Map && !SceneManager.isSceneChanging()", 15000);
    await breakFn();                                                                                   // 読み込む前に、状態を壊す
    await ev("SceneManager.push(Scene_Load); 'ok'"); await wait("SceneManager._scene instanceof Scene_Load && !SceneManager.isSceneChanging()", 15000); await sleep(500);
    await ev(`SceneManager._scene.executeLoad(${slot}); 'ok'`);                                      // 実機の Scene_Load の経路(読込 → マップの読み直し → Scene_Map)
    await wait("SceneManager._scene instanceof Scene_Map && !SceneManager.isSceneChanging()", 20000);
    const okMap = await waitMap(MAP); await sleep(1200);
    return { sres, file, okMap };
  };
  const check = async (id, fn) => { try { await fn(); } catch (e) { rec(id + " (script error)", false, String(e.stack || e.message).slice(0, 700)); } console.log("   [" + id + "] done " + JSON.stringify(s.errors().length)); };

  // ================= D0: 開発用マップへ移動(エディタのテストプレイの Playtest だけで行える) =================
  const baseLv = {};
  await check("D0", async () => {
    const info = await json(`({ name: $dataMapInfos[${MAP}] && $dataMapInfos[${MAP}].name, playtest: $gameTemp.isPlaytest() })`);
    const ok = await goMap(MAP, 6, 6);
    const m = await json("({ id: $gameMap.mapId(), note: $dataMap.note.slice(0, 20), names: $gameMap.events().map(function(e){ return e.event().name; }), w: $dataMap.width, h: $dataMap.height })");
    rec(`D0a ${RING}: Playtest で開発用マップ ${MAP}(${info.name})へ移動でき、メモに【開発用マップ】とある`, ok && info.playtest === true && m.id === MAP && m.note.startsWith("【開発用マップ】"), JSON.stringify({ info, id: m.id, note: m.note }));
    const rewards = await json(`$gameMap.events().filter(function(e){ return e.event().pages.some(function(p){ return p.list.some(function(c){ return c.code === 357; }); }); }).map(function(e){ return { id: e.eventId(), name: e.event().name, x: e.x, y: e.y, skills: e.event().pages[0].list.filter(function(c){ return c.code === 357; }).map(function(c){ return c.parameters[3].skillId; }), target: Number(e.event().pages[0].list.filter(function(c){ return c.code === 357; })[0].parameters[3].targetLevel), rank: e.event().pages[0].conditions.variableValid ? [e.event().pages[0].conditions.variableId, e.event().pages[0].conditions.variableValue] : null }; })`);
    rewards.forEach((r, i) => { G[i].reward = r.id; G[i].x = r.x; G[i].y = r.y; });
    rec("D0b 実機に読み込まれた 4 つの報酬イベント: 技ID・目標レベル・ランクの下限(変数と値)が設計書の表のとおり", rewards.length === 4 && G.every((g, i) => JSON.stringify(rewards[i].skills) === JSON.stringify(g.skills) && rewards[i].target === g.target && JSON.stringify(rewards[i].rank) === JSON.stringify(g.rank ? [RANK_VAR, g.rank] : null)), JSON.stringify(rewards.map(r => [r.id, r.target, r.rank, r.skills.length])));
    const helpers = await json("$gameMap.events().filter(function(e){ return /StandIn|Gate/.test(e.event().name); }).map(function(e){ return [e.eventId(), e.event().name]; })");
    G.helper = helpers; for (const id of ALL) baseLv[id] = await level(id);
    rec("D0c 最初は、全 5 技が Lv1・報酬イベントはどれも出ていない(ページなし)・指輪は未所持", ALL.every(id => baseLv[id] === 1) && (await Promise.all(G.map(g => page(g.reward)))).every(p => p === -1) && (await owner()) === "unowned", JSON.stringify({ lv: baseLv, owner: await owner() }));
    await shot("01_map");
  });
  if (!G[0].reward) { console.log("D0 で報酬イベントを読めなかったため中断"); process.exit(1); }
  const HELP = {};                                                                                    // 切り替えイベント: 報酬イベントの番号 → [Bの番号, Cの番号]
  await check("D0h", async () => {
    const h = await json("$gameMap.events().filter(function(e){ return !e.event().pages[0].list.some(function(c){ return c.code === 357; }); }).map(function(e){ return { id: e.eventId(), name: e.event().name, target: (e.event().pages[0].list.filter(function(c){ return c.code === 355; })[0] || { parameters: [''] }).parameters[0] }; })");
    for (const x of h) { const m = /\[\d+, (\d+), "([BC])"\], true/.exec(x.target); if (m) { HELP[m[1]] = HELP[m[1]] || {}; HELP[m[1]][m[2]] = x.id; } }
    rec("D0h 切り替えイベントは、報酬イベントごとに B(Hermes-3・4 は C も)を ON にする", G.every(g => HELP[g.reward] && HELP[g.reward].B && (STORY && g.n >= 3 ? HELP[g.reward].C : true)), JSON.stringify(HELP));
  });
  const switchOn = async (g, ch) => {                                                                 // 切り替えイベントを、実機の F キーで実行する(最初の選択肢 = 「ON」)
    const before = await sw(g.reward, ch); const t = await talk(HELP[g.reward][ch], `helper_${g.name}_${ch}`);
    return { before, after: await sw(g.reward, ch), texts: t.length };
  };

  // ================= D1: 出現(ページの切り替わり) =================
  await check("D1", async () => {
    await ev(`${RANK_VAR ? `$gameVariables.setValue(${RANK_VAR}, 0);` : ""} 'ok'`);
    const sw1 = await switchOn(G[0], "B");
    rec(`D1a ${G[0].name} の切り替えイベントを実行(実キー F)すると B が ON になり、報酬イベントが出る(ページ 0)。台詞と選択肢が出た`, sw1.before === false && sw1.after === true && (await page(G[0].reward)) === 0 && sw1.texts >= 2, JSON.stringify(sw1));
    await shot("02_available_g1");
    for (const g of G.slice(1)) {
      const r = await switchOn(g, "B");
      const p = await page(g.reward);
      rec(`D1b ${g.name}: 切り替え B を ON にしても、${g.rank ? `ランク(変数${RANK_VAR})が ${g.rank} 未満(0)の間は出ない(ページなし)` : "ランク条件がないので出る(ページ 0)"}`, r.after === true && p === (g.rank ? -1 : 0), JSON.stringify({ r, p }));
    }
    for (const g of G.filter(g => g.rank)) {
      const got = [];
      for (const v of [g.rank - 1, g.rank, g.rank + 1]) { await ev(`$gameVariables.setValue(${RANK_VAR}, ${v}); 'ok'`); await sleep(250); got.push([v, await page(g.reward)]); }
      rec(`D1c ${g.name} のランクの境界(変数${RANK_VAR}): ${g.rank - 1} → 出ない / ${g.rank} → 出る / ${g.rank + 1} → 出る`, JSON.stringify(got) === JSON.stringify([[g.rank - 1, -1], [g.rank, 0], [g.rank + 1, 0]]), JSON.stringify(got));
    }
    if (STORY) {
      const r3 = G[2], r4 = G[3];
      rec("D1d Hermes-3・4 は、切り替え B のあとページ 0 は出るが、仮の本編の区切り(C)はまだ OFF", (await sw(r3.reward, "C")) === false && (await sw(r4.reward, "C")) === false && (await page(r3.reward)) === 0, "");
    }
    await ev(`${RANK_VAR ? `$gameVariables.setValue(${RANK_VAR}, 0);` : ""} 'ok'`);
  });

  // ================= D2: 指輪の所持 =================
  await check("D2", async () => {
    await ev(`${RANK_VAR ? `$gameVariables.setValue(${RANK_VAR}, 10);` : ""} 'ok'`); await sleep(250);
    const before = await state(); const rr0 = (await calls()).length;
    const t1 = await talk(G[0].reward, "g1_noring", { shotAt: /./ });
    const after1 = await state();
    rec("D2a 指輪を持っていない: 話しかけると案内が出て、技のレベル・完了・結果の変数・呼び出しは何も変わらない(報酬イベントは続けて話しかけられる)", (await owner()) === "unowned" && t1.length >= 1 && JSON.stringify(after1) === JSON.stringify(before) && (await calls()).length === rr0 && (await page(G[0].reward)) === 0, JSON.stringify({ t1: t1.map(x => x.slice(0, 40)), owner: await owner() }));
    await ev(`$gameSystem._projectRCardDeckData.ringOwnershipState.${RING} = 'actor:2'; 'ok'`);
    const t2 = await talk(G[0].reward, "g1_ally");
    const after2 = await state();
    rec("D2b 指輪を仲間が持っている: 案内が出て、何も変わらない(取り上げない)", (await owner()) === "actor:2" && t2.length >= 1 && JSON.stringify(after2) === JSON.stringify(before) && (await calls()).length === rr0, JSON.stringify({ t2: t2.map(x => x.slice(0, 40)), owner: await owner() }));
    rec("D2c 指輪を持っていない・仲間が持っている間の案内は、それぞれ違う文面", t1.join("|") !== t2.join("|"), "");
    const a = await json(`${D}.assignRingToPlayer('${RING}')`);
    rec("D2d 指輪を主人公の所持にする(DEV の準備。入手のイベントではない)", a.ok === true && (await owner()) === "player", JSON.stringify(a));
  });

  // ================= D3: Lv2 の前提 =================
  await check("D3", async () => {
    for (const [late, early] of [[G[2], G[0]], [G[3], G[1]]]) {
      if (STORY && late.n >= 3) await switchOn(late, "C");                                           // Hermes: 仮の区切りは先に ON(Lv2 の前提だけを確かめる)
      const before = await state(); const rr0 = (await calls()).length;
      const pg = await page(late.reward);
      const t = pg === 0 ? await talk(late.reward, `${late.name}_beforeLv2`) : [];
      const after = await state();
      rec(`D3 ${late.name}: ${early.name}(Lv2)の前に話しかけても、案内だけで、Lv1 → Lv3 にならない・完了にならない・呼び出さない`, pg === 0 && t.length >= 1 && JSON.stringify(after) === JSON.stringify(before) && (await calls()).length === rr0, JSON.stringify({ pg, t: t.map(x => x.slice(0, 30)) }));
    }
  });

  // ================= D4: 失敗(戦闘中)と再試行 =================
  await check("D4", async () => {
    await ev(`${FC}.setDevAllowOutsideEncounter(true); ${FC}.begin(); 'ok'`); await sleep(500);
    const inCombat = await ev("ProjectRCombatPresence.isCombatActive()");
    const before = await state(); const rr0 = (await calls()).length;
    const t = await talk(G[0].reward, "g1_combat", { shotAt: /./ });
    const after = await state(); const rr = (await calls()).slice(rr0);
    rec("D4a 戦闘中は、報酬のコマンドが -4 を返して中断する: 最初の技も上がらない・完了にならない・案内が出る・報酬イベントはそのまま", inCombat && rr.length === 1 && rr[0].after === -4 && after.v109 === -4 && JSON.stringify(after.lv) === JSON.stringify(before.lv) && after.A[0] === false && t.length >= 1 && (await page(G[0].reward)) === 0, JSON.stringify({ rr, after, t: t.map(x => x.slice(0, 30)) }));
    await ev(`${FC}.end(); 'ok'`); const settled = await calm();
    const t2 = await talk(G[0].reward, "g1_retry", { shotAt: /Lv2|なった|強く/ });
    const st = await state();
    rec("D4b 戦闘が終われば、同じイベントをやり直せて成功する: 3 技が Lv2 になり、完了(A)が ON・ページが完了後(1)に変わる・結果は 1", settled && JSON.stringify(st.lv.slice(0, 3)) === "[2,2,2]" && st.A[0] === true && (await page(G[0].reward)) === 1 && st.v109 === 1, JSON.stringify({ settled, st, t: t2.length }));
    rec(`D4c ${G[0].name}: ほかの組の技(${SETB.join("・")})・ほかの組の完了は変わらない`, JSON.stringify(st.lv.slice(3)) === "[1,1]" && st.A.slice(1).every(a => a === false), JSON.stringify(st));
    await shot("03_g1_done");
  });

  // ================= D5: ランクの境界から 4 組を実行 =================
  const runGroup = async (g, tag) => {
    const before = await state(), rr0 = (await calls()).length;
    const t = await talk(g.reward, tag, { shotAt: /./ });
    const st = await state(), rr = (await calls()).slice(rr0);
    const own = g.skills.map(id => ALL.indexOf(id));
    return { t, st, rr, ok: own.every(i => st.lv[i] === g.target) && st.A[g.n - 1] === true && rr.length === g.skills.length && rr.every(x => x.after === 1 && x.lv === g.target) && (await page(g.reward)) === 1 && before.A[g.n - 1] === false };
  };
  await check("D5", async () => {
    // 2組目: ランクの境界(7)。手前では話しかけても何も起きず、境界で成功する
    if (G[1].rank) {
      await ev(`$gameVariables.setValue(${RANK_VAR}, ${G[1].rank - 1}); 'ok'`); await sleep(250);
      const before = await state(); const t = await talk(G[1].reward, "g2_belowRank");
      rec(`D5a ${G[1].name}: ランク ${G[1].rank - 1} では話しかけても何も起きない(台詞なし・変化なし)`, t.length === 0 && JSON.stringify(await state()) === JSON.stringify(before), "");
      await ev(`$gameVariables.setValue(${RANK_VAR}, ${G[1].rank}); 'ok'`); await sleep(250);
    }
    const r2 = await runGroup(G[1], "g2");
    rec(`D5b ${G[1].name}: ちょうど境界(ランク ${G[1].rank || "なし"})で成功: ${SETB.join("・")} が Lv2・完了・結果 1(呼び出し ${r2.rr.length} 回)`, r2.ok, JSON.stringify({ st: r2.st, rr: r2.rr.map(x => [x.skillId.replace(RING + "_", ""), x.after, x.lv]) }));
    await shot("04_g2_done");
  });

  // ---- D6: 保存と読込(1・2 組目のあと) ----
  let saved12 = null;
  await check("D6", async () => {
    saved12 = await ev("JsonEx.stringify(DataManager.makeSaveContents())");
    rec("D6a セーブ内容に、報酬のための新しい保存領域は入らない(ランク・必要ランク・RingRewards の語が無い)", !/RingRewards|rankVariable|requiredRank|_projectRRingRewards/.test(saved12), `len=${saved12.length}`);
    const before = JSON.stringify(await state());
    await ev(`${D}.setCardLevel('${SETA[0]}', 1); ${G[0].reward ? `$gameSelfSwitches.setValue([${MAP}, ${G[0].reward}, 'A'], false);` : ""} 'ok'`);   // 読み込む前に、状態を壊す
    const broken = JSON.stringify(await state());
    const ok = await reload(saved12);
    rec("D6b 実行中の状態の読込(実機のマップの読み直し): 読む前に壊した状態(1 組目が未完了・最初の技が Lv1)が、保存時(Lv2・完了)に戻る", ok && broken !== before && JSON.stringify(await state()) === before && (await page(G[0].reward)) === 1, JSON.stringify({ broken, now: await state() }));
    if (isolated) {
      // 実際のセーブファイル(隔離したコピーの save/ だけ)へ保存 → 状態を壊す → 実機の Scene_Load の経路で読み込む
      const rt = await realRoundtrip(9, () => ev(`${D}.setCardLevel('${SETB[0]}', 1); $gameSelfSwitches.setValue([${MAP}, ${G[1].reward}, 'A'], false); 'ok'`));
      const { sres, file, okMap } = rt;
      rec("D6c 実際のセーブファイル(隔離コピーの save/file9)へ保存 → Scene_Load の経路で読込: ファイルができ、読んだあとレベルと完了が保存時のとおり", sres === "ok" && file === true && okMap && JSON.stringify(await state()) === before && (await ev("$gameSystem.constructor.name === 'Game_System'")), JSON.stringify({ sres, file, okMap, now: await state() }));
    } else rec("D6c 実際のセーブファイルの確認は、保存先が本物の save/ のためスキップ(未実施)", true, "skipped");
    await shot("05_after_load");
  });

  // ---- D5(続き): 読込後に 3・4 組目 ----
  await check("D5c", async () => {
    await ev(`${RANK_VAR ? `$gameVariables.setValue(${RANK_VAR}, ${G[2].rank - 1});` : ""} 'ok'`); await sleep(250);
    if (STORY) { await switchOn(G[2], "C"); await switchOn(G[3], "C"); }
    if (G[2].rank) {
      const before = await state(); const t = await talk(G[2].reward, "g3_belowRank");
      rec(`D5c-1 ${G[2].name}: ランク ${G[2].rank - 1} では何も起きない`, t.length === 0 && JSON.stringify(await state()) === JSON.stringify(before), "");
      await ev(`$gameVariables.setValue(${RANK_VAR}, ${G[2].rank}); 'ok'`); await sleep(250);
    }
    const r3 = await runGroup(G[2], "g3");
    rec(`D5c-2 ${G[2].name}(読込後): ${SETA.join("・")} が Lv2 → Lv3・完了・呼び出しの前の保存レベルは 2(Lv1 → Lv3 はない)`, r3.ok, JSON.stringify({ st: r3.st, rr: r3.rr.map(x => [x.skillId.replace(RING + "_", ""), x.after, x.lv]) }));
    if (G[3].rank) {
      await ev(`$gameVariables.setValue(${RANK_VAR}, ${G[3].rank - 1}); 'ok'`); await sleep(250);
      const before = await state(); const t = await talk(G[3].reward, "g4_belowRank");
      rec(`D5c-3 ${G[3].name}: ランク ${G[3].rank - 1} では何も起きない`, t.length === 0 && JSON.stringify(await state()) === JSON.stringify(before), "");
      await ev(`$gameVariables.setValue(${RANK_VAR}, ${G[3].rank}); 'ok'`); await sleep(250);
    }
    const r4 = await runGroup(G[3], "g4");
    rec(`D5c-4 ${G[3].name}: ${SETB.join("・")} が Lv3・完了。5 技すべてが Lv3、4 組すべて完了`, r4.ok && r4.st.lv.every(x => x === 3) && r4.st.A.every(Boolean), JSON.stringify(r4.st));
    await shot("06_all_done");
    // 完了後の再実行: 完了後のページ(1)の台詞だけで、何も呼ばない・何も変わらない
    const before = await state(); const rr0 = (await calls()).length;
    const again = [];
    for (const g of G) again.push((await talk(g.reward, `${g.name}_again`)).length);
    rec("D5d 完了後に 4 組とも話しかけ直しても、完了後の台詞だけ(1 回ずつ)で、レベル・完了・呼び出しは何も変わらない", again.every(n => n >= 1) && JSON.stringify(await state()) === JSON.stringify(before) && (await calls()).length === rr0, JSON.stringify(again));
    const total = (await calls()).filter(x => x.after === 1).length;
    rec("D5e この実行の報酬の呼び出しは、成功(結果 1)が 10 回(5 技 × Lv2・Lv3)", total === 10, `${total} 回 / 失敗: ${JSON.stringify((await calls()).filter(x => x.after !== 1).map(x => [x.skillId, x.after]))}`);
    const fin = JSON.stringify(await state());
    if (isolated) {
      const rt = await realRoundtrip(8, () => ev(`${D}.setCardLevel('${ALL[0]}', 1); $gameSelfSwitches.setValue([${MAP}, ${G[3].reward}, 'A'], false); 'ok'`));
      rec("D6d 4 組完了後の実際のセーブ(slot 8)を Scene_Load で読み込むと、5 技 Lv3・4 組の完了が残る", rt.sres === "ok" && rt.file && rt.okMap && JSON.stringify(await state()) === fin, JSON.stringify({ rt, now: await state() }));
    } else rec("D6d 実際のセーブファイルの確認は、保存先が本物の save/ のためスキップ(未実施)", true, "skipped");
  });

  // ================= D7: 実機のキー・マウスでのスキル(戦闘の動作)。Lv3 のスキルが実際に動く =================
  await check("D7", async () => {
    await goMap(1, 44, 12); await ev("(function(){ [[1, 52, 15]].forEach(function(p){ var e = $gameMap.event(p[0]); if (e) { e.locate(p[1], p[2]); e._realX = p[1]; e._realY = p[2]; } }); return 'ok'; })()");
    const lvs = await levels(ALL);
    rec("D7a 実マップ(Map001)へ移った後も、5 技は Lv3(状態は場所移動で保たれる)", lvs.every(x => x === 3) && (await owner()) === "player", JSON.stringify(lvs));
    const eff = JSON.parse(await ev(`fetch('data/ProjectR_CardBalance.json').then(function(r){ return r.json(); }).then(function(j){ var out = {}; ${JSON.stringify(ALL)}.forEach(function(id){ var e3 = ${BAL}.effects(id, 3), l3 = j.cards[id].levels['3']; out[id] = [JSON.stringify(${BAL}.effects(id, 1)), JSON.stringify(e3), Object.keys(l3).every(function(k){ return e3[k] === l3[k]; }), j.cards[id].cooldownSeconds]; }); return JSON.stringify(out); })`));
    rec("D7b 実機の数値表(ProjectRCardBalance)で、5 技とも Lv3 の効果が Lv1 と違い、データの Lv3 の値(levels[3])を含む", ALL.every(id => eff[id][0] !== eff[id][1] && eff[id][2] === true), JSON.stringify(ALL.map(id => [id.replace(RING + "_", ""), eff[id][0] !== eff[id][1]])));
    await ev(`(function(){ ${FC}.end(); ${FC}.setLoadoutSource('auto'); ['lmb','shift','e','x','c'].forEach(function(sl){ ${RL}.clearSkill(sl); }); return ${RL}.equipRing('${RING}').ok; })()`);
    const slots = {}; const order = ["lmb", "shift", "e", "x", "c"];
    for (const id of ALL) for (const sl of order) { if (Object.values(slots).includes(id) || slots[sl]) continue; if (await ev(`${RL}.setSkill('${sl}', '${id}').ok`)) { slots[sl] = id; break; } }
    rec("D7c 指輪を装備して、5 技を 5 つのスロット(LMB・Shift・E・X・C)に入れられる(実機の RingLoadout)", Object.keys(slots).length === 5 && (await json(`${RL}.getSlots()`)) && ALL.every(id => Object.values(slots).includes(id)), JSON.stringify(slots));
    await ev(`${FC}.begin(); $gameParty.leader().setHp($gameParty.leader().mhp); 'ok'`); await sleep(400);
    // HUD の見た目(スクリーンショットの目視の監査で見つけた 2 件の再発防止): ① 5 つのスロットのアイコンが、実際に描かれる(IconSet の空きマスでない) ② 案内行(RMB / R)がスロットの列に揃う
    const HUDL = "SceneManager._scene._projectRBattleHudLayer";
    const icons = JSON.parse(await ev(`(function(){ var L = ${HUDL}, bm = ImageManager.loadSystem('IconSet'), out = []; var slots = L._skillHUD._slots.slice(0, 5); slots.forEach(function(s){ var i = s._icon ? s._icon._iconIndex : -1, px = -1; try { if (i >= 0 && bm.isReady()) { var d = bm.context.getImageData((i % 16) * 32, Math.floor(i / 16) * 32, 32, 32).data, n = 0; for (var k = 3; k < d.length; k += 4) if (d[k] > 16) n++; px = n; } } catch (e) { px = -2; } out.push([i, px, s.visible]); }); return JSON.stringify(out); })()`));
    rec("D7f 5 スロットのアイコン: すべて番号があり(0 でない)、IconSet の実際の絵が描かれる(空きマスでない。画素を読む)", icons.length === 5 && icons.every(x => x[0] > 0 && x[1] > 0 && x[2] === true), JSON.stringify(icons));
    const guide = () => json(`(function(){ var L = ${HUDL}; return { field: L._skillHUD._field, gx: L._fieldGuideHUD.x, gy: L._fieldGuideHUD.y, s0: L._skillHUD._slots[0].x, vis: L._fieldGuideHUD.visible }; })()`);
    const aligned = g => g.field === true && g.vis === true && Math.abs(g.gx - (g.s0 + 6)) < 0.5;
    const g1 = await guide();
    rec("D7g 戦闘に入った直後、案内行(RMB 射撃 / R リロード)の x が、スキル枠の列の左端 + 6 に揃っている(右へずれていない)", aligned(g1), JSON.stringify(g1));
    // 実際には起きる遅れの再現: スキル枠がフィールド表示になるのは 4 フレームに 1 回。案内行がそれより先に置かれても、フィールド表示に切り替わったら置き直されること
    await ev(`(function(){ var L = ${HUDL}; L._skillHUD._field = false; L._fieldGuideHUD._signature = ''; return 'ok'; })()`); await sleep(400);
    const g2 = await guide();
    rec("D7h 案内行が先に通常表示の幅で置かれてしまった場合(遅れの再現)でも、スキル枠がフィールド表示になった後は、案内行が列に揃い直る", aligned(g2), JSON.stringify(g2));
    await ev(`(function(){ var e = $gameMap.event(2); ${FC}.detachEnemy && ${FC}.detachEnemy(2); PluginManager.callCommand(Object.assign(new Game_Interpreter(), { _eventId: 0 }), 'Hendrix_Action_Engine', 'UpdateEventHp', { eventId: '2', value: '+9000', exceedMaxHealth: 'true' }); var x = $gamePlayer._realX + 2.2, y = $gamePlayer._realY; e.locate(x, y); e._realX = x; e._realY = y; return 'ok'; })()`); await sleep(250);
    const KEYFOR = { lmb: () => c.click(undefined, 60), shift: () => c.tap("Shift", 80), e: () => c.tap("E", 70), x: () => c.tap("X", 70), c: () => c.tap("C", 70) };
    const out = [];
    // 絶(hermes_zetsu)には 2 つの Cooldown がある: カードの定義(ProjectR_CardBalance.json の cooldownSeconds = 0.5 秒)と、FieldCombat の実際のスキル定義(MobilityCooldown。既定 3 秒)。
    //   画面に出るのは後者。値は決め打ちにせず、実機の FieldCombat.getSkillDefs() から読む(プラグインのパラメータで変わっても追従する)。
    const defCd = RING === "hermes" ? (await json(`${FC}.getSkillDefs()`)).hermes_zetsu.cooldown : null;
    for (const sl of order) {
      const id = slots[sl]; if (!id) continue;
      await ev("$gamePlayer.center($gamePlayer._realX, $gamePlayer._realY); $gameParty.leader().setHp($gameParty.leader().mhp); 'ok'"); await sleep(150);
      const p = await json("(function(){ var e = $gameMap.event(2); return { x: Math.round(e.screenX()), y: Math.round(e.screenY() - 24) }; })()"); await c.pointer(p.x, p.y);
      const cd0 = await json(`${FC}.getCooldowns()`); const hp0 = await ev("$gameMap.getCurrentEventHp(2)");
      await KEYFOR[sl](); await sleep(500);
      const last = await json(`${FC}.getLastResult()`), cd1 = await json(`${FC}.getCooldowns()`), hp1 = await ev("$gameMap.getCurrentEventHp(2)");
      out.push({ sl, id: id.replace(RING + "_", ""), ok: !!(last && last.ok), reason: last && last.reason, cd: cd1[id] || cd1[sl] || null, expCd: id === "hermes_zetsu" ? defCd : eff[id][3], cardCd: eff[id][3], hpLoss: hp0 - hp1 });
      if (sl === "lmb") await shot("07_lmb_effect"); else if (sl === "e") await shot("08_e_effect");
      await sleep(900);
    }
    s.__skillOut = out;
    rec("D7d 実機のキー(LMB クリック・Shift・E・X・C)で 5 技を使う: それぞれ発動し(結果 ok)、Cooldown が始まる(データの冷却秒数に近い)か、敵に当たって HP が減る(観測できる反応がある)", out.length === 5 && out.every(o => (o.ok || o.cd > 0 || o.hpLoss > 0) && (!o.cd || !o.expCd || (o.cd <= o.expCd + 0.2 && o.cd >= o.expCd - 2))), JSON.stringify(out));
    if (RING === "hermes") {
      const z = out.find(o => o.id === "zetsu");
      // カードの Cooldown とスロットの Cooldown を区別する: 2 つの値は違い(区別できる)、観測した残り時間はカードの値(0.5 秒)では説明できず、
      //   スロットの値(defCd)から経過時間(キー押下からおよそ 0.5〜1.5 秒)を引いた範囲に入る。カードの値なら 0.5 秒後には 0 になっているはず。
      rec("D7e 絶の Cooldown: カードの定義(cooldownSeconds)とスロットの定義(MobilityCooldown)は別の値で、実機で観測した残りはスロットの値の側(カードの値より大きく、スロットの値以下で、その値から経過時間を引いた範囲)",
        !!z && z.cardCd > 0 && defCd > z.cardCd && z.cd > z.cardCd && z.cd <= defCd && z.cd >= defCd - 1.5, JSON.stringify({ cardCd: z && z.cardCd, slotCd: defCd, observed: z && z.cd }));
    }
    // D7i: 左下の「RMB 射撃 7/7」の位置に赤い絵が重なって見える(目視の監査で気づいた)。その正体: HUD の部品ではなく、マップ上のイベント(Map001 の 7 番イベントの宝箱の絵 !SF_Chest)が、HUD の下に隠れて見えている。
    //   HUD は常にマップより前に描かれる(意図した重なり)。HUD 側でこの位置に描くのは、案内行の文字(射撃・弾数。弾数は緑)だけ。
    const AMMO_SCAN = hide => `(function(){ var L = ${HUDL}, R = { l: 515, t: 845, r: 610, b: 897 }, hud = [], map = [];
      function nm(o){ return (o.constructor && o.constructor.name) || '?'; }
      function inR(o){ var b; try { b = o.getBounds(); } catch (e) { return false; } return o.worldVisible !== false && b.width > 0 && b.height > 0 && b.width < 300 && b.height < 120 && b.x < R.r && b.x + b.width > R.l && b.y < R.b && b.y + b.height > R.t; }
      (function walk(o){ if (inR(o) && o.children.length === 0) hud.push({ cls: nm(o), parent: nm(o.parent), sig: o._signature ? String(o._signature) : null }); o.children.forEach(walk); })(L);
      (function walk(o){ if (nm(o) === 'Sprite_Character' && inR(o)) { map.push({ id: o._character && o._character.eventId ? o._character.eventId() : null, name: o._character && o._character.event ? o._character.event().name : null, img: o.bitmap && o.bitmap._url }); if (${hide} && o._character && o._character.setTransparent) { window.__hid = (window.__hid || []).concat([o._character.eventId()]); o._character.setTransparent(true); } } o.children.forEach(walk); })(SceneManager._scene._spriteset);
      return JSON.stringify({ hud: hud, map: map }); })()`;
    const ammo = JSON.parse(await ev(AMMO_SCAN(false)));
    await shot("09_ammo_region");
    const hudText = ammo.hud.map(x => { try { const [t, o] = JSON.parse(x.sig); return { t, color: o && o.color, cls: x.cls, parent: x.parent }; } catch (e) { return { t: null, color: null, cls: x.cls, parent: x.parent }; } });
    const ammoTxt = hudText.find(x => /^\d+\/\d+$/.test(x.t || ""));
    rec("D7i 左下の「7/7」の位置の重なり: HUD 側が描くのは案内行の文字(Sprite_ProjectRText)だけで、弾数(n/m)は緑(#53c58a)の 1 つ。赤い絵は HUD の部品ではなく、マップのイベントの絵(Sprite_Character)が HUD の下に見えている(意図した重なり順)",
      hudText.length >= 1 && hudText.every(x => x.cls === "Sprite_ProjectRText" && x.parent === "Sprite_ProjectRFieldGuideHUD") && !!ammoTxt && /53c58a/i.test(String(ammoTxt.color)) && ammo.map.length >= 1 && ammo.map.every(x => x.id !== null && /\.png/.test(x.img || "")),
      JSON.stringify({ hudText, map: ammo.map }));
    // マップのイベントを一時的に透明にすると、赤い絵は消える(HUD の文字は残る)。見た目の証跡のスクリーンショットも残す。終わったら元に戻す。
    await ev(AMMO_SCAN(true)); await sleep(400); await shot("10_ammo_region_map_sprite_hidden");
    const ammo2 = JSON.parse(await ev(AMMO_SCAN(false)));
    await ev(`(function(){ (window.__hid || []).forEach(function(id){ $gameMap.event(id).setTransparent(false); }); window.__hid = []; return 'ok'; })()`);
    rec("D7i2 重なっているマップのイベントを透明にすると、その位置に残る描画は HUD の文字(射撃・弾数)だけになる(赤い絵はマップ側のもの。確認後に元へ戻す)",
      ammo2.map.length === 0 && ammo2.hud.length === ammo.hud.length, JSON.stringify({ afterHide: ammo2 }));
    await ev(`${FC}.end(); 'ok'`);
  });

  // ================= D10: 台詞の最終表示・\V[n] の置き換え(実機の本物のメッセージウィンドウ) =================
  await check("D10", async () => {
    const bad = messages.filter(m => !(m.complete === true && m.winOk === true && m.w <= m.iw && m.h <= m.ih && m.rows <= m.maxRows && !/\\[VvNnPpIiCc]\[|undefined|NaN|\[object/.test(m.converted || "")));
    rec(`D10a この実行で出たすべての台詞(${messages.length} 件)が、最後まで表示され(▼・選択肢が出る)、文字の大きさ・行数が台詞ウィンドウの内側に収まり(クリップなし)、ウィンドウが画面内で、変換されない制御文字・undefined・NaN が残っていない`,
      messages.length >= 30 && bad.length === 0, bad.length ? JSON.stringify(bad.slice(0, 3)) : `最大の幅 ${Math.max(...messages.map(m => m.w))} / ${messages[0].iw}、最大の高さ ${Math.max(...messages.map(m => m.h))} / ${messages[0].ih}`);
    const vm = messages.filter(m => /\\V\[109\]/.test(m.text));
    rec("D10b 実際のイベントの失敗の台詞(戦闘中 -4)の \\V[109] が、MZ の本物の変換で、その時の変数の値に置き換わって表示される(元の文の \\V[109] だけが数値に変わる)",
      vm.length >= 1 && vm.every(m => m.converted === m.text.replace(/\\V\[109\]/g, String(m.v109)) && m.v109 === -4), JSON.stringify(vm.map(m => [m.text, m.converted, m.v109])));
    // 失敗の台詞の経路: 実イベントの命令(実際の 101・401)を、本物のインタプリタ(マップの _interpreter)で、結果コードを変えて実行する
    await goMap(MAP, 6, 6); await calm();
    const failCmds = JSON.parse(await ev(`(function(){ var out = []; $gameMap.events().forEach(function(e){ e.event().pages.forEach(function(p){ var l = p.list; for (var i = 0; i < l.length; i++) { if (l[i].code === 401 && /\\\\V\\[109\\]/.test(l[i].parameters[0])) { var j = i; while (j > 0 && l[j].code !== 101) j--; out.push({ ev: e.eventId(), cmds: l.slice(j, i + 1).filter(function(c){ return c.code === 101 || c.code === 401; }) }); } } }); }); return JSON.stringify(out); })()`));
    const CODES = [-4, -6, -9, 0, 2], picks = failCmds.length >= 2 ? [failCmds[0], failCmds[failCmds.length - 1]] : failCmds;
    for (const code of CODES) for (const fc of picks) {
      await ev(`$gameVariables.setValue(109, ${code}); $gameMap._interpreter.setup(${JSON.stringify(fc.cmds.concat([{ code: 0, indent: 0, parameters: [] }]))}, ${fc.ev}); 'ok'`);
      await drive(`failpath${code}`, 20000);
    }
    const fp = messages.filter(m => /^failpath/.test(m.tag));
    const okFp = CODES.every(code => picks.every(() => true) && fp.filter(m => m.tag === `failpath${code}`).length === picks.length && fp.filter(m => m.tag === `failpath${code}`).every(m => m.complete === true && m.w <= m.iw && m.h <= m.ih && m.converted.includes(`コード ${code}`) && !/\\V/.test(m.converted)));
    rec(`D10c 失敗の台詞の全経路: 実イベントの失敗の台詞(${failCmds.length} 件のうち 2 件)を、結果コード ${CODES.join(" / ")} で実行 → どれも最後まで表示され、収まり、\\V[109] が「コード <値>」に置き換わる。実行後に台詞・イベントが残らない`,
      failCmds.length >= 2 && okFp && !(await ev("$gameMessage.isBusy() || $gameMap.isEventRunning()")), JSON.stringify({ found: failCmds.length, shown: fp.map(m => [m.tag, m.converted, m.complete]) }));
  });

  const errs = s.errors();
  rec("D8 Console のエラーなし(実行中に出た例外・console.error が 0)", errs.length === 0, errs.slice(0, 3).join(" | "));
  rec("D9 本物の save/ には何も書かれていない(隔離コピーで実行。本物の保存先なら saveObject をブロックして 0 回)", isolated ? !/ProjectR_Rebuild[\\/]save/i.test(saveDir) : (await ev("window.__writes")) === 0, saveDir);
  const failed = s.results.filter(r => !r.ok);
  console.log(`\n[${RING}] ${s.results.length - failed.length}/${s.results.length} PASS`); if (failed.length) console.log("FAIL:", failed.map(f => f.id).join(" / "));
  const fs = require("fs");
  fs.writeFileSync(`${OUTDIR}/${RING}_results.json`, JSON.stringify(s.results, null, 1));
  fs.writeFileSync(`${OUTDIR}/${RING}_messages.json`, JSON.stringify(messages, null, 1));
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
