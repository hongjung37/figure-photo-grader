import json
import socketserver
import sys
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path
from unittest.mock import MagicMock, patch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.db import (
    get_analysis_by_id,
    save_analysis,
    update_analysis,
    update_cross_check_opinion,
)
import io
from PIL import Image

from app.models.analysis import (
    AestheticTags,
    CrossCheckOpinion,
    OpenAICrossCheck,
    PhotoAnalysis,
)
from app.services.image_processor import PreparedPhoto
from app.web.handlers import DashboardRequestHandler


def _get_dummy_image_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (64, 64), color=(120, 160, 220))
    img.save(buf, format="JPEG")
    return buf.getvalue()


def _make_dummy_photo() -> PreparedPhoto:
    img_bytes = _get_dummy_image_bytes()
    return PreparedPhoto(
        source_filename="test_figure.jpg",
        sha256="abc1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
        width=64,
        height=64,
        image_format="JPEG",
        safe_exif={"Model": "Alpha 7 IV"},
        upload_bytes=img_bytes,
        upload_mime_type="image/jpeg",
        thumbnail_bytes=img_bytes,
        dhash=123456789,
    )


def _make_dummy_analysis(score: float = 8.5) -> PhotoAnalysis:
    return PhotoAnalysis(
        figure_category="일반 피규어 촬영",
        focus_status="완벽 칼초점",
        focus_notes="얼굴과 눈동자에 핀이 완벽함",
        composition_score=8.5,
        composition_notes="삼분할 구도",
        lighting_score=8.0,
        lighting_notes="측면 부드러운 확산광",
        color_score=8.5,
        color_notes="자연스러운 피부톤",
        technique_score=9.0,
        technique_notes="낮은 노이즈와 선명한 핀",
        final_score=score,
        final_reason="우수한 조형 디테일",
        strengths=["선명한 디테일", "안정된 노출"],
        improvements=["배경 분리 강화"],
        aesthetic_tags=AestheticTags.empty().model_copy(
            update={"viewpoint": ["아이레벨"], "mood": ["화사함"]}
        ),
    )


class ReanalyzeFeatureTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "test_reanalyze.sqlite3"

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_repository_update_analysis_and_tags(self):
        photo = _make_dummy_photo()
        base_analysis = _make_dummy_analysis(score=7.5)
        record_id = save_analysis(self.db_path, photo, "gemini-2.5-flash-lite", base_analysis)

        # Verify initial state
        initial = get_analysis_by_id(self.db_path, record_id)
        self.assertIsNotNone(initial)
        self.assertEqual(initial["final_score"], 7.5)
        self.assertEqual(initial["model"], "gemini-2.5-flash-lite")
        self.assertIsNone(initial["cross_check_opinion"])

        # Update full analysis with new score and model
        updated_analysis = _make_dummy_analysis(score=9.2)
        updated_analysis.strengths = ["향상된 조명", "역동적 구도"]
        res = update_analysis(self.db_path, record_id, "gemini-3.0-flash", updated_analysis)

        self.assertIsNotNone(res)
        self.assertEqual(res["id"], record_id)
        self.assertEqual(res["final_score"], 9.2)
        self.assertEqual(res["model"], "gemini-3.0-flash")
        self.assertEqual(res["strengths"], ["향상된 조명", "역동적 구도"])

    def test_repository_update_cross_check_opinion_preserves_base(self):
        photo = _make_dummy_photo()
        base_analysis = _make_dummy_analysis(score=8.0)
        record_id = save_analysis(self.db_path, photo, "gemini-3.5-flash-lite", base_analysis)

        opinion = CrossCheckOpinion(
            model="gpt-6-luna",
            score=8.7,
            reason="Luna: 음영 묘사와 디테일이 돋보입니다.",
            strengths=["얼굴 데칼 정밀도"],
            improvements=["하단 베이스 그림자 완화"],
            composition_critique="중앙 집중형으로 시선 유도가 좋음",
            lighting_critique="입체감을 살리는 측면광",
        )

        res = update_cross_check_opinion(self.db_path, record_id, opinion)
        self.assertIsNotNone(res)
        self.assertEqual(res["final_score"], 8.0)  # Preserves base Gemini score
        self.assertEqual(res["model"], "gemini-3.5-flash-lite")
        self.assertIsNotNone(res["cross_check_opinion"])
        self.assertEqual(res["cross_check_opinion"]["model"], "gpt-6-luna")
        self.assertEqual(res["cross_check_opinion"]["score"], 8.7)
        self.assertEqual(res["cross_check_opinion"]["composition_critique"], "중앙 집중형으로 시선 유도가 좋음")

    def test_reanalysis_archives_previous_evaluation(self):
        import sqlite3
        from app.db import delete_analyses, get_all_analyses, get_analysis_history

        photo = _make_dummy_photo()
        record_id = save_analysis(
            self.db_path, photo, "gemini-2.5-flash-lite", _make_dummy_analysis(score=7.5),
            prompt_version="v5", prompt_hash="aaaa1111",
        )
        self.assertEqual(get_analysis_history(self.db_path, record_id), [])
        self.assertEqual(get_analysis_by_id(self.db_path, record_id)["history_count"], 0)
        first_evaluated_at = get_analysis_by_id(self.db_path, record_id)["created_at"]

        second = _make_dummy_analysis(score=8.1)
        second.lighting_score = 6.5
        update_analysis(self.db_path, record_id, "gemini-3.0-flash", second, prompt_version="v6", prompt_hash="bbbb2222")
        res = update_analysis(self.db_path, record_id, "gpt-6-luna", _make_dummy_analysis(score=9.2))

        # The live record holds the newest evaluation and reports two archived ones.
        self.assertEqual(res["final_score"], 9.2)
        self.assertEqual(res["history_count"], 2)
        listed = {it["id"]: it for it in get_all_analyses(self.db_path)}
        self.assertEqual(listed[record_id]["history_count"], 2)

        # History is newest first and keeps what each replaced evaluation said.
        history = get_analysis_history(self.db_path, record_id)
        self.assertEqual([h["final_score"] for h in history], [8.1, 7.5])
        self.assertEqual([h["model"] for h in history], ["gemini-3.0-flash", "gemini-2.5-flash-lite"])
        self.assertEqual([h["prompt_version"] for h in history], ["v6", "v5"])
        self.assertEqual(history[1]["prompt_hash"], "aaaa1111")
        self.assertEqual(history[1]["evaluated_at"], first_evaluated_at)
        self.assertEqual(history[0]["lighting_score"], 6.5)
        self.assertEqual(history[1]["lighting_score"], 8.0)
        self.assertEqual(history[1]["final_reason"], "우수한 조형 디테일")

        # A cross-check only adds an opinion; it is not a new evaluation.
        opinion = CrossCheckOpinion(model="gpt-6-luna", score=8.7, reason="보조 의견")
        update_cross_check_opinion(self.db_path, record_id, opinion)
        self.assertEqual(len(get_analysis_history(self.db_path, record_id)), 2)

        # Updating a record that does not exist archives nothing.
        self.assertIsNone(update_analysis(self.db_path, 99999, "gpt-6-luna", _make_dummy_analysis()))
        self.assertEqual(get_analysis_history(self.db_path, 99999), [])

        with sqlite3.connect(self.db_path) as conn:
            orphan_tags = conn.execute("SELECT COUNT(*) FROM photo_analysis_tags WHERE analysis_id = 99999").fetchone()[0]
        conn.close()
        self.assertEqual(orphan_tags, 0)

        # Deleting the photo removes its history too.
        self.assertEqual(delete_analyses(self.db_path, [record_id]), [record_id])
        self.assertEqual(get_analysis_history(self.db_path, record_id), [])

    def test_concurrent_reanalyses_keep_every_evaluation(self):
        from unittest import mock
        from app.db import get_analysis_history, repository

        record_id = save_analysis(self.db_path, _make_dummy_photo(), "first", _make_dummy_analysis(score=7.0))
        archive = repository._archive_current_analysis
        locked = []

        def checked_archive(connection, *args):
            locked.append(connection.in_transaction)
            archive(connection, *args)

        models = [f"model-{n}" for n in range(6)]
        barrier = threading.Barrier(len(models))
        errors = []

        def reanalyze(model):
            try:
                barrier.wait(timeout=10)
                update_analysis(self.db_path, record_id, model, _make_dummy_analysis(score=8.0))
            except Exception as exc:
                errors.append(exc)

        with mock.patch.object(repository, "_archive_current_analysis", checked_archive):
            threads = [threading.Thread(target=reanalyze, args=(m,)) for m in models]
            for t in threads:
                t.start()
            for t in threads:
                t.join()

        self.assertEqual(errors, [])
        # The write lock is already held when the old evaluation is read.
        self.assertEqual(locked, [True] * len(models))
        kept = [h["model"] for h in get_analysis_history(self.db_path, record_id)]
        kept.append(get_analysis_by_id(self.db_path, record_id)["model"])
        self.assertEqual(sorted(kept), sorted(["first", *models]))

    def test_cross_check_keeps_evaluation_time(self):
        import sqlite3
        from app.db import get_analysis_history

        record_id = save_analysis(self.db_path, _make_dummy_photo(), "gemini-2.5-flash-lite", _make_dummy_analysis())
        evaluated_at = "2020-01-01T00:00:00+00:00"
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("UPDATE photo_analyses SET created_at = ? WHERE id = ?", (evaluated_at, record_id))
        conn.close()

        res = update_cross_check_opinion(self.db_path, record_id, CrossCheckOpinion(model="gpt-6-luna", score=8.7, reason="보조 의견"))
        self.assertEqual(res["created_at"], evaluated_at)
        update_analysis(self.db_path, record_id, "gemini-3.0-flash", _make_dummy_analysis())
        self.assertEqual(get_analysis_history(self.db_path, record_id)[0]["evaluated_at"], evaluated_at)

    def test_history_is_added_to_database_created_before_the_feature(self):
        import sqlite3
        from app.db import get_analysis_history
        from app.db.connection import reset_ensured_dbs_cache

        record_id = save_analysis(self.db_path, _make_dummy_photo(), "gemini-2.5-flash-lite", _make_dummy_analysis(score=7.0))
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("DROP TABLE photo_analysis_history")
        conn.close()
        reset_ensured_dbs_cache()

        self.assertEqual(get_analysis_history(self.db_path, record_id), [])
        res = update_analysis(self.db_path, record_id, "gemini-3.0-flash", _make_dummy_analysis(score=8.0))
        self.assertEqual(res["history_count"], 1)
        self.assertEqual(get_analysis_history(self.db_path, record_id)[0]["final_score"], 7.0)

    def test_api_history_endpoint(self):
        record_id = save_analysis(self.db_path, _make_dummy_photo(), "gemini-2.5-flash-lite", _make_dummy_analysis(score=7.5))
        update_analysis(self.db_path, record_id, "gemini-3.0-flash", _make_dummy_analysis(score=8.4))

        prev_db = DashboardRequestHandler.db_path
        DashboardRequestHandler.db_path = self.db_path
        server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), DashboardRequestHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/history/{record_id}") as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            self.assertTrue(payload["success"])
            self.assertEqual(payload["id"], record_id)
            self.assertEqual([h["final_score"] for h in payload["history"]], [7.5])
            self.assertEqual(payload["history"][0]["model"], "gemini-2.5-flash-lite")
            self.assertEqual(payload["current"]["model"], "gemini-3.0-flash")
            self.assertEqual(payload["current"]["final_score"], 8.4)
            self.assertEqual(payload["current"]["evaluated_at"], get_analysis_by_id(self.db_path, record_id)["created_at"])

            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/history/424242") as resp:
                missing = json.loads(resp.read().decode("utf-8"))
            self.assertEqual(missing["history"], [])
            self.assertIsNone(missing["current"])

            for bad in ("not-a-number", "", "-1", "1_0", f"extra/{record_id}", f"{record_id}/", "9" * 30):
                with self.subTest(bad=bad), self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(f"http://127.0.0.1:{port}/api/history/{bad}")
                self.assertEqual(ctx.exception.code, 400)
        finally:
            server.shutdown()
            server.server_close()
            DashboardRequestHandler.db_path = prev_db

    def test_history_section_rendering(self):
        import shutil
        import subprocess

        node_bin = shutil.which("node")
        if not node_bin:
            self.skipTest("node binary not found on system")
        harness = r"""
const fs = require('fs'); const vm = require('vm');
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[1], 'utf8'), ctx);
const w = ctx.window;
const item = { id: 7, model: 'gpt-6-luna', prompt_version: 'v6', created_at: '2026-12-24T04:00:00+00:00',
  final_score: 9.2, composition_score: 9, lighting_score: 9, color_score: 9, technique_score: 9.5,
  final_reason: '<b>현재</b>', history_count: 2 };
const history = [
  { model: 'gemini-3.0-flash', prompt_version: 'v6', evaluated_at: '2026-12-01T04:00:00+00:00', final_score: 8.1,
    composition_score: 8, lighting_score: 6.5, color_score: 8, technique_score: 8, final_reason: '"><script>x</script>' },
  { model: 'gemini-2.5-flash-lite', prompt_version: null, evaluated_at: null, final_score: 8.4,
    composition_score: null, lighting_score: 8, color_score: 8, technique_score: 8, final_reason: '' },
];
const rows = w.buildAnalysisHistoryRows(item, history);
// The page still holds an older evaluation than the server does.
const body = {}; const count = {};
const details = { open: true, dataset: {}, querySelector: s => (s === '.ed-history-body' ? body : count) };
w.allData = [{ ...item, model: 'stale-model', final_score: 5.5 }];
ctx.API = { fetchAnalysisHistory: async () => ({ current: { ...item, evaluated_at: item.created_at }, history }) };
w.onAnalysisHistoryToggle(details, 7).then(() => console.log(JSON.stringify({
  none: w.renderAnalysisHistorySection({ id: 7, history_count: 0 }),
  section: w.renderAnalysisHistorySection(item),
  rows, opened: body.innerHTML, count: count.textContent,
})));
"""
        proc = subprocess.run(
            [node_bin, "-e", harness, str(PROJECT_ROOT / "static" / "js" / "analysis_history.js")],
            capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = json.loads(proc.stdout)
        self.assertEqual(out["none"], "")
        self.assertIn("이전 평가 2건", out["section"])
        self.assertIn("onAnalysisHistoryToggle(this, 7)", out["section"])

        self.assertIn("gpt-6-luna", out["opened"])
        self.assertNotIn("stale-model", out["opened"])
        self.assertEqual(out["count"], "이전 평가 2건")

        rows = out["rows"]
        self.assertEqual(rows.count("<tr"), 3)
        self.assertEqual(rows.count("현재</span>"), 1)
        # Deltas compare each evaluation with the one before it: 9.2 vs 8.1, then 8.1 vs 8.4.
        self.assertIn('is-up">+1.1<', rows)
        self.assertIn('is-down">-0.3<', rows)
        self.assertEqual(rows.count("ed-history-delta"), 2)
        self.assertNotIn("<script>x", rows)
        self.assertNotIn("<b>현재</b>", rows)

        index_html = (PROJECT_ROOT / "templates" / "index.html").read_text(encoding="utf-8")
        detail_js = (PROJECT_ROOT / "static" / "js" / "detail_modal.js").read_text(encoding="utf-8")
        self.assertIn("/static/js/analysis_history.js", index_html)
        self.assertIn("/static/css/history.css", index_html)
        self.assertIn("historySectionFn(item)", detail_js)

    def test_api_reanalyze_http_endpoints(self):
        photo = _make_dummy_photo()
        base_analysis = _make_dummy_analysis(score=7.0)
        record_id = save_analysis(self.db_path, photo, "gemini-3.5-flash-lite", base_analysis)

        # Set up a local test HTTP server
        handler_class = DashboardRequestHandler
        handler_class.db_path = self.db_path

        server = socketserver.TCPServer(("127.0.0.1", 0), handler_class)
        port = server.server_address[1]
        server_thread = threading.Thread(target=server.serve_forever, daemon=True)
        server_thread.start()

        try:
            # 1. Test mode="cross_check_only"
            mock_cross_check = OpenAICrossCheck(
                score=8.4,
                reason="Luna 크로스체크 피드백",
                strengths=["풍부한 질감"],
                improvements=["배경 대비 조절"],
                composition_critique="안정적인 수평 구도",
                lighting_critique="피사체 강조가 뛰어남",
            )
            with patch("app.services.openai_client.cross_check_with_openai", return_value=mock_cross_check):
                req_data = json.dumps({
                    "id": record_id,
                    "mode": "cross_check_only",
                    "category": "auto",
                }).encode("utf-8")
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}/api/reanalyze",
                    data=req_data,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req) as resp:
                    self.assertEqual(resp.status, 200)
                    body = json.loads(resp.read().decode("utf-8"))
                    self.assertTrue(body["success"])
                    analysis = body["analysis"]
                    self.assertEqual(analysis["final_score"], 7.0)  # Gemini score maintained
                    self.assertIsNotNone(analysis["cross_check_opinion"])
                    self.assertEqual(analysis["cross_check_opinion"]["score"], 8.4)
                    self.assertEqual(analysis["cross_check_opinion"]["reason"], "Luna 크로스체크 피드백")

            # 2. Test mode="full" with new model
            new_gemini_analysis = _make_dummy_analysis(score=9.5)
            with patch("app.web.handlers.analyze_photo", return_value=new_gemini_analysis) as mock_analyze:
                req_data = json.dumps({
                    "id": record_id,
                    "mode": "full",
                    "tier": "pro",
                    "category": "macro",
                    "sample_count": 3,
                }).encode("utf-8")
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}/api/reanalyze",
                    data=req_data,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req) as resp:
                    self.assertEqual(resp.status, 200)
                    body = json.loads(resp.read().decode("utf-8"))
                    self.assertTrue(body["success"])
                    analysis = body["analysis"]
                    self.assertEqual(analysis["final_score"], 9.5)
                    self.assertEqual(analysis["model"], "gemini-3.8-flash")
                    # Verify sample_count=3 was passed through to analyze_photo
                    mock_analyze.assert_called_once()
                    self.assertEqual(mock_analyze.call_args[1].get("sample_count"), 3)
        finally:
            server.shutdown()
            server.server_close()

    def test_multi_llm_median_sampling(self):
        from app.services.multi_llm import analyze_photo
        dummy_photo = _make_dummy_photo()

        # Simulate 3 runs returning scores 8.1, 8.8, 8.4
        analyses = [
            _make_dummy_analysis(score=8.1),
            _make_dummy_analysis(score=8.8),
            _make_dummy_analysis(score=8.4),
        ]
        side_effects = iter(analyses)

        with patch("app.services.multi_llm.analyze_with_gemini", side_effect=lambda **kw: next(side_effects)):
            result = analyze_photo(dummy_photo, provider="gemini", model="gemini-3.5-flash-lite", sample_count=3)
            # The median score among [8.1, 8.4, 8.8] is 8.4
            self.assertEqual(result.final_score, 8.4)

    def test_batch_reanalyze_ui_and_flow(self):
        html_path = PROJECT_ROOT / "templates/index.html"
        reanalyze_path = PROJECT_ROOT / "static/js/reanalyze.js"
        dash_path = PROJECT_ROOT / "static/dashboard.js"

        html = html_path.read_text(encoding="utf-8")
        reanalyze_js = reanalyze_path.read_text(encoding="utf-8")
        dash_js = dash_path.read_text(encoding="utf-8")

        # Check batch reanalyze button in batch-select-bar
        self.assertIn('id="btn-batch-reanalyze"', html)
        self.assertIn('openBatchReanalyzeModal()', html)

        # Check batch reanalyze modal elements
        self.assertIn('id="batch-reanalyze-modal"', html)
        self.assertIn('id="batch-reanalyze-tier"', html)
        self.assertIn('id="batch-reanalyze-depth"', html)
        self.assertIn('id="batch-reanalyze-category"', html)
        self.assertIn('id="batch-reanalyze-concurrency"', html)
        self.assertIn('id="batch-reanalyze-median"', html)
        self.assertIn('id="batch-reanalyze-progress-bar"', html)
        self.assertIn('id="batch-reanalyze-summary-section"', html)

        # Check JS functions
        self.assertIn("function openBatchReanalyzeModal", reanalyze_js)
        self.assertIn("function closeBatchReanalyzeModal", reanalyze_js)
        self.assertIn("function executeBatchReanalyze", reanalyze_js)
        self.assertIn("function cancelBatchReanalyze", reanalyze_js)
        self.assertIn("function finishBatchReanalyze", reanalyze_js)
        self.assertIn("window.openBatchReanalyzeModal", reanalyze_js)

        # Check dashboard.js button updates
        self.assertIn("btn-batch-reanalyze", dash_js)

    def test_ui_and_css_integrity(self):
        js_path = PROJECT_ROOT / "static/dashboard.js"
        reanalyze_path = PROJECT_ROOT / "static/js/reanalyze.js"
        detail_path = PROJECT_ROOT / "static/js/detail_modal.js"
        css_path = PROJECT_ROOT / "static/dashboard.css"
        api_path = PROJECT_ROOT / "static/js/api.js"

        js = js_path.read_text(encoding="utf-8")
        reanalyze_js = reanalyze_path.read_text(encoding="utf-8") if reanalyze_path.is_file() else ""
        detail_js = detail_path.read_text(encoding="utf-8") if detail_path.is_file() else ""
        all_ui_js = js + "\n" + reanalyze_js + "\n" + detail_js
        css = css_path.read_text(encoding="utf-8")
        api = api_path.read_text(encoding="utf-8")

        # Check button label in UI is strictly '🔄 재평가'
        self.assertIn(">🔄 재평가</button>", all_ui_js)

        # Check supporting JS functions
        self.assertIn("function toggleReanalyzePanel", all_ui_js)
        self.assertIn("function renderReanalyzePanel", all_ui_js)
        self.assertIn("function executeReanalyze", all_ui_js)
        self.assertIn("function selectReanalyzeMode", all_ui_js)

        # Check API client method
        self.assertIn("reanalyzePhoto(id", api)

        # Check CSS rules and darkroom adaptation
        self.assertIn(".reanalyze-btn", css)
        self.assertIn("body.darkroom .reanalyze-btn", css)
        self.assertIn(".reanalyze-panel", css)
        self.assertIn("body.darkroom .reanalyze-panel", css)
        self.assertIn("body.darkroom .reanalyze-mode-card", css)


    def test_upload_modal_median_sampling_ui(self):
        html_path = PROJECT_ROOT / "templates/index.html"
        modals_path = PROJECT_ROOT / "static/js/modals.js"

        html = html_path.read_text(encoding="utf-8")
        modals_js = modals_path.read_text(encoding="utf-8")

        # HTML elements
        self.assertIn('id="upload-median"', html)
        self.assertIn('id="upload-sample-count"', html)
        self.assertIn('onUploadMedianChange(this.checked)', html)

        # JS functions and payload appending
        self.assertIn("function onUploadMedianChange", modals_js)
        self.assertIn("formData.append('sample_count', String(sampleCount))", modals_js)

    def test_cli_parser_sample_count(self):
        from app.cli import build_parser
        parser = build_parser()
        args1 = parser.parse_args(["test.jpg", "--samples", "3"])
        self.assertEqual(args1.sample_count, 3)
        args2 = parser.parse_args(["test.jpg", "--sample-count", "5"])
        self.assertEqual(args2.sample_count, 5)
        args3 = parser.parse_args(["test.jpg"])
        self.assertEqual(args3.sample_count, 1)

    def test_batch_service_sample_count_forwarding(self):
        from app.services.batch_service import run_batch_pipeline
        photo_path = Path(self.temp_dir.name) / "dummy.jpg"
        photo_path.write_bytes(_get_dummy_image_bytes())

        dummy_analysis = _make_dummy_analysis(score=8.7)
        with patch("app.services.batch_service._dispatch_analyze_with_gemini", return_value=dummy_analysis) as mock_dispatch:
            code = run_batch_pipeline(
                photo_paths=[photo_path],
                model="flash",
                db_path=self.db_path,
                report_dir=None,
                summary_html_path=None,
                max_workers=1,
                sample_count=3,
            )
            self.assertEqual(code, 0)
            mock_dispatch.assert_called_once()
            self.assertEqual(mock_dispatch.call_args[1].get("sample_count"), 3)

    def test_api_analyze_sample_count_forwarding(self):
        from app.web.handlers import DashboardRequestHandler
        from io import BytesIO

        with tempfile.TemporaryDirectory() as td:
            db_path = Path(td) / "test.sqlite3"
            handler = DashboardRequestHandler.__new__(DashboardRequestHandler)
            handler.path = "/api/analyze"
            handler.db_path = db_path

            boundary = "----WebKitFormBoundarySampleTest"
            dummy_bytes = _get_dummy_image_bytes()
            body = (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="image"; filename="sample.jpg"\r\n'
                f"Content-Type: image/jpeg\r\n\r\n"
            ).encode("utf-8") + dummy_bytes + (
                f"\r\n--{boundary}\r\n"
                f'Content-Disposition: form-data; name="sample_count"\r\n\r\n'
                f"3\r\n"
                f"--{boundary}--\r\n"
            ).encode("utf-8")

            handler.headers = {
                "Content-Type": f"multipart/form-data; boundary={boundary}",
                "Content-Length": str(len(body)),
            }
            handler.rfile = BytesIO(body)
            handler.wfile = BytesIO()
            handler.send_response = MagicMock()
            handler.send_header = MagicMock()
            handler.end_headers = MagicMock()

            dummy_analysis = _make_dummy_analysis(score=8.6)

            with patch("app.web.handlers.analyze_photo", return_value=dummy_analysis) as mock_analyze, \
                 patch("app.web.handlers.get_last_sampled_scores", return_value=[8.2, 8.6, 9.0]):
                handler.do_POST()
                mock_analyze.assert_called_once()
                self.assertEqual(mock_analyze.call_args[1].get("sample_count"), 3)

            output_bytes = handler.wfile.getvalue()
            self.assertIn(b'"sampled_scores": [8.2, 8.6, 9.0]', output_bytes)
            self.assertIn(b'"median_score": 8.6', output_bytes)


if __name__ == "__main__":
    unittest.main()
