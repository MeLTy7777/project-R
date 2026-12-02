#!/usr/bin/env node
"use strict";
// 公開(配布用の出力)に、開発専用の報酬マップ(Map012〜016)が入っていないかを調べる。調べるだけで、何も書き換えない・削除しない。
//   使い方:  node tools/check_release_dev_maps.cjs <配布用の出力フォルダ>
//   フォルダの中の data/(または www/data、package.nw/data)を調べる。開発中のプロジェクトそのものを指定すると、開発用マップが見つかって失敗するのが正しい動き。
//   終了コード: 0 = 開発用マップは入っていない / 1 = 入っている(公開してはいけない) / 2 = 調べられなかった(フォルダや data が無い・JSON が読めない・指定がない)。2 のときも公開してはいけない。
//   RPGツクールMZの「配布(デプロイ)」の出力は、未使用のマップを自動では除外しないため、配布の前に Map012〜016 と MapInfos の12〜16番を取り除き(docs/ProjectR_Stage5B4_ReleaseChecklist.md)、この確認を通す。
const fs = require("node:fs");
const path = require("node:path");

// 開発専用の報酬マップ(Stage 5-B4)。番号と名前が両方そろったものを「対象」とする。
const DEV_REWARD_MAPS = [[12, "DEV_Hermes1Reward"], [13, "DEV_Apollo1Reward"], [14, "DEV_JanusReward"], [15, "DEV_ThemisReward"], [16, "DEV_AthenaReward"]];
const DEV_IDS = DEV_REWARD_MAPS.map(m => m[0]);
const DEV_NOTE = "【開発用マップ】";
const pad = id => String(id).padStart(3, "0");

function readJson(file, errors) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (e) { errors.push(`${file} を読めない: ${e.message.slice(0, 80)}`); return null; }
}

// 1つの data フォルダを調べる
function checkDataDir(dataDir, out) {
    const errors = out.errors, found = out.findings, warn = out.warnings;
    const infos = readJson(path.join(dataDir, "MapInfos.json"), errors);
    if (!Array.isArray(infos)) { errors.push(`${dataDir}/MapInfos.json が配列ではない`); return; }
    const files = fs.readdirSync(dataDir).filter(f => /^Map\d+\.json$/.test(f));
    const devIds = new Set(DEV_IDS);                                        // 見つけた開発用マップの番号(番号が変わっていても、名前・メモから足す)
    for (const [id, name] of DEV_REWARD_MAPS) {
        if (files.includes(`Map${pad(id)}.json`)) found.push(`${dataDir}: Map${pad(id)}.json(${name})が入っている`);
        if (infos[id]) found.push(`${dataDir}: MapInfos.json の ${id} 番(${infos[id].name})が入っている`);
    }
    infos.forEach((info, id) => {
        if (!info) return;
        if (/^DEV_.*Reward\d*$/.test(String(info.name)) && !DEV_IDS.includes(id)) { found.push(`${dataDir}: MapInfos.json の ${id} 番(${info.name})は、報酬の開発用マップの名前`); devIds.add(id); }
        else if (/^(DEV|TEST)_/.test(String(info.name)) && !DEV_IDS.includes(id)) warn.push(`${dataDir}: MapInfos.json の ${id} 番(${info.name})は別の開発用マップ(この確認の対象外。公開するか別に判断する)`);
    });
    for (const f of files) {                                                // メモの印(番号が変わっていても見つける)。対象の番号のファイルは上で報告済み
        const id = Number(f.slice(3, 6));
        if (DEV_IDS.includes(id)) continue;
        const m = readJson(path.join(dataDir, f), errors);
        if (m && String(m.note || "").startsWith(DEV_NOTE)) { found.push(`${dataDir}: ${f} は、メモに【開発用マップ】とある`); devIds.add(id); }
    }
    // 場所移動の参照(取り除いた後に残る参照も、取り除いていない参照も見つける)。開発用マップ自身の中は対象外
    const scan = (list, where) => {
        for (const c of list || []) if (c && c.code === 201 && c.parameters[0] === 0 && devIds.has(c.parameters[1])) found.push(`${dataDir}: ${where} が開発用の Map${pad(c.parameters[1])} へ場所移動する`);
    };
    for (const f of files) {
        const id = Number(f.slice(3, 6));
        if (devIds.has(id)) continue;
        const m = readJson(path.join(dataDir, f), errors);
        for (const e of (m && m.events) || []) if (e) for (const p of e.pages || []) scan(p.list, `${f} の ${e.id} 番イベント`);
    }
    const ce = path.join(dataDir, "CommonEvents.json"), troops = path.join(dataDir, "Troops.json"), sys = path.join(dataDir, "System.json");
    if (fs.existsSync(ce)) (readJson(ce, errors) || []).forEach(c => c && scan(c.list, `コモンイベント ${c.id}`));
    if (fs.existsSync(troops)) (readJson(troops, errors) || []).forEach(t => t && (t.pages || []).forEach(p => scan(p.list, `敵グループ ${t.id}`)));
    if (fs.existsSync(sys)) {
        const s = readJson(sys, errors);
        if (s) for (const [label, id] of [["開始位置", s.startMapId], ["ボート", s.boat && s.boat.startMapId], ["船", s.ship && s.ship.startMapId], ["飛行船", s.airship && s.airship.startMapId]])
            if (devIds.has(id)) found.push(`${dataDir}: System.json の${label}が開発用の Map${pad(id)}`);
    }
}

function checkRelease(dir) {
    const out = { code: 0, findings: [], warnings: [], errors: [], dataDirs: [] };
    if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) out.errors.push(`フォルダがない: ${dir}`);
    else {
        for (const sub of ["data", path.join("www", "data"), path.join("package.nw", "data")]) {
            const d = path.join(dir, sub);
            if (fs.existsSync(path.join(d, "MapInfos.json"))) out.dataDirs.push(d);
        }
        if (!out.dataDirs.length) out.errors.push(`${dir} の中に data/MapInfos.json(www/data、package.nw/data も確認済み)がない。配布用の出力のフォルダを指定する`);
        for (const d of out.dataDirs) checkDataDir(d, out);
    }
    out.code = out.errors.length ? 2 : out.findings.length ? 1 : 0;
    return out;
}

function main(argv) {
    const dir = argv[0];
    if (!dir) { console.error("使い方: node tools/check_release_dev_maps.cjs <配布用の出力フォルダ>"); return 2; }
    const r = checkRelease(path.resolve(dir));
    for (const d of r.dataDirs) console.log(`確認した data: ${d}`);
    for (const w of r.warnings) console.log(`注意: ${w}`);
    for (const f of r.findings) console.log(`NG: ${f}`);
    for (const e of r.errors) console.log(`確認できない: ${e}`);
    console.log(r.code === 0 ? "OK: 開発用の報酬マップ(Map012〜016)は見つかりませんでした。(手動のテストプレイの代わりにはなりません)"
        : r.code === 1 ? "失敗: 開発用の報酬マップが公開物に入っています。取り除いてから、もう一度確認してください(docs/ProjectR_Stage5B4_ReleaseChecklist.md)。"
        : "失敗: 確認できませんでした。公開してはいけません。");
    return r.code;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { checkRelease, DEV_REWARD_MAPS };
