# CLAUDE.md - kiosk-view

縦置きのキオスク端末に、世界の縦長動画（Pixabay）を全画面で流すアプリ。仕組みと環境変数は README.md。

## 構成

- Next.js 15（App Router・standalone 出力）＋ Fumadocs。端末の画面は `src/app/kiosk/[slug]/page.tsx`、
  端末ごとの中身は `content/docs/kiosk/*.mdx` の `kioskPages`（部品は `src/components/kiosk/registry.tsx`）
- 動画の棚は `src/lib/pixabay/library.ts`。検索の題は `QUERIES`

## 罠

- **Pixabay の CDN に直リンクしない。** 利用条件に合わせ、`VIDEO_DIR` に保存した棚から配信する
- Pixabay の動画検索には向きの指定が無い。幅と高さで縦長だけを残している
- クロスフェードは新しい方を上に重ねて 0 → 1 にするだけ。両方を同時に動かすと背景が透けて暗くなる
- `npm run build` のあと standalone を直接動かすなら `.next/static` を `.next/standalone/.next/` に写す（写さないと真っ白）
- 秘密（`PIXABAY_API_KEY`）をイメージに入れない。`next.config.mjs` の `outputFileTracingExcludes` と `docker.sh` で外している

## 版と配布

版を上げたら `package.json` を直し、`./docker.sh` でイメージを作る。端末は `/api/app` の build を見て自動で再読み込みする。
README・CLAUDE.md は公開リポジトリなので、特定の配布先（ホスト名・社内のレジストリ・秘密の保管場所）を書かない。
