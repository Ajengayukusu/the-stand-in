#!/usr/bin/env python3
"""Playwright QA: screenshots every page at 1440 and 390, console errors,
horizontal overflow, and the full demo flow (breach, rewind, accept)."""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("STANDIN_URL", "http://127.0.0.1:18080")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "screenshots")
os.makedirs(OUT, exist_ok=True)
PAGES = ["stage", "brief", "proof", "eval"]


def check_viewport(browser, width, height, label, do_flow=False):
    page = browser.new_page(viewport={"width": width, "height": height})
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_function("document.querySelector('#counterpartLine').textContent.includes('$400')")
    overflow = {}
    for name in PAGES:
        page.click(f'.navbtn[data-page="{name}"]')
        page.wait_for_timeout(450)
        sw = page.evaluate("document.documentElement.scrollWidth")
        overflow[name] = sw
        if sw > width:
            errors.append(f"overflow {label} {name}: scrollWidth {sw} > {width}")
        if name == "stage" and width > 900:
            box = page.locator("#sweaterScene").bounding_box()
            if box:
                page.mouse.move(box["x"] + box["width"] * .72,
                                box["y"] + box["height"] * .38)
                page.wait_for_timeout(420)
        page.screenshot(path=os.path.join(OUT, f"{label}-{name}.png"),
                        full_page=True)
    flow = {}
    if do_flow:
        page.click('.navbtn[data-page="stage"]')
        page.wait_for_timeout(300)
        # Breach
        page.fill("#turnInput", "I can accept half today.")
        page.click("#sendBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('breached')")
        page.wait_for_timeout(800)  # score roll + stitch pop settle
        flow["breach_note"] = page.text_content("#composerNote")
        flow["score_after_breach"] = page.text_content("#scoreValue")
        page.screenshot(path=os.path.join(OUT, f"{label}-breach.png"),
                        full_page=True)
        # Rewind
        page.click("#rewindBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('Rewound')")
        flow["rewind_note"] = page.text_content("#composerNote")
        # Strong line, acceptance
        page.fill("#turnInput",
                  "Please return $800 by Friday. The lease allows deductions "
                  "only for documented damage.")
        page.click("#sendBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote').textContent.includes('Agreement')")
        page.wait_for_timeout(800)
        flow["accept_note"] = page.text_content("#composerNote")
        flow["score_after_accept"] = page.text_content("#scoreValue")
        flow["commitments"] = page.text_content("#commitList")
        page.wait_for_timeout(600)
        page.screenshot(path=os.path.join(OUT, f"{label}-accept.png"),
                        full_page=True)
        # Eval page run
        page.click('.navbtn[data-page="eval"]')
        page.click("#evalRunBtn")
        page.wait_for_selector("#evalTable:not([hidden])")
        page.wait_for_timeout(700)
        flow["eval_summary"] = page.text_content("#evalSummary")
        page.screenshot(path=os.path.join(OUT, f"{label}-eval-run.png"),
                        full_page=True)
        # Keyboard: tab reaches nav and composer
        page.click('.navbtn[data-page="stage"]')
        page.keyboard.press("Tab")
        flow["first_tab_focus"] = page.evaluate(
            "document.activeElement ? document.activeElement.textContent.trim() : ''")
    page.close()
    return {"viewport": label, "overflow": overflow,
            "console_errors": errors, "flow": flow}


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        results = [
            check_viewport(browser, 1440, 900, "desktop-1440", do_flow=True),
            check_viewport(browser, 390, 844, "mobile-390", do_flow=True),
        ]
        browser.close()
    print(json.dumps(results, indent=2))
    bad = [r for r in results if r["console_errors"]]
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
