# 教育漢字のデータと利用条件

[文部科学省「小学校学習指導要領」国語・別表「学年別漢字配当表」](https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf#page=44)に基づき、配当順に1,026字を収録しました。`grades.txt` は1学年1行です。

## 習得チェック

`checks.js` は1字につき1行で、対象字・部首・部首名・画数・3つの熟語とその読みを収録します。読みは最初のものを書き問題のヒントに使い、ほかの登録済みの読みも正解として扱います。学年は確認する漢字の学年です。熟語には地名・固有名詞や、後の学年で習う字を含む語もあります。読みと書きは同じ3語を別々に判定します。各熟語の順序が学習履歴に対応します。

熟語の読みと部首・画数の確認には、[Electronic Dictionary Research and Development Group](https://www.edrdg.org/) の [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) および [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) を使用しました。[jmdict-simplified](https://github.com/scriptin/jmdict-simplified) 3.6.2 の2026年12月21日版を利用し、学習語の抽出、読みの追加と並び替え、部首の字形・呼び名の編集を行いました。部首は辞書の分類をもとに、日本の漢字学習で使われる偏・冠などの形に合わせています。辞書によって分類や名称に違いがあります。

© Electronic Dictionary Research and Development Group. [利用条件](https://www.edrdg.org/edrdg/licence.html)に従い、編集済みの語彙・部首データを [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) で提供します。

## 書き順の図

`strokes.js` は [KanjiVG](https://kanjivg.tagaini.net/) の [2026年7月14日版](https://github.com/KanjiVG/kanjivg/releases/tag/r20260714) の基本字形のSVGから、筆順どおりに各画のパスを抜き出し、文字をキーとしてまとめたものです。表示では色や線の太さを変更しています。

Copyright © 2009/2010/2011 Ulrich Apel. 筆順パスとその加工データは [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) で提供します。

筆順は収録した一つの書き方を基準にします。別の筆順や崩し字は、正しい書き方でも不正解になる場合があります。字形の美しさや筆圧は採点しません。
