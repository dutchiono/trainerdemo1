"""Exact CI-only archive intake for the independently pinned Trainer pilot bytes."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import posixpath
import shutil
import tarfile

SOURCE = "4fcedd4eb632c937c7d9c79a8d4a9f4216894058"
RUNTIME = "6a4d5673f04be705b5e0ca5fb4738c85b3a4312da36be9aaab210963ccb1b1aa"
SOURCE_FILE = "c961bf9088372d315587ea976992c2bd1ca486eb4eac6af17a15b9b453482e8d"
BUILD = "4H3eluSZJMvZHzj_wUIfQ"
SCHEMA = "16d5313fca33277184cbe092a499cb910dfe2ee20139d5bfe79ee1917bab46f1"
ASSET = "static/chunks/1n-d78r-wto15.js"
ASSET_SHA = "034ec5c5ea53ca6ecdfb4e1439fb156b8f76f4c948ff9b6572734a4f54059e59"
LAUNCHER = "e33a9ce193ff491eacc6d12269e00ec181197a904726c5b17f4455e7d333d8d8"

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def insist(value, reason):
    if not value:
        raise ValueError(reason)

temp = Path(os.environ["RUNNER_TEMP"]).resolve()
source = temp / "trainer-verified-input"
stage = temp / "trainer-proven-stage" / "trainer-stage-native"
release = stage / "releases" / ("t11-" + SOURCE + "-inactive-nodb")
insist({p.name for p in source.iterdir()} == {"BUILD.json","runtime.tar.gz","source.tar.gz","SHA256SUMS"}, "unexpected artifact files")
insist(digest(source / "runtime.tar.gz") == RUNTIME and digest(source / "source.tar.gz") == SOURCE_FILE, "wrong tar bytes")
meta = json.loads((source / "BUILD.json").read_bytes())
insist(meta["source_sha"] == meta["head_sha"] == SOURCE and meta["event"] == "push"
       and meta["deployment"] is False and meta["build_id"] == BUILD
       and meta["asset_route"] == "/_next/" + ASSET and meta["asset_sha256"] == ASSET_SHA, "wrong producer receipt")
release.mkdir(parents=True, exist_ok=False)
table = {}
links = {}
hard = {}
bytes_total = 0
with tarfile.open(source / "runtime.tar.gz", "r:gz", errorlevel=2) as tar:
    # First pass metadata only. Reject all escapes and duplicate logical paths.
    for m in tar:
        name = posixpath.normpath(m.name)
        insist(not m.name.startswith("/") and ".." not in PurePosixPath(m.name).parts
               and name not in table and len(table) < 50000, "unsafe or duplicate entry")
        insist(not m.mode & 0o6000 and 0 <= m.size <= 128*1024*1024, "forbidden mode/size")
        if m.issym():
            dst = posixpath.normpath(posixpath.join(posixpath.dirname(name),m.linkname))
            insist(not m.linkname.startswith("/") and name.startswith(("node_modules/",".next/node_modules/"))
                   and dst.startswith(("node_modules/",".next/node_modules/")), "unsafe symlink")
            links[name] = dst
        elif m.islnk():
            # One measured archive-specific npm esbuild hardlink. Materialize as independent ordinary bytes.
            dst = posixpath.normpath(m.linkname)
            insist(name=="node_modules/esbuild/bin/esbuild" and dst=="node_modules/@esbuild/linux-x64/bin/esbuild"
                   and not m.linkname.startswith("/") and ".." not in PurePosixPath(m.linkname).parts, "unreviewed hardlink")
            hard[name] = dst
        else:
            insist(m.isdir() or m.isfile(), "unsupported member")
            bytes_total += m.size
            insist(bytes_total <= 1024**3, "runtime too large")
        table[name] = m
    insist(len(hard)==1 and len(links)==39 and len(table)==43081, "exact inventory differs")
    for name,m in table.items():
        for parent in PurePosixPath(name).parents:
            insist(str(parent) in table and table[str(parent)].isdir(), "non-directory parent")
    for dst in hard.values():
        insist(dst in table and table[dst].isfile(), "hardlink destination is not regular")
    for dst in links.values():
        insist(dst in table and (table[dst].isfile() or table[dst].isdir() or dst in hard), "link chain or unknown target")
    for name,m in table.items():
        if m.isdir():
            (release / name).mkdir(mode=0o755, parents=True, exist_ok=True)
    for name,m in table.items():
        if m.isfile():
            dest=release / name
            with tar.extractfile(m) as original, dest.open("xb") as out:
                shutil.copyfileobj(original,out,1048576)
            os.chmod(dest,0o755 if m.mode & 0o111 else 0o644)
    for name,dst in hard.items():
        dest = release / name
        shutil.copyfile(release / dst,dest)
        os.chmod(dest,0o755)
    for name in links:
        (release / name).symlink_to(table[name].linkname)
insist(digest(release / "prisma/schema.prisma")==SCHEMA and digest(release / ".next" / ASSET)==ASSET_SHA
       and (release / ".next/BUILD_ID").read_text().strip()==BUILD, "schema, asset, or build differs")
launcher = Path(__file__).with_name("trainer-stage-native.mjs")
insist(digest(launcher)==LAUNCHER, "actual reviewed stage launcher differs")
shutil.copyfile(launcher,stage / launcher.name)
(stage / "current").symlink_to("releases/" + release.name)
print("Exact pilot push archive verified; safe normalized fixture tree prepared only in isolated Actions runner.")
