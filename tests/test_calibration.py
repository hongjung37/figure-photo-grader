from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


class TestPersonalCalibration(unittest.TestCase):
    def test_calibration_engine_math_and_rendering_via_node(self) -> None:
        cal_js = (PROJECT_ROOT / "static" / "js" / "calibration.js").read_text(encoding="utf-8")
        harness = r"""
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');
const sandbox = {
  window: {},
  localStorage: { getItem: () => null, setItem: () => {} },
  document: { getElementById: () => null },
  console,
};
sandbox.window = sandbox;
vm.runInNewContext(code, sandbox);

// 1. Insufficient sample (< 3)
const smallModel = sandbox.computeCalibrationModel([
  { id: 1, filename: 'a.jpg', final_score: 8.0, user_score: 7.5, is_excluded: false },
  { id: 2, filename: 'b.jpg', final_score: 7.0, user_score: 7.0, is_excluded: false },
]);
if (smallModel.ready !== false || smallModel.tier !== 'insufficient') {
  throw new Error('Expected insufficient tier for n=2');
}
const emptyHtml = sandbox.renderCalibrationInsightsContent([
  { id: 1, filename: 'a.jpg', final_score: 8.0, user_score: 7.5, is_excluded: false },
]);
if (!emptyHtml.includes('표본이 더 필요합니다')) {
  throw new Error('Expected empty state card');
}

// 2. Full synthetic dataset: y = 0.5 * x + 3.5 + slight noise
const dataset = [];
const aiVals = [5.5, 6.0, 6.4, 6.8, 7.2, 7.6, 8.0, 8.4, 8.8, 9.2, 9.4, 7.0];
aiVals.forEach((ai, i) => {
  const user = Math.round((0.5 * ai + 3.5 + (i % 2 === 0 ? 0.1 : -0.1)) * 10) / 10;
  dataset.push({
    id: i + 1,
    filename: `p_${i + 1}.jpg`,
    final_score: ai,
    composition_score: ai,
    lighting_score: ai - 0.1,
    color_score: ai + 0.1,
    technique_score: ai + (i % 2 === 0 ? 0.2 : -0.2),
    user_score: user,
    is_excluded: false,
  });
});
// Add excluded record (must be ignored) and 2 unrated records
dataset.push({ id: 99, filename: 'excl.jpg', final_score: 9.5, user_score: 1.0, is_excluded: true });
dataset.push({ id: 100, filename: 'unrated_hi.jpg', final_score: 9.0, composition_score: 9.0, lighting_score: 9.0, color_score: 9.0, technique_score: 9.2, user_score: null, is_excluded: false });
dataset.push({ id: 101, filename: 'unrated_lo.jpg', final_score: 5.8, composition_score: 5.8, lighting_score: 5.8, color_score: 5.8, technique_score: 6.0, user_score: null, is_excluded: false });

const m = sandbox.computeCalibrationModel(dataset);
if (!m.ready || m.tier !== 'full') throw new Error('Expected full model');
if (m.n !== 12) throw new Error(`Expected n=12 (excluded ignored), got ${m.n}`);
if (m.unratedCount !== 2) throw new Error(`Expected unratedCount=2, got ${m.unratedCount}`);
if (!(m.linearMae < m.rawMae)) throw new Error(`Expected linearMae (${m.linearMae}) < rawMae (${m.rawMae})`);
if (!Array.isArray(m.beta4) || m.beta4.length !== 5) throw new Error('Expected 5-element Ridge beta4');

const predHi = sandbox.predictCalibratedScore(dataset[13], m, 'linear');
const predLo = sandbox.predictCalibratedScore(dataset[14], m, 'linear');
if (!(predHi > 7.5 && predHi < 8.5)) throw new Error(`Unexpected predHi=${predHi}`);
if (!(predLo > 6.0 && predLo < 6.8)) throw new Error(`Unexpected predLo=${predLo}`);

const html = sandbox.renderCalibrationInsightsContent(dataset);
if (!html.includes('AI 점수 vs 내 점수 산점도') || !html.includes('점수 구간별 AI 편향') || !html.includes('4대 영역 내 취향 민감도')) {
  throw new Error('Rendered calibration HTML missing expected sections');
}
console.log(JSON.stringify({ ok: true, n: m.n, rawMae: Number(m.rawMae.toFixed(3)), linearMae: Number(m.linearMae.toFixed(3)), predHi, predLo }));
"""
        proc = subprocess.run(
            ["node", "-e", harness, str(PROJECT_ROOT / "static" / "js" / "calibration.js")],
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=False,
        )
        self.assertEqual(proc.returncode, 0, f"Node test failed:\n{proc.stderr}\n{proc.stdout}")
        payload = json.loads(proc.stdout.strip().splitlines()[-1])
        self.assertTrue(payload["ok"])
        self.assertLess(payload["linearMae"], payload["rawMae"])

    def test_calibration_wiring_in_templates_and_scripts(self) -> None:
        index_html = (PROJECT_ROOT / "templates" / "index.html").read_text(encoding="utf-8")
        insights_js = (PROJECT_ROOT / "static" / "js" / "tag_insights.js").read_text(encoding="utf-8")
        dashboard_js = (PROJECT_ROOT / "static" / "dashboard.js").read_text(encoding="utf-8")
        detail_js = (PROJECT_ROOT / "static" / "js" / "detail_modal.js").read_text(encoding="utf-8")

        self.assertIn('/static/js/calibration.js', index_html)
        self.assertIn('value="calibrated_desc"', index_html)
        self.assertIn('id="btn-toggle-calibrated-display"', index_html)
        self.assertIn("setInsightsDimension('calibration')", insights_js)
        self.assertIn("sort === 'calibrated_desc'", dashboard_js)
        self.assertIn("getCalibratedInfoForItem", detail_js)


if __name__ == "__main__":
    unittest.main()
