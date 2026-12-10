"""Inline src/ into a single self-contained www/index.html."""
import base64, pathlib

root = pathlib.Path(__file__).parent
src = root / "src"

def data_uri(path, mime):
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()

import json, re

# ---- merge hidden words: original packs + more4*/more5* text files ----
dict_words = {}
dj = (src / "dict.js").read_text(encoding="utf-8")
for n, blob in json.loads(dj[dj.index("{"):dj.rindex("}") + 1]).items():
    dict_words[int(n)] = {blob[i:i + int(n)].upper() for i in range(0, len(blob), int(n))}
base = (src / "packs.js").read_text(encoding="utf-8")
seen = set(re.findall(r'\["([A-Z]+)",', base))
extra = {4: [], 5: []}
for f in sorted(src.glob("more[45]*.txt")):
    n = int(f.name[4])
    for line in f.read_text(encoding="utf-8").splitlines():
        if "|" not in line:
            continue
        w, fact = line.split("|", 1)
        w = w.strip().upper()
        if len(w) != n or len(set(w)) != n or w in seen or w not in dict_words[n] or len(fact) < 20:
            continue
        seen.add(w)
        extra[n].append([w, fact.strip()])
packs_js = base + "\n// Extra hidden words, grouped in batches of 50 (themes are never shown)\n"
for n in (4, 5):
    for i in range(0, len(extra[n]), 50):
        chunk = extra[n][i:i + 50]
        packs_js += "window.WS_PACKS.push(" + json.dumps({"id": f"x{n}-{i // 50 + 1}", "name": f"Mix {n}-{i // 50 + 1}", "len": n, "words": chunk}, ensure_ascii=False) + ");\n"
counts = {n: sum(1 for _ in re.findall(r'\["[A-Z]{%d}",' % n, base)) + len(extra[n]) for n in (4, 5)}
print("hidden words:", counts)

html = (src / "index.html").read_text(encoding="utf-8")
parts = {
    "/*CSS*/": (src / "style.css").read_text(encoding="utf-8"),
    "/*LOGO*/": data_uri(root / "assets" / "logo-480.jpg", "image/jpeg"),
    "/*EMBLEM*/": data_uri(root / "assets" / "emblem-256.jpg", "image/jpeg"),
    "/*PACKS*/": packs_js,
    "/*DICT*/": (src / "dict.js").read_text(encoding="utf-8"),
    "/*APP*/": (src / "app.js").read_text(encoding="utf-8"),
}
for k, v in parts.items():
    html = html.replace(k, v)
out = root / "www" / "index.html"
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, out.stat().st_size, "bytes")
