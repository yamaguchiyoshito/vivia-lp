# vivia. ｜ 五感の、その先へ。

[公開サイト](https://yamaguchiyoshito.github.io/vivia-lp/) · [試読](https://yamaguchiyoshito.github.io/vivia-reader/#shidoku) · [雨景](https://yamaguchiyoshito.github.io/vivia-reader/#rain) · [転記ツールの導入案内](https://yamaguchiyoshito.github.io/vivia-lp/#capture) · [公開履歴](https://github.com/yamaguchiyoshito/vivia-lp/actions/workflows/pages.yml)

vivia. の考え方と読み方を届ける独立した静的サイト。表紙から直接 Reader の二つの画面に進める。転記ツールは配布用 ZIP を持つ方向けに、必要な環境、権限、設定を説明する。拡張機能の配布や書き込みは行わない。

## リポジトリの境界

[デザイン規格 v0.26.0](https://github.com/yamaguchiyoshito/vivia-design-system/tree/v0.26.0) の文書と [制作条件](brief.json) に基づく。操作部品は [カタログ](https://yamaguchiyoshito.github.io/vivia-component-catalog/) で検証済みの [vivia-ui v0.3.0](https://github.com/yamaguchiyoshito/vivia-ui/releases/tag/v0.3.0) から取得する。

| 管理元 | 対象 | このページでの使い方 |
| --- | --- | --- |
| Design System | ブランド、Editorial System | 深緑と生成り、明朝の見出し、写真と文章の配置。B01-R1 のシンボルと A01 の favicon は原本の SHA-256 を検査。 [ライセンス](src/NOTICE.txt) |
| vivia-ui | interface.css | 操作用書体、44px の操作領域、円形の停止アイコンの角丸 |
| vivia-ui | controls.css | 本文へのスキップ、主導線、停止・再開ボタンの基本スタイルとフォーカス |
| vivia-ui | ambient-clock.js、frames.js | 表示中の経過時間と描画予約の管理 |
| LP | [HTML](src/index.html)、[CSS](src/site.css)、[光の制御](src/light.js) | コピー、写真の構図、読み方の対比、転記手順、光量と停止条件。水面、本、雨の画像は LP 用の生成画像を WebP に変換したもの |
| Reader | 試読、雨景 | 公開 URL へ同一タブで遷移。本文、記事データ、Reader の実装は含めない |

閲覧時は同じサイトから静的ファイルを読み込む。外部フォント、アクセス解析、製品 API は使わない。動きの抑制、手動停止、画面外、非表示のときは時計と描画を止める。JavaScript が無効でもナビゲーションと転記手順は機能する。

## 再現と検証

Node.js 22.12 以上、npm、日本語フォントを使用する。

```sh
npm ci
npm test
npm run build
npx playwright install --with-deps --only-shell chromium
npm run verify
python3 -m http.server 8000 -d dist
```

- [固定情報](ui.lock.json) は版、コミット、全12ファイルの SHA-256 を記録する。[ビルド](tools/build.mjs) は GitHub Releases、チェックサム、固定コミットの3つのマニフェストを突き合わせ、使用する4ファイルだけを dist/ui に配置する。取得や照合に失敗したら既存の dist は保持する。
- 配布物を手元に保管している場合は `npm run build -- --from /path/to/mirror` で、ミラー配下の v0.3.0 ディレクトリを使える。この場合はコミットへのオンライン照合を省き、固定したハッシュとマニフェストを検査する。
- [ブラウザ試験](tests/browser.mjs) は Pages と同じサブパスで実行する。Chromium の 390・768・1440px で横幅、画像、44px 操作領域、Tab・Enter、両リンクの正確な遷移先、履歴復帰、転記手順と光の停止を確認。390・768px ではタップ、390px では JavaScript 無効も確認する。CI 内の Reader は遷移先だけを再現し、実際の記事を取得しない。
- [GitHub Actions](.github/workflows/pages.yml) は PR と main で試験し、幅別の全画面画像を lp-screenshots として14日間保管する。公開は main の成功時だけ。公開後は実際のリンクを開き、「試読」「雨景」の選択状態と戻る操作を確認する。

## 更新と切り戻し

1. UI を更新するときはカタログの新旧比較を確認し、ui.lock.json の版、コミット、全ハッシュを一緒に変更する。
2. PR の試験結果と画面を確認してから main に統合する。公開には dist だけを使う。
3. 問題があれば LP 側で更新コミットを `git revert <commit>` し、直前の正常な固定情報とソースを一緒に再公開する。初回公開の撤回にはこのリポジトリの Pages の公開停止を使う。Reader の URL、記事、配信設定、共通 UI のリリースには手を加えない。
