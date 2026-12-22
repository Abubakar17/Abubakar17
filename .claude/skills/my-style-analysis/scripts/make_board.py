"""Render a style board: make_board.py data.json out_dir [photo]

JSON: {"title","season","runner_up","undertone","contrast","confidence","metals","summary",
 "best":[{"name","hex"}], "neutrals":[...], "avoid":[...],
 "outfits":[{"name","pieces","colors":[hex]}], "haircuts":[{"name","why","ask"}], "note"}
"""
import base64, html, json, mimetypes, pathlib, re, subprocess, sys

d = json.loads(pathlib.Path(sys.argv[1]).read_text())
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
e = lambda s: html.escape(str(s or ""))

def hx(c):
    if not re.fullmatch(r"#[0-9A-Fa-f]{6}", c):
        sys.exit(f"bad hex: {c}")
    return c

photo = ""
if len(sys.argv) > 3:
    p = pathlib.Path(sys.argv[3])
    mime = mimetypes.guess_type(p.name)[0] or "image/jpeg"
    photo = f'<img class="photo" alt="Your photo" src="data:{mime};base64,{base64.b64encode(p.read_bytes()).decode()}">'

def sw(items):
    return '<div class="sw">' + "".join(
        f'<div><i style="background:{hx(c["hex"])}"></i><b>{e(c["name"])}</b><small>{c["hex"].upper()}</small></div>' for c in items) + "</div>"

outfits = "".join('<div class="card"><div class="bar">' + "".join(f'<i style="background:{hx(c)}"></i>' for c in o["colors"])
    + f'</div><b>{e(o["name"])}</b><p>{e(o["pieces"])}</p></div>' for o in d["outfits"])
cuts = "".join(f'<div class="card"><b>{e(c["name"])}</b><p>{e(c["why"])}</p><p><em>Ask for:</em> {e(c["ask"])}</p></div>' for c in d["haircuts"])
facts = "".join(f"<div><small>{l}</small><b>{e(d.get(k))}</b></div>" for l, k in
    [("Undertone", "undertone"), ("Contrast", "contrast"), ("Metals", "metals"), ("Runner-up", "runner_up"), ("Confidence", "confidence")])
page = f"""<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(d["title"])}</title><style>
*{{box-sizing:border-box}}body{{margin:0;background:#f4f1ea;color:#26231f;font:16px/1.5 system-ui,sans-serif}}main{{max-width:1100px;margin:auto;padding:40px 24px}}
h1{{font:400 46px/1.1 Georgia,serif;margin:4px 0 12px}}h2{{font:400 25px Georgia,serif;margin:36px 0 14px}}p{{margin:6px 0}}small{{display:block;color:#6b655c;font-size:13px}}
.top{{display:flex;gap:32px;flex-wrap:wrap;align-items:center}}.top>div{{flex:1 1 320px}}.photo{{width:300px;max-width:100%;max-height:400px;object-fit:contain;border-radius:6px}}
.facts{{display:flex;flex-wrap:wrap;gap:14px 30px;margin-top:18px}}.sw{{display:grid;grid-template-columns:repeat(auto-fill,minmax(125px,1fr));gap:16px}}.sw i{{display:block;height:90px;border-radius:6px;border:1px solid #0002;margin-bottom:6px}}.sw b{{font-size:14px}}
.cards{{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}}.card{{background:#fff;border-radius:6px;padding:16px}}.card p{{font-size:15px}}.bar{{display:flex;height:44px;margin-bottom:10px;border:1px solid #0002}}.bar i{{flex:1}}
</style><main><div class="top">{photo}<div><small>{e(d["title"])}</small><h1>{e(d["season"])}</h1><p>{e(d["summary"])}</p><div class="facts">{facts}</div></div></div>
<h2>Your best colors</h2>{sw(d["best"])}<h2>Neutrals</h2>{sw(d["neutrals"])}<h2>Keep away from your face</h2>{sw(d["avoid"])}
<h2>Outfits</h2><div class="cards">{outfits}</div><h2>Haircuts</h2><div class="cards">{cuts}</div><p style="margin-top:28px"><small>{e(d.get("note"))}</small></p></main></html>"""
h = (out / "style-board.html").resolve(); h.write_text(page)
js = "const{chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1100,height:900},deviceScaleFactor:2});await p.goto('file://'+process.argv[1]);await p.screenshot({path:process.argv[2],fullPage:true});await b.close()})().catch(e=>{console.error(e);process.exit(1)})"
png = h.with_suffix(".png")
subprocess.run(["node", "-e", js, str(h), str(png)], check=True, timeout=60)
print(png)
