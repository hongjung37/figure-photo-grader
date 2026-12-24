"""app.services.burst_detector - Burst sequence detection and Best Pick clustering."""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path

from app.services.image_processor import color_sig_distance

_COPY_SUFFIX_RE = re.compile(r"^(.+?)(?:[\s_-]*\(\d+\)|(?<=\d)-\d{1,2}|[\s_-]+복사본)$")


def _extract_filename_base(filename: str) -> str:
    stem = Path(filename).stem.lower()
    m = _COPY_SUFFIX_RE.match(stem)
    return m.group(1) if m else stem


def _is_copy_variant(fn1: str, fn2: str) -> bool:
    if not fn1 or not fn2:
        return False
    return _extract_filename_base(fn1) == _extract_filename_base(fn2)


def _has_large_camera_seq_gap(fn1: str, fn2: str, max_gap: int = 10) -> bool:
    """Return True if two files share the same camera prefix but have shutter numbers > max_gap apart."""
    if not fn1 or not fn2:
        return False
    b1 = _extract_filename_base(fn1)
    b2 = _extract_filename_base(fn2)
    m1 = re.search(r"(\d+)$", b1)
    m2 = re.search(r"(\d+)$", b2)
    if m1 and m2:
        p1, p2 = b1[: m1.start()], b2[: m2.start()]
        if p1 and p1 == p2:
            try:
                return abs(int(m1.group(1)) - int(m2.group(1))) > max_gap
            except ValueError:
                pass
    return False


def are_filenames_sequential(fn1: str, fn2: str) -> bool:
    """Check if filenames indicate sequential continuous shots (diff <= 1) or duplicate copy variants."""
    if not fn1 or not fn2:
        return False
    base1 = _extract_filename_base(fn1)
    base2 = _extract_filename_base(fn2)

    if base1 == base2:
        return True

    # Check trailing integer sequence (strictly consecutive: diff <= 1, e.g. IMG_0123 vs IMG_0124)
    m1 = re.search(r"(\d+)$", base1)
    m2 = re.search(r"(\d+)$", base2)
    if m1 and m2:
        prefix1 = base1[: m1.start()]
        prefix2 = base2[: m2.start()]
        if prefix1 == prefix2:
            try:
                num1 = int(m1.group(1))
                num2 = int(m2.group(1))
                if abs(num1 - num2) <= 1:
                    return True
            except ValueError:
                pass
    return False


def parse_photo_time(item: dict) -> datetime | None:
    """Extract capture time strictly from EXIF / captured_at (never falling back to DB upload created_at)."""
    captured_at = item.get("captured_at")
    if captured_at and isinstance(captured_at, str):
        try:
            return datetime.fromisoformat(captured_at.replace("Z", "+00:00"))
        except ValueError:
            pass
    exif = item.get("exif") or {}
    for key in ("DateTimeOriginal", "DateTimeDigitized", "DateTime"):
        val = exif.get(key)
        if val and isinstance(val, str):
            try:
                clean_val = val.replace("-", ":")
                parts = clean_val.split(" ")
                if len(parts) >= 2:
                    date_part = parts[0].replace(":", "-")
                    iso_str = f"{date_part}T{parts[1]}"
                    return datetime.fromisoformat(iso_str)
            except Exception:
                pass
    return None


def _get_time_diff_seconds(t1: datetime, t2: datetime) -> float:
    """Compute absolute seconds difference safely across naive/aware datetimes."""
    n1 = t1.replace(tzinfo=None)
    n2 = t2.replace(tzinfo=None)
    return abs((n1 - n2).total_seconds())


def _parse_focal_length(item: dict) -> float | None:
    """Extract numeric focal length (in mm) from item EXIF if available."""
    exif = item.get("exif") or {}
    val = exif.get("FocalLength")
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val) if val > 0 else None
    if isinstance(val, str):
        m = re.search(r"(\d+(?:\.\d+)?)", val)
        if m:
            fv = float(m.group(1))
            return fv if fv > 0 else None
    return None


_TRAILING_NUM_RE = re.compile(r"(\d+)$")

# A pair can only be a burst when its Hamming distance is within the base threshold,
# or within the bonus-extended threshold, which is capped at this value.
_MAX_BONUS_DIST = 21


class _BurstFeatures:
    """Per-photo values used by the pairwise burst test, computed once per photo
    instead of once per pair (clustering compares every photo with every other)."""

    __slots__ = (
        "sha256", "dhash", "has_filename", "base", "seq_prefix", "seq_num", "has_seq",
        "width", "height", "time", "focal", "color_sig", "category",
    )

    def __init__(self, item: dict) -> None:
        self.sha256 = item.get("sha256")
        self.dhash = item.get("dhash")
        filename = item.get("filename", "")
        self.has_filename = bool(filename)
        self.base = _extract_filename_base(filename) if filename else None
        self.has_seq = False
        self.seq_prefix = None
        self.seq_num = None
        if self.base is not None:
            m = _TRAILING_NUM_RE.search(self.base)
            if m:
                self.has_seq = True
                self.seq_prefix = self.base[: m.start()]
                try:
                    self.seq_num = int(m.group(1))
                except ValueError:
                    self.seq_num = None
        self.width = item.get("width")
        self.height = item.get("height")
        self.time = parse_photo_time(item)
        self.focal = _parse_focal_length(item)
        self.color_sig = item.get("color_sig")
        self.category = item.get("figure_category")


def _features_sequential(f1: _BurstFeatures, f2: _BurstFeatures) -> bool:
    """Feature-based equivalent of are_filenames_sequential."""
    if not f1.has_filename or not f2.has_filename:
        return False
    if f1.base == f2.base:
        return True
    if f1.has_seq and f2.has_seq and f1.seq_prefix == f2.seq_prefix:
        if f1.seq_num is not None and f2.seq_num is not None:
            return abs(f1.seq_num - f2.seq_num) <= 1
    return False


def _features_burst_pair(
    f1: _BurstFeatures,
    f2: _BurstFeatures,
    base_max_dist: int = 15,
    time_window_sec: int = 180,
    max_session_gap_sec: int = 600,
) -> bool:
    sha1 = f1.sha256
    sha2 = f2.sha256
    if sha1 and sha2 and sha1 == sha2:
        return False

    h1 = f1.dhash
    h2 = f2.dhash
    if h1 is None or h2 is None:
        return False

    copy_var = f1.has_filename and f2.has_filename and f1.base == f2.base

    # Supplement 3-A: Orientation & Aspect Ratio veto
    w1, h_1 = f1.width, f1.height
    w2, h_2 = f2.width, f2.height
    if w1 and h_1 and w2 and h_2 and w1 > 0 and h_1 > 0 and w2 > 0 and h_2 > 0:
        if (w1 > h_1 * 1.05 and h_2 > w2 * 1.05) or (h_1 > w1 * 1.05 and w2 > h_2 * 1.05):
            return False
        if not copy_var:
            r1, r2 = w1 / h_1, w2 / h_2
            if abs(r1 - r2) / max(r1, r2) > 0.25:
                return False

    # Supplement 2-A: Same camera prefix with large shutter sequence gap veto
    if (
        not copy_var
        and f1.has_seq
        and f2.has_seq
        and f1.seq_prefix
        and f1.seq_prefix == f2.seq_prefix
        and f1.seq_num is not None
        and f2.seq_num is not None
        and abs(f1.seq_num - f2.seq_num) > 10
    ):
        return False

    # Supplement 2-B: EXIF capture time & Focal Length separation veto
    t1 = f1.time
    t2 = f2.time
    time_prox = False
    if t1 and t2:
        try:
            tdiff = _get_time_diff_seconds(t1, t2)
            if not copy_var and tdiff > max_session_gap_sec:
                return False
            time_prox = tdiff <= time_window_sec
        except Exception:
            pass

    fl1 = f1.focal
    fl2 = f2.focal
    if fl1 and fl2 and not copy_var:
        if abs(fl1 - fl2) >= 5.0 and abs(fl1 - fl2) / max(fl1, fl2) > 0.20:
            return False

    # Supplement 3-B: 2-zone RGB Color Signature veto (center subject + full frame)
    sig1 = f1.color_sig
    sig2 = f2.color_sig
    if sig1 is not None and sig2 is not None:
        c_dist, f_dist = color_sig_distance(int(sig1), int(sig2))
        max_rgb_diff = 80.0 if copy_var else 45.0
        if c_dist > max_rgb_diff or f_dist > max_rgb_diff:
            return False

    dist = bin(h1 ^ h2).count("1")

    # If within base threshold, it's a burst directly
    if dist <= base_max_dist:
        return True

    fn_seq = _features_sequential(f1, f2)

    cat1 = f1.category
    cat2 = f2.category
    same_cat = bool(cat1 and cat2 and cat1 == cat2)

    bonus = 0
    if fn_seq:
        bonus += 3
    if time_prox:
        bonus += 2
    if same_cat and (fn_seq or time_prox):
        bonus += 1

    allowed_dist = min(base_max_dist + bonus, _MAX_BONUS_DIST)
    return dist <= allowed_dist


def are_burst_pair(
    item1: dict,
    item2: dict,
    base_max_dist: int = 15,
    time_window_sec: int = 180,
    max_session_gap_sec: int = 600,
) -> bool:
    """Determine if two photos belong to the same burst sequence using a hybrid
    perceptual hash, orientation/color signature, filename sequentiality, and EXIF capture metadata model.
    """
    return _features_burst_pair(
        _BurstFeatures(item1),
        _BurstFeatures(item2),
        base_max_dist=base_max_dist,
        time_window_sec=time_window_sec,
        max_session_gap_sec=max_session_gap_sec,
    )


def cluster_burst_groups(analyses: list[dict], max_hamming_dist: int = 15) -> list[dict]:
    """Cluster photos into Burst Groups using Complete-Linkage clustering to prevent
    transitive snowball chaining. Selects Best Pick (1st place) and tags B-cuts with concrete drop reasons.
    """
    if not analyses:
        return []

    n = len(analyses)
    pair_ok = [[False] * n for _ in range(n)]
    candidate_pairs: list[tuple[int, int, int, int]] = []

    features = [_BurstFeatures(item) for item in analyses]
    # No pair farther apart than this can pass are_burst_pair, so skip the full test for it.
    dist_limit = max(max_hamming_dist, _MAX_BONUS_DIST)

    for i in range(n):
        fi = features[i]
        hi = fi.dhash
        if hi is None:
            continue
        for j in range(i + 1, n):
            fj = features[j]
            hj = fj.dhash
            if hj is None:
                continue
            dist = bin(hi ^ hj).count("1")
            if dist > dist_limit:
                continue
            if _features_burst_pair(fi, fj, base_max_dist=max_hamming_dist):
                pair_ok[i][j] = True
                pair_ok[j][i] = True
                fn_seq = _features_sequential(fi, fj)
                candidate_pairs.append((0 if fn_seq else 1, dist, i, j))

    # Sort pairs by strongest bond first: sequential/copy filenames first, then lowest Hamming distance
    candidate_pairs.sort()

    clusters: dict[int, list[int]] = {i: [i] for i in range(n)}
    node_to_cluster: dict[int, int] = {i: i for i in range(n)}

    # Supplement 1: Complete-Linkage merge — every member of cluster A must be a valid burst pair with every member of cluster B
    for _, _, i, j in candidate_pairs:
        ci = node_to_cluster[i]
        cj = node_to_cluster[j]
        if ci == cj:
            continue
        if all(pair_ok[u][v] for u in clusters[ci] for v in clusters[cj]):
            clusters[ci].extend(clusters[cj])
            for v in clusters[cj]:
                node_to_cluster[v] = ci
            del clusters[cj]

    groups = clusters

    focus_priority = {
        "완벽 칼초점": 1,
        "미세 앞핀": 2,
        "미세 뒤핀": 2,
        "판별 불가": 3,
        "초점 이탈": 4,
    }

    for root_id, member_indices in groups.items():
        if len(member_indices) >= 2:
            sorted_indices = sorted(
                member_indices,
                key=lambda idx: (
                    analyses[idx].get("final_score", 0),
                    -focus_priority.get(analyses[idx].get("focus_status", "완벽 칼초점"), 3),
                    analyses[idx].get("technique_score", 0),
                ),
                reverse=True,
            )
            group_id = f"burst_{min(analyses[idx]['id'] for idx in member_indices)}"
            best_idx = sorted_indices[0]
            best_item = analyses[best_idx]

            for rank, idx in enumerate(sorted_indices, start=1):
                item = analyses[idx]
                item["is_burst"] = True
                item["burst_group_id"] = group_id
                item["burst_rank"] = rank
                item["burst_total"] = len(sorted_indices)

                if rank == 1:
                    item["is_best_pick"] = True
                    item["drop_reason"] = ""
                else:
                    item["is_best_pick"] = False
                    best_f = best_item.get("focus_status", "완벽 칼초점")
                    cur_f = item.get("focus_status", "완벽 칼초점")
                    if best_f == "완벽 칼초점" and cur_f != "완벽 칼초점":
                        item["drop_reason"] = f"초점 핀 열세 ({cur_f})"
                    elif (best_item.get("lighting_score", 0) - item.get("lighting_score", 0)) >= 0.4:
                        diff = best_item.get("lighting_score", 0) - item.get("lighting_score", 0)
                        item["drop_reason"] = f"조명/노출 밸런스 열세 (-{diff:.1f}점)"
                    elif (best_item.get("composition_score", 0) - item.get("composition_score", 0)) >= 0.4:
                        diff = best_item.get("composition_score", 0) - item.get("composition_score", 0)
                        item["drop_reason"] = f"구도 안정성 열세 (-{diff:.1f}점)"
                    elif (best_item.get("technique_score", 0) - item.get("technique_score", 0)) >= 0.4:
                        diff = best_item.get("technique_score", 0) - item.get("technique_score", 0)
                        item["drop_reason"] = f"기술/선예도 디테일 열세 (-{diff:.1f}점)"
                    else:
                        score_diff = best_item.get("final_score", 0) - item.get("final_score", 0)
                        item["drop_reason"] = f"종합 점수 차이 (-{score_diff:.1f}점)" if score_diff > 0 else "미세 디테일 차이"
        else:
            idx = member_indices[0]
            analyses[idx]["is_burst"] = False
            analyses[idx]["is_best_pick"] = False
            analyses[idx]["burst_group_id"] = None
            analyses[idx]["burst_rank"] = 1
            analyses[idx]["burst_total"] = 1
            analyses[idx]["drop_reason"] = ""

    return analyses
