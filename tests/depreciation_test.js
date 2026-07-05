// 減価償却エンジンの検証テスト (node test_engine.js)
const E = require('../depreciation.js');
const D = E.makeDate;

let pass = 0, fail = 0;
function eq(actual, expected, label) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (ok) { pass++; }
    else { fail++; console.log('FAIL', label, '\n  expected:', JSON.stringify(expected), '\n  actual  :', JSON.stringify(actual)); }
}

// ---- 月数計算 (1月未満切上げ) ----
eq(E.monthsSpan(D(2025,10,15), D(2026,3,31)), 6, '月数: 10/15〜3/31 → 6');
eq(E.monthsSpan(D(2025,4,1), D(2026,3,31)), 12, '月数: 通年12');
eq(E.monthsSpan(D(2025,12,1), D(2026,3,31)), 4, '月数: 12/1〜3/31 → 4');
eq(E.monthsSpan(D(2025,1,31), D(2025,2,28)), 1, '月数: 1/31〜2/28 → 1');
eq(E.monthsSpan(D(2023,3,1), D(2023,3,31)), 1, '月数: 同月 → 1');

// ---- 日付パース ----
eq(E.parseDateFlexible('2025/4/1'), D(2025,4,1), 'date 2025/4/1');
eq(E.parseDateFlexible('2025-04-01'), D(2025,4,1), 'date ISO');
eq(E.parseDateFlexible('令和7年4月1日'), D(2025,4,1), 'date 和暦');
eq(E.parseDateFlexible('R7.4.1'), D(2025,4,1), 'date R7.4.1');
eq(E.parseDateFlexible('H19.4.1'), D(2007,4,1), 'date H19.4.1');
eq(E.parseDateFlexible('20250401'), D(2025,4,1), 'date 8桁');
eq(E.parseDateFlexible('２０２５／４／１'), D(2025,4,1), 'date 全角');
eq(E.parseNumberFlexible('50,000,000'), 50000000, 'num カンマ');
eq(E.parseNumberFlexible('￥1,000'), 1000, 'num 円マーク');

// ---- 償却方法の解決 ----
eq(E.resolveMethod('定額法', D(2020,1,1)).method, 'teigaku', 'method 定額法');
eq(E.resolveMethod('定額法', D(2006,1,1)).method, 'kyu_teigaku', 'method 定額法→旧定額法');
eq(E.resolveMethod('定率法', D(2013,1,1)).method, 'teiritsu200', 'method 定率法→200%');
eq(E.resolveMethod('定率法', D(2010,1,1)).method, 'teiritsu250', 'method 定率法→250%');
eq(E.resolveMethod('定率法', D(2005,1,1)).method, 'kyu_teiritsu', 'method 定率法→旧定率法');
eq(E.resolveMethod('200%定率法', D(2010,1,1)).method, 'teiritsu200', 'method 200%指定(経過措置)');

const FY = { fyStart: D(2025,4,1), fyEnd: D(2026,3,31), tolerance: 0 };

// ---- 定額法: 国税庁の基本例 1,000,000円 / 10年 / 率0.100 ----
// 供用 2016/4/1 → FY2016〜FY2025 の10年。y1〜y9: 100,000, y10: 99,999 (1円残し)
{
    const r = E.verifyAsset({
        name: 'T1', kind: '機械装置', methodStr: '定額法', life: 10, cost: 1000000,
        acqDate: D(2016,4,1), serviceDate: D(2016,4,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.schedule.map(s => s.limit), [100000,100000,100000,100000,100000,100000,100000,100000,100000,99999], '定額法10年の限度額列');
    eq(r.theoryNbvEnd, 1, '定額法: 最終残存1円');
}

// ---- 200%定率法: 国税庁の計算例 1,000,000円 / 10年 (率0.200 改定0.250 保証0.06552) ----
// y1:200,000 y2:160,000 y3:128,000 y4:102,400 y5:81,920 y6:65,536
// y7〜y9: 65,536 (改定償却率), y10: 65,535 (1円残し)
{
    const r = E.verifyAsset({
        name: 'T2', kind: '機械装置', methodStr: '定率法', life: 10, cost: 1000000,
        acqDate: D(2016,4,1), serviceDate: D(2016,4,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.schedule.map(s => s.limit),
       [200000,160000,128000,102400,81920,65536,65536,65536,65536,65535],
       '200%定率法10年の限度額列(国税庁例)');
    eq(r.schedule[6].note, '改定償却率適用開始', '200%定率: 7年目に改定率へ切替');
    eq(r.theoryNbvEnd, 1, '200%定率: 最終残存1円');
}

// ---- 定率法 期中供用の月数按分 ----
// 10,000,000 / 10年 / 供用2020/7/10 → FY2020は9ヶ月: floor(10,000,000×0.2×9/12)=1,500,000
{
    const r = E.verifyAsset({
        name: 'T3', kind: '機械装置', methodStr: '定率法', life: 10, cost: 10000000,
        acqDate: D(2020,7,1), serviceDate: D(2020,7,10),
        bookStart: 3481600, depCurrent: 500000, bookEnd: 2981600
    }, FY);
    eq(r.schedule.map(s => s.limit).slice(0,6), [1500000,1700000,1360000,1088000,870400,696320], '定率法 月数按分＋逓減');
    eq(r.currentLimit, 696320, '当期限度額');
    eq(r.shortfallCurrent, 196320, '当期償却不足額 = 696,320 − 500,000');
    eq(r.shortfallCumulative, 196320, '累積不足額');
    eq(r.status, 'shortfall', '判定: 償却不足');
}

// ---- 旧定額法: 95%到達後の5年均等償却 ----
// 1,000,000 / 10年 / 供用2010/4/1 旧定額率0.100 → 年90,000
// y1..y10: 90,000 (累計900,000, 残100,000) y11: 50,000(95%到達) y12..y15: 9,999 y16: 残り全部−1
{
    const r = E.verifyAsset({
        name: 'T4', kind: '機械装置', methodStr: '旧定額法', life: 10, cost: 1000000,
        acqDate: D(2006,4,1), serviceDate: D(2006,4,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    const limits = r.schedule.map(s => s.limit);
    eq(limits.slice(0,11), [90000,90000,90000,90000,90000,90000,90000,90000,90000,90000,50000], '旧定額法: 95%まで');
    eq(limits.slice(11,16), [9999,9999,9999,9999,10003], '旧定額法: 5年均等償却(最終年端数調整)');
    eq(r.schedule[15].nbvEnd, 1, '旧定額法: 1円まで償却');
    eq(limits.slice(16).every(v => v === 0), true, '旧定額法: 償却済後は0');
}

// ---- 旧定率法: 逓減と95%到達 ----
{
    const r = E.verifyAsset({
        name: 'T5', kind: '建物附属設備', methodStr: '定率法', life: 15, cost: 5000000,
        acqDate: D(2005,3,20), serviceDate: D(2005,4,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.method, 'kyu_teiritsu', '旧定率法へ自動判定');
    eq(r.schedule[0].limit, 710000, '旧定率法 y1 = 5,000,000×0.142');
    eq(r.schedule[1].limit, Math.floor(4290000*0.142), '旧定率法 y2');
    // 21年経過(FY2005〜FY2025)なので95%到達済 → 均等償却期に入っているはず
    const last = r.schedule[r.schedule.length-1];
    console.log('  [info] 旧定率法21年目: 期首', last.nbvStart, '限度額', last.limit, last.note);
}

// ---- 改定償却率＋備忘価額: 400,000 / 4年 / 200%定率 (0.500/1.000/0.12499) 供用2022/10/5 ----
// FY2022(6ヶ月):100,000 FY2023:150,000 FY2024:75,000 FY2025: 調整前37,500<保証49,996→改定 74,999(1円残し)
{
    const r = E.verifyAsset({
        name: 'T6', kind: '工具器具備品', methodStr: '定率法', life: 4, cost: 400000,
        acqDate: D(2022,10,5), serviceDate: D(2022,10,5),
        bookStart: 75000, depCurrent: 74999, bookEnd: 1
    }, FY);
    eq(r.schedule.map(s => s.limit), [100000,150000,75000,74999], '定率法4年: 按分→改定→1円');
    eq(r.status, 'ok', '判定: 適正');
}

// ---- 定額法 適正例 (テンプレートの建物) ----
// 60,000,000 / 38年 / 率0.027 / 供用2016/11/1 → FY2016: 5ヶ月 675,000, 以後 1,620,000
{
    const r = E.verifyAsset({
        name: 'T7', kind: '建物', methodStr: '定額法', life: 38, cost: 60000000,
        acqDate: D(2016,10,21), serviceDate: D(2016,11,1),
        bookStart: 46365000, depCurrent: 1620000, bookEnd: 44745000
    }, FY);
    eq(r.schedule[0].limit, 675000, '建物: 初年度5ヶ月按分');
    eq(r.currentLimit, 1620000, '建物: 当期限度額');
    eq(r.theoryNbvEnd, 44745000, '建物: 理論期末簿価');
    eq(r.status, 'ok', '建物: 適正');
}

// ---- 償却超過の検出 ----
// ソフトウェア 1,200,000 / 5年 / 定額 0.200 / 供用2024/6/1 → FY2024: 10ヶ月 200,000, FY2025: 240,000
{
    const r = E.verifyAsset({
        name: 'T8', kind: 'ソフトウェア', methodStr: '定額法', life: 5, cost: 1200000,
        acqDate: D(2024,6,1), serviceDate: D(2024,6,1),
        bookStart: 1000000, depCurrent: 300000, bookEnd: 700000
    }, FY);
    eq(r.schedule[0].limit, 200000, 'SW: 初年度10ヶ月');
    eq(r.currentLimit, 240000, 'SW: 当期限度額240,000');
    eq(r.excessCurrent, 60000, 'SW: 償却超過額60,000');
    eq(r.status, 'excess', 'SW: 判定超過');
}

// ---- 検証系の周辺ケース ----
{
    // 未供用
    const r = E.verifyAsset({
        name: 'T9', kind: '機械装置', methodStr: '定額法', life: 10, cost: 1000000,
        acqDate: D(2026,5,1), serviceDate: D(2026,5,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.status, 'not_in_service', '未供用は対象外');
}
{
    // 耐用年数2年の定率法(率1.000, 保証率なし) 供用 2025/10/1 → 当期6ヶ月 floor(cost×1.0×6/12)
    const r = E.verifyAsset({
        name: 'T10', kind: '工具器具備品', methodStr: '定率法', life: 2, cost: 300000,
        acqDate: D(2025,10,1), serviceDate: D(2025,10,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.currentLimit, 150000, 'n=2定率: 6ヶ月で半分');
    eq(r.status, 'no_actual', '実績未入力');
}
{
    // 建物×定率法の警告
    const r = E.verifyAsset({
        name: 'T11', kind: '建物', methodStr: '定率法', life: 38, cost: 60000000,
        acqDate: D(2016,10,21), serviceDate: D(2016,11,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.warnings.some(w => /建物は定額法/.test(w)), true, '建物×定率法の警告');
}
{
    // 建物附属設備(H28.4.1前取得)×旧定率法は適法 → 建物向けの警告を出さない
    const r = E.verifyAsset({
        name: 'T12', kind: '建物附属設備', methodStr: '旧定率法', life: 15, cost: 5000000,
        acqDate: D(2005,3,20), serviceDate: D(2005,4,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.warnings.some(w => /定額法のみ/.test(w)), false, '附属設備(H28前)は警告なし');
}
{
    // 建物附属設備×定率法でH28.4.1以後取得は警告
    const r = E.verifyAsset({
        name: 'T13', kind: '建物附属設備', methodStr: '定率法', life: 15, cost: 5000000,
        acqDate: D(2017,5,1), serviceDate: D(2017,5,1),
        bookStart: null, depCurrent: null, bookEnd: null
    }, FY);
    eq(r.warnings.some(w => /建物附属設備・構築物は定額法のみ/.test(w)), true, '附属設備(H28後)×定率法の警告');
}

// ---- CSV取込 ----
{
    const csv = '資産名称,資産の種類,償却方法,耐用年数,取得価額,取得日,事業共用日,期首帳簿価額,当期償却額,期末帳簿価額\n' +
        '"機械A",機械装置,定率法,10,"10,000,000",2020/7/1,2020/7/10,3481600,500000,2981600\n';
    const res = E.assetsFromCSV(csv);
    eq(res.assets.length, 1, 'CSV: 1件');
    eq(res.assets[0].cost, 10000000, 'CSV: カンマ付き金額');
    eq(res.assets[0].serviceDate, D(2020,7,10), 'CSV: 事業共用日(異体字)も認識');
}
{
    const res = E.assetsFromCSV('名称,耐用年数\nA,10\n');
    eq(!!res.error, true, 'CSV: 必須列欠落はエラー');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
