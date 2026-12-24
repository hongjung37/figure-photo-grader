// static/js/tag_insights.js - Visual Tag Analytics & 1:1 Photo Comparison View

if (typeof window.escapeHtml !== 'function') {
  window.escapeHtml = function(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };
}
var escapeHtml = window.escapeHtml;

let currentView = 'gallery'; // 'gallery', 'compare', 'insights'
let insightsDimension = 'tag'; // 'tag', 'focal'
let insightsRatingMode = 'ai'; // 'ai', 'user', 'diff'
let insightsMinCount = 2;

window.currentView = currentView;
window.insightsDimension = insightsDimension;
window.insightsRatingMode = insightsRatingMode;
window.insightsMinCount = insightsMinCount;

const FOCAL_BANDS_DEF = [
  { key: 'wide_24',      label: '24mm 이하 (광각)',      short_label: '24mm 광각',       icon: '🌄', order: 1, min: 0,  max: 28,   desc: '넓은 배경 공간감과 강한 원근감 · 주변부 왜곡과 배경 정리에 유의' },
  { key: 'semi_wide_35', label: '35mm 부근 (준광각)',    short_label: '35mm 준광각',     icon: '🌿', order: 2, min: 28, max: 40,   desc: '피사체와 주변 환경의 스토리텔링 조화 · 자연스러운 일상 스냅' },
  { key: 'standard_50',  label: '50mm 부근 (표준)',      short_label: '50mm 표준',       icon: '📷', order: 3, min: 40, max: 60,   desc: '사람 시야에 가장 가까운 표준 원근감 · 안정적인 피규어 전신/반신 주력 화각' },
  { key: 'portrait_85',  label: '70~85mm (준망원)',      short_label: '70~85mm 준망원',  icon: '🌟', order: 4, min: 60, max: 90,   desc: '왜곡 억제와 아름다운 배경 흐림(보케) · 피규어 인물화의 황금 화각' },
  { key: 'tele_100',     label: '100mm+ (망원/매크로)',  short_label: '100mm+ 망원/접사', icon: '🔬', order: 5, min: 90, max: 9999, desc: '강력한 배경 압축과 피사체 분리 · 눈동자 데칼 및 미세 조형 클로즈업' },
  { key: 'unknown',      label: '미식별 (EXIF 없음)',    short_label: '화각 미식별',     icon: '❓', order: 6, min: null, max: null, desc: '메타데이터가 없는 웹 다운로드 또는 캡처 이미지' }
];
window.FOCAL_BANDS_DEF = FOCAL_BANDS_DEF;

const CLIENT_STRENGTH_THEMES = [
  { theme: '🎯 칼초점 & 눈동자 디테일', keywords: ['초점', '눈동자', '선명', '데칼', '디테일', '명확'] },
  { theme: '✨ 배경 분리 & 보케(심도)', keywords: ['분리', '흐림', '보케', '심도', '아웃포커싱'] },
  { theme: '🎨 색감 대비 & 톤 조화', keywords: ['색', '톤', '파스텔', '화사', '대비', '조화'] },
  { theme: '🌿 공간감 & 스토리텔링 연출', keywords: ['소품', '공간', '맥락', '상황', '분위기', '야외', '레이어', '배경'] },
  { theme: '📐 안정적인 구도 & 프레이밍', keywords: ['구도', '프레이밍', '실루엣', '배치', '포즈', '시선'] },
  { theme: '💡 자연스러운 빛 & 조명 활용', keywords: ['자연광', '조명', '광원', '빛', '역광'] }
];

const CLIENT_IMPROVEMENT_THEMES = [
  { theme: '💡 입체감 부족 (림라이트·측광 필요)', keywords: ['림라이트', '사광', '측광', '측면', '입체감', '보조광'] },
  { theme: '✂️ 가장자리 잘림 & 여백 답답함', keywords: ['여백', '잘림', '크롭', '답답', '가장자리', '하단', '머리 위'] },
  { theme: '🧹 주변 산만함 & 시선 분산 요소', keywords: ['시선 분산', '산만', '정리', '덜어', '빈 벽', '배경의', '가리지', '프레임 밖'] },
  { theme: '🔍 피사체 비중 부족 (더 크게 촬영 권장)', keywords: ['크게 담', '비중을 줄', '존재감', '주인공으로', '타이트하게'] },
  { theme: '☀️ 반사 하이라이트 & 노출·대비 제어', keywords: ['반사', '하이라이트', '확산', '대비', '어두운', '노출', '밝기', '붉은 조명'] },
  { theme: '🎯 초점·피사계심도 보완', keywords: ['초점', '흔들림', '심도', '조리개', '선명'] }
];

function extractFocalLengthMm(item) {
  if (!item) return null;
  if (item.focal_length_mm !== undefined && item.focal_length_mm !== null) {
    const v = Number(item.focal_length_mm);
    if (!Number.isNaN(v) && v >= 1 && v <= 2000) return Math.round(v * 10) / 10;
  }
  const exif = item.exif || {};
  const det = item.detected_camera_settings || {};
  const candidates = [
    exif.FocalLengthIn35mmFilm,
    exif.FocalLengthIn35mmFormat,
    exif.FocalLength,
    det.focal_length,
    det.FocalLength
  ];
  for (const raw of candidates) {
    if (raw === undefined || raw === null) continue;
    if (Array.isArray(raw) && raw.length === 2 && Number(raw[1]) !== 0) {
      const f = Number(raw[0]) / Number(raw[1]);
      if (!Number.isNaN(f) && f >= 1 && f <= 2000) return Math.round(f * 10) / 10;
    }
    const m = String(raw).match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const f = parseFloat(m[1]);
      if (!Number.isNaN(f) && f >= 1 && f <= 2000) return Math.round(f * 10) / 10;
    }
  }
  const lensStr = String(det.lens || exif.LensModel || '').trim();
  if (lensStr && !/\d+\s*-\s*\d+\s*mm/i.test(lensStr)) {
    const mp = lensStr.match(/\b(\d{2,3}(?:\.\d+)?)\s*mm\b/i);
    if (mp) {
      const f = parseFloat(mp[1]);
      if (!Number.isNaN(f) && f >= 8 && f <= 1200) return Math.round(f * 10) / 10;
    }
  }
  return null;
}
window.extractFocalLengthMm = extractFocalLengthMm;

function classifyFocalBandClient(focalMm) {
  if (focalMm === null || focalMm === undefined || focalMm <= 0) return FOCAL_BANDS_DEF[5];
  if (focalMm <= 28) return FOCAL_BANDS_DEF[0];
  if (focalMm <= 40) return FOCAL_BANDS_DEF[1];
  if (focalMm <= 60) return FOCAL_BANDS_DEF[2];
  if (focalMm <= 90) return FOCAL_BANDS_DEF[3];
  return FOCAL_BANDS_DEF[4];
}
window.classifyFocalBandClient = classifyFocalBandClient;

function summarizeFeedbackThemesClient(photoTextsList, themePatterns, totalCount, topN) {
  if (!totalCount || totalCount <= 0) return [];
  const results = [];
  for (const pat of themePatterns) {
    let matchedPhotos = 0;
    let sampleQuote = '';
    for (const texts of photoTextsList) {
      if (!Array.isArray(texts)) continue;
      let hit = false;
      for (const sentence of texts) {
        const sStr = String(sentence || '').trim();
        if (pat.keywords.some(kw => sStr.includes(kw))) {
          hit = true;
          if (!sampleQuote) sampleQuote = sStr;
          break;
        }
      }
      if (hit) matchedPhotos += 1;
    }
    if (matchedPhotos > 0) {
      results.push({
        theme: pat.theme,
        photo_count: matchedPhotos,
        pct: Math.round((matchedPhotos / totalCount) * 100),
        sample: sampleQuote
      });
    }
  }
  results.sort((a, b) => b.photo_count - a.photo_count);
  return results.slice(0, topN || 3);
}

function setInsightsDimension(dim) {
  insightsDimension = (dim === 'focal' || dim === 'calibration') ? dim : 'tag';
  window.insightsDimension = insightsDimension;
  renderTagInsights();
}
window.setInsightsDimension = setInsightsDimension;

function filterByFocalFromInsights(focalKey) {
  switchView('gallery');
  if (typeof setFocalFilter === 'function') {
    setFocalFilter(focalKey);
  }
}
window.filterByFocalFromInsights = filterByFocalFromInsights;

function switchView(mode) {
  currentView = mode;
  window.currentView = mode;
  const galleryGrid = document.getElementById('gallery-grid');
  const compareView = document.getElementById('compare-view');
  const insightsView = document.getElementById('insights-view');
  const timelineView = document.getElementById('timeline-view');
  const scoreDistPanel = document.getElementById('score-dist-panel');
  const tabGallery = document.getElementById('tab-gallery');
  const tabCompare = document.getElementById('tab-compare');
  const tabInsights = document.getElementById('tab-insights');
  const tabTimeline = document.getElementById('tab-timeline');

  if (tabGallery) tabGallery.classList.toggle('active', mode === 'gallery');
  if (tabCompare) tabCompare.classList.toggle('active', mode === 'compare');
  if (tabInsights) tabInsights.classList.toggle('active', mode === 'insights');
  if (tabTimeline) tabTimeline.classList.toggle('active', mode === 'timeline');

  const galleryOnlyControls = document.getElementById('ed-gallery-only-controls');
  if (galleryOnlyControls) {
    galleryOnlyControls.style.display = mode === 'gallery' ? 'flex' : 'none';
  }
  const galleryRowBottom = document.querySelector('.slim-row-bottom');
  if (galleryRowBottom) {
    galleryRowBottom.style.display = mode === 'gallery' ? '' : 'none';
  }
  const batchToggleBtn = document.getElementById('btn-toggle-batch-select');
  if (batchToggleBtn) {
    batchToggleBtn.style.display = mode === 'gallery' ? '' : 'none';
  }
  const mainContainer = document.getElementById('main-container');
  if (mainContainer && mainContainer.classList) {
    const isMosaic = (typeof galleryLayout === 'undefined' ? true : galleryLayout === 'mosaic');
    mainContainer.classList.toggle('ed-mosaic-mode', mode === 'gallery' && isMosaic);
  }

  if (mode === 'gallery') {
    if (galleryGrid) galleryGrid.style.display = '';
    if (compareView) compareView.style.display = 'none';
    if (insightsView) insightsView.style.display = 'none';
    if (timelineView) timelineView.style.display = 'none';
    if (typeof renderScoreDistPanel === 'function') renderScoreDistPanel();
  } else if (mode === 'compare') {
    if (galleryGrid) galleryGrid.style.display = 'none';
    if (compareView) compareView.style.display = 'block';
    if (insightsView) insightsView.style.display = 'none';
    if (timelineView) timelineView.style.display = 'none';
    if (scoreDistPanel) scoreDistPanel.style.display = 'none';
    populateCompareSelects();
    updateComparison();
  } else if (mode === 'insights') {
    if (galleryGrid) galleryGrid.style.display = 'none';
    if (compareView) compareView.style.display = 'none';
    if (insightsView) insightsView.style.display = 'block';
    if (timelineView) timelineView.style.display = 'none';
    if (scoreDistPanel) scoreDistPanel.style.display = 'none';
    renderTagInsights();
  } else if (mode === 'timeline') {
    if (galleryGrid) galleryGrid.style.display = 'none';
    if (compareView) compareView.style.display = 'none';
    if (insightsView) insightsView.style.display = 'none';
    if (timelineView) timelineView.style.display = 'block';
    if (scoreDistPanel) scoreDistPanel.style.display = 'none';
    if (typeof renderGrowthTimeline === 'function') renderGrowthTimeline();
  }
}

function setInsightsMinCount(val) {
  insightsMinCount = parseInt(val) || 2;
  window.insightsMinCount = insightsMinCount;
  renderTagInsights();
}

function setInsightsRatingMode(mode) {
  insightsRatingMode = mode;
  window.insightsRatingMode = insightsRatingMode;
  renderTagInsights();
}

function getInsightsSourceList() {
  const rawList = (typeof allData !== 'undefined' && Array.isArray(allData)) ? allData : [];
  const scoped = (typeof getScopedData === 'function') ? getScopedData(rawList) : rawList;
  return scoped.filter(d => !d.is_excluded);
}

function computeClientTagStats(minCount) {
  const dataList = getInsightsSourceList();
  const totalPhotos = dataList.length;
  const userRatedPhotos = dataList.filter(d => d.user_score !== null && d.user_score !== undefined).length;
  const tagData = {};
  const categoriesMap = (typeof TAG_CATEGORIES !== 'undefined' ? TAG_CATEGORIES : (window.TAG_CATEGORIES || {}));

  dataList.forEach(d => {
    const tags = d.aesthetic_tags || {};
    const aiScore = d.final_score || 0;
    const uScore = (d.user_score !== null && d.user_score !== undefined) ? d.user_score : null;
    const lScore = d.lighting_score || 0;
    const cScore = d.composition_score || 0;
    const tScore = d.technique_score || 0;
    const colScore = d.color_score || 0;

    for (const [ckey, val] of Object.entries(tags)) {
      const list = Array.isArray(val) ? val : (typeof val === 'string' && val.trim() ? [val.trim()] : []);
      if (list.length) {
        const cname = categoriesMap[ckey] || ckey;
        list.forEach(t => {
          if (!t) return;
          const key = ckey + '::' + t;
          if (!tagData[key]) {
            tagData[key] = {
              category_key: ckey,
              category_name: cname,
              tag: t,
              count: 0,
              a_cut_count: 0,
              ai_scores: [],
              user_scores: [],
              lighting_scores: [],
              composition_scores: [],
              technique_scores: [],
              color_scores: []
            };
          }
          const td = tagData[key];
          td.count += 1;
          if (aiScore >= 8.0) td.a_cut_count += 1;
          td.ai_scores.push(aiScore);
          if (uScore !== null) td.user_scores.push(uScore);
          td.lighting_scores.push(lScore);
          td.composition_scores.push(cScore);
          td.technique_scores.push(tScore);
          td.color_scores.push(colScore);
        });
      }
    }
  });

  const allTags = [];
  for (const td of Object.values(tagData)) {
    if (td.count < minCount) continue;
    const avgAi = td.ai_scores.length ? (td.ai_scores.reduce((a, b) => a + b, 0) / td.ai_scores.length) : 0;
    const avgUser = td.user_scores.length ? (td.user_scores.reduce((a, b) => a + b, 0) / td.user_scores.length) : null;
    const avgLight = td.lighting_scores.length ? (td.lighting_scores.reduce((a, b) => a + b, 0) / td.lighting_scores.length) : 0;
    const avgComp = td.composition_scores.length ? (td.composition_scores.reduce((a, b) => a + b, 0) / td.composition_scores.length) : 0;
    const avgTech = td.technique_scores.length ? (td.technique_scores.reduce((a, b) => a + b, 0) / td.technique_scores.length) : 0;
    const avgColor = td.color_scores.length ? (td.color_scores.reduce((a, b) => a + b, 0) / td.color_scores.length) : 0;

    const diff = (avgUser !== null) ? Math.round((avgUser - avgAi) * 10) / 10 : null;
    const aCutRate = td.count ? Math.round((td.a_cut_count / td.count) * 100) : 0;

    allTags.push({
      category_key: td.category_key,
      category_name: td.category_name,
      tag: td.tag,
      count: td.count,
      a_cut_count: td.a_cut_count,
      a_cut_rate: aCutRate,
      avg_ai_score: Math.round(avgAi * 10) / 10,
      avg_user_score: (avgUser !== null) ? Math.round(avgUser * 10) / 10 : null,
      score_diff: diff,
      user_rated_count: td.user_scores.length,
      avg_lighting_score: Math.round(avgLight * 10) / 10,
      avg_composition_score: Math.round(avgComp * 10) / 10,
      avg_technique_score: Math.round(avgTech * 10) / 10,
      avg_color_score: Math.round(avgColor * 10) / 10
    });
  }

  let sortedTags = [...allTags];
  if (insightsRatingMode === 'user') {
    sortedTags.sort((a, b) => {
      const sa = a.avg_user_score !== null ? a.avg_user_score : -1;
      const sb = b.avg_user_score !== null ? b.avg_user_score : -1;
      return sb - sa;
    });
  } else if (insightsRatingMode === 'diff') {
    sortedTags.sort((a, b) => {
      const da = a.score_diff !== null ? a.score_diff : -999;
      const db = b.score_diff !== null ? b.score_diff : -999;
      return db - da;
    });
  } else {
    sortedTags.sort((a, b) => b.avg_ai_score - a.avg_ai_score);
  }

  const topTags = sortedTags.slice(0, 5);
  const bottomTags = (sortedTags.length >= 2) ? [...sortedTags].reverse().slice(0, 5) : [];

  const categories = {};
  for (const t of sortedTags) {
    if (!categories[t.category_key]) categories[t.category_key] = [];
    categories[t.category_key].push(t);
  }

  const tagsWithDiff = allTags.filter(t => t.score_diff !== null);
  const bestFavTag = tagsWithDiff.length ? [...tagsWithDiff].sort((a, b) => b.score_diff - a.score_diff)[0] : null;

  return {
    totalPhotos,
    userRatedPhotos,
    totalUniqueTags: Object.keys(tagData).length,
    filteredCount: allTags.length,
    allTags,
    topTags,
    bottomTags,
    categories,
    bestFavTag
  };
}

function getScoreColor(score) {
  if (score >= 9.0) return '#2563eb';
  if (score >= 8.0) return '#0d9488';
  if (score >= 7.0) return '#d97706';
  return '#e11d48';
}

function renderInsightsScoreDistSection(dataList) {
  if (typeof computeScoreDistribution !== 'function' || typeof SCORE_BINS_05 === 'undefined') return '';

  const isStep01 = (typeof scoreDistStep !== 'undefined' && scoreDistStep === '0.1');
  const mainBins = (typeof getActiveScoreBins === 'function')
    ? getActiveScoreBins(dataList, isStep01 ? '0.1' : '0.5')
    : SCORE_BINS_05;

  const aiDist = computeScoreDistribution(dataList, d => d.final_score, mainBins);
  const userDist = computeScoreDistribution(dataList, d => d.user_score, mainBins);
  const compDist = computeScoreDistribution(dataList, d => d.composition_score, SCORE_BINS_05);
  const lightDist = computeScoreDistribution(dataList, d => d.lighting_score, SCORE_BINS_05);
  const colorDist = computeScoreDistribution(dataList, d => d.color_score, SCORE_BINS_05);
  const techDist = computeScoreDistribution(dataList, d => d.technique_score, SCORE_BINS_05);

  const maxMain = Math.max(aiDist.maxCount, userDist.maxCount, 1);
  const metrics = [
    { label: '📐 구도 (Composition)', dist: compDist, accent: '#3b82f6' },
    { label: '💡 조명 (Lighting)', dist: lightDist, accent: '#f59e0b' },
    { label: '🎨 색감 (Color)', dist: colorDist, accent: '#ec4899' },
    { label: '🎯 기술·초점 (Technique)', dist: techDist, accent: '#10b981' }
  ];

  return `
    <div class="insights-score-section">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:16px;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <h3 style="margin:0;font-size:0.98rem;font-weight:700;color:var(--ink);">
              ${isStep01 ? '0.1점 정밀' : '0.5점 단위'} 종합 점수 분포 &amp; 4대 영역
            </h3>
            <span style="font-size:0.74rem;color:var(--muted);">
              전체 ${aiDist.total}장 기준 · 막대 클릭 시 해당 점수대 갤러리로 이동
            </span>
          </div>
          <div class="ed-seg-group">
            <button type="button" class="toggle-logic-btn ${!isStep01 ? 'active' : ''}" onclick="setScoreDistStep('0.5')">0.5점</button>
            <button type="button" class="toggle-logic-btn ${isStep01 ? 'active' : ''}" onclick="setScoreDistStep('0.1')">0.1점</button>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:0.73rem;">
          <span class="score-dist-kpi-pill">AI 평균 <strong>${aiDist.mean.toFixed(2)}</strong> · 중앙 ${aiDist.median.toFixed(1)}</span>
          ${userDist.total > 0 ? `<span class="score-dist-kpi-pill">내 점수 <strong>${userDist.mean.toFixed(2)}</strong> (${userDist.total}장)</span>` : ''}
          <span class="score-dist-kpi-pill">상위 10% <strong>${aiDist.top10Cutoff.toFixed(1)}+</strong></span>
        </div>
      </div>

      <!-- Main AI vs User Histogram -->
      <div class="score-dist-scroll-wrap">
        <div class="score-dist-bars ${isStep01 ? 'step-01' : 'step-05'}" style="--bin-count:${mainBins.length};">
          ${mainBins.map((bin, idx) => {
            const aiBin = aiDist.bins[idx];
            const uBin = userDist.bins[idx];
            const hAi = aiBin.count > 0 ? Math.max(8, Math.round((aiBin.count / maxMain) * 100)) : 2;
            const hUser = uBin.count > 0 ? Math.max(8, Math.round((uBin.count / maxMain) * 100)) : 2;
            const isEmpty = aiBin.count === 0 && uBin.count === 0;
            const binNum = Number(bin.label);
            const showLabel = !isStep01 || mainBins.length <= 24 || idx === 0 || idx === mainBins.length - 1 || (Math.abs((binNum * 10) % 5) < 0.01);
            return `
              <div class="score-dist-col ${isEmpty ? 'empty' : ''}"
                   onclick="switchView('gallery'); selectScoreBin('${bin.key}');"
                   title="${bin.label}점 (${bin.sub}) — AI: ${aiBin.count}장 (${aiBin.pct}%) / 내 점수: ${uBin.count}장 (${uBin.pct}%) | 클릭 시 갤러리 이동">
                <div class="score-dist-count">
                  ${isStep01
                    ? (isEmpty ? '' : `<span class="ed-count-ai">${aiBin.count}</span>${uBin.count > 0 ? `<span class="score-dist-pct ed-count-user">/${uBin.count}</span>` : ''}`)
                    : `<span class="ed-count-ai">${aiBin.count}</span>${userDist.total > 0 ? `<span class="score-dist-pct ed-count-user">${uBin.count}</span>` : `<span class="score-dist-pct">${aiBin.count > 0 ? aiBin.pct + '%' : ''}</span>`}`
                  }
                </div>
                <div class="score-dist-bar-wrap">
                  <div class="score-dist-bar ed-bar-ai" style="height:${hAi}%;opacity:${aiBin.count > 0 ? 0.88 : 0.1};"></div>
                  ${userDist.total > 0 ? `<div class="score-dist-bar user-overlay-bar ed-bar-user" style="height:${hUser}%;opacity:${uBin.count > 0 ? 0.88 : 0.1};"></div>` : ''}
                </div>
                <div class="score-dist-label">${showLabel ? bin.label : '&nbsp;'}</div>
                ${!isStep01 ? `<div class="score-dist-sublabel">${bin.sub}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- 4 Evaluation Domains Mini Histograms -->
      <div class="insights-4metrics-grid">
        ${metrics.map(m => {
          const mMax = Math.max(m.dist.maxCount, 1);
          const cleanLabel = String(m.label || '').replace(/^[^\w가-힣]+/, '').trim();
          return `
            <div class="metric-dist-card">
              <div style="display:flex;justify-content:space-between;align-items:baseline;">
                <span style="font-size:0.8rem;font-weight:700;color:var(--ink);">${escapeHtml(cleanLabel)}</span>
                <strong style="font-size:0.88rem;color:var(--ink);font-variant-numeric:tabular-nums;">${m.dist.mean.toFixed(2)}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:0.69rem;color:var(--subtle);margin-top:2px;">
                <span>중앙 ${m.dist.median.toFixed(1)}</span>
                <span>${m.dist.minScore.toFixed(1)} — ${m.dist.maxScore.toFixed(1)}</span>
              </div>
              <div class="metric-mini-bars">
                ${SCORE_BINS_05.map((bin, idx) => {
                  const b = m.dist.bins[idx];
                  const h = b.count > 0 ? Math.max(10, Math.round((b.count / mMax) * 100)) : 3;
                  return `
                    <div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;"
                         title="${escapeHtml(cleanLabel)} ${bin.label} (${bin.sub}): ${b.count}장 (${b.pct}%)">
                      <span style="font-size:0.58rem;font-weight:500;color:var(--subtle);margin-bottom:2px;font-variant-numeric:tabular-nums;">${b.count > 0 ? b.count : ''}</span>
                      <div style="width:100%;height:${h}%;background:var(--ink);border-radius:0;opacity:${b.count > 0 ? 0.82 : 0.1};"></div>
                      <span style="font-size:0.56rem;color:var(--subtle);margin-top:2px;font-variant-numeric:tabular-nums;">${bin.label}</span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function computeClientFocalStats(minCount) {
  const dataList = getInsightsSourceList();
  const totalPhotos = dataList.length;
  let identifiedPhotos = 0;
  let userRatedPhotos = 0;

  const bandBuckets = {};
  const exactBuckets = {};

  FOCAL_BANDS_DEF.forEach(bdef => {
    bandBuckets[bdef.key] = {
      def: bdef,
      count: 0,
      ai_scores: [],
      user_scores: [],
      lighting_scores: [],
      composition_scores: [],
      technique_scores: [],
      color_scores: [],
      photo_strengths: [],
      photo_improvements: [],
      tag_counts: {},
      lens_counts: {},
      exact_mm_scores: {}
    };
  });

  dataList.forEach(d => {
    const fl = extractFocalLengthMm(d);
    if (fl !== null) identifiedPhotos += 1;
    const uScore = (d.user_score !== null && d.user_score !== undefined) ? Number(d.user_score) : null;
    if (uScore !== null && !Number.isNaN(uScore)) userRatedPhotos += 1;

    const bdef = classifyFocalBandClient(fl);
    const bkey = bdef.key;
    const bk = bandBuckets[bkey];

    const aiScore = Number(d.final_score || 0);
    const lScore = Number(d.lighting_score || 0);
    const cScore = Number(d.composition_score || 0);
    const tScore = Number(d.technique_score || 0);
    const colScore = Number(d.color_score || 0);

    bk.count += 1;
    bk.ai_scores.push(aiScore);
    if (uScore !== null && !Number.isNaN(uScore)) bk.user_scores.push(uScore);
    bk.lighting_scores.push(lScore);
    bk.composition_scores.push(cScore);
    bk.technique_scores.push(tScore);
    bk.color_scores.push(colScore);
    bk.photo_strengths.push(Array.isArray(d.strengths) ? d.strengths : []);
    bk.photo_improvements.push(Array.isArray(d.improvements) ? d.improvements : []);

    const tags = d.aesthetic_tags || {};
    for (const list of Object.values(tags)) {
      if (Array.isArray(list)) {
        list.forEach(t => {
          bk.tag_counts[t] = (bk.tag_counts[t] || 0) + 1;
        });
      }
    }

    const exif = d.exif || {};
    const det = d.detected_camera_settings || {};
    const lens = String(d.lens_model || exif.LensModel || det.lens || '').trim();
    if (lens) {
      bk.lens_counts[lens] = (bk.lens_counts[lens] || 0) + 1;
    }

    if (fl !== null) {
      const mmInt = Math.round(fl);
      if (!bk.exact_mm_scores[mmInt]) bk.exact_mm_scores[mmInt] = [];
      bk.exact_mm_scores[mmInt].push(aiScore);

      if (!exactBuckets[mmInt]) {
        exactBuckets[mmInt] = {
          mm: mmInt,
          label: `${mmInt}mm`,
          band_key: bkey,
          band_label: bdef.label,
          short_label: bdef.short_label,
          count: 0,
          ai_scores: [],
          user_scores: [],
          lighting_scores: [],
          composition_scores: [],
          technique_scores: [],
          color_scores: [],
          photo_strengths: [],
          photo_improvements: []
        };
      }
      const eb = exactBuckets[mmInt];
      eb.count += 1;
      eb.ai_scores.push(aiScore);
      if (uScore !== null && !Number.isNaN(uScore)) eb.user_scores.push(uScore);
      eb.lighting_scores.push(lScore);
      eb.composition_scores.push(cScore);
      eb.technique_scores.push(tScore);
      eb.color_scores.push(colScore);
      eb.photo_strengths.push(Array.isArray(d.strengths) ? d.strengths : []);
      eb.photo_improvements.push(Array.isArray(d.improvements) ? d.improvements : []);
    }
  });

  const avgArr = arr => arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

  const bands = [];
  FOCAL_BANDS_DEF.forEach(bdef => {
    const bk = bandBuckets[bdef.key];
    if (bk.count === 0) return;
    if (bdef.key !== 'unknown' && bk.count < minCount) return;

    const avgAi = avgArr(bk.ai_scores);
    const avgUser = bk.user_scores.length ? avgArr(bk.user_scores) : null;
    const diff = avgUser !== null ? Math.round((avgUser - avgAi) * 100) / 100 : null;

    const topTags = Object.entries(bk.tag_counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tag, count]) => ({ tag, count }));

    const lenses = Object.entries(bk.lens_counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([lens, count]) => ({ lens, count }));

    const exactMms = Object.entries(bk.exact_mm_scores)
      .map(([mmStr, scores]) => ({
        mm: parseInt(mmStr, 10),
        label: `${mmStr}mm`,
        count: scores.length,
        avg_ai_score: Math.round(avgArr(scores) * 100) / 100
      }))
      .sort((a, b) => a.mm - b.mm);

    bands.push({
      band_key: bdef.key,
      band_label: bdef.label,
      short_label: bdef.short_label,
      icon: bdef.icon,
      desc: bdef.desc,
      order: bdef.order,
      count: bk.count,
      avg_ai_score: Math.round(avgAi * 100) / 100,
      avg_user_score: avgUser !== null ? Math.round(avgUser * 100) / 100 : null,
      score_diff: diff,
      user_rated_count: bk.user_scores.length,
      avg_lighting_score: Math.round(avgArr(bk.lighting_scores) * 100) / 100,
      avg_composition_score: Math.round(avgArr(bk.composition_scores) * 100) / 100,
      avg_technique_score: Math.round(avgArr(bk.technique_scores) * 100) / 100,
      avg_color_score: Math.round(avgArr(bk.color_scores) * 100) / 100,
      top_strengths: summarizeFeedbackThemesClient(bk.photo_strengths, CLIENT_STRENGTH_THEMES, bk.count, 3),
      top_improvements: summarizeFeedbackThemesClient(bk.photo_improvements, CLIENT_IMPROVEMENT_THEMES, bk.count, 3),
      top_tags: topTags,
      lenses: lenses,
      exact_mms: exactMms
    });
  });

  const exactFocalLengths = Object.values(exactBuckets)
    .filter(eb => eb.count >= minCount)
    .map(eb => {
      const avgAi = avgArr(eb.ai_scores);
      const avgUser = eb.user_scores.length ? avgArr(eb.user_scores) : null;
      const diff = avgUser !== null ? Math.round((avgUser - avgAi) * 100) / 100 : null;
      return {
        mm: eb.mm,
        label: eb.label,
        band_key: eb.band_key,
        band_label: eb.band_label,
        short_label: eb.short_label,
        count: eb.count,
        avg_ai_score: Math.round(avgAi * 100) / 100,
        avg_user_score: avgUser !== null ? Math.round(avgUser * 100) / 100 : null,
        score_diff: diff,
        user_rated_count: eb.user_scores.length,
        avg_lighting_score: Math.round(avgArr(eb.lighting_scores) * 100) / 100,
        avg_composition_score: Math.round(avgArr(eb.composition_scores) * 100) / 100,
        avg_technique_score: Math.round(avgArr(eb.technique_scores) * 100) / 100,
        avg_color_score: Math.round(avgArr(eb.color_scores) * 100) / 100,
        top_strengths: summarizeFeedbackThemesClient(eb.photo_strengths, CLIENT_STRENGTH_THEMES, eb.count, 2),
        top_improvements: summarizeFeedbackThemesClient(eb.photo_improvements, CLIENT_IMPROVEMENT_THEMES, eb.count, 2)
      };
    })
    .sort((a, b) => a.mm - b.mm);

  const knownBands = bands.filter(b => b.band_key !== 'unknown');
  const getBandMetricScore = (b) => {
    if (insightsRatingMode === 'user' && b.avg_user_score !== null) return b.avg_user_score;
    return b.avg_ai_score;
  };
  const sortedByScore = [...knownBands].sort((a, b) => getBandMetricScore(b) - getBandMetricScore(a));
  const sortedByCount = [...knownBands].sort((a, b) => b.count - a.count);

  const bestBand = sortedByScore.length ? sortedByScore[0] : null;
  const weakestBand = sortedByScore.length >= 2 ? sortedByScore[sortedByScore.length - 1] : null;
  const mostUsedBand = sortedByCount.length ? sortedByCount[0] : null;

  return {
    totalPhotos,
    identifiedPhotos,
    unknownPhotos: totalPhotos - identifiedPhotos,
    userRatedPhotos,
    bands,
    knownBands,
    exactFocalLengths,
    bestBand,
    weakestBand,
    mostUsedBand
  };
}
window.computeClientFocalStats = computeClientFocalStats;

function renderFocalBandCard(b, totalIdentified) {
  const primaryScore = (insightsRatingMode === 'user' && b.avg_user_score !== null) ? b.avg_user_score : b.avg_ai_score;
  const scoreColor = getScoreColor(primaryScore);
  const sharePct = totalIdentified > 0 && b.band_key !== 'unknown'
    ? Math.round((b.count / totalIdentified) * 100)
    : 0;

  return `
    <div class="focal-band-card">
      <div class="focal-band-card-header">
        <div>
          <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">
            <h4 style="margin:0;font-size:1rem;font-weight:700;color:var(--ink);">${escapeHtml(b.band_label)}</h4>
            <span class="ed-card-flag">
              ${b.count}장${b.band_key !== 'unknown' ? ` · ${sharePct}%` : ''}
            </span>
          </div>
          <p style="margin:4px 0 0;font-size:0.74rem;color:var(--muted);">${escapeHtml(b.desc || '')}</p>
        </div>

        <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:5px;">
          <div style="display:flex;align-items:baseline;gap:8px;white-space:nowrap;">
            ${b.avg_user_score !== null ? `<span style="font-size:0.76rem;font-weight:600;color:var(--teal);font-variant-numeric:tabular-nums;">내 점수 ${b.avg_user_score.toFixed(2)}</span>` : ''}
            <strong style="font-size:1.3rem;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums;">${b.avg_ai_score.toFixed(2)}</strong>
            <small style="font-size:0.72rem;color:var(--subtle);">/ 10</small>
          </div>
          <button type="button" class="ed-row-link" onclick="filterByFocalFromInsights('${b.band_key}')">
            사진 ${b.count}장 보기 →
          </button>
        </div>
      </div>

      <!-- 4 Domain Scores Mini Bar -->
      <div class="focal-domain-scores-row ed-focal-domains">
        <div class="focal-domain-item"><span>구도</span><strong>${b.avg_composition_score.toFixed(2)}</strong></div>
        <div class="focal-domain-item"><span>조명</span><strong>${b.avg_lighting_score.toFixed(2)}</strong></div>
        <div class="focal-domain-item"><span>색감</span><strong>${b.avg_color_score.toFixed(2)}</strong></div>
        <div class="focal-domain-item"><span>기술</span><strong>${b.avg_technique_score.toFixed(2)}</strong></div>
      </div>

      ${b.exact_mms && b.exact_mms.length ? `
        <div style="margin-top:10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span style="font-size:0.71rem;color:var(--subtle);">세부 화각:</span>
          ${b.exact_mms.map(em => `
            <span class="focal-mm-pill" onclick="filterByFocalFromInsights('mm:${em.mm}')" title="${em.label} 사진(${em.count}장) 보기">
              <b>${em.label}</b> <small>${em.count}장 · ${em.avg_ai_score.toFixed(1)}</small>
            </span>
          `).join('')}
        </div>
      ` : ''}

      ${b.lenses && b.lenses.length ? `
        <div style="margin-top:6px;font-size:0.71rem;color:var(--subtle);display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span>렌즈:</span>
          ${b.lenses.map(l => `<span class="ed-card-flag">${escapeHtml(l.lens)} (${l.count})</span>`).join('')}
        </div>
      ` : ''}

      <!-- Minimal Left-Accent Strengths vs Weaknesses -->
      <div class="focal-sw-grid ed-sw-grid">
        <div class="ed-sw-col is-pos">
          <div class="ed-sw-title">강점</div>
          ${b.top_strengths && b.top_strengths.length ? b.top_strengths.map(st => `
            <div class="focal-sw-item">
              <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
                <span style="font-weight:600;font-size:0.79rem;color:var(--ink);">${escapeHtml(st.theme)}</span>
                <span class="ed-sw-count">${st.photo_count}장 (${st.pct}%)</span>
              </div>
              ${st.sample ? `<div class="focal-sw-quote">“${escapeHtml(st.sample)}”</div>` : ''}
            </div>
          `).join('') : '<div style="font-size:0.76rem;color:var(--subtle);">추출된 강점 패턴 없음</div>'}
        </div>

        <div class="ed-sw-col is-neg">
          <div class="ed-sw-title">보완 포인트</div>
          ${b.top_improvements && b.top_improvements.length ? b.top_improvements.map(im => `
            <div class="focal-sw-item">
              <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
                <span style="font-weight:600;font-size:0.79rem;color:var(--ink);">${escapeHtml(im.theme)}</span>
                <span class="ed-sw-count">${im.photo_count}장 (${im.pct}%)</span>
              </div>
              ${im.sample ? `<div class="focal-sw-quote">“${escapeHtml(im.sample)}”</div>` : ''}
            </div>
          `).join('') : '<div style="font-size:0.76rem;color:var(--subtle);">추출된 약점 패턴 없음</div>'}
        </div>
      </div>

      ${b.top_tags && b.top_tags.length ? `
        <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line);display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
          <span style="font-size:0.71rem;color:var(--subtle);">빈출 태그:</span>
          ${b.top_tags.map(t => {
            const escapedTag = escapeHtml(t.tag);
            return `<span class="tag-pill" data-tag-action="toggle" data-tag="${escapedTag}" style="cursor:pointer;">#${escapedTag} ${t.count}</span>`;
          }).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderFocalInsightsContent(fStats, dataList) {
  const idPct = fStats.totalPhotos ? Math.round((fStats.identifiedPhotos / fStats.totalPhotos) * 100) : 0;
  const mostPct = fStats.identifiedPhotos && fStats.mostUsedBand
    ? Math.round((fStats.mostUsedBand.count / fStats.identifiedPhotos) * 100)
    : 0;

  return `
    <!-- Focal KPI Summary Cards -->
    <div class="ed-kpi-strip" style="margin-bottom:24px;">
      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">화각 식별 데이터</div>
        <div class="ed-kpi-value">${fStats.identifiedPhotos}<small> / ${fStats.totalPhotos}장 (${idPct}%)</small></div>
        <div class="ed-kpi-sub">EXIF · 워터마크 OCR 통합</div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">최고 평점 화각대</div>
        <div class="ed-kpi-value" style="font-size:1.18rem;">
          ${fStats.bestBand ? escapeHtml(fStats.bestBand.short_label) : '—'}
        </div>
        <div class="ed-kpi-sub">
          ${fStats.bestBand ? `평균 ${fStats.bestBand.avg_ai_score.toFixed(2)} · ${fStats.bestBand.count}장` : '화각 데이터 부족'}
        </div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">최다 촬영 화각대</div>
        <div class="ed-kpi-value" style="font-size:1.18rem;">
          ${fStats.mostUsedBand ? escapeHtml(fStats.mostUsedBand.short_label) : '—'}
        </div>
        <div class="ed-kpi-sub">
          ${fStats.mostUsedBand ? `${fStats.mostUsedBand.count}장 (${mostPct}%) · 평균 ${fStats.mostUsedBand.avg_ai_score.toFixed(2)}` : '화각 데이터 부족'}
        </div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">집중 보완 필요 화각대</div>
        <div class="ed-kpi-value" style="font-size:1.18rem;">
          ${fStats.weakestBand ? escapeHtml(fStats.weakestBand.short_label) : '—'}
        </div>
        <div class="ed-kpi-sub">
          ${fStats.weakestBand ? `평균 ${fStats.weakestBand.avg_ai_score.toFixed(2)} · ${fStats.weakestBand.count}장` : '비교 대상 부족'}
        </div>
      </div>
    </div>

    <!-- Focal Band Overview Comparison Table -->
    <div class="insights-score-section" style="margin-bottom:24px;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
        <div>
          <h3 style="margin:0;font-size:0.98rem;font-weight:700;color:var(--ink);">
            화각 구간별 종합 성적표
          </h3>
          <span style="font-size:0.74rem;color:var(--muted);">
            행 클릭 시 해당 화각 사진 모아보기
          </span>
        </div>
      </div>

      <div style="overflow-x:auto;">
        <table class="ed-data-table">
          <thead>
            <tr>
              <th>화각 구간</th>
              <th style="text-align:right;">장수</th>
              <th>${insightsRatingMode === 'diff' ? 'AI / 내 점수 · 편차' : (insightsRatingMode === 'user' ? '내 점수' : 'AI 종합')}</th>
              <th style="text-align:right;">구도</th>
              <th style="text-align:right;">조명</th>
              <th style="text-align:right;">색감</th>
              <th style="text-align:right;">기술</th>
              <th>주요 강점</th>
              <th>주요 약점</th>
            </tr>
          </thead>
          <tbody>
            ${fStats.bands.map(b => {
              const score = (insightsRatingMode === 'user' && b.avg_user_score !== null) ? b.avg_user_score : b.avg_ai_score;
              const diff = b.avg_user_score !== null ? (b.avg_user_score - b.avg_ai_score) : null;
              const topS = b.top_strengths && b.top_strengths.length ? b.top_strengths[0] : null;
              const topI = b.top_improvements && b.top_improvements.length ? b.top_improvements[0] : null;
              return `
                <tr onclick="filterByFocalFromInsights('${b.band_key}')" style="cursor:pointer;">
                  <td><div class="ed-tbl-primary">${escapeHtml(b.band_label)}</div></td>
                  <td class="ed-num">${b.count}</td>
                  <td style="min-width:170px;">
                    <div style="display:flex;align-items:baseline;gap:6px;white-space:nowrap;">
                      <strong class="ed-num is-strong">${score.toFixed(2)}</strong>
                      ${b.avg_user_score !== null && insightsRatingMode !== 'user' ? `<span class="ed-tbl-secondary">내 ${b.avg_user_score.toFixed(1)}</span>` : ''}
                      ${insightsRatingMode === 'diff' && diff !== null ? `<span class="ed-delta ${diff > 0 ? 'is-pos' : (diff < 0 ? 'is-neg' : '')}">${diff > 0 ? '+' : ''}${diff.toFixed(2)}</span>` : ''}
                    </div>
                    <div class="ed-thin-track">
                      <div class="ed-thin-fill" style="width:${Math.min(100, Math.max(0, score * 10))}%;"></div>
                    </div>
                  </td>
                  <td class="ed-num">${b.avg_composition_score.toFixed(2)}</td>
                  <td class="ed-num">${b.avg_lighting_score.toFixed(2)}</td>
                  <td class="ed-num">${b.avg_color_score.toFixed(2)}</td>
                  <td class="ed-num">${b.avg_technique_score.toFixed(2)}</td>
                  <td style="font-size:0.75rem;color:var(--ink-body);">${topS ? `${escapeHtml(topS.theme)} (${topS.pct}%)` : '—'}</td>
                  <td style="font-size:0.75rem;color:var(--muted);">${topI ? `${escapeHtml(topI.theme)} (${topI.pct}%)` : '—'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Detailed Diagnosis Cards per Focal Band -->
    <div style="margin-bottom:28px;">
      <div style="margin-bottom:14px;">
        <h3 style="margin:0;font-size:0.98rem;font-weight:700;color:var(--ink);">화각대별 강점 · 보완 포인트</h3>
        <span style="font-size:0.74rem;color:var(--muted);">반복적으로 관찰된 장점과 개선 지적 요약</span>
      </div>
      <div class="focal-cards-grid">
        ${fStats.bands.map(b => renderFocalBandCard(b, fStats.identifiedPhotos)).join('')}
      </div>
    </div>

    <!-- Exact Focal Length (mm) Breakdown Table -->
    ${fStats.exactFocalLengths.length ? `
      <div class="insights-score-section">
        <div style="margin-bottom:14px;">
          <h3 style="margin:0;font-size:0.98rem;font-weight:700;color:var(--ink);">
            단일 초점거리(mm) 랭킹
          </h3>
          <span style="font-size:0.74rem;color:var(--muted);">
            최소 ${insightsMinCount}장 이상 · 클릭 시 단독 필터링
          </span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(260px, 1fr));gap:12px;">
          ${fStats.exactFocalLengths.map(ef => {
            const sc = (insightsRatingMode === 'user' && ef.avg_user_score !== null) ? ef.avg_user_score : ef.avg_ai_score;
            const s1 = ef.top_strengths && ef.top_strengths[0] ? ef.top_strengths[0].theme : '—';
            const i1 = ef.top_improvements && ef.top_improvements[0] ? ef.top_improvements[0].theme : '—';
            return `
              <div class="metric-dist-card ed-focal-mini-card" onclick="filterByFocalFromInsights('mm:${ef.mm}')" title="${ef.label} (${ef.count}장) 보기">
                <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:4px;">
                  <strong style="font-size:1rem;color:var(--ink);white-space:nowrap;">${ef.label}</strong>
                  <strong style="font-size:1rem;color:var(--ink);font-variant-numeric:tabular-nums;white-space:nowrap;">${sc.toFixed(2)}<small style="font-weight:400;color:var(--subtle);font-size:0.72rem;margin-left:2px;">점</small></strong>
                </div>
                <div style="font-size:0.71rem;color:var(--subtle);margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  ${ef.count}장 · ${escapeHtml(ef.short_label)}
                </div>
                <div style="display:flex;justify-content:space-between;font-size:0.7rem;color:var(--muted);padding:6px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin-bottom:7px;font-variant-numeric:tabular-nums;">
                  <span>구도 ${ef.avg_composition_score.toFixed(1)}</span>
                  <span>조명 ${ef.avg_lighting_score.toFixed(1)}</span>
                  <span>색감 ${ef.avg_color_score.toFixed(1)}</span>
                  <span>기술 ${ef.avg_technique_score.toFixed(1)}</span>
                </div>
                <div style="font-size:0.71rem;color:var(--ink-body);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">+ ${escapeHtml(s1)}</div>
                <div style="font-size:0.71rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">− ${escapeHtml(i1)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    ` : ''}
  `;
}

const CATEGORY_META = {
  "shot_scale": { icon: "🔍", desc: "초근접 접사부터 전신까지, 피사체 프레이밍 배율" },
  "camera_angle": { icon: "📐", desc: "아이레벨, 로우, 하이, 더치 앵글 안정성" },
  "light_direction": { icon: "💡", desc: "순광, 측광, 역광 등 주광(Key Light)의 방향" },
  "light_quality": { icon: "☁️", desc: "부드러운 확산광 vs 강한 직사광 대비 성질" },
  "depth_of_field": { icon: "🎯", desc: "배경 날림(아웃포커싱) vs 팬포커스 심도" },
  "color_tone": { icon: "🎨", desc: "밝기(High/Low-key)와 색온도(Cool/Warm) 톤" },
};

function renderGoldenRecipeCard(goldenRecipe) {
  const keys = [
    { key: 'shot_scale', label: '프레이밍', icon: '🔍' },
    { key: 'camera_angle', label: '앵글', icon: '📐' },
    { key: 'light_direction', label: '조명 방향', icon: '💡' },
    { key: 'light_quality', label: '광질', icon: '☁️' },
    { key: 'depth_of_field', label: '심도', icon: '🎯' },
    { key: 'color_tone', label: '톤 & 색온도', icon: '🎨' },
  ];

  const recipeItems = keys.map(k => {
    const item = goldenRecipe[k.key];
    if (!item) return null;
    return { ...k, item };
  }).filter(Boolean);

  if (recipeItems.length < 2) return '';

  const avgScores = recipeItems.map(r => r.item.avg_ai_score);
  const goldenAvg = (avgScores.reduce((a, b) => a + b, 0) / avgScores.length).toFixed(1);

  return `
    <div class="ed-golden-banner" style="margin-bottom:22px;padding:18px 22px;border-radius:2px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <div>
            <h3 style="margin:0;font-size:0.98rem;font-weight:700;color:var(--ink);">최고 득점 촬영 조합 (Golden Recipe)</h3>
            <span style="font-size:0.74rem;color:var(--muted);">6대 핵심 촬영 변수 중 가장 높은 평균 평점을 기록한 세팅 조합</span>
          </div>
        </div>
        <div style="background:var(--paper);border:1px solid var(--line);padding:4px 12px;border-radius:2px;font-size:0.8rem;font-weight:600;color:var(--muted);">
          예상 평점 <span style="font-size:1.05rem;font-weight:700;color:var(--ink);margin-left:4px;">${goldenAvg}</span>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${recipeItems.map(r => `
          <button type="button" class="ed-recipe-chip" data-tag-action="toggle" data-tag="${escapeHtml(r.item.tag)}" title="클릭하여 #${escapeHtml(r.item.tag)} 사진 보기">
            <span class="ed-recipe-key">${r.label}</span>
            <strong class="ed-recipe-val">#${escapeHtml(r.item.tag)}</strong>
            <span class="ed-recipe-score">${r.item.avg_ai_score.toFixed(1)}</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderColorToneMatrix(stats) {
  const colorTags = (stats && stats.categories && stats.categories['color_tone']) || [];
  const tagMap = {};
  colorTags.forEach(t => { tagMap[t.tag] = t; });

  const renderQuadrant = (tagKey, title, sub) => {
    const t = tagMap[tagKey];
    if (!t) {
      return `
        <div class="ed-tone-cell is-empty">
          <div class="ed-tone-title">${title}</div>
          <div class="ed-tone-sub">${sub}</div>
          <div style="font-size:0.75rem;color:var(--subtle);margin-top:12px;">데이터 없음</div>
        </div>
      `;
    }
    return `
      <div class="ed-tone-cell" data-tag-action="toggle" data-tag="${escapeHtml(t.tag)}" title="클릭하여 #${escapeHtml(t.tag)} 사진 모아보기">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:2px;">
          <strong class="ed-tone-title">${title}</strong>
          <span class="ed-tone-count">${t.count}장</span>
        </div>
        <div class="ed-tone-sub">${sub}</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:10px;">
          <div>
            <span class="ed-tone-score">${t.avg_ai_score.toFixed(1)}</span>
            <small style="font-size:0.72rem;color:var(--subtle);"> / 10</small>
          </div>
          <span class="ed-tone-acut">A컷 ${t.a_cut_rate}%</span>
        </div>
      </div>
    `;
  };

  const neutral = tagMap['뉴트럴(표준톤)'];

  return `
    <div class="insights-score-section" style="margin-top:22px;">
      <div style="margin-bottom:14px;">
        <h3 style="margin:0;font-size:0.98rem;font-weight:700;color:var(--ink);">
          노출 × 색온도 매트릭스
        </h3>
        <span style="font-size:0.74rem;color:var(--muted);">밝기(High/Low-Key)와 색온도(Cool/Warm) 조합별 평점 및 A컷 비율</span>
      </div>

      <div class="ed-tone-quad-grid">
        ${renderQuadrant('하이키/쿨톤', '하이키 쿨톤', 'High-Key × Cool · 청량·화사')}
        ${renderQuadrant('하이키/웜톤', '하이키 웜톤', 'High-Key × Warm · 따뜻·온화')}
        ${renderQuadrant('로우키/쿨톤', '로우키 쿨톤', 'Low-Key × Cool · 시네마틱·무드')}
        ${renderQuadrant('로우키/웜톤', '로우키 웜톤', 'Low-Key × Warm · 다크·빈티지')}
      </div>

      ${neutral ? `
        <div class="ed-tone-neutral" data-tag-action="toggle" data-tag="뉴트럴(표준톤)" title="클릭하여 #뉴트럴(표준톤) 사진 모아보기">
          <div style="display:flex;align-items:baseline;gap:8px;">
            <strong style="font-size:0.82rem;color:var(--ink);">뉴트럴(표준톤)</strong>
            <span style="font-size:0.72rem;color:var(--subtle);">${neutral.count}장</span>
          </div>
          <div style="display:flex;align-items:baseline;gap:12px;">
            <strong style="color:var(--ink);font-size:0.92rem;font-variant-numeric:tabular-nums;">${neutral.avg_ai_score.toFixed(1)}</strong>
            <span style="font-size:0.72rem;color:var(--muted);">A컷 ${neutral.a_cut_rate}%</span>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderTagInsights() {
  const container = document.getElementById('insights-view');
  if (!container) return;

  const rawAll = (typeof allData !== 'undefined' && Array.isArray(allData)) ? allData : [];
  const dataList = getInsightsSourceList();
  const scopeActive = (typeof isDateScopeActive === 'function') ? isDateScopeActive() : false;
  const scopeLabel = (typeof getDateScopeLabel === 'function') ? getDateScopeLabel() : '전체 기간';

  if (!dataList.length) {
    if (scopeActive && rawAll.length > 0) {
      container.innerHTML = `
        <div style="text-align:center;padding:50px;color:var(--muted);background:var(--card-sub,#f8fafc);border:1px dashed var(--line,#cbd5e1);border-radius:14px;">
          <div style="font-size:1.05rem;font-weight:800;color:var(--navy);margin-bottom:8px;">📅 선택한 기간 범위(${escapeHtml(scopeLabel)})에 해당하는 사진이 없습니다.</div>
          <button type="button" class="filter-btn" style="padding:6px 14px;font-weight:700;color:#4f46e5;border-color:#818cf8;" onclick="clearDateScope()">✕ 기간 필터 해제 (전체 ${rawAll.length}장 보기)</button>
        </div>
      `;
    } else {
      container.innerHTML = '<div style="text-align:center;padding:60px;color:var(--muted)">분석된 사진 데이터가 없습니다. 먼저 사진을 업로드해 분석해주세요.</div>';
    }
    return;
  }

  const stats = computeClientTagStats(insightsMinCount);
  const fStats = computeClientFocalStats(insightsMinCount);

  const topAi = stats.allTags.length ? [...stats.allTags].sort((a, b) => b.avg_ai_score - a.avg_ai_score)[0] : null;
  const userRatePct = stats.totalPhotos ? Math.round((stats.userRatedPhotos / stats.totalPhotos) * 100) : 0;
  const categoriesMap = (typeof TAG_CATEGORIES !== 'undefined' ? TAG_CATEGORIES : (window.TAG_CATEGORIES || {}));
  const isFocalMode = insightsDimension === 'focal';
  const isCalibrationMode = insightsDimension === 'calibration';
  const scopedForExclude = (typeof getScopedData === 'function') ? getScopedData(rawAll) : rawAll;
  const excludedCount = scopedForExclude.filter(d => d.is_excluded).length;

  const scopeBannerHtml = scopeActive ? `
    <div style="margin-bottom:14px;padding:10px 14px;background:rgba(79,70,229,0.08);border:1px solid rgba(99,102,241,0.35);border-radius:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
      <div style="font-size:0.84rem;color:var(--navy);font-weight:700;">
        📅 <strong>현재 기간 스코프 통계 적용 중:</strong> <span style="color:#4f46e5;">${escapeHtml(scopeLabel)}</span>
        <span style="margin-left:6px;font-weight:600;color:var(--muted);">(대상 ${dataList.length}장 / 전체 ${rawAll.length}장 — 아래 태그·화각·보정 통계는 모두 이 기간 내부 데이터만 집계됩니다)</span>
      </div>
      <button type="button" class="filter-btn" style="padding:3px 10px;font-size:0.76rem;color:#ef4444;border-color:#fca5a5;background:#fff5f5;font-weight:700;" onclick="clearDateScope()">✕ 전체 기간으로 보기</button>
    </div>
  ` : '';

  const toolbarSubtitle = isCalibrationMode
    ? '내 채점 표본 기반 AI 편향 분석 · 미채점 예상 점수 산출'
    : (isFocalMode ? '24mm — 100mm+ 구간별 강점·약점 진단' : '6대 물리 촬영 변수별 성적표');

  const toolbarHtml = scopeBannerHtml + `
    <!-- Insights Toolbar -->
    <div class="ed-section-head" style="margin-bottom:18px;">
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
        <div class="ed-seg-group">
          <button type="button" id="insights-dim-tag" class="toggle-logic-btn ${!isFocalMode && !isCalibrationMode ? 'active' : ''}" onclick="setInsightsDimension('tag')" style="font-size:0.8rem;padding:5px 12px;">
            촬영 레시피 (${stats.filteredCount})
          </button>
          <button type="button" id="insights-dim-focal" class="toggle-logic-btn ${isFocalMode ? 'active' : ''}" onclick="setInsightsDimension('focal')" style="font-size:0.8rem;padding:5px 12px;">
            화각 분석 (${fStats.identifiedPhotos}장)
          </button>
          <button type="button" id="insights-dim-calibration" class="toggle-logic-btn ${isCalibrationMode ? 'active' : ''}" onclick="setInsightsDimension('calibration')" style="font-size:0.8rem;padding:5px 12px;">
            내 점수 보정 (${stats.userRatedPhotos}장)
          </button>
        </div>
        <span style="font-size:0.78rem;color:var(--muted);">
          ${toolbarSubtitle}
        </span>
      </div>

      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        ${excludedCount > 0 ? `
          <span class="ed-card-flag" title="통계 제외로 지정된 ${excludedCount}장 배제됨">제외 ${excludedCount}장</span>
        ` : ''}
        ${!isCalibrationMode ? `
          <div class="ed-seg-group" style="padding:2px 8px;align-items:center;gap:4px;">
            <span style="font-size:0.72rem;color:var(--subtle);">최소</span>
            <select class="select-input" style="padding:2px 4px;font-size:0.75rem;border:none;background:transparent;font-weight:600;color:var(--ink);cursor:pointer;" onchange="setInsightsMinCount(this.value)">
              <option value="1" ${insightsMinCount === 1 ? 'selected' : ''}>1장+</option>
              <option value="2" ${insightsMinCount === 2 ? 'selected' : ''}>2장+ (권장)</option>
              <option value="3" ${insightsMinCount === 3 ? 'selected' : ''}>3장+</option>
              <option value="5" ${insightsMinCount === 5 ? 'selected' : ''}>5장+</option>
            </select>
          </div>

          <div class="ed-seg-group">
            <button class="toggle-logic-btn ${insightsRatingMode === 'ai' ? 'active' : ''}" onclick="setInsightsRatingMode('ai')">AI</button>
            <button class="toggle-logic-btn ${insightsRatingMode === 'user' ? 'active' : ''}" onclick="setInsightsRatingMode('user')">내 점수</button>
            <button class="toggle-logic-btn ${insightsRatingMode === 'diff' ? 'active' : ''}" onclick="setInsightsRatingMode('diff')">비교</button>
          </div>
        ` : ''}
      </div>
    </div>
  `;

  if (isCalibrationMode) {
    const calBody = (typeof renderCalibrationInsightsContent === 'function')
      ? renderCalibrationInsightsContent(dataList)
      : '<div style="text-align:center;padding:40px;color:var(--muted);">보정 모듈을 불러오지 못했습니다.</div>';
    container.innerHTML = toolbarHtml + calBody;
    return;
  }

  if (isFocalMode) {
    container.innerHTML = toolbarHtml + renderFocalInsightsContent(fStats, dataList);
    return;
  }

  // Golden Recipe calculation
  const goldenRecipe = {};
  const recipeKeys = ["shot_scale", "camera_angle", "light_direction", "light_quality", "depth_of_field", "color_tone"];
  recipeKeys.forEach(k => {
    const catList = stats.categories[k] || [];
    if (catList.length > 0) {
      const sorted = [...catList].sort((a, b) => b.avg_ai_score - a.avg_ai_score);
      goldenRecipe[k] = sorted[0];
    }
  });

  const goldenRecipeHtml = renderGoldenRecipeCard(goldenRecipe);
  const colorToneMatrixHtml = renderColorToneMatrix(stats);

  container.innerHTML = toolbarHtml + `
    ${goldenRecipeHtml}

    <!-- KPI Summary Strip -->
    <div class="ed-kpi-strip" style="margin-bottom:22px;">
      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">총 분석 데이터</div>
        <div class="ed-kpi-value">${stats.totalPhotos}<small>장</small></div>
        <div class="ed-kpi-sub">6대 물리 변수 매핑</div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">직접 평가율</div>
        <div class="ed-kpi-value">${stats.userRatedPhotos}<small>장 · ${userRatePct}%</small></div>
        <div class="ed-kpi-sub">${stats.userRatedPhotos > 0 ? 'AI · 내 점수 비교 가능' : '상세 보기에서 직접 평가 가능'}</div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">최고 평점 세팅</div>
        <div class="ed-kpi-value" style="font-size:1.05rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          ${topAi ? `#${escapeHtml(topAi.tag)}` : '—'}
        </div>
        <div class="ed-kpi-sub">${topAi ? `평균 ${topAi.avg_ai_score.toFixed(1)} · A컷 ${topAi.a_cut_rate}%` : '데이터 없음'}</div>
      </div>

      <div class="ed-kpi-cell">
        <div class="ed-kpi-label">취약 세팅</div>
        <div class="ed-kpi-value" style="font-size:1.05rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          ${stats.bottomTags.length ? `#${escapeHtml(stats.bottomTags[0].tag)}` : '—'}
        </div>
        <div class="ed-kpi-sub">${stats.bottomTags.length ? `평균 ${stats.bottomTags[0].avg_ai_score.toFixed(1)} · ${stats.bottomTags[0].count}장` : '데이터 없음'}</div>
      </div>
    </div>

    ${renderInsightsScoreDistSection(dataList)}

    <!-- Top 5 & Bottom 5 Rankings -->
    <div class="insights-rankings-grid">
      <div class="insights-rank-card">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--line);">
          <h3 style="margin:0;font-size:0.94rem;font-weight:700;color:var(--ink);">강점 세팅 Top 5</h3>
          <span style="font-size:0.71rem;color:var(--subtle);">클릭 시 갤러리 검색</span>
        </div>
        <div>
          ${stats.topTags.length ? stats.topTags.map((t, idx) => renderTagStatRow(t, idx + 1, 'top')).join('') : '<div style="color:var(--subtle);font-size:0.82rem;padding:20px;text-align:center;">조건을 만족하는 태그가 없습니다.</div>'}
        </div>
      </div>

      <div class="insights-rank-card">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--line);">
          <h3 style="margin:0;font-size:0.94rem;font-weight:700;color:var(--ink);">취약 세팅 Bottom 5</h3>
          <span style="font-size:0.71rem;color:var(--subtle);">클릭 시 갤러리 검색</span>
        </div>
        <div>
          ${stats.bottomTags.length ? stats.bottomTags.map((t, idx) => renderTagStatRow(t, idx + 1, 'bottom')).join('') : '<div style="color:var(--subtle);font-size:0.82rem;padding:20px;text-align:center;">조건을 만족하는 태그가 없습니다.</div>'}
        </div>
      </div>
    </div>

    ${colorToneMatrixHtml}

    <!-- 6 Recipe Categories Breakdown Grid -->
    <div style="margin-top:26px;">
      <div style="margin-bottom:12px;">
        <h3 style="margin:0;font-size:0.98rem;font-weight:700;color:var(--ink);">
          6대 촬영 변수별 성적표
        </h3>
        <span style="font-size:0.74rem;color:var(--muted);">독립 변수별 평균 점수와 A컷 비율 비교</span>
      </div>

      <div class="insights-categories-grid">
        ${Object.entries(categoriesMap).map(([ckey, cname]) => {
          const catTags = stats.categories[ckey] || [];
          const meta = (typeof CATEGORY_META !== 'undefined' && CATEGORY_META[ckey]) ? CATEGORY_META[ckey] : { icon: '', desc: '' };
          return `
            <div class="category-insight-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--line);">
                <div>
                  <b style="font-size:0.88rem;color:var(--ink);font-weight:700;">${cname}</b>
                  ${meta.desc ? `<div style="font-size:0.71rem;color:var(--subtle);margin-top:2px;">${meta.desc}</div>` : ''}
                </div>
                <span class="ed-card-flag">${catTags.length}개</span>
              </div>
              <div>
                ${catTags.length ? catTags.slice(0, 6).map(t => renderCategoryTagRow(t)).join('') : `<div style="font-size:0.76rem;color:var(--subtle);padding:14px;text-align:center;">기준(${insightsMinCount}장) 충족 데이터 없음</div>`}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderTagStatRow(t, rank, type) {
  const score = (insightsRatingMode === 'user' && t.avg_user_score !== null) ? t.avg_user_score : t.avg_ai_score;
  const escapedTag = escapeHtml(t.tag);
  const barClass = type === 'bottom' ? 'is-muted' : '';

  return `
    <div class="ed-rank-row" data-tag-action="toggle" data-tag="${escapedTag}" title="클릭하여 #${escapedTag} 사진 모아보기">
      <div class="ed-rank-left">
        <span class="ed-rank-num">${rank}</span>
        <div style="min-width:0;">
          <div class="ed-rank-name">#${escapedTag}</div>
          <div class="ed-rank-meta">${escapeHtml(t.category_name)} · ${t.count}장</div>
        </div>
      </div>

      <div class="ed-rank-right">
        <div class="ed-rank-scores">
          ${t.avg_user_score !== null ? `<span class="ed-rank-user">내 ${t.avg_user_score.toFixed(1)}</span>` : ''}
          <strong class="ed-rank-score">${t.avg_ai_score.toFixed(1)}</strong>
          ${t.score_diff !== null ? `
            <span class="ed-delta ${t.score_diff > 0 ? 'is-pos' : (t.score_diff < 0 ? 'is-neg' : '')}">
              ${t.score_diff > 0 ? '+' : ''}${t.score_diff.toFixed(1)}
            </span>
          ` : ''}
        </div>
        <div class="ed-thin-track">
          <div class="ed-thin-fill ${barClass}" style="width:${Math.min(100, Math.max(0, score * 10))}%;"></div>
        </div>
      </div>
    </div>
  `;
}

function renderCategoryTagRow(t) {
  const score = (insightsRatingMode === 'user' && t.avg_user_score !== null) ? t.avg_user_score : t.avg_ai_score;
  const escapedTag = escapeHtml(t.tag);

  return `
    <div class="ed-rank-row is-compact" data-tag-action="toggle" data-tag="${escapedTag}" title="클릭하여 #${escapedTag} 사진 모아보기">
      <div style="min-width:0;flex:1;">
        <div class="ed-rank-name" style="font-size:0.79rem;">#${escapedTag}</div>
        <div class="ed-rank-meta">${t.count}장 · A컷 ${t.a_cut_rate}%</div>
      </div>

      <div class="ed-rank-right" style="min-width:110px;">
        <div class="ed-rank-scores">
          ${t.avg_user_score !== null && insightsRatingMode !== 'user' ? `<span class="ed-rank-user">내 ${t.avg_user_score.toFixed(1)}</span>` : ''}
          <strong class="ed-rank-score" style="font-size:0.86rem;">${score.toFixed(1)}</strong>
        </div>
        <div class="ed-thin-track">
          <div class="ed-thin-fill" style="width:${Math.min(100, Math.max(0, score * 10))}%;"></div>
        </div>
      </div>
    </div>
  `;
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
  const options = dataList.map(d => `<option value="${d.id}">${escapeHtml(d.filename)} (${(d.final_score || 0).toFixed(1)}점 - ${escapeHtml(d.grade || '-')})</option>`).join('');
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
                    onclick="loadBurstPairToCompare('${escapeHtml(g.id)}')"
                    title="${escapeHtml(g.items[0].filename)} 외 ${g.items.length - 1}장 — 상위 2장 즉시 비교">
              세트 ${idx + 1} · ${g.items.length}장
            </button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const slotCard = (item, slot, roleLabel) => `
    <button type="button" class="ed-cmp-slot ${compareActiveSlot === slot ? 'is-target' : ''}" onclick="openComparePicker('${slot}')" title="클릭하여 ${roleLabel} 변경">
      <img src="/api/image/${item.id}" alt="${escapeHtml(item.filename || '')}" class="ed-cmp-slot-thumb">
      <div class="ed-cmp-slot-info">
        <div class="ed-cmp-slot-role">
          <span class="ed-cmp-slot-badge is-${slot}">${slot.toUpperCase()}</span>
          <span>${roleLabel}</span>
        </div>
        <div class="ed-cmp-slot-name">${escapeHtml(item.filename || '')}</div>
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
              title="${escapeHtml(item.filename)} (${(item.final_score || 0).toFixed(1)}점) — 클릭 시 ${compareActiveSlot.toUpperCase()} 슬롯에 적용">
        <img src="/api/image/${item.id}" alt="${escapeHtml(item.filename)}" loading="lazy">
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
          <img src="/api/image/${it.id}" alt="${escapeHtml(it.filename)}" loading="lazy">
          ${isA ? '<span class="ed-cmp-strip-badge is-a">A</span>' : ''}
          ${isB ? `<span class="ed-cmp-strip-badge is-b" ${isA ? 'style="left:32px;"' : ''}>B</span>` : ''}
        </div>
        <div class="ed-cmp-pick-meta">
          <span class="ed-cmp-pick-name">${escapeHtml(it.filename)}</span>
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
            <h3 class="ed-cmp-col-title">${escapeHtml(item.filename)}</h3>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <span class="score-grade" title="${escapeHtml(item.grade || '-')}">${escapeHtml(typeof formatShortGrade === 'function' ? formatShortGrade(item.grade, item.final_score) : (item.grade || '-'))}</span>
            <button type="button" class="ed-cmp-col-change" onclick="openComparePicker('${slot}')">변경</button>
          </div>
        </div>
        <img class="compare-img" src="/api/image/${item.id}" alt="${escapeHtml(item.filename)}" onclick="openDetailModal(${item.id})" style="cursor:zoom-in;" title="클릭하여 원본 상세 보기">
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
          <b>총평</b> ${escapeHtml(item.final_reason || '')}
        </div>
        <div class="strengths-box">
          <h4>강점</h4>
          <ul>${(item.strengths || []).map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
        </div>
        <div class="improvements-box" style="margin-top:8px;">
          <h4>보완점</h4>
          <ul>${(item.improvements || []).map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
        </div>
        ${item.cross_check_opinion ? `
          <div class="cross-check-compare-box">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <b class="cross-check-comp-title">${/gemini/i.test(item.cross_check_opinion.model || '') ? 'Gemini' : 'OpenAI'} 크로스 체크 (${escapeHtml(item.cross_check_opinion.model || (/gemini/i.test(item.cross_check_opinion.model || '') ? 'Gemini Flash-Lite' : 'GPT-6 Luna'))})</b>
              <strong class="cross-check-comp-score">${item.cross_check_opinion.score !== undefined && item.cross_check_opinion.score !== null ? Number(item.cross_check_opinion.score).toFixed(1) : '-'}점</strong>
            </div>
            <div class="cross-check-comp-reason">${escapeHtml(item.cross_check_opinion.reason || '')}</div>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

// Global exports
window.switchView = switchView;
window.setInsightsMinCount = setInsightsMinCount;
window.setInsightsRatingMode = setInsightsRatingMode;
window.computeClientTagStats = computeClientTagStats;
window.getScoreColor = getScoreColor;
window.renderTagInsights = renderTagInsights;
window.renderTagStatRow = renderTagStatRow;
window.renderCategoryTagRow = renderCategoryTagRow;
window.populateCompareSelects = populateCompareSelects;
window.updateComparison = updateComparison;
window.setCompareActiveSlot = setCompareActiveSlot;
window.selectCompareFilmstripItem = selectCompareFilmstripItem;
window.swapCompareSlots = swapCompareSlots;
window.loadBurstPairToCompare = loadBurstPairToCompare;
window.stepCompareFilmstrip = stepCompareFilmstrip;
window.openCompareWithPair = openCompareWithPair;
window.openComparePicker = openComparePicker;
window.closeComparePicker = closeComparePicker;
window.setComparePickerFilter = setComparePickerFilter;
window.renderComparePickerGrid = renderComparePickerGrid;
