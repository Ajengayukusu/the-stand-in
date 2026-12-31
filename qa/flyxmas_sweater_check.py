"""Screenshot every sweater model plus reactions and card download."""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "qa")
server = subprocess.Popen([sys.executable, "server.py"], cwd=ROOT,
                          env={**os.environ, "PORT": "18082"},
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.5)
res = {}
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900},
                            accept_downloads=True)
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto("http://127.0.0.1:18082", wait_until="networkidle")
        page.wait_for_function(
            "document.querySelector('#counterpartLine').textContent.includes('$400')")
        for sid in ["landlord", "manager", "clinic"]:
            page.click(f'.chip[data-scenario="{sid}"]')
            page.wait_for_timeout(1100)  # flip animation settles
            page.locator("#sweaterScene").screenshot(
                path=os.path.join(OUT, f"flyxmas-sweater-{sid}.png"))
            res[sid] = page.evaluate("document.documentElement.scrollWidth")
        # Custom brief model
        page.click('.chip[data-scenario="custom"]')
        page.wait_for_timeout(500)
        page.fill('#customForm input[name="counterpart"]', "Ms. Rao, my landlord")
        page.fill('#customForm input[name="goal"]',
                  "Get my full deposit back with a date in writing")
        page.fill('#customForm textarea[name="facts"]',
                  "Deposit was $900, receipt kept\nPhotos show the flat clean")
        page.fill('#customForm input[name="floor"]', "At least $700 back")
        page.click('#customForm button[type="submit"]')
        page.wait_for_timeout(1200)
        page.locator("#sweaterScene").screenshot(
            path=os.path.join(OUT, "flyxmas-sweater-custom.png"))
        res["custom"] = page.evaluate("document.documentElement.scrollWidth")
        # Landlord breach + agreement reactions
        page.click('.chip[data-scenario="landlord"]')
        page.wait_for_function(
            "document.querySelector('#counterpartLine').textContent.includes('$400')")
        page.wait_for_timeout(900)
        page.fill("#turnInput", "I can accept half today.")
        page.click("#sendBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('breached')")
        page.wait_for_timeout(800)
        page.locator("#sweaterScene").screenshot(
            path=os.path.join(OUT, "flyxmas-sweater-breach.png"))
        res["breach_score"] = page.text_content("#scoreValue")
        res["yarn"] = page.evaluate("!!document.querySelector('.yarn-ball')")
        page.wait_for_timeout(1800)
        page.click("#rewindBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('Rewound')")
        page.fill("#turnInput",
                  "Please return $800 by Friday. The lease allows deductions "
                  "only for documented damage.")
        page.click("#sendBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('Agreement')")
        page.wait_for_timeout(800)
        page.locator("#sweaterScene").screenshot(
            path=os.path.join(OUT, "flyxmas-sweater-agree.png"))
        res["accept_score"] = page.text_content("#scoreValue")
        # Card download shows current (landlord) sweater
        with page.expect_download(timeout=15000) as dl:
            page.click("#sweaterCardBtn")
        d = dl.value
        path = os.path.join(OUT, "flyxmas-sweater-card.png")
        d.save_as(path)
        res["download_name"] = d.suggested_filename
        res["download_bytes"] = os.path.getsize(path)
        # Mobile clinic model
        mp = b.new_page(viewport={"width": 390, "height": 844})
        mp.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        mp.on("pageerror", lambda e: errs.append(str(e)))
        mp.goto("http://127.0.0.1:18082", wait_until="networkidle")
        mp.wait_for_function(
            "document.querySelector('#counterpartLine').textContent.includes('$400')")
        mp.click('.chip[data-scenario="clinic"]')
        mp.wait_for_timeout(1100)
        res["mobile_scrollwidth"] = mp.evaluate(
            "document.documentElement.scrollWidth")
        mp.locator("#sweaterScene").screenshot(
            path=os.path.join(OUT, "flyxmas-sweater-mobile-clinic.png"))
        res["console_errors"] = errs
        b.close()
finally:
    server.terminate()
print(json.dumps(res, indent=2))
