// static/js/calibration.js - Personal Score Calibration Engine & Interactive Analytics View

(function () {
  const STORAGE_METHOD_KEY = 'calibration_method';
  const STORAGE_DISPLAY_KEY = 'gallery_calibrated_display';

  let calibrationMethod = 'linear'; // 'linear' | 'subscore' | 'bias'
  let calibrationAnchorTab = 'overrated'; // 'overrated' | 'underrated'
  let calibrationUnratedTab = 'top'; // 'top' | 'priority'
  let showCalibratedInGallery = false;

  try {
    const savedMethod = localStorage.getItem(STORAGE_METHOD_KEY);
    if (savedMethod && ['linear', 'subscore', 'bias'].includes(savedMethod)) {
      calibrationMethod = savedMethod;
    }
    showCalibratedInGallery = localStorage.getItem(STORAGE_DISPLAY_KEY) === 'true';
  } catch (e) {}

  function _esc(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _clampScore(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.round(Math.max(0, Math.min(10, v)) * 10) / 10;
  }

  function _pearson(xs, ys) {
    const n = xs.length;
    if (n < 2) return 0;
    let mx = 0;
    let my = 0;
    for (let i = 0; i < n; i++) {
      mx += xs[i];
      my += ys[i];
    }
    mx /= n;
    my /= n;
    let cov = 0;
    let vx = 0;
    let vy = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx;
      const dy = ys[i] - my;
      cov += dx * dy;
      vx += dx * dx;
      vy += dy * dy;
    }
    const den = Math.sqrt(vx * vy);
    return den > 1e-9 ? cov / den : 0;
  }

  // Solve symmetric positive-definite linear system A*x = b via Gaussian elimination with partial pivoting
  function _solveLinearSystem(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      let maxAbs = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > maxAbs) {
          maxAbs = Math.abs(M[r][col]);
          pivot = r;
        }
      }
      if (maxAbs < 1e-10) return null;
      if (pivot !== col) {
        const tmp = M[col];
        M[col] = M[pivot];
        M[pivot] = tmp;
      }
      const div = M[col][col];
      for (let c = col; c <= n; c++) M[col][c] /= div;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const factor = M[r][col];
        for (let c = col; c <= n; c++) {
          M[r][c] -= factor * M[col][c];
        }
      }
    }
    return M.map(row => row[n]);
  }

  function _fitRidge4(rows, lambda = 2.0) {
    // Features: [1, comp, light, color, tech]
    const p = 5;
    const XtX = Array.from({ length: p }, () => Array(p).fill(0));
    const XtY = Array(p).fill(0);
    for (const r of rows) {
      const x = [1, r.comp, r.light, r.color, r.tech];
      for (let i = 0; i < p; i++) {
        XtY[i] += x[i] * r.user;
        for (let j = 0; j < p; j++) {
          XtX[i][j] += x[i] * x[j];
        }
      }
    }
    for (let i = 1; i < p; i++) {
      XtX[i][i] += lambda;
    }
    return _solveLinearSystem(XtX, XtY);
  }

  function _fitLinear(rows) {
    const n = rows.length;
    if (n === 0) return { slope: 1, intercept: 0 };
    let mx = 0;
    let my = 0;
    for (const r of rows) {
      mx += r.ai;
      my += r.user;
    }
    mx /= n;
    my /= n;
    if (n < 5) {
      return { slope: 1, intercept: my - mx };
    }
    let vx = 0;
    let cov = 0;
    for (const r of rows) {
      const dx = r.ai - mx;
      vx += dx * dx;
      cov += dx * (r.user - my);
    }
    if (vx < 1e-6) {
      return { slope: 1, intercept: my - mx };
    }
    // Slight shrinkage toward slope=1 when sample size is small (< 12)
    const rawSlope = cov / vx;
    const shrink = n < 12 ? (n / 12) : 1.0;
    const slope = Math.max(0.25, Math.min(1.6, 1.0 + (rawSlope - 1.0) * shrink));
    const intercept = my - slope * mx;
    return { slope, intercept };
  }

  function _extractSubscores(item) {
    const ai = Number(item.final_score) || 0;
    const comp = Number(item.composition_score) || ai;
    const light = Number(item.lighting_score) || ai;
    const color = Number(item.color_score) || ai;
    const tech = Number(item.technique_score) || ai;
    return { ai, comp, light, color, tech };
  }

  function computeCalibrationModel(dataList) {
    const source = Array.isArray(dataList) ? dataList.filter(d => d && !d.is_excluded) : [];
    const rated = [];
    const unrated = [];

    for (const item of source) {
      const hasUser = item.user_score !== null && item.user_score !== undefined && !Number.isNaN(Number(item.user_score));
      if (hasUser) {
        const sub = _extractSubscores(item);
        rated.push({
          item,
          id: Number(item.id),
          filename: item.filename || '',
          user: Number(item.user_score),
          gap: Number(item.user_score) - sub.ai,
          ...sub,
        });
      } else {
        unrated.push(item);
      }
    }

    const n = rated.length;
    const total = source.length;
    if (n === 0) {
      return {
        ready: false,
        tier: 'empty',
        n: 0,
        total,
        unratedCount: unrated.length,
        rated: [],
        unrated,
      };
    }

    const aiList = rated.map(r => r.ai);
    const userList = rated.map(r => r.user);
    const meanAi = aiList.reduce((a, b) => a + b, 0) / n;
    const meanUser = userList.reduce((a, b) => a + b, 0) / n;
    const bias = meanUser - meanAi;
    const pearsonR = _pearson(aiList, userList);

    const linear = _fitLinear(rated);
    const beta4 = n >= 8 ? _fitRidge4(rated, 2.0) : null;

    // In-sample errors & band stats
    let rawAbsErr = 0;
    let rawSqErr = 0;
    let biasAbsErr = 0;
    let linAbsErr = 0;
    let subAbsErr = 0;
    let within05 = 0;

    for (const r of rated) {
      const errRaw = Math.abs(r.user - r.ai);
      rawAbsErr += errRaw;
      rawSqErr += errRaw * errRaw;
      if (errRaw <= 0.5001) within05 += 1;

      const pBias = Math.max(0, Math.min(10, r.ai + bias));
      biasAbsErr += Math.abs(r.user - pBias);

      const pLin = Math.max(0, Math.min(10, linear.slope * r.ai + linear.intercept));
      linAbsErr += Math.abs(r.user - pLin);

      if (beta4) {
        const p4 = Math.max(0, Math.min(10, beta4[0] + beta4[1] * r.comp + beta4[2] * r.light + beta4[3] * r.color + beta4[4] * r.tech));
        subAbsErr += Math.abs(r.user - p4);
      }
    }

    const rawMae = rawAbsErr / n;
    const rawRmse = Math.sqrt(rawSqErr / n);
    const biasMae = biasAbsErr / n;
    const linearMae = linAbsErr / n;
    const subscoreMae = beta4 ? (subAbsErr / n) : linearMae;

    // Leave-One-Out CV MAE (fast for typical personal libraries <= 2000)
    let looLinearMae = linearMae;
    let looSubscoreMae = subscoreMae;
    let looBiasMae = biasMae;
    if (n >= 5 && n <= 1500) {
      let sumLooBias = 0;
      let sumLooLin = 0;
      let sumLoo4 = 0;
      const run4 = Boolean(beta4 && n >= 10 && n <= 500);
      for (let i = 0; i < n; i++) {
        const hold = rated[i];
        const train = rated.filter((_, idx) => idx !== i);
        const tMeanAi = train.reduce((a, r) => a + r.ai, 0) / train.length;
        const tMeanUser = train.reduce((a, r) => a + r.user, 0) / train.length;
        const tBias = tMeanUser - tMeanAi;
        sumLooBias += Math.abs(hold.user - Math.max(0, Math.min(10, hold.ai + tBias)));

        const tLin = _fitLinear(train);
        sumLooLin += Math.abs(hold.user - Math.max(0, Math.min(10, tLin.slope * hold.ai + tLin.intercept)));

        if (run4) {
          const tb4 = _fitRidge4(train, 2.0);
          if (tb4) {
            const p4 = Math.max(0, Math.min(10, tb4[0] + tb4[1] * hold.comp + tb4[2] * hold.light + tb4[3] * hold.color + tb4[4] * hold.tech));
            sumLoo4 += Math.abs(hold.user - p4);
          } else {
            sumLoo4 += Math.abs(hold.user - hold.ai);
          }
        }
      }
      looBiasMae = sumLooBias / n;
      looLinearMae = sumLooLin / n;
      if (run4) looSubscoreMae = sumLoo4 / n;
    }

    // Score band bias breakdown
    const bandDefs = [
      { key: 'low', label: '6.5 미만', min: 0, max: 6.5 },
      { key: 'mid_low', label: '6.5 ~ 7.4', min: 6.5, max: 7.5 },
      { key: 'mid_high', label: '7.5 ~ 8.4', min: 7.5, max: 8.5 },
      { key: 'high', label: '8.5 이상', min: 8.5, max: 11 },
    ];
    const bands = bandDefs.map(bd => {
      const sub = rated.filter(r => r.ai >= bd.min && r.ai < bd.max);
      const cnt = sub.length;
      if (!cnt) return { ...bd, count: 0, avgAi: null, avgUser: null, bias: null };
      const avgAi = sub.reduce((a, r) => a + r.ai, 0) / cnt;
      const avgUser = sub.reduce((a, r) => a + r.user, 0) / cnt;
      return {
        ...bd,
        count: cnt,
        avgAi,
        avgUser,
        bias: avgUser - avgAi,
      };
    });

    // 4-axis sensitivity
    const axesDef = [
      { key: 'comp', label: '구도', desc: '프레이밍 · 여백 · 동세', idx: 1 },
      { key: 'light', label: '조명', desc: '입체감 · 하이라이트 · 음영', idx: 2 },
      { key: 'color', label: '색감', desc: '화이트밸런스 · 피부톤 · 대비', idx: 3 },
      { key: 'tech', label: '기술', desc: '눈동자 칼초점 · 선명도 · 노이즈', idx: 4 },
    ];
    const axes = axesDef.map(ax => {
      const vals = rated.map(r => r[ax.key]);
      const corr = _pearson(vals, userList);
      const meanVal = vals.reduce((a, b) => a + b, 0) / n;
      const coef = beta4 ? beta4[ax.idx] : null;
      return {
        ...ax,
        corr,
        meanVal,
        coef,
      };
    }).sort((a, b) => b.corr - a.corr);

    // Biggest discrepancies
    const sortedByGap = [...rated].sort((a, b) => a.gap - b.gap);
    const overrated = sortedByGap.filter(r => r.gap <= -0.3).slice(0, 6);
    const underrated = [...sortedByGap].reverse().filter(r => r.gap >= 0.3).slice(0, 6);

    const tier = n < 3 ? 'insufficient' : (n < 8 ? 'basic' : 'full');
    const recommendedMethod = !beta4
      ? (tier === 'full' ? 'linear' : 'bias')
      : (looSubscoreMae + 0.015 < looLinearMae ? 'subscore' : 'linear');

    const model = {
      ready: n >= 3,
      tier,
      n,
      total,
      unratedCount: unrated.length,
      coveragePct: total ? Math.round((n / total) * 100) : 0,
      meanAi,
      meanUser,
      bias,
      pearsonR,
      within05Pct: Math.round((within05 / n) * 100),
      rawMae,
      rawRmse,
      biasMae,
      linearMae,
      subscoreMae,
      looBiasMae,
      looLinearMae,
      looSubscoreMae,
      linear,
      beta4,
      recommendedMethod,
      bands,
      axes,
      rated,
      unrated,
      overrated,
      underrated,
    };

    // Unrated predictions & priority queue
    const bandCounts = Object.fromEntries(bands.map(b => [b.key, b.count]));
    const unratedScored = unrated.map(item => {
      const sub = _extractSubscores(item);
      const predLinear = predictCalibratedScore(item, model, 'linear');
      const predSub = predictCalibratedScore(item, model, 'subscore');
      const predActive = predictCalibratedScore(item, model, getActiveCalibrationMethod(model));
      const delta = Math.round((predActive - sub.ai) * 10) / 10;
      const modelSpread = Math.abs(predLinear - predSub);
      const band = bandDefs.find(bd => sub.ai >= bd.min && sub.ai < bd.max) || bandDefs[1];
      const sparsityBonus = 1 / Math.max(1, bandCounts[band.key] || 0);
      const highScoreBonus = sub.ai >= 8.3 ? 0.35 : 0;
      const priorityScore = modelSpread * 1.4 + sparsityBonus * 2.5 + highScoreBonus;

      let priorityReason = '경계 구간 검증';
      if (modelSpread >= 0.35) {
        priorityReason = `선형(${predLinear.toFixed(1)}) vs 4영역(${predSub.toFixed(1)}) 예측 갈림`;
      } else if (sub.ai >= 8.5) {
        priorityReason = 'AI 고득점(8.5+) 미검증 컷';
      } else if ((bandCounts[band.key] || 0) <= 10) {
        priorityReason = `${band.label} 구간 표본 보강`;
      }

      return {
        item,
        ai: sub.ai,
        predActive,
        predLinear,
        predSub,
        delta,
        priorityScore,
        priorityReason,
      };
    });

    model.unratedTop = [...unratedScored]
      .sort((a, b) => (b.predActive - a.predActive) || (b.delta - a.delta))
      .slice(0, 8);

    model.priorityToRate = [...unratedScored]
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 6);

    return model;
  }

  function getActiveCalibrationMethod(model) {
    if (!model || !model.ready) return 'bias';
    if (calibrationMethod === 'subscore' && !model.beta4) return 'linear';
    if (calibrationMethod === 'linear' && model.tier === 'basic') return 'bias';
    return calibrationMethod;
  }

  function predictCalibratedScore(item, model, methodOverride = null) {
    if (!item) return 0;
    const sub = _extractSubscores(item);
    if (!model || !model.ready) return _clampScore(sub.ai);
    const method = methodOverride || getActiveCalibrationMethod(model);
    if (method === 'bias') {
      return _clampScore(sub.ai + model.bias);
    }
    if (method === 'subscore' && model.beta4) {
      const b = model.beta4;
      return _clampScore(b[0] + b[1] * sub.comp + b[2] * sub.light + b[3] * sub.color + b[4] * sub.tech);
    }
    return _clampScore(model.linear.slope * sub.ai + model.linear.intercept);
  }

  function getCachedCalibrationModel() {
    const rawList = (typeof window !== 'undefined' && Array.isArray(window.allData)) ? window.allData : [];
    const scoped = (typeof window.getScopedData === 'function') ? window.getScopedData(rawList) : rawList;
    const cacheKey = `${scoped.length}|${scoped.reduce((acc, d) => acc + (d.user_score != null ? `${d.id}:${d.user_score}:${d.final_score}:${d.composition_score}:${d.lighting_score}:${d.color_score}:${d.technique_score},` : '') + (d.is_excluded ? 'x' : ''), '')}`;
    if (window._calibrationCache && window._calibrationCache.key === cacheKey) {
      return window._calibrationCache.model;
    }
    const model = computeCalibrationModel(scoped);
    window._calibrationCache = { key: cacheKey, model };
    return model;
  }

  function getCalibratedInfoForItem(item) {
    const model = getCachedCalibrationModel();
    if (!model || !model.ready || !item) return null;
    const method = getActiveCalibrationMethod(model);
    const predicted = predictCalibratedScore(item, model, method);
    const hasUser = item.user_score !== null && item.user_score !== undefined;
    const effective = hasUser ? Number(item.user_score) : predicted;
    const ai = Number(item.final_score) || 0;
    return {
      ready: true,
      method,
      predicted,
      effective,
      hasUser,
      deltaFromAi: Math.round((predicted - ai) * 10) / 10,
      model,
    };
  }

  function setCalibrationMethod(method) {
    if (!['linear', 'subscore', 'bias'].includes(method)) return;
    calibrationMethod = method;
    try { localStorage.setItem(STORAGE_METHOD_KEY, method); } catch (e) {}
    if (typeof window.renderTagInsights === 'function' && window.currentView === 'insights') {
      window.renderTagInsights();
    }
    if (typeof window.renderGallery === 'function') {
      window.renderGallery(false);
    }
  }

  function setCalibrationAnchorTab(tab) {
    calibrationAnchorTab = (tab === 'underrated') ? 'underrated' : 'overrated';
    if (typeof window.renderTagInsights === 'function' && window.currentView === 'insights') {
      window.renderTagInsights();
    }
  }

  function setCalibrationUnratedTab(tab) {
    calibrationUnratedTab = (tab === 'priority') ? 'priority' : 'top';
    if (typeof window.renderTagInsights === 'function' && window.currentView === 'insights') {
      window.renderTagInsights();
    }
  }

  function toggleCalibratedGalleryDisplay(forceState = null) {
    const model = getCachedCalibrationModel();
    const next = (typeof forceState === 'boolean') ? forceState : !showCalibratedInGallery;
    if (next && (!model || !model.ready)) {
      if (typeof window.showToast === 'function') {
        window.showToast('보정 점수 표시를 위해 최소 3장 이상 내 점수를 매겨주세요.', { type: 'warn' });
      }
      return;
    }
    showCalibratedInGallery = next;
    try { localStorage.setItem(STORAGE_DISPLAY_KEY, String(showCalibratedInGallery)); } catch (e) {}
    updateCalibratedToggleUI();
    if (typeof window.renderGallery === 'function') {
      window.renderGallery(false);
    }
  }

  function updateCalibratedToggleUI() {
    const btn = document.getElementById('btn-toggle-calibrated-display');
    if (btn) {
      btn.classList.toggle('active', showCalibratedInGallery);
      btn.title = showCalibratedInGallery
        ? '갤러리에서 내 기준 보정 점수 표시 중 (클릭하여 AI 점수로 전환)'
        : 'AI 점수를 내 채점 기준에 맞춘 예상 점수로 함께 표시합니다';
    }
  }

  function applyCalibrationToGallery() {
    const model = getCachedCalibrationModel();
    if (!model || !model.ready) {
      if (typeof window.showToast === 'function') {
        window.showToast('최소 3장 이상 내 점수를 매기면 갤러리에 보정 점수를 적용할 수 있습니다.', { type: 'warn' });
      }
      return;
    }
    showCalibratedInGallery = true;
    try { localStorage.setItem(STORAGE_DISPLAY_KEY, 'true'); } catch (e) {}
    updateCalibratedToggleUI();
    const sortSel = document.getElementById('sort-select');
    if (sortSel && Array.from(sortSel.options).some(o => o.value === 'calibrated_desc')) {
      sortSel.value = 'calibrated_desc';
    }
    if (typeof window.switchView === 'function') window.switchView('gallery');
    if (typeof window.renderGallery === 'function') window.renderGallery();
    if (typeof window.showToast === 'function') {
      const mName = getActiveCalibrationMethod(model) === 'subscore' ? '4대 영역 가중' : (getActiveCalibrationMethod(model) === 'bias' ? '단순 편향' : '선형 보정');
      window.showToast(`갤러리에 내 기준 보정 점수(${mName}) 정렬을 적용했습니다.`, { type: 'success', duration: 2800 });
    }
  }

  function _describeCorrelation(r) {
    if (r >= 0.8) return '매우 높은 일치';
    if (r >= 0.65) return '강한 일치';
    if (r >= 0.45) return '보통 일치';
    if (r >= 0.25) return '약한 일치';
    return '시각 차이 큼';
  }

  function _buildDiagnosisText(model, activeMethod) {
    const parts = [];
    const highBand = model.bands.find(b => b.key === 'high');
    const lowBand = model.bands.find(b => b.key === 'low');

    if (highBand && highBand.count >= 3 && highBand.bias <= -0.35 && lowBand && lowBand.count >= 3 && lowBand.bias >= 0.25) {
      parts.push(`AI는 8.5+ 고득점 구간에서 평균 +${Math.abs(highBand.bias).toFixed(2)}점 후하게, 6.5 미만에서는 ${Math.abs(lowBand.bias).toFixed(2)}점 박하게 매기는 경향이 있습니다.`);
    } else if (model.bias <= -0.2) {
      parts.push(`AI가 내 기준보다 평균 +${Math.abs(model.bias).toFixed(2)}점 후하게 채점하는 편입니다.`);
    } else if (model.bias >= 0.2) {
      parts.push(`AI가 내 기준보다 평균 ${model.bias.toFixed(2)}점 박하게 채점하는 편입니다.`);
    } else {
      parts.push(`전체 평균 기준 AI와 내 점수가 거의 일치합니다(편향 ${model.bias >= 0 ? '+' : ''}${model.bias.toFixed(2)}점).`);
    }

    const activeMae = activeMethod === 'subscore'
      ? model.subscoreMae
      : (activeMethod === 'bias' ? model.biasMae : model.linearMae);
    const activeLoo = activeMethod === 'subscore'
      ? model.looSubscoreMae
      : (activeMethod === 'bias' ? model.looBiasMae : model.looLinearMae);
    const improvePct = model.rawMae > 0.01 ? Math.round(((model.rawMae - activeMae) / model.rawMae) * 100) : 0;
    if (improvePct > 0) {
      parts.push(`보정 적용 시 평균 오차(MAE)가 ${model.rawMae.toFixed(2)} → ${activeMae.toFixed(2)}점(-${improvePct}%, 교차검증 ${activeLoo.toFixed(2)}점)으로 줄어듭니다.`);
    }

    if (model.axes && model.axes.length >= 2) {
      const top1 = model.axes[0];
      const top2 = model.axes[1];
      parts.push(`4대 영역 중 내 점수는 '${top1.label}'(r=${top1.corr.toFixed(2)})과 '${top2.label}'(r=${top2.corr.toFixed(2)})에 가장 민감합니다.`);
    }

    return parts.join(' ');
  }

  function _renderScatterSvg(model, activeMethod) {
    const W = 540;
    const H = 320;
    const padL = 44;
    const padR = 18;
    const padT = 16;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allVals = model.rated.flatMap(r => [r.ai, r.user]);
    const minDomain = Math.max(3.0, Math.floor((Math.min(...allVals) - 0.5) * 2) / 2);
    const maxDomain = 10.0;
    const span = Math.max(1.0, maxDomain - minDomain);

    const xOf = (v) => padL + ((v - minDomain) / span) * plotW;
    const yOf = (v) => padT + plotH - ((v - minDomain) / span) * plotH;

    // Grid lines every 1.0 point
    const ticks = [];
    for (let t = Math.ceil(minDomain); t <= 10; t += 1) ticks.push(t);

    const gridSvg = ticks.map(t => {
      const gx = xOf(t).toFixed(1);
      const gy = yOf(t).toFixed(1);
      return `
        <line x1="${gx}" y1="${padT}" x2="${gx}" y2="${padT + plotH}" stroke="var(--line)" stroke-width="1" />
        <line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="var(--line)" stroke-width="1" />
        <text x="${gx}" y="${padT + plotH + 16}" text-anchor="middle" font-size="10" fill="var(--muted)">${t.toFixed(0)}</text>
        <text x="${padL - 8}" y="${Number(gy) + 3}" text-anchor="end" font-size="10" fill="var(--muted)">${t.toFixed(0)}</text>
      `;
    }).join('');

    // ±0.5 agreement band around y = x
    const bandPts = [
      [xOf(minDomain), yOf(Math.min(maxDomain, minDomain + 0.5))],
      [xOf(Math.max(minDomain, maxDomain - 0.5)), yOf(maxDomain)],
      [xOf(maxDomain), yOf(maxDomain)],
      [xOf(maxDomain), yOf(Math.max(minDomain, maxDomain - 0.5))],
      [xOf(Math.min(maxDomain, minDomain + 0.5)), yOf(minDomain)],
      [xOf(minDomain), yOf(minDomain)],
    ].map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

    // Regression line (linear or bias)
    const regY = (x) => {
      const y = activeMethod === 'bias'
        ? (x + model.bias)
        : (model.linear.slope * x + model.linear.intercept);
      return Math.max(minDomain, Math.min(maxDomain, y));
    };
    const rx1 = xOf(minDomain).toFixed(1);
    const ry1 = yOf(regY(minDomain)).toFixed(1);
    const rx2 = xOf(maxDomain).toFixed(1);
    const ry2 = yOf(regY(maxDomain)).toFixed(1);

    // Group identical (ai, user) coordinates so overlapping photos are never hidden
    const groupMap = new Map();
    for (const r of model.rated) {
      const key = `${r.ai.toFixed(1)}|${r.user.toFixed(1)}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          key,
          ai: r.ai,
          user: r.user,
          gap: r.gap,
          cx: xOf(r.ai),
          cy: yOf(r.user),
          items: [],
        });
      }
      groupMap.get(key).items.push({
        id: r.id,
        filename: r.filename,
        ai: r.ai,
        user: r.user,
        gap: r.gap,
        pred: predictCalibratedScore(r.item, model, activeMethod),
      });
    }
    const scatterGroups = Array.from(groupMap.values());
    window._calScatterState = {
      W,
      H,
      groups: scatterGroups,
      activeKey: null,
      pinnedKey: null,
    };

    const dotsSvg = scatterGroups.map(g => {
      const cx = g.cx.toFixed(1);
      const cy = g.cy.toFixed(1);
      const fill = g.gap <= -0.6 ? 'var(--neg)' : (g.gap >= 0.6 ? 'var(--pos)' : 'var(--chart-ai)');
      const isMulti = g.items.length > 1;
      const radius = isMulti ? '6.2' : '5';
      return `
        <g class="cal-scatter-dot-group" data-group-key="${_esc(g.key)}" style="pointer-events:none;">
          <circle class="cal-scatter-dot"
            cx="${cx}" cy="${cy}" r="${radius}"
            fill="${fill}" fill-opacity="${isMulti ? '0.92' : '0.82'}"
            stroke="var(--paper)" stroke-width="${isMulti ? '1.8' : '1.2'}"
          />
          ${isMulti ? `<text x="${cx}" y="${(g.cy + 3).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="var(--paper)">${g.items.length}</text>` : ''}
        </g>
      `;
    }).join('');

    return `
      <div class="cal-scatter-wrap" id="cal-scatter-wrap">
        <svg id="cal-scatter-svg" viewBox="0 0 ${W} ${H}" class="cal-scatter-svg" role="img" aria-label="AI 점수 대 내 점수 산점도"
             onmousemove="onCalibrationScatterMove(event)"
             onmouseleave="onCalibrationScatterLeave()"
             onclick="onCalibrationScatterClick(event)">
          <rect x="0" y="0" width="${W}" height="${H}" fill="transparent" />
          ${gridSvg}
          <polygon points="${bandPts}" fill="var(--accent-soft)" style="pointer-events:none;" />
          <line x1="${xOf(minDomain).toFixed(1)}" y1="${yOf(minDomain).toFixed(1)}" x2="${xOf(maxDomain).toFixed(1)}" y2="${yOf(maxDomain).toFixed(1)}" stroke="var(--subtle)" stroke-width="1.2" stroke-dasharray="4 4" style="pointer-events:none;" />
          <line x1="${rx1}" y1="${ry1}" x2="${rx2}" y2="${ry2}" stroke="var(--chart-user)" stroke-width="2" style="pointer-events:none;" />
          ${dotsSvg}
          <circle id="cal-scatter-active-ring" cx="-100" cy="-100" r="9.5" fill="none" stroke="var(--ink)" stroke-width="2" style="display:none;pointer-events:none;" />
          <text x="${padL + plotW / 2}" y="${H - 4}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--muted)" style="pointer-events:none;">AI 점수</text>
          <text x="12" y="${padT + plotH / 2}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--muted)" transform="rotate(-90 12 ${padT + plotH / 2})" style="pointer-events:none;">내 점수</text>
        </svg>
        <div id="cal-scatter-tooltip" class="cal-scatter-tooltip" style="display:none;" onmouseenter="window._calTipHover=true" onmouseleave="window._calTipHover=false"></div>
      </div>
    `;
  }

  function _findNearestScatterGroup(event) {
    const state = window._calScatterState;
    const svg = document.getElementById('cal-scatter-svg');
    if (!state || !svg || !state.groups.length) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const svgX = ((event.clientX - rect.left) / rect.width) * state.W;
    const svgY = ((event.clientY - rect.top) / rect.height) * state.H;
    const maxDist = 22; // generous snap radius in viewBox units
    let best = null;
    let bestDistSq = maxDist * maxDist;

    for (const g of state.groups) {
      const dx = g.cx - svgX;
      const dy = g.cy - svgY;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = g;
      }
    }
    return best;
  }

  function _renderScatterTooltipForGroup(group, isPinned = false) {
    const wrap = document.getElementById('cal-scatter-wrap');
    const svg = document.getElementById('cal-scatter-svg');
    const tip = document.getElementById('cal-scatter-tooltip');
    const ring = document.getElementById('cal-scatter-active-ring');
    const state = window._calScatterState;
    if (!wrap || !svg || !tip || !state || !group) return;

    if (ring) {
      ring.setAttribute('cx', group.cx.toFixed(1));
      ring.setAttribute('cy', group.cy.toFixed(1));
      ring.style.display = '';
    }

    const gap = group.gap;
    const gapStr = (gap > 0 ? '+' : '') + gap.toFixed(1);
    const gapColor = gap <= -0.6 ? 'var(--neg)' : (gap >= 0.6 ? 'var(--pos)' : 'var(--muted)');

    if (group.items.length === 1) {
      const it = group.items[0];
      tip.classList.remove('is-interactive');
      tip.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;">
          <img src="/api/image/${it.id}" alt="" style="width:42px;height:42px;object-fit:cover;border-radius:4px;background:#0f172a;flex-shrink:0;">
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:0.76rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px;">${_esc(it.filename)}</div>
            <div style="font-size:0.73rem;margin-top:2px;">AI <b>${it.ai.toFixed(1)}</b> · 내 점수 <b>${it.user.toFixed(1)}</b> <span style="color:${gapColor};font-weight:700;">(${gapStr})</span></div>
            <div style="font-size:0.71rem;color:var(--muted);">보정 예측 ${it.pred.toFixed(1)}점 · 클릭하여 열기</div>
          </div>
        </div>
      `;
    } else {
      tip.classList.toggle('is-interactive', Boolean(isPinned));
      const rowsHtml = group.items.map(it => `
        <button type="button" class="cal-tip-item-btn" onclick="event.stopPropagation(); hideCalibrationDotTooltip(true); openDetailModal(${it.id})">
          <img src="/api/image/${it.id}" alt="" style="width:32px;height:32px;object-fit:cover;border-radius:3px;background:#0f172a;flex-shrink:0;">
          <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;font-weight:600;">${_esc(it.filename)}</span>
          <span style="font-size:0.69rem;color:var(--muted);flex-shrink:0;">예상 ${it.pred.toFixed(1)}</span>
        </button>
      `).join('');
      tip.innerHTML = `
        <div style="font-size:0.72rem;font-weight:800;margin-bottom:5px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>동일 좌표 ${group.items.length}장 · AI ${group.ai.toFixed(1)} / 내 ${group.user.toFixed(1)} <span style="color:${gapColor};">(${gapStr})</span></span>
          ${isPinned ? '<button type="button" style="border:none;background:transparent;color:var(--muted);cursor:pointer;font-size:0.82rem;padding:0 2px;" onclick="event.stopPropagation(); hideCalibrationDotTooltip(true)">×</button>' : ''}
        </div>
        <div class="cal-tip-list">${rowsHtml}</div>
        ${!isPinned ? '<div style="font-size:0.69rem;color:var(--muted);margin-top:4px;">점을 클릭하면 목록이 고정되어 사진을 선택할 수 있습니다</div>' : ''}
      `;
    }

    const svgRect = svg.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const dotPxX = (svgRect.left - wrapRect.left) + (group.cx / state.W) * svgRect.width;
    const dotPxY = (svgRect.top - wrapRect.top) + (group.cy / state.H) * svgRect.height;

    tip.style.display = 'block';
    const tipW = tip.offsetWidth || 235;
    const tipH = tip.offsetHeight || 72;

    let left = dotPxX + 14;
    if (left + tipW > wrapRect.width - 6) {
      left = dotPxX - tipW - 14;
    }
    left = Math.max(6, Math.min(left, Math.max(6, wrapRect.width - tipW - 6)));

    let top = dotPxY - tipH - 12;
    if (top < 6) {
      top = dotPxY + 14;
    }
    top = Math.max(6, Math.min(top, Math.max(6, wrapRect.height - tipH - 6)));

    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function onCalibrationScatterMove(event) {
    const state = window._calScatterState;
    const svg = document.getElementById('cal-scatter-svg');
    if (!state || !svg) return;
    if (state.pinnedKey) return;

    const nearest = _findNearestScatterGroup(event);
    if (!nearest) {
      svg.style.cursor = 'default';
      if (state.activeKey !== null) {
        state.activeKey = null;
        hideCalibrationDotTooltip();
      }
      return;
    }
    svg.style.cursor = 'pointer';
    if (state.activeKey !== nearest.key) {
      state.activeKey = nearest.key;
      _renderScatterTooltipForGroup(nearest, false);
    }
  }

  function onCalibrationScatterLeave() {
    const state = window._calScatterState;
    if (state && state.pinnedKey) return;
    if (window._calTipHover) return;
    hideCalibrationDotTooltip();
  }

  function onCalibrationScatterClick(event) {
    const state = window._calScatterState;
    if (!state) return;
    const nearest = _findNearestScatterGroup(event);
    if (!nearest) {
      if (state.pinnedKey) hideCalibrationDotTooltip(true);
      return;
    }
    if (nearest.items.length === 1) {
      hideCalibrationDotTooltip(true);
      if (typeof window.openDetailModal === 'function') {
        window.openDetailModal(nearest.items[0].id);
      }
      return;
    }
    // Pin multi-photo tooltip so user can click any overlapped photo
    state.pinnedKey = nearest.key;
    state.activeKey = nearest.key;
    _renderScatterTooltipForGroup(nearest, true);
  }

  function showCalibrationDotTooltip(event, el) {
    // Backward-compatible wrapper
    onCalibrationScatterMove(event);
  }

  function hideCalibrationDotTooltip(force = false) {
    const state = window._calScatterState;
    if (state) {
      if (!force && state.pinnedKey) return;
      state.activeKey = null;
      if (force) state.pinnedKey = null;
    }
    const tip = document.getElementById('cal-scatter-tooltip');
    if (tip) {
      tip.style.display = 'none';
      tip.classList.remove('is-interactive');
    }
    const ring = document.getElementById('cal-scatter-active-ring');
    if (ring) ring.style.display = 'none';
  }

  function renderCalibrationInsightsContent(dataList) {
    const model = computeCalibrationModel(dataList);

    if (!model.ready) {
      return `
        <div class="cal-empty-card">
          <div style="font-size:1.05rem;font-weight:800;color:var(--navy);margin-bottom:8px;">
            내 점수 보정 모델 학습에 표본이 더 필요합니다 (${model.n} / 3장)
          </div>
          <p style="font-size:0.84rem;color:var(--muted);margin:0 0 16px;line-height:1.55;">
            최소 3장(권장 10장 이상)의 사진에 직접 점수를 매기면, AI 점수와의 편향·구간별 왜곡·4대 영역 취향 민감도를 계산해
            미채점 사진 전체의 <b>내 기준 예상 점수</b>를 산출할 수 있습니다.
          </p>
          <button type="button" class="upload-btn" onclick="openBlindRatingModal()" style="padding:8px 18px;font-size:0.84rem;">
            🎯 블라인드 채점으로 내 점수 쌓기
          </button>
        </div>
      `;
    }

    const activeMethod = getActiveCalibrationMethod(model);
    const activeMae = activeMethod === 'subscore'
      ? model.subscoreMae
      : (activeMethod === 'bias' ? model.biasMae : model.linearMae);
    const activeLoo = activeMethod === 'subscore'
      ? model.looSubscoreMae
      : (activeMethod === 'bias' ? model.looBiasMae : model.looLinearMae);
    const maeDropPct = model.rawMae > 0.01 ? Math.round(((model.rawMae - activeMae) / model.rawMae) * 100) : 0;
    const biasSign = model.bias > 0 ? '+' : '';
    const _fmtTerm = (coef, label) => `${coef >= 0 ? '+' : '−'} ${Math.abs(coef).toFixed(2)}·${label}`;
    const formulaText = activeMethod === 'bias'
      ? `예상 = AI ${model.bias >= 0 ? '+' : '−'} ${Math.abs(model.bias).toFixed(2)}`
      : (activeMethod === 'subscore' && model.beta4
        ? `예상 = ${model.beta4[0].toFixed(2)} ${_fmtTerm(model.beta4[1], '구도')} ${_fmtTerm(model.beta4[2], '조명')} ${_fmtTerm(model.beta4[3], '색감')} ${_fmtTerm(model.beta4[4], '기술')}`
        : `예상 = ${model.linear.slope.toFixed(2)} × AI ${model.linear.intercept >= 0 ? '+' : '−'} ${Math.abs(model.linear.intercept).toFixed(2)}`);

    const diagnosis = _buildDiagnosisText(model, activeMethod);

    // Band bias bars
    const maxBandBias = Math.max(0.8, ...model.bands.map(b => b.bias !== null ? Math.abs(b.bias) : 0));
    const bandsHtml = model.bands.map(b => {
      if (!b.count) {
        return `
          <div class="cal-band-row">
            <span class="cal-band-label">${b.label}</span>
            <span class="cal-band-empty">표본 없음</span>
          </div>
        `;
      }
      const pct = Math.min(100, Math.round((Math.abs(b.bias) / maxBandBias) * 100));
      const isOver = b.bias < -0.15;
      const isUnder = b.bias > 0.15;
      const cls = isOver ? 'is-neg' : (isUnder ? 'is-pos' : 'is-neutral');
      const bStr = (b.bias > 0 ? '+' : '') + b.bias.toFixed(2);
      const hint = isOver ? 'AI 후함' : (isUnder ? 'AI 박함' : '일치');
      return `
        <div class="cal-band-row">
          <div class="cal-band-head">
            <span class="cal-band-label">${b.label} <small>(${b.count}장)</small></span>
            <span class="cal-band-nums">AI ${b.avgAi.toFixed(2)} → 내 ${b.avgUser.toFixed(2)} <strong class="cal-delta ${cls}">${bStr} · ${hint}</strong></span>
          </div>
          <div class="cal-bar-track">
            <div class="cal-bar-fill ${cls}" style="width:${Math.max(6, pct)}%;"></div>
          </div>
        </div>
      `;
    }).join('');

    // 4-axis sensitivity
    const axesHtml = model.axes.map((ax, idx) => {
      const pct = Math.max(6, Math.min(100, Math.round(Math.max(0, ax.corr) * 100)));
      const coefText = ax.coef !== null ? ` · 회귀가중 ${ax.coef >= 0 ? '+' : ''}${ax.coef.toFixed(2)}` : '';
      return `
        <div class="cal-band-row">
          <div class="cal-band-head">
            <span class="cal-band-label">${idx === 0 ? '★ ' : ''}${ax.label} <small>${ax.desc}</small></span>
            <span class="cal-band-nums"><strong>r = ${ax.corr.toFixed(2)}</strong><small>${coefText}</small></span>
          </div>
          <div class="cal-bar-track">
            <div class="cal-bar-fill ${idx === 0 ? 'is-accent' : 'is-neutral'}" style="width:${pct}%;"></div>
          </div>
        </div>
      `;
    }).join('');

    // Discrepancy anchor cards
    const anchorItems = calibrationAnchorTab === 'underrated' ? model.underrated : model.overrated;
    const anchorsHtml = anchorItems.length ? anchorItems.map(r => {
      const gStr = (r.gap > 0 ? '+' : '') + r.gap.toFixed(1);
      const cls = r.gap < 0 ? 'is-neg' : 'is-pos';
      return `
        <button type="button" class="cal-photo-card" onclick="openDetailModal(${r.id})">
          <img src="/api/image/${r.id}" alt="${_esc(r.filename)}" loading="lazy">
          <div class="cal-photo-body">
            <div class="cal-photo-name" title="${_esc(r.filename)}">${_esc(r.filename)}</div>
            <div class="cal-photo-scores">
              <span>AI <b>${r.ai.toFixed(1)}</b></span>
              <span>→ 내 <b>${r.user.toFixed(1)}</b></span>
              <span class="cal-delta ${cls}">${gStr}</span>
            </div>
          </div>
        </button>
      `;
    }).join('') : `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:0.82rem;">해당 방향의 큰 시각 차이 사진(±0.3점 이상)이 없습니다.</div>`;

    // Unrated actionable cards
    const unratedItems = calibrationUnratedTab === 'priority' ? model.priorityToRate : model.unratedTop;
    const unratedHtml = model.unratedCount === 0
      ? `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:0.82rem;">현재 범위의 모든 사진(${model.total}장)에 내 점수가 입력되어 있습니다!</div>`
      : unratedItems.map(u => {
        const dStr = (u.delta > 0 ? '+' : '') + u.delta.toFixed(1);
        const cls = u.delta > 0.15 ? 'is-pos' : (u.delta < -0.15 ? 'is-neg' : 'is-neutral');
        return `
          <button type="button" class="cal-photo-card" onclick="openDetailModal(${u.item.id})">
            <img src="/api/image/${u.item.id}" alt="${_esc(u.item.filename)}" loading="lazy">
            <div class="cal-photo-body">
              <div class="cal-photo-name" title="${_esc(u.item.filename)}">${_esc(u.item.filename)}</div>
              <div class="cal-photo-scores">
                <span>예상 <b>${u.predActive.toFixed(1)}</b></span>
                <span style="color:var(--muted);">AI ${u.ai.toFixed(1)}</span>
                <span class="cal-delta ${cls}">${dStr}</span>
              </div>
              ${calibrationUnratedTab === 'priority' ? `<div class="cal-photo-reason">${_esc(u.priorityReason)}</div>` : ''}
            </div>
          </button>
        `;
      }).join('');

    return `
      <div class="cal-root" id="calibration-insights-root">
        <!-- Control Bar -->
        <div class="cal-topbar">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="font-size:0.78rem;font-weight:700;color:var(--muted);">보정 모델:</span>
            <div class="ed-seg-group" role="group" aria-label="보정 모델 선택">
              <button type="button" class="toggle-logic-btn ${activeMethod === 'linear' ? 'active' : ''}" onclick="setCalibrationMethod('linear')" ${model.tier === 'basic' ? 'disabled title="8장 이상 채점 시 활성화"' : ''}>
                선형 보정${model.recommendedMethod === 'linear' ? ' · 추천' : ''}
              </button>
              <button type="button" class="toggle-logic-btn ${activeMethod === 'subscore' ? 'active' : ''}" onclick="setCalibrationMethod('subscore')" ${!model.beta4 ? 'disabled title="8장 이상 채점 시 활성화"' : ''}>
                4대 영역 가중${model.recommendedMethod === 'subscore' ? ' · 추천' : ''}
              </button>
              <button type="button" class="toggle-logic-btn ${activeMethod === 'bias' ? 'active' : ''}" onclick="setCalibrationMethod('bias')">
                단순 편향
              </button>
            </div>
            <span class="cal-formula-pill" title="현재 선택된 개인화 보정 수식">${_esc(formulaText)}</span>
          </div>

          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="filter-btn slim-btn" onclick="openBlindRatingModal()">🎯 블라인드 채점 이어하기</button>
            <button type="button" class="upload-btn" style="padding:5px 12px;font-size:0.78rem;" onclick="applyCalibrationToGallery()">갤러리에 보정 점수 적용 →</button>
          </div>
        </div>

        <!-- Diagnosis Summary Banner -->
        <div class="cal-diagnosis-box">
          <strong>내 취향 진단:</strong> ${_esc(diagnosis)}
        </div>

        <!-- KPI Strip -->
        <div class="cal-kpi-grid">
          <div class="cal-kpi-card">
            <div class="cal-kpi-label">채점 표본</div>
            <div class="cal-kpi-val">${model.n} <small>/ ${model.total}장 (${model.coveragePct}%)</small></div>
            <div class="cal-kpi-sub">미채점 ${model.unratedCount}장에 예상 점수 산출 중</div>
          </div>
          <div class="cal-kpi-card">
            <div class="cal-kpi-label">AI ↔ 내 점수 일치도 (r)</div>
            <div class="cal-kpi-val">${model.pearsonR.toFixed(2)}</div>
            <div class="cal-kpi-sub">${_describeCorrelation(model.pearsonR)} · ±0.5점 이내 ${model.within05Pct}%</div>
          </div>
          <div class="cal-kpi-card">
            <div class="cal-kpi-label">평균 편향 (내 − AI)</div>
            <div class="cal-kpi-val ${model.bias <= -0.2 ? 'is-neg' : (model.bias >= 0.2 ? 'is-pos' : '')}">${biasSign}${model.bias.toFixed(2)}</div>
            <div class="cal-kpi-sub">AI 평균 ${model.meanAi.toFixed(2)} vs 내 평균 ${model.meanUser.toFixed(2)}</div>
          </div>
          <div class="cal-kpi-card">
            <div class="cal-kpi-label">보정 후 평균 오차 (MAE)</div>
            <div class="cal-kpi-val is-pos">${activeMae.toFixed(2)} <small>${maeDropPct > 0 ? `(-${maeDropPct}%)` : ''}</small></div>
            <div class="cal-kpi-sub">원본 ${model.rawMae.toFixed(2)} · 교차검증(LOO) ${activeLoo.toFixed(2)}</div>
          </div>
        </div>

        <!-- Main Grid: Scatter + Band/Axes -->
        <div class="cal-main-grid">
          <section class="cal-panel">
            <div class="cal-panel-head">
              <h3>AI 점수 vs 내 점수 산점도</h3>
              <div class="cal-legend">
                <span><i style="background:var(--neg);"></i>AI 과대</span>
                <span><i style="background:var(--chart-ai);"></i>일치</span>
                <span><i style="background:var(--pos);"></i>숨은 보석</span>
                <span><i class="is-line" style="background:var(--chart-user);"></i>내 보정선</span>
              </div>
            </div>
            ${_renderScatterSvg(model, activeMethod)}
            <div style="font-size:0.74rem;color:var(--muted);margin-top:6px;">
              점선(y=x) 아래는 AI가 나보다 후하게 본 사진, 위는 내가 더 높게 본 사진입니다. 점을 클릭하면 상세 창이 열립니다.
            </div>
          </section>

          <div style="display:flex;flex-direction:column;gap:14px;">
            <section class="cal-panel">
              <div class="cal-panel-head">
                <h3>점수 구간별 AI 편향</h3>
                <span style="font-size:0.74rem;color:var(--muted);">내 점수 − AI 점수</span>
              </div>
              <div class="cal-bands-list">${bandsHtml}</div>
            </section>

            <section class="cal-panel">
              <div class="cal-panel-head">
                <h3>4대 영역 내 취향 민감도</h3>
                <span style="font-size:0.74rem;color:var(--muted);">내 점수와의 상관계수</span>
              </div>
              <div class="cal-bands-list">${axesHtml}</div>
            </section>
          </div>
        </div>

        <!-- Discrepancy Anchors -->
        <section class="cal-panel" style="margin-top:16px;">
          <div class="cal-panel-head">
            <div>
              <h3>AI와 내 시각이 가장 크게 갈린 사진 (앵커 컷)</h3>
              <span style="font-size:0.75rem;color:var(--muted);">내 심미안과 AI 기준의 경계를 확인하는 대표 표본입니다.</span>
            </div>
            <div class="ed-seg-group">
              <button type="button" class="toggle-logic-btn ${calibrationAnchorTab === 'overrated' ? 'active' : ''}" onclick="setCalibrationAnchorTab('overrated')">AI 과대평가 (${model.overrated.length})</button>
              <button type="button" class="toggle-logic-btn ${calibrationAnchorTab === 'underrated' ? 'active' : ''}" onclick="setCalibrationAnchorTab('underrated')">내가 더 호평 (${model.underrated.length})</button>
            </div>
          </div>
          <div class="cal-photo-grid">${anchorsHtml}</div>
        </section>

        <!-- Unrated Predictions -->
        <section class="cal-panel" style="margin-top:16px;">
          <div class="cal-panel-head">
            <div>
              <h3>미채점 사진 실전 선별 (${model.unratedCount}장 대상)</h3>
              <span style="font-size:0.75rem;color:var(--muted);">클릭하여 바로 내 점수를 매기면 보정 모델이 즉시 재학습됩니다.</span>
            </div>
            <div class="ed-seg-group">
              <button type="button" class="toggle-logic-btn ${calibrationUnratedTab === 'top' ? 'active' : ''}" onclick="setCalibrationUnratedTab('top')">🏆 내 기준 예상 A컷</button>
              <button type="button" class="toggle-logic-btn ${calibrationUnratedTab === 'priority' ? 'active' : ''}" onclick="setCalibrationUnratedTab('priority')">🎯 우선 채점 추천</button>
            </div>
          </div>
          <div class="cal-photo-grid">${unratedHtml}</div>
        </section>
      </div>
    `;
  }

  window.computeCalibrationModel = computeCalibrationModel;
  window.predictCalibratedScore = predictCalibratedScore;
  window.getCachedCalibrationModel = getCachedCalibrationModel;
  window.getCalibratedInfoForItem = getCalibratedInfoForItem;
  window.renderCalibrationInsightsContent = renderCalibrationInsightsContent;
  window.setCalibrationMethod = setCalibrationMethod;
  window.setCalibrationAnchorTab = setCalibrationAnchorTab;
  window.setCalibrationUnratedTab = setCalibrationUnratedTab;
  window.toggleCalibratedGalleryDisplay = toggleCalibratedGalleryDisplay;
  window.updateCalibratedToggleUI = updateCalibratedToggleUI;
  window.applyCalibrationToGallery = applyCalibrationToGallery;
  window.showCalibrationDotTooltip = showCalibrationDotTooltip;
  window.hideCalibrationDotTooltip = hideCalibrationDotTooltip;
  window.onCalibrationScatterMove = onCalibrationScatterMove;
  window.onCalibrationScatterLeave = onCalibrationScatterLeave;
  window.onCalibrationScatterClick = onCalibrationScatterClick;
  window.isCalibratedGalleryDisplayOn = () => showCalibratedInGallery;
})();
