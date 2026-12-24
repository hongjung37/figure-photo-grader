// static/dashboard.js - Core State, Gallery Progressive Renderer, Detail Inspector & Reanalyze

// --- HTML Escaping Utility ---
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// --- Darkroom Theme Management ---
function initTheme() {
  try {
    const saved = localStorage.getItem('theme');
    const isDark = saved === 'dark';
    if (isDark) {
      document.body.classList.add('darkroom');
      document.documentElement.classList.add('darkroom');
      updateThemeButton(true);
    } else {
      document.body.classList.remove('darkroom');
      document.documentElement.classList.remove('darkroom');
      updateThemeButton(false);
    }
  } catch (e) {}
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('darkroom');
  document.documentElement.classList.toggle('darkroom', isDark);
  try {
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  } catch (e) {}
  updateThemeButton(isDark);
}

function updateThemeButton(isDark) {
  const btn = document.getElementById('theme-toggle-btn');
  if (!btn) return;
  btn.textContent = isDark ? '○' : '◐';
  btn.style.background = '';
  btn.title = isDark ? '라이트 에디토리얼 모드로 전환' : '다크룸 모드로 전환';
}

// --- Editorial Chrome Helpers (Tools Menu, Scroll Shadow, Back-to-Top) ---
function toggleToolsMenu(ev) {
  if (ev) ev.stopPropagation();
  const panel = document.getElementById('ed-tools-menu-panel');
  if (panel) panel.classList.toggle('open');
}

function closeToolsMenu() {
  const panel = document.getElementById('ed-tools-menu-panel');
  if (panel) panel.classList.remove('open');
}

function initEditorialChrome() {
  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('ed-tools-menu-wrap');
    if (wrap && !wrap.contains(e.target)) {
      closeToolsMenu();
    }
  });

  const onScroll = () => {
    const y = window.scrollY || window.pageYOffset || 0;
    const header = document.getElementById('ed-header');
    if (header) header.classList.toggle('ed-scrolled', y > 8);
    const backTop = document.getElementById('ed-back-top');
    if (backTop) backTop.classList.toggle('visible', y > 480);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  try {
    const savedLayout = localStorage.getItem('galleryLayout');
    if (savedLayout === 'cards' || savedLayout === 'mosaic') {
      galleryLayout = savedLayout;
    }
  } catch (e) {}
  applyGalleryLayoutUI();
}

function setGalleryLayout(mode) {
  galleryLayout = (mode === 'cards') ? 'cards' : 'mosaic';
  try {
    localStorage.setItem('galleryLayout', galleryLayout);
  } catch (e) {}
  applyGalleryLayoutUI();
  renderGallery(false);
}

function applyGalleryLayoutUI() {
  const grid = document.getElementById('gallery-grid');
  const main = document.getElementById('main-container');
  const btnMosaic = document.getElementById('btn-layout-mosaic');
  const btnCards = document.getElementById('btn-layout-cards');
  const isMosaic = galleryLayout === 'mosaic';

  if (grid && grid.classList) grid.classList.toggle('ed-mosaic-grid', isMosaic);
  if (main && main.classList) main.classList.toggle('ed-mosaic-mode', isMosaic);
  if (btnMosaic && btnMosaic.classList) btnMosaic.classList.toggle('active', isMosaic);
  if (btnCards && btnCards.classList) btnCards.classList.toggle('active', !isMosaic);
}

// --- Core State ---
let allData = (typeof window !== 'undefined' && window.allData) || [];
let allCollections = (typeof window !== 'undefined' && window.allCollections) || [];
let currentCollectionFilter = 'all'; // 'all' | 'unassigned' | '<collection_id>'
let isBatchSelectMode = false;
let selectedBatchIds = new Set();
let lastSelectedAnchorId = null;
let focusedGalleryPhotoId = null;
let currentFilter = 'all';
let isHideExcluded = true;
window.isHideExcluded = isHideExcluded;
let isMissingOriginalOnly = false;
window.isMissingOriginalOnly = isMissingOriginalOnly;
let currentReviewStatusFilter = 'all'; // 'all' | '미검토' | '확인 필요' | '검토 완료' | '토너먼트 1위'
window.currentReviewStatusFilter = currentReviewStatusFilter;
let gallerySearchQuery = '';
let _gallerySearchTimer = null;
const _pendingDeletes = new Map(); // id -> { timer, item, index }

function showToast(message, options = {}) {
  const { type = 'info', duration = 3400, actionLabel = '', onAction = null } = options;
  let container = document.getElementById('ed-toast-container');
  if (!container && typeof document !== 'undefined' && document.body) {
    container = document.createElement('div');
    container.id = 'ed-toast-container';
    container.className = 'ed-toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  if (!container) return null;

  const toast = document.createElement('div');
  toast.className = `ed-toast is-${type}`;
  const textSpan = document.createElement('span');
  textSpan.textContent = String(message || '');
  toast.appendChild(textSpan);

  let timer = null;
  const dismiss = () => {
    if (timer) clearTimeout(timer);
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  };

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ed-toast-action';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      dismiss();
      onAction();
    });
    toast.appendChild(btn);
  }

  container.appendChild(toast);
  if (duration > 0) {
    timer = setTimeout(dismiss, duration);
  }
  return { dismiss, el: toast };
}
window.showToast = showToast;

function startAiTaskTimer(btn, labelPrefix, controller) {
  const startedAt = Date.now();
  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = `${labelPrefix} (0s)`;
  }
  let cancelBtn = null;
  if (btn && btn.parentNode && controller) {
    cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ed-toast-cancel-btn';
    cancelBtn.textContent = '취소';
    cancelBtn.addEventListener('click', () => {
      controller.abort();
      cancelBtn.disabled = true;
      cancelBtn.textContent = '취소 중...';
    });
    btn.insertAdjacentElement('afterend', cancelBtn);
  }
  const intervalId = setInterval(() => {
    if (!btn) return;
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    btn.textContent = `${labelPrefix} (${sec}s)`;
  }, 1000);
  return { origText, intervalId, cancelBtn, btn };
}
window.startAiTaskTimer = startAiTaskTimer;

function stopAiTaskTimer(handle, nextText = null) {
  if (!handle) return;
  if (handle.intervalId) clearInterval(handle.intervalId);
  if (handle.cancelBtn && handle.cancelBtn.parentNode) {
    handle.cancelBtn.parentNode.removeChild(handle.cancelBtn);
  }
  if (handle.btn) {
    handle.btn.disabled = false;
    handle.btn.textContent = nextText !== null ? nextText : handle.origText;
  }
}
window.stopAiTaskTimer = stopAiTaskTimer;
let currentCatFilter = 'all';
let currentFocalFilter = 'all'; // 'all' | 'wide_24' | 'semi_wide_35' | 'standard_50' | 'portrait_85' | 'tele_100' | 'unknown' | 'mm:<int>'
let currentModelFilter = 'all'; // 'all' | clean canonical model label
let currentPromptFilter = 'all'; // 'all' | 'v6' | 'v3' | 'legacy' etc.
let currentDateBasis = 'smart'; // 'smart' | 'captured' | 'created'
let currentDatePreset = 'all';  // 'all' | 'today' | '7d' | '30d' | 'this_month' | 'missing_exif' | 'custom' | 'session'
let currentDateFrom = '';       // 'YYYY-MM-DD'
let currentDateTo = '';         // 'YYYY-MM-DD'
let currentSort = 'score_desc';
let currentDetailId = null;
let currentBurstDist = 15;
let currentBurstFilter = 'all'; // 'all', 'best_only', 'stack'
let expandedBurstGroups = new Set();
let selectedScoreBin = null; // 0.5-point or 0.1-point bin key (e.g., '8.0' or 'p_7.8')
let scoreDistMetric = 'ai'; // 'ai' | 'user' | 'overlay'
let scoreDistStep = '0.5'; // '0.5' | '0.1'
let scoreDistCollapsed = true;
let galleryLayout = 'mosaic'; // 'mosaic' | 'cards'

window.allCollections = allCollections;
window.currentCollectionFilter = currentCollectionFilter;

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

// --- Batch Photo Selection & Organize (Phase 2) ---
function updateBatchSelectBarUI() {
  const bar = document.getElementById('batch-select-bar');
  const toggleBtn = document.getElementById('btn-toggle-batch-select');
  const countEl = document.getElementById('batch-selected-count');
  if (bar) bar.style.display = isBatchSelectMode ? 'flex' : 'none';
  if (toggleBtn) {
    toggleBtn.classList.toggle('active', isBatchSelectMode);
    toggleBtn.textContent = isBatchSelectMode ? `선택 중 (${selectedBatchIds.size}장)` : '선택·정리';
  }
  if (countEl) countEl.textContent = String(selectedBatchIds.size);

  const reanalyzeBtn = document.getElementById('btn-batch-reanalyze');
  const reanalyzeLabel = document.getElementById('btn-batch-reanalyze-label');
  const compareBtn = document.getElementById('btn-batch-compare');
  if (compareBtn) {
    compareBtn.style.display = selectedBatchIds.size === 2 ? 'inline-flex' : 'none';
  }
  if (reanalyzeBtn) {
    const hasSelection = selectedBatchIds.size > 0;
    reanalyzeBtn.disabled = !hasSelection;
    reanalyzeBtn.style.opacity = hasSelection ? '1' : '0.5';
    reanalyzeBtn.style.pointerEvents = hasSelection ? 'auto' : 'none';
  }
  if (reanalyzeLabel) {
    reanalyzeLabel.textContent = selectedBatchIds.size > 0
      ? `선택한 사진 일괄 재평가 (${selectedBatchIds.size}장)`
      : '선택한 사진 일괄 재평가';
  }
}

function compareSelectedPair() {
  const ids = Array.from(selectedBatchIds || []);
  if (ids.length !== 2) {
    alert('비교할 사진 2장을 선택해 주세요.');
    return;
  }
  toggleBatchSelectMode(false);
  if (typeof openCompareWithPair === 'function') {
    openCompareWithPair(ids[0], ids[1]);
  }
}
window.compareSelectedPair = compareSelectedPair;

function getVisibleGalleryOrderIds() {
  return sortList(filterList(allData)).map(it => Number(it.id));
}

function getGalleryCardElById(id) {
  const grid = document.getElementById('gallery-grid');
  if (!grid || typeof grid.querySelector !== 'function') return null;
  return grid.querySelector(`[data-photo-id="${Number(id)}"]`);
}

function syncGallerySelectionAndFocusInPlace() {
  const grid = document.getElementById('gallery-grid');
  if (!grid || typeof grid.querySelectorAll !== 'function') {
    renderGallery(false);
    return;
  }
  const nodes = grid.querySelectorAll('[data-photo-id]');
  if (!nodes || !nodes.length) return;
  nodes.forEach(el => {
    const pid = Number(el.getAttribute('data-photo-id'));
    const checked = isBatchSelectMode && selectedBatchIds.has(pid);
    const focused = focusedGalleryPhotoId !== null && pid === Number(focusedGalleryPhotoId);
    if (el.classList) {
      el.classList.toggle('ed-tile-selected', checked);
      el.classList.toggle('ed-photo-focused', focused);
    }
    const pill = el.querySelector('.ed-tile-check-pill');
    if (pill) {
      pill.classList.toggle('checked', checked);
      pill.textContent = checked ? '선택됨' : '선택';
    }
  });
}

function setFocusedGalleryPhoto(id, scrollIntoView = true) {
  const numId = (id === null || id === undefined) ? null : Number(id);
  focusedGalleryPhotoId = numId;
  syncGallerySelectionAndFocusInPlace();
  if (scrollIntoView && numId !== null) {
    const el = getGalleryCardElById(numId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

function moveGalleryFocusHorizontal(dir, extendSelection = false) {
  const order = getVisibleGalleryOrderIds();
  if (!order.length) return;
  const currIdx = focusedGalleryPhotoId !== null ? order.indexOf(Number(focusedGalleryPhotoId)) : -1;
  const nextIdx = currIdx < 0
    ? (dir > 0 ? 0 : order.length - 1)
    : Math.max(0, Math.min(order.length - 1, currIdx + dir));
  const nextId = order[nextIdx];

  if (extendSelection) {
    const prevWasBatch = isBatchSelectMode;
    isBatchSelectMode = true;
    const anchorId = (lastSelectedAnchorId !== null && order.includes(Number(lastSelectedAnchorId)))
      ? Number(lastSelectedAnchorId)
      : (currIdx >= 0 ? order[currIdx] : nextId);
    lastSelectedAnchorId = anchorId;
    const aIdx = order.indexOf(anchorId);
    const [start, end] = aIdx <= nextIdx ? [aIdx, nextIdx] : [nextIdx, aIdx];
    selectedBatchIds.clear();
    for (let i = start; i <= end; i++) selectedBatchIds.add(order[i]);
    focusedGalleryPhotoId = nextId;
    updateBatchSelectBarUI();
    if (!prevWasBatch) renderGallery(false);
    else syncGallerySelectionAndFocusInPlace();
    const el = getGalleryCardElById(nextId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return;
  }

  // Auto-load next progressive chunk if user arrows past rendered count
  if (nextIdx >= currentGalleryRenderCount) {
    loadMoreGalleryItems();
  }
  setFocusedGalleryPhoto(nextId, true);
}

function moveGalleryFocusVertical(dir) {
  const grid = document.getElementById('gallery-grid');
  if (!grid || typeof grid.querySelectorAll !== 'function') return;
  const els = Array.from(grid.querySelectorAll('[data-photo-id]'));
  if (!els.length) return;
  if (focusedGalleryPhotoId === null) {
    setFocusedGalleryPhoto(Number(els[0].getAttribute('data-photo-id')), true);
    return;
  }
  const currEl = getGalleryCardElById(focusedGalleryPhotoId);
  if (!currEl || typeof currEl.getBoundingClientRect !== 'function') {
    setFocusedGalleryPhoto(Number(els[0].getAttribute('data-photo-id')), true);
    return;
  }
  const cr = currEl.getBoundingClientRect();
  const cx = cr.left + cr.width / 2;
  const cy = cr.top + cr.height / 2;

  let bestEl = null;
  let bestScore = Infinity;
  for (const el of els) {
    if (el === currEl) continue;
    const r = el.getBoundingClientRect();
    const rx = r.left + r.width / 2;
    const ry = r.top + r.height / 2;
    const dy = ry - cy;
    // Must be meaningfully in the target vertical direction (next/prev row)
    if (dir > 0 && dy <= cr.height * 0.35) continue;
    if (dir < 0 && dy >= -cr.height * 0.35) continue;
    const score = Math.abs(dy) * 2.4 + Math.abs(rx - cx);
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }
  if (bestEl) {
    setFocusedGalleryPhoto(Number(bestEl.getAttribute('data-photo-id')), true);
  }
}

function toggleBatchSelectMode(forceState) {
  isBatchSelectMode = (typeof forceState === 'boolean') ? forceState : !isBatchSelectMode;
  if (!isBatchSelectMode) {
    selectedBatchIds.clear();
    lastSelectedAnchorId = null;
  }
  updateBatchSelectBarUI();
  renderGallery(false);
}
window.toggleBatchSelectMode = toggleBatchSelectMode;

function selectRangeTo(targetId, additive = false) {
  const order = getVisibleGalleryOrderIds();
  const numTarget = Number(targetId);
  const tIdx = order.indexOf(numTarget);
  const aIdx = lastSelectedAnchorId !== null ? order.indexOf(Number(lastSelectedAnchorId)) : -1;
  if (tIdx < 0 || aIdx < 0) {
    if (!additive) selectedBatchIds.clear();
    selectedBatchIds.add(numTarget);
    lastSelectedAnchorId = numTarget;
    return;
  }
  const [start, end] = aIdx <= tIdx ? [aIdx, tIdx] : [tIdx, aIdx];
  if (!additive) selectedBatchIds.clear();
  for (let i = start; i <= end; i++) {
    selectedBatchIds.add(order[i]);
  }
}

function toggleBatchSelectPhoto(id, e) {
  if (e) e.stopPropagation();
  const numId = Number(id);
  const isShift = Boolean(e && e.shiftKey);
  const isCtrlOrMeta = Boolean(e && (e.ctrlKey || e.metaKey));

  if (isShift && lastSelectedAnchorId !== null) {
    selectRangeTo(numId, isCtrlOrMeta);
  } else {
    if (selectedBatchIds.has(numId)) {
      selectedBatchIds.delete(numId);
    } else {
      selectedBatchIds.add(numId);
    }
    lastSelectedAnchorId = numId;
  }
  focusedGalleryPhotoId = numId;
  updateBatchSelectBarUI();
  syncGallerySelectionAndFocusInPlace();
}
window.toggleBatchSelectPhoto = toggleBatchSelectPhoto;

function onGalleryCardClick(id, e) {
  const numId = Number(id);
  const isShift = Boolean(e && e.shiftKey);
  const isCtrlOrMeta = Boolean(e && (e.ctrlKey || e.metaKey));

  if (isShift || isCtrlOrMeta) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const prevWasBatch = isBatchSelectMode;
    isBatchSelectMode = true;
    if (isShift && lastSelectedAnchorId !== null) {
      selectRangeTo(numId, isCtrlOrMeta);
    } else {
      if (selectedBatchIds.has(numId)) selectedBatchIds.delete(numId);
      else selectedBatchIds.add(numId);
      lastSelectedAnchorId = numId;
    }
    focusedGalleryPhotoId = numId;
    updateBatchSelectBarUI();
    if (!prevWasBatch) renderGallery(false);
    else syncGallerySelectionAndFocusInPlace();
    return;
  }

  if (isBatchSelectMode) {
    toggleBatchSelectPhoto(numId, e);
    return;
  }
  focusedGalleryPhotoId = numId;
  lastSelectedAnchorId = numId;
  openDetailModal(numId);
}
window.onGalleryCardClick = onGalleryCardClick;

function selectAllFilteredPhotos() {
  const filtered = sortList(filterList(allData));
  if (!isBatchSelectMode) isBatchSelectMode = true;
  filtered.forEach(it => selectedBatchIds.add(Number(it.id)));
  if (filtered.length > 0 && lastSelectedAnchorId === null) {
    lastSelectedAnchorId = Number(filtered[0].id);
  }
  updateBatchSelectBarUI();
  renderGallery(false);
}
window.selectAllFilteredPhotos = selectAllFilteredPhotos;

function clearBatchSelection() {
  selectedBatchIds.clear();
  lastSelectedAnchorId = null;
  updateBatchSelectBarUI();
  syncGallerySelectionAndFocusInPlace();
}
window.clearBatchSelection = clearBatchSelection;

function toggleShortcutHelp() {
  const modal = document.getElementById('shortcut-help-modal');
  if (!modal) return;
  const open = modal.style.display === 'flex';
  modal.style.display = open ? 'none' : 'flex';
}
window.toggleShortcutHelp = toggleShortcutHelp;

function closeShortcutHelp(event) {
  if (event && event.target && event.target.id !== 'shortcut-help-modal') return;
  const modal = document.getElementById('shortcut-help-modal');
  if (modal) modal.style.display = 'none';
}
window.closeShortcutHelp = closeShortcutHelp;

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

// --- 0.5-Point & 0.1-Point Score Bins Definition ---
const SCORE_BINS_05 = [
  { key: 'le_5.0', label: '≤5.0', sub: '하위', min: -Infinity, max: 5.5, color: '#94a3b8' },
  { key: '5.5',    label: '5.5',  sub: '5.5~5.9', min: 5.5, max: 6.0, color: '#64748b' },
  { key: '6.0',    label: '6.0',  sub: '6.0~6.4', min: 6.0, max: 6.5, color: '#f97316' },
  { key: '6.5',    label: '6.5',  sub: '6.5~6.9', min: 6.5, max: 7.0, color: '#f59e0b' },
  { key: '7.0',    label: '7.0',  sub: '7.0~7.4', min: 7.0, max: 7.5, color: '#eab308' },
  { key: '7.5',    label: '7.5',  sub: '7.5~7.9', min: 7.5, max: 8.0, color: '#10b981' },
  { key: '8.0',    label: '8.0',  sub: '8.0~8.4', min: 8.0, max: 8.5, color: '#0d9488' },
  { key: '8.5',    label: '8.5',  sub: '8.5~8.9', min: 8.5, max: 9.0, color: '#3b82f6' },
  { key: 'ge_9.0', label: '9.0+', sub: '마스터피스', min: 9.0, max: Infinity, color: '#8b5cf6' }
];
window.SCORE_BINS_05 = SCORE_BINS_05;

function getScoreTierColor(val) {
  if (val >= 9.0) return '#8b5cf6';
  if (val >= 8.5) return '#3b82f6';
  if (val >= 8.0) return '#0d9488';
  if (val >= 7.5) return '#10b981';
  if (val >= 7.0) return '#eab308';
  if (val >= 6.5) return '#f59e0b';
  if (val >= 6.0) return '#f97316';
  if (val >= 5.5) return '#64748b';
  return '#94a3b8';
}

function buildScoreBins01(items) {
  const vals = [];
  (items || []).forEach(it => {
    if (it && it.final_score !== null && it.final_score !== undefined && !Number.isNaN(Number(it.final_score))) {
      vals.push(Math.round(Number(it.final_score) * 10));
    }
    if (it && it.user_score !== null && it.user_score !== undefined && !Number.isNaN(Number(it.user_score))) {
      vals.push(Math.round(Number(it.user_score) * 10));
    }
  });
  let minTenth = vals.length ? Math.min(...vals) : 60;
  let maxTenth = vals.length ? Math.max(...vals) : 90;
  // Pad by 1 step and clamp to [0, 100], ensuring a clean visual range
  minTenth = Math.max(0, Math.min(minTenth, 60));
  maxTenth = Math.min(100, Math.max(maxTenth, 85));

  const bins = [];
  for (let t = minTenth; t <= maxTenth; t++) {
    const exact = t / 10;
    const label = exact.toFixed(1);
    bins.push({
      key: `p_${label}`,
      label: label,
      sub: `${label}점`,
      min: exact - 0.05,
      max: exact + 0.05,
      color: getScoreTierColor(exact)
    });
  }
  return bins;
}
window.buildScoreBins01 = buildScoreBins01;

function getActiveScoreBins(items, stepMode) {
  const mode = stepMode || scoreDistStep;
  if (mode === '0.1') {
    return buildScoreBins01(items && items.length ? items : allData);
  }
  return SCORE_BINS_05;
}

function matchScoreBin(score, binKey) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) return false;
  const val = Number(score);
  if (binKey && binKey.startsWith('p_')) {
    const target = parseFloat(binKey.slice(2));
    return Math.round(val * 10) === Math.round(target * 10);
  }
  const bin = SCORE_BINS_05.find(b => b.key === binKey);
  if (!bin) return true;
  return val >= bin.min && val < bin.max;
}

function computeScoreDistribution(items, scoreGetter, customBins) {
  const templateBins = customBins || SCORE_BINS_05;
  const counts = templateBins.map(b => ({ ...b, count: 0, pct: 0 }));
  const validScores = [];
  (items || []).forEach(it => {
    const s = scoreGetter(it);
    if (s === null || s === undefined || Number.isNaN(Number(s))) return;
    const val = Number(s);
    validScores.push(val);
    for (let i = 0; i < counts.length; i++) {
      if (counts[i].key.startsWith('p_')) {
        const target = parseFloat(counts[i].key.slice(2));
        if (Math.round(val * 10) === Math.round(target * 10)) {
          counts[i].count += 1;
          break;
        }
      } else if (val >= counts[i].min && val < counts[i].max) {
        counts[i].count += 1;
        break;
      }
    }
  });
  const total = validScores.length;
  let maxCount = 0;
  counts.forEach(c => {
    c.pct = total ? Math.round((c.count / total) * 100) : 0;
    if (c.count > maxCount) maxCount = c.count;
  });
  validScores.sort((a, b) => a - b);
  const mean = total ? (validScores.reduce((a, b) => a + b, 0) / total) : 0;
  const median = total
    ? (total % 2 === 1
      ? validScores[Math.floor(total / 2)]
      : (validScores[total / 2 - 1] + validScores[total / 2]) / 2)
    : 0;
  const top10Idx = total ? Math.max(0, Math.ceil(total * 0.9) - 1) : 0;
  const top10Cutoff = total ? validScores[top10Idx] : 0;
  const minScore = total ? validScores[0] : 0;
  const maxScore = total ? validScores[total - 1] : 0;
  return { bins: counts, total, maxCount, mean, median, top10Cutoff, minScore, maxScore };
}
window.computeScoreDistribution = computeScoreDistribution;

function toggleScoreDistPanel() {
  scoreDistCollapsed = !scoreDistCollapsed;
  const panel = document.getElementById('score-dist-panel');
  const btn = document.getElementById('btn-toggle-score-dist');
  const arrow = document.getElementById('score-dist-toggle-arrow');
  if (panel) panel.style.display = scoreDistCollapsed ? 'none' : 'block';
  if (btn) btn.classList.toggle('active', !scoreDistCollapsed);
  if (arrow) arrow.textContent = scoreDistCollapsed ? '▾' : '▴';
}

function setScoreDistStep(step) {
  if (scoreDistStep !== step) {
    scoreDistStep = step;
    selectedScoreBin = null;
    updateScoreBinFilterBadge();
  }
  renderScoreDistPanel();
  renderGallery();
  if (typeof currentView !== 'undefined' && currentView === 'insights' && typeof renderTagInsights === 'function') {
    renderTagInsights();
  }
}
window.setScoreDistStep = setScoreDistStep;

function setScoreDistMetric(mode) {
  scoreDistMetric = mode;
  renderScoreDistPanel();
  if (selectedScoreBin) renderGallery();
}

function selectScoreBin(binKey) {
  if (selectedScoreBin === binKey) {
    selectedScoreBin = null;
  } else {
    selectedScoreBin = binKey;
  }
  updateScoreBinFilterBadge();
  renderScoreDistPanel();
  renderGallery();
}

function clearScoreBinFilter() {
  selectedScoreBin = null;
  updateScoreBinFilterBadge();
  renderScoreDistPanel();
  renderGallery();
}

function updateScoreBinFilterBadge() {
  const badge = document.getElementById('active-bin-filter-badge');
  const text = document.getElementById('active-bin-filter-text');
  if (!badge || !text) return;
  if (!selectedScoreBin) {
    badge.style.display = 'none';
    return;
  }
  const modeLabel = scoreDistMetric === 'user' ? '내 점수' : 'AI 점수';
  if (selectedScoreBin.startsWith('p_')) {
    const exactLabel = selectedScoreBin.slice(2);
    text.textContent = `📊 ${modeLabel} ${exactLabel}점`;
  } else {
    const bin = SCORE_BINS_05.find(b => b.key === selectedScoreBin);
    text.textContent = `📊 ${modeLabel} ${bin ? bin.label : selectedScoreBin} 구간 (${bin ? bin.sub : ''})`;
  }
  badge.style.display = 'inline-flex';
}

function renderScoreDistPanel() {
  const panel = document.getElementById('score-dist-panel');
  if (!panel) return;
  if (typeof currentView !== 'undefined' && currentView !== 'gallery') {
    panel.style.display = 'none';
    return;
  }
  panel.style.display = scoreDistCollapsed ? 'none' : 'block';
  if (!allData || !allData.length) {
    panel.innerHTML = '';
    return;
  }

  // Filter items by current global scope (collection + date) + category/focal/model/tag/burst (excluding grade & bin filter so full distribution is visible)
  const baseList = allData.filter(item => {
    if (isHideExcluded && item.is_excluded) return false;
    if (!matchGlobalScope(item)) return false;
    if (currentCatFilter !== 'all' && item.figure_category !== currentCatFilter) return false;
    if (currentFocalFilter !== 'all' && !matchFocalFilter(item, currentFocalFilter)) return false;
    if (currentModelFilter !== 'all' && getItemModelFilterKey(item) !== currentModelFilter) return false;
    if (currentPromptFilter !== 'all' && getItemPromptFilterKey(item) !== currentPromptFilter) return false;
    if (currentBurstFilter === 'burst_only' && !item.is_burst) return false;
    if (currentBurstFilter === 'best_only' && item.is_burst && !item.is_best_pick) return false;
    if (typeof selectedTags !== 'undefined' && selectedTags && selectedTags.size > 0 && typeof getAllTagsFromItem === 'function') {
      const itemTags = getAllTagsFromItem(item);
      if (typeof tagLogic !== 'undefined' && tagLogic === 'OR') {
        if (!Array.from(selectedTags).some(t => itemTags.has(t))) return false;
      } else {
        if (!Array.from(selectedTags).every(t => itemTags.has(t))) return false;
      }
    }
    return true;
  });

  const activeBins = getActiveScoreBins(baseList, scoreDistStep);
  const aiDist = computeScoreDistribution(baseList, d => d.final_score, activeBins);
  const userDist = computeScoreDistribution(baseList, d => d.user_score, activeBins);
  const activeDist = scoreDistMetric === 'user' ? userDist : aiDist;
  const maxBar = scoreDistMetric === 'overlay'
    ? Math.max(aiDist.maxCount, userDist.maxCount, 1)
    : Math.max(activeDist.maxCount, 1);
  const isStep01 = scoreDistStep === '0.1';

  panel.innerHTML = `
    <div class="score-dist-header">
      <div class="score-dist-title-group">
        <span style="font-size:0.86rem;font-weight:700;color:var(--ink);">
          ${isStep01 ? '0.1점 정밀' : '0.5점 단위'} 점수 분포
        </span>
        <div class="ed-seg-group">
          <button type="button" class="toggle-logic-btn ${!isStep01 ? 'active' : ''}" onclick="setScoreDistStep('0.5')">0.5점</button>
          <button type="button" class="toggle-logic-btn ${isStep01 ? 'active' : ''}" onclick="setScoreDistStep('0.1')">0.1점</button>
        </div>
        <span style="font-size:0.72rem;color:var(--subtle);">막대 클릭 시 구간 필터</span>
      </div>

      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <div class="score-dist-kpis">
          <span class="score-dist-kpi-pill">표본 <strong>${activeDist.total}</strong></span>
          <span class="score-dist-kpi-pill">평균 <strong>${activeDist.mean.toFixed(2)}</strong></span>
          <span class="score-dist-kpi-pill">중앙 <strong>${activeDist.median.toFixed(1)}</strong></span>
          <span class="score-dist-kpi-pill">상위 10% <strong>${activeDist.top10Cutoff.toFixed(1)}+</strong></span>
        </div>

        <div class="ed-seg-group">
          <button type="button" class="toggle-logic-btn ${scoreDistMetric === 'ai' ? 'active' : ''}" onclick="setScoreDistMetric('ai')">AI</button>
          <button type="button" class="toggle-logic-btn ${scoreDistMetric === 'user' ? 'active' : ''}" onclick="setScoreDistMetric('user')">내 점수 (${userDist.total})</button>
          <button type="button" class="toggle-logic-btn ${scoreDistMetric === 'overlay' ? 'active' : ''}" onclick="setScoreDistMetric('overlay')">비교</button>
        </div>
      </div>
    </div>

    <div class="score-dist-scroll-wrap">
      <div class="score-dist-bars ${isStep01 ? 'step-01' : 'step-05'}" style="--bin-count:${activeBins.length};">
        ${activeBins.map((bin, idx) => {
          const aiBin = aiDist.bins[idx];
          const uBin = userDist.bins[idx];
          const primaryBin = scoreDistMetric === 'user' ? uBin : aiBin;
          const hPct = primaryBin.count > 0 ? Math.max(8, Math.round((primaryBin.count / maxBar) * 100)) : 3;
          const uPct = uBin.count > 0 ? Math.max(8, Math.round((uBin.count / maxBar) * 100)) : 3;
          const isSelected = selectedScoreBin === bin.key;
          const isEmpty = scoreDistMetric === 'overlay' ? (aiBin.count === 0 && uBin.count === 0) : (primaryBin.count === 0);

          return `
            <div class="score-dist-col ${isSelected ? 'active' : ''} ${isEmpty ? 'empty' : ''}"
                 onclick="selectScoreBin('${bin.key}')"
                 title="${bin.label}점 (${bin.sub}) — AI: ${aiBin.count}장 (${aiBin.pct}%) / 내 점수: ${uBin.count}장 (${uBin.pct}%) | 클릭하여 필터링">
              <div class="score-dist-count">
                ${scoreDistMetric === 'overlay'
                  ? `<span class="ed-count-ai">${aiBin.count}</span><span style="color:var(--subtle);font-weight:400;">/</span><span class="ed-count-user">${uBin.count}</span>`
                  : (isStep01
                      ? `<span>${primaryBin.count > 0 ? primaryBin.count : '0'}</span><span class="score-dist-pct">${primaryBin.count > 0 ? primaryBin.pct + '%' : ''}</span>`
                      : `${primaryBin.count}<span class="score-dist-pct">${primaryBin.pct}%</span>`
                    )
                }
              </div>
              <div class="score-dist-bar-wrap">
                <div class="score-dist-bar ed-bar-ai" style="height:${hPct}%;opacity:${primaryBin.count > 0 ? 0.88 : 0.14};"></div>
                ${scoreDistMetric === 'overlay' ? `
                  <div class="score-dist-bar user-overlay-bar ed-bar-user" style="height:${uPct}%;opacity:${uBin.count > 0 ? 0.9 : 0.14};"></div>
                ` : ''}
              </div>
              <div class="score-dist-label">${bin.label}</div>
              ${!isStep01 ? `<div class="score-dist-sublabel">${bin.sub}</div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// --- Progressive Gallery Chunk Rendering ---
const GALLERY_PAGE_SIZE = 40;
let currentGalleryRenderCount = GALLERY_PAGE_SIZE;
let galleryObserver = null;

const FOCAL_BAND_SHORT_LABELS = {
  wide_24: '24mm 이하',
  semi_wide_35: '35mm 부근',
  standard_50: '50mm 부근',
  portrait_85: '70~85mm',
  tele_100: '100mm+',
  unknown: '화각 미식별'
};

const BURST_SHORT_LABELS = {
  best_only: '👑 Best Pick만',
  stack: '🗂️ 연사 묶기',
  burst_only: '연사 컷만'
};

function updateAdvFilterSummaryUI() {
  const pillsEl = document.getElementById('active-adv-filter-pills');
  const countBadge = document.getElementById('adv-filter-count-badge');
  const triggerBtn = document.getElementById('btn-toggle-adv-filters');

  let activeCount = 0;
  const pills = [];

  if (currentCatFilter && currentCatFilter !== 'all') {
    activeCount += 1;
    pills.push(`
      <span class="active-adv-pill" title="활성 피규어 유형 필터">
        <span>${escapeHtml(currentCatFilter)}</span>
        <button type="button" onclick="setCatFilter('all')" title="유형 필터 해제">✕</button>
      </span>
    `);
  }

  if (currentFocalFilter && currentFocalFilter !== 'all' && !currentFocalFilter.startsWith('mm:')) {
    activeCount += 1;
    const flLabel = FOCAL_BAND_SHORT_LABELS[currentFocalFilter] || currentFocalFilter;
    pills.push(`
      <span class="active-adv-pill" title="활성 화각 구간 필터">
        <span>🔭 ${escapeHtml(flLabel)}</span>
        <button type="button" onclick="clearFocalFilter()" title="화각 필터 해제">✕</button>
      </span>
    `);
  } else if (currentFocalFilter && currentFocalFilter.startsWith('mm:')) {
    activeCount += 1;
  }

  if (currentBurstFilter && currentBurstFilter !== 'all') {
    activeCount += 1;
    const bLabel = BURST_SHORT_LABELS[currentBurstFilter] || currentBurstFilter;
    pills.push(`
      <span class="active-adv-pill" title="활성 연사 선별 필터">
        <span>${escapeHtml(bLabel)}</span>
        <button type="button" onclick="setBurstFilter('all')" title="연사 필터 해제">✕</button>
      </span>
    `);
  }

  if (currentModelFilter && currentModelFilter !== 'all') {
    activeCount += 1;
    pills.push(`
      <span class="active-adv-pill" title="활성 평가 모델 필터">
        <span>${escapeHtml(currentModelFilter)}</span>
        <button type="button" onclick="setModelFilter('all')" title="모델 필터 해제">✕</button>
      </span>
    `);
  }

  if (currentPromptFilter && currentPromptFilter !== 'all') {
    activeCount += 1;
    pills.push(`
      <span class="active-adv-pill" title="활성 프롬프트 버전 필터">
        <span>${escapeHtml(currentPromptFilter === 'legacy' ? '미기록' : currentPromptFilter)}</span>
        <button type="button" onclick="setPromptFilter('all')" title="프롬프트 버전 필터 해제">✕</button>
      </span>
    `);
  }

  if (isMissingOriginalOnly) {
    activeCount += 1;
    pills.push(`
      <span class="active-adv-pill is-warn" title="원본 누락(썸네일 전용) 사진만 표시 중">
        <span>원본 없음만</span>
        <button type="button" onclick="toggleMissingOriginalFilter(false)" title="원본 누락 필터 해제">✕</button>
      </span>
    `);
  }

  if (currentReviewStatusFilter && currentReviewStatusFilter !== 'all') {
    activeCount += 1;
    pills.push(`
      <span class="active-adv-pill" title="활성 검토 상태 필터">
        <span>상태: ${escapeHtml(currentReviewStatusFilter)}</span>
        <button type="button" onclick="setReviewStatusFilter('all')" title="검토 상태 필터 해제">✕</button>
      </span>
    `);
  }

  if (typeof selectedTags !== 'undefined' && selectedTags && selectedTags.size > 0) {
    activeCount += selectedTags.size;
    Array.from(selectedTags).forEach(tag => {
      const escTag = escapeHtml(tag);
      pills.push(`
        <span class="active-adv-pill" style="background:rgba(14,165,233,0.12);color:#0284c7;border-color:rgba(14,165,233,0.35);" title="활성 미학 태그 필터">
          <span>#${escTag}</span>
          <button type="button" data-tag-action="toggle" data-tag="${escTag}" title="태그 필터 해제">✕</button>
        </span>
      `);
    });
  }

  if (pillsEl) {
    pillsEl.innerHTML = pills.join('');
  }
  if (countBadge) {
    if (activeCount > 0) {
      countBadge.textContent = String(activeCount);
      countBadge.style.display = 'inline-flex';
    } else {
      countBadge.style.display = 'none';
    }
  }
  if (triggerBtn) {
    triggerBtn.classList.toggle('has-active-filter', activeCount > 0);
  }
}
window.updateAdvFilterSummaryUI = updateAdvFilterSummaryUI;

function setCatFilter(cat, btn) {
  currentCatFilter = cat || 'all';
  document.querySelectorAll('.cat-btn').forEach(b => {
    const cVal = b.getAttribute ? b.getAttribute('data-cat-val') : null;
    if (btn) {
      b.classList.toggle('active', b === btn);
    } else if (cVal) {
      b.classList.toggle('active', cVal === currentCatFilter);
    } else {
      b.classList.remove('active');
    }
  });
  updateAdvFilterSummaryUI();
  renderScoreDistPanel();
  renderGallery();
  if (typeof currentView !== 'undefined' && currentView === 'timeline' && typeof renderGrowthTimeline === 'function') {
    renderGrowthTimeline();
  }
}

function getItemFocalMm(item) {
  if (!item) return null;
  if (item.focal_length_mm !== undefined && item.focal_length_mm !== null) {
    const num = Number(item.focal_length_mm);
    if (!Number.isNaN(num) && num > 0) return num;
  }
  if (typeof window.extractFocalLengthMm === 'function') {
    return window.extractFocalLengthMm(item);
  }
  const exif = item.exif || {};
  const det = item.detected_camera_settings || {};
  const raw = exif.FocalLengthIn35mmFilm || exif.FocalLength || det.focal_length || det.FocalLength;
  if (raw !== undefined && raw !== null) {
    const m = String(raw).match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const fval = parseFloat(m[1]);
      if (fval >= 1 && fval <= 2000) return Math.round(fval * 10) / 10;
    }
  }
  const lensStr = String(det.lens || exif.LensModel || '');
  if (lensStr && !/\d+\s*-\s*\d+\s*mm/i.test(lensStr)) {
    const mp = lensStr.match(/\b(\d{2,3}(?:\.\d+)?)\s*mm\b/i);
    if (mp) return parseFloat(mp[1]);
  }
  return null;
}

function getItemFocalBandKey(item) {
  if (item && item.focal_band_key) return item.focal_band_key;
  const fl = getItemFocalMm(item);
  if (fl === null || fl <= 0) return 'unknown';
  if (fl <= 28) return 'wide_24';
  if (fl <= 40) return 'semi_wide_35';
  if (fl <= 60) return 'standard_50';
  if (fl <= 90) return 'portrait_85';
  return 'tele_100';
}

function matchFocalFilter(item, focalKey) {
  if (!focalKey || focalKey === 'all') return true;
  if (focalKey.startsWith('mm:')) {
    const targetMm = parseInt(focalKey.slice(3), 10);
    const fl = getItemFocalMm(item);
    return fl !== null && Math.round(fl) === targetMm;
  }
  return getItemFocalBandKey(item) === focalKey;
}

function updateFocalExactBadge() {
  const badge = document.getElementById('active-focal-exact-badge');
  const text = document.getElementById('active-focal-exact-text');
  if (!badge || !text) return;
  if (currentFocalFilter && currentFocalFilter.startsWith('mm:')) {
    const mmVal = currentFocalFilter.slice(3);
    text.textContent = `🔭 단일 화각: ${mmVal}mm`;
    badge.style.display = 'inline-flex';
  } else {
    badge.style.display = 'none';
  }
}

function getItemModelFilterKey(item) {
  const raw = item && item.model ? String(item.model).trim() : '';
  if (!raw) return '모델 미기록';
  if (window.ModelSettings && typeof window.ModelSettings.formatBadge === 'function') {
    const cleaned = window.ModelSettings.formatBadge(raw).replace(/[^\w가-힣.\-+ ]/g, '').trim();
    if (cleaned) return cleaned;
  }
  return raw;
}
window.getItemModelFilterKey = getItemModelFilterKey;

function renderModelFilterChips() {
  const container = document.getElementById('model-filter-chips');
  if (!container) return;

  const scoped = allData.filter(item => {
    if (isHideExcluded && item.is_excluded) return false;
    return matchGlobalScope(item);
  });

  const counts = new Map();
  scoped.forEach(item => {
    const key = getItemModelFilterKey(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  });

  const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const totalCount = scoped.length;

  let html = `
    <button type="button" class="filter-btn slim-btn model-btn ${currentModelFilter === 'all' ? 'active' : ''}" data-model-val="all" onclick="setModelFilter('all')">
      전체 모델 <span style="opacity:0.7;">${totalCount}</span>
    </button>
  `;
  entries.forEach(([key, cnt]) => {
    const safeJsKey = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    html += `
      <button type="button" class="filter-btn slim-btn model-btn ${currentModelFilter === key ? 'active' : ''}" data-model-val="${escapeHtml(key)}" onclick="setModelFilter('${safeJsKey}')">
        ${escapeHtml(key)} <span style="opacity:0.7;">${cnt}</span>
      </button>
    `;
  });
  container.innerHTML = html;
}
window.renderModelFilterChips = renderModelFilterChips;

function setModelFilter(modelKey) {
  currentModelFilter = modelKey || 'all';
  renderModelFilterChips();
  updateAdvFilterSummaryUI();
  renderScoreDistPanel();
  renderGallery();
}
window.setModelFilter = setModelFilter;

function getItemPromptFilterKey(item) {
  const ver = item && item.prompt_version ? String(item.prompt_version).trim() : '';
  return ver || 'legacy';
}
window.getItemPromptFilterKey = getItemPromptFilterKey;

function renderPromptFilterChips() {
  const container = document.getElementById('prompt-filter-chips');
  if (!container) return;

  const scoped = allData.filter(item => {
    if (isHideExcluded && item.is_excluded) return false;
    return matchGlobalScope(item);
  });

  const counts = new Map();
  scoped.forEach(item => {
    const key = getItemPromptFilterKey(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  });

  const entries = Array.from(counts.entries()).sort((a, b) => {
    if (a[0] === 'legacy') return 1;
    if (b[0] === 'legacy') return -1;
    const na = parseInt(a[0].replace(/\D/g, ''), 10) || 0;
    const nb = parseInt(b[0].replace(/\D/g, ''), 10) || 0;
    return nb - na || a[0].localeCompare(b[0]);
  });

  let html = `
    <button type="button" class="filter-btn slim-btn prompt-btn ${currentPromptFilter === 'all' ? 'active' : ''}" data-prompt-val="all" onclick="setPromptFilter('all')">
      전체 버전 <span style="opacity:0.7;">${scoped.length}</span>
    </button>
  `;
  entries.forEach(([key, cnt]) => {
    const label = key === 'legacy' ? '미기록' : key;
    const safeJsKey = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    html += `
      <button type="button" class="filter-btn slim-btn prompt-btn ${currentPromptFilter === key ? 'active' : ''}" data-prompt-val="${escapeHtml(key)}" onclick="setPromptFilter('${safeJsKey}')">
        ${escapeHtml(label)} <span style="opacity:0.7;">${cnt}</span>
      </button>
    `;
  });
  container.innerHTML = html;
}
window.renderPromptFilterChips = renderPromptFilterChips;

function setPromptFilter(verKey) {
  currentPromptFilter = verKey || 'all';
  renderPromptFilterChips();
  updateAdvFilterSummaryUI();
  renderScoreDistPanel();
  renderGallery();
}
window.setPromptFilter = setPromptFilter;

function setFocalFilter(focalKey, btn) {
  currentFocalFilter = focalKey || 'all';
  window.currentFocalFilter = currentFocalFilter;
  document.querySelectorAll('.focal-btn').forEach(b => {
    const bKey = b.getAttribute ? b.getAttribute('data-focal-key') : null;
    if (btn) {
      b.classList.toggle('active', b === btn);
    } else if (bKey) {
      b.classList.toggle('active', bKey === currentFocalFilter);
    } else {
      b.classList.remove('active');
    }
  });
  updateFocalExactBadge();
  updateAdvFilterSummaryUI();
  renderScoreDistPanel();
  renderGallery();
  if (typeof currentView !== 'undefined' && currentView === 'timeline' && typeof renderGrowthTimeline === 'function') {
    renderGrowthTimeline();
  }
}

function clearFocalFilter() {
  setFocalFilter('all');
}

async function loadData() {
  const data = await API.fetchAnalyses(currentBurstDist);
  allData = Array.isArray(data) ? data : [];
  window.allData = allData;
  if (API && typeof API.fetchCollections === 'function') {
    try {
      const cols = await API.fetchCollections();
      allCollections = Array.isArray(cols) ? cols : [];
      window.allCollections = allCollections;
    } catch (e) {
      allCollections = [];
      window.allCollections = [];
    }
  }
  renderCollectionChips();
  renderModelFilterChips();
  renderPromptFilterChips();
  updateDateScopeUI();
  renderDateSessionChips();
  updateStats();
  if (typeof populateCompareSelects === 'function') populateCompareSelects();
  if (typeof populateTagSelectorAndQuickTags === 'function') populateTagSelectorAndQuickTags();
  if (typeof updateTagFilterUI === 'function') updateTagFilterUI();
  renderScoreDistPanel();
  renderGallery();
  if (typeof currentView !== 'undefined' && currentView === 'insights' && typeof renderTagInsights === 'function') {
    renderTagInsights();
  }
  if (typeof currentView !== 'undefined' && currentView === 'timeline' && typeof renderGrowthTimeline === 'function') {
    renderGrowthTimeline();
  }
}

const loadAnalyses = loadData;

async function changeBurstSensitivity(val) {
  currentBurstDist = parseInt(val, 10) || 15;
  await loadData();
}

function updateStats() {
  const totalEl = document.getElementById('total-count');
  const avgEl = document.getElementById('avg-score');
  const goodEl = document.getElementById('good-count');
  const summaryEl = document.getElementById('active-date-scope-summary');

  const scoped = getScopedData(allData);
  const activeScope = isDateScopeActive();

  if (totalEl) {
    totalEl.textContent = activeScope ? `${scoped.length} / ${allData.length}` : String(allData.length);
  }
  if (!scoped.length) {
    if (avgEl) avgEl.textContent = '0.0';
    if (goodEl) goodEl.textContent = '0';
    if (summaryEl) {
      if (activeScope) {
        summaryEl.style.display = 'inline';
        summaryEl.textContent = `🎯 [${getDateScopeLabel()}] 해당 기간 사진 0장`;
      } else {
        summaryEl.style.display = 'none';
      }
    }
    return;
  }
  const avgNum = scoped.reduce((acc, cur) => acc + cur.final_score, 0) / scoped.length;
  const avg = avgNum.toFixed(1);
  const good = scoped.filter(d => d.final_score >= 7.0).length;
  if (avgEl) avgEl.textContent = avg;
  if (goodEl) goodEl.textContent = String(good);

  if (summaryEl) {
    if (activeScope && allData.length > 0) {
      const globalAvg = allData.reduce((acc, cur) => acc + cur.final_score, 0) / allData.length;
      const diff = avgNum - globalAvg;
      const diffSign = diff >= 0 ? `+${diff.toFixed(2)}▲` : `${diff.toFixed(2)}▼`;
      summaryEl.style.display = 'inline';
      summaryEl.textContent = `🎯 [${getDateScopeLabel()}] ${scoped.length}장 · 평균 ${avgNum.toFixed(2)}점 (전체 대비 ${diffSign})`;
    } else {
      summaryEl.style.display = 'none';
    }
  }
}

function setBurstFilter(mode, btn) {
  currentBurstFilter = mode || 'all';
  document.querySelectorAll('.burst-btn, .burst-filter-btn').forEach(b => {
    const bVal = b.getAttribute ? b.getAttribute('data-burst-val') : null;
    if (btn) {
      b.classList.toggle('active', b === btn);
    } else if (bVal) {
      b.classList.toggle('active', bVal === currentBurstFilter);
    } else {
      b.classList.remove('active');
    }
  });
  updateAdvFilterSummaryUI();
  renderScoreDistPanel();
  renderGallery();
}

function toggleExpandBurstGroup(groupId, e) {
  if (e) e.stopPropagation();
  if (expandedBurstGroups.has(groupId)) {
    expandedBurstGroups.delete(groupId);
  } else {
    expandedBurstGroups.add(groupId);
  }
  renderGallery(false);
}

function setFilter(filter, btn) {
  currentFilter = filter;
  if (selectedScoreBin) {
    selectedScoreBin = null;
    updateScoreBinFilterBadge();
    renderScoreDistPanel();
  }
  document.querySelectorAll('.filter-btn:not(.burst-btn):not(.cat-btn):not(.focal-btn):not(.model-btn):not(.prompt-btn):not(.status-btn):not(.date-preset-btn):not(.date-session-chip):not(.collection-chip-btn):not(#btn-toggle-score-dist):not(#btn-toggle-date-drawer):not(#btn-toggle-adv-filters):not(#btn-clear-tag-filter):not(#btn-filter-missing-orig):not(#btn-toggle-hide-excluded)').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderGallery();
}

function matchGallerySearch(item, query) {
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const tagValues = [];
  if (item.aesthetic_tags && typeof item.aesthetic_tags === 'object') {
    Object.values(item.aesthetic_tags).forEach(v => {
      if (Array.isArray(v)) tagValues.push(...v);
      else if (v) tagValues.push(String(v));
    });
  }
  const haystack = [
    item.filename,
    item.final_reason,
    item.figure_category,
    item.review_status,
    item.lens_model,
    item.model,
    item.exif && item.exif.Model,
    item.exif && item.exif.LensModel,
    Array.isArray(item.strengths) ? item.strengths.join(' ') : '',
    Array.isArray(item.improvements) ? item.improvements.join(' ') : '',
    tagValues.join(' ')
  ].filter(Boolean).join(' ').toLowerCase();
  return tokens.every(tok => haystack.includes(tok));
}

function onGallerySearchInput(value) {
  gallerySearchQuery = String(value || '');
  const hasText = Boolean(gallerySearchQuery.trim());
  const clearBtn = document.getElementById('btn-clear-gallery-search');
  if (clearBtn) clearBtn.style.display = hasText ? 'inline-flex' : 'none';
  const kbdHint = document.getElementById('gallery-search-kbd');
  if (kbdHint) kbdHint.style.display = hasText ? 'none' : '';
  if (_gallerySearchTimer) clearTimeout(_gallerySearchTimer);
  _gallerySearchTimer = setTimeout(() => {
    renderGallery();
  }, 120);
}
window.onGallerySearchInput = onGallerySearchInput;

function clearGallerySearch() {
  gallerySearchQuery = '';
  const input = document.getElementById('gallery-search-input');
  if (input) input.value = '';
  const clearBtn = document.getElementById('btn-clear-gallery-search');
  if (clearBtn) clearBtn.style.display = 'none';
  const kbdHint = document.getElementById('gallery-search-kbd');
  if (kbdHint) kbdHint.style.display = '';
  renderGallery();
}
window.clearGallerySearch = clearGallerySearch;

function setReviewStatusFilter(status, btn = null) {
  currentReviewStatusFilter = status || 'all';
  window.currentReviewStatusFilter = currentReviewStatusFilter;
  document.querySelectorAll('.status-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.statusVal === currentReviewStatusFilter);
  });
  if (btn && btn.classList) btn.classList.add('active');
  updateAdvFilterSummaryUI();
  renderGallery();
}
window.setReviewStatusFilter = setReviewStatusFilter;

async function setPhotoReviewStatus(id, newStatus) {
  const item = allData.find(d => Number(d.id) === Number(id));
  if (!item) return;
  const prevStatus = item.review_status || '미검토';
  if (prevStatus === newStatus) return;
  item.review_status = newStatus;
  if (typeof currentDetailId !== 'undefined' && Number(currentDetailId) === Number(id)) {
    document.querySelectorAll('.ed-status-chip[data-status]').forEach(ch => {
      ch.classList.toggle('active', ch.dataset.status === newStatus);
    });
  }
  renderGallery(false);
  try {
    const res = await API.updateStatus(id, newStatus);
    if (!res || !res.success) {
      throw new Error((res && res.error) || '상태 저장 실패');
    }
    showToast(`검토 상태: ${newStatus}`, { type: 'success', duration: 1800 });
  } catch (err) {
    item.review_status = prevStatus;
    renderGallery(false);
    if (typeof currentDetailId !== 'undefined' && Number(currentDetailId) === Number(id)) {
      document.querySelectorAll('.ed-status-chip[data-status]').forEach(ch => {
        ch.classList.toggle('active', ch.dataset.status === prevStatus);
      });
    }
    showToast(`상태 변경 실패: ${err.message}`, { type: 'error' });
  }
}
window.setPhotoReviewStatus = setPhotoReviewStatus;

function filterList(list) {
  return list.filter(item => {
    // 0. Prompt test / statistical exclusion filter
    if (isHideExcluded && item.is_excluded) return false;

    // 0-a. Missing original (thumbnail-only) filter
    if (isMissingOriginalOnly && item.has_original !== false) return false;

    // 0-a2. Review status filter
    if (currentReviewStatusFilter && currentReviewStatusFilter !== 'all') {
      const st = item.review_status || '미검토';
      if (st !== currentReviewStatusFilter) return false;
    }

    // 0-a3. Integrated search query
    if (gallerySearchQuery && gallerySearchQuery.trim() && !matchGallerySearch(item, gallerySearchQuery)) return false;

    // 0-b. Global Scope filter (Collection + Date)
    if (!matchGlobalScope(item)) return false;

    // 1. Grade filter
    if (currentFilter === 'pro' && item.final_score < 9.0) return false;
    if (currentFilter === 'very_good' && (item.final_score < 8.0 || item.final_score >= 9.0)) return false;
    if (currentFilter === 'good' && (item.final_score < 7.0 || item.final_score >= 8.0)) return false;
    if (currentFilter === 'normal' && (item.final_score < 5.0 || item.final_score >= 7.0)) return false;

    // 1-b. Interactive 0.5-point Score Bin filter
    if (selectedScoreBin) {
      const targetScore = scoreDistMetric === 'user' ? item.user_score : item.final_score;
      if (!matchScoreBin(targetScore, selectedScoreBin)) return false;
    }

    // 2. Category filter
    if (currentCatFilter !== 'all' && item.figure_category !== currentCatFilter) return false;

    // 2-b. Focal length filter
    if (currentFocalFilter !== 'all' && !matchFocalFilter(item, currentFocalFilter)) return false;

    // 2-c. Evaluation model filter
    if (currentModelFilter !== 'all' && getItemModelFilterKey(item) !== currentModelFilter) return false;

    // 2-d. Grader prompt version filter
    if (currentPromptFilter !== 'all' && getItemPromptFilterKey(item) !== currentPromptFilter) return false;

    // 3. Burst filter
    if (currentBurstFilter === 'burst_only' && !item.is_burst) return false;
    if (currentBurstFilter === 'best_only' && item.is_burst && !item.is_best_pick) return false;

    // 4. Tag filter
    if (typeof selectedTags !== 'undefined' && selectedTags && selectedTags.size > 0 && typeof getAllTagsFromItem === 'function') {
      const itemTags = getAllTagsFromItem(item);
      if (typeof tagLogic !== 'undefined' && tagLogic === 'OR') {
        if (!Array.from(selectedTags).some(t => itemTags.has(t))) return false;
      } else {
        if (!Array.from(selectedTags).every(t => itemTags.has(t))) return false;
      }
    }

    // 5. Burst group collapse logic (only in 'stack' mode)
    if (currentBurstFilter === 'stack') {
      if (item.is_burst && !item.is_best_pick && !expandedBurstGroups.has(item.burst_group_id)) {
        return false;
      }
    }

    return true;
  });
}

function sortList(list) {
  const sortSelect = document.getElementById('sort-select');
  const sort = sortSelect ? sortSelect.value : currentSort;
  return [...list].sort((a, b) => {
    if (sort === 'score_desc' || sort === 'score-desc') return b.final_score - a.final_score;
    if (sort === 'score_asc' || sort === 'score-asc') return a.final_score - b.final_score;
    if (sort === 'calibrated_desc') {
      const ca = (typeof getCalibratedInfoForItem === 'function') ? getCalibratedInfoForItem(a) : null;
      const cb = (typeof getCalibratedInfoForItem === 'function') ? getCalibratedInfoForItem(b) : null;
      const sa = ca ? ca.effective : ((a.user_score !== null && a.user_score !== undefined) ? a.user_score : a.final_score);
      const sb = cb ? cb.effective : ((b.user_score !== null && b.user_score !== undefined) ? b.user_score : b.final_score);
      return (sb - sa) || (b.final_score - a.final_score);
    }
    if (sort === 'user_score_desc') {
      const sa = (a.user_score !== null && a.user_score !== undefined) ? a.user_score : -1;
      const sb = (b.user_score !== null && b.user_score !== undefined) ? b.user_score : -1;
      return sb - sa;
    }
    if (sort === 'user_score_asc') {
      const sa = (a.user_score !== null && a.user_score !== undefined) ? a.user_score : 999;
      const sb = (b.user_score !== null && b.user_score !== undefined) ? b.user_score : 999;
      return sa - sb;
    }
    if (sort === 'gap_desc' || sort === 'diff-desc') {
      const ga = (a.user_score !== null && a.user_score !== undefined) ? Math.abs(a.user_score - a.final_score) : -1;
      const gb = (b.user_score !== null && b.user_score !== undefined) ? Math.abs(b.user_score - b.final_score) : -1;
      return gb - ga;
    }
    if (sort === 'newest' || sort === 'date-desc') {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      const validA = Number.isNaN(timeA) ? 0 : timeA;
      const validB = Number.isNaN(timeB) ? 0 : timeB;
      return (validB - validA) || (b.id - a.id);
    }
    if (sort === 'captured_desc') {
      const timeA = a.captured_at ? new Date(a.captured_at).getTime() : -1;
      const timeB = b.captured_at ? new Date(b.captured_at).getTime() : -1;
      const validA = Number.isNaN(timeA) ? -1 : timeA;
      const validB = Number.isNaN(timeB) ? -1 : timeB;
      return (validB - validA) || (b.id - a.id);
    }
    if (sort === 'name') return a.filename.localeCompare(b.filename);
    return 0;
  });
}

function formatCapturedAt(value) {
  if (!value) return '촬영 시각 정보 없음';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return `촬영 ${value}`;
  return `촬영 ${date.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'medium' })}`;
}

function isFastAnalysisItem(item) {
  if (!item) return false;
  if (item.analysis_mode === 'fast') return true;
  if (item.analysis_mode === 'full') return false;
  const hasNotes = Boolean(
    (item.composition_notes && String(item.composition_notes).trim()) ||
    (item.lighting_notes && String(item.lighting_notes).trim()) ||
    (item.color_notes && String(item.color_notes).trim()) ||
    (item.technique_notes && String(item.technique_notes).trim())
  );
  const hasLists = Boolean(
    (Array.isArray(item.strengths) && item.strengths.length > 0) ||
    (Array.isArray(item.improvements) && item.improvements.length > 0)
  );
  return !(hasNotes || hasLists);
}

function renderMosaicTile(item) {
  const w = Number(item.width) || 4;
  const h = Number(item.height) || 3;
  const rawAr = (w > 0 && h > 0) ? (w / h) : 1.333;
  // Clamp extreme panoramas/strips slightly so rows stay balanced
  const ar = Math.min(2.4, Math.max(0.55, rawAr)).toFixed(4);
  const focalMm = getItemFocalMm(item);
  const isBatchChecked = isBatchSelectMode && selectedBatchIds.has(Number(item.id));
  const hasUserScore = item.user_score !== null && item.user_score !== undefined;
  const showStackExpand = currentBurstFilter === 'stack' && item.is_burst && item.is_best_pick;

  const metaParts = [];
  if (item.figure_category) metaParts.push(escapeHtml(item.figure_category));
  if (focalMm !== null) metaParts.push(`${Math.round(focalMm)}mm`);
  if (hasUserScore) metaParts.push(`내 점수 ${item.user_score.toFixed(1)}`);
  if (item.is_burst && item.is_best_pick) metaParts.push(`Best (${item.burst_total})`);
  else if (item.is_burst) metaParts.push('B컷');
  if (item.review_status === '토너먼트 1위') metaParts.push('토너먼트 1위');

  let restingDot = '';
  if (item.is_excluded) restingDot = '<span class="ed-tile-dot">제외</span>';
  else if (currentBurstFilter === 'stack' && item.is_burst && item.is_best_pick) {
    restingDot = `<span class="ed-tile-dot">${item.burst_total}장 묶음</span>`;
  }

  const useCalDisplay = (typeof isCalibratedGalleryDisplayOn === 'function' && isCalibratedGalleryDisplayOn());
  const calInfo = useCalDisplay && (typeof getCalibratedInfoForItem === 'function') ? getCalibratedInfoForItem(item) : null;
  const tileScoreHtml = calInfo
    ? `${calInfo.effective.toFixed(1)}<small>${calInfo.hasUser ? '내 점수' : '예상'} · AI ${item.final_score.toFixed(1)}</small>`
    : `${item.final_score.toFixed(1)}<small>/ 10</small>`;

  return `
    <article class="ed-tile ${item.is_excluded ? 'card-excluded' : ''} ${isBatchChecked ? 'ed-tile-selected' : ''} ${focusedGalleryPhotoId === Number(item.id) ? 'ed-photo-focused' : ''}" data-photo-id="${item.id}" style="--ar:${ar};" onclick="onGalleryCardClick(${item.id}, event)">
      <img class="ed-tile-img" src="/api/image/${item.id}" alt="${escapeHtml(item.filename)}" loading="lazy">
      ${restingDot}
      ${isBatchSelectMode ? `
        <div class="ed-tile-check">
          <span class="ed-tile-check-pill ${isBatchChecked ? 'checked' : ''}">${isBatchChecked ? '선택됨' : '선택'}</span>
          <button type="button" class="ed-tile-action-btn" title="상세 보기" onclick="event.stopPropagation(); openDetailModal(${item.id})">↗</button>
        </div>
      ` : ''}
      <div class="ed-tile-actions">
        <button type="button" class="ed-tile-action-btn" title="${item.is_excluded ? '통계에 다시 포함' : '통계에서 제외'}" onclick="event.stopPropagation(); toggleExcludeRecord(${item.id})">${item.is_excluded ? '↩' : '⊘'}</button>
        <button type="button" class="ed-tile-action-btn danger" title="이 분석 기록 삭제" onclick="event.stopPropagation(); deleteAnalysisRecord(${item.id})">×</button>
      </div>
      <div class="ed-tile-overlay">
        <div class="ed-tile-score">${tileScoreHtml}</div>
        <div class="ed-tile-title">${escapeHtml(item.filename)}</div>
        ${metaParts.length ? `<div class="ed-tile-meta">${metaParts.join(' · ')}</div>` : ''}
        ${showStackExpand ? `
          <button type="button" class="ed-tile-stack-btn" onclick="toggleExpandBurstGroup('${escapeHtml(item.burst_group_id)}', event)">
            ${expandedBurstGroups.has(item.burst_group_id) ? 'B컷 접기 ▲' : `B컷 ${item.burst_total - 1}장 펼치기 ▼`}
          </button>
        ` : ''}
      </div>
    </article>
  `;
}

function formatShortGrade(grade, score) {
  const s = Number(score) || 0;
  if (s >= 9.0) return '프로급';
  if (s >= 8.0) return '매우 우수';
  if (s >= 7.0) return '우수';
  if (s >= 5.0) return '보통';
  if (grade) return String(grade).slice(0, 8);
  return '미흡';
}

function renderGalleryCard(item) {
  const modelBadgeText = (window.ModelSettings && item.model)
    ? window.ModelSettings.formatBadge(item.model).replace(/[^\w가-힣.\-+ ]/g, '').trim()
    : (item.model || '');
  const focalMm = getItemFocalMm(item);
  const isFast = isFastAnalysisItem(item);
  const tagPillsHtml = typeof renderTagPills === 'function' ? renderTagPills(item.aesthetic_tags) : '';
  const isBatchChecked = isBatchSelectMode && selectedBatchIds.has(Number(item.id));
  const itemColIds = Array.isArray(item.collection_ids) ? item.collection_ids.map(Number) : [];
  const colNames = itemColIds
    .map(cid => (allCollections || []).find(c => Number(c.id) === cid))
    .filter(Boolean)
    .map(c => c.name);

  const metaParts = [];
  if (item.figure_category) metaParts.push(escapeHtml(item.figure_category));
  if (focalMm !== null) metaParts.push(`${Math.round(focalMm)}mm`);
  if (modelBadgeText) metaParts.push(escapeHtml(modelBadgeText));
  if (colNames.length) metaParts.push(escapeHtml(colNames.join(', ')));

  const statusTags = [];
  if (item.has_original === false) statusTags.push('<span class="ed-card-flag is-warn" title="고해상도 원본이 없어 DB 썸네일로 표시됩니다.">썸네일</span>');
  if (item.is_excluded) statusTags.push('<span class="ed-card-flag">통계 제외</span>');
  if (isFast) statusTags.push('<span class="ed-card-flag">⚡ 경량</span>');
  if (item.is_burst) {
    statusTags.push(item.is_best_pick
      ? `<span class="ed-card-flag is-pos">Best (${item.burst_total})</span>`
      : `<span class="ed-card-flag is-neg">B컷</span>`);
  }
  if (item.review_status === '토너먼트 1위') statusTags.push('<span class="ed-card-flag is-pos">토너먼트 1위</span>');
  else if (item.review_status === '검토 완료') statusTags.push('<span class="ed-card-flag is-pos">검토 완료</span>');
  else if (item.review_status === '확인 필요') statusTags.push('<span class="ed-card-flag is-warn">확인 필요</span>');
  if (item.sns_advice) statusTags.push('<span class="ed-card-flag">SNS크롭</span>');
  if (item.cross_check_opinion) {
    const ccProv = /gemini/i.test(item.cross_check_opinion.model || '') ? 'Gemini' : 'OpenAI';
    statusTags.push(`<span class="ed-card-flag">${ccProv} ${Number(item.cross_check_opinion.score).toFixed(1)}</span>`);
  }

  const useCalDisplay = (typeof isCalibratedGalleryDisplayOn === 'function' && isCalibratedGalleryDisplayOn());
  const calInfo = useCalDisplay && (typeof getCalibratedInfoForItem === 'function') ? getCalibratedInfoForItem(item) : null;
  const primaryScoreVal = calInfo ? calInfo.effective : item.final_score;
  const cardSubScoreHtml = calInfo
    ? (calInfo.hasUser
      ? `<span class="ed-card-user-score">내 점수 · AI ${item.final_score.toFixed(1)}</span>`
      : `<span class="ed-card-user-score">내 예상 · AI ${item.final_score.toFixed(1)}</span>`)
    : (item.user_score !== null && item.user_score !== undefined
      ? `<span class="ed-card-user-score">내 점수 ${item.user_score.toFixed(1)}</span>`
      : '');

  return `
    <article class="card ${item.is_excluded ? 'card-excluded' : ''} ${isBatchChecked ? 'ed-tile-selected' : ''} ${focusedGalleryPhotoId === Number(item.id) ? 'ed-photo-focused' : ''}" data-photo-id="${item.id}" onclick="onGalleryCardClick(${item.id}, event)">
      ${isBatchSelectMode ? `
        <div class="ed-tile-check">
          <span class="ed-tile-check-pill ${isBatchChecked ? 'checked' : ''}">${isBatchChecked ? '선택됨' : '선택'}</span>
          <button type="button" class="ed-tile-action-btn" title="상세 보기" onclick="event.stopPropagation(); openDetailModal(${item.id})">↗</button>
        </div>
      ` : ''}
      <button class="card-exclude-btn" title="${item.is_excluded ? '통계에 다시 포함' : '프롬프트 테스트/통계에서 제외'}" onclick="event.stopPropagation(); toggleExcludeRecord(${item.id})">${item.is_excluded ? '↩' : '⊘'}</button>
      <button class="card-delete-btn" title="이 분석 기록 삭제" onclick="event.stopPropagation(); deleteAnalysisRecord(${item.id})">×</button>
      <img class="card-thumb" src="/api/image/${item.id}" alt="${escapeHtml(item.filename)}" loading="lazy">
      <div class="card-body">
        <div class="card-header">
          <div style="min-width:0;flex:1;">
            <h3 class="card-title">${escapeHtml(item.filename)}</h3>
            <div class="ed-card-date">${escapeHtml(formatCapturedAt(item.captured_at))}</div>
          </div>
          <div class="score-badge">
            <span class="score-num">${primaryScoreVal.toFixed(1)}</span>
            <span class="score-grade" title="${escapeHtml(item.grade)}">${escapeHtml(formatShortGrade(item.grade, primaryScoreVal))}</span>
            ${cardSubScoreHtml}
          </div>
        </div>
        ${metaParts.length ? `<div class="ed-card-meta">${metaParts.join(' · ')}</div>` : ''}
        ${statusTags.length ? `<div class="ed-card-flags">${statusTags.join('')}</div>` : ''}
        <div class="mini-scores">
          <div><span>구도</span><strong>${item.composition_score.toFixed(1)}</strong></div>
          <div><span>조명</span><strong>${item.lighting_score.toFixed(1)}</strong></div>
          <div><span>색감</span><strong>${item.color_score.toFixed(1)}</strong></div>
          <div><span>기술</span><strong>${item.technique_score.toFixed(1)}</strong></div>
        </div>
        <div class="reason-box">${escapeHtml(item.final_reason)}</div>
        ${tagPillsHtml ? `<div class="tag-pills">${tagPillsHtml}</div>` : ''}
        ${currentBurstFilter === 'stack' && item.is_burst && item.is_best_pick ? `
          <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);display:flex;justify-content:space-between;align-items:center;" onclick="event.stopPropagation()">
            <span style="font-size:0.72rem;color:var(--muted);">연사 묶음 (${item.burst_total}장)</span>
            <button class="filter-btn slim-btn" onclick="toggleExpandBurstGroup('${escapeHtml(item.burst_group_id)}', event)">
              ${expandedBurstGroups.has(item.burst_group_id) ? 'B컷 접기 ▲' : `B컷 ${item.burst_total - 1}장 펼치기 ▼`}
            </button>
          </div>
        ` : ''}
      </div>
    </article>
  `;
}

function renderGallery(resetPaging = true) {
  if (resetPaging) {
    currentGalleryRenderCount = GALLERY_PAGE_SIZE;
  }
  const container = document.getElementById('gallery-grid');
  if (!container) return;

  applyGalleryLayoutUI();
  const filtered = sortList(filterList(allData));
  if (!filtered.length) {
    container.innerHTML = '<div class="ed-empty-state" style="grid-column:1/-1;text-align:center;padding:88px 20px;color:var(--muted);font-size:0.9rem;">해당 조건의 사진이 없습니다.</div>';
    return;
  }

  const itemsToRender = filtered.slice(0, currentGalleryRenderCount);
  const hasMore = filtered.length > currentGalleryRenderCount;

  const isMosaic = galleryLayout === 'mosaic';
  let html = itemsToRender.map(item => isMosaic ? renderMosaicTile(item) : renderGalleryCard(item)).join('');

  if (hasMore) {
    html += `
      <div id="gallery-sentinel" style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:0.86rem;cursor:pointer;" onclick="loadMoreGalleryItems()">
        <span>⏳ 더 많은 사진 로딩 중... (${currentGalleryRenderCount} / ${filtered.length}장 표시됨, 클릭 시 즉시 더 보기)</span>
      </div>
    `;
  }

  container.innerHTML = html;
  setupGalleryObserver(filtered.length);
}

function loadMoreGalleryItems() {
  const filtered = sortList(filterList(allData));
  if (currentGalleryRenderCount >= filtered.length) return;
  currentGalleryRenderCount += GALLERY_PAGE_SIZE;
  renderGallery(false);
}

function setupGalleryObserver(totalCount) {
  if (galleryObserver) {
    galleryObserver.disconnect();
    galleryObserver = null;
  }

  const sentinel = document.getElementById('gallery-sentinel');
  if (!sentinel) return;

  if ('IntersectionObserver' in window) {
    galleryObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          loadMoreGalleryItems();
        }
      });
    }, {
      rootMargin: '300px 0px',
      threshold: 0.01
    });
    galleryObserver.observe(sentinel);
  }
}

function renderBurstThumbnails(groupId, currentId) {
  if (!groupId) return '';
  const groupItems = allData.filter(d => d.burst_group_id === groupId).sort((a, b) => a.burst_rank - b.burst_rank);
  return groupItems.map(m => `
    <img src="/api/image/${m.id}"
         class="burst-thumb-link ${m.id === currentId ? 'current' : ''} ${m.is_best_pick ? 'is-best' : ''}"
         title="${m.is_best_pick ? '👑 1위 Best Pick' : `${m.burst_rank}위 B컷 (${escapeHtml(m.drop_reason)})`}"
         onclick="event.stopPropagation(); openDetailModal(${m.id})">
  `).join('');
}

async function deleteAnalysisRecord(id) {
  const numId = Number(id);
  const index = allData.findIndex(d => Number(d.id) === numId);
  if (index === -1) return;
  const item = allData[index];
  const name = item ? `"${item.filename}"` : `ID ${id}`;

  // Cancel any prior pending timer for the same ID
  if (_pendingDeletes.has(numId)) {
    clearTimeout(_pendingDeletes.get(numId).timer);
    _pendingDeletes.delete(numId);
  }

  // Optimistically remove from view
  allData.splice(index, 1);
  const detailId = (typeof currentDetailId !== 'undefined' && currentDetailId !== null) ? Number(currentDetailId) : Number(window.currentDetailId);
  if (detailId === numId && typeof closeDetailModal === 'function') {
    closeDetailModal();
  }
  renderGallery(false);
  renderScoreDistPanel();
  updateStats();

  const restore = () => {
    const entry = _pendingDeletes.get(numId);
    if (!entry) return;
    clearTimeout(entry.timer);
    _pendingDeletes.delete(numId);
    if (!allData.some(d => Number(d.id) === numId)) {
      allData.splice(Math.min(entry.index, allData.length), 0, entry.item);
    }
    renderGallery(false);
    renderScoreDistPanel();
    updateStats();
    showToast(`${name} 삭제를 취소했습니다.`, { type: 'info', duration: 2200 });
  };

  const timer = setTimeout(async () => {
    const entry = _pendingDeletes.get(numId);
    _pendingDeletes.delete(numId);
    try {
      const result = await API.deleteAnalyses(numId);
      if (!result || !result.success) {
        throw new Error((result && result.error) || '알 수 없는 오류');
      }
      await loadData();
    } catch (err) {
      if (entry && !allData.some(d => Number(d.id) === numId)) {
        allData.splice(Math.min(entry.index, allData.length), 0, entry.item);
        renderGallery(false);
        renderScoreDistPanel();
        updateStats();
      }
      showToast(`삭제 실패: ${err.message}`, { type: 'error', duration: 4500 });
    }
  }, 5000);

  _pendingDeletes.set(numId, { timer, item, index });
  showToast(`${name} 삭제됨`, {
    type: 'warn',
    duration: 5000,
    actionLabel: '실행 취소',
    onAction: restore
  });
}

async function exportAllXmp(btn) {
  const origText = btn ? btn.textContent : '';
  if (btn) {
    btn.textContent = 'XMP 생성 중...';
    btn.disabled = true;
  }
  try {
    const data = await API.exportXmp();
    if (data.success) {
      let msg = `XMP ${data.count}건 생성 완료`;
      if (data.skipped && data.skipped.length > 0) {
        msg += ` · 원본 없음 ${data.skipped.length}건 건너뜀`;
      }
      if (data.errors && data.errors.length > 0) {
        msg += ` · 오류 ${data.errors.length}건`;
      }
      showToast(msg, { type: data.errors && data.errors.length ? 'warn' : 'success', duration: 4800 });
    } else {
      showToast(`XMP 내보내기 실패: ${data.error}`, { type: 'error', duration: 4500 });
    }
  } catch (err) {
    showToast(`오류: ${err.message}`, { type: 'error', duration: 4500 });
  } finally {
    if (btn) {
      btn.textContent = origText;
      btn.disabled = false;
    }
  }
}

// --- Global Keyboard Shortcuts ---
window.addEventListener('keydown', (e) => {
  const activeTag = document.activeElement?.tagName?.toLowerCase();
  if (['input', 'textarea', 'select'].includes(activeTag)) {
    if (e.key === 'Escape' && document.activeElement?.id === 'gallery-search-input') {
      if (gallerySearchQuery) clearGallerySearch();
      document.activeElement.blur();
    }
    return;
  }
  const tourModal = document.getElementById('tournament-modal');
  if (tourModal && tourModal.style.display === 'flex') {
    if (typeof handleTournamentKey === 'function') {
      handleTournamentKey(e);
    }
    return;
  }
  const pickerModal = document.getElementById('compare-picker-modal');
  const pickerOpen = pickerModal && pickerModal.style.display === 'flex';
  const detailModal = document.getElementById('detail-modal');
  const detailOpen = detailModal && detailModal.style.display === 'flex';
  const helpModal = document.getElementById('shortcut-help-modal');
  const helpOpen = helpModal && helpModal.style.display === 'flex';
  const otherModalOpen = ['usage-modal', 'upload-modal', 'model-settings-modal', 'batch-reanalyze-modal', 'blind-rating-modal'].some(id => {
    const el = document.getElementById(id);
    return el && el.style.display === 'flex';
  });
  const activeView = window.currentView || 'gallery';

  if (e.key === 'Escape') {
    if (helpOpen) { closeShortcutHelp(); return; }
    if (pickerOpen && typeof closeComparePicker === 'function') { closeComparePicker(); return; }
    if (detailOpen && typeof closeDetailModal === 'function') { closeDetailModal(); return; }
    if (otherModalOpen) {
      if (typeof closeUsageModal === 'function') closeUsageModal();
      if (typeof closeUploadModal === 'function') closeUploadModal();
      if (typeof closeModelSettingsModal === 'function') closeModelSettingsModal();
      if (typeof closeBatchReanalyzeModal === 'function') closeBatchReanalyzeModal();
      if (typeof closeBlindRatingModal === 'function') closeBlindRatingModal();
      return;
    }
    if (typeof closeToolsMenu === 'function') closeToolsMenu();
    if (isBatchSelectMode) {
      toggleBatchSelectMode(false);
    }
    return;
  }

  // Global shortcut cheatsheet toggle (?)
  if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    toggleShortcutHelp();
    return;
  }
  if (helpOpen || otherModalOpen || pickerOpen) return;

  // Detail Lightbox Shortcuts
  if (detailOpen) {
    if (e.key === 'ArrowRight' || e.key === 'k' || e.key === 'K') {
      if (typeof navigateDetail === 'function') navigateDetail(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
      if (typeof navigateDetail === 'function') navigateDetail(-1);
    } else if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      if (typeof toggleZoom === 'function') toggleZoom();
    } else if (typeof currentDetailId !== 'undefined' && currentDetailId !== null) {
      const scoreKeys = { '6': 6.0, '7': 7.0, '8': 8.0, '9': 9.0, '0': 10.0 };
      if (Object.prototype.hasOwnProperty.call(scoreKeys, e.key) && typeof setQuickUserScore === 'function') {
        setQuickUserScore(currentDetailId, scoreKeys[e.key]);
      } else if (e.key === 'e' || e.key === 'E') {
        toggleExcludeRecord(currentDetailId);
      } else if (e.key === 'p' || e.key === 'P') {
        setPhotoReviewStatus(currentDetailId, '검토 완료');
      } else if (e.key === 'w' || e.key === 'W') {
        setPhotoReviewStatus(currentDetailId, '확인 필요');
      } else if (e.key === 'u' || e.key === 'U') {
        setPhotoReviewStatus(currentDetailId, '미검토');
      }
    }
    return;
  }

  // Global Ctrl+A / Cmd+A inside Gallery view selects all filtered photos
  if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A') && activeView === 'gallery') {
    e.preventDefault();
    selectAllFilteredPhotos();
    return;
  }

  // Ignore other Ctrl/Cmd/Alt browser shortcuts
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  // Global View Tabs (1–4) & Quick UI Toggles
  if (e.key === '1' && typeof switchView === 'function') { switchView('gallery'); return; }
  if (e.key === '2' && typeof switchView === 'function') { switchView('compare'); return; }
  if (e.key === '3' && typeof switchView === 'function') { switchView('insights'); return; }
  if (e.key === '4' && typeof switchView === 'function') { switchView('timeline'); return; }
  if ((e.key === 'd' || e.key === 'D') && typeof toggleTheme === 'function') { toggleTheme(); return; }
  if (e.key === '/' && activeView === 'gallery') {
    const searchEl = document.getElementById('gallery-search-input');
    if (searchEl) {
      e.preventDefault();
      searchEl.focus();
      searchEl.select();
    }
    return;
  }

  // 1:1 Compare View Shortcuts
  if (activeView === 'compare') {
    if (e.key === 'ArrowRight' || e.key === 'k' || e.key === 'K') {
      if (typeof stepCompareFilmstrip === 'function') stepCompareFilmstrip(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
      if (typeof stepCompareFilmstrip === 'function') stepCompareFilmstrip(-1);
    } else if (e.key === 's' || e.key === 'S' || e.key === 'x' || e.key === 'X') {
      if (typeof swapCompareSlots === 'function') swapCompareSlots();
    } else if (e.key === 'a' || e.key === 'A') {
      if (typeof openComparePicker === 'function') openComparePicker('a');
    } else if (e.key === 'b' || e.key === 'B') {
      if (typeof openComparePicker === 'function') openComparePicker('b');
    }
    return;
  }

  // Gallery View Keyboard Navigation, Selection & Quick Actions
  if (activeView === 'gallery') {
    if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      moveGalleryFocusHorizontal(1, e.shiftKey);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moveGalleryFocusHorizontal(-1, e.shiftKey);
    } else if (e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
      e.preventDefault();
      moveGalleryFocusVertical(1);
    } else if (e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') {
      e.preventDefault();
      moveGalleryFocusVertical(-1);
    } else if (e.key === 'Enter' && focusedGalleryPhotoId !== null) {
      e.preventDefault();
      openDetailModal(focusedGalleryPhotoId);
    } else if (e.key === ' ' || e.code === 'Space') {
      if (focusedGalleryPhotoId !== null) {
        e.preventDefault();
        const prevWasBatch = isBatchSelectMode;
        isBatchSelectMode = true;
        toggleBatchSelectPhoto(focusedGalleryPhotoId, e);
        if (!prevWasBatch) renderGallery(false);
      }
    } else if ((e.key === 'c' || e.key === 'C') && selectedBatchIds.size === 2) {
      compareSelectedPair();
    } else if (e.key === 'm' || e.key === 'M') {
      setGalleryLayout(galleryLayout === 'mosaic' ? 'cards' : 'mosaic');
    } else if (e.key === 'h' || e.key === 'H') {
      if (typeof toggleScoreDistPanel === 'function') toggleScoreDistPanel();
    } else if (e.key === 'g' || e.key === 'G') {
      toggleHideExcluded();
    } else if ((e.key === 'e' || e.key === 'E') && focusedGalleryPhotoId !== null) {
      toggleExcludeRecord(focusedGalleryPhotoId);
    } else if ((e.key === 'p' || e.key === 'P') && focusedGalleryPhotoId !== null) {
      setPhotoReviewStatus(focusedGalleryPhotoId, '검토 완료');
    } else if ((e.key === 'w' || e.key === 'W') && focusedGalleryPhotoId !== null) {
      setPhotoReviewStatus(focusedGalleryPhotoId, '확인 필요');
    } else if ((e.key === 'u' || e.key === 'U') && focusedGalleryPhotoId !== null) {
      setPhotoReviewStatus(focusedGalleryPhotoId, '미검토');
    }
  }
});

window.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initEditorialChrome();
  if (typeof updateCalibratedToggleUI === 'function') updateCalibratedToggleUI();
  loadData();
});

// Global scope export
window.escapeHtml = escapeHtml;
window.formatCapturedAt = formatCapturedAt;
window.renderBurstThumbnails = renderBurstThumbnails;
window.loadData = loadData;
window.loadAnalyses = loadAnalyses;
window.renderGallery = renderGallery;
window.filterList = filterList;
window.sortList = sortList;
window.deleteAnalysisRecord = deleteAnalysisRecord;
window.exportAllXmp = exportAllXmp;
window.changeBurstSensitivity = changeBurstSensitivity;
window.setFilter = setFilter;
window.setCatFilter = setCatFilter;
window.setFocalFilter = setFocalFilter;
window.clearFocalFilter = clearFocalFilter;
window.getItemFocalMm = getItemFocalMm;
window.getItemFocalBandKey = getItemFocalBandKey;
window.matchFocalFilter = matchFocalFilter;
window.isFastAnalysisItem = isFastAnalysisItem;
window.setBurstFilter = setBurstFilter;
window.toggleExpandBurstGroup = toggleExpandBurstGroup;
window.initTheme = initTheme;
window.toggleTheme = toggleTheme;
window.toggleToolsMenu = toggleToolsMenu;
window.closeToolsMenu = closeToolsMenu;
window.setGalleryLayout = setGalleryLayout;
window.selectedBatchIds = selectedBatchIds;
window.isBatchSelectMode = isBatchSelectMode;

function toggleHideExcluded() {
  isHideExcluded = !isHideExcluded;
  window.isHideExcluded = isHideExcluded;
  updateHideExcludedButtonUI();
  renderModelFilterChips();
  renderPromptFilterChips();
  renderGallery();
  renderScoreDistPanel();
}

function toggleMissingOriginalFilter(forceState = null) {
  isMissingOriginalOnly = (typeof forceState === 'boolean') ? forceState : !isMissingOriginalOnly;
  window.isMissingOriginalOnly = isMissingOriginalOnly;
  const btn = document.getElementById('btn-filter-missing-orig');
  if (btn) btn.classList.toggle('active', isMissingOriginalOnly);
  updateAdvFilterSummaryUI();
  renderGallery();
}
window.toggleMissingOriginalFilter = toggleMissingOriginalFilter;

function updateHideExcludedButtonUI() {
  const btn = document.getElementById('btn-toggle-hide-excluded');
  const label = document.getElementById('label-hide-excluded');
  if (!btn || !label) return;
  btn.style.background = '';
  btn.style.color = '';
  btn.style.borderColor = '';
  if (isHideExcluded) {
    btn.classList.add('active');
    label.textContent = '테스트 숨김';
  } else {
    btn.classList.remove('active');
    label.textContent = '제외 포함';
  }
}

async function toggleExcludeRecord(id, targetState = null) {
  const item = allData.find(d => Number(d.id) === Number(id));
  if (!item) return;
  const newState = (targetState !== null) ? targetState : !item.is_excluded;
  try {
    const res = await fetch('/api/toggle-exclude', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, is_excluded: newState })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showToast(data.error || '제외 상태 변경에 실패했습니다.', { type: 'error' });
      return;
    }
    item.is_excluded = newState;
    showToast(newState ? '통계에서 제외했습니다.' : '통계에 다시 포함했습니다.', { type: 'info', duration: 2000 });
    renderModelFilterChips();
    renderPromptFilterChips();
    renderGallery(false);
    renderScoreDistPanel();
    if (typeof renderTagInsights === 'function' && window.currentView === 'insights') {
      renderTagInsights();
    }
    if (typeof renderGrowthTimeline === 'function' && window.currentView === 'timeline') {
      renderGrowthTimeline();
    }
    if (typeof currentDetailId !== 'undefined' && Number(currentDetailId) === Number(id)) {
      if (typeof openDetailModal === 'function') openDetailModal(id);
    }
  } catch (err) {
    console.error(err);
    showToast('서버 통신 오류가 발생했습니다.', { type: 'error' });
  }
}

async function applyBatchExclude(isExcluded) {
  if (!selectedBatchIds || selectedBatchIds.size === 0) {
    showToast('선택된 사진이 없습니다.', { type: 'warn' });
    return;
  }
  const ids = Array.from(selectedBatchIds);
  const actionText = isExcluded ? '통계에서 제외' : '통계에 다시 포함';
  if (!confirm(`선택한 ${ids.length}장의 사진을 ${actionText}하시겠습니까?`)) {
    return;
  }
  try {
    const res = await fetch('/api/batch-exclude', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, is_excluded: isExcluded })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      alert(data.error || '일괄 처리에 실패했습니다.');
      return;
    }
    ids.forEach(id => {
      const item = allData.find(d => Number(d.id) === Number(id));
      if (item) item.is_excluded = isExcluded;
    });
    renderModelFilterChips();
    renderPromptFilterChips();
    renderGallery(false);
    renderScoreDistPanel();
    if (typeof renderTagInsights === 'function' && window.currentView === 'insights') {
      renderTagInsights();
    }
    if (typeof renderGrowthTimeline === 'function' && window.currentView === 'timeline') {
      renderGrowthTimeline();
    }
    alert(`총 ${data.count}장의 사진이 ${actionText}되었습니다.`);
  } catch (err) {
    console.error(err);
    alert('일괄 처리 중 오류가 발생했습니다.');
  }
}

window.updateBatchSelectBarUI = updateBatchSelectBarUI;
window.toggleHideExcluded = toggleHideExcluded;
window.updateHideExcludedButtonUI = updateHideExcludedButtonUI;
window.toggleExcludeRecord = toggleExcludeRecord;
window.applyBatchExclude = applyBatchExclude;
window.isHideExcluded = isHideExcluded;
