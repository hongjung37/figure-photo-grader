// static/js/score_distribution.js - Interactive 0.5 & 0.1 Score Distribution Histogram Panel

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

window.toggleScoreDistPanel = toggleScoreDistPanel;
window.setScoreDistMetric = setScoreDistMetric;
window.selectScoreBin = selectScoreBin;
window.clearScoreBinFilter = clearScoreBinFilter;
window.updateScoreBinFilterBadge = updateScoreBinFilterBadge;
window.renderScoreDistPanel = renderScoreDistPanel;
