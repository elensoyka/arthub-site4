"""Install immutable browser assets for the static Pages build."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen
from hashlib import sha256
import json
ROOT = Path(__file__).resolve().parent
def install(item):
    name, settings = item
    target = ROOT / "dist/vendor" / name
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and sha256(target.read_bytes()).hexdigest() == settings["sha256"]:
        return
    req = Request(settings["url"], headers={"User-Agent": "MotionLab-static-build/1"})
    with urlopen(req, timeout=100) as reply:
        value = reply.read()
    if sha256(value).hexdigest() != settings["sha256"]:
        raise ValueError("Unexpected asset digest for " + name)
    target.write_bytes(value)
if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(install, json.loads((ROOT / "assets.lock.json").read_text()).items()))
