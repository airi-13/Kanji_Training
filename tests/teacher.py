"""ローカルの GitHub Pages 相当と、テスト用の Workers / D1 で教材編集・反映・生徒同期を確認。"""
import os
import sys
import secrets
from pathlib import Path
from playwright.sync_api import sync_playwright

def run(browser, url, worker):
    context = browser.new_context(viewport={"width":1024,"height":860})
    page = context.new_page()
    page.set_default_timeout(5000)
    errors=[]
    page.on("pageerror",lambda err: errors.append(str(err)))
    page.on("dialog",lambda d: d.accept())
    page.goto(url+"teacher.html")
    click=page.click
    fill=page.fill
    if worker:
        page.wait_for_selector('#sign')
        assert not page.is_visible('#workspace')
        key = os.environ['TEST_ADMIN_KEY']
        fill("#secret", key)
        click('#auth button')
    page.wait_for_selector('#add')
    assert page.is_visible("#localNotice") == (not worker)
    page.screenshot(path="/tmp/teacher-"+str(worker)+".png")
    page.set_viewport_size({"width":390,"height":820})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    word="朝風"+secrets.choice("あいうえおかきくけこ")+secrets.choice("まみむめもらりるれろ") if worker else "朝風"
    click("#add")
    page.select_option("#grade","3")
    for field,value in {"word":word,"kana":"あさかぜ","meaning":"朝ふく風","example":"川べりで風を感じる。"}.items():
        fill("#"+field,value)
    click("#commit")
    assert "例文" in page.inner_text("#editError")
    fill("#example","川べりで_を感じる。")
    click("#commit")
    page.wait_for_selector("#editor",state="hidden")
    fill("#filter",word)
    assert "朝風" in page.inner_text("#entries")
    click("#entries button")
    fill("#meaning","朝にふく風")
    click("#commit")
    page.wait_for_selector("#editor",state="hidden")
    with page.expect_download() as download:
        click("#csv")
    csv = Path(download.value.path()).read_text(encoding="utf-8-sig")
    assert "朝にふく風" in csv
    page.set_input_files("#csvInput",{"name":"test.csv","mimeType":"text/csv",
        "buffer":csv.replace("朝にふく風","朝に吹く風").encode("utf-8")})
    page.get_by_text("CSVを取り込みました",exact=False).wait_for()
    student=browser.new_page() if worker else context.new_page()
    student.set_default_timeout(4500)
    student.goto(url)
    student.click("#book")
    student.select_option("#scope","-1")
    student.fill("#search",word)
    student.click("summary")
    assert "朝に吹く風" in student.inner_text("#records")
    click("#entries button:last-child")
    page.get_by_text("出題を再開",exact=True).wait_for()
    student.reload()
    student.click("#book")
    student.select_option("#scope","-1")
    student.fill("#search",word)
    assert student.locator('summary').count()==0
    click("#entries button:last-child")
    page.get_by_text("非公開にする",exact=True).wait_for()
    print("OK: add, edit, validation, CSV round trip, hide, republish",url)
    if worker:
        # このテストにはテスト専用のローカルD1を使う。
        click("#showStudents")
        student_id = str(10000 + secrets.randbelow(90000))
        fill("#number",student_id)
        click("#register button")
        page.wait_for_selector("#issued[open]")
        code=page.locator("#issuedCode").inner_text()
        click("#dismiss")
        student.goto(url)
        student.click("#loginButton")
        student.fill("#studentNumber",student_id)
        student.fill("#studentCode",code)
        student.click("#signIn")
        student.select_option("#skill","cloze")
        student.click("#start")
        student.click(".skip")
        student.get_by_text("記録を保存しました").wait_for()
        student.on("dialog",lambda d:d.accept())
        student.click("#quit")
        student.click("#masterLink")
        student.click('#checkRows [data-char="一"] [data-group="0"]')
        student.fill("#answer","いちばん")
        student.press("#answer","Enter")
        student.get_by_text("記録を保存しました").wait_for()
        student.reload()
        student.click("#loginButton")
        student.fill("#studentNumber",student_id)
        student.fill("#studentCode",code)
        student.click("#signIn")
        student.wait_for_selector("#home")
        assert "2問" in student.inner_text("#stats")
        student.select_option("#skill","cloze")
        assert "1 / 80字" in student.inner_text("#unitInfo")
        student.click("#masterLink")
        assert "1/3" in student.inner_text('#checkRows [data-char="一"] [data-group="0"]')
        student.click("#assessment [data-home]")
        student.click("#loginButton")
        click("#showBank")
        click("#showStudents")
        row=page.locator("#roster .answer-row").filter(has_text=student_id)
        row.get_by_text("正解 1 / 2問",exact=False).wait_for()
        row.get_by_text("習得状況").click()
        page.wait_for_selector('#report[open]')
        page.select_option('#reportGrade','1')
        page.select_option('#reportStatus','確認中')
        assert "1/3" in page.inner_text('#reportRows [data-char="一"]')
        click('#closeReport')
        click("#exit")
        page.wait_for_url(url)
        page.goto(url+"teacher.html")
        page.wait_for_selector("#sign")
        print("OK: private teacher and student login, D1 persistence, logout")
    assert not errors, errors
    student.close()
    context.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    if len(sys.argv)>1:
        run(browser,sys.argv[1],False)
    else:
        run(browser,"http://127.0.0.1:8026/",False)
        run(browser,"http://localhost:8787/",True)
    browser.close()
