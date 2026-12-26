"""Read-only preflight and optional offline backup of an existing installation."""
import argparse
import os
from contextlib import closing
from pathlib import Path
import sqlite3


def check_existing(path: Path) -> None:
    if not path.is_file() or not path.stat().st_size:
        raise RuntimeError("No existing diary. Check DIARY_DB_PATH and storage mount before upgrading.")
    with closing(sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True)) as db:
        if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
            raise RuntimeError("Database check failed. Keep the original database and check the backup.")
        db.execute("SELECT diary_day, continues_entry_id FROM entries LIMIT 1")
        if db.execute("SELECT 1 FROM participants LIMIT 1").fetchone() is None:
            raise RuntimeError("Empty participant list. Check the original database path.")


def backup(source: Path, destination: Path) -> None:
    check_existing(source)
    fd = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    try:
        with closing(sqlite3.connect(source.resolve().as_uri()+"?mode=ro", uri=True)) as db:
            with closing(sqlite3.connect(destination)) as target:
                db.backup(target)
        check_existing(destination)
    except Exception:
        destination.unlink(missing_ok=True)
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Back up the complete database to a new private file.")
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    backup(args.source, args.destination)
    print("Database copy verified.")

