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

// (Collection & date scope helpers moved to static/js/scope_collections.js)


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

// (Shortcuts moved to static/js/shortcuts.js; batch collection, drawers & score distribution moved to scope_collections.js & score_distribution.js)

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
    html += `
      <button type="button" class="filter-btn slim-btn model-btn ${currentModelFilter === key ? 'active' : ''}" data-model-val="${escapeHtml(key)}" onclick="setModelFilter(this.dataset.modelVal)">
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
    html += `
      <button type="button" class="filter-btn slim-btn prompt-btn ${currentPromptFilter === key ? 'active' : ''}" data-prompt-val="${escapeHtml(key)}" onclick="setPromptFilter(this.dataset.promptVal)">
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
          <button type="button" class="ed-tile-stack-btn" data-burst-id="${escapeHtml(item.burst_group_id)}" onclick="toggleExpandBurstGroup(this.dataset.burstId, event)">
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
    const ccModel = item.cross_check_opinion.model || '';
    const ccProv = ccModel ? escapeHtml(getItemModelFilterKey({ model: ccModel })) : ModelSettings.providerLabel(ccModel);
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
            <button class="filter-btn slim-btn" data-burst-id="${escapeHtml(item.burst_group_id)}" onclick="toggleExpandBurstGroup(this.dataset.burstId, event)">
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

// (Global keyboard shortcuts moved to static/js/shortcuts.js)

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
