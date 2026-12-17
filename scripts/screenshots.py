import asyncio
import os
from playwright.async_api import async_playwright

BASE = "https://www.fnstraining.online"
OUT = "/tmp/shots"
os.makedirs(OUT, exist_ok=True)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        errors = []

        # ---------------- Desktop: login + trainee + admin
        ctx = await browser.new_context(viewport={"width": 1360, "height": 900})
        page = await ctx.new_page()
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        await page.goto(BASE + "/login", wait_until="domcontentloaded")
        await page.screenshot(path=f"{OUT}/01-login.png")

        # Trainee
        await page.fill('input[autocomplete="username"]', "ali")
        await page.fill('input[autocomplete="current-password"]', "trainee123")
        await page.click('button[type="submit"]')
        await page.wait_for_url("**/trainee", timeout=20000)
        await page.wait_for_timeout(4000)
        await page.screenshot(path=f"{OUT}/02-trainee-desktop.png", full_page=True)

        # Mobile trainee
        mctx = await browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        mpage = await mctx.new_page()
        mpage.on("pageerror", lambda e: errors.append(f"mobile pageerror: {e}"))
        await mpage.goto(BASE + "/login", wait_until="domcontentloaded")
        await mpage.fill('input[autocomplete="username"]', "sara")
        await mpage.fill('input[autocomplete="current-password"]', "trainee123")
        await mpage.click('button[type="submit"]')
        await mpage.wait_for_url("**/trainee", timeout=20000)
        await mpage.wait_for_timeout(4000)
        await mpage.screenshot(path=f"{OUT}/03-trainee-mobile.png", full_page=True)

        # Admin
        await page.goto(BASE + "/login", wait_until="domcontentloaded")
        await page.evaluate("localStorage.clear(); sessionStorage.clear();")
        await page.goto(BASE + "/login", wait_until="domcontentloaded")
        await page.fill('input[autocomplete="username"]', "admin")
        await page.fill('input[autocomplete="current-password"]', "admin12345")
        await page.click('button[type="submit"]')
        await page.wait_for_url("**/admin", timeout=20000)
        await page.wait_for_timeout(4000)
        await page.screenshot(path=f"{OUT}/04-admin-overview.png", full_page=True)

        for name, path in [
            ("05-admin-tasks", "/admin/tasks"),
            ("06-admin-review", "/admin/review"),
            ("07-admin-trainees", "/admin/trainees"),
            ("08-admin-events", "/admin/events"),
            ("09-admin-progress", "/admin/progress"),
            ("10-admin-settings", "/admin/settings"),
        ]:
            await page.goto(BASE + path, wait_until="domcontentloaded")
            await page.wait_for_timeout(3000)
            await page.screenshot(path=f"{OUT}/{name}.png", full_page=True)

        # Review detail (first pending submission)
        await page.goto(BASE + "/admin/review", wait_until="domcontentloaded")
        await page.wait_for_timeout(3000)
        link = await page.query_selector('a[href^="/admin/review/"]')
        if link:
            await link.click()
            await page.wait_for_timeout(4000)
            await page.screenshot(path=f"{OUT}/11-admin-review-detail.png", full_page=True)

        # Mobile admin
        await mpage.goto(BASE + "/login", wait_until="domcontentloaded")
        await mpage.evaluate("localStorage.clear(); sessionStorage.clear();")
        await mpage.goto(BASE + "/login", wait_until="domcontentloaded")
        await mpage.fill('input[autocomplete="username"]', "admin")
        await mpage.fill('input[autocomplete="current-password"]', "admin12345")
        await mpage.click('button[type="submit"]')
        await mpage.wait_for_url("**/admin", timeout=20000)
        await mpage.wait_for_timeout(4000)
        await mpage.screenshot(path=f"{OUT}/12-admin-mobile.png", full_page=True)

        # Dark mode login
        dctx = await browser.new_context(viewport={"width": 1360, "height": 900}, color_scheme="dark")
        dpage = await dctx.new_page()
        await dpage.goto(BASE + "/login", wait_until="domcontentloaded")
        await dpage.screenshot(path=f"{OUT}/13-login-dark.png")

        await browser.close()
        print("ERRORS:", errors[:20] if errors else "none")
        print("shots:", sorted(os.listdir(OUT)))


asyncio.run(main())
