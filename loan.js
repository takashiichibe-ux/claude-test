/* =========================================================
   融資支援工房 - 決算データから金融機関向け
   事業計画書・資金繰り表・財務スコア成績表を生成
   すべてブラウザ内で完結(データは外部送信されません)
   内部計算の単位:千円
   ========================================================= */

"use strict";

/* ---------------- 科目定義 ---------------- */

const PL_FIELDS = [
    { key: "sales",    label: "売上高" },
    { key: "cogs",     label: "売上原価" },
    { key: "sga",      label: "販売費及び一般管理費" },
    { key: "labor",    label: "うち人件費(販管費内)", sub: true },
    { key: "dep",      label: "うち減価償却費", sub: true },
    { key: "nonOpInc", label: "営業外収益" },
    { key: "nonOpExp", label: "営業外費用" },
    { key: "intExp",   label: "うち支払利息", sub: true },
    { key: "extInc",   label: "特別利益" },
    { key: "extLoss",  label: "特別損失" },
    { key: "tax",      label: "法人税等" },
];

const BS_FIELDS = [
    { key: "cash",      label: "現金・預金" },
    { key: "recv",      label: "受取手形・売掛金" },
    { key: "inv",       label: "棚卸資産" },
    { key: "otherCA",   label: "その他流動資産" },
    { key: "fixed",     label: "固定資産合計" },
    { key: "pay",       label: "支払手形・買掛金" },
    { key: "shortLoan", label: "短期借入金" },
    { key: "otherCL",   label: "その他流動負債" },
    { key: "longLoan",  label: "長期借入金・社債" },
    { key: "otherFL",   label: "その他固定負債" },
    { key: "capital",   label: "資本金" },
    { key: "netAssets", label: "純資産合計" },
];

const ALL_FIELDS = [...PL_FIELDS, ...BS_FIELDS];

/* Excel取り込み用のラベル同義語(正規化後の文字列で照合) */
const SYNONYMS = {
    sales:    ["売上高", "売上", "営業収益", "売上収益"],
    cogs:     ["売上原価", "営業原価"],
    sga:      ["販売費及び一般管理費", "販売費および一般管理費", "販管費", "販売管理費", "販売費一般管理費"],
    labor:    ["うち人件費", "うち人件費販管費内", "人件費", "給料手当", "給与手当"],
    dep:      ["うち減価償却費", "減価償却費"],
    nonOpInc: ["営業外収益"],
    nonOpExp: ["営業外費用"],
    intExp:   ["うち支払利息", "支払利息", "支払利息割引料"],
    extInc:   ["特別利益"],
    extLoss:  ["特別損失"],
    tax:      ["法人税等", "法人税住民税及び事業税", "法人税等合計"],
    cash:     ["現金預金", "現金及び預金", "現預金"],
    recv:     ["受取手形売掛金", "受取手形及び売掛金", "売掛金", "売上債権"],
    inv:      ["棚卸資産", "商品", "製品"],
    otherCA:  ["その他流動資産"],
    fixed:    ["固定資産合計", "固定資産"],
    pay:      ["支払手形買掛金", "支払手形及び買掛金", "買掛金", "仕入債務"],
    shortLoan:["短期借入金"],
    otherCL:  ["その他流動負債"],
    longLoan: ["長期借入金社債", "長期借入金", "社債長期借入金"],
    otherFL:  ["その他固定負債"],
    capital:  ["資本金"],
    netAssets:["純資産合計", "純資産の部合計", "純資産", "自己資本"],
};

/* ---------------- 状態 ---------------- */

const state = {
    analysis: null,     // 直近の分析結果
    cfSales: null,      // 資金繰り 月別売上計画(千円)
    cfRendered: false,
    plan: null,         // 5カ年数値計画
};

/* ---------------- ユーティリティ ---------------- */

const $ = (id) => document.getElementById(id);

function fmt(n, digits = 0) {
    if (n === null || n === undefined || isNaN(n)) return "-";
    if (n === 0) n = 0; // -0 を 0 に正規化
    return n.toLocaleString("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function parseCellNumber(v) {
    if (typeof v === "number" && isFinite(v)) return v;
    if (typeof v !== "string") return null;
    let s = v.replace(/[,、\s¥\\円]/g, "");
    let neg = false;
    if (/^[△▲(-]/.test(s)) { neg = true; s = s.replace(/[△▲()−-]/g, ""); }
    s = s.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    if (s === "" || isNaN(Number(s))) return null;
    return neg ? -Number(s) : Number(s);
}

function normalizeLabel(s) {
    return String(s)
        .replace(/[\s　・,、．.。()()【】「」〔〕::]/g, "")
        .replace(/[Ⅰ-Ⅹ0-90-9]/g, "")
        .trim();
}

/* ---------------- ステップ切替 ---------------- */

function showStep(n) {
    document.querySelectorAll(".step").forEach((s) => s.classList.remove("active"));
    const sec = $("step-" + n);
    if (sec) sec.classList.add("active");
    document.querySelectorAll(".nav-item[data-step]").forEach((a) => {
        a.classList.toggle("active", a.dataset.step == n);
    });
    window.scrollTo(0, 0);
    if (n === 4) {
        if (!state.cfRendered) renderCFAssumptions();
        buildCashflow();
    }
    if (n === 5 && state.analysis) buildPlan();
}

/* ---------------- Step2: 入力テーブル ---------------- */

function renderInputTables() {
    const container = $("inputTables");
    const numHeader = `<th class="num-col">当期</th><th class="num-col">前期(任意)</th>`;

    function fieldRow(f) {
        return `<tr>
            <td class="label-cell${f.sub ? " sub" : ""}">${f.label}</td>
            <td><input type="number" class="num-input" id="f_cur_${f.key}" oninput="updateDerived()"></td>
            <td><input type="number" class="num-input" id="f_prev_${f.key}" oninput="updateDerived()"></td>
        </tr>`;
    }
    function derivedRow(key, label) {
        return `<tr class="derived-row">
            <td>${label}</td>
            <td class="num" id="d_cur_${key}">0</td>
            <td class="num" id="d_prev_${key}">0</td>
        </tr>`;
    }

    const plRows =
        fieldRow(PL_FIELDS[0]) + fieldRow(PL_FIELDS[1]) +
        derivedRow("gross", "売上総利益") +
        fieldRow(PL_FIELDS[2]) + fieldRow(PL_FIELDS[3]) + fieldRow(PL_FIELDS[4]) +
        derivedRow("op", "営業利益") +
        fieldRow(PL_FIELDS[5]) + fieldRow(PL_FIELDS[6]) + fieldRow(PL_FIELDS[7]) +
        derivedRow("ord", "経常利益") +
        fieldRow(PL_FIELDS[8]) + fieldRow(PL_FIELDS[9]) + fieldRow(PL_FIELDS[10]) +
        derivedRow("net", "当期純利益");

    const bsAssetRows =
        BS_FIELDS.slice(0, 4).map(fieldRow).join("") +
        derivedRow("ca", "流動資産合計") +
        fieldRow(BS_FIELDS[4]) +
        derivedRow("ta", "資産合計");

    const bsLiabRows =
        BS_FIELDS.slice(5, 8).map(fieldRow).join("") +
        derivedRow("cl", "流動負債合計") +
        fieldRow(BS_FIELDS[8]) + fieldRow(BS_FIELDS[9]) +
        derivedRow("fl", "固定負債合計") +
        derivedRow("liab", "負債合計") +
        fieldRow(BS_FIELDS[10]) + fieldRow(BS_FIELDS[11]) +
        derivedRow("check", "負債・純資産合計");

    container.innerHTML = `
        <div class="content-card">
            <h3 class="card-section-title">損益計算書(P/L)</h3>
            <table class="fin-table">
                <tr><th>科目</th>${numHeader}</tr>
                ${plRows}
            </table>
        </div>
        <div class="content-card">
            <h3 class="card-section-title">貸借対照表(B/S)- 資産の部</h3>
            <table class="fin-table">
                <tr><th>科目</th>${numHeader}</tr>
                ${bsAssetRows}
            </table>
        </div>
        <div class="content-card">
            <h3 class="card-section-title">貸借対照表(B/S)- 負債・純資産の部</h3>
            <table class="fin-table">
                <tr><th>科目</th>${numHeader}</tr>
                ${bsLiabRows}
            </table>
        </div>`;
    updateDerived();
}

function readRaw(period) {
    const d = {};
    ALL_FIELDS.forEach((f) => {
        const el = $(`f_${period}_${f.key}`);
        const v = el && el.value !== "" ? Number(el.value) : 0;
        d[f.key] = isFinite(v) ? v : 0;
    });
    d.entered = ALL_FIELDS.some((f) => {
        const el = $(`f_${period}_${f.key}`);
        return el && el.value !== "";
    });
    return d;
}

function derive(d) {
    d.gross = d.sales - d.cogs;
    d.op = d.gross - d.sga;
    d.ord = d.op + d.nonOpInc - d.nonOpExp;
    d.preTax = d.ord + d.extInc - d.extLoss;
    d.net = d.preTax - d.tax;
    d.ca = d.cash + d.recv + d.inv + d.otherCA;
    d.ta = d.ca + d.fixed;
    d.cl = d.pay + d.shortLoan + d.otherCL;
    d.fl = d.longLoan + d.otherFL;
    d.liab = d.cl + d.fl;
    d.check = d.liab + d.netAssets;
    d.debt = d.shortLoan + d.longLoan;
    return d;
}

/* 入力値を千円換算で取得 */
function readInputs() {
    const factor = Number($("unitSelect").value) / 1000; // 千円換算係数
    const conv = (d) => {
        const o = { entered: d.entered };
        ALL_FIELDS.forEach((f) => (o[f.key] = d[f.key] * factor));
        return derive(o);
    };
    return { cur: conv(readRaw("cur")), prev: conv(readRaw("prev")) };
}

function updateDerived() {
    ["cur", "prev"].forEach((p) => {
        const d = derive(readRaw(p));
        ["gross", "op", "ord", "net", "ca", "ta", "cl", "fl", "liab", "check"].forEach((k) => {
            const el = $(`d_${p}_${k}`);
            if (el) el.textContent = fmt(d[k]);
        });
    });
    // バランスチェック
    const bc = $("balanceCheck");
    const cur = derive(readRaw("cur"));
    if (!cur.entered) {
        bc.className = "balance-check ok";
        bc.textContent = "数値を入力すると貸借バランスを自動チェックします。";
        return;
    }
    const diff = Math.round(cur.ta - cur.check);
    if (Math.abs(diff) <= Math.max(1, cur.ta * 0.001)) {
        bc.className = "balance-check ok";
        bc.textContent = "✅ 貸借バランス OK(資産合計 = 負債・純資産合計)";
    } else {
        bc.className = "balance-check ng";
        bc.textContent = `⚠️ 貸借に差額があります:資産合計 ${fmt(cur.ta)} / 負債・純資産合計 ${fmt(cur.check)}(差額 ${fmt(diff)})。概算分析は可能ですが、数値をご確認ください。`;
    }
}

function setField(period, key, value) {
    const el = $(`f_${period}_${key}`);
    if (el) el.value = value === null || value === undefined ? "" : value;
}

/* ---------------- サンプルデータ ---------------- */

function loadSampleData() {
    $("unitSelect").value = "1000";
    $("companyName").value = $("companyName").value || "株式会社サンプル工業";
    const cur = { sales: 250000, cogs: 150000, sga: 85000, labor: 45000, dep: 8000, nonOpInc: 500, nonOpExp: 2200, intExp: 1800, extInc: 0, extLoss: 0, tax: 3500, cash: 30000, recv: 40000, inv: 20000, otherCA: 5000, fixed: 85000, pay: 25000, shortLoan: 10000, otherCL: 12000, longLoan: 70000, otherFL: 8000, capital: 10000, netAssets: 55000 };
    const prev = { sales: 235000, cogs: 143000, sga: 82000, labor: 43000, dep: 8500, nonOpInc: 400, nonOpExp: 2400, intExp: 2000, extInc: 0, extLoss: 0, tax: 2400, cash: 25000, recv: 38000, inv: 21000, otherCA: 5000, fixed: 90000, pay: 24000, shortLoan: 12000, otherCL: 11000, longLoan: 78000, otherFL: 8000, capital: 10000, netAssets: 46000 };
    ALL_FIELDS.forEach((f) => { setField("cur", f.key, cur[f.key]); setField("prev", f.key, prev[f.key]); });
    updateDerived();
    showStep(2);
}

/* ---------------- Excelテンプレート出力 ---------------- */

function requireXLSX() {
    if (typeof XLSX === "undefined") {
        alert("Excelライブラリ(SheetJS)が読み込めていません。インターネット接続を確認してページを再読み込みしてください。");
        return false;
    }
    return true;
}

function downloadTemplate() {
    if (!requireXLSX()) return;
    const aoa = [
        ["融資支援工房 決算入力テンプレート"],
        ["※金額は千円単位で入力してください。前期の列は空欄でも構いません(成長性の評価が省略されます)。"],
        [],
        ["科目", "当期", "前期"],
        ["【損益計算書】"],
        ...PL_FIELDS.map((f) => [f.label, "", ""]),
        ["【貸借対照表】"],
        ...BS_FIELDS.map((f) => [f.label, "", ""]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 30 }, { wch: 14 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "決算入力");
    XLSX.writeFile(wb, "決算入力テンプレート.xlsx");
}

/* ---------------- Excel取り込み ---------------- */

function initDropZone() {
    const zone = $("dropZone");
    const input = $("fileInput");
    zone.addEventListener("click", () => input.click());
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("dragover"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
    zone.addEventListener("drop", (e) => {
        e.preventDefault();
        zone.classList.remove("dragover");
        if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
    });
    input.addEventListener("change", () => { if (input.files.length) handleFile(input.files[0]); });
}

function handleFile(file) {
    if (!requireXLSX()) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
            importWorkbook(wb, file.name);
        } catch (err) {
            showParseResult(`読み取りに失敗しました:${err.message}`, true);
        }
    };
    reader.readAsArrayBuffer(file);
}

function importWorkbook(wb, filename) {
    const found = {};   // key -> {cur, prev}
    for (const sheetName of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null });
        for (const row of rows) {
            if (!row) continue;
            // 行内の最初の文字列セルをラベルとみなす
            let labelIdx = -1;
            for (let i = 0; i < row.length; i++) {
                if (typeof row[i] === "string" && row[i].trim() !== "") { labelIdx = i; break; }
            }
            if (labelIdx < 0) continue;
            const norm = normalizeLabel(row[labelIdx]);
            if (!norm) continue;
            const key = matchField(norm);
            if (!key || found[key]) continue;
            const nums = [];
            for (let i = labelIdx + 1; i < row.length && nums.length < 2; i++) {
                const n = parseCellNumber(row[i]);
                if (n !== null) nums.push(n);
            }
            if (nums.length) found[key] = { cur: nums[0], prev: nums.length > 1 ? nums[1] : null };
        }
    }
    const count = Object.keys(found).length;
    if (count === 0) {
        showParseResult(`「${filename}」から決算科目を読み取れませんでした。テンプレートをダウンロードして転記するか、手入力をご利用ください。`, true);
        return;
    }
    Object.entries(found).forEach(([key, v]) => {
        setField("cur", key, v.cur);
        if (v.prev !== null) setField("prev", key, v.prev);
    });
    updateDerived();
    const hasPrev = Object.values(found).some((v) => v.prev !== null);
    showParseResult(`✅ 「${filename}」から ${count} 科目を読み取りました${hasPrev ? "(前期分を含む)" : ""}。単位設定(現在:${$("unitSelect").selectedOptions[0].textContent})が取込値と一致しているか確認のうえ、「2. 数値の確認・修正」で内容をチェックしてください。`, false);
    showStep(2);
}

function matchField(norm) {
    for (const [key, list] of Object.entries(SYNONYMS)) {
        if (list.some((s) => normalizeLabel(s) === norm)) return key;
    }
    return null;
}

function showParseResult(msg, isError) {
    const el = $("parseResult");
    el.hidden = false;
    el.className = "parse-result" + (isError ? " error" : "");
    el.textContent = msg;
}

/* ---------------- 財務スコアリング ---------------- */

const RANKS = [
    { min: 80, rank: "A", title: "優良水準(正常先上位に相当)", desc: "財務内容は優良で、金融機関からの評価も高い水準です。より有利な条件での資金調達交渉も期待できます。" },
    { min: 65, rank: "B", title: "良好(正常先に相当)", desc: "財務内容は概ね良好で、通常の融資審査には十分対応できる水準です。弱い項目を補強するとさらに評価が高まります。" },
    { min: 50, rank: "C", title: "標準(正常先下位〜要注意の境界)", desc: "平均的な水準ですが、審査では課題項目について説明を求められる可能性があります。事業計画書で改善方針を明確に示すことが重要です。" },
    { min: 35, rank: "D", title: "要改善(要注意先に相当する可能性)", desc: "財務指標に課題が多く、融資審査は厳しめの目線となる見込みです。経営改善計画とセットでの申込みを推奨します。" },
    { min: -Infinity, rank: "E", title: "要警戒(抜本的な改善が必要)", desc: "債務超過や償還能力不足など重大な課題があります。リスケジュールや経営改善支援の専門家への相談も含めた検討が必要です。" },
];

const CATEGORIES = [
    { key: "safety", label: "安全性" },
    { key: "profit", label: "収益性" },
    { key: "repay",  label: "返済能力" },
    { key: "eff",    label: "効率性" },
    { key: "growth", label: "成長性" },
];

function band(v, thresholds, scores) {
    // thresholds 降順比較: v >= t[i] なら scores[i]
    for (let i = 0; i < thresholds.length; i++) if (v >= thresholds[i]) return scores[i];
    return scores[scores.length - 1];
}

function buildMetrics(cur, prev, hasPrev) {
    const mSales = cur.sales / 12; // 月商
    const metrics = [];

    function add(m) { metrics.push(m); }

    /* --- 安全性 --- */
    {
        const v = cur.ta > 0 ? (cur.netAssets / cur.ta) * 100 : null;
        const g = v === null ? 0 : v < 0 ? 0 : band(v, [40, 30, 20, 10], [5, 4, 3, 2, 1]);
        add({ cat: "safety", key: "equityRatio", label: "自己資本比率", pts: 10, v, g,
            disp: v === null ? "-" : fmt(v, 1) + "%", bench: "30%以上で良好/マイナスは債務超過",
            comment: v === null ? "総資産が未入力のため算定できません。" :
                v < 0 ? "債務超過の状態です。金融機関の評価上、最重要の改善課題となります。" :
                g >= 4 ? "自己資本が厚く、財務の安定性は高い評価を得られる水準です。" :
                g === 3 ? "中小企業の平均的な水準です。内部留保の積み上げで一段の強化が望まれます。" :
                "自己資本が薄く、外部環境の変化への耐性が課題と見られやすい水準です。" });
    }
    {
        const v = cur.cl > 0 ? (cur.ca / cur.cl) * 100 : (cur.ca > 0 ? 999 : null);
        const g = v === null ? 0 : band(v, [150, 120, 100, 80], [5, 4, 3, 2, 1]);
        add({ cat: "safety", key: "currentRatio", label: "流動比率", pts: 8, v, g,
            disp: v === null ? "-" : fmt(Math.min(v, 999), 0) + "%", bench: "120%以上で良好/100%未満は要注意",
            comment: v === null ? "流動項目が未入力のため算定できません。" :
                g >= 4 ? "短期の支払能力は十分な水準です。" :
                g === 3 ? "最低限の水準は確保していますが、余裕は大きくありません。" :
                "流動負債に対して流動資産が不足気味で、短期資金繰りへの懸念材料になります。" });
    }
    {
        const v = mSales > 0 ? cur.cash / mSales : null;
        const g = v === null ? 0 : band(v, [2, 1.5, 1, 0.5], [5, 4, 3, 2, 1]);
        add({ cat: "safety", key: "cashMonths", label: "手元流動性(現預金月商比)", pts: 7, v, g,
            disp: v === null ? "-" : fmt(v, 2) + "ヶ月", bench: "1.5ヶ月以上で安心水準",
            comment: v === null ? "売上高が未入力のため算定できません。" :
                g >= 4 ? "手元資金に厚みがあり、不測の支出にも対応できる水準です。" :
                g === 3 ? "標準的な水準ですが、大口の支払イベントには注意が必要です。" :
                "手元資金が薄く、資金繰りの余裕が乏しい状態です。運転資金枠の確保を検討しましょう。" });
    }

    /* --- 収益性 --- */
    {
        const v = cur.sales > 0 ? (cur.ord / cur.sales) * 100 : null;
        const g = v === null ? 0 : band(v, [5, 3, 1, 0], [5, 4, 3, 2, 1]);
        add({ cat: "profit", key: "ordMargin", label: "売上高経常利益率", pts: 10, v, g,
            disp: v === null ? "-" : fmt(v, 1) + "%", bench: "3%以上で良好/赤字は大きな減点",
            comment: v === null ? "売上高が未入力のため算定できません。" :
                v < 0 ? "経常赤字です。赤字要因と黒字化の道筋を計画書で必ず説明してください。" :
                g >= 4 ? "本業+財務活動を含めた収益力は良好で、返済原資の源泉として評価されます。" :
                "収益力がやや低めです。粗利率の改善や固定費の見直しが評価向上の鍵になります。" });
    }
    {
        const v = cur.sales > 0 ? (cur.op / cur.sales) * 100 : null;
        const g = v === null ? 0 : band(v, [8, 5, 2, 0], [5, 4, 3, 2, 1]);
        add({ cat: "profit", key: "opMargin", label: "売上高営業利益率", pts: 7, v, g,
            disp: v === null ? "-" : fmt(v, 1) + "%", bench: "5%以上で良好",
            comment: v === null ? "売上高が未入力のため算定できません。" :
                v < 0 ? "本業が営業赤字です。事業構造の見直しが急務です。" :
                g >= 4 ? "本業の稼ぐ力は十分な水準です。" :
                "本業の利益率に改善余地があります。値付け・原価・販管費の点検を。" });
    }
    {
        const v = cur.ta > 0 ? (cur.ord / cur.ta) * 100 : null;
        const g = v === null ? 0 : band(v, [8, 5, 3, 0], [5, 4, 3, 2, 1]);
        add({ cat: "profit", key: "roa", label: "総資本経常利益率(ROA)", pts: 8, v, g,
            disp: v === null ? "-" : fmt(v, 1) + "%", bench: "5%以上で良好",
            comment: v === null ? "総資産が未入力のため算定できません。" :
                g >= 4 ? "投下資本に対する収益効率は良好です。" :
                g === 3 ? "平均的な資本効率です。" :
                "資産規模に対して利益が小さい状態です。遊休資産の圧縮も検討対象になります。" });
    }

    /* --- 返済能力 --- */
    {
        const cf = cur.ord + cur.dep;
        const netDebt = cur.debt - cur.cash;
        let v = null, g, disp;
        if (cur.debt === 0) { g = 5; disp = "借入なし"; }
        else if (netDebt <= 0) { v = 0; g = 5; disp = "実質無借金"; }
        else if (cf <= 0) { g = 0; disp = "算定不可(償還原資なし)"; }
        else { v = netDebt / cf; g = band(-v, [-3, -5, -10, -15], [5, 4, 3, 2, 1]); disp = fmt(v, 1) + "年"; }
        add({ cat: "repay", key: "debtYears", label: "債務償還年数", pts: 12, v, g, disp,
            bench: "10年以内が融資審査の一般的な目安",
            comment: g === 5 ? "償還負担は極めて軽く、追加借入の余力も十分と評価されます。" :
                g === 0 ? "キャッシュフローがマイナスで償還原資が確保できていません。最優先の改善課題です。" :
                g >= 3 ? "金融機関の目安(10年以内)には収まっています。" :
                "償還年数が目安の10年を超えており、審査上のマイナス要因です。収益改善か借入圧縮が必要です。" });
    }
    {
        let v = null, g, disp;
        if (cur.intExp <= 0) { g = cur.debt > 0 ? (cur.op > 0 ? 5 : 2) : 5; disp = "支払利息なし"; }
        else { v = cur.op / cur.intExp; g = band(v, [10, 5, 3, 1], [5, 4, 3, 2, 1]); disp = fmt(v, 1) + "倍"; }
        add({ cat: "repay", key: "icr", label: "インタレスト・カバレッジ・レシオ", pts: 9, v, g, disp,
            bench: "3倍以上で良好/1倍未満は利払い負担超過",
            comment: g >= 4 ? "利払い負担に対する利益の余裕は十分です。" :
                g === 3 ? "利払いはカバーできていますが、金利上昇時の耐性はやや限定的です。" :
                "営業利益で利払いを賄う余裕が乏しく、借入条件の見直しや収益改善が必要です。" });
    }
    {
        const v = mSales > 0 ? cur.debt / mSales : null;
        const g = v === null ? 0 : band(-v, [-1.5, -3, -4.5, -6], [5, 4, 3, 2, 1]);
        add({ cat: "repay", key: "debtMonths", label: "借入金月商倍率", pts: 9, v, g,
            disp: v === null ? "-" : fmt(v, 1) + "ヶ月", bench: "3ヶ月以内で健全/6ヶ月超は過大",
            comment: v === null ? "売上高が未入力のため算定できません。" :
                g >= 4 ? "売上規模に対する借入水準は健全です。" :
                g === 3 ? "業種平均並みの借入水準です。" :
                "売上規模に比べて借入が重い状態です。新規調達は資金使途と返済計画の説得力が特に問われます。" });
    }

    /* --- 効率性 --- */
    {
        const v = cur.ta > 0 ? cur.sales / cur.ta : null;
        const g = v === null ? 0 : band(v, [2, 1.5, 1, 0.7], [5, 4, 3, 2, 1]);
        add({ cat: "eff", key: "assetTurnover", label: "総資本回転率", pts: 4, v, g,
            disp: v === null ? "-" : fmt(v, 2) + "回", bench: "1回以上が目安",
            comment: v === null ? "算定できません。" : g >= 4 ? "資産を効率よく売上に結びつけています。" : g === 3 ? "平均的な水準です。" : "資産効率が低めです。不稼働資産の見直し余地があります。" });
    }
    {
        const v = mSales > 0 ? cur.recv / mSales : null;
        const g = v === null ? 0 : band(-v, [-1, -1.5, -2, -3], [5, 4, 3, 2, 1]);
        add({ cat: "eff", key: "recvMonths", label: "売上債権回転期間", pts: 3, v, g,
            disp: v === null ? "-" : fmt(v, 2) + "ヶ月", bench: "2ヶ月以内が目安",
            comment: v === null ? "算定できません。" : g >= 4 ? "回収サイトは良好です。" : g === 3 ? "標準的な回収サイトです。" : "回収サイトが長く、運転資金を圧迫しています。回収条件の交渉余地を検討しましょう。" });
    }
    {
        const v = mSales > 0 ? cur.inv / mSales : null;
        const g = v === null ? 0 : band(-v, [-0.5, -1, -1.5, -2.5], [5, 4, 3, 2, 1]);
        add({ cat: "eff", key: "invMonths", label: "棚卸資産回転期間", pts: 3, v, g,
            disp: v === null ? "-" : fmt(v, 2) + "ヶ月", bench: "1ヶ月前後が目安(業種による)",
            comment: v === null ? "算定できません。" : g >= 4 ? "在庫水準は適正です。" : g === 3 ? "標準的な在庫水準です。" : "在庫が売上規模に対して重く、資金の固定化と評価損リスクが懸念されます。" });
    }

    /* --- 成長性(前期があるときのみ) --- */
    if (hasPrev) {
        {
            const v = prev.sales > 0 ? ((cur.sales - prev.sales) / prev.sales) * 100 : null;
            const g = v === null ? 3 : band(v, [10, 5, 0, -5], [5, 4, 3, 2, 1]);
            add({ cat: "growth", key: "salesGrowth", label: "売上高増加率", pts: 5, v, g,
                disp: v === null ? "-" : (v >= 0 ? "+" : "") + fmt(v, 1) + "%", bench: "プラス成長が基本",
                comment: v === null ? "前期売上高が未入力です。" : g >= 4 ? "力強い増収基調で、成長性は高く評価されます。" : g === 3 ? "微増〜横ばい圏です。成長ストーリーを計画書で補強しましょう。" : "減収傾向です。要因分析と反転施策の説明が審査上のポイントになります。" });
        }
        {
            const v = prev.ord !== 0 ? ((cur.ord - prev.ord) / Math.abs(prev.ord)) * 100 : null;
            const g = v === null ? 3 : band(v, [15, 5, 0, -10], [5, 4, 3, 2, 1]);
            add({ cat: "growth", key: "profitGrowth", label: "経常利益増加率", pts: 5, v, g,
                disp: v === null ? "-" : (v >= 0 ? "+" : "") + fmt(v, 1) + "%", bench: "プラスが基本",
                comment: v === null ? "前期経常利益が未入力です。" : g >= 4 ? "増益基調で収益トレンドは良好です。" : g === 3 ? "利益は概ね横ばい圏です。" : "減益傾向です。収益悪化の要因説明が必要です。" });
        }
    }

    return metrics;
}

/* 課題→改善施策の対応表(講評・事業計画書で使用) */
const IMPROVEMENT_HINTS = {
    equityRatio: "利益の内部留保による自己資本の積み上げ(役員報酬・配当方針の見直しを含む)",
    currentRatio: "短期借入の長期借入への借換えによる流動負債の圧縮",
    cashMonths: "運転資金枠(当座貸越・コミットメントライン等)の確保による手元流動性の補強",
    ordMargin: "粗利率の改善(価格改定・仕入条件見直し)と固定費の削減",
    opMargin: "不採算商品・サービスの見直しと販管費の適正化",
    roa: "遊休資産・低収益資産の売却による総資産のスリム化",
    debtYears: "収益力強化による償還原資(経常利益+減価償却費)の積み増しと借入残高の計画的圧縮",
    icr: "金利条件の見直し交渉と有利子負債の圧縮",
    debtMonths: "借入金の圧縮と売上規模の拡大による借入依存度の引き下げ",
    assetTurnover: "資産効率の改善(在庫・遊休資産の圧縮)",
    recvMonths: "販売先との回収条件の見直し・回収管理の徹底",
    invMonths: "在庫管理の精緻化(適正在庫の設定・滞留在庫の処分)",
    salesGrowth: "新規顧客開拓・既存顧客深耕による売上成長軌道への回帰",
    profitGrowth: "売上と利益率の両面からの収益改善",
};

function runAnalysis() {
    const { cur, prev } = readInputs();
    if (cur.sales <= 0) {
        alert("当期の売上高を入力してください(「2. 数値の確認・修正」)。");
        showStep(2);
        return;
    }
    const hasPrev = prev.entered && prev.sales > 0;
    const metrics = buildMetrics(cur, prev, hasPrev);

    const maxPts = metrics.reduce((s, m) => s + m.pts, 0);
    const earned = metrics.reduce((s, m) => s + (m.pts * m.g) / 5, 0);
    const score = Math.round((earned / maxPts) * 100);
    const rank = RANKS.find((r) => score >= r.min);

    const cats = CATEGORIES.map((c) => {
        const ms = metrics.filter((m) => m.cat === c.key);
        if (!ms.length) return null;
        const max = ms.reduce((s, m) => s + m.pts, 0);
        const got = ms.reduce((s, m) => s + (m.pts * m.g) / 5, 0);
        return { ...c, max, got, pct: Math.round((got / max) * 100) };
    }).filter(Boolean);

    state.analysis = { cur, prev, hasPrev, metrics, score, rank, cats };
    showStep(3); // 先に表示を切り替えてから描画(非表示canvasへのチャート描画を避ける)
    renderScore();
    renderCFAssumptions(); // 決算数値から前提を更新
    state.cfSales = null;  // 売上計画をリセット
}

let radarChart = null;

function renderScore() {
    const a = state.analysis;
    $("scoreEmpty").hidden = true;
    $("scoreBody").hidden = false;

    $("scoreValue").textContent = a.score;
    const color = a.score >= 65 ? "#16a34a" : a.score >= 50 ? "#ca8a04" : "#dc2626";
    $("scoreCircle").style.background = `conic-gradient(${color} 0% ${a.score}%, #e5e7eb ${a.score}% 100%)`;
    $("rankBadge").textContent = "ランク " + a.rank.rank;
    $("rankTitle").textContent = `総合評価:${a.rank.rank}(${a.score}点)- ${a.rank.title}`;
    $("rankDesc").textContent = a.rank.desc + (a.hasPrev ? "" : " ※前期データ未入力のため、成長性を除く指標で評価しています。");

    $("catBars").innerHTML = a.cats.map((c) => `
        <div class="cat-bar-row">
            <span>${c.label}</span>
            <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${c.pct}%"></div></div>
            <span class="cat-bar-pts">${fmt(c.got, 1)} / ${c.max}点</span>
        </div>`).join("");

    // レーダーチャート(Chart.js未ロード時はスキップ)
    if (typeof Chart !== "undefined") renderRadar(a);

    // 指標テーブル
    renderMetricTable(a);

    // 総合講評
    renderOverallComment(a);
}

function renderRadar(a) {
    const ctx = $("radarChart");
    if (radarChart) radarChart.destroy();
    radarChart = new Chart(ctx, {
        type: "radar",
        data: {
            labels: a.cats.map((c) => c.label),
            datasets: [{
                label: "達成率(%)",
                data: a.cats.map((c) => c.pct),
                backgroundColor: "rgba(43,93,140,0.18)",
                borderColor: "#2b5d8c",
                pointBackgroundColor: "#2b5d8c",
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, font: { size: 10 } }, pointLabels: { font: { size: 12 } } } },
            plugins: { legend: { display: false } },
        },
    });
}

function renderMetricTable(a) {
    let html = `<tr><th>分野</th><th>指標</th><th>当期実績</th><th>評価</th><th>目安</th><th>銀行目線コメント</th></tr>`;
    CATEGORIES.forEach((c) => {
        const ms = a.metrics.filter((m) => m.cat === c.key);
        ms.forEach((m, i) => {
            const stars = "★".repeat(m.g) + "☆".repeat(5 - m.g);
            html += `<tr>
                ${i === 0 ? `<td class="cat-cell" rowspan="${ms.length}">${c.label}</td>` : ""}
                <td>${m.label}</td>
                <td class="num">${m.disp}</td>
                <td class="stars"><span class="grade-chip grade-${m.g}">${m.g}</span> ${stars}</td>
                <td style="font-size:11px;color:var(--text-light)">${m.bench}</td>
                <td style="font-size:12px">${m.comment}</td>
            </tr>`;
        });
    });
    $("metricTable").innerHTML = html;
}

function renderOverallComment(a) {
    const goods = a.metrics.filter((m) => m.g >= 4);
    const bads = a.metrics.filter((m) => m.g <= 2);
    const dy = a.metrics.find((m) => m.key === "debtYears");
    let comment = `<p>総合スコアは <strong>${a.score}点(ランク${a.rank.rank})</strong> で、「${a.rank.title}」と評価されます。</p>`;
    if (goods.length) comment += `<p><span class="tag-good">◎ 強み:</span>${goods.map((m) => m.label).join("、")} は良好で、審査上のアピール材料になります。</p>`;
    if (bads.length) comment += `<p><span class="tag-bad">▲ 課題:</span>${bads.map((m) => m.label).join("、")} に改善余地があります。事業計画書ではこれらへの対応策を明示することが重要です。</p>`;
    if (dy) comment += `<p>金融機関が最も重視する<strong>債務償還年数</strong>は「${dy.disp}」です(一般的な目安は10年以内)。${dy.comment}</p>`;
    comment += `<p>※本スコアは決算数値に基づく簡易評価であり、実際の金融機関の格付けは定性評価・取引実績等を含めて総合的に判断されます。</p>`;
    $("overallComment").innerHTML = comment;
}

/* ---------------- 資金繰り表 ---------------- */

const CF_FIELDS = [
    { id: "cf_startMonth", label: "開始月", type: "month" },
    { id: "cf_openCash", label: "期首現預金残高(千円)", type: "number" },
    { id: "cf_monthlySales", label: "基準月商(千円)", type: "number" },
    { id: "cf_cashRatio", label: "現金売上比率(%)", type: "number" },
    { id: "cf_recvSite", label: "売掛金 回収サイト(ヶ月)", type: "select", options: [0, 1, 2, 3] },
    { id: "cf_cogsRatio", label: "仕入(原価)率(%)", type: "number" },
    { id: "cf_paySite", label: "買掛金 支払サイト(ヶ月)", type: "select", options: [0, 1, 2, 3] },
    { id: "cf_laborMonthly", label: "人件費 月額(千円)", type: "number" },
    { id: "cf_otherExpMonthly", label: "その他経費 月額(千円)", type: "number" },
    { id: "cf_interestMonthly", label: "支払利息 月額(千円)", type: "number" },
    { id: "cf_loanRepayMonthly", label: "既存借入 月返済額(千円)", type: "number" },
    { id: "cf_newLoanAmount", label: "新規借入額(千円)", type: "number" },
    { id: "cf_newLoanMonth", label: "新規借入 実行月", type: "select", options: [1,2,3,4,5,6,7,8,9,10,11,12] },
    { id: "cf_capexAmount", label: "設備投資額(千円)", type: "number" },
    { id: "cf_capexMonth", label: "設備投資 実施月", type: "select", options: [1,2,3,4,5,6,7,8,9,10,11,12] },
    { id: "cf_taxAmount", label: "納税額(千円)", type: "number" },
    { id: "cf_taxMonth", label: "納税月", type: "select", options: [1,2,3,4,5,6,7,8,9,10,11,12] },
];

function renderCFAssumptions() {
    const box = $("cfAssumptions");
    if (!state.cfRendered) {
        box.innerHTML = CF_FIELDS.map((f) => {
            let input;
            if (f.type === "select") {
                input = `<select id="${f.id}">${f.options.map((o) => `<option value="${o}">${o}${f.id.includes("Site") ? "ヶ月" : "ヶ月目"}</option>`).join("")}</select>`;
            } else {
                input = `<input type="${f.type}" id="${f.id}" ${f.type === "number" ? 'step="1"' : ""}>`;
            }
            return `<div class="form-field"><label>${f.label}</label>${input}</div>`;
        }).join("");
        state.cfRendered = true;
        // 固定初期値
        const now = new Date();
        const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        $("cf_startMonth").value = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
        $("cf_recvSite").value = "1";
        $("cf_paySite").value = "1";
        $("cf_cashRatio").value = "0";
        $("cf_newLoanAmount").value = "0";
        $("cf_newLoanMonth").value = "1";
        $("cf_capexAmount").value = "0";
        $("cf_capexMonth").value = "1";
        $("cf_taxMonth").value = "3";
    }
    // 決算数値から前提の初期値を再セット
    const { cur } = readInputs();
    if (cur.sales > 0) {
        $("cf_openCash").value = Math.round(cur.cash);
        $("cf_monthlySales").value = Math.round(cur.sales / 12);
        $("cf_cogsRatio").value = (cur.sales > 0 ? (cur.cogs / cur.sales) * 100 : 0).toFixed(1);
        $("cf_laborMonthly").value = Math.round(cur.labor / 12);
        const otherMonthly = Math.max(0, (cur.sga - cur.labor - cur.dep) / 12 + (cur.nonOpExp - cur.intExp) / 12);
        $("cf_otherExpMonthly").value = Math.round(otherMonthly);
        $("cf_interestMonthly").value = Math.round(cur.intExp / 12);
        if (!$("cf_loanRepayMonthly").value || $("cf_loanRepayMonthly").value === "0") {
            $("cf_loanRepayMonthly").value = cur.longLoan > 0 ? Math.round(cur.longLoan / 60) : 0;
        }
        $("cf_taxAmount").value = Math.round(cur.tax);
        const la = Number($("loanAmount") && $("loanAmount").value || 0);
        if (la > 0) $("cf_newLoanAmount").value = la;
    }
}

function cfNum(id) { const v = Number($(id).value); return isFinite(v) ? v : 0; }

function onCfSalesEdit(i, val) {
    if (!state.cfSales) return;
    const n = Number(val);
    state.cfSales[i] = isFinite(n) ? n : 0;
    buildCashflow(false);
}

function buildCashflow(resetSales) {
    if (!state.cfRendered) renderCFAssumptions();
    const base = cfNum("cf_monthlySales");
    if (resetSales === true || !state.cfSales || state.cfSales.length !== 12) {
        state.cfSales = Array(12).fill(base);
    }
    const sales = state.cfSales;
    const cashRatio = cfNum("cf_cashRatio") / 100;
    const recvSite = cfNum("cf_recvSite");
    const cogsRatio = cfNum("cf_cogsRatio") / 100;
    const paySite = cfNum("cf_paySite");
    const labor = cfNum("cf_laborMonthly");
    const other = cfNum("cf_otherExpMonthly");
    const interest = cfNum("cf_interestMonthly");
    const repay = cfNum("cf_loanRepayMonthly");
    const newLoan = cfNum("cf_newLoanAmount");
    const newLoanM = cfNum("cf_newLoanMonth") - 1;
    const capex = cfNum("cf_capexAmount");
    const capexM = cfNum("cf_capexMonth") - 1;
    const taxAmt = cfNum("cf_taxAmount");
    const taxM = cfNum("cf_taxMonth") - 1;
    const openCash = cfNum("cf_openCash");

    const startVal = $("cf_startMonth").value;
    let sy, sm;
    if (startVal) { [sy, sm] = startVal.split("-").map(Number); } else { sy = 2026; sm = 1; }

    const months = [];
    let carry = openCash;
    for (let i = 0; i < 12; i++) {
        const label = `${((sm - 1 + i) % 12) + 1}月`;
        const salesM = sales[i];
        const cashSales = Math.round(salesM * cashRatio);
        const pastSales = (j) => (j >= 0 ? sales[j] : base);
        const collection = Math.round(pastSales(i - recvSite) * (1 - cashRatio));
        const inflow = cashSales + collection;
        const purchase = Math.round(pastSales(i - paySite) * cogsRatio);
        const tax = i === taxM ? taxAmt : 0;
        const outflow = purchase + labor + other + interest + tax;
        const opBalance = inflow - outflow;
        const loanIn = i === newLoanM ? newLoan : 0;
        const capexOut = i === capexM ? capex : 0;
        const finBalance = loanIn - repay - capexOut;
        const closing = carry + opBalance + finBalance;
        months.push({ label, opening: carry, salesM, cashSales, collection, inflow, purchase, labor, other, interest, tax, outflow, opBalance, loanIn, repay, capexOut, finBalance, closing });
        carry = closing;
    }
    state.cashflow = { months, startLabel: `${sy}年${sm}月〜` };
    renderCashflowTable();
}

function renderCashflowTable() {
    const cf = state.cashflow;
    if (!cf) return;
    const M = cf.months;
    const cell = (v, cls = "num") => `<td class="${cls}${v < 0 ? " neg" : ""}">${fmt(v)}</td>`;
    const row = (label, vals, opts = {}) =>
        `<tr class="${opts.cls || ""}"><td class="row-label${opts.sub ? " sub" : ""}">${label}</td>${vals.map((v) => cell(v)).join("")}</tr>`;

    let html = `<thead><tr><th>${cf.startLabel}</th>${M.map((m) => `<th>${m.label}</th>`).join("")}</tr></thead><tbody>`;
    html += row("前月繰越 (A)", M.map((m) => m.opening), { cls: "balance-row" });
    html += `<tr><td class="row-label">売上計画(編集可)</td>${M.map((m, i) =>
        `<td class="num"><input type="number" class="cf-input" value="${Math.round(m.salesM)}" onchange="onCfSalesEdit(${i}, this.value)"></td>`).join("")}</tr>`;
    html += row("現金売上", M.map((m) => m.cashSales), { sub: true });
    html += row("売掛金回収", M.map((m) => m.collection), { sub: true });
    html += row("経常収入 計 (B)", M.map((m) => m.inflow), { cls: "total-row" });
    html += row("仕入支払", M.map((m) => m.purchase), { sub: true });
    html += row("人件費", M.map((m) => m.labor), { sub: true });
    html += row("その他経費", M.map((m) => m.other), { sub: true });
    html += row("支払利息", M.map((m) => m.interest), { sub: true });
    html += row("税金", M.map((m) => m.tax), { sub: true });
    html += row("経常支出 計 (C)", M.map((m) => m.outflow), { cls: "total-row" });
    html += row("経常収支 (B-C)", M.map((m) => m.opBalance), { cls: "total-row" });
    html += row("新規借入", M.map((m) => m.loanIn), { sub: true });
    html += row("借入返済", M.map((m) => -m.repay), { sub: true });
    html += row("設備投資", M.map((m) => -m.capexOut), { sub: true });
    html += row("財務等収支 (D)", M.map((m) => m.finBalance), { cls: "total-row" });
    html += row("翌月繰越 (A+B-C+D)", M.map((m) => m.closing), { cls: "balance-row" });
    html += "</tbody>";
    $("cfTable").innerHTML = html;

    const shortMonths = M.filter((m) => m.closing < 0);
    const warnEl = $("cfWarning");
    if (shortMonths.length) {
        const minBal = Math.min(...M.map((m) => m.closing));
        warnEl.hidden = false;
        warnEl.innerHTML = `⚠️ <strong>${shortMonths.map((m) => m.label).join("・")}</strong> に資金ショート(残高マイナス)の見込みがあります。最大不足額は約 <strong>${fmt(-minBal)}千円</strong> です。新規借入額の増額、回収サイトの短縮、支払サイトの延長などをご検討ください。`;
    } else {
        warnEl.hidden = true;
    }
}

/* ---------------- 事業計画書 ---------------- */

function buildPlan() {
    if (!state.analysis) {
        const { cur } = readInputs();
        if (cur.sales > 0) { runAnalysis(); showStep(5); } else {
            $("planDoc").innerHTML = `<div class="content-card empty-state">先に「2. 数値の確認・修正」で決算数値を入力し、財務スコアを算定してください。</div>`;
            return;
        }
    }
    const a = state.analysis;
    const cur = a.cur;

    const company = $("companyName").value || "(会社名未入力)";
    const rep = $("repName").value || "";
    const founded = $("foundedYear").value || "";
    const employees = $("employees").value || "";
    const industry = $("industry").value;
    const fiscal = $("fiscalMonth").value ? $("fiscalMonth").value.replace("-", "年") + "月期" : "直近期";
    const bizDesc = $("bizDesc").value;
    const strengths = $("strengths").value;
    const loanAmount = Number($("loanAmount").value) || 0;
    const loanYears = Math.max(1, Number($("loanYears").value) || 7);
    const loanUse = $("loanUse").value;
    const loanUseDetail = $("loanUseDetail").value;

    const g = (Number($("salesGrowth").value) || 0) / 100;
    const improve = (Number($("cogsImprove").value) || 0) / 100;
    const sg = (Number($("sgaGrowth").value) || 0) / 100;
    const taxRate = Math.min(0.6, Math.max(0, (Number($("taxRate").value) || 30) / 100));

    // 5カ年数値計画
    const cogsRate0 = cur.sales > 0 ? cur.cogs / cur.sales : 0;
    const nonOpNet = cur.nonOpInc - cur.nonOpExp;
    const existRepayY = cfNumSafe("cf_loanRepayMonthly") * 12 || (cur.longLoan > 0 ? Math.round(cur.longLoan / 5) : 0);
    const newRepayY = loanAmount > 0 ? loanAmount / loanYears : 0;

    const years = [];
    for (let y = 0; y <= 5; y++) {
        const sales = cur.sales * Math.pow(1 + g, y);
        const cogsRate = Math.max(0, cogsRate0 - improve * y);
        const cogs = sales * cogsRate;
        const gross = sales - cogs;
        const sga = cur.sga * Math.pow(1 + sg, y);
        const op = gross - sga;
        const ord = op + nonOpNet;
        const net = ord > 0 ? ord * (1 - taxRate) : ord;
        const cf = net + cur.dep;
        // 借入残高:既存分は年返済額で逓減、新規分は1年目期首に実行し均等返済
        const existDebtEnd = Math.max(0, cur.debt - existRepayY * y);
        const newDebtEnd = y === 0 ? 0 : Math.max(0, loanAmount - newRepayY * y);
        const existRepay = y === 0 ? existRepayY : Math.min(existRepayY, Math.max(0, cur.debt - existRepayY * (y - 1)));
        const newRepay = y === 0 ? 0 : Math.min(newRepayY, Math.max(0, loanAmount - newRepayY * (y - 1)));
        years.push({ y, sales, cogs, gross, sga, op, ord, net, cf, debtEnd: existDebtEnd + newDebtEnd, repayTotal: existRepay + newRepay });
    }
    state.plan = { years, loanAmount, loanYears };

    // 判定(1〜5年目)
    const covered = years.slice(1).every((r) => r.cf >= r.repayTotal - 0.5);
    const dscrMin = Math.min(...years.slice(1).map((r) => (r.repayTotal > 0 ? r.cf / r.repayTotal : 99)));

    // 改善施策(評価の低い指標から)
    const weak = a.metrics.filter((m) => m.g <= 2);
    const measures = weak.length
        ? weak.map((m) => `<li><strong>${m.label}の改善:</strong>${IMPROVEMENT_HINTS[m.key] || "改善施策を検討"}</li>`).join("")
        : "<li>現状の財務水準の維持と、継続的な収益力強化に取り組みます。</li>";

    const goods = a.metrics.filter((m) => m.g >= 4).map((m) => m.label);

    const fy = (i) => `${i}年目`;
    const numRow = (label, vals, em) =>
        `<tr class="${em ? "em-row" : ""}"><td>${label}</td>${vals.map((v) => `<td class="num${v < 0 ? " neg" : ""}">${fmt(Math.round(v))}</td>`).join("")}</tr>`;

    const planTable = `
        <table class="doc-table">
            <tr><th>項目(千円)</th><th>実績(${fiscal})</th>${[1,2,3,4,5].map((i) => `<th>${fy(i)}</th>`).join("")}</tr>
            ${numRow("売上高", years.map((r) => r.sales), true)}
            ${numRow("売上原価", years.map((r) => r.cogs))}
            ${numRow("売上総利益", years.map((r) => r.gross))}
            ${numRow("販売費及び一般管理費", years.map((r) => r.sga))}
            ${numRow("営業利益", years.map((r) => r.op), true)}
            ${numRow("経常利益", years.map((r) => r.ord), true)}
            ${numRow("当期純利益", years.map((r) => r.net))}
            ${numRow("減価償却費", years.map(() => cur.dep))}
            ${numRow("簡易キャッシュフロー(純利益+償却)", years.map((r) => r.cf), true)}
            ${numRow("年間返済額(既存+新規)", years.map((r) => r.repayTotal))}
            ${numRow("借入金残高(年度末)", years.map((r) => r.debtEnd))}
        </table>`;

    const scoreTable = `
        <table class="doc-table">
            <tr><th>評価分野</th><th>得点</th><th>達成率</th></tr>
            ${a.cats.map((c) => `<tr><td>${c.label}</td><td class="num">${fmt(c.got, 1)} / ${c.max}点</td><td class="num">${c.pct}%</td></tr>`).join("")}
            <tr class="em-row"><td>総合スコア</td><td class="num">${a.score} / 100点</td><td class="num">ランク ${a.rank.rank}</td></tr>
        </table>`;

    const today = new Date();
    const dateStr = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;

    $("planDoc").innerHTML = `
    <div class="doc-page">
        <h1>事 業 計 画 書</h1>
        <p class="doc-date">作成日:${dateStr}</p>

        <h2>1. 企業概要</h2>
        <table class="doc-table">
            <tr><th style="width:26%">会社名</th><td>${escapeHtml(company)}</td><th style="width:20%">代表者</th><td>${escapeHtml(rep) || "-"}</td></tr>
            <tr><th>業種</th><td>${industry}</td><th>設立</th><td>${founded ? founded + "年" : "-"}</td></tr>
            <tr><th>従業員数</th><td>${employees ? employees + "名" : "-"}</td><th>直近決算期</th><td>${fiscal}</td></tr>
            <tr><th>直近売上高</th><td>${fmt(Math.round(cur.sales))}千円</td><th>直近経常利益</th><td>${fmt(Math.round(cur.ord))}千円</td></tr>
        </table>

        <h2>2. 事業内容と強み</h2>
        <p>${escapeHtml(bizDesc) || "(事業内容を入力してください)"}</p>
        <p><strong>【当社の強み】</strong><br>${escapeHtml(strengths) || (goods.length ? "財務面では " + goods.join("、") + " が良好な水準にあります。" : "(強みを入力してください)")}</p>

        <h2>3. 財務状況の分析(自己評価)</h2>
        <p>直近決算(${fiscal})を金融機関の信用格付けに準じた簡易スコアリングで自己分析した結果は以下のとおりです。</p>
        ${scoreTable}
        <p>${a.rank.desc}</p>
        ${goods.length ? `<p><strong>強み:</strong>${goods.join("、")}は良好な水準にあります。</p>` : ""}
    </div>

    <div class="doc-page">
        <h2>4. 経営課題と改善施策</h2>
        <ul style="padding-left:22px;">${measures}</ul>

        <h2>5. 数値計画(5カ年)</h2>
        <p>前提:売上成長率 年${fmt(g * 100, 1)}%、原価率 年${fmt(improve * 100, 1)}pt改善、販管費増加率 年${fmt(sg * 100, 1)}%、実効税率 ${fmt(taxRate * 100, 0)}%</p>
        ${planTable}

        <h2>6. 資金調達計画</h2>
        <table class="doc-table">
            <tr><th style="width:26%">希望調達額</th><td>${loanAmount > 0 ? fmt(loanAmount) + "千円" : "(未入力)"}</td></tr>
            <tr><th>資金使途</th><td>${loanUse}${loanUseDetail ? "<br>" + escapeHtml(loanUseDetail) : ""}</td></tr>
            <tr><th>希望借入期間</th><td>${loanYears}年(年間返済額 約${fmt(Math.round(newRepayY))}千円)</td></tr>
        </table>

        <h2>7. 返済原資の検証</h2>
        <p>返済原資は「当期純利益+減価償却費」による簡易キャッシュフローとし、既存借入と新規調達分の年間返済額に対する充足状況は数値計画のとおりです。</p>
        <div class="doc-judgement ${covered ? "ok" : "warn"}">
            ${covered
                ? `✅ 計画期間(1〜5年目)を通じて簡易キャッシュフローが年間返済額を上回っており、返済原資は確保される計画です(最低DSCR:約${fmt(dscrMin, 2)}倍)。`
                : `⚠️ 計画期間中に簡易キャッシュフローが年間返済額を下回る年度があります(最低DSCR:約${fmt(dscrMin, 2)}倍)。売上計画の見直し、調達額・返済期間の調整をご検討ください。`}
        </div>
        <p style="margin-top:14px;font-size:11.5px;color:#6b7280;">※本計画書は自社作成の簡易版ドラフトです。実際の申込みにあたっては、金融機関所定の様式・添付書類をご確認ください。</p>
    </div>`;
}

function cfNumSafe(id) { const el = $(id); if (!el) return 0; const v = Number(el.value); return isFinite(v) ? v : 0; }

function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])).replace(/\n/g, "<br>");
}

/* ---------------- Excel出力 ---------------- */

function exportExcel() {
    if (!requireXLSX()) return;
    if (!state.analysis) {
        alert("先に財務スコアを算定してください(「2. 数値の確認・修正」→「財務スコアを算定する」)。");
        return;
    }
    const a = state.analysis;
    const wb = XLSX.utils.book_new();

    // ① 財務スコア成績表
    {
        const rows = [
            ["財務スコア成績表(融資支援工房)"],
            ["会社名", $("companyName").value || ""],
            ["総合スコア", a.score, "ランク", a.rank.rank, a.rank.title],
            [],
            ["分野", "指標", "当期実績", "評価(5段階)", "配点", "得点", "目安", "コメント"],
        ];
        a.metrics.forEach((m) => {
            const catLabel = CATEGORIES.find((c) => c.key === m.cat).label;
            rows.push([catLabel, m.label, m.disp, m.g, m.pts, Math.round((m.pts * m.g) / 5 * 10) / 10, m.bench, m.comment]);
        });
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws["!cols"] = [{ wch: 8 }, { wch: 26 }, { wch: 14 }, { wch: 12 }, { wch: 6 }, { wch: 6 }, { wch: 30 }, { wch: 60 }];
        XLSX.utils.book_append_sheet(wb, ws, "財務スコア");
    }

    // ② 数値計画(あれば)
    if (state.plan) {
        const ys = state.plan.years;
        const rows = [
            ["数値計画(5カ年・千円)"],
            ["項目", "実績", "1年目", "2年目", "3年目", "4年目", "5年目"],
            ["売上高", ...ys.map((r) => Math.round(r.sales))],
            ["売上原価", ...ys.map((r) => Math.round(r.cogs))],
            ["売上総利益", ...ys.map((r) => Math.round(r.gross))],
            ["販売費及び一般管理費", ...ys.map((r) => Math.round(r.sga))],
            ["営業利益", ...ys.map((r) => Math.round(r.op))],
            ["経常利益", ...ys.map((r) => Math.round(r.ord))],
            ["当期純利益", ...ys.map((r) => Math.round(r.net))],
            ["簡易キャッシュフロー", ...ys.map((r) => Math.round(r.cf))],
            ["年間返済額", ...ys.map((r) => Math.round(r.repayTotal))],
            ["借入金残高(年度末)", ...ys.map((r) => Math.round(r.debtEnd))],
        ];
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws["!cols"] = [{ wch: 24 }, ...Array(6).fill({ wch: 12 })];
        XLSX.utils.book_append_sheet(wb, ws, "数値計画");
    }

    // ③ 資金繰り表(なければ既定前提で生成)
    if (!state.cashflow) { renderCFAssumptions(); buildCashflow(); }
    if (state.cashflow) {
        const M = state.cashflow.months;
        const rows = [
            ["月次資金繰り表(千円)", state.cashflow.startLabel],
            ["項目", ...M.map((m) => m.label)],
            ["前月繰越", ...M.map((m) => m.opening)],
            ["売上計画", ...M.map((m) => Math.round(m.salesM))],
            ["現金売上", ...M.map((m) => m.cashSales)],
            ["売掛金回収", ...M.map((m) => m.collection)],
            ["経常収入計", ...M.map((m) => m.inflow)],
            ["仕入支払", ...M.map((m) => m.purchase)],
            ["人件費", ...M.map((m) => m.labor)],
            ["その他経費", ...M.map((m) => m.other)],
            ["支払利息", ...M.map((m) => m.interest)],
            ["税金", ...M.map((m) => m.tax)],
            ["経常支出計", ...M.map((m) => m.outflow)],
            ["経常収支", ...M.map((m) => m.opBalance)],
            ["新規借入", ...M.map((m) => m.loanIn)],
            ["借入返済", ...M.map((m) => -m.repay)],
            ["設備投資", ...M.map((m) => -m.capexOut)],
            ["財務等収支", ...M.map((m) => m.finBalance)],
            ["翌月繰越", ...M.map((m) => m.closing)],
        ];
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws["!cols"] = [{ wch: 14 }, ...Array(12).fill({ wch: 10 })];
        XLSX.utils.book_append_sheet(wb, ws, "資金繰り表");
    }

    // ④ 決算データ
    {
        const rows = [["決算データ(千円換算)"], ["科目", "当期", "前期"]];
        ALL_FIELDS.forEach((f) => rows.push([f.label, Math.round(a.cur[f.key]), a.hasPrev ? Math.round(a.prev[f.key]) : ""]));
        [["売上総利益", "gross"], ["営業利益", "op"], ["経常利益", "ord"], ["当期純利益", "net"], ["総資産", "ta"], ["有利子負債", "debt"]].forEach(([label, k]) =>
            rows.push([label, Math.round(a.cur[k]), a.hasPrev ? Math.round(a.prev[k]) : ""]));
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws["!cols"] = [{ wch: 26 }, { wch: 14 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws, "決算データ");
    }

    const name = ($("companyName").value || "融資支援").replace(/[\\/:*?"<>|]/g, "");
    XLSX.writeFile(wb, `${name}_融資支援分析.xlsx`);
}

/* ---------------- 初期化 ---------------- */

document.addEventListener("DOMContentLoaded", () => {
    renderInputTables();
    initDropZone();
    const now = new Date();
    $("fiscalMonth").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    $("unitSelect").addEventListener("change", () => {
        document.querySelectorAll(".unit-label").forEach((el) => {
            el.textContent = $("unitSelect").selectedOptions[0].textContent;
        });
    });
});
