"""Build a two-file Hugging Face archive, never including the working database."""
from pathlib import Path
import argparse
import base64
import io
from zipfile import ZipFile, ZIP_DEFLATED
import tomllib

root = Path(__file__).resolve().parent
version = tomllib.loads((root/"pyproject.toml").read_text(encoding="utf8"))["project"]["version"]
parser = argparse.ArgumentParser()
parser.add_argument("--upgrade",action="store_true",help="Require an existing v0.7+ diary database at startup.")
opts = parser.parse_args()
contents = io.BytesIO()
package = root/"src/shared_diary"
with ZipFile(contents,"w",ZIP_DEFLATED) as z:
    for file in sorted(package.rglob("*")):
        if not file.is_file() or file.is_symlink() or any(p.startswith(".") for p in file.relative_to(root).parts):
            continue
        if file.parent == package and file.suffix==".py" or (
            package/"static" in file.parents and file.suffix in {".css",".js",".html",".woff",".woff2",".svg",".webp",".txt"}
        ):
            z.write(file,file.relative_to(root))
    z.write(root/"LICENSE","LICENSE")
    z.write(root/"NOTICES.md","NOTICES.md")
encoded=base64.encodebytes(contents.getvalue()).decode("ascii")
embedded='BUNDLE = b"""\\n' + encoded + '"""'
code=(root/"app.py").read_text(encoding="utf8").replace("BUNDLE = None", embedded)
if opts.upgrade:
    code=code.replace("UPGRADE = False","UPGRADE = True")
out=root/"dist"
out.mkdir(exist_ok=True)
target=out/f"shared-diary-v{version}-hf-{'upgrade' if opts.upgrade else 'new'}.zip"
with ZipFile(target,"w",ZIP_DEFLATED) as z:
    z.writestr("app.py",code)
    z.write(root/"requirements.txt","requirements.txt")
print(target.name)

