import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT=os.path.join(ROOT,"qa")
server=subprocess.Popen([sys.executable,"server.py"],cwd=ROOT,env={**os.environ,"PORT":"18081"},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.5)
res={}
try:
  with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={"width":1440,"height":900},accept_downloads=True)
    page=ctx.new_page(); errs=[]
    page.on("console",lambda m:errs.append(m.text) if m.type=="error" else None)
    page.on("pageerror",lambda e:errs.append(str(e)))
    page.goto("http://127.0.0.1:18081",wait_until="networkidle")
    page.wait_for_function("document.querySelector('#counterpartLine').textContent.includes('$400')")
    for sid in ["landlord","manager","clinic"]:
        page.click(f'.chip[data-scenario="{sid}"]')
        page.wait_for_timeout(900)
        el=page.locator("#sweaterScene")
        el.screenshot(path=os.path.join(OUT,f"sweater2-{sid}.png"))
        res[sid]=page.evaluate("document.documentElement.scrollWidth")
    # back landlord, strong line first to light bulbs, then breach? breach after agreement may not. Fresh landlord breach from score0: lights out sequence from 0 lit weak. Instead do partial strong? Use breach directly, screenshot mid reaction 700ms
    page.click('.chip[data-scenario="landlord"]'); page.wait_for_timeout(700)
    page.fill("#turnInput","I can accept half today."); page.click("#sendBtn")
    page.wait_for_function("document.querySelector('#composerNote').textContent.includes('breached')")
    page.wait_for_timeout(650)
    page.locator("#sweaterScene").screenshot(path=os.path.join(OUT,"sweater2-breach-reaction.png"))
    res["breach_score"]=page.text_content("#scoreValue")
    res["yarn"]=page.evaluate("!!document.querySelector('.yarn-ball')")
    page.wait_for_timeout(2200)
    page.locator("#sweaterScene").screenshot(path=os.path.join(OUT,"sweater2-breach-settled.png"))
    # rewind + accept, screenshot mid chase
    page.click("#rewindBtn")
    page.wait_for_function("document.querySelector('#composerNote').textContent.includes('Rewound')")
    page.fill("#turnInput","Please return $800 by Friday. The lease allows deductions only for documented damage.")
    page.click("#sendBtn")
    page.wait_for_function("document.querySelector('#composerNote').textContent.includes('Agreement')")
    page.wait_for_timeout(750)
    page.locator("#sweaterScene").screenshot(path=os.path.join(OUT,"sweater2-agree-reaction.png"))
    res["accept_score"]=page.text_content("#scoreValue")
    res["celebrating"]=page.evaluate("document.querySelector('#sweaterScene').classList.contains('is-celebrating')")
    # download card
    with page.expect_download(timeout=15000) as dl:
        page.click("#sweaterCardBtn")
    d=dl.value; path=os.path.join(OUT,"sweater-card.png"); d.save_as(path)
    res["download_name"]=d.suggested_filename; res["download_bytes"]=os.path.getsize(path)
    res["card_label"]=page.text_content("#sweaterCardLabel")
    # mobile
    mp=b.new_page(viewport={"width":390,"height":844})
    mp.on("console",lambda m:errs.append(m.text) if m.type=="error" else None)
    mp.on("pageerror",lambda e:errs.append(str(e)))
    mp.goto("http://127.0.0.1:18081",wait_until="networkidle")
    mp.wait_for_function("document.querySelector('#counterpartLine').textContent.includes('$400')")
    mp.wait_for_timeout(600)
    res["mobile_scrollwidth"]=mp.evaluate("document.documentElement.scrollWidth")
    mp.screenshot(path=os.path.join(OUT,"sweater2-mobile-stage.png"),full_page=True)
    res["console_errors"]=errs
    b.close()
finally:
  server.terminate()
print(json.dumps(res,indent=2))
