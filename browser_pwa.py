"""Optional real-browser smoke test with a synthetic camera (requires Playwright Chromium).
Run: pip install playwright && python -m playwright install chromium && python tests/browser_pwa.py
"""
import functools
import http.server
import threading
import tempfile
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / "docs"
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
            "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
        ])
        context = browser.new_context(viewport={"width":390,"height":844}, permissions=["camera"])
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: d.accept())
        page.goto(url)
        page.locator("#new-project").click()
        page.locator("#new-name").fill("Prueba PWA")
        page.locator("#project-form button[type=submit]").click()
        page.locator("#camera-start").click()
        page.locator("#record").wait_for()
        page.wait_for_function("!document.getElementById('record').disabled")
        page.locator("#record").click()
        page.locator("#manual-mark").click()
        page.wait_for_timeout(2000)
        page.locator("#record").click()
        page.wait_for_function("document.querySelector('#clip-count').textContent.includes('1 videos')")
        with page.expect_download() as download:
            page.locator("#export").click()
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"export.zip"
            download.value.save_as(path)
            with zipfile.ZipFile(path) as z:
                assert z.testzip() is None
                assert "manifest.json" in z.namelist()
                assert any(n.startswith("videos/") for n in z.namelist())
        page.locator("#load-diagnostic").click()
        page.wait_for_function("document.querySelector('#clip-count').textContent.includes('2 videos')")
        page.locator("#quality").select_option("fast")
        page.locator("#prefer-gpu").uncheck() # deterministic CPU baseline; test GPU separately on device
        page.locator("#local-run").click()
        page.locator("#local-result").wait_for(state="visible",timeout=120000)
        assert "DIAGNÓSTICO SINTÉTICO" in page.locator("#local-metrics").inner_text()
        page.locator("#local-view").click()
        page.locator("#trajectory-control").wait_for(state="visible",timeout=30000)
        page.locator("#pose-next").click()
        page.wait_for_timeout(1100)
        page.locator("[data-tab=projects]").click()
        page.locator("#open-demo").click()
        page.locator("#walk-controls").wait_for(state="visible",timeout=30000)
        page.wait_for_timeout(700)
        original=page.locator("#canvas").screenshot()
        page.locator("#canvas").focus()
        page.keyboard.down("w");page.wait_for_timeout(700);page.keyboard.up("w")
        assert page.locator("#canvas").screenshot()!=original, "No camera movement"
        page.evaluate("navigator.serviceWorker.ready")
        page.wait_for_function("!!navigator.serviceWorker.controller")
        context.set_offline(True)
        page.reload()
        page.locator("#projects-screen").wait_for()
        page.locator(".project-main").filter(has_text="Prueba PWA").wait_for()
        assert not errors, errors
        print("Browser smoke test passed: capture, ZIP export, local MP4 reconstruction, trajectory, demo, movement and offline reload.")
        browser.close()
finally:
    server.shutdown()
