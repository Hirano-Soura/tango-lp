# UPSTREAM — 授業版(tango-drill)との同期台帳

このリポジトリ `tango-lp` は、授業版 `tango-drill` を**履歴ごと** fork した個人用の単語帳(新LP版)である。
新LP版は多言語(英語・ドイツ語。中国語は見本だけ)に広げ、授業版は先生への引き継ぎに向けて独立に進む。
計画と段の正本は学習ポータル(LearningPortal)の `改善計画.md` 項目37。ここは**同期の記録だけ**を持つ。

## リモート

| 名前 | 指す先 | 使い方 |
| --- | --- | --- |
| `origin` | `https://github.com/Hirano-Soura/tango-lp` | 新LP版の push 先。`main` が GitHub Pages の公開版 |
| `upstream` | `https://github.com/Hirano-Soura/tango-drill` | 授業版。**fetch だけ**。push 先は `no_push` にしてあり、誤って授業版へ push できない |

clone し直したときは `git remote add upstream https://github.com/Hirano-Soura/tango-drill` と
`git remote set-url --push upstream no_push` をやり直す。

## 同期点

**最後に取り込んだ授業版のコミット: `a84a4870479849e39889a6b6de90c58abd397d91`**(授業版 `0.25.0`。2026-12-18。fork した時点 `2f8d166` からの間はこの 1 つだけで、取り込まずに済ませた。下の「取り込まなかったコミット」)

未取り込みのコミットを見るときは、次を実行する。

```bash
git fetch upstream && git log a84a4870479849e39889a6b6de90c58abd397d91..upstream/main --oneline
```

## 取り込みの規則

- **授業版のバグ修正は必ず取り込む**(fork 元のバグは同じ形でここにもある)。仕様の改善は選んで取り込む
- 取り込みは `git cherry-pick` で行い、取り込んだら上の同期点を書き換える
- 取り込みやすさを保つため、**英語を既定にしたときの挙動を授業版と同じに保つ**。項目名 `en` は改名しない
- 新LP版の良い仕様は、授業版の `BRANCHING.md` の運用(ブランチ → PR)で提案する

## 授業版から変えたところ

| 変更 | 理由 | 検査 |
| --- | --- | --- |
| 言語ごとの設定の層 `core/lang.js` を足し、取り込み(`core/importFormat.js`)・確認表(`core/importPlan.js`)・依頼文(`core/aiPrompt.js`)・読み上げ(`core/speech.js`)・画面(`app/`。`app/lang.js` の `LANG` から引く)を言語の設定を引く形にした。授業版と同じ名前の関数は英語の宣言を引く形で残した(`Docs/26_Languages.md`) | 多言語化(学習ポータル 項目37 第3段)。英語の挙動は授業版と同じに保つ | `tests/core/lang.test.js`・`tests/core/langLayer.test.js`(英語を明示しても既定と同じ・中国語の見本・陽性対照)・`tests/app/lang.test.js`(画面に言語の決め打ちが無い。陽性対照つき)。授業版から引き継いだ検査はすべてそのまま通る |
| ドイツ語: `core/inflection.js`(性・格支配・変化)・語の鍵に性(`core/word.js` の `keyOf`。性の無い語は授業版と同じ)・ドイツ語の依頼文(版は `Docs/26_Languages.md` §4)・`?lang=de`(`app/lang.js`)・言語ごとのデータベース・バックアップの `lang` 欄(`core/backup.js`)・入力欄と表示(`app/wordForm.js`)・お知らせの `requires`(`core/notices.js`) | 学習ポータル 項目37 第4a・4b段 | `tests/core/german.test.js`・`tests/app/langBook.test.js`・`tests/e2e/german.spec.js`(陽性対照つき)。英語の検査はそのまま通る |
| スコア出題(`core/scoreOrder.js`)・回答ログ(`core/review.js` の `answerLog` と `recordAnswer` の 6 番目の引数)・バックアップ `tango-drill-backup/v3`(`records.log`)・学習タブの既定を案G に・記録タブの保持率(`Docs/21_Quiz.md` §8。授業版での名前は「覚え具合」) | 本人の指定(2026-12-17)。2026-12-18 に授業版へ移した(授業版 `0.25.0`、PR #8。下の「取り込まなかったコミット」)。**バックアップの版の名前は授業版と同じ系統なので、授業版に v3 を別の中身で足さない**(移すときはこの v3 をそのまま移す) | `tests/core/scoreOrder.test.js`・`tests/core/backup.test.js`(v3 の見本と陽性対照) |
| 定着度の増減(`core/fixation.js`、`app/tabs/study.js` の `fixationRow`、`index.html` の `.fix`)と、画面の用語の変更(「保持率」「早め重視」「期限」。`Docs/21_Quiz.md` §9) | 本人の指定(2026-12-21)。授業版にはまだ移していない | `tests/core/fixation.test.js`・`tests/e2e/study.spec.js` |
| 品詞の色(`core/word.js` の `POS_COLOR_KEYS`・`posColorParts`・`posColorKeys`、`app/wordForm.js` の `posChips`・`stripeStyle`、`index.html` の `--pos-<鍵>`)と、ドイツ語の変化の行(`core/inflection.js` の `formParts`、`app/wordForm.js` の `formsHtml`)。`posLine` から変化を外した。新LP版 `0.31.0`(T-5.11・T-5.12。`Docs/23_Screens.md` §5) | 本人の要望(2026-12-18)。品詞の色は 2026-12-20 に授業版へ移した(授業版 `0.26.0`、PR #9。下の「取り込まなかったコミット」)。変化の行はドイツ語だけなので返さない | `tests/core/posColor.test.js`・`tests/e2e/posColor.spec.js`・`tests/core/german.test.js`・`tests/e2e/german.spec.js`(どれも陽性対照つき) |
| 名詞の性の塗り分け(`app/wordForm.js` の `headHtml`、`core/inflection.js` の `articleOf`、`index.html` の `--gen-<性>`・`.hw`)。新LP版 `0.35.0`(T-5.16。`Docs/23_Screens.md` §5) | 本人の要望(2026-12-23)。ドイツ語だけなので授業版へは返さない | `tests/core/posColor.test.js`・`tests/e2e/genderLabel.spec.js` |
| 不規則変化の強調(`core/irregular.js`、`app/wordForm.js` の `formsHtml`・`spanHtml`、`index.html` の `--irr-<鍵>`・`.ir`)。新LP版 `0.36.0`(T-5.17。`Docs/23_Screens.md` §5) | 本人の要望(2026-12-27)。ドイツ語だけなので授業版へは返さない | `tests/core/irregular.test.js`・`tests/e2e/irregular.spec.js` |
| 今日の回答した語と回答数(`core/todayCount.js`・`app/todayCount.js`、`app/main.js` の `renderToday`、`app/tabs/study.js` の `todayPanel`、`app/tabs/stats.js` の「今日」、`app/lang.js` の `OTHER_LANGS`)。新LP版 `0.37.0`(T-5.18。`Docs/21_Quiz.md` §6・`Docs/23_Screens.md` §1) | 本人の要望(2026-12-28)。授業版にはまだ移していない | `tests/core/todayCount.test.js`・`tests/app/todayCount.test.js`・`tests/e2e/todayCount.spec.js` |
| 誤答枠と日ごとの切り替え(`core/scoreOrder.js` の `WRONG_TRIAL`・`wrongSlotOn`・`schemeAt` と `pickNext`、`app/tabs/study.js` の `nextScoreItem`・`record`)。新LP版 `0.38.0`(T-5.19。`Docs/21_Quiz.md` §8) | 本人の指定(2026-12-28)。効果を測っている間は授業版へ移さない | `tests/core/scoreOrder.test.js`・`tests/e2e/wrongSlot.spec.js` |
| 回答の記録(1回答1行。`core/answerRows.js`、`app/storage.js` の `answers`・`syncAnswers` と `update` の書き足し、`app/main.js` の `answerRows`、`app/tabs/stats.js` の `saveAnswers`)。新LP版 `0.38.0`(T-5.20。`Docs/22_Storage.md` §4.1) | 本人の指定で新LP版だけに入れる(2026-12-28) | `tests/core/answerRows.test.js`・`tests/app/answers.test.js`・`tests/e2e/answers.spec.js` |
| 混合の単語帳(`?lang=all`): `core/multiBook.js`・言語の印(`core/word.js` の `NS`・`nsOf`・`baseKeyOf` と `keyOf`)・今週枠と誤答を言語ごとに(`core/scoreOrder.js`・`core/distractors.js`)・回答ログの省ける欄 `from`(`core/review.js`・`core/backup.js`)・読み直してから書く `update`(`app/storage.js`)・言語の切り替えと `?tab=`(`app/lang.js`・`app/main.js`)。新LP版 `0.32.0`(T-5.13。`Docs/26_Languages.md` §5) | 本人の要望(2026-12-21)。授業版は英語だけなので返さない。`from` は授業版の読み手が読み飛ばす(`Docs/22_Storage.md` §2) | `tests/core/multiBook.test.js`・`tests/app/mixed.test.js`・`tests/e2e/mixed.spec.js`(陽性対照つき)。印の無い単語帳の検査はそのまま通る |
| アイコン(`icon-*.png`・`manifest.webmanifest`・`index.html` の `<head>`)。新LP版 `0.38.1`(T-5.21) | 同じホーム画面に並べたときに授業版と見分けるため、絵柄を分けた。授業版にも同じ形で別の絵柄を付ける | 見た目(`Docs/50_Tasks.md` T-5.21) |
| 版の系統: `0.24.0` の後を授業版と別に数える(`0.25.0` から) | 授業版の版上げは `feat` のコミットの中にあり、どちらの系統にしても取り込みで版の行は衝突する。新LP版の変更を版で区別できる方を選んだ | `tests/core/version.test.js`(3 か所の一致) |
| データベース名 `tango-drill` → `tango-lp`(`app/storage.js` の `DB_NAME`。名前の正は `core/lang.js` の `dbName`) | 授業版と同じ `hirano-soura.github.io` に置くと、IndexedDB がパスで分かれないため、同じブラウザで同じ単語帳を読み書きしてしまう(`Docs/22_Storage.md` §4) | `tests/app/storage.test.js` の「新LP版:」の 2 本(戻すと落ちる陽性対照つき) |

## 取り込まなかったコミット

| コミット | 理由 |
| --- | --- |
| 授業版 `a84a487`(PR #8、授業版 `0.25.0`) | 新LP版のスコア出題(`39a0f95`・`a73b743`・`3ba54d0`)を授業版へ移したもの(2026-12-18)。中身はすでにここにあるので取り込まない。授業版で変えた文書(`Docs/21_Quiz.md` §8 の正を非公開のノートにしない)と README の学習タブの説明は、新LP版で同じ文書を直すときに参考にする |
| 授業版 `bc77782`(PR #9、授業版 `0.26.0`) | 新LP版の品詞の色(`917f093`。T-5.11)を授業版へ移したもの(2026-12-20)。中身はすでにここにあるので取り込まない。授業版のお知らせの id は `2026-12-20-pos-color`、件数を決め打ちしていた e2e(`trans.spec.js`)は `NOTICES.length` で数える形にした |

## 未決定

- (決めた: 2026-11-15)新LP版の版は授業版と別の系統で数える(`0.25.0` から。`Docs/53_Versions.md` §1)。
  取り込みで版の 3 か所(`core/version.js`・`package.json` と `package-lock.json`・`Docs/53_Versions.md`)がぶつかったら新LP版の値を残し、新LP版の規則で上げ直す
- 書き出すファイル名(`tango-drill_backup_…json` など)とバックアップ形式の名前(`tango-drill-backup/v3`)は授業版のまま。
  形式の名前が同じなので、授業版のバックアップを新LP版で読み込める(項目37 第1段の移行に使う)
