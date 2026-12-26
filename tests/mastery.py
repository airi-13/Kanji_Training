"""全字の筆順パスに加え、実際のブラウザ入力で誤答・再挑戦・再開を確認。ゲストのみ使用。"""
import os
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8026/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page=browser.new_page(viewport={"width":375,"height":810}, has_touch=True)
    page.set_default_timeout(12000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(url)
    click=page.click
    read=page.inner_text
    page.wait_for_selector('#masterLink')
    assert "0 / 1026字" in read('#masterCount')
    page.evaluate("loadStrokes()")
    failures=page.evaluate("""() => {
      const failures=[];
      for(const [char,entry] of Mastery.bank) {
        const {frame,paths}=StrokeOrder.outline(char);
        const ref=paths.map(StrokeOrder.sample);
        if(entry.count!==ref.length||StrokeOrder.check(ref,ref)!==-1)failures.push(char+' 本来の筆順');
        for(let i=0;i<ref.length;i++){
          const line=ref[i],reversed=ref.slice();
          reversed[i]={...line,points:[...line.points].reverse()};
          if(StrokeOrder.check(ref,reversed)!==i)failures.push(char+' 逆方向 '+i);
          if(i===0)continue;
          const other=ref.slice();
          [other[i],other[i-1]]=[other[i-1],other[i]];
          if(StrokeOrder.check(ref,other)!==i-1)failures.push(char+' 入替 '+i);
        }
      }
      return failures;
    }""")
    assert not failures, failures[:20]
    print("OK: 1026 stroke models, reversed strokes and swapped adjacent strokes")
    def layout():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    def answer(word,ok=True):
        page.fill('#answer',word)
        page.press('#answer','Enter')
        page.wait_for_selector('#feedback '+('.correct' if ok else '.wrong'))
        click('#next')
    def trace(reverse=False):
        page.wait_for_selector('#response svg.trace')
        paths=page.evaluate("""() => [...document.querySelectorAll('#response .guide')].map(p=>
            StrokeOrder.sample(p).points.map(pt=>{const {x,y}=pt.matrixTransform(p.getScreenCTM());return [x,y]}))""")
        for points in paths:
            if reverse:points.reverse()
            page.mouse.move(*points[0])
            page.mouse.down()
            for pt in points[1:]:
                page.mouse.move(*pt)
            page.mouse.up()
        click('.traceTools .primary')
    click('#masterLink')
    for width in [320,390,768,1024]:
        page.set_viewport_size({"width":width,"height":780})
        layout()
    page.set_viewport_size({"width":375,"height":810})
    page.select_option('#checkCourse','6')
    page.select_option('#checkUnit','190')
    assert "0 / 1 字" in read('#checkSummary')
    assert "8問" in read('#beginCheck')
    page.select_option('#checkCourse','1')
    click('#checkRows [data-char="一"] .charKey')
    for word in ['一','一年','一']:
        answer(word)
    for word in ['イチバン','いちねん','ひとつき']:
        answer(word)
    trace(True)
    page.wait_for_selector('#feedback .wrong')
    assert '1画目' in read('#feedback')
    layout()
    click('#next')
    page.get_by_role('button',name='一（いち）',exact=True).click()
    click('#next')
    assert '要復習' in read('#resultProgress')
    click('#toBoard')
    assert '要復習' in read('#checkRows [data-char="一"]')
    page.select_option('#checkMode','missed')
    assert '1問' in read('#beginCheck')
    click('#beginCheck')
    trace()
    page.wait_for_selector('#feedback .correct')
    click('#next')
    assert '習得済み' in read('#resultProgress')
    page.reload()
    page.wait_for_selector('#masterLink')
    assert '1 / 1026字' in read('#masterCount')
    click('#masterLink')
    page.select_option('#checkFilter','習得済み')
    assert page.locator('#checkRows [data-char]').count()==1
    click('#checkRows [data-char="一"] button[data-group="0"]')
    answer('ちがう',False)
    page.on('dialog',lambda d:d.accept())
    click('#quit')
    assert '0 / 80 字' in read('#checkSummary')
    page.select_option('#checkFilter','要復習')
    click('#checkRows [data-char="一"] .charKey')
    assert read('#counter')=='1 / 1'
    answer('いちばん')
    click('#toBoard')
    page.select_option('#checkFilter','all')
    page.select_option('#checkMethod','draw')
    click('#checkRows [data-char="右"] button[data-group="1"]')
    page.locator('#pads canvas').tap()
    click('#check')
    assert read('.sample')=='右'
    click('#pass')
    click('#next')
    click('#quit')
    assert '1/3' in read('#checkRows [data-char="右"]')
    click('#assessment [data-home]')
    click('#history')
    assert '習得チェック' in read('#records') and '右手' in read('#records')
    assert not errors,errors
    browser.close()
    print('OK: mastery, mistakes, retry, local progress, handwriting and history',url)
