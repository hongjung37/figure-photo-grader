// --- Evaluation History Module (static/js/analysis_history.js) ---
// Shows the evaluations that re-analysis replaced, inside the detail modal.

const HISTORY_SUB_SCORES = [
  ['composition_score', '구도'],
  ['lighting_score', '조명'],
  ['color_score', '색감'],
  ['technique_score', '기술']
];

function _escapeHistoryHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _formatHistoryTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function _formatHistoryScore(value) {
  return (typeof value === 'number' && Number.isFinite(value)) ? value.toFixed(1) : '-';
}

// Change from the evaluation that came before (the next older row).
function _historyDeltaHtml(score, olderScore) {
  if (typeof score !== 'number' || typeof olderScore !== 'number') return '';
  const diff = +(score - olderScore).toFixed(1);
  if (diff === 0) return '<span class="ed-history-delta is-flat">±0.0</span>';
  const cls = diff > 0 ? 'is-up' : 'is-down';
  return `<span class="ed-history-delta ${cls}">${diff > 0 ? '+' : ''}${diff.toFixed(1)}</span>`;
}

function renderAnalysisHistorySection(item) {
  const count = Number(item && item.history_count) || 0;
  if (!item || count <= 0) return '';
  return `
    <details class="ed-history" ontoggle="onAnalysisHistoryToggle(this, ${Number(item.id)})">
      <summary>평가 이력 <span class="ed-history-count">이전 평가 ${count}건</span></summary>
      <div class="ed-history-body">불러오는 중…</div>
    </details>
  `;
}

// `item` is the current evaluation: the server's copy, or a gallery record as a fallback.
function buildAnalysisHistoryRows(item, history) {
  const fmtModel = (m) => (window.ModelSettings && m) ? window.ModelSettings.formatBadge(m) : (m || '-');
  const current = {
    isCurrent: true,
    model: item.model,
    prompt_version: item.prompt_version,
    evaluated_at: item.evaluated_at || item.created_at,
    final_score: item.final_score,
    composition_score: item.composition_score,
    lighting_score: item.lighting_score,
    color_score: item.color_score,
    technique_score: item.technique_score,
    final_reason: item.final_reason
  };
  const entries = [current].concat(Array.isArray(history) ? history : []);

  return entries.map((entry, idx) => {
    const older = entries[idx + 1];
    const subCells = HISTORY_SUB_SCORES
      .map(([key]) => `<td class="ed-history-num">${_formatHistoryScore(entry[key])}</td>`)
      .join('');
    const promptLabel = entry.prompt_version ? ` · ${_escapeHistoryHtml(entry.prompt_version)}` : '';
    return `
      <tr class="${entry.isCurrent ? 'is-current' : ''}" title="${_escapeHistoryHtml(entry.final_reason || '')}">
        <td>
          ${_escapeHistoryHtml(_formatHistoryTime(entry.evaluated_at))}
          ${entry.isCurrent ? '<span class="ed-history-tag">현재</span>' : ''}
        </td>
        <td>${_escapeHistoryHtml(fmtModel(entry.model))}${promptLabel}</td>
        <td class="ed-history-num ed-history-final">
          ${_formatHistoryScore(entry.final_score)}
          ${older ? _historyDeltaHtml(entry.final_score, older.final_score) : ''}
        </td>
        ${subCells}
      </tr>
    `;
  }).join('');
}

async function onAnalysisHistoryToggle(detailsEl, id) {
  if (!detailsEl || !detailsEl.open || detailsEl.dataset.loaded === '1') return;
  const bodyEl = detailsEl.querySelector('.ed-history-body');
  if (!bodyEl) return;
  const dataList = (typeof allData !== 'undefined' ? allData : (window.allData || []));

  try {
    const res = await API.fetchAnalysisHistory(id);
    const history = (res && Array.isArray(res.history)) ? res.history : [];
    // The page may have loaded before a re-analysis made elsewhere, so prefer the server's copy.
    const current = (res && res.current) || dataList.find(d => d.id === id);
    if (!current) throw new Error('레코드를 찾을 수 없습니다.');
    const countEl = detailsEl.querySelector('.ed-history-count');
    if (countEl) countEl.textContent = `이전 평가 ${history.length}건`;
    const headCells = HISTORY_SUB_SCORES.map(([, label]) => `<th class="ed-history-num">${label}</th>`).join('');
    bodyEl.innerHTML = `
      <div class="ed-history-scroll">
        <table class="ed-history-table">
          <thead>
            <tr><th>평가 시각</th><th>모델 · 프롬프트</th><th class="ed-history-num">종합</th>${headCells}</tr>
          </thead>
          <tbody>${buildAnalysisHistoryRows(current, history)}</tbody>
        </table>
      </div>
      <div class="ed-history-note">종합 점수 옆 숫자는 바로 이전 평가 대비 변화입니다. 행에 마우스를 올리면 당시 종합 사유가 표시됩니다.</div>
    `;
    detailsEl.dataset.loaded = '1';
  } catch (err) {
    bodyEl.textContent = `평가 이력을 불러오지 못했습니다: ${err && err.message ? err.message : err}`;
  }
}

window.renderAnalysisHistorySection = renderAnalysisHistorySection;
window.buildAnalysisHistoryRows = buildAnalysisHistoryRows;
window.onAnalysisHistoryToggle = onAnalysisHistoryToggle;
