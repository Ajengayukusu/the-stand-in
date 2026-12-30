"""Record the live The Stand-In demo at 1280x720. No narration."""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

LIVE = "https://the-stand-in-catza.sprites.app"
URL = "http://127.0.0.1:18080"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def route_api(route):
    """Forward every API call to the real live Sprite backend."""
    req = route.request
    path = req.url.split("127.0.0.1:18080", 1)[1]
    data = req.post_data_buffer
    headers = {k: v for k, v in req.headers.items()
               if k.lower() in ("content-type", "x-role", "accept")}
    live_req = urllib.request.Request(LIVE + path, data=data,
                                      method=req.method, headers=headers)
    try:
        with urllib.request.urlopen(live_req, timeout=60) as resp:
            body, status = resp.read(), resp.status
            ctype = resp.headers.get("Content-Type", "application/json")
    except urllib.error.HTTPError as e:
        body, status = e.read(), e.code
        ctype = e.headers.get("Content-Type", "application/json") if e.headers else "application/json"
    route.fulfill(status=status, body=body, content_type=ctype)

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "video-raw")
os.makedirs(OUT, exist_ok=True)
marks = {}
T0 = None


def mark(name):
    marks[name] = round(time.time() - T0, 2)
    print(name, marks[name], flush=True)


def glide(page, x, y, steps=28):
    page.mouse.move(x, y, steps=steps)


def main():
    global T0
    server = subprocess.Popen(
        [sys.executable, "server.py"], cwd=ROOT,
        env={**os.environ, "PORT": "18080"},
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.5)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = browser.new_context(
            viewport={"width": 1280, "height": 720},
            record_video_dir=OUT,
            record_video_size={"width": 1280, "height": 720},
        )
        page = ctx.new_page()
        page.route("**/api/**", route_api)
        T0 = time.time()
        page.goto(URL, wait_until="networkidle", timeout=90000)
        page.wait_for_selector("#speakBtn:not([disabled])", timeout=30000)
        # Zoom out so promise, whole sweater, and Dress it up picker
        # share the 720p frame; autofocus otherwise scrolls sweater away.
        page.evaluate("document.body.style.zoom='0.92';"
                      "document.activeElement.blur(); window.scrollTo(0,0)")
        page.wait_for_timeout(400)
        mark("loaded")
        page.wait_for_timeout(700)
        # Sweater 3D tilt, product moving from the start
        box = page.locator("#sweaterScene").bounding_box()
        if box:
            glide(page, box["x"] + box["width"] * .3, box["y"] + box["height"] * .4)
            page.wait_for_timeout(500)
            glide(page, box["x"] + box["width"] * .75, box["y"] + box["height"] * .55)
            page.wait_for_timeout(600)
        # Whole sweater model flips per scenario
        mark("manager_click")
        page.click('.chip[data-scenario="manager"]')
        page.wait_for_timeout(700)
        page.evaluate('window.scrollTo(0,0); document.activeElement.blur()')
        page.wait_for_timeout(1900)
        mark("clinic_click")
        page.click('.chip[data-scenario="clinic"]')
        page.wait_for_timeout(700)
        page.evaluate('window.scrollTo(0,0); document.activeElement.blur()')
        page.wait_for_timeout(1900)
        page.click('.chip[data-scenario="landlord"]')
        page.wait_for_function(
            "document.querySelector('#counterpartLine').textContent.includes('$400')",
            timeout=30000)
        page.wait_for_timeout(1400)
        mark("landlord_back")
        # Dress it up: scroll so sweater and picker share the frame,
        # toggle every ornament on one by one, then scarf and lights.
        page.mouse.wheel(0, 250)
        page.wait_for_timeout(900)
        mark("ornaments_start")
        for oid in ["hat", "scarf", "garland", "bells",
                    "canes", "star", "brooch", "wings"]:
            page.click(f'[data-ornament="{oid}"]')
            page.wait_for_timeout(650)
        page.click('[data-swatch="scarf:mint"]')
        page.wait_for_timeout(650)
        page.click('[data-swatch="lights:icy"]')
        page.wait_for_timeout(650)
        page.click('[data-swatch="lights:gold"]')
        page.wait_for_timeout(800)
        mark("ornaments_done")
        box = page.locator("#sweaterScene").bounding_box()
        if box:
            glide(page, box["x"] + box["width"] * .3, box["y"] + box["height"] * .4)
            page.wait_for_timeout(600)
            glide(page, box["x"] + box["width"] * .72, box["y"] + box["height"] * .55)
            page.wait_for_timeout(900)
        page.mouse.wheel(0, -250)
        page.wait_for_timeout(900)
        # Hear the counterpart
        page.click("#speakBtn")
        mark("speak_clicked")
        page.wait_for_timeout(9200)
        # Breach line, typed like a person
        mark("weak_typing")
        page.click("#turnInput")
        page.keyboard.type("I can accept half today.", delay=85)
        page.wait_for_timeout(700)
        page.click("#sendBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('breached')",
            timeout=30000)
        mark("breach")
        page.wait_for_timeout(2600)
        if box:
            glide(page, box["x"] + box["width"] * .5, box["y"] + box["height"] * .5)
            page.wait_for_timeout(800)
        # Rewind
        page.click("#rewindBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('Rewound')",
            timeout=30000)
        mark("rewind")
        page.wait_for_timeout(2200)
        # Strong line
        mark("strong_typing")
        page.click("#turnInput")
        page.keyboard.type(
            "Please return $800 by Friday. The lease allows deductions "
            "only for documented damage.", delay=62)
        page.wait_for_timeout(700)
        page.click("#sendBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('Agreement')",
            timeout=30000)
        mark("agreement")
        page.wait_for_timeout(3600)
        mark("letter")
        page.mouse.wheel(0, 420)
        page.wait_for_timeout(2200)
        page.mouse.wheel(0, -420)
        page.wait_for_timeout(700)
        # Proof, five CONNECTED
        page.evaluate("document.body.style.zoom='1'; window.scrollTo(0,0)")
        mark("proof_click")
        page.click('.navbtn[data-page="proof"]')
        try:
            page.wait_for_function(
                "document.body.innerText.split('CONNECTED').length - 1 >= 5",
                timeout=30000)
        except Exception:
            pass
        mark("proof_connected")
        page.wait_for_timeout(4200)
        mark("proof")
        page.mouse.wheel(0, 460)
        page.wait_for_timeout(1600)
        page.mouse.wheel(0, -460)
        page.wait_for_timeout(700)
        # Eval run
        page.click('.navbtn[data-page="eval"]')
        page.wait_for_timeout(1000)
        mark("eval_click")
        page.click("#evalRunBtn")
        page.wait_for_selector("#evalTable:not([hidden])", timeout=30000)
        mark("eval")
        page.wait_for_timeout(3600)
        page.mouse.wheel(0, 380)
        page.wait_for_timeout(2600)
        mark("end")
        video = page.video
        ctx.close()
        browser.close()
        print("VIDEO", video.path())
        server.terminate()
    print(json.dumps(marks))


if __name__ == "__main__":
    main()
