"""初期教材の学年別範囲と4種類の出題を、ゲストとしてスマホ幅で検証。"""
from pathlib import Path
import os
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8026/"
grades = (Path(__file__).resolve().parents[1]/"curriculum"/"grades.txt").read_text().splitlines()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(viewport={"width": 320, "height": 760}, has_touch=True)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(12000)
    page.goto(url)
    page.wait_for_selector("#home")
    for n, letters in enumerate(grades, 1):
        page.select_option("#course", str(n))
        units = page.locator("#unit option").all_text_contents()
        assert str(len(letters)) in units[0], units[0]
        assert len(units) == 1 + (len(letters)+9)//10
        assert "".join(u.split("　")[1] for u in units[1:]) == letters
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.select_option("#unit", "190")
    assert page.input_value("#count") == "1"
    for skill, answer, prompt in [
        ("cloze", "結論", "（　）"),
        ("read", "けつろん", "結論"),
        ("write", "論", "結□"),
        ("meaning", "考えた末に出した答え", "結論")
    ]:
        page.select_option("#skill", skill)
        choice = skill in ("meaning", "cloze")
        assert page.is_disabled("#method") == choice
        if not choice:
            page.select_option("#method", "input")
        page.click("#start")
        assert page.text_content("#prompt .target-word") == prompt
        assert answer not in page.text_content("#prompt")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if choice:
            page.get_by_role("button", name=answer, exact=True).click()
        else:
            page.fill("#answer", answer)
            page.press("#answer", "Enter")
        page.wait_for_selector("#feedback .correct")
        assert "話し合って結論を出す。" in page.inner_text("#feedback")
        page.click("#next")
        assert "100%" in page.inner_text("#score")
        page.click("#results [data-home]")
        assert "1 / 1字" in page.inner_text("#unitInfo")
    page.click("#book")
    page.fill("#search", "論")
    page.locator(".entry summary").first.click()
    entry = page.locator(".entry").first.inner_text()
    assert "結論" in entry and entry.count("1/1") == 4
    assert not errors, errors
    browser.close()
    print("OK: 1,026 school characters, units, four skills, progress, dictionary", url)
