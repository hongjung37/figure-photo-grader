// static/js/compare_view.js - 1:1 Photo Comparison View, Filmstrip & Visual Picker Modal

function _cmpEscapeHtml(str) {
  if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function populateCompareSelects() {
  const selA = document.getElementById('comp-a-select');
  const selB = document.getElementById('comp-b-select');
  if (!selA || !selB) return;
  const dataList = getInsightsSourceList();
  if (!dataList.length) {
    selA.innerHTML = '<option value="">(비교할 사진 없음)</option>';
    selB.innerHTML = '<option value="">(비교할 사진 없음)</option>';
    return;
  }
  const prevA = selA.value;
  const prevB = selB.value;
  const options = dataList.map(d => `<option value="${d.id}">${_cmpEscapeHtml(d.filename)} (${(d.final_score || 0).toFixed(1)}점 - ${_cmpEscapeHtml(d.grade || '-')})</option>`).join('');
  selA.innerHTML = options;
  selB.innerHTML = options;

  const hasPrevA = dataList.some(d => String(d.id) === String(prevA));
  const hasPrevB = dataList.some(d => String(d.id) === String(prevB));

  if (hasPrevA) {
    selA.value = prevA;
  } else {
    selA.selectedIndex = 0;
  }

  if (hasPrevB) {
    selB.value = prevB;
  } else if (dataList.length > 1) {
    selB.selectedIndex = 1;
  } else {
    selB.selectedIndex = 0;
  }
}

let compareActiveSlot = 'b'; // 'a' | 'b' — which slot filmstrip/arrow keys move
let comparePickerSlot = 'a'; // 'a' | 'b' — slot currently being picked in modal
let comparePickerFilter = 'all'; // 'all' | 'burst' | 'top' | 'rated'

function getCompareBurstGroups(dataList) {
  const map = new Map();
  (dataList || []).forEach(it => {
    if (!it.is_burst || !it.burst_group_id) return;
    if (!map.has(it.burst_group_id)) map.set(it.burst_group_id, []);
    map.get(it.burst_group_id).push(it);
  });
  const groups = [];
  map.forEach((items, gid) => {
    if (items.length < 2) return;
    items.sort((x, y) => (y.final_score || 0) - (x.final_score || 0));
    groups.push({ id: gid, items, label: items[0].filename });
  });
  return groups;
}

function renderCompareToolbar(a, b, dataList) {
  const toolbar = document.getElementById('compare-toolbar');
  if (!toolbar) return;

  const diff = (a.final_score || 0) - (b.final_score || 0);
  const diffLabel = Math.abs(diff) < 0.05
    ? '동점'
    : (diff > 0 ? `A +${diff.toFixed(1)}` : `B +${Math.abs(diff).toFixed(1)}`);

  const burstGroups = getCompareBurstGroups(dataList).slice(0, 6);
  const burstRowHtml = burstGroups.length ? `
    <div class="ed-cmp-burst-row">
      <span class="ed-cmp-burst-lbl">연사 빠른 비교</span>
      <div class="ed-cmp-burst-chips">
        ${burstGroups.map((g, idx) => {
          const isCurrent = (g.items.some(it => it.id === a.id) && g.items.some(it => it.id === b.id));
          return `
            <button type="button" class="ed-cmp-burst-chip ${isCurrent ? 'active' : ''}"
                    data-burst-id="${_cmpEscapeHtml(g.id)}"
                    onclick="loadBurstPairToCompare(this.dataset.burstId)"
                    title="${_cmpEscapeHtml(g.items[0].filename)} 외 ${g.items.length - 1}장 — 상위 2장 즉시 비교">
              세트 ${idx + 1} · ${g.items.length}장
            </button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const slotCard = (item, slot, roleLabel) => `
    <button type="button" class="ed-cmp-slot ${compareActiveSlot === slot ? 'is-target' : ''}" onclick="openComparePicker('${slot}')" title="클릭하여 ${roleLabel} 변경">
      <img src="/api/image/${item.id}" alt="${_cmpEscapeHtml(item.filename || '')}" class="ed-cmp-slot-thumb">
      <div class="ed-cmp-slot-info">
        <div class="ed-cmp-slot-role">
          <span class="ed-cmp-slot-badge is-${slot}">${slot.toUpperCase()}</span>
          <span>${roleLabel}</span>
        </div>
        <div class="ed-cmp-slot-name">${_cmpEscapeHtml(item.filename || '')}</div>
        <div class="ed-cmp-slot-meta">${(item.final_score || 0).toFixed(1)}점${item.user_score !== null && item.user_score !== undefined ? ` · 내 ${item.user_score.toFixed(1)}` : ''}</div>
      </div>
      <span class="ed-cmp-slot-change">변경</span>
    </button>
  `;

  toolbar.innerHTML = `
    <div class="ed-cmp-slots-row">
      ${slotCard(a, 'a', '기준컷')}
      <div class="ed-cmp-center">
        <button type="button" class="ed-cmp-swap-btn" onclick="swapCompareSlots()" title="A와 B 자리 바꾸기 (단축키 S)">⇄</button>
        <span class="ed-cmp-center-delta ${diff > 0.05 ? 'is-a' : (diff < -0.05 ? 'is-b' : '')}">${diffLabel}</span>
      </div>
      ${slotCard(b, 'b', '비교컷')}
    </div>
    ${burstRowHtml}
  `;
}

function renderCompareFilmstrip(a, b, dataList) {
  const strip = document.getElementById('compare-filmstrip');
  if (!strip) return;

  strip.innerHTML = dataList.map(item => {
    const isA = item.id === a.id;
    const isB = item.id === b.id;
    const badges = [];
    if (isA) badges.push('<span class="ed-cmp-strip-badge is-a">A</span>');
    if (isB) badges.push('<span class="ed-cmp-strip-badge is-b">B</span>');
    return `
      <button type="button" class="ed-cmp-strip-item ${isA ? 'is-a' : ''} ${isB ? 'is-b' : ''}"
              data-cmp-id="${item.id}"
              onclick="selectCompareFilmstripItem(${item.id})"
              title="${_cmpEscapeHtml(item.filename)} (${(item.final_score || 0).toFixed(1)}점) — 클릭 시 ${compareActiveSlot.toUpperCase()} 슬롯에 적용">
        <img src="/api/image/${item.id}" alt="${_cmpEscapeHtml(item.filename)}" loading="lazy">
        ${badges.join('')}
        <span class="ed-cmp-strip-score">${(item.final_score || 0).toFixed(1)}</span>
      </button>
    `;
  }).join('');

  const targetId = compareActiveSlot === 'a' ? a.id : b.id;
  const activeEl = strip.querySelector(`[data-cmp-id="${targetId}"]`);
  if (activeEl && typeof activeEl.scrollIntoView === 'function') {
    activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
}

function setCompareActiveSlot(slot) {
  compareActiveSlot = slot === 'a' ? 'a' : 'b';
  const btnA = document.getElementById('cmp-target-a');
  const btnB = document.getElementById('cmp-target-b');
  if (btnA && btnA.classList) btnA.classList.toggle('active', compareActiveSlot === 'a');
  if (btnB && btnB.classList) btnB.classList.toggle('active', compareActiveSlot === 'b');
  updateComparison();
}

function assignCompareSlot(slot, id) {
  const sel = document.getElementById(slot === 'a' ? 'comp-a-select' : 'comp-b-select');
  if (sel) sel.value = String(id);
  updateComparison();
}

function selectCompareFilmstripItem(id) {
  assignCompareSlot(compareActiveSlot, id);
}

function swapCompareSlots() {
  const selA = document.getElementById('comp-a-select');
  const selB = document.getElementById('comp-b-select');
  if (!selA || !selB) return;
  const tmp = selA.value;
  selA.value = selB.value;
  selB.value = tmp;
  updateComparison();
}

function loadBurstPairToCompare(groupId) {
  const dataList = getInsightsSourceList();
  const items = dataList
    .filter(it => it.burst_group_id === groupId)
    .sort((x, y) => (y.final_score || 0) - (x.final_score || 0));
  if (items.length < 2) return;
  const selA = document.getElementById('comp-a-select');
  const selB = document.getElementById('comp-b-select');
  if (selA) selA.value = String(items[0].id);
  if (selB) selB.value = String(items[1].id);
  updateComparison();
}

function stepCompareFilmstrip(dir) {
  const dataList = getInsightsSourceList();
  if (!dataList.length) return;
  const sel = document.getElementById(compareActiveSlot === 'a' ? 'comp-a-select' : 'comp-b-select');
  const currId = sel ? parseInt(sel.value, 10) : NaN;
  const idx = dataList.findIndex(d => d.id === currId);
  const startIdx = idx >= 0 ? idx : 0;
  const nextIdx = (startIdx + dir + dataList.length) % dataList.length;
  assignCompareSlot(compareActiveSlot, dataList[nextIdx].id);
}

function openCompareWithPair(idA, idB) {
  if (typeof switchView === 'function') {
    switchView('compare');
  }
  const selA = document.getElementById('comp-a-select');
  const selB = document.getElementById('comp-b-select');
  populateCompareSelects();
  if (selA && idA !== undefined && idA !== null) selA.value = String(idA);
  if (selB && idB !== undefined && idB !== null) selB.value = String(idB);
  updateComparison();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openComparePicker(slot) {
  comparePickerSlot = slot === 'b' ? 'b' : 'a';
  const modal = document.getElementById('compare-picker-modal');
  const title = document.getElementById('cmp-picker-title');
  if (title) {
    title.textContent = comparePickerSlot === 'a' ? '사진 A (기준컷) 선택' : '사진 B (비교컷) 선택';
  }
  const searchEl = document.getElementById('cmp-picker-search');
  if (searchEl) searchEl.value = '';
  comparePickerFilter = 'all';
  const filterWrap = document.getElementById('cmp-picker-filters');
  if (filterWrap && filterWrap.querySelectorAll) {
    filterWrap.querySelectorAll('button').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-cmp-filter') === 'all');
    });
  }
  if (modal) modal.style.display = 'flex';
  renderComparePickerGrid();
  if (searchEl && typeof searchEl.focus === 'function') {
    setTimeout(() => searchEl.focus(), 40);
  }
}

function closeComparePicker(event) {
  if (event && event.target && event.target.id !== 'compare-picker-modal') return;
  const modal = document.getElementById('compare-picker-modal');
  if (modal) modal.style.display = 'none';
}

function setComparePickerFilter(mode) {
  comparePickerFilter = mode || 'all';
  const container = document.getElementById('cmp-picker-filters');
  if (container && container.querySelectorAll) {
    container.querySelectorAll('button').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-cmp-filter') === comparePickerFilter);
    });
  }
  renderComparePickerGrid();
}

function renderComparePickerGrid() {
  const grid = document.getElementById('cmp-picker-grid');
  if (!grid) return;

  const searchEl = document.getElementById('cmp-picker-search');
  const sortEl = document.getElementById('cmp-picker-sort');
  const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
  const sortMode = sortEl ? sortEl.value : 'score_desc';

  const selA = document.getElementById('comp-a-select');
  const selB = document.getElementById('comp-b-select');
  const idA = selA ? parseInt(selA.value, 10) : NaN;
  const idB = selB ? parseInt(selB.value, 10) : NaN;

  let list = [...getInsightsSourceList()];
  if (comparePickerFilter === 'burst') list = list.filter(it => it.is_burst);
  else if (comparePickerFilter === 'top') list = list.filter(it => (it.final_score || 0) >= 8.0);
  else if (comparePickerFilter === 'rated') list = list.filter(it => it.user_score !== null && it.user_score !== undefined);
  if (q) list = list.filter(it => (it.filename || '').toLowerCase().includes(q));

  if (sortMode === 'score_desc') list.sort((x, y) => (y.final_score || 0) - (x.final_score || 0));
  else if (sortMode === 'captured_desc') list.sort((x, y) => String(y.captured_at || '').localeCompare(String(x.captured_at || '')));
  else if (sortMode === 'newest') list.sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || '')));
  else if (sortMode === 'name') list.sort((x, y) => String(x.filename || '').localeCompare(String(y.filename || '')));

  if (!list.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:48px;color:var(--muted);font-size:0.86rem;">조건에 맞는 사진이 없습니다.</div>';
    return;
  }

  grid.innerHTML = list.map(it => {
    const isA = it.id === idA;
    const isB = it.id === idB;
    return `
      <button type="button" class="ed-cmp-pick-card ${isA ? 'is-a' : ''} ${isB ? 'is-b' : ''}"
              onclick="assignCompareSlot('${comparePickerSlot}', ${it.id}); closeComparePicker();">
        <div class="ed-cmp-pick-thumb-wrap">
          <img src="/api/image/${it.id}" alt="${_cmpEscapeHtml(it.filename)}" loading="lazy">
          ${isA ? '<span class="ed-cmp-strip-badge is-a">A</span>' : ''}
          ${isB ? `<span class="ed-cmp-strip-badge is-b" ${isA ? 'style="left:32px;"' : ''}>B</span>` : ''}
        </div>
        <div class="ed-cmp-pick-meta">
          <span class="ed-cmp-pick-name">${_cmpEscapeHtml(it.filename)}</span>
          <strong class="ed-cmp-pick-score">${(it.final_score || 0).toFixed(1)}</strong>
        </div>
      </button>
    `;
  }).join('');
}

function formatCompareDelta(selfVal, otherVal) {
  const d = (Number(selfVal) || 0) - (Number(otherVal) || 0);
  if (Math.abs(d) < 0.05) return '';
  return `<em class="ed-cmp-delta ${d > 0 ? 'is-pos' : 'is-neg'}">${d > 0 ? '+' : ''}${d.toFixed(1)}</em>`;
}

function updateComparison() {
  const selA = document.getElementById('comp-a-select');
  const selB = document.getElementById('comp-b-select');
  const content = document.getElementById('compare-content');
  if (!content) return;

  const dataList = getInsightsSourceList();
  if (!dataList.length) {
    content.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:60px;color:var(--muted)">비교할 사진 데이터가 없습니다. 먼저 사진을 업로드해 분석해주세요.</div>';
    return;
  }

  if (selA && selB && (!selA.options || selA.options.length === 0 || !selA.value)) {
    populateCompareSelects();
  }

  const idA = selA ? parseInt(selA.value) : NaN;
  const idB = selB ? parseInt(selB.value) : NaN;
  const a = dataList.find(d => d.id === idA) || dataList[0];
  const b = dataList.find(d => d.id === idB) || (dataList.length > 1 ? dataList[1] : dataList[0]);
  if (!a || !b) return;

  if (selA && String(selA.value) !== String(a.id)) selA.value = String(a.id);
  if (selB && String(selB.value) !== String(b.id)) selB.value = String(b.id);

  renderCompareToolbar(a, b, dataList);
  renderCompareFilmstrip(a, b, dataList);

  content.innerHTML = [a, b].map((item, idx) => {
    const other = idx === 0 ? b : a;
    const slot = idx === 0 ? 'a' : 'b';
    return `
      <div class="compare-col ed-cmp-col">
        <div class="ed-cmp-col-head">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <span class="ed-cmp-slot-badge is-${slot}">${slot.toUpperCase()}</span>
            <h3 class="ed-cmp-col-title">${_cmpEscapeHtml(item.filename)}</h3>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <span class="score-grade" title="${_cmpEscapeHtml(item.grade || '-')}">${_cmpEscapeHtml(typeof formatShortGrade === 'function' ? formatShortGrade(item.grade, item.final_score) : (item.grade || '-'))}</span>
            <button type="button" class="ed-cmp-col-change" onclick="openComparePicker('${slot}')">변경</button>
          </div>
        </div>
        <img class="compare-img" src="/api/image/${item.id}" alt="${_cmpEscapeHtml(item.filename)}" onclick="openDetailModal(${item.id})" style="cursor:zoom-in;" title="클릭하여 원본 상세 보기">
        <div class="ed-cmp-total-row">
          <span class="ed-cmp-total-lbl">종합 점수</span>
          <div style="display:flex;align-items:baseline;gap:6px;">
            ${formatCompareDelta(item.final_score, other.final_score)}
            <strong class="ed-cmp-total-val">${(item.final_score || 0).toFixed(1)}<small> / 10</small></strong>
          </div>
        </div>
        <div class="mini-scores ed-cmp-mini-scores">
          <div><span>구도</span><strong>${(item.composition_score || 0).toFixed(1)}${formatCompareDelta(item.composition_score, other.composition_score)}</strong></div>
          <div><span>조명</span><strong>${(item.lighting_score || 0).toFixed(1)}${formatCompareDelta(item.lighting_score, other.lighting_score)}</strong></div>
          <div><span>색감</span><strong>${(item.color_score || 0).toFixed(1)}${formatCompareDelta(item.color_score, other.color_score)}</strong></div>
          <div><span>기술</span><strong>${(item.technique_score || 0).toFixed(1)}${formatCompareDelta(item.technique_score, other.technique_score)}</strong></div>
        </div>
        <div class="final-reason-box">
          <b>총평</b> ${_cmpEscapeHtml(item.final_reason || '')}
        </div>
        <div class="strengths-box">
          <h4>강점</h4>
          <ul>${(item.strengths || []).map(s => `<li>${_cmpEscapeHtml(s)}</li>`).join('')}</ul>
        </div>
        <div class="improvements-box" style="margin-top:8px;">
          <h4>보완점</h4>
          <ul>${(item.improvements || []).map(i => `<li>${_cmpEscapeHtml(i)}</li>`).join('')}</ul>
        </div>
        ${item.cross_check_opinion ? `
          <div class="cross-check-compare-box">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <b class="cross-check-comp-title">${/gemini/i.test(item.cross_check_opinion.model || '') ? 'Gemini' : 'OpenAI'} 크로스 체크 (${_cmpEscapeHtml(item.cross_check_opinion.model || (/gemini/i.test(item.cross_check_opinion.model || '') ? 'Gemini Flash-Lite' : 'GPT-6 Luna'))})</b>
              <strong class="cross-check-comp-score">${item.cross_check_opinion.score !== undefined && item.cross_check_opinion.score !== null ? Number(item.cross_check_opinion.score).toFixed(1) : '-'}점</strong>
            </div>
            <div class="cross-check-comp-reason">${_cmpEscapeHtml(item.cross_check_opinion.reason || '')}</div>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

// Global exports
window.populateCompareSelects = populateCompareSelects;
window.updateComparison = updateComparison;
window.setCompareActiveSlot = setCompareActiveSlot;
window.assignCompareSlot = assignCompareSlot;
window.selectCompareFilmstripItem = selectCompareFilmstripItem;
window.swapCompareSlots = swapCompareSlots;
window.loadBurstPairToCompare = loadBurstPairToCompare;
window.stepCompareFilmstrip = stepCompareFilmstrip;
window.openCompareWithPair = openCompareWithPair;
window.openComparePicker = openComparePicker;
window.closeComparePicker = closeComparePicker;
window.setComparePickerFilter = setComparePickerFilter;
window.renderComparePickerGrid = renderComparePickerGrid;
