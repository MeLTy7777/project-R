"use strict";
// 指輪のスキルのアイコン(ProjectR_FieldCombat の SKILL_ICON_DEFAULT)が、IconSet の空きマスを指していないかの確認。
//   実機(NW.js)のスクリーンショットの確認で、Themis の 衡平の天秤・断罪の判決 のスロットのアイコンが空だった(番号 90・91 が IconSet の空きマス)ため追加した。
//   読み取りだけ(何も書き換えない)。IconSet.png は zlib だけで読む(外部のパッケージは使わない)。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const project = path.resolve(__dirname, "..");
let passed = 0;
function test(name, fn) { const t0 = Date.now(); fn(); console.log(`ok ${++passed} - ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }

// IconSet.png(パレット形式・8 ビット・インターレースなし)を読んで、1 マス 32x32 の不透明な画素の数を返す関数を作る。
function loadIconSet() {
    const b = fs.readFileSync(path.join(project, "img", "system", "IconSet.png"));
    assert.equal(b.subarray(1, 4).toString("ascii"), "PNG");
    let p = 8, w = 0, h = 0, colorType = 0, depth = 0, interlace = 0, trns = null; const idat = [];
    while (p < b.length) {
        const len = b.readUInt32BE(p), type = b.toString("ascii", p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
        if (type === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; colorType = d[9]; interlace = d[12]; }
        else if (type === "tRNS") trns = d;
        else if (type === "IDAT") idat.push(d);
        p += 12 + len;
    }
    assert.ok(depth === 8 && !interlace && (colorType === 3 || colorType === 6), `IconSet.png の形式が想定外(depth ${depth}, colorType ${colorType}, interlace ${interlace})`);
    const bpp = colorType === 6 ? 4 : 1, stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), img = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
        const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? img[y * stride + x - bpp] : 0, up = y ? img[(y - 1) * stride + x] : 0, c = x >= bpp && y ? img[(y - 1) * stride + x - bpp] : 0;
            let v = row[x];
            if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
            else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? up : c); }
            img[y * stride + x] = v & 255;
        }
    }
    const cols = w / 32, rows = h / 32;
    const opaque = idx => {
        const cx = (idx % cols) * 32, cy = Math.floor(idx / cols) * 32; let n = 0;
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            const o = (cy + y) * stride + (cx + x) * bpp;
            const alpha = colorType === 6 ? img[o + 3] : (trns && img[o] < trns.length ? trns[img[o]] : 255);
            if (alpha > 16) n++;
        }
        return n;
    };
    return { cols, rows, opaque };
}

const fcSource = fs.readFileSync(path.join(project, "js", "plugins", "ProjectR_FieldCombat.js"), "utf8");
const defaults = (() => {
    const m = fcSource.match(/const SKILL_ICON_DEFAULT = Object\.freeze\(\{([^}]*)\}\)/);
    assert.ok(m, "SKILL_ICON_DEFAULT が見つからない");
    const out = {};
    for (const [, id, n] of m[1].matchAll(/([a-z_0-9]+):\s*(\d+)/g)) out[id] = Number(n);
    return out;
})();
const loadoutSource = fs.readFileSync(path.join(project, "js", "plugins", "ProjectR_RingLoadout.js"), "utf8");
const ringSkills = (() => {
    const m = loadoutSource.match(/const SKILL_SETS = Object\.freeze\(\{([\s\S]*?)\n    \}\);/);
    assert.ok(m, "SKILL_SETS が見つからない");
    return [...m[1].matchAll(/"([a-z]+_[a-z_0-9]+)"/g)].map(x => x[1]);
})();

test("すべての指輪のスキル(RingLoadout の SKILL_SETS)に、アイコンの番号が決まっている", () => {
    assert.equal(ringSkills.length, 25, "5 指輪 × 5 スキル: " + ringSkills.join(","));
    const missing = ringSkills.filter(id => !(Number.isInteger(defaults[id]) && defaults[id] > 0));
    assert.deepEqual(missing, [], "アイコンの番号がない: " + missing.join(","));
});

test("アイコンの番号が、IconSet の空きマスを指していない(HUD・スキル編成の画面でアイコンが空にならない)", () => {
    const icons = loadIconSet();
    const blank = Object.entries(defaults).filter(([, n]) => n >= icons.cols * icons.rows || icons.opaque(n) === 0).map(([id, n]) => `${id}=${n}`);
    assert.deepEqual(blank, [], "空きマスのアイコン: " + blank.join(", "));
    assert.ok(icons.opaque(76) > 0 && icons.opaque(89) > 0, "読み取りの確認: 76 番と 89 番は絵がある");
    assert.equal(icons.opaque(90), 0, "読み取りの確認: 90 番は空きマス(この確認が空振りしていない)");
});

console.log(`passed ${passed}`);
