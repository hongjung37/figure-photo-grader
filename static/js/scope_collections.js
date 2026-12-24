// static/js/scope_collections.js - Virtual Collections, Date Scope & Filter Drawers

// --- Collection Scope & Batch Selection Helpers (Phase 2) ---
function isCollectionScopeActive() {
  return Boolean(currentCollectionFilter && currentCollectionFilter !== 'all');
}
window.isCollectionScopeActive = isCollectionScopeActive;

function matchCollectionScope(item) {
  if (!item) return false;
  if (!currentCollectionFilter || currentCollectionFilter === 'all') return true;
  const cids = Array.isArray(item.collection_ids) ? item.collection_ids.map(Number) : [];
  if (currentCollectionFilter === 'unassigned' || currentCollectionFilter === 'uncollected') {
    return cids.length === 0;
  }
  const targetId = parseInt(currentCollectionFilter, 10);
  if (Number.isNaN(targetId)) return true;
  return cids.includes(targetId);
}
window.matchCollectionScope = matchCollectionScope;

function getCollectionNameById(cid) {
  const num = Number(cid);
  const found = (allCollections || []).find(c => Number(c.id) === num);
  return found ? found.name : `컬렉션 #${cid}`;
}
window.getCollectionNameById = getCollectionNameById;

// --- Date Scope Helpers (Phase 1) ---
function toLocalDateStr(isoStr) {
  if (!isoStr) return null;
  const s = String(isoStr).trim();
  if (!s) return null;
  // Naive ISO date/datetime (like EXIF DateTimeOriginal '2026-11-01T14:23:05') is already camera local date
  if (/^\d{4}-\d{2}-\d{2}/.test(s) && !/(Z|[+-]\d{2}:?\d{2})$/.test(s.slice(10))) {
    return s.slice(0, 10);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getItemDateStr(item, basis) {
  if (!item) return null;
  const b = basis || currentDateBasis || 'smart';
  const cap = toLocalDateStr(item.captured_at);
  const cre = toLocalDateStr(item.created_at);
  if (b === 'captured') return cap;
  if (b === 'created') return cre;
  return cap || cre;
}
window.getItemDateStr = getItemDateStr;

function isDateOnlyScopeActive() {
  return currentDatePreset !== 'all' || Boolean(currentDateFrom) || Boolean(currentDateTo);
}

function isDateScopeActive() {
  return isCollectionScopeActive() || isDateOnlyScopeActive();
}
window.isDateScopeActive = isDateScopeActive;

function matchDateScope(item) {
  if (!item) return false;
  if (currentDatePreset === 'missing_exif') {
    return !toLocalDateStr(item.captured_at);
  }
  if (!isDateOnlyScopeActive()) return true;
  const dStr = getItemDateStr(item, currentDateBasis);
  if (!dStr) return false;
  if (currentDateFrom && dStr < currentDateFrom) return false;
  if (currentDateTo && dStr > currentDateTo) return false;
  return true;
}
window.matchDateScope = matchDateScope;

function matchGlobalScope(item) {
  return matchCollectionScope(item) && matchDateScope(item);
}
window.matchGlobalScope = matchGlobalScope;

function getScopedData(sourceList) {
  const src = Array.isArray(sourceList) ? sourceList : (Array.isArray(allData) ? allData : []);
  if (!isDateScopeActive()) return src;
  return src.filter(matchGlobalScope);
}
window.getScopedData = getScopedData;

function getDateScopeLabel() {
  const parts = [];
  if (isCollectionScopeActive()) {
    if (currentCollectionFilter === 'unassigned') {
      parts.push('🗂️ 미분류 사진');
    } else {
      parts.push(`🗂️ 컬렉션: ${getCollectionNameById(currentCollectionFilter)}`);
    }
  }
  if (isDateOnlyScopeActive()) {
    const basisLabel = currentDateBasis === 'captured' ? '촬영일' : (currentDateBasis === 'created' ? '분석일' : '스마트');
    if (currentDatePreset === 'missing_exif') {
      parts.push('EXIF 촬영일 미기록');
    } else if (currentDateFrom && currentDateTo && currentDateFrom === currentDateTo) {
      parts.push(`${basisLabel}: ${currentDateFrom} 단일 세션`);
    } else if (currentDateFrom && currentDateTo) {
      parts.push(`${basisLabel}: ${currentDateFrom} ~ ${currentDateTo}`);
    } else if (currentDateFrom) {
      parts.push(`${basisLabel}: ${currentDateFrom} 이후`);
    } else if (currentDateTo) {
      parts.push(`${basisLabel}: ~ ${currentDateTo} 이전`);
    }
  }
  return parts.length ? parts.join(' · ') : '전체 기간';
}
window.getDateScopeLabel = getDateScopeLabel;

function formatTodayOffset(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - (daysAgo || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function setDateBasis(basis) {
  currentDateBasis = (basis === 'captured' || basis === 'created') ? basis : 'smart';
  window.currentDateBasis = currentDateBasis;
  ['smart', 'captured', 'created'].forEach(k => {
    const btn = document.getElementById(`date-basis-${k}`);
    if (btn) btn.classList.toggle('active', k === currentDateBasis);
  });
  applyDateScopeChange();
}
window.setDateBasis = setDateBasis;

function setDatePreset(preset, btn) {
  currentDatePreset = preset || 'all';
  window.currentDatePreset = currentDatePreset;
  const today = formatTodayOffset(0);
  if (currentDatePreset === 'all' || currentDatePreset === 'missing_exif') {
    currentDateFrom = '';
    currentDateTo = '';
  } else if (currentDatePreset === 'today') {
    currentDateFrom = today;
    currentDateTo = today;
  } else if (currentDatePreset === '7d') {
    currentDateFrom = formatTodayOffset(6);
    currentDateTo = today;
  } else if (currentDatePreset === '30d') {
    currentDateFrom = formatTodayOffset(29);
    currentDateTo = today;
  } else if (currentDatePreset === 'this_month') {
    currentDateFrom = `${today.slice(0, 7)}-01`;
    currentDateTo = today;
  }
  const fromEl = document.getElementById('date-scope-from');
  const toEl = document.getElementById('date-scope-to');
  if (fromEl) fromEl.value = currentDateFrom;
  if (toEl) toEl.value = currentDateTo;
  applyDateScopeChange();
}
window.setDatePreset = setDatePreset;

function onCustomDateRangeChange() {
  const fromEl = document.getElementById('date-scope-from');
  const toEl = document.getElementById('date-scope-to');
  currentDateFrom = fromEl ? (fromEl.value || '').trim() : '';
  currentDateTo = toEl ? (toEl.value || '').trim() : '';
  if (!currentDateFrom && !currentDateTo) {
    currentDatePreset = 'all';
  } else if (currentDateFrom && currentDateTo && currentDateFrom === currentDateTo) {
    currentDatePreset = 'session';
  } else {
    currentDatePreset = 'custom';
  }
  applyDateScopeChange();
}
window.onCustomDateRangeChange = onCustomDateRangeChange;

function selectDateSession(dateStr) {
  if (!dateStr) return;
  if (currentDatePreset === 'session' && currentDateFrom === dateStr && currentDateTo === dateStr) {
    clearDateScope();
    return;
  }
  currentDatePreset = 'session';
  currentDateFrom = dateStr;
  currentDateTo = dateStr;
  const fromEl = document.getElementById('date-scope-from');
  const toEl = document.getElementById('date-scope-to');
  if (fromEl) fromEl.value = dateStr;
  if (toEl) toEl.value = dateStr;
  applyDateScopeChange();
}
window.selectDateSession = selectDateSession;

function applySessionDateJump(dateStr) {
  if (!dateStr) return;
  currentDateBasis = 'smart';
  ['smart', 'captured', 'created'].forEach(k => {
    const btn = document.getElementById(`date-basis-${k}`);
    if (btn) btn.classList.toggle('active', k === 'smart');
  });
  currentDatePreset = 'session';
  currentDateFrom = dateStr;
  currentDateTo = dateStr;
  const fromEl = document.getElementById('date-scope-from');
  const toEl = document.getElementById('date-scope-to');
  if (fromEl) fromEl.value = dateStr;
  if (toEl) toEl.value = dateStr;
  applyDateScopeChange();
}
window.applySessionDateJump = applySessionDateJump;

function applyCustomDateJump(fromStr, toStr) {
  if (!fromStr || !toStr) return;
  currentDateBasis = 'smart';
  ['smart', 'captured', 'created'].forEach(k => {
    const btn = document.getElementById(`date-basis-${k}`);
    if (btn) btn.classList.toggle('active', k === 'smart');
  });
  currentDatePreset = 'custom';
  currentDateFrom = fromStr;
  currentDateTo = toStr;
  const fromEl = document.getElementById('date-scope-from');
  const toEl = document.getElementById('date-scope-to');
  if (fromEl) fromEl.value = fromStr;
  if (toEl) toEl.value = toStr;
  applyDateScopeChange();
}
window.applyCustomDateJump = applyCustomDateJump;

function clearDateScope() {
  currentCollectionFilter = 'all';
  window.currentCollectionFilter = 'all';
  setDatePreset('all');
}
window.clearDateScope = clearDateScope;

function setCollectionFilter(colKey) {
  const nextVal = String(colKey || 'all');
  if (nextVal !== 'all' && currentCollectionFilter === nextVal) {
    currentCollectionFilter = 'all';
  } else {
    currentCollectionFilter = nextVal;
  }
  window.currentCollectionFilter = currentCollectionFilter;
  applyDateScopeChange();
}
window.setCollectionFilter = setCollectionFilter;

function renderCollectionChips() {
  const container = document.getElementById('collection-scope-chips');
  const manageBtns = document.getElementById('collection-manage-btns');
  const batchSelectEl = document.getElementById('batch-target-collection');
  const removeBtn = document.getElementById('btn-batch-remove-from-col');

  const items = Array.isArray(allData) ? allData : [];
  const cols = Array.isArray(allCollections) ? allCollections : [];
  const unassignedCount = items.filter(it => !Array.isArray(it.collection_ids) || it.collection_ids.length === 0).length;

  const isAll = !currentCollectionFilter || currentCollectionFilter === 'all';
  const isUnassigned = currentCollectionFilter === 'unassigned';
  const isSpecificCol = !isAll && !isUnassigned && /^\d+$/.test(String(currentCollectionFilter));

  if (manageBtns) {
    manageBtns.style.display = isSpecificCol ? 'inline-flex' : 'none';
  }
  if (removeBtn) {
    removeBtn.style.display = isSpecificCol ? 'inline-block' : 'none';
  }

  if (batchSelectEl) {
    const prevVal = batchSelectEl.value;
    let optHtml = '<option value="">담을 컬렉션 선택...</option>';
    cols.forEach(c => {
      optHtml += `<option value="${c.id}">🗂️ ${escapeHtml(c.name)} (${c.count || 0}장)</option>`;
    });
    optHtml += '<option value="__new__">+ 새 컬렉션 만들어 담기...</option>';
    batchSelectEl.innerHTML = optHtml;
    if (prevVal && Array.from(batchSelectEl.options || []).some(o => o.value === prevVal)) {
      batchSelectEl.value = prevVal;
    } else if (isSpecificCol) {
      batchSelectEl.value = String(currentCollectionFilter);
    }
  }

  if (!container) return;

  let html = `
    <button type="button"
            class="filter-btn collection-chip-btn ${isAll ? 'active' : ''}"
            onclick="setCollectionFilter('all')"
            style="padding:3px 10px;font-size:0.75rem;border-radius:999px;">
      전체 사진 (${items.length})
    </button>
    <button type="button"
            class="filter-btn collection-chip-btn ${isUnassigned ? 'active' : ''}"
            onclick="setCollectionFilter('unassigned')"
            style="padding:3px 10px;font-size:0.75rem;border-radius:999px;"
            title="어느 컬렉션에도 속하지 않은 미분류 사진">
      미분류 (${unassignedCount})
    </button>
  `;

  cols.forEach(c => {
    const cid = Number(c.id);
    const colItems = items.filter(it => Array.isArray(it.collection_ids) && it.collection_ids.map(Number).includes(cid));
    const cnt = colItems.length;
    const avg = cnt > 0 ? (colItems.reduce((acc, cur) => acc + Number(cur.final_score || 0), 0) / cnt).toFixed(1) : '-';
    const active = String(currentCollectionFilter) === String(cid);
    html += `
      <button type="button"
              class="filter-btn collection-chip-btn ${active ? 'active' : ''}"
              onclick="setCollectionFilter('${cid}')"
              style="padding:3px 10px;font-size:0.75rem;border-radius:999px;${active ? 'background:#4f46e5;color:#fff;border-color:#4f46e5;font-weight:800;' : ''}"
              title="컬렉션 '${escapeHtml(c.name)}' (${cnt}장 · 평균 ${avg}점) — 클릭 시 이 컬렉션 내부 사진과 통계만 표시">
        ${escapeHtml(c.name)} <span style="opacity:0.72;">${cnt}</span>
      </button>
    `;
  });

  container.innerHTML = html;
}
window.renderCollectionChips = renderCollectionChips;

async function createNewCollectionPrompt(initialIds = []) {
  const name = prompt('새 컬렉션(앨범) 이름을 입력하세요:\n(예: 2026-11 스튜디오A, 50mm 베스트컷, 야외출사 후보)');
  if (!name || !name.trim()) return null;
  try {
    const res = await API.createCollection(name.trim(), '#4f46e5', initialIds);
    if (res && res.success && res.collection) {
      allCollections = Array.isArray(res.collections) ? res.collections : allCollections;
      window.allCollections = allCollections;
      currentCollectionFilter = String(res.collection.id);
      window.currentCollectionFilter = currentCollectionFilter;
      await loadData();
      return res.collection;
    } else {
      alert(res.error || '컬렉션 생성에 실패했습니다.');
    }
  } catch (err) {
    alert(`컬렉션 생성 오류: ${err.message}`);
  }
  return null;
}
window.createNewCollectionPrompt = createNewCollectionPrompt;

async function renameActiveCollectionPrompt() {
  if (!currentCollectionFilter || !/^\d+$/.test(String(currentCollectionFilter))) return;
  const cid = parseInt(currentCollectionFilter, 10);
  const curName = getCollectionNameById(cid);
  const newName = prompt('변경할 컬렉션 이름을 입력하세요:', curName);
  if (!newName || !newName.trim() || newName.trim() === curName) return;
  try {
    const res = await API.renameCollection(cid, newName.trim());
    if (res && res.success) {
      allCollections = Array.isArray(res.collections) ? res.collections : allCollections;
      window.allCollections = allCollections;
      renderCollectionChips();
      updateStats();
      if (typeof currentView !== 'undefined' && currentView === 'insights' && typeof renderTagInsights === 'function') {
        renderTagInsights();
      }
    } else {
      alert(res.error || '이름 변경에 실패했습니다.');
    }
  } catch (err) {
    alert(`컬렉션 이름 변경 오류: ${err.message}`);
  }
}
window.renameActiveCollectionPrompt = renameActiveCollectionPrompt;

async function deleteActiveCollectionConfirm() {
  if (!currentCollectionFilter || !/^\d+$/.test(String(currentCollectionFilter))) return;
  const cid = parseInt(currentCollectionFilter, 10);
  const curName = getCollectionNameById(cid);
  if (!confirm(`컬렉션 '${curName}'을(를) 삭제하시겠습니까?\n\n※ 컬렉션(앨범) 묶음만 해제되며, 원본 사진과 AI 분석 기록은 삭제되지 않습니다.`)) {
    return;
  }
  try {
    const res = await API.deleteCollection(cid);
    if (res && res.success) {
      currentCollectionFilter = 'all';
      window.currentCollectionFilter = 'all';
      await loadData();
    } else {
      alert(res.error || '컬렉션 삭제 실패');
    }
  } catch (err) {
    alert(`컬렉션 삭제 오류: ${err.message}`);
  }
}
window.deleteActiveCollectionConfirm = deleteActiveCollectionConfirm;

async function applyBatchAddToCollection() {
  if (selectedBatchIds.size === 0) {
    alert('먼저 컬렉션에 담을 사진을 1장 이상 선택해 주세요.');
    return;
  }
  const sel = document.getElementById('batch-target-collection');
  const targetVal = sel ? sel.value : '';
  const ids = Array.from(selectedBatchIds);

  if (!targetVal) {
    alert('담을 컬렉션을 드롭다운에서 선택해 주세요.');
    return;
  }
  if (targetVal === '__new__') {
    const created = await createNewCollectionPrompt(ids);
    if (created) {
      selectedBatchIds.clear();
      updateBatchSelectBarUI();
    }
    return;
  }
  try {
    const res = await API.updateCollectionItems(parseInt(targetVal, 10), ids, 'add');
    if (res && res.success) {
      selectedBatchIds.clear();
      updateBatchSelectBarUI();
      await loadData();
    } else {
      alert(res.error || '컬렉션에 사진을 추가하지 못했습니다.');
    }
  } catch (err) {
    alert(`컬렉션 담기 오류: ${err.message}`);
  }
}
window.applyBatchAddToCollection = applyBatchAddToCollection;

async function applyBatchRemoveFromCurrentCollection() {
  if (!currentCollectionFilter || !/^\d+$/.test(String(currentCollectionFilter))) return;
  if (selectedBatchIds.size === 0) {
    alert('현재 컬렉션에서 제외할 사진을 선택해 주세요.');
    return;
  }
  const cid = parseInt(currentCollectionFilter, 10);
  const ids = Array.from(selectedBatchIds);
  try {
    const res = await API.updateCollectionItems(cid, ids, 'remove');
    if (res && res.success) {
      selectedBatchIds.clear();
      updateBatchSelectBarUI();
      await loadData();
    } else {
      alert(res.error || '컬렉션에서 제외하지 못했습니다.');
    }
  } catch (err) {
    alert(`컬렉션 제외 오류: ${err.message}`);
  }
}
window.applyBatchRemoveFromCurrentCollection = applyBatchRemoveFromCurrentCollection;

function renderDateSessionChips() {
  const container = document.getElementById('date-session-chips');
  if (!container) return;
  const sourceItems = (Array.isArray(allData) ? allData : []).filter(matchCollectionScope);
  if (!sourceItems.length) {
    container.innerHTML = '<span style="font-size:0.74rem;color:var(--muted);">데이터 없음</span>';
    return;
  }

  const buckets = {};
  let missingCount = 0;
  sourceItems.forEach(item => {
    const dStr = getItemDateStr(item, currentDateBasis);
    if (!dStr) {
      missingCount += 1;
      return;
    }
    if (!buckets[dStr]) {
      buckets[dStr] = { date: dStr, count: 0, scoreSum: 0 };
    }
    buckets[dStr].count += 1;
    buckets[dStr].scoreSum += Number(item.final_score || 0);
  });

  const sortedDates = Object.values(buckets)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);

  if (!sortedDates.length) {
    container.innerHTML = '<span style="font-size:0.74rem;color:var(--muted);">해당 기준의 날짜 기록이 없습니다</span>';
    return;
  }

  container.innerHTML = sortedDates.map(b => {
    const avg = (b.scoreSum / b.count).toFixed(1);
    const shortDate = b.date.slice(5).replace('-', '/'); // MM/DD
    const isActive = (currentDateFrom === b.date && currentDateTo === b.date && currentDatePreset !== 'missing_exif');
    return `
      <button type="button"
              class="filter-btn date-session-chip ${isActive ? 'active' : ''}"
              onclick="selectDateSession('${b.date}')"
              style="padding:2px 8px;font-size:0.73rem;border-radius:999px;${isActive ? 'background:#4f46e5;color:#fff;border-color:#4f46e5;font-weight:800;' : ''}"
              title="${b.date} 세션 (${b.count}장 · 평균 ${avg}점) — 클릭 시 이 날짜만 분석/필터링">
        📅 ${shortDate} <span style="opacity:0.85;">(${b.count}장 · ★${avg})</span>
      </button>
    `;
  }).join('');
}

let dateScopeDrawerOpen = false;
let advFilterDrawerOpen = false;

function toggleDateScopeDrawer(forceState) {
  dateScopeDrawerOpen = (typeof forceState === 'boolean') ? forceState : !dateScopeDrawerOpen;
  const drawer = document.getElementById('date-scope-drawer');
  const arrow = document.getElementById('date-drawer-arrow');
  if (drawer) drawer.style.display = dateScopeDrawerOpen ? 'block' : 'none';
  if (arrow) arrow.textContent = dateScopeDrawerOpen ? '▴' : '▾';
  updateDateScopeUI();
}
window.toggleDateScopeDrawer = toggleDateScopeDrawer;

function toggleAdvFilterDrawer(forceState) {
  advFilterDrawerOpen = (typeof forceState === 'boolean') ? forceState : !advFilterDrawerOpen;
  const drawer = document.getElementById('adv-filter-drawer');
  const arrow = document.getElementById('adv-filter-arrow');
  const btn = document.getElementById('btn-toggle-adv-filters');
  if (drawer) drawer.style.display = advFilterDrawerOpen ? 'block' : 'none';
  if (arrow) arrow.textContent = advFilterDrawerOpen ? '▴' : '▾';
  if (btn) btn.classList.toggle('active', advFilterDrawerOpen);
}
window.toggleAdvFilterDrawer = toggleAdvFilterDrawer;

function getDateOnlyShortLabel() {
  if (!isDateOnlyScopeActive()) return '전체 기간';
  const presetLabels = {
    today: '오늘',
    '7d': '최근 7일',
    '30d': '최근 30일',
    this_month: '이번 달',
    missing_exif: 'EXIF 미기록'
  };
  if (presetLabels[currentDatePreset]) return presetLabels[currentDatePreset];
  if (currentDateFrom && currentDateTo) {
    if (currentDateFrom === currentDateTo) return currentDateFrom.slice(5).replace('-', '/');
    return `${currentDateFrom.slice(5)}~${currentDateTo.slice(5)}`;
  }
  if (currentDateFrom) return `${currentDateFrom.slice(5)}~`;
  if (currentDateTo) return `~${currentDateTo.slice(5)}`;
  return '기간 지정됨';
}

function updateDateScopeUI() {
  const dateActive = isDateOnlyScopeActive();
  document.querySelectorAll('.date-preset-btn[data-date-preset]').forEach(btn => {
    const p = btn.getAttribute('data-date-preset');
    btn.classList.toggle('active', p === currentDatePreset);
  });
  const clearBtn = document.getElementById('btn-clear-date-scope');
  if (clearBtn) clearBtn.style.display = dateActive ? 'inline-flex' : 'none';

  const triggerBtn = document.getElementById('btn-toggle-date-drawer');
  const labelEl = document.getElementById('date-drawer-label');
  if (labelEl) {
    labelEl.textContent = getDateOnlyShortLabel();
  }
  if (triggerBtn) {
    triggerBtn.classList.toggle('has-active-scope', dateActive);
    triggerBtn.classList.toggle('active', dateScopeDrawerOpen);
  }
}

function applyDateScopeChange() {
  renderCollectionChips();
  renderModelFilterChips();
  renderPromptFilterChips();
  updateDateScopeUI();
  renderDateSessionChips();
  updateStats();
  if (typeof populateCompareSelects === 'function') populateCompareSelects();
  if (typeof populateTagSelectorAndQuickTags === 'function') populateTagSelectorAndQuickTags();
  renderScoreDistPanel();
  renderGallery();
  if (typeof currentView !== 'undefined' && currentView === 'insights' && typeof renderTagInsights === 'function') {
    renderTagInsights();
  }
  if (typeof currentView !== 'undefined' && currentView === 'timeline' && typeof renderGrowthTimeline === 'function') {
    renderGrowthTimeline();
  }
}
window.applyDateScopeChange = applyDateScopeChange;
