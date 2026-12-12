# kiosk-view

縦置きのキオスク端末（デジタルサイネージ）に、世界の縦長動画を全画面で流し続ける Web アプリです。
動画は [Pixabay](https://pixabay.com/) の無料素材から縦長のものだけを集め、サーバーの手元に「棚」として保存して流します。

受付やエントランスに置いた縦型のディスプレイに、ブラウザで開いておくだけで使えます。
美術館の所蔵作品を解説付きで展示する姉妹アプリ [kiosk-museum](https://github.com/ideamans/kiosk-museum) もあります。

## 特長

- **縦長の動画だけ**: Pixabay の動画検索には向きの指定が無いため、幅と高さを見て縦長だけを残します
- **明るさが揺れないクロスフェード**: 新しい動画を上に重ねて 0 → 1 にするだけで、下の動画は不透明のまま残します
  （両方を同時に動かすと背景が透け、つなぎ目で画面が暗くなるため）
- **1 本を数分繰り返す**: 1 本を 5 分ほどループし、ループのつなぎ目もクロスフェードでつなぎます
- **棚は毎日少しずつ入れ替わる**: 既定で 60 本を持ち、24 時間ごとに古い順に 15 本を入れ替えます
- **配布すると端末が自分で読み直す**: 端末は `/api/app` の build を見ていて、新しい版を配ると自動でリロードします
- **CDN に直リンクしない**: Pixabay の利用条件（結果のキャッシュ、直リンクの制約）に合わせ、保存した棚から配信します

## 画面と API

| URL | 中身 |
|---|---|
| `/kiosk/1` `/kiosk/2` | 縦長動画を流す画面。`?hold=秒` で 1 本を繰り返す時間を変えられる（既定 300 秒） |
| `/api/videos` | 棚にある動画の一覧（JSON・毎回シャッフル） |
| `/api/videos/<id>` | 棚の動画ファイル（Range 対応） |
| `/api/app` | 版と build。端末は 10 秒ごとに見て、build が変わったら自分でリロードする |

端末ごとの画面は `content/docs/kiosk/*.mdx` の `kioskPages` で決めます（いまは `world-videos` の 1 種類）。

## 使う前に: 社内・店内の端末向けです

**誰でも見られる公開サイトとして動かさないでください。** Pixabay の利用規約は、素材を無加工のまま単体で配布すること、
素材の大量・体系的な複製、Pixabay と同種のサービスを作ることを禁じています。このアプリは保存した動画を `/api/videos/<id>` で
配信するので、インターネットに公開するとこれらに当たるおそれがあります。受付やエントランスの端末から、
社内の LAN の中だけで見る使い方を想定しています。規約は [Pixabay の利用規約](https://pixabay.com/service/terms/) を確認してください。

## 必要なもの

- Node.js 24 以上
- Pixabay の API キー（[pixabay.com/api/docs](https://pixabay.com/api/docs/) から無料で発行できます）

## 環境変数

| 変数 | 中身 |
|---|---|
| `PIXABAY_API_KEY` | 必須。無いと `/api/videos` が 503 を返し、画面に理由が出ます。**イメージに焼き込まず、実行時に渡してください** |
| `VIDEO_DIR` | 棚の置き場所（既定 `./.video-cache`、コンテナでは `/data/videos`）。ボリュームを当ててください |
| `LIBRARY_SIZE` | 棚の本数（既定 60）。1 本はおよそ 3〜30MB |
| `ROTATE_COUNT` | 24 時間ごとに入れ替える本数（既定 15） |

## 手元で動かす

```bash
npm install
PIXABAY_API_KEY=... npm run dev   # http://localhost:3000/kiosk/1
```

初回は棚が空なので、1 本取れるたびに画面に並びます。棚が 20 本に満たないうちは、端末は 1 分ごとに一覧を取り直します。

## Docker で動かす

```bash
./docker.sh                          # 手元に kiosk-view:<版> を作る
REGISTRY=ghcr.io/you ./docker.sh     # レジストリへ push する
```

`docker.sh` は `npm run build` のあとにイメージを作ります。`DEPLOY_CMD` を渡すと、push のあとにそのコマンドを実行します。

docker compose の例:

```yaml
services:
  kiosk-view:
    image: kiosk-view:0.4.0
    ports:
      - "3000:3000"
    environment:
      PIXABAY_API_KEY: ${PIXABAY_API_KEY}
    volumes:
      - ./videos:/data/videos
    restart: unless-stopped
```

**`npm run build` のあとに `.next/standalone/server.js` を直接動かすときは、`.next/static` を
`.next/standalone/.next/` に写してください**（Dockerfile はそうしています）。写さないと CSS と JS が 404 になり、
真っ白な画面のまま何も再生されません。

## 動画の集め方を変える

`src/lib/pixabay/library.ts` が自然・都市・空撮など 20 の題で検索します。題を変えるときは `QUERIES` を直してください。

- 1 本ごとに縦 1920px 以下でいちばん大きい mp4 を選びます
- 縦 1280px 未満・8 秒未満・150MB 超は除きます
- 題（Pixabay のタグの先頭 3 つ）と撮影者、「Pixabay」の表記は、動画が替わったときだけ画面の下に出ます
- 読み込めない動画や、15 秒たっても進まない動画は飛ばします

## 構成

Next.js 15（App Router・standalone 出力）と Fumadocs です。

## ライセンス

MIT License。動画の権利は各撮影者にあり、[Pixabay のコンテンツライセンス](https://pixabay.com/service/license-summary/)に従います。
