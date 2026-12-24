"""app.db.connection - SQLite schema initialization, table migrations, and tag tables."""

from __future__ import annotations

import sqlite3
from contextlib import closing
from pathlib import Path

from app.models.analysis import (
    AESTHETIC_TAG_CATEGORIES,
    AESTHETIC_TAG_OPTIONS,
    AestheticTags,
)


def ensure_tag_tables(connection: sqlite3.Connection) -> None:
    """Create the controlled tag catalog and normalized per-analysis tag table."""
    connection.execute(
        """CREATE TABLE IF NOT EXISTS photo_tag_catalog (
            category_key TEXT NOT NULL,
            category_label TEXT NOT NULL,
            tag TEXT NOT NULL,
            sort_order INTEGER NOT NULL,
            PRIMARY KEY (category_key, tag)
        )"""
    )
    catalog_rows = [
        (category_key, AESTHETIC_TAG_CATEGORIES[category_key], tag, order)
        for category_key, options in AESTHETIC_TAG_OPTIONS.items()
        for order, tag in enumerate(options)
    ]
    connection.executemany(
        "INSERT OR IGNORE INTO photo_tag_catalog "
        "(category_key, category_label, tag, sort_order) VALUES (?, ?, ?, ?)",
        catalog_rows,
    )
    connection.execute(
        """CREATE TABLE IF NOT EXISTS photo_analysis_tags (
            analysis_id INTEGER NOT NULL REFERENCES photo_analyses(id) ON DELETE CASCADE,
            category_key TEXT NOT NULL,
            tag TEXT NOT NULL,
            PRIMARY KEY (analysis_id, category_key, tag),
            FOREIGN KEY (category_key, tag)
                REFERENCES photo_tag_catalog(category_key, tag)
        )"""
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_photo_analysis_tags_category_tag "
        "ON photo_analysis_tags (category_key, tag)"
    )
    ensure_collection_tables(connection)
    ensure_history_table(connection)


def ensure_history_table(connection: sqlite3.Connection) -> None:
    """Create the table that keeps each evaluation a re-analysis replaced."""
    connection.execute(
        """CREATE TABLE IF NOT EXISTS photo_analysis_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            analysis_id INTEGER NOT NULL REFERENCES photo_analyses(id) ON DELETE CASCADE,
            model TEXT,
            prompt_version TEXT,
            prompt_hash TEXT,
            final_score REAL,
            analysis_json TEXT NOT NULL,
            evaluated_at TEXT,
            archived_at TEXT NOT NULL
        )"""
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_photo_analysis_history_analysis_id "
        "ON photo_analysis_history (analysis_id, id)"
    )


def ensure_collection_tables(connection: sqlite3.Connection) -> None:
    """Create Lightroom-style virtual collection tables (many-to-many with photo_analyses)."""
    connection.execute(
        """CREATE TABLE IF NOT EXISTS photo_collections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE COLLATE NOCASE,
            color TEXT NOT NULL DEFAULT '#4f46e5',
            created_at TEXT NOT NULL
        )"""
    )
    connection.execute(
        """CREATE TABLE IF NOT EXISTS photo_collection_items (
            collection_id INTEGER NOT NULL REFERENCES photo_collections(id) ON DELETE CASCADE,
            analysis_id INTEGER NOT NULL REFERENCES photo_analyses(id) ON DELETE CASCADE,
            added_at TEXT NOT NULL,
            PRIMARY KEY (collection_id, analysis_id)
        )"""
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_photo_collection_items_analysis_id "
        "ON photo_collection_items (analysis_id)"
    )


def sync_analysis_tags(
    connection: sqlite3.Connection,
    analysis_id: int,
    tags: AestheticTags,
) -> None:
    """Replace the normalized tag rows for one analysis."""
    connection.execute(
        "DELETE FROM photo_analysis_tags WHERE analysis_id = ?",
        (analysis_id,),
    )
    insert_items = []
    for category_key, value in tags.model_dump(mode="python").items():
        if isinstance(value, (list, tuple)):
            for tag in value:
                if tag:
                    insert_items.append((analysis_id, category_key, str(tag).strip()))
        elif isinstance(value, str) and value.strip():
            insert_items.append((analysis_id, category_key, value.strip()))

    connection.executemany(
        "INSERT INTO photo_analysis_tags (analysis_id, category_key, tag) VALUES (?, ?, ?)",
        insert_items,
    )


def get_db_connection(db_path: Path | str, timeout: float = 30.0) -> sqlite3.Connection:
    """Return a configured SQLite connection with WAL mode, busy timeout, and foreign keys."""
    conn = sqlite3.connect(db_path, timeout=timeout)
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute(f"PRAGMA busy_timeout = {int(timeout * 1000)}")
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA foreign_keys = ON")
    except sqlite3.OperationalError:
        pass
    return conn


_ENSURED_DBS: set[tuple[int, int]] = set()


def reset_ensured_dbs_cache() -> None:
    """Clear the ensured DBs cache (primarily for tests)."""
    _ENSURED_DBS.clear()


def ensure_db_columns(db_path: Path | str, force: bool = False) -> None:
    """Ensure all required columns and tables exist in the SQLite database (cached per file identity)."""
    database = Path(db_path).expanduser()
    if not database.is_file():
        return
    try:
        stat_res = database.stat()
        file_key = (int(stat_res.st_dev), int(stat_res.st_ino))
    except OSError:
        return
    if not force and file_key in _ENSURED_DBS and file_key != (0, 0):
        return

    with closing(get_db_connection(database)) as conn, conn:
        ensure_tag_tables(conn)
        cols = [r[1] for r in conn.execute("PRAGMA table_info(photo_analyses)").fetchall()]
        if not cols:
            return
        if "thumbnail" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN thumbnail BLOB")
        if "lr_advice_json" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN lr_advice_json TEXT")
        if "sns_advice_json" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN sns_advice_json TEXT")
        if "review_status" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN review_status TEXT DEFAULT '미검토'")
        if "user_notes" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN user_notes TEXT DEFAULT ''")
        if "dhash" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN dhash INTEGER")
        if "user_score" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN user_score REAL")
        if "captured_at" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN captured_at TEXT")
        if "color_sig" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN color_sig INTEGER")
        if "is_excluded" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN is_excluded INTEGER DEFAULT 0")
        if "prompt_version" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN prompt_version TEXT")
        if "prompt_hash" not in cols:
            conn.execute("ALTER TABLE photo_analyses ADD COLUMN prompt_hash TEXT")

        missing_capture_times = []
        if {"sha256", "image_format", "captured_at"} <= set(cols):
            missing_capture_times = conn.execute(
                "SELECT id, sha256, image_format FROM photo_analyses "
                "WHERE captured_at IS NULL"
            ).fetchall()
        if missing_capture_times:
            from PIL import Image
            from app.services.image_processor import extract_capture_time, get_original_photo_path

            mime_by_format = {
                "JPEG": "image/jpeg",
                "MPO": "image/jpeg",
                "PNG": "image/png",
                "WEBP": "image/webp",
            }
            for mid, sha256, image_format in missing_capture_times:
                mime_type = mime_by_format.get(str(image_format).upper())
                if not mime_type:
                    continue
                original_path = get_original_photo_path(database, sha256, mime_type)
                if not original_path.is_file():
                    continue
                try:
                    with Image.open(original_path) as image:
                        captured_at = extract_capture_time(image)
                    if captured_at:
                        conn.execute(
                            "UPDATE photo_analyses SET captured_at = ? WHERE id = ?",
                            (captured_at, mid),
                        )
                except Exception:
                    pass

        missing = conn.execute(
            "SELECT id, thumbnail FROM photo_analyses WHERE dhash IS NULL AND thumbnail IS NOT NULL"
        ).fetchall()
        if missing:
            from app.services.image_processor import compute_dhash_from_bytes, dhash_to_sqlite
            for mid, mthumb in missing:
                try:
                    dh = compute_dhash_from_bytes(mthumb)
                    conn.execute("UPDATE photo_analyses SET dhash = ? WHERE id = ?", (dhash_to_sqlite(dh), mid))
                except Exception:
                    pass

        missing_csig = conn.execute(
            "SELECT id, thumbnail FROM photo_analyses WHERE color_sig IS NULL AND thumbnail IS NOT NULL"
        ).fetchall()
        if missing_csig:
            from app.services.image_processor import compute_color_sig_from_bytes
            for mid, mthumb in missing_csig:
                try:
                    csig = compute_color_sig_from_bytes(mthumb)
                    conn.execute("UPDATE photo_analyses SET color_sig = ? WHERE id = ?", (csig, mid))
                except Exception:
                    pass
    try:
        stat_res = database.stat()
        _ENSURED_DBS.add((int(stat_res.st_dev), int(stat_res.st_ino)))
    except OSError:
        pass
