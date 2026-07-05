/* =========================================================================
 * 減価償却検証工房 - 法人税法上の償却限度額・償却不足額チェック
 *
 * 固定資産台帳CSV(資産の種類/償却方法/耐用年数/取得価額/取得日/事業供用日 ほか)を
 * 取り込み、事業年度ごとの償却限度額を再計算して、
 *   - 当期償却不足額 / 償却超過額
 *   - 過年度からの累積償却不足額(理論帳簿価額との差)
 * を検証する。計算はすべてブラウザ内で完結する。
 *
 * 償却率・改定償却率・保証率は「減価償却資産の耐用年数等に関する省令」
 * (昭和40年大蔵省令第15号) 別表第七〜第十の法定値。
 * ========================================================================= */

// 減価償却資産の耐用年数等に関する省令(昭和40年大蔵省令第15号) 別表第七〜第十より
// e-Gov法令API (LawId: 340M50000040015) から機械抽出。tools/fetch_depreciation_rates.py 参照。
const DEPRECIATION_RATES = {
  // 旧定額法の償却率 (耐用年数: 率)
  oldStraight: { 2: 0.500, 3: 0.333, 4: 0.250, 5: 0.200, 6: 0.166, 7: 0.142, 8: 0.125, 9: 0.111, 10: 0.100, 11: 0.090, 12: 0.083, 13: 0.076, 14: 0.071, 15: 0.066, 16: 0.062, 17: 0.058, 18: 0.055, 19: 0.052, 20: 0.050, 21: 0.048, 22: 0.046, 23: 0.044, 24: 0.042, 25: 0.040, 26: 0.039, 27: 0.037, 28: 0.036, 29: 0.035, 30: 0.034, 31: 0.033, 32: 0.032, 33: 0.031, 34: 0.030, 35: 0.029, 36: 0.028, 37: 0.027, 38: 0.027, 39: 0.026, 40: 0.025, 41: 0.025, 42: 0.024, 43: 0.024, 44: 0.023, 45: 0.023, 46: 0.022, 47: 0.022, 48: 0.021, 49: 0.021, 50: 0.020, 51: 0.020, 52: 0.020, 53: 0.019, 54: 0.019, 55: 0.019, 56: 0.018, 57: 0.018, 58: 0.018, 59: 0.017, 60: 0.017, 61: 0.017, 62: 0.017, 63: 0.016, 64: 0.016, 65: 0.016, 66: 0.016, 67: 0.015, 68: 0.015, 69: 0.015, 70: 0.015, 71: 0.014, 72: 0.014, 73: 0.014, 74: 0.014, 75: 0.014, 76: 0.014, 77: 0.013, 78: 0.013, 79: 0.013, 80: 0.013, 81: 0.013, 82: 0.013, 83: 0.012, 84: 0.012, 85: 0.012, 86: 0.012, 87: 0.012, 88: 0.012, 89: 0.012, 90: 0.012, 91: 0.011, 92: 0.011, 93: 0.011, 94: 0.011, 95: 0.011, 96: 0.011, 97: 0.011, 98: 0.011, 99: 0.011, 100: 0.010 },
  // 旧定率法の償却率 (耐用年数: 率)
  oldDeclining: { 2: 0.684, 3: 0.536, 4: 0.438, 5: 0.369, 6: 0.319, 7: 0.280, 8: 0.250, 9: 0.226, 10: 0.206, 11: 0.189, 12: 0.175, 13: 0.162, 14: 0.152, 15: 0.142, 16: 0.134, 17: 0.127, 18: 0.120, 19: 0.114, 20: 0.109, 21: 0.104, 22: 0.099, 23: 0.095, 24: 0.092, 25: 0.088, 26: 0.085, 27: 0.082, 28: 0.079, 29: 0.076, 30: 0.074, 31: 0.072, 32: 0.069, 33: 0.067, 34: 0.066, 35: 0.064, 36: 0.062, 37: 0.060, 38: 0.059, 39: 0.057, 40: 0.056, 41: 0.055, 42: 0.053, 43: 0.052, 44: 0.051, 45: 0.050, 46: 0.049, 47: 0.048, 48: 0.047, 49: 0.046, 50: 0.045, 51: 0.044, 52: 0.043, 53: 0.043, 54: 0.042, 55: 0.041, 56: 0.040, 57: 0.040, 58: 0.039, 59: 0.038, 60: 0.038, 61: 0.037, 62: 0.036, 63: 0.036, 64: 0.035, 65: 0.035, 66: 0.034, 67: 0.034, 68: 0.033, 69: 0.033, 70: 0.032, 71: 0.032, 72: 0.032, 73: 0.031, 74: 0.031, 75: 0.030, 76: 0.030, 77: 0.030, 78: 0.029, 79: 0.029, 80: 0.028, 81: 0.028, 82: 0.028, 83: 0.027, 84: 0.027, 85: 0.026, 86: 0.026, 87: 0.026, 88: 0.026, 89: 0.026, 90: 0.025, 91: 0.025, 92: 0.025, 93: 0.025, 94: 0.024, 95: 0.024, 96: 0.024, 97: 0.023, 98: 0.023, 99: 0.023, 100: 0.023 },
  // 定額法の償却率 (耐用年数: 率)
  straight: { 2: 0.500, 3: 0.334, 4: 0.250, 5: 0.200, 6: 0.167, 7: 0.143, 8: 0.125, 9: 0.112, 10: 0.100, 11: 0.091, 12: 0.084, 13: 0.077, 14: 0.072, 15: 0.067, 16: 0.063, 17: 0.059, 18: 0.056, 19: 0.053, 20: 0.050, 21: 0.048, 22: 0.046, 23: 0.044, 24: 0.042, 25: 0.040, 26: 0.039, 27: 0.038, 28: 0.036, 29: 0.035, 30: 0.034, 31: 0.033, 32: 0.032, 33: 0.031, 34: 0.030, 35: 0.029, 36: 0.028, 37: 0.028, 38: 0.027, 39: 0.026, 40: 0.025, 41: 0.025, 42: 0.024, 43: 0.024, 44: 0.023, 45: 0.023, 46: 0.022, 47: 0.022, 48: 0.021, 49: 0.021, 50: 0.020, 51: 0.020, 52: 0.020, 53: 0.019, 54: 0.019, 55: 0.019, 56: 0.018, 57: 0.018, 58: 0.018, 59: 0.017, 60: 0.017, 61: 0.017, 62: 0.017, 63: 0.016, 64: 0.016, 65: 0.016, 66: 0.016, 67: 0.015, 68: 0.015, 69: 0.015, 70: 0.015, 71: 0.015, 72: 0.014, 73: 0.014, 74: 0.014, 75: 0.014, 76: 0.014, 77: 0.013, 78: 0.013, 79: 0.013, 80: 0.013, 81: 0.013, 82: 0.013, 83: 0.013, 84: 0.012, 85: 0.012, 86: 0.012, 87: 0.012, 88: 0.012, 89: 0.012, 90: 0.012, 91: 0.011, 92: 0.011, 93: 0.011, 94: 0.011, 95: 0.011, 96: 0.011, 97: 0.011, 98: 0.011, 99: 0.011, 100: 0.010 },
  // 250%定率法(H19.4.1〜H24.3.31取得): [償却率, 改定償却率, 保証率]
  declining250: { 2: [1.000, null, null], 3: [0.833, 1.000, 0.02789], 4: [0.625, 1.000, 0.05274], 5: [0.500, 1.000, 0.06249], 6: [0.417, 0.500, 0.05776], 7: [0.357, 0.500, 0.05496], 8: [0.313, 0.334, 0.05111], 9: [0.278, 0.334, 0.04731], 10: [0.250, 0.334, 0.04448], 11: [0.227, 0.250, 0.04123], 12: [0.208, 0.250, 0.03870], 13: [0.192, 0.200, 0.03633], 14: [0.179, 0.200, 0.03389], 15: [0.167, 0.200, 0.03217], 16: [0.156, 0.167, 0.03063], 17: [0.147, 0.167, 0.02905], 18: [0.139, 0.143, 0.02757], 19: [0.132, 0.143, 0.02616], 20: [0.125, 0.143, 0.02517], 21: [0.119, 0.125, 0.02408], 22: [0.114, 0.125, 0.02296], 23: [0.109, 0.112, 0.02226], 24: [0.104, 0.112, 0.02157], 25: [0.100, 0.112, 0.02058], 26: [0.096, 0.100, 0.01989], 27: [0.093, 0.100, 0.01902], 28: [0.089, 0.091, 0.01866], 29: [0.086, 0.091, 0.01803], 30: [0.083, 0.084, 0.01766], 31: [0.081, 0.084, 0.01688], 32: [0.078, 0.084, 0.01655], 33: [0.076, 0.077, 0.01585], 34: [0.074, 0.077, 0.01532], 35: [0.071, 0.072, 0.01532], 36: [0.069, 0.072, 0.01494], 37: [0.068, 0.072, 0.01425], 38: [0.066, 0.067, 0.01393], 39: [0.064, 0.067, 0.01370], 40: [0.063, 0.067, 0.01317], 41: [0.061, 0.063, 0.01306], 42: [0.060, 0.063, 0.01261], 43: [0.058, 0.059, 0.01248], 44: [0.057, 0.059, 0.01210], 45: [0.056, 0.059, 0.01175], 46: [0.054, 0.056, 0.01175], 47: [0.053, 0.056, 0.01153], 48: [0.052, 0.053, 0.01126], 49: [0.051, 0.053, 0.01102], 50: [0.050, 0.053, 0.01072], 51: [0.049, 0.050, 0.01053], 52: [0.048, 0.050, 0.01036], 53: [0.047, 0.048, 0.01028], 54: [0.046, 0.048, 0.01015], 55: [0.045, 0.046, 0.01007], 56: [0.045, 0.046, 0.00961], 57: [0.044, 0.046, 0.00952], 58: [0.043, 0.044, 0.00945], 59: [0.042, 0.044, 0.00934], 60: [0.042, 0.044, 0.00895], 61: [0.041, 0.042, 0.00892], 62: [0.040, 0.042, 0.00882], 63: [0.040, 0.042, 0.00847], 64: [0.039, 0.040, 0.00847], 65: [0.038, 0.039, 0.00847], 66: [0.038, 0.039, 0.00828], 67: [0.037, 0.038, 0.00828], 68: [0.037, 0.038, 0.00810], 69: [0.036, 0.038, 0.00800], 70: [0.036, 0.038, 0.00771], 71: [0.035, 0.036, 0.00771], 72: [0.035, 0.036, 0.00751], 73: [0.034, 0.035, 0.00751], 74: [0.034, 0.035, 0.00738], 75: [0.033, 0.034, 0.00738], 76: [0.033, 0.034, 0.00726], 77: [0.032, 0.033, 0.00726], 78: [0.032, 0.033, 0.00716], 79: [0.032, 0.033, 0.00693], 80: [0.031, 0.032, 0.00693], 81: [0.031, 0.032, 0.00683], 82: [0.030, 0.031, 0.00683], 83: [0.030, 0.031, 0.00673], 84: [0.030, 0.031, 0.00653], 85: [0.029, 0.030, 0.00653], 86: [0.029, 0.030, 0.00645], 87: [0.029, 0.030, 0.00627], 88: [0.028, 0.029, 0.00627], 89: [0.028, 0.029, 0.00620], 90: [0.028, 0.029, 0.00603], 91: [0.027, 0.027, 0.00649], 92: [0.027, 0.027, 0.00632], 93: [0.027, 0.027, 0.00615], 94: [0.027, 0.027, 0.00598], 95: [0.026, 0.027, 0.00594], 96: [0.026, 0.027, 0.00578], 97: [0.026, 0.027, 0.00563], 98: [0.026, 0.027, 0.00549], 99: [0.025, 0.026, 0.00549], 100: [0.025, 0.026, 0.00546] },
  // 200%定率法(H24.4.1以後取得): [償却率, 改定償却率, 保証率]
  declining200: { 2: [1.000, null, null], 3: [0.667, 1.000, 0.11089], 4: [0.500, 1.000, 0.12499], 5: [0.400, 0.500, 0.10800], 6: [0.333, 0.334, 0.09911], 7: [0.286, 0.334, 0.08680], 8: [0.250, 0.334, 0.07909], 9: [0.222, 0.250, 0.07126], 10: [0.200, 0.250, 0.06552], 11: [0.182, 0.200, 0.05992], 12: [0.167, 0.200, 0.05566], 13: [0.154, 0.167, 0.05180], 14: [0.143, 0.167, 0.04854], 15: [0.133, 0.143, 0.04565], 16: [0.125, 0.143, 0.04294], 17: [0.118, 0.125, 0.04038], 18: [0.111, 0.112, 0.03884], 19: [0.105, 0.112, 0.03693], 20: [0.100, 0.112, 0.03486], 21: [0.095, 0.100, 0.03335], 22: [0.091, 0.100, 0.03182], 23: [0.087, 0.091, 0.03052], 24: [0.083, 0.084, 0.02969], 25: [0.080, 0.084, 0.02841], 26: [0.077, 0.084, 0.02716], 27: [0.074, 0.077, 0.02624], 28: [0.071, 0.072, 0.02568], 29: [0.069, 0.072, 0.02463], 30: [0.067, 0.072, 0.02366], 31: [0.065, 0.067, 0.02286], 32: [0.063, 0.067, 0.02216], 33: [0.061, 0.063, 0.02161], 34: [0.059, 0.063, 0.02097], 35: [0.057, 0.059, 0.02051], 36: [0.056, 0.059, 0.01974], 37: [0.054, 0.056, 0.01950], 38: [0.053, 0.056, 0.01882], 39: [0.051, 0.053, 0.01860], 40: [0.050, 0.053, 0.01791], 41: [0.049, 0.050, 0.01741], 42: [0.048, 0.050, 0.01694], 43: [0.047, 0.048, 0.01664], 44: [0.045, 0.046, 0.01664], 45: [0.044, 0.046, 0.01634], 46: [0.043, 0.044, 0.01601], 47: [0.043, 0.044, 0.01532], 48: [0.042, 0.044, 0.01499], 49: [0.041, 0.042, 0.01475], 50: [0.040, 0.042, 0.01440], 51: [0.039, 0.040, 0.01422], 52: [0.038, 0.039, 0.01422], 53: [0.038, 0.039, 0.01370], 54: [0.037, 0.038, 0.01370], 55: [0.036, 0.038, 0.01337], 56: [0.036, 0.038, 0.01288], 57: [0.035, 0.036, 0.01281], 58: [0.034, 0.035, 0.01281], 59: [0.034, 0.035, 0.01240], 60: [0.033, 0.034, 0.01240], 61: [0.033, 0.034, 0.01201], 62: [0.032, 0.033, 0.01201], 63: [0.032, 0.033, 0.01165], 64: [0.031, 0.032, 0.01165], 65: [0.031, 0.032, 0.01130], 66: [0.030, 0.031, 0.01130], 67: [0.030, 0.031, 0.01097], 68: [0.029, 0.030, 0.01097], 69: [0.029, 0.030, 0.01065], 70: [0.029, 0.030, 0.01034], 71: [0.028, 0.029, 0.01034], 72: [0.028, 0.029, 0.01006], 73: [0.027, 0.027, 0.01063], 74: [0.027, 0.027, 0.01035], 75: [0.027, 0.027, 0.01007], 76: [0.026, 0.027, 0.00980], 77: [0.026, 0.027, 0.00954], 78: [0.026, 0.027, 0.00929], 79: [0.025, 0.026, 0.00929], 80: [0.025, 0.026, 0.00907], 81: [0.025, 0.026, 0.00884], 82: [0.024, 0.024, 0.00929], 83: [0.024, 0.024, 0.00907], 84: [0.024, 0.024, 0.00885], 85: [0.024, 0.024, 0.00864], 86: [0.023, 0.023, 0.00885], 87: [0.023, 0.023, 0.00864], 88: [0.023, 0.023, 0.00844], 89: [0.022, 0.022, 0.00863], 90: [0.022, 0.022, 0.00844], 91: [0.022, 0.022, 0.00825], 92: [0.022, 0.022, 0.00807], 93: [0.022, 0.022, 0.00790], 94: [0.021, 0.021, 0.00807], 95: [0.021, 0.021, 0.00790], 96: [0.021, 0.021, 0.00773], 97: [0.021, 0.021, 0.00757], 98: [0.020, 0.020, 0.00773], 99: [0.020, 0.020, 0.00757], 100: [0.020, 0.020, 0.00742] },
};

/* =========================================================================
 * 日付ユーティリティ (タイムゾーンの影響を避けるため {y,m,d} オブジェクトで扱う)
 * ========================================================================= */

function makeDate(y, m, d) { return { y: y, m: m, d: d }; }

function cmpDate(a, b) {
    if (a.y !== b.y) return a.y - b.y;
    if (a.m !== b.m) return a.m - b.m;
    return a.d - b.d;
}

function daysInMonth(y, m) {
    return [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28,
            31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

function addMonthsClamp(dt, k) {
    var total = (dt.y * 12 + (dt.m - 1)) + k;
    var y = Math.floor(total / 12);
    var m = (total % 12 + 12) % 12 + 1;
    var d = Math.min(dt.d, daysInMonth(y, m));
    return makeDate(y, m, d);
}

function addYearsClamp(dt, k) { return addMonthsClamp(dt, k * 12); }

function prevDay(dt) {
    if (dt.d > 1) return makeDate(dt.y, dt.m, dt.d - 1);
    if (dt.m > 1) return makeDate(dt.y, dt.m - 1, daysInMonth(dt.y, dt.m - 1));
    return makeDate(dt.y - 1, 12, 31);
}

/** 期間の月数(暦に従い計算し1月未満の端数は切上げ)。start・end とも期間に含む。 */
function monthsSpan(start, end) {
    if (cmpDate(start, end) > 0) return 0;
    var diff = (end.y * 12 + end.m) - (start.y * 12 + start.m);
    return diff + (end.d >= start.d ? 1 : 0);
}

function fmtDate(dt) {
    if (!dt) return '';
    var mm = (dt.m < 10 ? '0' : '') + dt.m;
    var dd = (dt.d < 10 ? '0' : '') + dt.d;
    return dt.y + '/' + mm + '/' + dd;
}

var ERA_BASE = { '昭和': 1925, 'S': 1925, '平成': 1988, 'H': 1988, '令和': 2018, 'R': 2018 };

function toHalfWidth(s) {
    return String(s).replace(/[０-９．／－ー]/g, function (c) {
        var map = { '．': '.', '／': '/', '－': '-', 'ー': '-' };
        if (map[c]) return map[c];
        return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
    });
}

/** "2025/4/1" "2025-04-01" "2025.4.1" "20250401" "令和7年4月1日" "R7.4.1" などを解釈 */
function parseDateFlexible(raw) {
    if (raw === null || raw === undefined) return null;
    var s = toHalfWidth(raw).trim();
    if (!s) return null;
    var m = s.match(/^(\d{4})[\/\-\.年](\d{1,2})[\/\-\.月](\d{1,2})日?$/);
    if (!m) {
        var e = s.match(/^(令和|平成|昭和|[RHS])\s*(\d{1,2}|元)[\/\-\.年](\d{1,2})[\/\-\.月](\d{1,2})日?$/i);
        if (e) {
            var base = ERA_BASE[e[1].toUpperCase ? e[1].toUpperCase() : e[1]] || ERA_BASE[e[1]];
            var ey = e[2] === '元' ? 1 : parseInt(e[2], 10);
            m = [null, String(base + ey), e[3], e[4]];
        } else {
            var n8 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
            if (n8) m = n8; else return null;
        }
    }
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return makeDate(y, mo, d);
}

function parseNumberFlexible(raw) {
    if (raw === null || raw === undefined) return null;
    var s = toHalfWidth(raw).replace(/[,，、¥￥\s円]/g, '').trim();
    if (s === '' || s === '-') return null;
    var v = Number(s);
    return isFinite(v) ? v : null;
}

/* =========================================================================
 * 計算エンジン
 * ========================================================================= */

var DATE_H19_0401 = makeDate(2007, 4, 1);   // 新償却方法(定額法・定率法)の適用開始
var DATE_H24_0401 = makeDate(2012, 4, 1);   // 200%定率法の適用開始
var DATE_H10_0401 = makeDate(1998, 4, 1);   // 建物は定額法(旧定額法)のみ
var DATE_H28_0401 = makeDate(2016, 4, 1);   // 建物附属設備・構築物は定額法のみ

var METHOD_LABELS = {
    teigaku: '定額法',
    kyu_teigaku: '旧定額法',
    teiritsu200: '定率法(200%)',
    teiritsu250: '定率法(250%)',
    kyu_teiritsu: '旧定率法'
};

/** CSVの償却方法表記と取得日から、適用すべき償却方法の区分を決める */
function resolveMethod(methodStr, acqDate) {
    var s = String(methodStr || '').replace(/\s/g, '');
    var warnings = [];
    var isOldDate = acqDate ? cmpDate(acqDate, DATE_H19_0401) < 0 : false;
    var is250 = acqDate ? (cmpDate(acqDate, DATE_H19_0401) >= 0 && cmpDate(acqDate, DATE_H24_0401) < 0) : false;

    var base = null; // 'straight' | 'declining'
    var explicit = null;
    if (/^200[%％]?定率/.test(s)) { base = 'declining'; explicit = 'teiritsu200'; }
    else if (/^250[%％]?定率/.test(s)) { base = 'declining'; explicit = 'teiritsu250'; }
    else if (/旧定額/.test(s)) { base = 'straight'; explicit = 'kyu_teigaku'; }
    else if (/旧定率/.test(s)) { base = 'declining'; explicit = 'kyu_teiritsu'; }
    else if (/定額/.test(s)) { base = 'straight'; }
    else if (/定率/.test(s)) { base = 'declining'; }
    else return { method: null, warnings: ['償却方法「' + methodStr + '」を認識できません(定額法/定率法/旧定額法/旧定率法)'] };

    var method;
    if (base === 'straight') {
        method = isOldDate ? 'kyu_teigaku' : 'teigaku';
        if (explicit === 'kyu_teigaku' && !isOldDate) warnings.push('取得日がH19.4.1以後のため旧定額法ではなく定額法として計算');
        if (!explicit && isOldDate) warnings.push('取得日がH19.3.31以前のため旧定額法として計算');
    } else {
        if (isOldDate) {
            method = 'kyu_teiritsu';
            if (explicit && explicit !== 'kyu_teiritsu') warnings.push('取得日がH19.3.31以前のため旧定率法として計算');
            else if (!explicit) warnings.push('取得日がH19.3.31以前のため旧定率法として計算');
        } else if (is250) {
            method = explicit === 'teiritsu200' ? 'teiritsu200' : 'teiritsu250';
            if (explicit === 'kyu_teiritsu') warnings.push('取得日がH19.4.1以後のため250%定率法として計算');
            if (!explicit) warnings.push('取得日がH19.4.1〜H24.3.31のため250%定率法を適用(改正時に200%へ変更の届出をしている場合は「200%定率法」と指定)');
        } else {
            method = 'teiritsu200';
            if (explicit === 'teiritsu250') warnings.push('取得日がH24.4.1以後のため200%定率法として計算');
            if (explicit === 'kyu_teiritsu') warnings.push('取得日がH19.4.1以後のため200%定率法として計算');
        }
    }
    return { method: method, warnings: warnings };
}

/** 償却率等の取得。定率法系は {rate, revised, guarantee}、定額法系は {rate} */
function getRateInfo(method, life) {
    var n = Math.round(life);
    if (!(n >= 2 && n <= 100)) return null;
    var R = DEPRECIATION_RATES;
    switch (method) {
        case 'teigaku': return R.straight[n] !== undefined ? { rate: R.straight[n] } : null;
        case 'kyu_teigaku': return R.oldStraight[n] !== undefined ? { rate: R.oldStraight[n] } : null;
        case 'kyu_teiritsu': return R.oldDeclining[n] !== undefined ? { rate: R.oldDeclining[n] } : null;
        case 'teiritsu250': {
            var a = R.declining250[n];
            return a ? { rate: a[0], revised: a[1], guarantee: a[2] } : null;
        }
        case 'teiritsu200': {
            var b = R.declining200[n];
            return b ? { rate: b[0], revised: b[1], guarantee: b[2] } : null;
        }
    }
    return null;
}

/** 償却率(小数5桁以内)との乗算を10進で正確に行う(浮動小数点誤差対策) */
function mul5(a, b) { return Math.round(a * b * 1e5) / 1e5; }
function floorYen(v) { return Math.floor(v + 1e-7); }

/**
 * 1事業年度分の償却限度額を計算する。
 * state: { nbv, phase('normal'|'revised'|'five'), revisedBase, fiveMonthsUsed }
 * 戻り値: { limit, note, ...次年度用state }
 */
function yearLimit(state, months, method, rateInfo, cost) {
    var nbv = state.nbv;
    var phase = state.phase;
    var revisedBase = state.revisedBase;
    var fiveMonthsUsed = state.fiveMonthsUsed;
    var limit = 0;
    var note = '';
    var isOld = method === 'kyu_teigaku' || method === 'kyu_teiritsu';
    var fivePct = Math.floor(cost * 0.05);

    if (nbv <= 1) {
        return { limit: 0, note: '償却済(備忘価額1円)', phase: phase, revisedBase: revisedBase, fiveMonthsUsed: fiveMonthsUsed };
    }

    if (isOld && phase === 'normal' && nbv <= fivePct) {
        phase = 'five'; // 前期までに取得価額の95%に到達 → 翌年度から5年均等償却
    }

    if (phase === 'five') {
        // 残存5%相当額から備忘価額1円までを60ヶ月で均等償却 (H19年度改正)
        var annualBase = fivePct - 1;
        limit = floorYen(annualBase * months / 60);
        fiveMonthsUsed += months;
        if (fiveMonthsUsed >= 60) limit = nbv - 1; // 最終年度は端数調整して1円を残す
        limit = Math.max(0, Math.min(limit, nbv - 1));
        note = '5年均等償却';
    } else if (method === 'teigaku') {
        limit = floorYen(mul5(cost, rateInfo.rate) * months / 12);
        if (nbv - limit < 1) { limit = nbv - 1; note = '備忘価額1円到達'; }
    } else if (method === 'kyu_teigaku') {
        limit = floorYen(mul5(mul5(cost, 0.9), rateInfo.rate) * months / 12);
        if (nbv - limit < fivePct) { limit = nbv - fivePct; note = '取得価額の95%到達'; }
    } else if (method === 'kyu_teiritsu') {
        limit = floorYen(mul5(nbv, rateInfo.rate) * months / 12);
        if (nbv - limit < fivePct) { limit = nbv - fivePct; note = '取得価額の95%到達'; }
    } else { // teiritsu250 / teiritsu200
        if (phase === 'revised') {
            limit = floorYen(mul5(revisedBase, rateInfo.revised) * months / 12);
            note = '改定償却率適用';
        } else {
            var adjusted = mul5(nbv, rateInfo.rate);               // 調整前償却額(年額)
            var guaranteeAmt = rateInfo.guarantee !== null && rateInfo.guarantee !== undefined
                ? mul5(cost, rateInfo.guarantee) : null;           // 償却保証額(年額)
            if (guaranteeAmt !== null && adjusted < guaranteeAmt) {
                phase = 'revised';
                revisedBase = nbv;                                 // 改定取得価額
                limit = floorYen(mul5(revisedBase, rateInfo.revised) * months / 12);
                note = '改定償却率適用開始';
            } else {
                limit = floorYen(adjusted * months / 12);
            }
        }
        if (nbv - limit < 1) { limit = nbv - 1; note = (note ? note + '・' : '') + '備忘価額1円到達'; }
    }
    limit = Math.max(0, limit);
    return { limit: limit, note: note, phase: phase, revisedBase: revisedBase, fiveMonthsUsed: fiveMonthsUsed };
}

/** 供用開始年度から当期までの事業年度リストを作る(過去の事業年度はすべて12ヶ月と仮定) */
function buildFiscalYears(fyStart, fyEnd, serviceDate) {
    if (cmpDate(serviceDate, fyEnd) > 0) return null; // 当期末時点で未供用
    var list = [];
    for (var k = 0; k <= 1250; k++) {
        var start = addYearsClamp(fyStart, -k);
        var end = k === 0 ? fyEnd : prevDay(addYearsClamp(fyStart, -k + 1));
        list.push({ start: start, end: end });
        if (cmpDate(start, serviceDate) <= 0) break;
    }
    list.reverse();
    if (cmpDate(list[0].start, serviceDate) > 0) return null; // 安全弁(100年超)
    return list.map(function (fy, i) {
        var from = i === 0 ? serviceDate : fy.start;
        return { start: fy.start, end: fy.end, months: Math.min(12, monthsSpan(from, fy.end)) };
    });
}

/**
 * 1資産の検証。
 * asset: { name, kind, methodStr, life, cost, acqDate, serviceDate,
 *          bookStart, depCurrent, bookEnd }  (bookStart以下はnull可)
 * settings: { fyStart, fyEnd, tolerance }
 */
function verifyAsset(asset, settings) {
    var warnings = [];
    var r = { asset: asset, warnings: warnings, errors: [] };

    // --- 入力チェック ---
    if (!asset.cost || asset.cost <= 0) r.errors.push('取得価額が不正です');
    if (!asset.acqDate) r.errors.push('取得日を解釈できません');
    if (!asset.serviceDate) r.errors.push('事業供用日を解釈できません');
    if (!(asset.life >= 2 && asset.life <= 100)) r.errors.push('耐用年数は2〜100年で指定してください');
    if (r.errors.length) { r.status = 'error'; return r; }

    if (cmpDate(asset.serviceDate, asset.acqDate) < 0) {
        warnings.push('事業供用日が取得日より前になっています');
    }

    var mres = resolveMethod(asset.methodStr, asset.acqDate);
    if (!mres.method) { r.errors = mres.warnings; r.status = 'error'; return r; }
    Array.prototype.push.apply(warnings, mres.warnings);
    var method = mres.method;
    r.method = method;
    r.methodLabel = METHOD_LABELS[method];

    // 資産の種類と償却方法の整合チェック
    var kind = String(asset.kind || '');
    var isDeclining = method === 'teiritsu200' || method === 'teiritsu250' || method === 'kyu_teiritsu';
    if (isDeclining) {
        if (/附属設備|付属設備|構築物/.test(kind) && cmpDate(asset.acqDate, DATE_H28_0401) >= 0) {
            warnings.push('H28.4.1以後取得の建物附属設備・構築物は定額法のみ選定可能です(要確認)');
        } else if (/建物/.test(kind) && !/附属|付属/.test(kind) && cmpDate(asset.acqDate, DATE_H10_0401) >= 0) {
            warnings.push('H10.4.1以後取得の建物は定額法(旧定額法)のみ選定可能です(要確認)');
        }
        if (/ソフトウェア|ソフトウエア|無形|特許|商標|意匠|営業権/.test(kind)) {
            warnings.push('無形固定資産は定額法のみ選定可能です(要確認)');
        }
    }

    var rateInfo = getRateInfo(method, asset.life);
    if (!rateInfo) { r.errors.push('耐用年数' + asset.life + '年の償却率を取得できません'); r.status = 'error'; return r; }
    r.rateInfo = rateInfo;

    var fys = buildFiscalYears(settings.fyStart, settings.fyEnd, asset.serviceDate);
    if (!fys) {
        r.status = 'not_in_service';
        warnings.push('事業供用日が当期末より後のため検証対象外です');
        return r;
    }

    // --- 理論スケジュール(毎期限度額いっぱい償却した場合) ---
    var state = { nbv: asset.cost, phase: 'normal', revisedBase: null, fiveMonthsUsed: 0 };
    var schedule = [];
    var stateAtCurrentStart = null;
    for (var i = 0; i < fys.length; i++) {
        var isCurrent = i === fys.length - 1;
        if (isCurrent) stateAtCurrentStart = { nbv: state.nbv, phase: state.phase, revisedBase: state.revisedBase, fiveMonthsUsed: state.fiveMonthsUsed };
        var y = yearLimit(state, fys[i].months, method, rateInfo, asset.cost);
        schedule.push({
            start: fys[i].start, end: fys[i].end, months: fys[i].months,
            nbvStart: state.nbv, limit: y.limit, nbvEnd: state.nbv - y.limit, note: y.note
        });
        state = { nbv: state.nbv - y.limit, phase: y.phase, revisedBase: y.revisedBase, fiveMonthsUsed: y.fiveMonthsUsed };
    }
    r.schedule = schedule;
    var cur = schedule[schedule.length - 1];
    r.theoryNbvStart = cur.nbvStart;
    r.theoryNbvEnd = cur.nbvEnd;
    r.currentLimitTheory = cur.limit;
    r.elapsedMonths = schedule.reduce(function (s, row) { return s + row.months; }, 0);

    var tol = settings.tolerance != null ? settings.tolerance : 100;

    // --- 当期償却限度額: 会社の期首帳簿価額が理論値と乖離している場合は会社簿価を基礎に再計算 ---
    var bookStart = asset.bookStart;
    var currentLimit = cur.limit;
    var baseUsed = 'theory';
    if (bookStart != null && Math.abs(bookStart - cur.nbvStart) > tol) {
        baseUsed = 'book';
        var st2 = { nbv: bookStart, phase: 'normal', revisedBase: null, fiveMonthsUsed: 0 };
        if (method === 'kyu_teigaku' || method === 'kyu_teiritsu') {
            // 会社簿価が既に5%相当額以下なら均等償却フェーズとみなす
            if (bookStart <= Math.floor(asset.cost * 0.05)) st2.phase = 'five';
        }
        var y2 = yearLimit(st2, cur.months, method, rateInfo, asset.cost);
        currentLimit = y2.limit;
        warnings.push('期首帳簿価額が理論値(' + fmtNum(cur.nbvStart) + '円)と乖離しているため、当期限度額は期首帳簿価額を基礎に計算');
    }
    r.currentLimit = currentLimit;
    r.baseUsed = baseUsed;

    // --- 実績との突合 ---
    var depActual = asset.depCurrent;
    var bookEnd = asset.bookEnd;
    if (depActual == null && bookStart != null && bookEnd != null) depActual = bookStart - bookEnd;
    if (bookEnd == null && bookStart != null && depActual != null) bookEnd = bookStart - depActual;
    if (asset.bookStart != null && asset.depCurrent != null && asset.bookEnd != null) {
        if (Math.abs(asset.bookStart - asset.depCurrent - asset.bookEnd) > 1) {
            warnings.push('期首帳簿価額−当期償却額≠期末帳簿価額 (入力値の不整合)');
        }
    }
    r.depActual = depActual;
    r.bookEndActual = bookEnd;

    r.shortfallCurrent = null;
    r.excessCurrent = null;
    r.shortfallCumulative = null;
    r.excessCumulative = null;

    if (depActual != null) {
        var diff = currentLimit - depActual;
        if (diff > tol) r.shortfallCurrent = diff;
        else if (diff < -tol) r.excessCurrent = -diff;
    }
    if (bookEnd != null) {
        var cdiff = bookEnd - r.theoryNbvEnd;
        if (cdiff > tol) r.shortfallCumulative = cdiff;
        else if (cdiff < -tol) r.excessCumulative = -cdiff;
    }

    if (depActual == null && bookEnd == null) {
        r.status = 'no_actual';
    } else if (r.shortfallCurrent || r.shortfallCumulative) {
        r.status = r.excessCurrent || r.excessCumulative ? 'mixed' : 'shortfall';
    } else if (r.excessCurrent || r.excessCumulative) {
        r.status = 'excess';
    } else {
        r.status = 'ok';
    }
    return r;
}

function fmtNum(v) {
    if (v === null || v === undefined || isNaN(v)) return '';
    return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/* =========================================================================
 * CSV 取込
 * ========================================================================= */

function parseCSV(text) {
    var rows = [];
    var row = [];
    var field = '';
    var inQuote = false;
    for (var i = 0; i < text.length; i++) {
        var c = text[i];
        if (inQuote) {
            if (c === '"') {
                if (text[i + 1] === '"') { field += '"'; i++; }
                else inQuote = false;
            } else field += c;
        } else if (c === '"') {
            inQuote = true;
        } else if (c === ',') {
            row.push(field); field = '';
        } else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field); field = '';
            rows.push(row); row = [];
        } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r2) { return r2.some(function (c2) { return String(c2).trim() !== ''; }); });
}

var COLUMN_SYNONYMS = {
    name: ['資産名称', '資産名', '名称', '品名', '資産'],
    kind: ['資産の種類', '資産種類', '種類', '資産区分', '勘定科目', '科目'],
    methodStr: ['償却方法', '償却方式', '償却区分'],
    life: ['耐用年数', '耐用年数(年)', '耐用'],
    cost: ['取得価額', '取得価格', '取得原価', '取得金額'],
    acqDate: ['取得日', '取得年月日', '取得年月'],
    serviceDate: ['事業供用日', '事業共用日', '供用日', '共用日', '供用開始日', '事業供用年月日', '事業の用に供した日'],
    bookStart: ['期首帳簿価額', '期首簿価', '期首帳簿価格'],
    depCurrent: ['当期償却額', '当期償却費', '償却実施額', '当期償却実施額', '当期償却'],
    bookEnd: ['期末帳簿価額', '期末簿価', '帳簿価額', '期末帳簿価格']
};

/** ヘッダ行から列マッピングを作る。必須列が欠けていれば missing に列挙 */
function mapColumns(headerRow) {
    var map = {};
    var normalized = headerRow.map(function (h) {
        return String(h).replace(/[\s　"（(].*$/, '').replace(/[\s　]/g, '').replace(/^﻿/, '');
    });
    Object.keys(COLUMN_SYNONYMS).forEach(function (key) {
        var syns = COLUMN_SYNONYMS[key];
        for (var s = 0; s < syns.length; s++) {
            var idx = normalized.indexOf(syns[s]);
            if (idx >= 0) { map[key] = idx; return; }
        }
    });
    var required = ['methodStr', 'life', 'cost', 'acqDate', 'serviceDate'];
    var missing = required.filter(function (k) { return map[k] === undefined; });
    return { map: map, missing: missing, headers: normalized };
}

/** CSVテキスト → 資産配列 */
function assetsFromCSV(text) {
    var rows = parseCSV(text);
    if (rows.length < 2) return { error: 'データ行がありません(1行目にヘッダ、2行目以降にデータ)' };
    var cm = mapColumns(rows[0]);
    if (cm.missing.length) {
        var names = { methodStr: '償却方法', life: '耐用年数', cost: '取得価額', acqDate: '取得日', serviceDate: '事業供用日' };
        return { error: '必須列が見つかりません: ' + cm.missing.map(function (k) { return names[k]; }).join('、') + '  (検出した列: ' + cm.headers.join(' / ') + ')' };
    }
    var assets = [];
    var rowErrors = [];
    for (var i = 1; i < rows.length; i++) {
        var get = function (key) {
            var idx = cm.map[key];
            return idx === undefined ? null : (rows[i][idx] !== undefined ? rows[i][idx] : null);
        };
        var asset = {
            name: get('name') || ('資産' + i),
            kind: get('kind') || '',
            methodStr: get('methodStr'),
            life: parseNumberFlexible(get('life')),
            cost: parseNumberFlexible(get('cost')),
            acqDate: parseDateFlexible(get('acqDate')),
            serviceDate: parseDateFlexible(get('serviceDate')),
            bookStart: parseNumberFlexible(get('bookStart')),
            depCurrent: parseNumberFlexible(get('depCurrent')),
            bookEnd: parseNumberFlexible(get('bookEnd'))
        };
        assets.push(asset);
    }
    return { assets: assets, rowErrors: rowErrors };
}

/* =========================================================================
 * UI (ブラウザ実行時のみ)
 * ========================================================================= */

if (typeof document !== 'undefined') { (function () {
    'use strict';

    var assets = [];
    var results = [];

    /* ---------- ナビゲーション ---------- */
    window.showStep = function (n) {
        document.querySelectorAll('.step').forEach(function (s) { s.classList.remove('active'); });
        document.querySelectorAll('.nav-item[data-step]').forEach(function (s) { s.classList.remove('active'); });
        var sec = document.getElementById('step-' + n);
        if (sec) sec.classList.add('active');
        var nav = document.querySelector('.nav-item[data-step="' + n + '"]');
        if (nav) nav.classList.add('active');
        if (n === 2) renderAssetTable();
        if (n === 3) runVerification();
    };

    /* ---------- 事業年度の初期値 (直近に終了した年度を推定) ---------- */
    function initFiscalYear() {
        var now = new Date();
        var y = now.getFullYear();
        var end = new Date(y, 2, 31);            // 直近の3/31
        if (now < end) end = new Date(y - 1, 2, 31);
        var start = new Date(end.getFullYear() - 1, 3, 1);
        document.getElementById('fyStart').value = toISO(start);
        document.getElementById('fyEnd').value = toISO(end);
    }
    function toISO(d) {
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    function getSettings() {
        var s = document.getElementById('fyStart').value;
        var e = document.getElementById('fyEnd').value;
        var tol = parseInt(document.getElementById('tolerance').value, 10);
        if (!s || !e) return null;
        var sp = s.split('-').map(Number), ep = e.split('-').map(Number);
        return {
            fyStart: makeDate(sp[0], sp[1], sp[2]),
            fyEnd: makeDate(ep[0], ep[1], ep[2]),
            tolerance: tol
        };
    }

    /* ---------- CSV 取込 ---------- */
    var dropZone = document.getElementById('dropZone');
    var fileInput = document.getElementById('fileInput');
    dropZone.addEventListener('click', function () { fileInput.click(); });
    dropZone.addEventListener('dragover', function (e) { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', function () { dropZone.classList.remove('dragover'); });
    dropZone.addEventListener('drop', function (e) {
        e.preventDefault(); dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) loadFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', function (e) {
        if (e.target.files.length) loadFile(e.target.files[0]);
        fileInput.value = '';
    });

    function loadFile(file) {
        var reader = new FileReader();
        reader.onload = function () {
            var buf = reader.result;
            var text;
            try {
                text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
            } catch (_) {
                try { text = new TextDecoder('shift_jis').decode(buf); }
                catch (_e) { text = new TextDecoder('utf-8').decode(buf); }
            }
            importCSVText(text, file.name);
        };
        reader.readAsArrayBuffer(file);
    }

    function importCSVText(text, label) {
        var res = assetsFromCSV(text.replace(/^﻿/, ''));
        var box = document.getElementById('importStatus');
        if (res.error) {
            box.className = 'import-status err';
            box.textContent = '取込エラー: ' + res.error;
            return;
        }
        assets = assets.concat(res.assets);
        box.className = 'import-status ok';
        box.textContent = (label ? label + ' から ' : '') + res.assets.length + '件の資産を取り込みました(合計' + assets.length + '件)。「2. 資産一覧」で内容を確認してください。';
        renderAssetTable();
    }

    window.importPasted = function () {
        var t = document.getElementById('pasteArea').value;
        if (t.trim()) importCSVText(t, '貼り付けデータ');
    };

    window.downloadTemplate = function () {
        var header = '資産名称,資産の種類,償却方法,耐用年数,取得価額,取得日,事業供用日,期首帳簿価額,当期償却額,期末帳簿価額\n';
        var sample = '本社建物,建物,定額法,38,60000000,2016/10/21,2016/11/1,46365000,1620000,44745000\n' +
                     'NC旋盤1号機,機械装置,定率法,10,10000000,2020/7/1,2020/7/10,3481600,500000,2981600\n';
        downloadText('shokyaku_template.csv', '﻿' + header + sample);
    };

    function downloadText(filename, text) {
        var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    }

    /* ---------- 資産一覧 ---------- */
    function renderAssetTable() {
        var tbody = document.getElementById('assetTbody');
        var empty = document.getElementById('assetEmpty');
        tbody.innerHTML = '';
        empty.style.display = assets.length ? 'none' : 'block';
        document.getElementById('assetCount').textContent = assets.length;
        assets.forEach(function (a, i) {
            var tr = document.createElement('tr');
            tr.innerHTML =
                '<td>' + (i + 1) + '</td>' +
                '<td>' + esc(a.name) + '</td>' +
                '<td>' + esc(a.kind) + '</td>' +
                '<td>' + esc(a.methodStr || '') + '</td>' +
                '<td class="num">' + (a.life != null ? a.life : '<span class="cell-err">?</span>') + '</td>' +
                '<td class="num">' + (a.cost != null ? fmtNum(a.cost) : '<span class="cell-err">?</span>') + '</td>' +
                '<td>' + (a.acqDate ? fmtDate(a.acqDate) : '<span class="cell-err">解釈不可</span>') + '</td>' +
                '<td>' + (a.serviceDate ? fmtDate(a.serviceDate) : '<span class="cell-err">解釈不可</span>') + '</td>' +
                '<td class="num">' + fmtNum(a.bookStart) + '</td>' +
                '<td class="num">' + fmtNum(a.depCurrent) + '</td>' +
                '<td class="num">' + fmtNum(a.bookEnd) + '</td>' +
                '<td><button class="btn-mini" onclick="removeAsset(' + i + ')">削除</button></td>';
            tbody.appendChild(tr);
        });
    }

    window.removeAsset = function (i) {
        assets.splice(i, 1);
        renderAssetTable();
    };
    window.clearAssets = function () {
        if (!assets.length || confirm('取り込んだ資産をすべて削除します。よろしいですか？')) {
            assets = [];
            renderAssetTable();
            document.getElementById('importStatus').textContent = '';
            document.getElementById('importStatus').className = 'import-status';
        }
    };

    window.addManualAsset = function () {
        var g = function (id) { return document.getElementById(id).value; };
        var asset = {
            name: g('mName') || ('資産' + (assets.length + 1)),
            kind: g('mKind'),
            methodStr: g('mMethod'),
            life: parseNumberFlexible(g('mLife')),
            cost: parseNumberFlexible(g('mCost')),
            acqDate: parseDateFlexible(g('mAcq')),
            serviceDate: parseDateFlexible(g('mService')),
            bookStart: parseNumberFlexible(g('mBookStart')),
            depCurrent: parseNumberFlexible(g('mDep')),
            bookEnd: parseNumberFlexible(g('mBookEnd'))
        };
        if (asset.life == null || asset.cost == null || !asset.acqDate || !asset.serviceDate) {
            alert('耐用年数・取得価額・取得日・事業供用日は必須です。');
            return;
        }
        assets.push(asset);
        ['mName', 'mLife', 'mCost', 'mAcq', 'mService', 'mBookStart', 'mDep', 'mBookEnd'].forEach(function (id) {
            document.getElementById(id).value = '';
        });
        renderAssetTable();
    };

    /* ---------- 検証 ---------- */
    var STATUS_META = {
        ok:            { label: '適正',        cls: 'badge-ok' },
        shortfall:     { label: '償却不足',    cls: 'badge-short' },
        excess:        { label: '償却超過',    cls: 'badge-excess' },
        mixed:         { label: '不足・超過',  cls: 'badge-short' },
        no_actual:     { label: '実績未入力',  cls: 'badge-na' },
        not_in_service:{ label: '対象外',      cls: 'badge-na' },
        error:         { label: 'エラー',      cls: 'badge-err' }
    };

    function runVerification() {
        var settings = getSettings();
        var warnBox = document.getElementById('resultWarn');
        if (!settings) {
            warnBox.style.display = 'block';
            warnBox.textContent = '「1. 設定・CSV取込」で当期事業年度(開始日・終了日)を入力してください。';
            return;
        }
        warnBox.style.display = 'none';
        if (cmpDate(settings.fyStart, settings.fyEnd) >= 0) {
            warnBox.style.display = 'block';
            warnBox.textContent = '事業年度の開始日は終了日より前にしてください。';
            return;
        }
        results = assets.map(function (a) { return verifyAsset(a, settings); });
        renderSummary();
        renderResults(settings);
    }
    window.rerunVerification = runVerification;

    function renderSummary() {
        var count = { total: results.length, ok: 0, shortfall: 0, excess: 0, na: 0, error: 0 };
        var sumShortCur = 0, sumShortCum = 0, sumExcess = 0;
        results.forEach(function (r2) {
            if (r2.status === 'ok') count.ok++;
            else if (r2.status === 'shortfall' || r2.status === 'mixed') count.shortfall++;
            else if (r2.status === 'excess') count.excess++;
            else if (r2.status === 'error') count.error++;
            else count.na++;
            if (r2.status === 'mixed' || r2.status === 'excess') { /* counted above */ }
            sumShortCur += r2.shortfallCurrent || 0;
            sumShortCum += r2.shortfallCumulative || 0;
            sumExcess += (r2.excessCurrent || 0);
        });
        document.getElementById('sumTotal').textContent = count.total;
        document.getElementById('sumOk').textContent = count.ok;
        document.getElementById('sumShort').textContent = count.shortfall;
        document.getElementById('sumExcess').textContent = count.excess;
        document.getElementById('sumNa').textContent = count.na + count.error;
        document.getElementById('sumShortCur').textContent = fmtNum(sumShortCur) + ' 円';
        document.getElementById('sumShortCum').textContent = fmtNum(sumShortCum) + ' 円';
        document.getElementById('sumExcessAmt').textContent = fmtNum(sumExcess) + ' 円';
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function renderResults(settings) {
        var tbody = document.getElementById('resultTbody');
        tbody.innerHTML = '';
        document.getElementById('fyLabel').textContent =
            '当期事業年度: ' + fmtDate(settings.fyStart) + ' 〜 ' + fmtDate(settings.fyEnd) +
            ' / 判定許容差: ' + fmtNum(settings.tolerance) + '円';
        results.forEach(function (r2, i) {
            var meta = STATUS_META[r2.status] || STATUS_META.error;
            var tr = document.createElement('tr');
            tr.className = 'result-row';
            var warnHtml = '';
            var allWarn = (r2.errors && r2.errors.length ? r2.errors : []).concat(r2.warnings || []);
            if (allWarn.length) {
                warnHtml = '<div class="row-warnings">' + allWarn.map(function (w) { return '⚠ ' + esc(w); }).join('<br>') + '</div>';
            }
            tr.innerHTML =
                '<td>' + (i + 1) + '</td>' +
                '<td class="cell-name">' + esc(r2.asset.name) + warnHtml + '</td>' +
                '<td>' + esc(r2.methodLabel || '') + '</td>' +
                '<td class="num">' + (r2.asset.life || '') + '</td>' +
                '<td class="num">' + fmtNum(r2.asset.cost) + '</td>' +
                '<td>' + fmtDate(r2.asset.serviceDate) + '</td>' +
                '<td class="num">' + fmtNum(r2.currentLimit) + '</td>' +
                '<td class="num">' + fmtNum(r2.depActual) + '</td>' +
                '<td class="num cell-short">' + fmtNum(r2.shortfallCurrent) + '</td>' +
                '<td class="num cell-excess">' + fmtNum(r2.excessCurrent) + '</td>' +
                '<td class="num">' + fmtNum(r2.theoryNbvEnd) + '</td>' +
                '<td class="num">' + fmtNum(r2.bookEndActual) + '</td>' +
                '<td class="num cell-short">' + fmtNum(r2.shortfallCumulative) + '</td>' +
                '<td><span class="badge ' + meta.cls + '">' + meta.label + '</span></td>' +
                '<td>' + (r2.schedule ? '<button class="btn-mini" onclick="toggleSchedule(' + i + ')">明細</button>' : '') + '</td>';
            tbody.appendChild(tr);

            if (r2.schedule) {
                var trD = document.createElement('tr');
                trD.className = 'schedule-row';
                trD.id = 'sched-' + i;
                trD.style.display = 'none';
                var rows = r2.schedule.map(function (s2) {
                    return '<tr><td>' + fmtDate(s2.start) + ' 〜 ' + fmtDate(s2.end) + '</td>' +
                        '<td class="num">' + s2.months + '</td>' +
                        '<td class="num">' + fmtNum(s2.nbvStart) + '</td>' +
                        '<td class="num">' + fmtNum(s2.limit) + '</td>' +
                        '<td class="num">' + fmtNum(s2.nbvEnd) + '</td>' +
                        '<td>' + esc(s2.note) + '</td></tr>';
                }).join('');
                trD.innerHTML = '<td colspan="15"><div class="schedule-box">' +
                    '<div class="schedule-title">' + esc(r2.asset.name) + ' の理論償却スケジュール(毎期限度額いっぱい償却した場合) ' +
                    '<span class="schedule-rate">償却率 ' + r2.rateInfo.rate +
                    (r2.rateInfo.revised ? ' / 改定償却率 ' + r2.rateInfo.revised : '') +
                    (r2.rateInfo.guarantee ? ' / 保証率 ' + r2.rateInfo.guarantee : '') + '</span></div>' +
                    '<table class="schedule-table"><thead><tr><th>事業年度</th><th>月数</th><th>期首帳簿価額</th><th>償却限度額</th><th>期末帳簿価額</th><th>備考</th></tr></thead>' +
                    '<tbody>' + rows + '</tbody></table></div></td>';
                tbody.appendChild(trD);
            }
        });
        document.getElementById('resultEmpty').style.display = results.length ? 'none' : 'block';
    }

    window.toggleSchedule = function (i) {
        var el = document.getElementById('sched-' + i);
        if (el) el.style.display = el.style.display === 'none' ? '' : 'none';
    };

    window.exportResults = function () {
        if (!results.length) { alert('検証結果がありません。'); return; }
        var header = ['No', '資産名称', '資産の種類', '償却方法', '耐用年数', '取得価額', '取得日', '事業供用日',
            '当期償却限度額', '当期償却額', '当期償却不足額', '当期償却超過額',
            '理論期末帳簿価額', '実際期末帳簿価額', '累積償却不足額', '判定', '警告'];
        var lines = [header.join(',')];
        results.forEach(function (r2, i) {
            var meta = STATUS_META[r2.status] || STATUS_META.error;
            var allWarn = (r2.errors && r2.errors.length ? r2.errors : []).concat(r2.warnings || []);
            var cells = [
                i + 1, csvq(r2.asset.name), csvq(r2.asset.kind), r2.methodLabel || '',
                r2.asset.life != null ? r2.asset.life : '',
                r2.asset.cost != null ? r2.asset.cost : '',
                fmtDate(r2.asset.acqDate), fmtDate(r2.asset.serviceDate),
                r2.currentLimit != null ? r2.currentLimit : '',
                r2.depActual != null ? r2.depActual : '',
                r2.shortfallCurrent != null ? r2.shortfallCurrent : '',
                r2.excessCurrent != null ? r2.excessCurrent : '',
                r2.theoryNbvEnd != null ? r2.theoryNbvEnd : '',
                r2.bookEndActual != null ? r2.bookEndActual : '',
                r2.shortfallCumulative != null ? r2.shortfallCumulative : '',
                meta.label, csvq(allWarn.join(' / '))
            ];
            lines.push(cells.join(','));
        });
        downloadText('shokyaku_kensho_result.csv', '﻿' + lines.join('\n'));
    };

    function csvq(s) {
        s = String(s == null ? '' : s);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    initFiscalYear();
})(); }

/* Node.js からのテスト用エクスポート */
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        DEPRECIATION_RATES: DEPRECIATION_RATES,
        makeDate: makeDate, cmpDate: cmpDate, monthsSpan: monthsSpan,
        addMonthsClamp: addMonthsClamp, prevDay: prevDay,
        parseDateFlexible: parseDateFlexible, parseNumberFlexible: parseNumberFlexible,
        resolveMethod: resolveMethod, getRateInfo: getRateInfo,
        buildFiscalYears: buildFiscalYears, verifyAsset: verifyAsset,
        parseCSV: parseCSV, assetsFromCSV: assetsFromCSV, mapColumns: mapColumns
    };
}
