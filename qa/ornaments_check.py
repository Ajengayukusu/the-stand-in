#!/usr/bin/env python3
"""Ornament customizer check: sets on every model, persistence, card."""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("STANDIN_URL", "http://127.0.0.1:18080")
OUT = os.path.dirname(os.path.abspath(__file__))


def shot(page, name):
    page.locator("#sweaterScene").screenshot(
        path=os.path.join(OUT, f"ornament-{name}.png"))


def set_ornaments(page, on, scarf=None, lights=None):
    page.evaluate(
        """([on, scarf, lights]) => {
          localStorage.setItem('standin-ornaments-v1', JSON.stringify(
            {on, scarf: scarf || 'crimson', lights: lights || 'model'}));
        }""", [on, scarf, lights])
    page.reload(wait_until="networkidle")
    page.wait_for_function(
        "document.querySelector('#counterpartLine').textContent.includes('$400')")
    page.wait_for_timeout(500)


def main():
    results = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        errors = []
        page.on("console", lambda m: errors.append(m.text)
                if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE, wait_until="networkidle")
        page.wait_for_function(
            "document.querySelector('#counterpartLine').textContent.includes('$400')")

        # Set A on landlord, toggled by clicking the picker itself.
        for oid in ["hat", "scarf", "garland", "bells"]:
            page.click(f'[data-ornament="{oid}"]')
            page.wait_for_timeout(520)
        shot(page, "landlord-a")
        page.locator("#ornamentBox").screenshot(
            path=os.path.join(OUT, "ornament-picker.png"))
        results["picker_pressed"] = page.evaluate(
            "[...document.querySelectorAll('.ornament-chip.is-on')]"
            ".map(c => c.dataset.ornament)")
        results["persisted"] = page.evaluate(
            "localStorage.getItem('standin-ornaments-v1')")

        # Scenario switch keeps ornaments.
        page.click('[data-scenario="manager"]')
        page.wait_for_timeout(900)
        shot(page, "manager-a")
        results["after_switch"] = page.evaluate(
            "document.querySelectorAll('#sweater .ornament').length")

        # Set B on manager with gold lights.
        set_ornaments(page, ["canes", "star", "brooch", "wings"],
                      lights="gold")
        page.click('[data-scenario="manager"]')
        page.wait_for_timeout(900)
        shot(page, "manager-b")

        # Everything on, clinic, mint scarf, icy lights: stress test.
        set_ornaments(page, ["hat", "scarf", "garland", "bells", "canes",
                             "star", "brooch", "wings"],
                      scarf="mint", lights="icy")
        page.click('[data-scenario="clinic"]')
        page.wait_for_timeout(900)
        shot(page, "clinic-all")

        # Breach reaction with ornaments on.
        page.click('[data-scenario="landlord"]')
        page.wait_for_timeout(900)
        page.fill("#turnInput", "I can accept half today.")
        page.click("#sendBtn")
        page.wait_for_function(
            "document.querySelector('#composerNote')"
            ".textContent.includes('breached')")
        page.wait_for_timeout(900)
        results["breach_score"] = page.text_content("#scoreValue")
        shot(page, "landlord-breach")

        # Card download includes ornaments.
        with page.expect_download() as dl:
            page.click("#sweaterCardBtn")
        dl.value.save_as(os.path.join(OUT, "ornament-card.png"))
        results["card"] = os.path.getsize(
            os.path.join(OUT, "ornament-card.png"))

        # Custom model via the brief form.
        page.click('.navbtn[data-page="brief"]')
        page.fill('#customForm input[name="counterpart"]', "Ms. Rao, my landlord")
        page.fill('#customForm input[name="goal"]', "Get my deposit back")
        page.fill('#customForm textarea[name="facts"]',
                  "Deposit was $900\nPhotos show the flat clean")
        page.fill('#customForm input[name="floor"]', "At least $700 back")
        page.click('#customForm button[type="submit"]')
        page.wait_for_timeout(1200)
        shot(page, "custom-all")

        # Mobile picker.
        mob = browser.new_page(viewport={"width": 390, "height": 844})
        mob.on("console", lambda m: errors.append(m.text)
               if m.type == "error" else None)
        mob.on("pageerror", lambda e: errors.append(str(e)))
        mob.goto(BASE, wait_until="networkidle")
        mob.wait_for_function(
            "document.querySelector('#counterpartLine').textContent.includes('$400')")
        mob.locator("#ornamentBox").scroll_into_view_if_needed()
        mob.wait_for_timeout(400)
        results["mobile_scrollwidth"] = mob.evaluate(
            "document.documentElement.scrollWidth")
        mob.screenshot(path=os.path.join(OUT, "ornament-mobile.png"),
                       full_page=True)
        browser.close()
    results["console_errors"] = errors
    print(json.dumps(results, indent=2))
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
