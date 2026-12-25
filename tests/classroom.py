"""接続先をテスト用に置き換え、実際のアカウントや管理シートには触れずに検証。"""
import os
import secrets
from playwright.sync_api import sync_playwright
from pathlib import Path

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(5000)
    source = (Path(__file__).resolve().parent.parent / 'cloud.js').read_text()
    endpoint = "https://script.google.com/macros/s/local-test/exec"
    page.route("**/cloud.js", lambda route: route.fulfill(
        content_type="text/javascript",
        body=source.replace("const classroomEndpoint = '';", f"const classroomEndpoint = '{endpoint}';")
    ))
    token = secrets.token_hex(36)
    code = secrets.token_hex(12)
    sent = []
    errors = []
    page.on('pageerror',lambda err:errors.append(str(err)))

    def api(route):
        data = route.request.post_data_json
        if data['action'] == 'login':
            response = {"token":token, "state":{"grade":1,"p":{"read:空-そら":[3,2,True,"choice"]},"h":[]}}
        elif data['action'] == 'logout':
            response = {"ok":True}
        else:
            sent.append(data)
            if len(sent)==1:
                return route.abort()
            if len(sent)==3:
                response = {"error":"expired"}
            else:
                response = {"ok": True}
        route.fulfill(json=response, headers={"Access-Control-Allow-Origin":"*"})

    page.route(endpoint,api)
    page.goto("http://127.0.0.1:8026/")
    click=page.click
    check=page.wait_for_selector
    local=page.evaluate("JSON.stringify(localStorage)")
    click("#loginButton")
    page.fill("#studentNumber","00001")
    page.fill("#studentCode",code)
    click("#signIn")
    check("#home")
    assert "3問" in page.inner_text("#stats")
    assert page.is_hidden("#switchUser")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.select_option("#method","input")
    page.select_option("#count","3")
    click("#start")
    page.fill("#answer","自由回答は保存しない")
    click("#answerForm button")
    check("#syncAgain")
    click("#syncAgain")
    page.get_by_text("記録を保存しました").wait_for()
    assert sent[0]==sent[1] and "自由回答" not in str(sent)
    click("#next")
    click(".skip")
    page.get_by_text("ログイン期限が切れました",exact=False).wait_for()
    click("#next")
    click(".skip")
    click("#next")
    click("#results [data-home]")
    click("#loginButton")
    page.fill("#renewCode",code)
    click("#renewSubmit")
    page.get_by_text("記録を保存しました").wait_for()
    assert sent[2] == sent[3] and len(sent)==5
    click("#loginButton")
    check("#switchUser")
    assert "0問" in page.inner_text("#stats")
    assert page.evaluate("JSON.stringify(localStorage)") == local
    assert not errors, errors
    print("OK: login, resume, retry, expiry, sign out, no local writes")
    browser.close()
