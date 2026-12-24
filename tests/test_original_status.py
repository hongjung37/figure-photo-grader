from __future__ import annotations

import hashlib
import io
import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from urllib.request import urlopen

from PIL import Image

from app.db.repository import get_all_analyses, get_analysis_by_id, save_analysis
from app.models.analysis import AestheticTags, PhotoAnalysis
from app.services.image_processor import PreparedPhoto, get_original_photo_path
from app.web.handlers import DashboardRequestHandler


def _make_jpeg_bytes(color: tuple[int, int, int], size: tuple[int, int] = (120, 90)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _make_dummy_analysis(score: float = 7.5) -> PhotoAnalysis:
    return PhotoAnalysis(
        figure_category="일반 피규어 촬영",
        focus_status="완벽 칼초점",
        composition_score=score,
        composition_notes="안정적인 구도",
        lighting_score=score,
        lighting_notes="부드러운 측광",
        color_score=score,
        color_notes="균형 잡힌 색조",
        technique_score=score,
        technique_notes="선명한 디테일",
        final_score=score,
        final_reason="테스트 분석 결과",
        strengths=["깔끔한 구도"],
        improvements=["조명 보완 필요"],
        aesthetic_tags=AestheticTags(
            shot_scale="바스트샷(상반신)",
            camera_angle="아이레벨(눈높이)",
            light_direction="측광(사광)",
            light_quality="소프트(부드러운 확산광)",
            depth_of_field="중간심도(배경형태인식)",
            color_tone="뉴트럴(표준톤)",
        ),
    )


def _make_prepared(filename: str, img_bytes: bytes, thumb_bytes: bytes | None = None) -> PreparedPhoto:
    return PreparedPhoto(
        source_filename=filename,
        sha256=hashlib.sha256(img_bytes).hexdigest(),
        width=120,
        height=90,
        image_format="JPEG",
        safe_exif={},
        upload_bytes=img_bytes,
        upload_mime_type="image/jpeg",
        thumbnail_bytes=thumb_bytes,
    )


class TestOriginalStatusAndServing(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self._tmp.name)
        self.db_path = self.tmp_dir / "test.sqlite3"
        self.local_dir = self.tmp_dir / "local_photos"
        self.local_dir.mkdir()

        self.store_bytes = _make_jpeg_bytes((220, 40, 40), (140, 100))
        self.local_bytes = _make_jpeg_bytes((40, 200, 60), (160, 120))
        self.thumb_orig_bytes = _make_jpeg_bytes((40, 80, 220), (180, 130))
        self.thumb_small_bytes = _make_jpeg_bytes((40, 80, 220), (40, 30))

        self.store_id = save_analysis(
            self.db_path,
            _make_prepared("store_photo.jpg", self.store_bytes, self.thumb_small_bytes),
            "gemini-3.5-flash-lite",
            _make_dummy_analysis(8.0),
        )
        self.local_id = save_analysis(
            self.db_path,
            _make_prepared("local_photo.jpg", self.local_bytes, self.thumb_small_bytes),
            "gemini-3.5-flash-lite",
            _make_dummy_analysis(7.2),
        )
        self.thumb_id = save_analysis(
            self.db_path,
            _make_prepared("thumb_only.jpg", self.thumb_orig_bytes, self.thumb_small_bytes),
            "gemini-3.5-flash-lite",
            _make_dummy_analysis(6.8),
        )

        # Remove managed original for local_only and thumb_only records
        local_sha = hashlib.sha256(self.local_bytes).hexdigest()
        thumb_sha = hashlib.sha256(self.thumb_orig_bytes).hexdigest()
        get_original_photo_path(self.db_path, local_sha, "image/jpeg").unlink(missing_ok=True)
        get_original_photo_path(self.db_path, thumb_sha, "image/jpeg").unlink(missing_ok=True)

        # Place local_only file inside a mocked local search path
        self.local_file = self.local_dir / "local_photo.jpg"
        self.local_file.write_bytes(self.local_bytes)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _fake_find_local(self, filename: str, expected_sha256: str | None = None) -> Path | None:
        if filename == "local_photo.jpg" and expected_sha256 == hashlib.sha256(self.local_bytes).hexdigest():
            return self.local_file
        return None

    def test_repository_classifies_original_sources(self) -> None:
        with mock.patch("app.db.repository.find_local_photo_path", side_effect=self._fake_find_local):
            items = {it["id"]: it for it in get_all_analyses(self.db_path)}
            self.assertTrue(items[self.store_id]["has_original"])
            self.assertEqual(items[self.store_id]["original_source"], "store")

            self.assertTrue(items[self.local_id]["has_original"])
            self.assertEqual(items[self.local_id]["original_source"], "local")

            self.assertFalse(items[self.thumb_id]["has_original"])
            self.assertEqual(items[self.thumb_id]["original_source"], "thumbnail")

            single_thumb = get_analysis_by_id(self.db_path, self.thumb_id)
            self.assertIsNotNone(single_thumb)
            self.assertFalse(single_thumb["has_original"])
            self.assertEqual(single_thumb["original_source"], "thumbnail")

    def test_stats_skip_burst_clustering_and_original_lookup(self) -> None:
        from app.db.repository import get_focal_stats, get_tag_stats

        with mock.patch("app.services.burst_detector.cluster_burst_groups", side_effect=lambda items, **_: items) as cluster:
            with mock.patch("app.db.repository.find_local_photo_path", side_effect=self._fake_find_local) as find_local:
                tag_stats = get_tag_stats(self.db_path)
                focal_stats = get_focal_stats(self.db_path)
                cluster.assert_not_called()
                find_local.assert_not_called()

                get_all_analyses(self.db_path)
                cluster.assert_called_once()
                self.assertTrue(find_local.called)

        self.assertEqual(tag_stats["total_photos"], 3)
        self.assertEqual(focal_stats["total_photos"], 3)

    def test_image_endpoint_serves_local_original_and_sets_source_header(self) -> None:
        prev_db = DashboardRequestHandler.db_path
        DashboardRequestHandler.db_path = self.db_path
        server = ThreadingHTTPServer(("127.0.0.1", 0), DashboardRequestHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with mock.patch("app.web.handlers.find_local_photo_path", side_effect=self._fake_find_local):
                with urlopen(f"http://127.0.0.1:{port}/api/image/{self.store_id}?original=1") as resp:
                    self.assertEqual(resp.headers.get("X-Photo-Source"), "store")
                    self.assertEqual(resp.read(), self.store_bytes)

                with urlopen(f"http://127.0.0.1:{port}/api/image/{self.local_id}?original=1") as resp:
                    self.assertEqual(resp.headers.get("X-Photo-Source"), "local")
                    self.assertEqual(resp.read(), self.local_bytes)

                with urlopen(f"http://127.0.0.1:{port}/api/image/{self.thumb_id}?original=1") as resp:
                    self.assertEqual(resp.headers.get("X-Photo-Source"), "thumbnail")
                    self.assertEqual(resp.headers.get("Cache-Control"), "no-cache")
                    self.assertEqual(resp.read(), self.thumb_small_bytes)
        finally:
            server.shutdown()
            server.server_close()
            DashboardRequestHandler.db_path = prev_db

    def test_frontend_badge_only_in_review_card_and_warnings_present(self) -> None:
        root = Path(__file__).resolve().parent.parent
        dashboard_js = (root / "static" / "dashboard.js").read_text(encoding="utf-8")
        detail_js = (root / "static" / "js" / "detail_modal.js").read_text(encoding="utf-8")
        crop_js = (root / "static" / "js" / "crop_viewer.js").read_text(encoding="utf-8")
        reanalyze_js = (root / "static" / "js" / "reanalyze.js").read_text(encoding="utf-8")
        index_html = (root / "templates" / "index.html").read_text(encoding="utf-8")

        # Mosaic tile renderer must NOT include thumbnail-only badge
        mosaic_start = dashboard_js.find("function renderMosaicTile(")
        card_start = dashboard_js.find("function renderReviewCard(")
        if mosaic_start != -1 and card_start != -1 and card_start > mosaic_start:
            mosaic_block = dashboard_js[mosaic_start:card_start]
            self.assertNotIn("has_original === false", mosaic_block)
            card_block = dashboard_js[card_start : card_start + 3500]
            self.assertIn("has_original === false", card_block)
            self.assertIn("썸네일", card_block)

        self.assertIn("btn-filter-missing-orig", index_html)
        self.assertIn("batch-reanalyze-orig-warning", index_html)
        self.assertIn("원본 없음 · DB 썸네일로 표시 중", detail_js)
        self.assertIn("썸네일 다운로드 (원본 없음)", crop_js)
        self.assertIn("DB 썸네일 기준으로 재평가됩니다", reanalyze_js)


if __name__ == "__main__":
    unittest.main()
