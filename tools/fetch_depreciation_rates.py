#!/usr/bin/env python3
"""減価償却の法定償却率表を e-Gov 法令API から取得して depreciation.js 埋め込み用に出力する。

「減価償却資産の耐用年数等に関する省令」(昭和40年大蔵省令第15号, LawId: 340M50000040015)
の別表第七〜第十をパースし、以下を耐用年数2〜100年について抽出する。

  別表第七: 旧定額法・旧定率法の償却率 (H19.3.31以前取得)
  別表第八: 定額法の償却率            (H19.4.1以後取得)
  別表第九: 250%定率法の償却率・改定償却率・保証率 (H19.4.1〜H24.3.31取得)
  別表第十: 200%定率法の償却率・改定償却率・保証率 (H24.4.1以後取得)

使い方:
  python3 tools/fetch_depreciation_rates.py          # rates.json と rates_embed.js を出力
省令が改正された場合はこれを再実行し、depreciation.js の DEPRECIATION_RATES を差し替える。
"""
import json
import urllib.request
import xml.etree.ElementTree as ET

API_URL = 'https://laws.e-gov.go.jp/api/1/lawdata/340M50000040015'

KANJI_DIGIT = {'〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
               '六': 6, '七': 7, '八': 8, '九': 9}


def kanji_int(s):
    """漢数字(位取りあり: 二, 十五, 五十, 百)を整数に変換"""
    s = s.strip()
    if not s:
        return None
    total = 0
    if '百' in s:
        head, s = s.split('百')
        total += (kanji_int(head) if head else 1) * 100
    if '十' in s:
        head, s = s.split('十')
        total += (kanji_int(head) if head else 1) * 10
    if s:
        total += int(''.join(str(KANJI_DIGIT[c]) for c in s))
    return total


def kanji_decimal(s):
    """〇・六八四 → '0.684' (精度保持のため文字列で返す)。空欄・「―」は None"""
    s = s.strip().replace('，', '').replace('、', '・')
    if not s or not any(c in KANJI_DIGIT or c in '十百・' for c in s):
        return None
    if '・' in s:
        int_part, dec_part = s.split('・')
        i = str(kanji_int(int_part)) if int_part else '0'
        d = ''.join(str(KANJI_DIGIT[c]) for c in dec_part)
        return f'{i}.{d}'
    return str(kanji_int(s))


def table_rows(appdx_table):
    for tr in appdx_table.iter('TableRow'):
        yield [''.join(t.strip() for t in tc.itertext()) for tc in tr.findall('TableColumn')]


def parse_rate_table(appdx_table, ncols):
    out = {}
    for cells in table_rows(appdx_table):
        if len(cells) < ncols + 1:
            continue
        c0 = cells[0].strip()
        if not c0 or c0 in ('耐用年数', '年', '　'):
            continue
        try:
            n = kanji_int(c0)
        except (KeyError, ValueError):
            continue
        if n is None or not (2 <= n <= 100):
            continue
        out[n] = [kanji_decimal(c) for c in cells[1:ncols + 1]]
    return out


def main():
    print(f'fetching {API_URL} ...')
    with urllib.request.urlopen(API_URL, timeout=120) as res:
        xml_data = res.read()
    root = ET.fromstring(xml_data)
    code = root.findtext('./Result/Code')
    if code != '0':
        raise SystemExit(f'e-Gov API error: Code={code} {root.findtext("./Result/Message")}')

    tables = list(root.iter('AppdxTable'))  # 別表第一〜第十一の順
    t7 = parse_rate_table(tables[6], 2)
    t8 = parse_rate_table(tables[7], 1)
    t9 = parse_rate_table(tables[8], 3)
    t10 = parse_rate_table(tables[9], 3)

    result = {
        'oldStraight': {n: v[0] for n, v in sorted(t7.items())},
        'oldDeclining': {n: v[1] for n, v in sorted(t7.items())},
        'straight': {n: v[0] for n, v in sorted(t8.items())},
        'declining250': {n: {'rate': v[0], 'revised': v[1], 'guarantee': v[2]} for n, v in sorted(t9.items())},
        'declining200': {n: {'rate': v[0], 'revised': v[1], 'guarantee': v[2]} for n, v in sorted(t10.items())},
    }

    # 既知の法定値と突合して抽出ミスを検知する
    checks = [
        (result['straight'][10] == '0.100', '定額法 n=10'),
        (result['straight'][3] == '0.334', '定額法 n=3'),
        (result['oldStraight'][2] == '0.500', '旧定額法 n=2'),
        (result['oldDeclining'][2] == '0.684', '旧定率法 n=2'),
        (result['declining200'][10]['rate'] == '0.200', '200%定率 n=10 償却率'),
        (result['declining200'][10]['revised'] == '0.250', '200%定率 n=10 改定償却率'),
        (result['declining200'][10]['guarantee'] == '0.06552', '200%定率 n=10 保証率'),
        (result['declining250'][10]['rate'] == '0.250', '250%定率 n=10 償却率'),
    ]
    ng = [label for ok, label in checks if not ok]
    if ng:
        raise SystemExit('抽出値が既知の法定値と一致しません: ' + ', '.join(ng))
    for key in result:
        ns = sorted(result[key])
        assert ns == list(range(2, 101)), f'{key}: 耐用年数2〜100が揃っていません'

    with open('rates.json', 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=1)

    lines = ['// 減価償却資産の耐用年数等に関する省令(昭和40年大蔵省令第15号) 別表第七〜第十より',
             '// e-Gov法令API (LawId: 340M50000040015) から機械抽出。tools/fetch_depreciation_rates.py 参照。',
             'const DEPRECIATION_RATES = {']
    for key, label in [('oldStraight', '旧定額法'), ('oldDeclining', '旧定率法'), ('straight', '定額法')]:
        d = result[key]
        lines.append(f'  // {label}の償却率 (耐用年数: 率)')
        lines.append('  ' + key + ': { ' + ', '.join(f'{n}: {d[n]}' for n in sorted(d)) + ' },')
    for key, label in [('declining250', '250%定率法(H19.4.1〜H24.3.31取得)'),
                       ('declining200', '200%定率法(H24.4.1以後取得)')]:
        d = result[key]
        lines.append(f'  // {label}: [償却率, 改定償却率, 保証率]')
        items = ', '.join(
            f'{n}: [{d[n]["rate"]}, {d[n]["revised"] or "null"}, {d[n]["guarantee"] or "null"}]'
            for n in sorted(d))
        lines.append('  ' + key + ': { ' + items + ' },')
    lines.append('};')
    with open('rates_embed.js', 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    print('OK: rates.json / rates_embed.js を出力しました')


if __name__ == '__main__':
    main()
