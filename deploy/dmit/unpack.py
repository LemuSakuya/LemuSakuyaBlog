"""Validate a single CI release as the unprivileged deployment user."""
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile

REPO = "https://github.com/LemuSakuya/LemuSakuyaBlog.git"
FILES = {"site.tar.gz", "server.mjs", "REVISION", "checksums"}
MIB = 1024 * 1024


def extract(archive, root, budget, allowed=None):
    seen = set()
    for item in archive:
        path = Path(item.name)
        if (path.is_absolute() or ".." in path.parts or not (item.isdir() or item.isfile())
                or (allowed is not None and (not item.isfile() or item.name not in allowed))
                or path in seen or len(seen) >= 30000):
            raise ValueError("Unexpected archive entry")
        seen.add(path)
        budget -= item.size
        if item.size < 0 or budget < 0:
            raise ValueError("Release exceeds size limit")
        dest = root / path
        if item.isdir():
            dest.mkdir(parents=True, exist_ok=True)
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(item) as src, dest.open("xb") as out:
                shutil.copyfileobj(src, out, length=256 * 1024)
    if allowed is not None and {str(p) for p in seen} != allowed:
        raise ValueError("Incomplete CI release")


def unpack(source, root):
    with tarfile.open(mode="r|", fileobj=source) as archive:
        extract(archive, root, 200 * MIB, FILES)
    checksums = root / "checksums"
    if checksums.stat().st_size > 1024 or (root / "REVISION").stat().st_size != 41:
        raise ValueError("Invalid release metadata")
    expected = set()
    for name in FILES - {"checksums"}:
        with (root / name).open("rb") as f:
            expected.add(f"{hashlib.file_digest(f, 'sha256').hexdigest()}  {name}")
    if set(checksums.read_text().splitlines()) != expected:
        raise ValueError("Checksum mismatch")
    revision = (root / "REVISION").read_text().strip()
    if not re.fullmatch("[0-9a-f]{40}", revision):
        raise ValueError("Invalid revision")
    with tarfile.open(root / "site.tar.gz", "r|gz") as site:
        extract(site, root / "public", 512 * MIB)
    (root / "site.tar.gz").unlink()
    for page in ["index.html", "diary/edit/index.html", "anime/index.html", "robots.txt"]:
        target = root / "public" / page
        if not target.is_file() or not target.stat().st_size:
            raise ValueError(f"Missing {page}")
    home = (root / "public/index.html").read_bytes()
    if b"https://lemusakuya.com/" not in home or b"trycloudflare.com" in home:
        raise ValueError("Not a production site")
    return revision


if __name__ == "__main__":
    if os.geteuid() == 0:
        raise SystemExit("Refusing to unpack as root")
    sha = unpack(sys.stdin.buffer, Path.cwd())
    subprocess.run(["/opt/lemublog/node", "--check", "server.mjs"], check=True)
    tip = subprocess.check_output(
        ["git", "ls-remote", "--exit-code", REPO, "refs/heads/main"],
        text=True, timeout=25, stdin=subprocess.DEVNULL,
    ).split()[0]
    if sha != tip:
        raise SystemExit(f"Refusing stale revision {sha}, main is {tip}")
    print(f"Verified main revision {sha}")
