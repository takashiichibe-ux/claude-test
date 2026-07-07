// =====================================================
// 相談アーカイブ工房 - 税務相談 蓄積・検索データベース
// すべてブラウザ内 (localStorage) で完結します
// =====================================================

const STORAGE_KEY = 'soudanKobo_records_v1';
const SEED_KEY = 'soudanKobo_seeded_v1';

// 税目マスタ（アイコン・バッジ配色）
const CATEGORIES = [
    { key: '法人税',        icon: '🏢', fg: 'var(--blue)',   bg: 'var(--blue-light)' },
    { key: '所得税',        icon: '🧑‍💼', fg: 'var(--green)',  bg: 'var(--green-light)' },
    { key: '消費税',        icon: '🧾', fg: 'var(--orange)', bg: 'var(--orange-light)' },
    { key: '相続税',        icon: '🏠', fg: 'var(--purple)', bg: 'var(--purple-light)' },
    { key: '贈与税',        icon: '🎁', fg: 'var(--pink)',   bg: 'var(--pink-light)' },
    { key: '源泉所得税',    icon: '💴', fg: 'var(--teal)',   bg: 'var(--teal-light)' },
    { key: '年末調整',      icon: '🗓️', fg: 'var(--cyan)',   bg: 'var(--cyan-light)' },
    { key: '固定資産税',    icon: '🏗️', fg: 'var(--amber)',  bg: 'var(--amber-light)' },
    { key: '印紙税',        icon: '📜', fg: 'var(--slate)',  bg: 'var(--slate-light)' },
    { key: '地方税',        icon: '🗾', fg: 'var(--indigo)', bg: 'var(--indigo-light)' },
    { key: '国際税務',      icon: '🌏', fg: 'var(--indigo)', bg: 'var(--indigo-light)' },
    { key: '税務調査・手続', icon: '🔍', fg: 'var(--red)',    bg: 'var(--red-light)' },
    { key: 'その他',        icon: '📌', fg: 'var(--slate)',  bg: 'var(--slate-light)' },
];

let records = [];
const state = {
    category: null,    // 税目フィルタ（null = すべて）
    favoriteOnly: false,
    tag: null,         // タグフィルタ
    search: '',
    editingId: null,   // フォームで編集中のレコードID（null = 新規）
    detailId: null,    // 詳細表示中のレコードID
};

// ---------------- 起動 ----------------

function init() {
    load();
    if (!localStorage.getItem(SEED_KEY) && records.length === 0) {
        records = sampleRecords();
        localStorage.setItem(SEED_KEY, '1');
        save();
    }
    buildCategoryNav();
    buildCategorySelect();
    render();
}

// ---------------- 保存・読込 ----------------

function load() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        records = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(records)) records = [];
    } catch (e) {
        records = [];
    }
}

function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function newId() {
    return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function findRecord(id) {
    return records.find(r => r.id === id);
}

// ---------------- サイドバー ----------------

function buildCategoryNav() {
    const root = document.getElementById('navCategories');
    root.innerHTML = CATEGORIES.map(c => `
        <a class="nav-item" id="navCat-${esc(c.key)}" onclick="setCategoryFilter('${esc(c.key)}')">
            <span class="nav-icon">${c.icon}</span> ${esc(c.key)}
            <span class="nav-count" id="countCat-${esc(c.key)}">0</span>
        </a>`).join('');
}

function buildCategorySelect() {
    const sel = document.getElementById('f-category');
    sel.innerHTML = CATEGORIES.map(c => `<option value="${esc(c.key)}">${c.icon} ${esc(c.key)}</option>`).join('');
}

function updateNavCounts() {
    document.getElementById('countAll').textContent = records.length;
    document.getElementById('countFav').textContent = records.filter(r => r.favorite).length;
    CATEGORIES.forEach(c => {
        const el = document.getElementById('countCat-' + c.key);
        if (el) el.textContent = records.filter(r => r.category === c.key).length;
    });
}

function updateNavActive() {
    document.querySelectorAll('.nav-list .nav-item').forEach(el => el.classList.remove('active'));
    if (state.favoriteOnly) {
        document.getElementById('navFav').classList.add('active');
    } else if (state.category) {
        const el = document.getElementById('navCat-' + state.category);
        if (el) el.classList.add('active');
    } else {
        document.getElementById('navAll').classList.add('active');
    }
}

function setCategoryFilter(category) {
    state.category = category;
    state.favoriteOnly = false;
    state.tag = null;
    render();
}

function setFavoriteFilter() {
    state.favoriteOnly = true;
    state.category = null;
    state.tag = null;
    render();
}

function setTagFilter(tag) {
    state.tag = tag;
    render();
}

// ---------------- 検索 ----------------

function onSearchInput() {
    state.search = document.getElementById('searchInput').value;
    render();
}

function clearSearch() {
    document.getElementById('searchInput').value = '';
    state.search = '';
    render();
    document.getElementById('searchInput').focus();
}

function searchTerms() {
    return state.search.split(/[\s　]+/).map(t => t.trim()).filter(Boolean);
}

function recordText(r) {
    return [r.title, r.question, r.answer, r.reference, r.client, r.staff, r.category, (r.tags || []).join(' ')]
        .join('\n').toLowerCase();
}

function filteredRecords() {
    const terms = searchTerms().map(t => t.toLowerCase());
    let list = records.filter(r => {
        if (state.category && r.category !== state.category) return false;
        if (state.favoriteOnly && !r.favorite) return false;
        if (state.tag && !(r.tags || []).includes(state.tag)) return false;
        if (terms.length) {
            const text = recordText(r);
            if (!terms.every(t => text.includes(t))) return false;
        }
        return true;
    });

    const sort = document.getElementById('sortSelect').value;
    const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '');
    if (sort === 'dateAsc') list.sort((a, b) => -byDateDesc(a, b));
    else if (sort === 'updatedDesc') list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    else if (sort === 'favFirst') list.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || byDateDesc(a, b));
    else list.sort(byDateDesc);
    return list;
}

// ---------------- 描画 ----------------

function render() {
    updateNavCounts();
    updateNavActive();
    renderTitle();
    renderChips();

    document.getElementById('searchClear').classList.toggle('visible', !!state.search);

    const list = filteredRecords();
    const terms = searchTerms();
    const root = document.getElementById('recordList');
    const empty = document.getElementById('emptyState');
    const meta = document.getElementById('resultMeta');

    if (list.length === 0) {
        root.innerHTML = '';
        meta.textContent = '';
        empty.style.display = 'block';
        const hasFilter = state.search || state.category || state.favoriteOnly || state.tag;
        document.getElementById('emptyTitle').textContent =
            records.length === 0 ? '相談がまだ登録されていません' : '条件に一致する相談が見つかりません';
        document.getElementById('emptySub').textContent =
            records.length === 0 ? '「＋ 相談を登録」から過去の税務相談を蓄積していきましょう'
            : hasFilter ? 'キーワードを変える・絞り込みを外すなどしてお試しください' : '';
        return;
    }

    empty.style.display = 'none';
    meta.textContent = `${list.length}件の相談` + (records.length !== list.length ? `（全${records.length}件中）` : '');
    root.innerHTML = list.map(r => recordCardHTML(r, terms)).join('');
}

function renderTitle() {
    const el = document.getElementById('pageTitle');
    if (state.favoriteOnly) el.textContent = '⭐ よく使う相談';
    else if (state.category) el.textContent = state.category + ' の相談';
    else el.textContent = 'すべての相談';
}

function renderChips() {
    const chips = [];
    if (state.category) chips.push(chipHTML('税目: ' + state.category, "setCategoryFilter(null)"));
    if (state.favoriteOnly) chips.push(chipHTML('⭐ よく使う', "setCategoryFilter(null)"));
    if (state.tag) chips.push(chipHTML('🏷 ' + state.tag, "setTagFilter(null)"));
    document.getElementById('filterChips').innerHTML = chips.join('');
}

function chipHTML(label, removeCall) {
    return `<span class="chip">${esc(label)}<button onclick="${removeCall}" title="解除">✕</button></span>`;
}

function catInfo(key) {
    return CATEGORIES.find(c => c.key === key) || CATEGORIES[CATEGORIES.length - 1];
}

function catBadgeHTML(key) {
    const c = catInfo(key);
    return `<span class="cat-badge" style="color:${c.fg};background:${c.bg}">${c.icon} ${esc(key)}</span>`;
}

function recordCardHTML(r, terms) {
    const answered = (r.answer || '').trim().length > 0;
    const metaParts = [
        '📅 ' + esc(formatDate(r.date)),
        r.client ? '👤 ' + esc(r.client) : '',
        r.staff ? '✍️ 担当: ' + esc(r.staff) : '',
    ].filter(Boolean);
    const tags = (r.tags || []).map(t =>
        `<span class="tag" onclick="event.stopPropagation();setTagFilter('${esc(jsStr(t))}')">#${esc(t)}</span>`).join('');
    return `
    <div class="record-card" onclick="openDetail('${r.id}')">
        <div class="record-head">
            ${catBadgeHTML(r.category)}
            <span class="record-title">${highlight(r.title, terms)}</span>
            <button class="star-btn ${r.favorite ? 'on' : ''}" title="よく使う相談に登録/解除"
                onclick="event.stopPropagation();toggleFavorite('${r.id}')">⭐</button>
        </div>
        <div class="record-meta">${metaParts.map(p => `<span>${p}</span>`).join('')}</div>
        <div class="record-snippets">
            <div class="snippet snippet-q"><span class="snippet-label">相談</span>
                <span class="snippet-text">${snippetHTML(r.question, terms)}</span></div>
            <div class="snippet snippet-a"><span class="snippet-label">回答</span>
                <span class="snippet-text ${answered ? '' : 'unanswered'}">${answered ? snippetHTML(r.answer, terms) : '（未記入）'}</span></div>
        </div>
        ${tags ? `<div class="record-tags">${tags}</div>` : ''}
    </div>`;
}

// 検索語の周辺を切り出してハイライト
function snippetHTML(text, terms) {
    text = (text || '').replace(/\s+/g, ' ').trim();
    const WINDOW = 90;
    let start = 0;
    if (terms.length && text) {
        const lower = text.toLowerCase();
        let first = -1;
        for (const t of terms) {
            const i = lower.indexOf(t.toLowerCase());
            if (i >= 0 && (first < 0 || i < first)) first = i;
        }
        if (first > 40) start = first - 30;
    }
    let out = text.slice(start, start + WINDOW * 2);
    const prefix = start > 0 ? '…' : '';
    const suffix = start + WINDOW * 2 < text.length ? '…' : '';
    return prefix + highlight(out, terms) + suffix;
}

// terms に一致する箇所を <mark> で強調（HTMLエスケープ込み）
function highlight(text, terms) {
    text = text || '';
    if (!terms || !terms.length) return esc(text);
    const lower = text.toLowerCase();
    // 一致範囲を収集してマージ
    const ranges = [];
    for (const t of terms) {
        const tl = t.toLowerCase();
        if (!tl) continue;
        let i = 0;
        while ((i = lower.indexOf(tl, i)) >= 0) {
            ranges.push([i, i + tl.length]);
            i += tl.length;
        }
    }
    if (!ranges.length) return esc(text);
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [ranges[0]];
    for (const [s, e] of ranges.slice(1)) {
        const last = merged[merged.length - 1];
        if (s <= last[1]) last[1] = Math.max(last[1], e);
        else merged.push([s, e]);
    }
    let html = '', pos = 0;
    for (const [s, e] of merged) {
        html += esc(text.slice(pos, s)) + '<mark>' + esc(text.slice(s, e)) + '</mark>';
        pos = e;
    }
    return html + esc(text.slice(pos));
}

// ---------------- 登録・編集フォーム ----------------

function openForm(id) {
    state.editingId = id || null;
    document.getElementById('formTitle').textContent = id ? '相談を編集' : '相談を登録';
    const r = id ? findRecord(id) : null;
    document.getElementById('f-date').value = r ? r.date : todayStr();
    document.getElementById('f-category').value = r ? r.category : (state.category || CATEGORIES[0].key);
    document.getElementById('f-client').value = r ? r.client : '';
    document.getElementById('f-staff').value = r ? r.staff : '';
    document.getElementById('f-title').value = r ? r.title : '';
    document.getElementById('f-question').value = r ? r.question : '';
    document.getElementById('f-answer').value = r ? r.answer : '';
    document.getElementById('f-reference').value = r ? r.reference : '';
    document.getElementById('f-tags').value = r ? (r.tags || []).join(', ') : '';
    document.getElementById('f-favorite').checked = r ? !!r.favorite : false;
    document.querySelectorAll('#formModal .form-field').forEach(f => f.classList.remove('invalid'));
    document.getElementById('formModal').classList.add('open');
    setTimeout(() => document.getElementById('f-title').focus(), 50);
}

function closeForm() {
    document.getElementById('formModal').classList.remove('open');
    state.editingId = null;
    // 詳細から編集を開いていた場合は詳細に戻る
    if (state.detailId) openDetail(state.detailId);
}

function saveForm() {
    const get = id => document.getElementById(id).value.trim();
    const data = {
        date: get('f-date'),
        category: get('f-category'),
        client: get('f-client'),
        staff: get('f-staff'),
        title: get('f-title'),
        question: get('f-question'),
        answer: get('f-answer'),
        reference: get('f-reference'),
        tags: get('f-tags').split(/[,、，]/).map(t => t.trim()).filter(Boolean),
        favorite: document.getElementById('f-favorite').checked,
    };

    // 必須チェック
    let valid = true;
    for (const [fid, key] of [['f-date', 'date'], ['f-title', 'title'], ['f-question', 'question']]) {
        const field = document.getElementById(fid).closest('.form-field');
        const ok = !!data[key];
        field.classList.toggle('invalid', !ok);
        if (!ok) valid = false;
    }
    if (!valid) { toast('必須項目（相談日・タイトル・相談内容）を入力してください'); return; }

    const now = new Date().toISOString();
    if (state.editingId) {
        const r = findRecord(state.editingId);
        if (r) Object.assign(r, data, { updatedAt: now });
        toast('相談を更新しました');
    } else {
        records.push({ id: newId(), ...data, createdAt: now, updatedAt: now });
        toast('相談を登録しました');
    }
    save();
    closeForm();
    // 詳細を開いたまま編集した場合は詳細を更新
    if (state.detailId) openDetail(state.detailId);
    render();
}

// ---------------- 詳細表示 ----------------

function openDetail(id) {
    const r = findRecord(id);
    if (!r) return;
    state.detailId = id;
    const metaParts = [
        '📅 相談日: ' + esc(formatDate(r.date)),
        r.client ? '👤 ' + esc(r.client) : '',
        r.staff ? '✍️ 担当: ' + esc(r.staff) : '',
        r.updatedAt ? '🕘 更新: ' + esc(formatDate(r.updatedAt.slice(0, 10))) : '',
    ].filter(Boolean);
    const tags = (r.tags || []).map(t => `<span class="tag">#${esc(t)}</span>`).join('');
    document.getElementById('detailBody').innerHTML = `
        <div class="detail-head">
            ${catBadgeHTML(r.category)}
            <span class="detail-title">${r.favorite ? '⭐ ' : ''}${esc(r.title)}</span>
        </div>
        <div class="detail-meta">${metaParts.map(p => `<span>${p}</span>`).join('')}</div>
        <div class="detail-section">
            <div class="detail-section-title">❓ 相談内容</div>
            <div class="detail-text">${esc(r.question) || '<span class="none">（未記入）</span>'}</div>
        </div>
        <div class="detail-section">
            <div class="detail-section-title">💡 回答・対応</div>
            <div class="detail-text answer">${esc(r.answer) || '<span class="none">（未記入）</span>'}</div>
        </div>
        <div class="detail-section">
            <div class="detail-section-title">📖 根拠・参考</div>
            <div class="detail-text reference">${linkify(r.reference) || '<span class="none">（未記入）</span>'}</div>
        </div>
        ${tags ? `<div class="record-tags">${tags}</div>` : ''}
    `;
    document.getElementById('detailModal').classList.add('open');
}

function closeDetail() {
    document.getElementById('detailModal').classList.remove('open');
    state.detailId = null;
}

function editRecord() {
    if (!state.detailId) return;
    document.getElementById('detailModal').classList.remove('open');
    openForm(state.detailId);
}

function deleteRecord() {
    const r = findRecord(state.detailId);
    if (!r) return;
    if (!confirm(`「${r.title}」を削除します。よろしいですか？\n（この操作は元に戻せません）`)) return;
    records = records.filter(x => x.id !== r.id);
    save();
    closeDetail();
    render();
    toast('相談を削除しました');
}

function duplicateRecord() {
    const r = findRecord(state.detailId);
    if (!r) return;
    closeDetail();
    openForm();
    // 新規フォームに内容を複写（相談日は今日）
    document.getElementById('f-category').value = r.category;
    document.getElementById('f-client').value = r.client;
    document.getElementById('f-staff').value = r.staff;
    document.getElementById('f-title').value = r.title + '（複製）';
    document.getElementById('f-question').value = r.question;
    document.getElementById('f-answer').value = r.answer;
    document.getElementById('f-reference').value = r.reference;
    document.getElementById('f-tags').value = (r.tags || []).join(', ');
    document.getElementById('f-favorite').checked = !!r.favorite;
}

function copyAnswer() {
    const r = findRecord(state.detailId);
    if (!r) return;
    const text = `【${r.category}】${r.title}\n\n■相談内容\n${r.question}\n\n■回答・対応\n${r.answer || '（未記入）'}${r.reference ? '\n\n■根拠・参考\n' + r.reference : ''}`;
    navigator.clipboard.writeText(text)
        .then(() => toast('相談と回答をコピーしました'))
        .catch(() => toast('コピーに失敗しました'));
}

function toggleFavorite(id) {
    const r = findRecord(id);
    if (!r) return;
    r.favorite = !r.favorite;
    r.updatedAt = new Date().toISOString();
    save();
    render();
}

// ---------------- エクスポート / インポート ----------------

function exportJSON() {
    const payload = { app: 'soudan-kobo', version: 1, exportedAt: new Date().toISOString(), records };
    downloadFile(JSON.stringify(payload, null, 2), `税務相談アーカイブ_${todayStr()}.json`, 'application/json');
    toast(`${records.length}件をJSONでエクスポートしました`);
}

function exportCSV() {
    const headers = ['相談日', '税目', 'タイトル', '顧問先・相談者', '担当者', '相談内容', '回答・対応', '根拠・参考', 'タグ', 'よく使う', '作成日時', '更新日時'];
    const rows = records.map(r => [
        r.date, r.category, r.title, r.client, r.staff, r.question, r.answer, r.reference,
        (r.tags || []).join('、'), r.favorite ? '★' : '', r.createdAt || '', r.updatedAt || '',
    ]);
    const csv = '\uFEFF' + [headers, ...rows]
        .map(row => row.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','))
        .join('\r\n');
    downloadFile(csv, `税務相談アーカイブ_${todayStr()}.csv`, 'text/csv');
    toast(`${records.length}件をCSVでエクスポートしました`);
}

function importJSON(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const parsed = JSON.parse(reader.result);
            const incoming = Array.isArray(parsed) ? parsed : parsed.records;
            if (!Array.isArray(incoming)) throw new Error('形式が不正です');
            let added = 0, updated = 0, skipped = 0;
            const byId = new Map(records.map(r => [r.id, r]));
            for (const raw of incoming) {
                const rec = sanitizeRecord(raw);
                if (!rec) { skipped++; continue; }
                const existing = byId.get(rec.id);
                if (!existing) {
                    records.push(rec); byId.set(rec.id, rec); added++;
                } else if ((rec.updatedAt || '') > (existing.updatedAt || '')) {
                    Object.assign(existing, rec); updated++;
                } else {
                    skipped++;
                }
            }
            save();
            render();
            toast(`インポート完了：追加${added}件・更新${updated}件・スキップ${skipped}件`);
        } catch (e) {
            toast('インポートに失敗しました：JSONファイルの形式をご確認ください');
        }
    };
    reader.readAsText(file, 'utf-8');
}

function sanitizeRecord(raw) {
    if (!raw || typeof raw !== 'object' || !raw.title) return null;
    const str = v => (typeof v === 'string' ? v : '');
    return {
        id: str(raw.id) || newId(),
        date: str(raw.date),
        category: CATEGORIES.some(c => c.key === raw.category) ? raw.category : 'その他',
        client: str(raw.client),
        staff: str(raw.staff),
        title: str(raw.title),
        question: str(raw.question),
        answer: str(raw.answer),
        reference: str(raw.reference),
        tags: Array.isArray(raw.tags) ? raw.tags.filter(t => typeof t === 'string') : [],
        favorite: !!raw.favorite,
        createdAt: str(raw.createdAt) || new Date().toISOString(),
        updatedAt: str(raw.updatedAt) || new Date().toISOString(),
    };
}

function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime + ';charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
}

// ---------------- ユーティリティ ----------------

function esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// onclick属性内のJS文字列リテラル用エスケープ（jsStr→escの順で適用する）
function jsStr(s) {
    return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// URLをリンク化（それ以外はエスケープ）
function linkify(text) {
    if (!text) return '';
    const parts = String(text).split(/(https?:\/\/[^\s<>"']+)/g);
    return parts.map((p, i) =>
        i % 2 === 1 ? `<a href="${esc(p)}" target="_blank" rel="noopener noreferrer">${esc(p)}</a>` : esc(p)
    ).join('');
}

function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDate(s) {
    if (!s) return '未設定';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? `${m[1]}/${m[2]}/${m[3]}` : s;
}

let toastTimer = null;
function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

// モーダル外クリック・Escで閉じる
document.addEventListener('click', e => {
    if (e.target.id === 'formModal') closeForm();
    if (e.target.id === 'detailModal') closeDetail();
});
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        if (document.getElementById('formModal').classList.contains('open')) closeForm();
        else if (document.getElementById('detailModal').classList.contains('open')) closeDetail();
    }
});

// ---------------- サンプルデータ（初回のみ） ----------------

function sampleRecords() {
    const t = '2026-07-01T09:00:00.000Z';
    return [
        {
            id: 'sample01', date: '2026-06-12', category: '消費税',
            client: '株式会社サンプル商事', staff: '山田',
            title: '免税事業者への支払に係るインボイス経過措置の扱い',
            question: '仕入先に免税事業者がいる場合、インボイスがなくても仕入税額控除はできますか？経過措置の割合と期限を教えてほしい。',
            answer: '免税事業者等からの課税仕入れについては経過措置があり、令和8年9月30日までは仕入税額相当額の80%、令和8年10月1日から令和11年9月30日までは50%を控除可能です。適用には区分記載請求書等と同様の事項が記載された請求書等の保存、および帳簿に経過措置適用の旨の記載が必要です。',
            reference: '28年改正法附則52・53、国税庁インボイスQ&A 問113\nhttps://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice.htm',
            tags: ['インボイス', '経過措置', '仕入税額控除'], favorite: true, createdAt: t, updatedAt: t,
        },
        {
            id: 'sample02', date: '2026-05-28', category: '法人税',
            client: '株式会社サンプル工業', staff: '佐藤',
            title: '30万円未満の少額減価償却資産の特例の適用可否',
            question: '中小企業ですが、25万円のパソコンを10台購入しました。全額を購入年度の損金にできますか？',
            answer: '中小企業者等の少額減価償却資産の特例により、取得価額30万円未満の資産は年間合計300万円まで即時損金算入が可能です。25万円×10台=250万円は限度内のため全額損金算入できます。適用には明細書（別表16(7)）の添付が必要です。なお償却資産税（固定資産税）の申告対象にはなる点に注意してください。',
            reference: '措法67条の5、国税庁タックスアンサー No.5408',
            tags: ['少額減価償却資産', '中小企業', '損金算入'], favorite: true, createdAt: t, updatedAt: t,
        },
        {
            id: 'sample03', date: '2026-05-15', category: '相続税',
            client: '個人 A様', staff: '山田',
            title: '小規模宅地等の特例（同居親族の判定）',
            question: '被相続人と同居していた長男が自宅の土地を相続します。小規模宅地等の特例は使えますか？申告期限まで住み続ける必要はありますか？',
            answer: '特定居住用宅地等として330㎡まで80%減額が可能です。同居親族が取得する場合、相続開始時から申告期限まで引き続きその家屋に居住し、かつ宅地を保有していることが要件です。申告期限前に売却・転居すると適用できなくなるため注意が必要です。特例適用には相続税申告書の提出が必須です（納税額が0でも申告要）。',
            reference: '措法69条の4、国税庁タックスアンサー No.4124',
            tags: ['小規模宅地', '特定居住用', '同居要件'], favorite: false, createdAt: t, updatedAt: t,
        },
        {
            id: 'sample04', date: '2026-04-22', category: '所得税',
            client: '個人事業主 B様', staff: '鈴木',
            title: '自宅兼事務所の家賃の必要経費按分',
            question: '賃貸マンションの一室を事務所として使っています。家賃はどこまで経費にできますか？',
            answer: '業務使用割合に応じた按分計算により必要経費に算入できます。按分基準は使用面積割合が一般的で、使用時間で補正する場合もあります。合理的な基準と計算根拠（間取り図・面積計算）を保存しておくことが重要です。なお生計を一にする親族に支払う家賃は必要経費になりません（所法56条）。',
            reference: '所法45条、所基通45-2、国税庁タックスアンサー No.2210',
            tags: ['家事按分', '必要経費', '個人事業主'], favorite: false, createdAt: t, updatedAt: t,
        },
        {
            id: 'sample05', date: '2026-04-10', category: '贈与税',
            client: '個人 C様', staff: '佐藤',
            title: '相続時精算課税制度の基礎控除110万円の新設後の取扱い',
            question: '相続時精算課税を選択した場合でも、毎年110万円までは贈与税がかからないと聞きました。暦年贈与とどちらが有利ですか？',
            answer: '令和6年以降、相続時精算課税にも年110万円の基礎控除が新設され、基礎控除以下の贈与は申告不要かつ相続財産への加算も不要です。一方、暦年課税は相続開始前7年以内の贈与が相続財産に加算されます（経過措置あり）。高齢の親からの贈与では精算課税の基礎控除枠が有利になるケースが多いですが、一度選択すると暦年課税に戻れない点、贈与財産は相続時に贈与時価額で加算される点を説明のうえ選択してもらう必要があります。',
            reference: '相法21条の11の2・21条の15、国税庁タックスアンサー No.4103・No.4161',
            tags: ['相続時精算課税', '暦年贈与', '基礎控除'], favorite: true, createdAt: t, updatedAt: t,
        },
        {
            id: 'sample06', date: '2026-03-18', category: '源泉所得税',
            client: '株式会社サンプル企画', staff: '鈴木',
            title: 'フリーランスのデザイナーへの支払に係る源泉徴収',
            question: '個人のデザイナーにロゴ制作費11万円（税込）を支払います。源泉徴収は必要ですか？消費税は含めて計算しますか？',
            answer: 'デザインの報酬は源泉徴収の対象です（所法204条1項1号）。支払金額が100万円以下の部分は10.21%を源泉徴収します。請求書で報酬10万円と消費税1万円が明確に区分されている場合は税抜金額（10万円）を基礎として計算して差し支えありません。徴収した税額は原則翌月10日までに納付します（納期の特例適用時は年2回）。',
            reference: '所法204条・205条、消費税の取扱いは平元直法6-1（源泉所得税関係）',
            tags: ['報酬', '源泉徴収', 'デザイン料'], favorite: false, createdAt: t, updatedAt: t,
        },
        {
            id: 'sample07', date: '2026-02-25', category: '印紙税',
            client: '株式会社サンプル建設', staff: '山田',
            title: '電子契約書に印紙は必要か',
            question: '工事請負契約を電子契約（PDF＋電子署名）で締結する場合、収入印紙は必要ですか？',
            answer: '印紙税は「文書」の作成に対して課税されるため、電磁的記録により作成・交付される電子契約書は課税文書に該当せず、印紙は不要です。ただし電子契約の後に紙で契約書を作成・調印した場合は、その紙の文書が課税対象になります。',
            reference: '印紙税法2条・3条、国税庁質疑応答事例（コミットメントライン契約に関して作成する文書等）',
            tags: ['電子契約', '請負契約'], favorite: false, createdAt: t, updatedAt: t,
        },
        {
            id: 'sample08', date: '2026-01-20', category: '年末調整',
            client: '株式会社サンプル物流', staff: '佐藤',
            title: '中途入社者の年末調整（前職の源泉徴収票が未提出）',
            question: '12月に入社した社員が前職の源泉徴収票を提出してくれません。年末調整はどうすればよいですか？',
            answer: '前職の給与を合算しなければ年末調整はできません。源泉徴収票の提出が受けられない場合、その社員については年末調整を行わず、本人に確定申告をしてもらう必要があります。前職分を含めずに年末調整を行うことはできない点を本人に説明してください。',
            reference: '所法190条、所基通190-2',
            tags: ['中途入社', '源泉徴収票', '確定申告'], favorite: false, createdAt: t, updatedAt: t,
        },
    ];
}

init();
