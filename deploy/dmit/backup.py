"""Create one verified SQLite snapshot per day, retaining seven successful days."""
from contextlib import closing
from datetime import datetime, timezone
import os
from pathlib import Path
import sqlite3
import tempfile

source = Path("/var/lib/lemublog/blog.sqlite")
directory = Path("/var/backups/lemublog")
directory.mkdir(mode=0o700, exist_ok=True)
date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
destination = directory / f"blog-{date}.sqlite"
fd, name = tempfile.mkstemp(dir=directory)
os.close(fd)
temporary = Path(name)
try:
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as db:
        with closing(sqlite3.connect(temporary)) as copy:
            db.backup(copy, pages=128)
            if copy.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise RuntimeError("Backup integrity check failed")
            for key in ("diary/published.json", "diary/announcement.json"):
                if not copy.execute("SELECT 1 FROM blobs WHERE path=?", (key,)).fetchone():
                    raise RuntimeError(f"Missing {key}")
    temporary.replace(destination)
    for expired in sorted(directory.glob("blog-????-??-??.sqlite"))[:-7]:
        expired.unlink()
    print(f"Verified {destination.name}")
finally:
    temporary.unlink(missing_ok=True)
