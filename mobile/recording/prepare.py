"""Stage a self-contained recording variant outside the source tree."""
import os
from pathlib import Path
import shutil
import sys

source = Path(__file__).resolve().parent
target = Path(sys.argv[1]).resolve()
shutil.copytree(source.parent / "www", target)
shutil.copy(source / "demo.js", target)

# A checkout needs no library access. An optional local directory supplies
# the six thumbnails for a custom guide without committing private images.
images = os.getenv("MOODY_DEMO_IMAGES")
if images:
    files = sorted(Path(images).glob("*.jpg"))
    if len(files) < 6:
        raise SystemExit("MOODY_DEMO_IMAGES must contain at least six .jpg files.")
    for i, path in enumerate(files[:6]):
        shutil.copy(path, target / f"{i}.jpg")
    extension = "jpg"
else:
    palettes = [
        ("#172554", "#60a5fa"), ("#7c2d12", "#fdba74"), ("#312e81", "#c4b5fd"),
        ("#134e4a", "#5eead4"), ("#3f3f46", "#d4d4d8"), ("#881337", "#fb7185"),
    ]
    for i, (dark, light) in enumerate(palettes):
        (target / f"{i}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800">'
            f'<rect width="640" height="800" fill="{light}"/>'
            f'<circle cx="{185+i*52}" cy="{245+i*24}" r="115" fill="#fff4d6"/>'
            f'<path d="M0 520L240 {375+i*22}L640 580V800H0Z" fill="{dark}"/></svg>'
        )
    extension = "svg"

app = target / "app.js"
js = app.read_text()
a = js.index("const media =")
b = js.index("const title =", a)
c = js.index("async function api(")
d = js.index('$("#settings").innerHTML', c)
js = ('import { demo as api } from "./demo.js";\n' + js[:a] +
      f'const media = (_, id) => encodeURIComponent(id) + ".{extension}";\n' +
      js[b:c] + js[d:])
assert "fetch(" not in js and "CapacitorHttp" not in js
app.write_text(js)
