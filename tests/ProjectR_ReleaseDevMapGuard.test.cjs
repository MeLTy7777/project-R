"use strict";
// Stage 5-B4 最終: 公開物に開発用の報酬マップ(Map012〜016)が入らないための確認(tools/check_release_dev_maps.cjs)のテスト。
//   RPGツクールMZの配布(デプロイ)は未使用のマップを自動では除外しないため、配布の出力フォルダを調べる「調べるだけ」の確認を用意した。何も書き換えない・削除しない(開発用マップは残す)。
//   ここでは ①開発中のプロジェクトでは「見つかる」(確認が空振りしていない)②開発用マップを取り除いた出力は通る ③1つでも残っていれば失敗する ④調べられないときは失敗(終了コード 2)を確かめる。
//   RPGツクールMZの実際の配布の出力は使わない(起動しない)。出力フォルダの形は、data/ の位置の 3 通り(data、www/data、package.nw/data)を試す。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { checkRelease, DEV_REWARD_MAPS } = require("../tools/check_release_dev_maps.cjs");

const project = path.resolve(__dirname, "..");
const tool = path.join(project, "tools", "check_release_dev_maps.cjs");
const DEV_IDS = DEV_REWARD_MAPS.map(m => m[0]);
const pad = id => String(id).padStart(3, "0");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "projectr-release-guard-"));
process.on("exit", () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* 後片づけに失敗しても結果には関係しない */ } });
let passed = 0;
function test(name, fn) { const t0 = Date.now(); fn(); console.log(`ok ${++passed} - ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }

// 配布の出力を想定した一時フォルダ: 本物の data/*.json を写し、開発用の報酬マップ(ファイルと MapInfos の行)だけ取り除く。sub は data の場所。
let seq = 0;
function makeRelease({ sub = "data", keepDev = false } = {}) {
    const root = path.join(tmp, "release" + (++seq)), data = path.join(root, sub);
    fs.mkdirSync(data, { recursive: true });
    for (const f of fs.readdirSync(path.join(project, "data")).filter(f => f.endsWith(".json"))) {
        if (!keepDev && DEV_IDS.some(id => f === `Map${pad(id)}.json`)) continue;
        fs.copyFileSync(path.join(project, "data", f), path.join(data, f));
    }
    if (!keepDev) {
        const infos = JSON.parse(fs.readFileSync(path.join(data, "MapInfos.json"), "utf8"));
        for (const id of DEV_IDS) infos[id] = null;
        fs.writeFileSync(path.join(data, "MapInfos.json"), JSON.stringify(infos));
    }
    return { root, data };
}
const editJson = (file, edit) => { const v = JSON.parse(fs.readFileSync(file, "utf8")); edit(v); fs.writeFileSync(file, JSON.stringify(v)); };
const listing = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(d => d.isFile()).map(d => path.join(d.parentPath || d.path, d.name) + ":" + fs.statSync(path.join(d.parentPath || d.path, d.name)).size + ":" + fs.statSync(path.join(d.parentPath || d.path, d.name)).mtimeMs).sort();

test("開発中のプロジェクトでは見つかる(確認が空振りしていない): 5 つのマップのファイルと MapInfos の 12〜16 番がすべて報告され、終了コードは 1。別の開発用マップは注意として出る", () => {
    const r = checkRelease(project);
    assert.equal(r.code, 1);
    for (const [id, name] of DEV_REWARD_MAPS) {
        assert.ok(r.findings.some(f => f.includes(`Map${pad(id)}.json(${name})`)), `Map${pad(id)} のファイル`);
        assert.ok(r.findings.some(f => f.includes(`MapInfos.json の ${id} 番(${name})`)), `MapInfos の ${id} 番`);
    }
    assert.equal(r.findings.length, 10, "ファイル 5 + MapInfos 5(ほかの理由では見つからない): " + r.findings.join(" / "));
    assert.deepEqual(r.errors, []);
    assert.ok(r.warnings.some(w => w.includes("DEV_CombatTestArena")) && r.warnings.some(w => w.includes("TEST_SOUL")), "既存の別の開発用マップは、この確認の対象外として注意だけ出す");
    assert.ok(!r.warnings.some(w => /Reward/.test(w)), "報酬の開発用マップは注意ではなく NG");
});

test("取り除いた出力は通る: 本物のデータから Map012〜016 と MapInfos の 12〜16 番だけを除いたもの(data / www/data / package.nw/data のどの位置でも)は、終了コード 0", () => {
    for (const sub of ["data", path.join("www", "data"), path.join("package.nw", "data")]) {
        const { root, data } = makeRelease({ sub }), r = checkRelease(root);
        assert.deepEqual([r.code, r.findings, r.errors, r.dataDirs], [0, [], [], [data]], sub);
    }
    const { root } = makeRelease(), res = spawnSync(process.execPath, [tool, root], { encoding: "utf8" });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /OK: .*Map012〜016/);
    assert.match(res.stdout, /手動のテストプレイの代わりにはなりません/);
});

test("1つでも残っていれば失敗(終了コード 1): ファイルだけ・MapInfos の行だけ・番号を変えたコピー(名前)・番号を変えたコピー(メモの印)・本編からの場所移動の残り・開始位置", () => {
    const cases = {
        "ファイルだけ残っている": ({ data }) => fs.copyFileSync(path.join(project, "data", "Map013.json"), path.join(data, "Map013.json")),
        "MapInfos の行だけ残っている": ({ data }) => editJson(path.join(data, "MapInfos.json"), v => { v[15] = { id: 15, expanded: false, name: "DEV_ThemisReward", order: 15, parentId: 0, scrollX: 0, scrollY: 0 }; }),
        "番号を変えて名前だけ残っている": ({ data }) => editJson(path.join(data, "MapInfos.json"), v => { v[30] = { id: 30, expanded: false, name: "DEV_JanusReward", order: 30, parentId: 0, scrollX: 0, scrollY: 0 }; }),
        "番号を変えたコピーがメモの印で見つかる": ({ data }) => { const m = JSON.parse(fs.readFileSync(path.join(project, "data", "Map014.json"), "utf8")); fs.writeFileSync(path.join(data, "Map031.json"), JSON.stringify(m)); },
        "本編のマップからの場所移動が残っている": ({ data }) => editJson(path.join(data, "Map001.json"), m => { m.events.filter(Boolean)[0].pages[0].list.unshift({ code: 201, indent: 0, parameters: [0, 16, 1, 1, 2, 0] }); }),
        "コモンイベントからの場所移動が残っている": ({ data }) => editJson(path.join(data, "CommonEvents.json"), m => { m.filter(Boolean)[0].list.unshift({ code: 201, indent: 0, parameters: [0, 12, 1, 1, 2, 0] }); }),
        "開始位置が開発用マップ": ({ data }) => editJson(path.join(data, "System.json"), s => { s.startMapId = 14; })
    };
    for (const [name, mutate] of Object.entries(cases)) {
        const rel = makeRelease(); mutate(rel);
        const r = checkRelease(rel.root);
        assert.equal(r.code, 1, name + ": " + JSON.stringify(r));
        assert.ok(r.findings.length >= 1, name);
        const res = spawnSync(process.execPath, [tool, rel.root], { encoding: "utf8" });
        assert.equal(res.status, 1, name);
        assert.match(res.stdout, /NG: /, name);
    }
});

test("調べられなければ失敗(終了コード 2): 指定なし・存在しないフォルダ・data が無い・MapInfos が壊れている・マップのファイルが壊れている", () => {
    const none = spawnSync(process.execPath, [tool], { encoding: "utf8" });
    assert.equal(none.status, 2); assert.match(none.stderr, /使い方/);
    assert.equal(checkRelease(path.join(tmp, "nothing-here")).code, 2);
    const empty = path.join(tmp, "empty"); fs.mkdirSync(empty);
    assert.equal(checkRelease(empty).code, 2);
    const broken = makeRelease(); fs.writeFileSync(path.join(broken.data, "MapInfos.json"), "{ 壊れている");
    assert.equal(checkRelease(broken.root).code, 2);
    const brokenMap = makeRelease(); fs.writeFileSync(path.join(brokenMap.data, "Map001.json"), "{ 壊れている");
    const r = checkRelease(brokenMap.root);
    assert.equal(r.code, 2, "読めないマップがあるときは、入っていないとは言えない");
    for (const f of [empty, broken.root]) assert.equal(spawnSync(process.execPath, [tool, f], { encoding: "utf8" }).status, 2);
});

test("調べるだけで、何も書き換えない: 実行の前後で、出力フォルダのファイルの一覧・大きさ・更新時刻が変わらない。プロジェクトの data にも手を加えない", () => {
    const rel = makeRelease({ keepDev: true }), before = listing(rel.root), projectBefore = listing(path.join(project, "data"));
    spawnSync(process.execPath, [tool, rel.root], { encoding: "utf8" });
    assert.deepEqual(listing(rel.root), before);
    spawnSync(process.execPath, [tool, project], { encoding: "utf8" });
    assert.deepEqual(listing(path.join(project, "data")), projectBefore);
    assert.ok(fs.existsSync(path.join(project, "data", "Map012.json")) && fs.existsSync(path.join(project, "data", "Map016.json")), "開発用マップは削除されない");
});

console.log(`passed ${passed}`);
