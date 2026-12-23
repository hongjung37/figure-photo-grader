/**
 * static/js/growth_timeline.js
 * Photo Score Growth & Progression Timeline Chart
 * Visualizes score progression, Top-25% percentile, user ratings, and subscore evolution
 * across Multiple Scales: Session, Weekly, Monthly, Quarterly, and Cumulative Mileage.
 */

function safeEscapeHtml(str) {
  if (typeof escapeHtml === 'function') return escapeHtml(str);
  if (typeof window !== 'undefined' && typeof window.escapeHtml === 'function') return window.escapeHtml(str);
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function safeSetTimeout(fn, ms) {
  if (typeof setTimeout !== 'undefined') return setTimeout(fn, ms);
  if (typeof window !== 'undefined' && typeof window.setTimeout !== 'undefined') return window.setTimeout(fn, ms);
  try { fn(); } catch (e) {}
  return null;
}

function safeClearTimeout(id) {
  if (!id) return;
  if (typeof clearTimeout !== 'undefined') return clearTimeout(id);
  if (typeof window !== 'undefined' && typeof window.clearTimeout !== 'undefined') return window.clearTimeout(id);
}

// Timeline View State
// 'session' | 'weekly' | 'monthly' | 'quarterly' | 'mileage'
let timelineGrouping = 'session'; 

let timelineActiveMetrics = {
  avg: true,     // AI 종합 평균 (Overall AI Average)
  top25: true,   // 🎯 상위 25% 평균 (Top 25% / A컷 풀)
  best: true,    // 👑 AI 최고점 (Peak Score)
  userAvg: true, // 👤 내 점수 평균 (User Rating Average)
  comp: false,   // 구도 (Composition)
  light: false,  // 조명 (Lighting)
  color: false,  // 색감 (Color)
  tech: false    // 기술 (Technique)
};

const TIMELINE_METRIC_CONFIG = {
  avg: { key: 'avg', label: 'AI 평균', color: 'var(--chart-ai)', strokeWidth: 2.2, dash: '' },
  top25: { key: 'top25', label: '상위 25% (A컷)', color: 'var(--chart-top25)', strokeWidth: 1.6, dash: '5 3' },
  best: { key: 'best', label: 'AI 최고점', color: 'var(--chart-best)', strokeWidth: 1.2, dash: '2 3' },
  userAvg: { key: 'userAvg', label: '내 점수 평균', color: 'var(--chart-user)', strokeWidth: 1.9, dash: '' },
  comp: { key: 'comp', label: '구도', color: 'var(--chart-comp)', strokeWidth: 1.3, dash: '' },
  light: { key: 'light', label: '조명', color: 'var(--chart-light)', strokeWidth: 1.3, dash: '4 2' },
  color: { key: 'color', label: '색감', color: 'var(--chart-color)', strokeWidth: 1.3, dash: '2 2' },
  tech: { key: 'tech', label: '기술', color: 'var(--chart-tech)', strokeWidth: 1.3, dash: '' }
};

let timelineTooltipTimer = null;

function scheduleHideTimelineTooltip() {
  timelineTooltipTimer = safeSetTimeout(() => {
    hideTimelineTooltip();
  }, 180);
}
window.scheduleHideTimelineTooltip = scheduleHideTimelineTooltip;

function cancelHideTimelineTooltip() {
  if (timelineTooltipTimer) {
    safeClearTimeout(timelineTooltipTimer);
    timelineTooltipTimer = null;
  }
}
window.cancelHideTimelineTooltip = cancelHideTimelineTooltip;

function hideTimelineTooltip() {
  cancelHideTimelineTooltip();
  const tooltip = document.getElementById('timeline-tooltip');
  if (tooltip) tooltip.style.display = 'none';
  const crosshair = document.getElementById('timeline-crosshair');
  if (crosshair) crosshair.style.display = 'none';
}
window.hideTimelineTooltip = hideTimelineTooltip;

/**
 * Extract item date string (YYYY-MM-DD) using smart basis (EXIF captured_at first, fallback created_at)
 */
function extractTimelineItemDate(item) {
  if (!item) return null;
  if (typeof getItemDateStr === 'function') {
    const s = getItemDateStr(item, 'smart');
    if (s && s.length >= 10) return s.slice(0, 10);
  }
  const cap = item.captured_at ? String(item.captured_at).trim().slice(0, 10).replace(/[:/]/g, '-') : null;
  const cre = item.created_at ? String(item.created_at).trim().slice(0, 10).replace(/[:/]/g, '-') : null;
  return cap || cre;
}

/**
 * ISO Week calculation helpers (Pure Math, zero external library)
 */
function getIsoWeekInfo(dateStr) {
  const parts = dateStr.split('-').map(Number);
  const y = parts[0], m = parts[1], d = parts[2];
  const target = new Date(y, m - 1, d);
  const dayNr = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = target.getTime();
  const year = target.getFullYear();
  target.setMonth(0, 1);
  if (target.getDay() !== 4) {
    target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7);
  }
  const weekNr = 1 + Math.ceil((firstThursday - target.getTime()) / 604800000);
  const weekKey = `${year}-W${String(weekNr).padStart(2, '0')}`;
  const label = `${m}월 ${weekNr}주차`;
  return { weekKey, weekNr, year, label };
}

function getIsoWeekRange(year, week) {
  const jan4 = new Date(year, 0, 4);
  const dayOfWeek = jan4.getDay() || 7;
  const monWeek1 = new Date(jan4.getTime() - (dayOfWeek - 1) * 86400000);
  const targetMon = new Date(monWeek1.getTime() + (week - 1) * 7 * 86400000);
  const targetSun = new Date(targetMon.getTime() + 6 * 86400000);
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { fromStr: fmt(targetMon), toStr: fmt(targetSun) };
}

/**
 * Quarterly calculation helpers
 */
function getQuarterInfo(dateStr) {
  const parts = dateStr.split('-').map(Number);
  const y = parts[0], m = parts[1];
  const q = Math.ceil(m / 3);
  const seasonLabels = { 1: '1분기 (겨울·초봄)', 2: '2분기 (봄·초여름)', 3: '3분기 (여름·초가을)', 4: '4분기 (가을·초겨울)' };
  const quarterKey = `${y}-Q${q}`;
  const label = `${y}년 ${q}분기`;
  const seasonTitle = `${y}년 ${seasonLabels[q]}`;
  return { quarterKey, year: y, quarter: q, label, seasonTitle };
}

function getQuarterRange(year, quarter) {
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = quarter * 3;
  const lastDay = new Date(year, endMonth, 0).getDate();
  const fromStr = `${year}-${String(startMonth).padStart(2, '0')}-01`;
  const toStr = `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { fromStr, toStr };
}

/**
 * Get active filter subtitle/badge for timeline
 */
function getTimelineActiveFiltersInfo() {
  const parts = [];
  if (typeof currentCatFilter !== 'undefined' && currentCatFilter !== 'all') {
    parts.push(`🎬 ${currentCatFilter}`);
  }
  if (typeof currentFocalFilter !== 'undefined' && currentFocalFilter !== 'all') {
    const fLabel = (typeof getFocalBandLabel === 'function') ? getFocalBandLabel(currentFocalFilter) : currentFocalFilter;
    parts.push(`🔭 ${fLabel}`);
  }
  if (typeof currentCollectionFilter !== 'undefined' && currentCollectionFilter !== 'all') {
    const colName = (typeof getCollectionNameById === 'function') ? getCollectionNameById(currentCollectionFilter) : currentCollectionFilter;
    parts.push(`📁 ${colName}`);
  }
  return parts.length ? parts.join(' · ') : null;
}

function resetTimelineSubFilters() {
  if (typeof setCatFilter === 'function') setCatFilter('all');
  if (typeof setFocalFilter === 'function') setFocalFilter('all');
  renderGrowthTimeline();
}
window.resetTimelineSubFilters = resetTimelineSubFilters;

/**
 * Group photos across all 5 dimensions (session, weekly, monthly, quarterly, mileage)
 * Automatically respects active category, focal length, collection, and tag filters!
 */
function computeGrowthTimelineData(grouping = timelineGrouping) {
  const rawAll = (typeof allData !== 'undefined' && Array.isArray(allData)) ? allData : [];
  
  // Filter source items respecting Category, Focal Length, Collection, and Tags
  const sourceItems = rawAll.filter(item => {
    if (!item) return false;
    if (item.is_excluded) return false;
    if (typeof matchCollectionScope === 'function' && !matchCollectionScope(item)) return false;
    if (typeof currentCatFilter !== 'undefined' && currentCatFilter !== 'all' && item.figure_category !== currentCatFilter) return false;
    if (typeof currentFocalFilter !== 'undefined' && currentFocalFilter !== 'all' && typeof matchFocalFilter === 'function' && !matchFocalFilter(item, currentFocalFilter)) return false;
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

  if (!sourceItems.length) return [];

  // Sort items chronologically ascending
  const sortedItems = [...sourceItems].sort((a, b) => {
    const da = extractTimelineItemDate(a) || '';
    const db = extractTimelineItemDate(b) || '';
    return da.localeCompare(db);
  });

  const points = [];

  // Helper for computing group metrics
  const computeGroupStats = (key, label, fullDate, items, extraMeta = {}) => {
    const count = items.length;
    if (count === 0) return null;

    let sumFinal = 0, sumComp = 0, sumLight = 0, sumColor = 0, sumTech = 0;
    let maxFinal = -Infinity;
    let bestItem = items[0];

    for (const it of items) {
      const score = Number(it.final_score || 0);
      sumFinal += score;
      if (score > maxFinal) {
        maxFinal = score;
        bestItem = it;
      }
      sumComp += Number(it.composition_score || 0);
      sumLight += Number(it.lighting_score || 0);
      sumColor += Number(it.color_score || 0);
      sumTech += Number(it.technique_score || 0);
    }

    const avgFinal = Math.round((sumFinal / count) * 10) / 10;
    const bestFinal = Math.round(maxFinal * 10) / 10;
    const avgComp = Math.round((sumComp / count) * 10) / 10;
    const avgLight = Math.round((sumLight / count) * 10) / 10;
    const avgColor = Math.round((sumColor / count) * 10) / 10;
    const avgTech = Math.round((sumTech / count) * 10) / 10;

    // Top 25% Percentile (A컷 풀 평균, 노이즈 절사)
    const sortedByScore = [...items].sort((a, b) => Number(b.final_score || 0) - Number(a.final_score || 0));
    const k25 = Math.max(1, Math.ceil(items.length * 0.25));
    const top25Items = sortedByScore.slice(0, k25);
    const top25Sum = top25Items.reduce((acc, it) => acc + Number(it.final_score || 0), 0);
    const top25Avg = Math.round((top25Sum / k25) * 10) / 10;

    // User Ratings Calculation
    const userScoredItems = items.filter(it => it.user_score !== null && it.user_score !== undefined && !isNaN(Number(it.user_score)));
    let userAvg = null;
    let userBest = null;
    if (userScoredItems.length > 0) {
      const userSum = userScoredItems.reduce((acc, it) => acc + Number(it.user_score), 0);
      userAvg = Math.round((userSum / userScoredItems.length) * 10) / 10;
      userBest = Math.round(Math.max(...userScoredItems.map(it => Number(it.user_score))) * 10) / 10;
    }

    return {
      key,
      label,
      fullDate,
      count,
      avgFinal,
      bestFinal,
      top25Avg,
      top25Count: k25,
      userAvg,
      userBest,
      userCount: userScoredItems.length,
      avgComp,
      avgLight,
      avgColor,
      avgTech,
      bestItem,
      items,
      ...extraMeta
    };
  };

  // 1. Mileage Mode (20-cut chunks)
  if (grouping === 'mileage') {
    const CHUNK_SIZE = 20;
    const numBuckets = Math.ceil(sortedItems.length / CHUNK_SIZE);

    for (let b = 0; b < numBuckets; b++) {
      const chunk = sortedItems.slice(b * CHUNK_SIZE, (b + 1) * CHUNK_SIZE);
      if (!chunk.length) continue;

      const startCut = b * CHUNK_SIZE + 1;
      const endCut = b * CHUNK_SIZE + chunk.length;
      const bucketKey = `M_${String(b + 1).padStart(2, '0')}`;
      const firstDate = extractTimelineItemDate(chunk[0]) || '';
      const lastDate = extractTimelineItemDate(chunk[chunk.length - 1]) || '';
      const label = `누적 ${startCut}~${endCut}장`;
      const fullDate = `${label} (${firstDate.slice(5).replace('-', '/')}~${lastDate.slice(5).replace('-', '/')})`;

      const pt = computeGroupStats(bucketKey, label, fullDate, chunk, {
        firstDate,
        lastDate,
        startCut,
        endCut,
        isMileage: true
      });
      if (pt) points.push(pt);
    }
    return points;
  }

  // 2. Temporal Modes (session, weekly, monthly, quarterly)
  const groupsMap = new Map();

  for (const item of sortedItems) {
    const dateStr = extractTimelineItemDate(item);
    if (!dateStr || dateStr.length < 10) continue;

    let groupKey, label, fullDate, extraMeta = {};

    if (grouping === 'weekly') {
      const wInfo = getIsoWeekInfo(dateStr);
      groupKey = wInfo.weekKey;
      label = wInfo.label;
      fullDate = `${wInfo.year}년 ${wInfo.label}`;
      extraMeta = { weekYear: wInfo.year, weekNr: wInfo.weekNr };
    } else if (grouping === 'quarterly') {
      const qInfo = getQuarterInfo(dateStr);
      groupKey = qInfo.quarterKey;
      label = `${qInfo.year}년 ${qInfo.quarter}Q`;
      fullDate = qInfo.seasonTitle;
      extraMeta = { qYear: qInfo.year, qNum: qInfo.quarter };
    } else if (grouping === 'monthly') {
      groupKey = dateStr.slice(0, 7);
      const parts = groupKey.split('-');
      label = `${parts[0].slice(2)}년 ${parseInt(parts[1], 10)}월`;
      fullDate = `${parts[0]}년 ${parseInt(parts[1], 10)}월`;
    } else {
      // Default: session (daily)
      groupKey = dateStr.slice(0, 10);
      const parts = groupKey.split('-');
      label = `${parts[1]}/${parts[2]}`;
      fullDate = groupKey;
    }

    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, { key: groupKey, label, fullDate, items: [], extraMeta });
    }
    groupsMap.get(groupKey).items.push(item);
  }

  const sortedKeys = Array.from(groupsMap.keys()).sort();
  for (const key of sortedKeys) {
    const grp = groupsMap.get(key);
    const pt = computeGroupStats(grp.key, grp.label, grp.fullDate, grp.items, grp.extraMeta);
    if (pt) points.push(pt);
  }

  return points;
}

/**
 * Compute KPI stats for top summary cards
 */
function computeTimelineKPIs(points) {
  if (!points || points.length === 0) return null;

  const totalSessions = points.length;
  const totalPhotos = points.reduce((acc, p) => acc + p.count, 0);

  const first = points[0];
  const latest = points[points.length - 1];
  
  // AI Growth Delta
  const delta = Math.round((latest.avgFinal - first.avgFinal) * 10) / 10;
  
  // Top 25% Growth Delta
  const top25Delta = Math.round((latest.top25Avg - first.top25Avg) * 10) / 10;

  // Cumulative overall averages
  let totalAiSum = 0;
  let totalUserSum = 0;
  let totalUserCount = 0;

  let allTimeBest = points[0].bestItem;
  let allTimeBestScore = points[0].bestFinal;
  let allTimeBestDate = points[0].key;

  for (const p of points) {
    totalAiSum += p.avgFinal * p.count;
    if (p.userAvg !== null) {
      const userItems = p.items.filter(it => it.user_score !== null && it.user_score !== undefined && !isNaN(Number(it.user_score)));
      totalUserCount += userItems.length;
      totalUserSum += userItems.reduce((acc, cur) => acc + Number(cur.user_score), 0);
    }
    if (p.bestFinal > allTimeBestScore) {
      allTimeBestScore = p.bestFinal;
      allTimeBest = p.bestItem;
      allTimeBestDate = p.key;
    }
  }

  const overallAiAvg = Math.round((totalAiSum / totalPhotos) * 10) / 10;
  const overallUserAvg = totalUserCount > 0 ? Math.round((totalUserSum / totalUserCount) * 10) / 10 : null;

  // Top Growing Skill (구도, 조명, 색감, 기술)
  const subDeltas = [
    { name: '구도', delta: Math.round((latest.avgComp - first.avgComp) * 10) / 10, key: 'comp' },
    { name: '조명', delta: Math.round((latest.avgLight - first.avgLight) * 10) / 10, key: 'light' },
    { name: '색감', delta: Math.round((latest.avgColor - first.avgColor) * 10) / 10, key: 'color' },
    { name: '기술', delta: Math.round((latest.avgTech - first.avgTech) * 10) / 10, key: 'tech' }
  ];
  subDeltas.sort((a, b) => b.delta - a.delta);
  const topGrowthSkill = subDeltas[0];

  return {
    totalSessions,
    totalPhotos,
    firstAvg: first.avgFinal,
    latestAvg: latest.avgFinal,
    delta,
    firstTop25: first.top25Avg,
    latestTop25: latest.top25Avg,
    top25Delta,
    overallAiAvg,
    overallUserAvg,
    totalUserCount,
    allTimeBest,
    allTimeBestScore,
    allTimeBestDate,
    topGrowthSkill,
    subDeltas
  };
}

/**
 * Switch grouping mode (session | weekly | monthly | quarterly | mileage)
 */
function setTimelineGrouping(mode) {
  timelineGrouping = mode;
  renderGrowthTimeline();
}
window.setTimelineGrouping = setTimelineGrouping;

/**
 * Toggle metric visibility in timeline chart
 */
function toggleTimelineMetric(metricKey) {
  if (timelineActiveMetrics.hasOwnProperty(metricKey)) {
    const activeCount = Object.values(timelineActiveMetrics).filter(Boolean).length;
    if (timelineActiveMetrics[metricKey] && activeCount <= 1) {
      return; // Keep at least one metric active
    }
    timelineActiveMetrics[metricKey] = !timelineActiveMetrics[metricKey];
    renderGrowthTimeline();
  }
}
window.toggleTimelineMetric = toggleTimelineMetric;

/**
 * Jump from timeline point directly to gallery filtered by date range
 */
function jumpToTimelineDate(pointKey, groupingMode) {
  if (!pointKey) return;

  hideTimelineTooltip();

  // 1. Switch view to gallery first so that gallery-grid is visible and active
  if (typeof switchView === 'function') {
    switchView('gallery');
  }

  // 2. Resolve target date range based on grouping mode (supports string or legacy boolean isMonthly)
  let mode = timelineGrouping;
  if (typeof groupingMode === 'string') {
    mode = groupingMode;
  } else if (typeof groupingMode === 'boolean') {
    mode = groupingMode ? 'monthly' : 'session';
  } else if (/^\d{4}-\d{2}$/.test(pointKey)) {
    mode = 'monthly';
  } else if (/^\d{4}-W\d{2}$/.test(pointKey)) {
    mode = 'weekly';
  } else if (/^\d{4}-Q\d$/.test(pointKey)) {
    mode = 'quarterly';
  } else if (/^M_\d+$/.test(pointKey)) {
    mode = 'mileage';
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(pointKey)) {
    mode = 'session';
  }
  const points = computeGrowthTimelineData(mode);
  const targetPt = points ? points.find(p => p.key === pointKey) : null;

  if (mode === 'session') {
    if (typeof applySessionDateJump === 'function') {
      applySessionDateJump(pointKey);
    } else if (typeof selectDateSession === 'function') {
      selectDateSession(pointKey);
    }
  } else if (mode === 'mileage' && targetPt && targetPt.firstDate && targetPt.lastDate) {
    if (typeof applyCustomDateJump === 'function') {
      applyCustomDateJump(targetPt.firstDate, targetPt.lastDate);
    }
  } else if (mode === 'weekly' && targetPt && targetPt.weekYear && targetPt.weekNr) {
    const { fromStr, toStr } = getIsoWeekRange(targetPt.weekYear, targetPt.weekNr);
    if (typeof applyCustomDateJump === 'function') {
      applyCustomDateJump(fromStr, toStr);
    }
  } else if (mode === 'quarterly' && targetPt && targetPt.qYear && targetPt.qNum) {
    const { fromStr, toStr } = getQuarterRange(targetPt.qYear, targetPt.qNum);
    if (typeof applyCustomDateJump === 'function') {
      applyCustomDateJump(fromStr, toStr);
    }
  } else if (mode === 'monthly') {
    const parts = pointKey.split('-').map(Number);
    const y = parts[0], m = parts[1];
    const lastDay = new Date(y, m, 0).getDate();
    const fromStr = `${pointKey}-01`;
    const toStr = `${pointKey}-${String(lastDay).padStart(2, '0')}`;
    if (typeof applyCustomDateJump === 'function') {
      applyCustomDateJump(fromStr, toStr);
    }
  } else {
    // Fallback: if single date format YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(pointKey) && typeof applySessionDateJump === 'function') {
      applySessionDateJump(pointKey);
    }
  }

  // 3. Smooth scroll down to gallery grid so the user immediately sees filtered photos
  safeSetTimeout(() => {
    const grid = document.getElementById('gallery-grid');
    if (grid) {
      grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, 50);
}
window.jumpToTimelineDate = jumpToTimelineDate;

/**
 * Build a smooth monotone cubic spline SVG path (no overshoot on sparse peaks)
 */
function buildMonotoneSplinePath(pts) {
  if (!pts || pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const n = pts.length;
  const dx = new Array(n - 1);
  const dy = new Array(n - 1);
  const m = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    dy[i] = pts[i + 1].y - pts[i].y;
    m[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
  }

  const tangents = new Array(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) / 2;
    }
  }

  // Fritsch-Carlson monotonicity clamp
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        tangents[i] = t * a * m[i];
        tangents[i + 1] = t * b * m[i];
      }
    }
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i];
    const cp1x = pts[i].x + h / 3;
    const cp1y = pts[i].y + (tangents[i] * h) / 3;
    const cp2x = pts[i + 1].x - h / 3;
    const cp2y = pts[i + 1].y - (tangents[i + 1] * h) / 3;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return d;
}

/**
 * Generate clean editorial SVG chart
 */
function renderTimelineSvg(points) {
  if (!points || points.length === 0) return '';

  const svgWidth = 1000;
  const svgHeight = 360;
  const padLeft = 48;
  const padRight = 28;
  const padTop = 26;
  const padBottom = 56;
  const chartWidth = svgWidth - padLeft - padRight;
  const chartHeight = svgHeight - padTop - padBottom;

  // Find score bounds across all active metrics
  let minScore = 5.0;
  let maxScore = 10.0;

  const allVals = [];
  for (const p of points) {
    if (timelineActiveMetrics.avg) allVals.push(p.avgFinal);
    if (timelineActiveMetrics.top25) allVals.push(p.top25Avg);
    if (timelineActiveMetrics.best) allVals.push(p.bestFinal);
    if (timelineActiveMetrics.userAvg && p.userAvg !== null) allVals.push(p.userAvg);
    if (timelineActiveMetrics.comp) allVals.push(p.avgComp);
    if (timelineActiveMetrics.light) allVals.push(p.avgLight);
    if (timelineActiveMetrics.color) allVals.push(p.avgColor);
    if (timelineActiveMetrics.tech) allVals.push(p.avgTech);
  }

  if (allVals.length > 0) {
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    minScore = Math.max(0, Math.floor((rawMin - 0.3) * 2) / 2);
    maxScore = Math.min(10, Math.ceil((rawMax + 0.2) * 2) / 2);
    if (maxScore - minScore < 2.0) {
      minScore = Math.max(0, maxScore - 2.0);
    }
  }
  const scoreRange = (maxScore - minScore) || 1;

  // Coordinate mappers
  const getX = (i) => {
    if (points.length <= 1) return padLeft + chartWidth / 2;
    return padLeft + (i / (points.length - 1)) * chartWidth;
  };
  const getY = (score) => {
    const clamped = Math.max(minScore, Math.min(maxScore, score));
    return padTop + chartHeight - ((clamped - minScore) / scoreRange) * chartHeight;
  };

  // Subtle horizontal hairline gridlines only
  let gridLinesHtml = '';
  const step = scoreRange <= 3.0 ? 0.5 : 1.0;
  for (let s = Math.ceil(minScore / step) * step; s <= maxScore + 0.001; s += step) {
    const y = getY(s);
    const isBaseline = Math.abs(s - minScore) < 0.01;
    gridLinesHtml += `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${svgWidth - padRight}" y2="${y.toFixed(1)}"
        stroke="var(--line)" stroke-width="${isBaseline ? 1.1 : 0.8}" stroke-opacity="${isBaseline ? 1 : 0.8}" />
      <text x="${padLeft - 10}" y="${(y + 3.5).toFixed(1)}" font-size="10.5" font-weight="500"
        fill="var(--subtle)" text-anchor="end" style="font-variant-numeric:tabular-nums;">${s.toFixed(1)}</text>
    `;
  }

  // Soft minimal monochrome area wash beneath AI average
  const defsHtml = `
    <defs>
      <linearGradient id="timelineAvgWash" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--ink)" stop-opacity="0.09" />
        <stop offset="100%" stop-color="var(--ink)" stop-opacity="0.0" />
      </linearGradient>
    </defs>
  `;

  let areaFillHtml = '';
  if (timelineActiveMetrics.avg && points.length > 1) {
    const avgPts = points.map((p, i) => ({ x: getX(i), y: getY(p.avgFinal) }));
    const curveD = buildMonotoneSplinePath(avgPts);
    const baseY = (padTop + chartHeight).toFixed(1);
    const areaD = `${curveD} L ${avgPts[avgPts.length - 1].x.toFixed(1)} ${baseY} L ${avgPts[0].x.toFixed(1)} ${baseY} Z`;
    areaFillHtml = `<path d="${areaD}" fill="url(#timelineAvgWash)" />`;
  }

  // Smooth Metric Curves
  const metricKeys = ['best', 'comp', 'light', 'color', 'tech', 'top25', 'userAvg', 'avg'];
  const metricPropMap = {
    avg: 'avgFinal',
    top25: 'top25Avg',
    best: 'bestFinal',
    userAvg: 'userAvg',
    comp: 'avgComp',
    light: 'avgLight',
    color: 'avgColor',
    tech: 'avgTech'
  };

  let linesHtml = '';
  for (const mKey of metricKeys) {
    if (!timelineActiveMetrics[mKey]) continue;
    const cfg = TIMELINE_METRIC_CONFIG[mKey];
    const valProp = metricPropMap[mKey];

    const seriesPts = points
      .map((p, idx) => ({ val: p[valProp], x: getX(idx), y: p[valProp] !== null && !isNaN(p[valProp]) ? getY(p[valProp]) : null }))
      .filter(pt => pt.y !== null);

    if (seriesPts.length > 1) {
      const d = buildMonotoneSplinePath(seriesPts);
      linesHtml += `
        <path d="${d}" fill="none" stroke="${cfg.color}" stroke-width="${cfg.strokeWidth}"
          ${cfg.dash ? `stroke-dasharray="${cfg.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round" />
      `;
    }
  }

  // Smart X-Axis tick placement (prevents final label collision like "11/122/22")
  const minLabelGap = 62;
  const labelIndices = [];
  if (points.length === 1) {
    labelIndices.push(0);
  } else {
    let lastLabelX = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const x = getX(i);
      const isLast = i === points.length - 1;
      if (isLast) {
        if (labelIndices.length > 0 && x - lastLabelX < minLabelGap) {
          labelIndices.pop();
        }
        labelIndices.push(i);
      } else if (x - lastLabelX >= minLabelGap) {
        labelIndices.push(i);
        lastLabelX = x;
      }
    }
  }
  const labelIdxSet = new Set(labelIndices);

  let pointsHtml = '';
  let xLabelsHtml = '';
  const denseMode = points.length > 18;
  const hitHalfW = points.length > 1 ? Math.max(8, Math.min(22, chartWidth / (points.length * 2))) : 28;

  points.forEach((p, i) => {
    const x = getX(i);
    const yAvg = getY(p.avgFinal);

    if (labelIdxSet.has(i)) {
      const isFirst = i === 0 && points.length > 1;
      const isLast = i === points.length - 1 && points.length > 1;
      const anchor = isFirst ? 'start' : (isLast ? 'end' : 'middle');
      xLabelsHtml += `
        <text x="${x.toFixed(1)}" y="${svgHeight - padBottom + 20}" font-size="10.5" font-weight="600"
          fill="var(--ink)" text-anchor="${anchor}" style="font-variant-numeric:tabular-nums;">${safeEscapeHtml(p.label)}</text>
        <text x="${x.toFixed(1)}" y="${svgHeight - padBottom + 34}" font-size="9.5" font-weight="400"
          fill="var(--subtle)" text-anchor="${anchor}" style="font-variant-numeric:tabular-nums;">${p.count}장</text>
      `;
    }

    // Restrained minimal markers (no drop-shadow glow, no oversized squares)
    const dotR = denseMode ? 2.4 : 3.2;
    if (timelineActiveMetrics.best && (!denseMode || points.length <= 24)) {
      pointsHtml += `
        <circle cx="${x.toFixed(1)}" cy="${getY(p.bestFinal).toFixed(1)}" r="${(dotR * 0.72).toFixed(1)}"
          fill="var(--chart-best)" style="cursor:pointer;" onclick="jumpToTimelineDate('${p.key}', '${timelineGrouping}')" />
      `;
    }
    if (timelineActiveMetrics.top25 && !denseMode) {
      pointsHtml += `
        <circle cx="${x.toFixed(1)}" cy="${getY(p.top25Avg).toFixed(1)}" r="${(dotR * 0.85).toFixed(1)}"
          fill="var(--paper)" stroke="var(--chart-top25)" stroke-width="1.5" style="cursor:pointer;"
          onclick="jumpToTimelineDate('${p.key}', '${timelineGrouping}')" />
      `;
    }
    if (timelineActiveMetrics.userAvg && p.userAvg !== null) {
      pointsHtml += `
        <circle cx="${x.toFixed(1)}" cy="${getY(p.userAvg).toFixed(1)}" r="${(dotR * 0.92).toFixed(1)}"
          fill="var(--chart-user)" stroke="var(--paper)" stroke-width="1.2" style="cursor:pointer;"
          onclick="jumpToTimelineDate('${p.key}', '${timelineGrouping}')" />
      `;
    }
    if (timelineActiveMetrics.avg) {
      pointsHtml += `
        <circle cx="${x.toFixed(1)}" cy="${yAvg.toFixed(1)}" r="${dotR.toFixed(1)}"
          fill="var(--paper)" stroke="var(--chart-ai)" stroke-width="1.8" style="cursor:pointer;"
          onclick="jumpToTimelineDate('${p.key}', '${timelineGrouping}')" />
      `;
    }

    // Invisible vertical column hit target
    pointsHtml += `
      <rect x="${(x - hitHalfW).toFixed(1)}" y="${padTop}" width="${(hitHalfW * 2).toFixed(1)}" height="${chartHeight + 12}"
        fill="transparent" pointer-events="all" style="cursor:pointer;"
        data-point-idx="${i}" data-date="${p.key}"
        onmouseenter="showTimelineTooltip(${i}, ${x.toFixed(1)}, ${yAvg.toFixed(1)}, event)"
        onmousemove="updateTimelineTooltipPos(event)"
        onmouseleave="scheduleHideTimelineTooltip()"
        onclick="jumpToTimelineDate('${p.key}', '${timelineGrouping}')" />
    `;
  });

  // Dynamic hover crosshair line
  const crosshairHtml = `
    <line id="timeline-crosshair" x1="0" y1="${padTop}" x2="0" y2="${padTop + chartHeight}"
      stroke="var(--ink)" stroke-width="1" stroke-dasharray="3 3" stroke-opacity="0.32"
      style="display:none;pointer-events:none;" />
  `;

  return `
    <svg viewBox="0 0 ${svgWidth} ${svgHeight}" class="timeline-chart-svg" style="width:100%;height:auto;display:block;">
      ${defsHtml}
      ${gridLinesHtml}
      ${areaFillHtml}
      ${crosshairHtml}
      ${linesHtml}
      ${pointsHtml}
      ${xLabelsHtml}
    </svg>
  `;
}

/**
 * Tooltip handlers
 */
function showTimelineTooltip(idx, xCoord, yCoord, event) {
  cancelHideTimelineTooltip();

  const points = computeGrowthTimelineData(timelineGrouping);
  if (!points || !points[idx]) return;
  const p = points[idx];

  const crosshair = document.getElementById('timeline-crosshair');
  if (crosshair && typeof crosshair.setAttribute === 'function') {
    crosshair.setAttribute('x1', xCoord);
    crosshair.setAttribute('x2', xCoord);
    crosshair.style.display = '';
  }

  const tooltip = document.getElementById('timeline-tooltip');
  if (!tooltip) return;

  const bestThumb = p.bestItem ? `
    <div class="ed-tt-best">
      <img src="/api/image/${p.bestItem.id}" alt="${safeEscapeHtml(p.bestItem.filename || '')}" onerror="this.style.display='none'">
      <div style="flex:1;min-width:0;">
        <div class="ed-tt-best-label">최고점 컷 · ${p.bestFinal.toFixed(1)}</div>
        <div class="ed-tt-best-name">${safeEscapeHtml(p.bestItem.filename || '')}</div>
      </div>
    </div>
  ` : '';

  tooltip.innerHTML = `
    <div class="ed-tt-head">
      <span class="ed-tt-date">${safeEscapeHtml(p.fullDate)}</span>
      <span class="ed-tt-count">${p.count}장</span>
    </div>
    ${bestThumb}
    <div class="ed-tt-rows">
      <div class="ed-tt-row"><span><i class="ed-tt-dot" style="background:var(--chart-ai);"></i>AI 평균</span><strong>${p.avgFinal.toFixed(1)}</strong></div>
      <div class="ed-tt-row"><span><i class="ed-tt-dot" style="background:var(--chart-top25);"></i>상위 25%</span><strong>${p.top25Avg.toFixed(1)}</strong></div>
      <div class="ed-tt-row"><span><i class="ed-tt-dot" style="background:var(--chart-best);"></i>AI 최고점</span><strong>${p.bestFinal.toFixed(1)}</strong></div>
      <div class="ed-tt-row"><span><i class="ed-tt-dot" style="background:var(--chart-user);"></i>내 평가</span><strong>${p.userAvg !== null ? `${p.userAvg.toFixed(1)} <small>(${p.userCount})</small>` : '—'}</strong></div>
    </div>
    <div class="ed-tt-subs">
      구도 ${p.avgComp} · 조명 ${p.avgLight} · 색감 ${p.avgColor} · 기술 ${p.avgTech}
    </div>
    <button type="button" class="ed-tt-link" onclick="jumpToTimelineDate('${p.key}', '${timelineGrouping}')">
      이 구간 사진 보기 (${p.count}장) →
    </button>
  `;

  tooltip.style.display = 'block';
  updateTimelineTooltipPos(event);
}
window.showTimelineTooltip = showTimelineTooltip;

function updateTimelineTooltipPos(event) {
  const tooltip = document.getElementById('timeline-tooltip');
  const wrap = document.getElementById('timeline-chart-wrap');
  if (!tooltip || !wrap || !event) return;

  const wrapRect = wrap.getBoundingClientRect();
  const mouseX = event.clientX - wrapRect.left;
  const mouseY = event.clientY - wrapRect.top;

  const ttWidth = 250;
  const ttHeight = 225;

  let left = mouseX + 16;
  if (left + ttWidth > wrapRect.width) {
    left = mouseX - ttWidth - 16;
  }
  let top = mouseY - 40;
  if (top < 8) top = 8;
  if (top + ttHeight > wrapRect.height) {
    top = Math.max(8, wrapRect.height - ttHeight - 8);
  }

  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}
window.updateTimelineTooltipPos = updateTimelineTooltipPos;

/**
 * Main Render Function for Timeline View
 */
function renderGrowthTimeline() {
  const container = document.getElementById('timeline-view');
  if (!container) return;

  const points = computeGrowthTimelineData(timelineGrouping);
  const kpis = computeTimelineKPIs(points);
  const activeFilterLabel = getTimelineActiveFiltersInfo();

  if (!points || points.length === 0) {
    container.innerHTML = `
      <div class="ed-empty-panel">
        <div style="font-size:1rem;font-weight:700;color:var(--ink);margin-bottom:6px;">타임라인을 표시할 촬영 데이터가 없습니다.</div>
        <p style="font-size:0.84rem;color:var(--muted);max-width:460px;margin:0 auto 14px;">
          ${activeFilterLabel
            ? `현재 필터 [${safeEscapeHtml(activeFilterLabel)}]에 일치하는 사진이 없습니다.`
            : '사진을 업로드하여 첫 번째 분석을 진행해 보세요.'}
        </p>
        ${activeFilterLabel ? `
          <button type="button" class="filter-btn" onclick="resetTimelineSubFilters()">필터 해제</button>
        ` : ''}
      </div>
    `;
    return;
  }

  let top25DeltaClass = '';
  let top25DeltaText = '변동 없음';
  if (kpis.top25Delta > 0) {
    top25DeltaClass = 'is-pos';
    top25DeltaText = `+${kpis.top25Delta.toFixed(1)}`;
  } else if (kpis.top25Delta < 0) {
    top25DeltaClass = 'is-neg';
    top25DeltaText = `${kpis.top25Delta.toFixed(1)}`;
  }

  const metricButtonsHtml = Object.keys(TIMELINE_METRIC_CONFIG).map(mKey => {
    const cfg = TIMELINE_METRIC_CONFIG[mKey];
    const isActive = timelineActiveMetrics[mKey];
    return `
      <button type="button"
              class="ed-legend-btn ${isActive ? 'active' : ''}"
              onclick="toggleTimelineMetric('${mKey}')"
              title="${cfg.label} 추이선 표시/숨김">
        <span class="ed-legend-swatch ${cfg.dash ? 'is-dashed' : ''}" style="border-top-color:${cfg.color};"></span>
        <span>${cfg.label}</span>
      </button>
    `;
  }).join('');

  const toolbarHtml = `
    <div class="ed-section-head">
      <div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <h2 class="ed-section-title">성장 타임라인</h2>
          ${activeFilterLabel ? `
            <span class="active-adv-pill">
              ${safeEscapeHtml(activeFilterLabel)}
              <button type="button" onclick="resetTimelineSubFilters()" title="필터 해제">×</button>
            </span>
          ` : ''}
        </div>
        <p class="ed-section-sub">
          촬영 시기에 따른 AI 종합 평균, 상위 25% A컷 풀, 내 직접 평가의 변화 궤적
        </p>
      </div>

      <div class="ed-seg-group">
        <button type="button" class="toggle-logic-btn ${timelineGrouping === 'session' ? 'active' : ''}" onclick="setTimelineGrouping('session')">일별</button>
        <button type="button" class="toggle-logic-btn ${timelineGrouping === 'weekly' ? 'active' : ''}" onclick="setTimelineGrouping('weekly')">주별</button>
        <button type="button" class="toggle-logic-btn ${timelineGrouping === 'monthly' ? 'active' : ''}" onclick="setTimelineGrouping('monthly')">월별</button>
        <button type="button" class="toggle-logic-btn ${timelineGrouping === 'quarterly' ? 'active' : ''}" onclick="setTimelineGrouping('quarterly')">분기</button>
        <button type="button" class="toggle-logic-btn ${timelineGrouping === 'mileage' ? 'active' : ''}" onclick="setTimelineGrouping('mileage')">누적 20컷</button>
      </div>
    </div>
  `;

  const kpiGridHtml = `
    <div class="ed-kpi-strip">
      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">집계 구간 / 분석 사진</div>
        <div class="ed-kpi-value">${kpis.totalSessions}<small>구간 · ${kpis.totalPhotos}장</small></div>
        <div class="ed-kpi-sub">${safeEscapeHtml(points[0].label)} — ${safeEscapeHtml(points[points.length - 1].label)}</div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">상위 25% 성장폭</div>
        <div class="ed-kpi-value ${top25DeltaClass}">${top25DeltaText}</div>
        <div class="ed-kpi-sub">${kpis.firstTop25.toFixed(1)} → ${kpis.latestTop25.toFixed(1)}</div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">AI 평균 · 내 평균</div>
        <div class="ed-kpi-value">${kpis.overallAiAvg.toFixed(1)}<small> · ${kpis.overallUserAvg !== null ? kpis.overallUserAvg.toFixed(1) : '—'}</small></div>
        <div class="ed-kpi-sub">${kpis.overallUserAvg !== null ? `편차 ${Math.abs(kpis.overallAiAvg - kpis.overallUserAvg).toFixed(1)} (${kpis.totalUserCount}장 평가)` : '직접 평가 데이터 없음'}</div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">최대 성장 영역</div>
        <div class="ed-kpi-value">${kpis.topGrowthSkill ? `${kpis.topGrowthSkill.name} <small>${kpis.topGrowthSkill.delta >= 0 ? '+' : ''}${kpis.topGrowthSkill.delta.toFixed(1)}</small>` : '—'}</div>
        <div class="ed-kpi-sub">구도·조명·색감·기술 비교</div>
      </div>
    </div>
  `;

  const chartCardHtml = `
    <section class="ed-chart-panel">
      <div class="ed-chart-head">
        <div>
          <span class="ed-panel-title">점수 추이</span>
          <span class="ed-panel-hint">지점을 클릭하면 해당 구간 갤러리로 이동</span>
        </div>
        <div class="ed-legend-row">
          ${metricButtonsHtml}
        </div>
      </div>

      <div id="timeline-chart-wrap" class="timeline-chart-wrap" style="position:relative;width:100%;overflow-x:auto;">
        ${renderTimelineSvg(points)}
        <div id="timeline-tooltip" class="timeline-tooltip ed-timeline-tooltip" style="display:none;position:absolute;z-index:90;"
          onmouseenter="cancelHideTimelineTooltip()"
          onmouseleave="hideTimelineTooltip()"></div>
      </div>
    </section>
  `;

  const sortedDesc = [...points].reverse();
  const sessionsTableHtml = `
    <section class="ed-table-panel">
      <div class="ed-chart-head">
        <span class="ed-panel-title">구간별 기록 <small style="color:var(--subtle);font-weight:400;margin-left:4px;">${sortedDesc.length}</small></span>
        <span class="ed-panel-hint">최신 순</span>
      </div>

      <div style="overflow-x:auto;">
        <table class="ed-data-table">
          <thead>
            <tr>
              <th>구간</th>
              <th style="text-align:right;">장수</th>
              <th style="text-align:right;">AI 평균</th>
              <th style="text-align:right;">상위 25%</th>
              <th style="text-align:right;">내 점수</th>
              <th>최고점 컷</th>
              <th style="text-align:right;">구도 · 조명 · 색감 · 기술</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${sortedDesc.map(p => `
              <tr>
                <td>
                  <div class="ed-tbl-primary">${safeEscapeHtml(p.fullDate)}</div>
                  <div class="ed-tbl-secondary">${safeEscapeHtml(p.label)}</div>
                </td>
                <td class="ed-num">${p.count}</td>
                <td class="ed-num is-strong">${p.avgFinal.toFixed(1)}</td>
                <td class="ed-num">${p.top25Avg.toFixed(1)}</td>
                <td class="ed-num">${p.userAvg !== null ? p.userAvg.toFixed(1) : '—'}</td>
                <td>
                  <div class="ed-tbl-best">
                    ${p.bestItem ? `<img src="/api/image/${p.bestItem.id}" alt="${safeEscapeHtml(p.bestItem.filename || '')}" onerror="this.style.display='none'">` : ''}
                    <div style="min-width:0;">
                      <span class="ed-tbl-primary">${p.bestFinal.toFixed(1)}</span>
                      <span class="ed-tbl-secondary ed-ellipsis">${safeEscapeHtml(p.bestItem ? p.bestItem.filename : '')}</span>
                    </div>
                  </div>
                </td>
                <td class="ed-num ed-tbl-subs">${p.avgComp} · ${p.avgLight} · ${p.avgColor} · ${p.avgTech}</td>
                <td style="text-align:right;">
                  <button type="button" class="ed-row-link" onclick="jumpToTimelineDate('${p.key}', '${timelineGrouping}')">보기 →</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  container.innerHTML = toolbarHtml + kpiGridHtml + chartCardHtml + sessionsTableHtml;
}
window.renderGrowthTimeline = renderGrowthTimeline;
window.computeGrowthTimelineData = computeGrowthTimelineData;
window.computeTimelineKPIs = computeTimelineKPIs;
