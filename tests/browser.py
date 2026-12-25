"""操作テスト。ローカルサーバーのURLか公開URLを第一引数に指定する。"""
import os
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8026/"
errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(4500)
    page.goto(url)
    page.wait_for_selector('#home')
    click = page.click
    select = page.select_option
    visible = page.is_visible
    evaluate = page.evaluate
    home = "#results [data-home]"
    answer = "correctAnswer(questions[logs.length])"

    def check_layout():
        assert evaluate("document.documentElement.scrollWidth <= innerWidth")

    for w in [320, 375, 390, 768, 1200]:
        page.set_viewport_size({"width": w, "height": 820})
        check_layout()
    page.set_viewport_size({"width": 390, "height": 844})
    select("#course", "0")
    click("#start")
    assert visible(".picture") and page.locator(".choices button").count() == 2
    click(".skip")
    click("#next")
    for i in range(2):
        page.get_by_role("button", name=evaluate(answer), exact=True).click()
        click("#next")
    assert "67%" in page.inner_text("#score")
    click("#retry")
    assert page.inner_text("#counter") == "1 / 1"
    page.get_by_role("button", name=evaluate(answer), exact=True).click()
    click("#next")
    click(home)
    assert page.is_disabled("#review")
    print("OK: layout, preschool, score, retry")

    select("#course", "4")
    select("#count", "3")
    select("#method", "input")
    click("#start")
    page.fill("#answer", "<img src=x>")
    click("#answerForm button")
    assert page.locator("#feedback img").count() == 0
    click("#next")
    for i in range(2):
        page.fill("#answer", evaluate(answer))
        page.press("#answer", "Enter")
        click("#next")
    assert "67%" in page.inner_text("#score")
    page.reload()
    page.wait_for_selector("#home")
    assert page.input_value("#course") == "4"
    assert "1問" in page.inner_text("#review")
    click("#review")
    assert visible("#answer")
    page.fill("#answer", evaluate(answer))
    click("#answerForm button")
    click("#next")
    click(home)
    assert page.is_disabled("#review")
    print("OK: text input, history, saved progress, review")

    click("#book")
    page.fill("#search", "ドリョク")
    click("summary")
    click(".entry button")
    assert page.locator("canvas").count() == 2
    assert page.is_disabled("#check")
    for canvas in page.locator("canvas").all():
        box = canvas.bounding_box()
        page.touchscreen.tap(box["x"]+10, box["y"]+10)
    assert not page.is_disabled("#check")
    click("#clear")
    assert page.is_disabled("#check")
    for canvas in page.locator("canvas").all():
        box = canvas.bounding_box()
        page.mouse.move(box["x"]+20, box["y"]+30)
        page.mouse.down()
        page.mouse.move(box["x"]+90, box["y"]+100, steps=5)
        page.mouse.up()
    click("#check")
    assert page.inner_text(".pad:has(.sample)").replace("\n","") == "努力"
    check_layout()
    click("#miss")
    click("#next")
    click(home)
    click("#history")
    assert "自己採点" in page.inner_text("#records")
    click("#list [data-home]")
    print("OK: dictionary, touch, mouse, self-grading")

    click("#switchUser")
    click("#userBody button:nth-child(2)")
    assert "0問" in page.inner_text("#stats")
    select("#course", "12")
    select("#limit", "10")
    select("#skill", "meaning")
    assert page.is_disabled("#method")
    click("#start")
    check_layout()
    page.wait_for_selector("#next", timeout=12500)
    assert "時間切れ" in page.inner_text("#feedback")
    page.on("dialog",lambda dialog: dialog.accept())
    click("#quit")
    click("#switchUser")
    click("#adminTab")
    click('[data-clear="1"]')
    click('[data-record="1"]')
    assert "0問を表示" in page.inner_text("#records")
    assert evaluate("records[0].total") == 9
    assert not errors, errors
    print("OK: profile isolation, timer, reset")
    browser.close()
