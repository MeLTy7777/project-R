"use strict";
// グローバルスイッチの参照を、データ・プラグインの設定・プラグインのコードから集める(読み取りだけ。何も書き換えない)。
//   Stage 5-B5-1 の予約(スイッチ 2〜11)が、今の参照と重ならないかを確かめるために使う。
//   番号を実行中に組み立てる書き方(変数や計算で指定するもの)は番号が分からないので、「dynamic」として別に数える。
const fs = require("node:fs");
const path = require("node:path");

const isSwitchKey = key => /switch|スイッチ/i.test(String(key));

// プラグインの説明(@param / @arg)で、@type switch と宣言された項目の名前と、その @default。
function headerSwitchFields(source) {
    const fields = [];
    for (const block of source.match(/\/\*(?::|~struct~)[\s\S]*?\*\//g) || []) {
        let current = null;
        const flush = () => { if (current && /^switch(\[\])?$/i.test(current.type || "")) fields.push(current); current = null; };
        for (const line of block.split(/\r?\n/)) {
            const m = line.match(/^\s*\*?\s*@(\w+)\s*(.*?)\s*$/);
            if (!m) continue;
            const [, tag, rest] = m;
            if (tag === "param" || tag === "arg") { flush(); current = { kind: tag, name: rest, type: "", def: "" }; }
            else if (tag === "command") flush();
            else if (current && tag === "type") current.type = rest;
            else if (current && tag === "default") current.def = rest;
        }
        flush();
    }
    return fields;
}

// 値の中の整数を、すべて取り出す(JSON の文字列に入れ子になった形も開く)。
function numbersIn(value) {
    if (typeof value === "number") return Number.isInteger(value) ? [value] : [];
    if (typeof value === "string") {
        const t = value.trim();
        if (/^\d+$/.test(t)) return [Number(t)];
        if (/^[[{"]/.test(t)) { try { return numbersIn(JSON.parse(t)); } catch (e) { return []; } }
        return [];
    }
    if (value && typeof value === "object") return Object.values(value).flatMap(numbersIn);
    return [];
}

// 設定や引数を、入れ子の JSON 文字列も含めてたどり、スイッチの項目(名前に switch を含むか、@type switch)の整数を返す。
function switchValuesInObject(object, typedNames, trail = "", out = []) {
    if (typeof object === "string") {
        const t = object.trim();
        if (/^[[{]/.test(t)) { try { switchValuesInObject(JSON.parse(t), typedNames, trail, out); } catch (e) { /* ただの文字列 */ } }
        return out;
    }
    if (!object || typeof object !== "object") return out;
    for (const [key, value] of Object.entries(object)) {
        const where = trail ? trail + "." + key : key;
        if (!Array.isArray(object) && (isSwitchKey(key) || typedNames.has(key))) for (const id of numbersIn(value)) out.push({ id, where });
        else switchValuesInObject(value, typedNames, where, out);
    }
    return out;
}

// スクリプトの文字列の中の $gameSwitches の呼び出し。番号がその場の数字なら id、そうでなければ dynamic。
function scriptSwitchRefs(text) {
    const refs = [], source = String(text);
    for (const m of source.matchAll(/\$gameSwitches\s*(?:\.\s*(value|setValue)\s*\(\s*([^,)]*)|\[|\.\s*_data)/g)) {
        const arg = (m[2] || "").trim();
        if (m[1] && /^\d+$/.test(arg)) refs.push({ id: Number(arg) });
        else refs.push({ dynamic: m[0] + (m[1] ? "" : "…") });
    }
    return refs;
}

function scanProject(project) {
    const refs = [], dynamic = [], notes = [];
    const add = (id, where, kind) => { if (id > 0) refs.push({ id, where, kind }); };
    const addScript = (text, where, kind) => { for (const r of scriptSwitchRefs(text)) r.id !== undefined ? add(r.id, where, kind) : dynamic.push({ where, kind, text: r.dynamic }); };
    const data = path.join(project, "data");
    const read = f => JSON.parse(fs.readFileSync(path.join(data, f), "utf8"));

    const pluginDir = path.join(project, "js", "plugins");
    const sandbox = {};
    new Function("s", fs.readFileSync(path.join(project, "js", "plugins.js"), "utf8").replace("var $plugins", "s.$plugins"))(sandbox);
    const sources = new Map(fs.readdirSync(pluginDir).filter(f => f.endsWith(".js")).map(f => [f.slice(0, -3), fs.readFileSync(path.join(pluginDir, f), "utf8")]));
    const headers = new Map([...sources].map(([name, src]) => [name, headerSwitchFields(src)]));
    const typedNames = new Set([...headers.values()].flat().map(f => f.name));

    const moveRoute = (route, where) => {
        for (const m of (route && route.list) || []) {
            if (m.code === 27 || m.code === 28) add(m.parameters[0], where, "移動ルートのスイッチ操作");
            if (m.code === 45) addScript(m.parameters[0], where, "移動ルートのスクリプト");
        }
    };
    const commands = (list, where) => {
        for (const c of list || []) {
            const p = c.parameters;
            if (c.code === 121) for (let i = p[0]; i <= p[1]; i++) add(i, where, "スイッチの操作");
            if (c.code === 111 && p[0] === 0) add(p[1], where, "条件分岐(スイッチ)");
            if (c.code === 111 && p[0] === 12) addScript(p[1], where, "条件分岐(スクリプト)");
            if (c.code === 122 && p[3] === 4) addScript(p[4], where, "変数の操作(スクリプト)");
            if (c.code === 205) moveRoute(p[1], where);
            if (c.code === 357) {
                for (const v of switchValuesInObject(p[3] || {}, typedNames)) add(v.id, `${where} ${p[0]}.${p[1]} ${v.where}`, "プラグインコマンドの引数");
                addScript(JSON.stringify(p[3] || {}), `${where} ${p[0]}.${p[1]}`, "プラグインコマンドの引数(スクリプト)");
            }
        }
        // スクリプトは複数行に分かれる(355 + 655)ので、つなげて調べる
        const script = (list || []).filter(c => c.code === 355 || c.code === 655).map(c => c.parameters[0]).join("\n");
        if (script) addScript(script, where, "イベントのスクリプト");
        for (const c of list || []) if ((c.code === 108 || c.code === 408) && isSwitchKey(c.parameters[0])) notes.push({ where, text: c.parameters[0] });
    };

    for (const f of fs.readdirSync(data).filter(f => /^Map\d{3}\.json$/.test(f)).sort()) {
        const map = read(f);
        if (isSwitchKey(map.note || "")) notes.push({ where: f, text: map.note });
        for (const e of (map.events || []).filter(Boolean)) {
            if (isSwitchKey(e.note || "")) notes.push({ where: `${f} EV${e.id}`, text: e.note });
            e.pages.forEach((page, i) => {
                const where = `${f} EV${e.id} p${i + 1}`, c = page.conditions;
                if (c.switch1Valid) add(c.switch1Id, where, "出現条件");
                if (c.switch2Valid) add(c.switch2Id, where, "出現条件");
                moveRoute(page.moveRoute, where);
                commands(page.list, where);
            });
        }
    }
    for (const ce of read("CommonEvents.json").filter(Boolean)) {
        if (ce.trigger > 0) add(ce.switchId, `CommonEvents #${ce.id}`, "コモンイベントの起動条件");
        commands(ce.list, `CommonEvents #${ce.id}`);
    }
    for (const t of read("Troops.json").filter(Boolean)) t.pages.forEach((page, i) => {
        const where = `Troops #${t.id} p${i + 1}`;
        if (page.conditions.switchValid) add(page.conditions.switchId, where, "戦闘イベントの条件");
        commands(page.list, where);
    });
    for (const enemy of read("Enemies.json").filter(Boolean)) for (const a of enemy.actions || [])
        if (a.conditionType === 6) add(a.conditionParam1, `Enemies #${enemy.id}`, "敵の行動条件");

    // データベースのメモ欄と、ProjectR 独自のデータ
    for (const f of fs.readdirSync(data).filter(f => f.endsWith(".json") && !/^Map\d{3}\.json$/.test(f))) {
        const j = read(f);
        if (Array.isArray(j)) { for (const x of j) if (x && isSwitchKey(x.note || "")) notes.push({ where: `${f} #${x.id}`, text: x.note }); }
        if (/^ProjectR_/.test(f)) for (const v of switchValuesInObject(j, typedNames)) add(v.id, `${f} ${v.where}`, "ProjectR のデータ");
    }

    // プラグインの設定値、省略された項目の初期値、コードに直接書かれた番号
    for (const plugin of sandbox.$plugins) {
        const where = `plugins.js ${plugin.name}${plugin.status ? "" : "(無効)"}`;
        for (const v of switchValuesInObject(plugin.parameters || {}, typedNames)) add(v.id, `${where} ${v.where}`, "プラグインの設定");
        for (const f of headers.get(plugin.name) || []) if (f.kind === "param" && !(f.name in (plugin.parameters || {})))
            for (const id of numbersIn(f.def)) add(id, `${where} ${f.name}`, "プラグインの初期値(未設定の項目)");
    }
    for (const [name, headerFields] of headers) for (const f of headerFields) if (f.kind === "arg")
        for (const id of numbersIn(f.def)) add(id, `js/plugins/${name}.js @arg ${f.name}`, "プラグインコマンドの引数の初期値");
    for (const [name, src] of sources) addScript(src.replace(/\/\*[\s\S]*?\*\//g, ""), `js/plugins/${name}.js`, "プラグインのコード");

    return { refs, dynamic, notes };
}

module.exports = { scanProject, scriptSwitchRefs, switchValuesInObject, headerSwitchFields };
