// ============================================================
// 労務DD工房 - 労務デューデリジェンス支援ツール
// 資料準備リスト送付 → 回収状況管理 → 質問事項一覧のやり取り
// すべてブラウザ内(localStorage)で完結・外部送信なし
// ============================================================

const STORAGE_KEY = 'laborDdAppData_v1';

const DOC_CATEGORIES = [
    '組織・基本情報',
    '就業規則・諸規程',
    '労使協定・労使関係',
    '労働時間・休暇',
    '賃金・退職金',
    '社会保険・労働保険',
    '安全衛生・健康管理',
    '退職・懲戒・紛争',
];

const DOC_STATUSES = ['未依頼', '依頼済', '一部受領', '受領済', '対象外'];
const QA_STATUSES = ['下書き', '送付済', '回答受領', '再質問', 'クローズ'];

// 標準の資料準備リスト（労務DDの一般的な依頼項目）
const DEFAULT_DOCS = [
    // 組織・基本情報
    { cat: '組織・基本情報', name: '会社案内・組織図・拠点一覧', note: '直近のもの' },
    { cat: '組織・基本情報', name: '従業員名簿（雇用形態・部署・入社日・年齢がわかるもの）', note: '基準日時点・全雇用形態' },
    { cat: '組織・基本情報', name: '雇用契約書・労働条件通知書のひな形', note: '正社員・契約社員・パート等 雇用形態別' },
    { cat: '組織・基本情報', name: '出向契約書・労働者派遣契約書・業務委託契約書', note: '該当がある場合' },
    { cat: '組織・基本情報', name: '外国人労働者の在留資格関係書類', note: '該当がある場合' },
    // 就業規則・諸規程
    { cat: '就業規則・諸規程', name: '就業規則（本則）と労基署への届出控', note: '事業場ごと・意見書含む' },
    { cat: '就業規則・諸規程', name: '賃金規程・給与規程', note: '手当の定義がわかるもの' },
    { cat: '就業規則・諸規程', name: '退職金規程', note: '制度がある場合' },
    { cat: '就業規則・諸規程', name: '育児・介護休業規程', note: '' },
    { cat: '就業規則・諸規程', name: 'ハラスメント防止規程・相談窓口の運用資料', note: '' },
    { cat: '就業規則・諸規程', name: 'その他附属規程（出張旅費・慶弔・在宅勤務等）', note: '' },
    // 労使協定・労使関係
    { cat: '労使協定・労使関係', name: '時間外・休日労働に関する協定届（36協定）', note: '直近3年分・届出控' },
    { cat: '労使協定・労使関係', name: '変形労働時間制・フレックス・裁量労働制に関する労使協定', note: '採用している場合' },
    { cat: '労使協定・労使関係', name: '賃金控除に関する労使協定（24協定）', note: '' },
    { cat: '労使協定・労使関係', name: '労働組合との労働協約・従業員代表の選出記録', note: '' },
    // 労働時間・休暇
    { cat: '労働時間・休暇', name: '勤怠記録（出勤簿・タイムカード・打刻データ）', note: '直近1年分・サンプル可' },
    { cat: '労働時間・休暇', name: '時間外労働時間の集計資料（月別・部署別）', note: '直近1年分' },
    { cat: '労働時間・休暇', name: '年次有給休暇管理簿', note: '年5日取得状況がわかるもの' },
    { cat: '労働時間・休暇', name: '管理監督者の範囲・役職一覧', note: '労働時間管理の対象外者' },
    // 賃金・退職金
    { cat: '賃金・退職金', name: '賃金台帳', note: '直近1年分' },
    { cat: '賃金・退職金', name: '給与体系表・等級表・手当一覧', note: '' },
    { cat: '賃金・退職金', name: '割増賃金の計算方法がわかる資料（計算基礎・固定残業代の設定）', note: '' },
    { cat: '賃金・退職金', name: '賞与の支給実績・支給基準', note: '直近3年分' },
    { cat: '賃金・退職金', name: '退職金の支給実績・退職給付引当の状況', note: '制度がある場合' },
    { cat: '賃金・退職金', name: '最低賃金のチェック資料（時給換算一覧など）', note: 'パート・アルバイト含む' },
    // 社会保険・労働保険
    { cat: '社会保険・労働保険', name: '社会保険 被保険者資格の適用状況がわかる資料', note: '標準報酬月額一覧など' },
    { cat: '社会保険・労働保険', name: '算定基礎届・月額変更届の控', note: '直近分' },
    { cat: '社会保険・労働保険', name: '労働保険 概算・確定保険料申告書（年度更新）の控', note: '直近3年分' },
    { cat: '社会保険・労働保険', name: '社会保険・雇用保険の未加入者リストと未加入理由', note: '該当がある場合' },
    // 安全衛生・健康管理
    { cat: '安全衛生・健康管理', name: '健康診断の実施状況（受診率・有所見者への対応）', note: '直近分・個人結果は不要' },
    { cat: '安全衛生・健康管理', name: 'ストレスチェックの実施状況', note: '50人以上の事業場' },
    { cat: '安全衛生・健康管理', name: '産業医の選任・衛生委員会の設置/ 開催状況', note: '' },
    { cat: '安全衛生・健康管理', name: '労災事故の発生状況・労働者死傷病報告の控', note: '直近3年分' },
    { cat: '安全衛生・健康管理', name: '長時間労働者への医師面接指導の実施状況', note: '' },
    // 退職・懲戒・紛争
    { cat: '退職・懲戒・紛争', name: '退職者リスト（退職理由・自己都合/会社都合の別）', note: '直近3年分' },
    { cat: '退職・懲戒・紛争', name: '懲戒処分の記録', note: '直近3年分' },
    { cat: '退職・懲戒・紛争', name: '解雇・雇止めの記録と経緯資料', note: '直近3年分' },
    { cat: '退職・懲戒・紛争', name: '労働関係の紛争・訴訟・あっせん・労基署の是正勧告等の記録', note: '過去分含む' },
    { cat: '退職・懲戒・紛争', name: '未払賃金・未払残業代に関する請求・精算の記録', note: '該当がある場合' },
];

// ---------------- 状態管理 ----------------

let state = null;

function newDefaultDocs() {
    return DEFAULT_DOCS.map((d, i) => ({
        id: 'd' + (i + 1),
        cat: d.cat, name: d.name, note: d.note,
        target: true, status: '未依頼',
        requestDate: '', receivedDate: '', memo: '',
    }));
}

function defaultState() {
    return {
        project: { company: '', name: '', staff: '', contact: '', baseDate: '', dueDate: '', memo: '' },
        docs: newDefaultDocs(),
        questions: [],
        docSeq: DEFAULT_DOCS.length,
        qaSeq: 0,
    };
}

function loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.project && Array.isArray(parsed.docs)) { state = parsed; return; }
        }
    } catch (e) { /* 破損データは初期化 */ }
    state = defaultState();
}

function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

// ---------------- ユーティリティ ----------------

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
}

function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 2200);
}

function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDateJa(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${y}年${Number(m)}月${Number(d)}日`;
}

function copyText(id) {
    const el = document.getElementById(id);
    if (!el.value.trim()) { toast('コピーする内容がありません'); return; }
    navigator.clipboard.writeText(el.value)
        .then(() => toast('クリップボードにコピーしました'))
        .catch(() => { el.select(); document.execCommand('copy'); toast('コピーしました'); });
}

function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}

function csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function makeCsv(rows) {
    // Excelで文字化けしないようBOM付きUTF-8
    return '﻿' + rows.map(r => r.map(csvEscape).join(',')).join('\r\n');
}

// ---------------- ナビゲーション ----------------

function showStep(n) {
    document.querySelectorAll('.step').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item[data-step]').forEach(a => a.classList.remove('active'));
    document.getElementById('step-' + n).classList.add('active');
    document.querySelector(`.nav-item[data-step="${n}"]`).classList.add('active');
    if (n === 1) renderDashboard();
    if (n === 2) renderDocEditor();
    if (n === 3) renderCollection();
    if (n === 4) renderQuestions();
    window.scrollTo(0, 0);
}

// ---------------- Step1: 案件設定・ダッシュボード ----------------

const PJ_FIELDS = [
    ['pjCompany', 'company'], ['pjName', 'name'], ['pjStaff', 'staff'],
    ['pjContact', 'contact'], ['pjBaseDate', 'baseDate'], ['pjDueDate', 'dueDate'], ['pjMemo', 'memo'],
];

function bindProjectForm() {
    PJ_FIELDS.forEach(([id, key]) => {
        const el = document.getElementById(id);
        el.value = state.project[key] || '';
        el.addEventListener('input', () => {
            state.project[key] = el.value;
            saveState();
            renderDashboard();
        });
    });
}

function renderDashboard() {
    const docs = state.docs.filter(d => d.status !== '対象外' && d.target);
    const received = docs.filter(d => d.status === '受領済').length;
    const partial = docs.filter(d => d.status === '一部受領').length;
    const requested = docs.filter(d => d.status === '依頼済').length;
    const notYet = docs.filter(d => d.status === '未依頼').length;

    const qs = state.questions;
    const qOpen = qs.filter(q => q.status !== 'クローズ').length;
    const qClosed = qs.filter(q => q.status === 'クローズ').length;
    const qWaiting = qs.filter(q => q.status === '送付済' || q.status === '再質問').length;

    document.getElementById('dashGrid').innerHTML = `
        <div class="dash-tile"><div class="num">${docs.length}</div><div class="lbl">依頼対象の資料</div></div>
        <div class="dash-tile t-green"><div class="num">${received}</div><div class="lbl">受領済</div></div>
        <div class="dash-tile t-orange"><div class="num">${partial + requested}</div><div class="lbl">依頼済・一部受領</div></div>
        <div class="dash-tile t-red"><div class="num">${notYet}</div><div class="lbl">未依頼</div></div>
        <div class="dash-tile t-blue"><div class="num">${qOpen}</div><div class="lbl">未クローズの質問</div></div>
        <div class="dash-tile"><div class="num">${qWaiting}</div><div class="lbl">回答待ち</div></div>
    `;

    const docPct = docs.length ? Math.round((received + partial * 0.5) / docs.length * 100) : 0;
    const qaPct = qs.length ? Math.round(qClosed / qs.length * 100) : 0;
    document.getElementById('dashDocPct').textContent = docPct + '%';
    document.getElementById('dashDocBar').style.width = docPct + '%';
    document.getElementById('dashQaPct').textContent = qaPct + '%';
    document.getElementById('dashQaBar').style.width = qaPct + '%';
}

// ---------------- Step2: 資料準備リスト ----------------

function renderDocEditor() {
    const wrap = document.getElementById('docListEditor');
    let html = '';
    DOC_CATEGORIES.forEach(cat => {
        const items = state.docs.filter(d => d.cat === cat);
        if (!items.length) return;
        const on = items.filter(d => d.target).length;
        html += `<div class="doc-cat-block">
            <div class="doc-cat-header">${esc(cat)} <span class="doc-cat-count">${on}/${items.length} 件を依頼対象</span></div>`;
        items.forEach(d => {
            html += `<div class="doc-row ${d.target ? '' : 'off'}">
                <input type="checkbox" ${d.target ? 'checked' : ''} onchange="toggleDocTarget('${d.id}', this.checked)" title="依頼対象に含める">
                <div class="doc-row-name">${esc(d.name)}${d.note ? `<span class="doc-note">${esc(d.note)}</span>` : ''}</div>
                <span class="status-badge st-${esc(d.status)}">${esc(d.status)}</span>
                <button class="btn-icon" onclick="editDocItem('${d.id}')" title="編集">✏️</button>
                <button class="btn-icon" onclick="deleteDocItem('${d.id}')" title="削除">🗑️</button>
            </div>`;
        });
        html += '</div>';
    });
    wrap.innerHTML = html;
}

function toggleDocTarget(id, checked) {
    const d = state.docs.find(x => x.id === id);
    if (!d) return;
    d.target = checked;
    if (!checked) { d.status = '対象外'; }
    else if (d.status === '対象外') { d.status = '未依頼'; }
    saveState();
    renderDocEditor();
}

function setAllDocsTarget(on) {
    state.docs.forEach(d => {
        d.target = on;
        if (!on) d.status = '対象外';
        else if (d.status === '対象外') d.status = '未依頼';
    });
    saveState();
    renderDocEditor();
    toast(on ? '全件を依頼対象にしました' : '全件を対象外にしました');
}

function resetDocsToDefault() {
    if (!confirm('資料リストを標準リストに戻します。追加した資料と回収状況は消えます。よろしいですか？')) return;
    state.docs = newDefaultDocs();
    state.docSeq = DEFAULT_DOCS.length;
    saveState();
    renderDocEditor();
    toast('標準リストに戻しました');
}

function addDocItem() {
    const cat = document.getElementById('addDocCat').value;
    const name = document.getElementById('addDocName').value.trim();
    const note = document.getElementById('addDocNote').value.trim();
    if (!name) { toast('資料名を入力してください'); return; }
    state.docSeq += 1;
    state.docs.push({
        id: 'd' + state.docSeq + '_' + Math.random().toString(36).slice(2, 7),
        cat, name, note, target: true, status: '未依頼', requestDate: '', receivedDate: '', memo: '',
    });
    saveState();
    document.getElementById('addDocName').value = '';
    document.getElementById('addDocNote').value = '';
    renderDocEditor();
    toast('資料を追加しました');
}

function editDocItem(id) {
    const d = state.docs.find(x => x.id === id);
    if (!d) return;
    const name = prompt('資料名を編集：', d.name);
    if (name === null) return;
    if (!name.trim()) { toast('資料名は空にできません'); return; }
    const note = prompt('備考を編集（空欄可）：', d.note || '');
    d.name = name.trim();
    if (note !== null) d.note = note.trim();
    saveState();
    renderDocEditor();
}

function deleteDocItem(id) {
    const d = state.docs.find(x => x.id === id);
    if (!d) return;
    if (!confirm(`「${d.name}」を削除しますか？`)) return;
    state.docs = state.docs.filter(x => x.id !== id);
    saveState();
    renderDocEditor();
    toast('削除しました');
}

function generateRequestLetter() {
    const p = state.project;
    const targets = state.docs.filter(d => d.target && d.status !== '対象外');
    if (!targets.length) { toast('依頼対象の資料がありません'); return; }

    let body = '';
    body += `${p.company || '株式会社○○'}\n${(p.contact || 'ご担当者').replace(/[様殿]\s*$/, '').trim()} 様\n\n`;
    body += `いつもお世話になっております。${p.staff || '（DD実施者名）'}でございます。\n\n`;
    body += `${p.name ? p.name + 'に関する' : ''}労務デューデリジェンスの実施にあたり、下記のとおり資料のご準備をお願い申し上げます。\n`;
    if (p.dueDate) body += `お忙しいところ恐縮ですが、${fmtDateJa(p.dueDate)}までにご提出いただけますと幸いです。\n`;
    if (p.baseDate) body += `※特に記載のない資料は、基準日（${fmtDateJa(p.baseDate)}）時点のものをお願いいたします。\n`;
    body += `\nご準備が難しい資料や、貴社に該当のない項目がございましたら、その旨ご一報ください。\nデータ（PDF・Excel等）でのご提出でも差し支えございません。\n\n`;
    body += `【ご準備をお願いしたい資料】\n`;

    let no = 0;
    DOC_CATEGORIES.forEach(cat => {
        const items = targets.filter(d => d.cat === cat);
        if (!items.length) return;
        body += `\n■ ${cat}\n`;
        items.forEach(d => {
            no += 1;
            body += `  ${no}. ${d.name}${d.note ? `（${d.note}）` : ''}\n`;
        });
    });

    body += `\n以上、${no}点となります。\nご不明な点がございましたら、お気軽にお問い合わせください。\n何卒よろしくお願い申し上げます。\n`;
    document.getElementById('requestLetter').value = body;
    toast('依頼文を生成しました');
}

function markAllRequested() {
    const targets = state.docs.filter(d => d.target && d.status === '未依頼');
    if (!targets.length) { toast('「未依頼」の対象資料がありません'); return; }
    const today = todayStr();
    targets.forEach(d => { d.status = '依頼済'; d.requestDate = d.requestDate || today; });
    saveState();
    renderDocEditor();
    toast(`${targets.length}件を「依頼済」にしました（依頼日：本日）`);
}

function exportDocsCsv() {
    const rows = [['No', 'カテゴリ', '資料名', '備考', '依頼対象', 'ステータス', '依頼日', '受領日', 'メモ']];
    state.docs.forEach((d, i) => {
        rows.push([i + 1, d.cat, d.name, d.note, d.target ? '対象' : '対象外', d.status, d.requestDate, d.receivedDate, d.memo]);
    });
    downloadFile(`資料準備リスト_${state.project.company || '労務DD'}_${todayStr()}.csv`, makeCsv(rows), 'text/csv');
    toast('CSVを出力しました');
}

function printRequestList() {
    const p = state.project;
    const targets = state.docs.filter(d => d.target && d.status !== '対象外');
    let html = `<div class="print-title">労務DD 資料準備のお願い</div>
        <div class="print-sub">${esc(p.company || '')}　${p.dueDate ? '提出期限：' + esc(fmtDateJa(p.dueDate)) : ''}　${p.baseDate ? '基準日：' + esc(fmtDateJa(p.baseDate)) : ''}</div>`;
    let no = 0;
    DOC_CATEGORIES.forEach(cat => {
        const items = targets.filter(d => d.cat === cat);
        if (!items.length) return;
        html += `<div class="print-cat">■ ${esc(cat)}</div>
            <table class="print-table"><tr><th style="width:36px">No</th><th>資料名</th><th style="width:30%">備考</th><th style="width:60px">確認欄</th></tr>`;
        items.forEach(d => {
            no += 1;
            html += `<tr><td>${no}</td><td>${esc(d.name)}</td><td>${esc(d.note)}</td><td></td></tr>`;
        });
        html += '</table>';
    });
    document.getElementById('printArea').innerHTML = html;
    window.print();
}

// ---------------- Step3: 回収状況 ----------------

function renderCatProgress() {
    const wrap = document.getElementById('catProgress');
    let html = '';
    DOC_CATEGORIES.forEach(cat => {
        const items = state.docs.filter(d => d.cat === cat && d.target && d.status !== '対象外');
        if (!items.length) return;
        const done = items.filter(d => d.status === '受領済').length;
        const partial = items.filter(d => d.status === '一部受領').length;
        const pct = Math.round((done + partial * 0.5) / items.length * 100);
        html += `<div class="cat-prog-row">
            <div class="cat-prog-name">${esc(cat)}</div>
            <div class="cat-prog-bar"><div class="progress-bar"><div class="progress-fill cat" style="width:${pct}%"></div></div></div>
            <div class="cat-prog-num">${done}/${items.length} 件（${pct}%）</div>
        </div>`;
    });
    wrap.innerHTML = html || '<p class="hint" style="margin:0">依頼対象の資料がありません。「資料準備リスト」で対象を選択してください。</p>';
}

function renderCollection() {
    renderCatProgress();
    const catSel = document.getElementById('filterCat');
    if (!catSel.options.length) {
        catSel.innerHTML = '<option value="">すべてのカテゴリ</option>' +
            DOC_CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    }
    const fCat = catSel.value;
    const fSt = document.getElementById('filterStatus').value;

    const body = document.getElementById('collectionBody');
    const items = state.docs.filter(d =>
        (!fCat || d.cat === fCat) && (!fSt || d.status === fSt)
    );
    if (!items.length) {
        body.innerHTML = '<tr><td colspan="6" class="qa-empty">該当する資料がありません</td></tr>';
        return;
    }
    body.innerHTML = items.map(d => `
        <tr>
            <td><span class="cat-tag">${esc(d.cat)}</span></td>
            <td>${esc(d.name)}${d.note ? `<span class="doc-note" style="display:block;font-size:0.74rem;color:var(--text-muted)">${esc(d.note)}</span>` : ''}</td>
            <td><select onchange="updateDoc('${d.id}','status',this.value)">
                ${DOC_STATUSES.map(s => `<option value="${s}" ${d.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select></td>
            <td><input type="date" value="${esc(d.requestDate)}" onchange="updateDoc('${d.id}','requestDate',this.value)"></td>
            <td><input type="date" value="${esc(d.receivedDate)}" onchange="updateDoc('${d.id}','receivedDate',this.value)"></td>
            <td><input type="text" value="${esc(d.memo)}" placeholder="ファイル名・不足分など" onchange="updateDoc('${d.id}','memo',this.value)"></td>
        </tr>
    `).join('');
}

function updateDoc(id, key, value) {
    const d = state.docs.find(x => x.id === id);
    if (!d) return;
    d[key] = value;
    if (key === 'status') {
        d.target = value !== '対象外';
        if (value === '受領済' && !d.receivedDate) d.receivedDate = todayStr();
        if (value === '依頼済' && !d.requestDate) d.requestDate = todayStr();
    }
    saveState();
    renderCollection();
}

function exportCollectionCsv() {
    const rows = [['No', 'カテゴリ', '資料名', '備考', 'ステータス', '依頼日', '受領日', 'メモ']];
    state.docs.forEach((d, i) => {
        rows.push([i + 1, d.cat, d.name, d.note, d.status, d.requestDate, d.receivedDate, d.memo]);
    });
    downloadFile(`回収状況_${state.project.company || '労務DD'}_${todayStr()}.csv`, makeCsv(rows), 'text/csv');
    toast('CSVを出力しました');
}

// ---------------- Step4: 質問事項一覧 ----------------

function renderQaCatOptions() {
    const opts = '<option value="全般">カテゴリ：全般</option>' +
        DOC_CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    document.getElementById('qaAddCat').innerHTML = opts;
}

function addQuestion() {
    const text = document.getElementById('qaAddText').value.trim();
    if (!text) { toast('質問内容を入力してください'); return; }
    state.qaSeq += 1;
    state.questions.push({
        id: 'q' + state.qaSeq + '_' + Math.random().toString(36).slice(2, 7),
        no: state.qaSeq,
        cat: document.getElementById('qaAddCat').value,
        priority: document.getElementById('qaAddPriority').value,
        question: text,
        status: '下書き',
        sentDate: '', answer: '', answerDate: '', memo: '',
    });
    saveState();
    document.getElementById('qaAddText').value = '';
    renderQuestions();
    renderDashboard();
    toast('質問を追加しました');
}

function renderQuestions() {
    const fSt = document.getElementById('qaFilterStatus').value;
    const wrap = document.getElementById('qaList');
    const items = state.questions.filter(q => !fSt || q.status === fSt);
    if (!items.length) {
        wrap.innerHTML = '<div class="qa-empty">質問はまだありません。資料を確認して疑問点を追加しましょう。</div>';
        return;
    }
    const openIds = new Set(
        Array.from(wrap.querySelectorAll('.qa-item.open')).map(el => el.dataset.id)
    );
    wrap.innerHTML = items.map(q => `
        <div class="qa-item ${openIds.has(q.id) ? 'open' : ''}" data-id="${q.id}">
            <div class="qa-head" onclick="toggleQa('${q.id}')">
                <span class="qa-no">Q${q.no}</span>
                <span class="prio-badge pr-${esc(q.priority)}">${esc(q.priority)}</span>
                <span class="cat-tag">${esc(q.cat)}</span>
                <span class="qa-q">${esc(q.question)}</span>
                <span class="qa-meta">${q.sentDate ? '送付 ' + esc(q.sentDate) : ''}${q.answerDate ? ' / 回答 ' + esc(q.answerDate) : ''}</span>
                <span class="status-badge st-${esc(q.status)}">${esc(q.status === '送付済' ? '送付済（回答待ち）' : q.status)}</span>
            </div>
            <div class="qa-body">
                <div class="qa-field" style="margin-bottom:12px">
                    <label>質問内容</label>
                    <textarea rows="2" onchange="updateQa('${q.id}','question',this.value)">${esc(q.question)}</textarea>
                </div>
                <div class="qa-body-grid">
                    <div class="qa-field"><label>ステータス</label>
                        <select onchange="updateQa('${q.id}','status',this.value)">
                            ${QA_STATUSES.map(s => `<option value="${s}" ${q.status === s ? 'selected' : ''}>${s === '送付済' ? '送付済（回答待ち）' : s}</option>`).join('')}
                        </select></div>
                    <div class="qa-field"><label>重要度</label>
                        <select onchange="updateQa('${q.id}','priority',this.value)">
                            ${['高', '中', '低'].map(p => `<option value="${p}" ${q.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
                        </select></div>
                    <div class="qa-field"><label>カテゴリ</label>
                        <select onchange="updateQa('${q.id}','cat',this.value)">
                            ${['全般', ...DOC_CATEGORIES].map(c => `<option value="${esc(c)}" ${q.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                        </select></div>
                    <div class="qa-field"><label>送付日</label>
                        <input type="date" value="${esc(q.sentDate)}" onchange="updateQa('${q.id}','sentDate',this.value)"></div>
                    <div class="qa-field"><label>回答日</label>
                        <input type="date" value="${esc(q.answerDate)}" onchange="updateQa('${q.id}','answerDate',this.value)"></div>
                </div>
                <div class="qa-answer-label">先方からの回答</div>
                <textarea rows="3" placeholder="回答を受領したらここに記録" onchange="updateQa('${q.id}','answer',this.value)">${esc(q.answer)}</textarea>
                <div class="qa-answer-label" style="margin-top:10px">所見・メモ（社内用）</div>
                <textarea rows="2" placeholder="リスク評価・フォローアップ事項など" onchange="updateQa('${q.id}','memo',this.value)">${esc(q.memo)}</textarea>
                <div class="qa-actions">
                    <button class="btn btn-sub" onclick="deleteQa('${q.id}')">🗑️ この質問を削除</button>
                </div>
            </div>
        </div>
    `).join('');
}

function toggleQa(id) {
    const el = document.querySelector(`.qa-item[data-id="${id}"]`);
    if (el) el.classList.toggle('open');
}

function updateQa(id, key, value) {
    const q = state.questions.find(x => x.id === id);
    if (!q) return;
    if (key === 'question' && !value.trim()) { toast('質問内容は空にできません'); renderQuestions(); return; }
    q[key] = value;
    if (key === 'status') {
        if (value === '送付済' && !q.sentDate) q.sentDate = todayStr();
        if (value === '回答受領' && !q.answerDate) q.answerDate = todayStr();
    }
    if (key === 'answer' && value.trim() && q.status === '送付済') {
        q.status = '回答受領';
        if (!q.answerDate) q.answerDate = todayStr();
    }
    saveState();
    renderQuestions();
    renderDashboard();
}

function deleteQa(id) {
    const q = state.questions.find(x => x.id === id);
    if (!q) return;
    if (!confirm(`Q${q.no} を削除しますか？`)) return;
    state.questions = state.questions.filter(x => x.id !== id);
    saveState();
    renderQuestions();
    renderDashboard();
}

function generateQaLetter() {
    const p = state.project;
    const drafts = state.questions.filter(q => q.status === '下書き' || q.status === '再質問');
    if (!drafts.length) { toast('「下書き」または「再質問中」の質問がありません'); return; }

    let body = '';
    body += `${p.company || '株式会社○○'}\n${(p.contact || 'ご担当者').replace(/[様殿]\s*$/, '').trim()} 様\n\n`;
    body += `いつもお世話になっております。${p.staff || '（DD実施者名）'}でございます。\n\n`;
    body += `ご提出いただいた資料を確認するなかで、下記の点についてご教示いただきたく、質問事項をお送りいたします。\nお手数をおかけしますが、ご回答のほどよろしくお願い申し上げます。\n\n`;
    body += `【質問事項】\n`;
    drafts.forEach(q => {
        body += `\nQ${q.no}．（${q.cat}${q.priority === '高' ? '・重要' : ''}）\n${q.question}\n`;
    });
    body += `\n以上、${drafts.length}点です。\n書面でのご回答が難しい項目は、お打ち合わせの際に口頭でご説明いただく形でも結構です。\n何卒よろしくお願い申し上げます。\n`;
    document.getElementById('qaLetter').value = body;
    toast(`${drafts.length}件の質問から質問状を生成しました`);
}

function markDraftsSent() {
    const drafts = state.questions.filter(q => q.status === '下書き' || q.status === '再質問');
    if (!drafts.length) { toast('「下書き」の質問がありません'); return; }
    const today = todayStr();
    drafts.forEach(q => { q.status = '送付済'; q.sentDate = q.sentDate || today; });
    saveState();
    renderQuestions();
    renderDashboard();
    toast(`${drafts.length}件を「送付済」にしました`);
}

function exportQaCsv() {
    const rows = [['No', 'カテゴリ', '重要度', '質問内容', 'ステータス', '送付日', '回答', '回答日', '所見・メモ']];
    state.questions.forEach(q => {
        rows.push(['Q' + q.no, q.cat, q.priority, q.question, q.status, q.sentDate, q.answer, q.answerDate, q.memo]);
    });
    downloadFile(`質問事項一覧_${state.project.company || '労務DD'}_${todayStr()}.csv`, makeCsv(rows), 'text/csv');
    toast('CSVを出力しました');
}

// ---------------- 印刷（回収状況・質問一覧） ----------------

function printSection(step) {
    const p = state.project;
    let html = '';
    if (step === 3) {
        html = `<div class="print-title">労務DD 資料回収状況</div>
            <div class="print-sub">${esc(p.company || '')}　出力日：${esc(fmtDateJa(todayStr()))}</div>
            <table class="print-table"><tr><th>No</th><th>カテゴリ</th><th>資料名</th><th>ステータス</th><th>依頼日</th><th>受領日</th><th>メモ</th></tr>`;
        state.docs.forEach((d, i) => {
            html += `<tr><td>${i + 1}</td><td>${esc(d.cat)}</td><td>${esc(d.name)}</td><td>${esc(d.status)}</td><td>${esc(d.requestDate)}</td><td>${esc(d.receivedDate)}</td><td>${esc(d.memo)}</td></tr>`;
        });
        html += '</table>';
    } else if (step === 4) {
        html = `<div class="print-title">労務DD 質問事項一覧</div>
            <div class="print-sub">${esc(p.company || '')}　出力日：${esc(fmtDateJa(todayStr()))}</div>
            <table class="print-table"><tr><th>No</th><th>カテゴリ</th><th>重要度</th><th>質問内容</th><th>ステータス</th><th>回答</th></tr>`;
        state.questions.forEach(q => {
            html += `<tr><td>Q${q.no}</td><td>${esc(q.cat)}</td><td>${esc(q.priority)}</td><td>${esc(q.question)}</td><td>${esc(q.status)}</td><td>${esc(q.answer)}</td></tr>`;
        });
        html += '</table>';
    }
    document.getElementById('printArea').innerHTML = html;
    window.print();
}

// ---------------- Step5: データ管理 ----------------

function exportJson() {
    downloadFile(`労務DD_${state.project.company || '案件'}_${todayStr()}.json`,
        JSON.stringify(state, null, 2), 'application/json');
    toast('JSONをダウンロードしました');
}

function importJson(input) {
    const file = input.files[0];
    if (!file) return;
    const status = document.getElementById('ioStatus');
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const data = JSON.parse(reader.result);
            if (!data || !data.project || !Array.isArray(data.docs) || !Array.isArray(data.questions)) {
                throw new Error('形式が違います');
            }
            if (!confirm('現在のデータを読み込んだ内容で上書きします。よろしいですか？')) { input.value = ''; return; }
            state = data;
            saveState();
            bindProjectForm();
            renderAll();
            status.textContent = '✅ 読み込みました：' + file.name;
            status.className = 'drop-status ok';
            toast('データを読み込みました');
        } catch (e) {
            status.textContent = '❌ 読み込めませんでした。このアプリで出力したJSONファイルを指定してください。';
            status.className = 'drop-status error';
        }
        input.value = '';
    };
    reader.readAsText(file);
}

function resetAll() {
    if (!confirm('すべてのデータ（案件情報・資料リスト・回収状況・質問事項）を削除します。よろしいですか？')) return;
    if (!confirm('本当に削除しますか？この操作は取り消せません。')) return;
    localStorage.removeItem(STORAGE_KEY);
    state = defaultState();
    saveState();
    bindProjectForm();
    renderAll();
    toast('初期化しました');
}

// ---------------- 初期化 ----------------

function renderAll() {
    renderDashboard();
    renderDocEditor();
    renderCollection();
    renderQuestions();
}

document.addEventListener('DOMContentLoaded', () => {
    loadState();
    bindProjectForm();
    document.getElementById('addDocCat').innerHTML =
        DOC_CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    renderQaCatOptions();
    renderAll();
});
