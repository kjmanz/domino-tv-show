# THE 史上最大ドミノ倒し 〜超長尺・特番シミュレーター〜

日本のテレビ特別番組の「大スケール・ドミノ倒し中継」をブラウザ上でリアルタイム 3D 鑑賞できる Web アプリケーションです。10,000 枚超の連鎖と巨大ドット絵壁画、TV 自動中継カメラ、実況テロップ、Web Audio API によるプロシージャル木製打撃音を組み合わせています。

- **Live Demo (Cloudflare Workers)**: https://domino-tv-show.enjoy-kyousin.workers.dev
- **GitHub Repository**: https://github.com/kjmanz/domino-tv-show

## 主な機能

- **3D 特設スタジオ & 大規模 InstancedMesh 描画**: Three.js の `THREE.InstancedMesh` により、木目調体育館フロア・コートライン・照明トラスの中で 10,000 枚超のドミノを滑らかに描画。
- **ハイブリッド連鎖物理 & カラクリ連動ギミック**:
  - 通常列・分岐・階段・壁画はカスタム連鎖物理ソルバーで破綻なく高速伝播。
  - **鉄球転がし (`ball_run`)**、**シーソー (`seesaw`)**、**中央タワー崩壊 (`tower_collapse`)**、**フィナーレ紙吹雪 (`confetti`)** を専用ギミックソルバーで演出。
- **4 つのカメラモード**:
  - `TV中継` (`1`): コース上の `CameraCue` に応じて自動カット割り・スローモーションを演出。
  - `追従` (`2`): 先頭ドミノの斜め後方を追うドローン視点。
  - `俯瞰` (`3`): 分岐や巨大壁画の全景を見渡す天井俯瞰視点。
  - `自由` (`4`): `OrbitControls` による自由な回転・パン・ズーム。
- **2 つの番組ルール**:
  - `パーフェクト鑑賞` (`perfect`): 最後まで確実に倒れ切る鑑賞モード。
  - `ハプニング特番` (`happening`): 難所で連鎖が途中停止し、クリック／Space キーで押し直して救済する特番モード。
- **テレビ特番風 HUD & Web Audio サウンド**:
  - `LIVE` バッジ、第 1〜6 関門テロップ、デジタル倒壊カウンター、アナウンサー実況テロップ、チャプタージャンプ付き進行バー、HUD ON/OFF 切替。
  - Web Audio API による木製ドミノ打撃音・高密度波音レイヤー・カウントダウン／ファンファーレ・BGM（`full` / `domino_only` / `mute` 切替）。

## コースプリセット

| プリセット ID | コース名 | 規模・時間目安 | 内容 |
| :--- | :--- | :--- | :--- |
| `full-special` | **王道特番フルコース** | 約 10,200 枚 / 約 210 秒 | Zone 1〜6（12 連シンクロ分岐、立体階段＆スカイブリッジ、鉄球＆シーソー、12 重スパイラル＆タワー崩壊、富士山と桜の巨大壁画） |
| `quick-highlights` | **サクッと見どころコース** | 約 2,500 枚 / 約 70 秒 | 全ギミックのハイライトとコンパクト富士壁画を手軽に体験 |
| `mural-showcase` | **フィナーレ壁画特化コース** | 約 5,300 枚 / 約 95 秒 | 短い導入から「富士山と桜」＆「祝・制覇花火」の W 巨大壁画を鑑賞 |

## 操作方法・ショートカット

- **スタート / レスキュー**: 画面の最初の 1 枚（または停止箇所）をクリック／長押しドラッグ、HUD ボタン、または `Space`
- **一時停止 / 再開**: `Space`（進行中 / 一時停止中）
- **カメラ切替**: `1` (TV中継) / `2` (追従) / `3` (俯瞰) / `4` (自由)
- **リセット**: `R`
- **HUD 表示切替**: `H`
- **速度切替・チャプタージャンプ・コース選択・音量切替**: 下部 `ControlDock` から操作可能

## 技術スタック

- **Frontend**: React 18 / TypeScript / Vite
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`) / `lucide-react`
- **3D Engine**: Three.js (`InstancedMesh`, `OrbitControls`, `PCFSoftShadowMap`, `ACESFilmicToneMapping`)
- **State**: Zustand (`src/store/useBroadcastStore.ts`)
- **Audio**: Web Audio API (`src/audio/AudioEngine.ts`)
- **Hosting**: Cloudflare Workers Static Assets (`wrangler.jsonc`)

## アーキテクチャ概要

```text
src/
├── types/domino.ts                  # コアデータモデル・イベント型・CommandHandlers 定義
├── store/useBroadcastStore.ts       # 番組状態・テレメトリ・HUD/エンジン間ブリッジ
├── course/
│   ├── murals/muralData.ts          # 富士山と桜・祝花火・ミニ富士のドット絵マトリクス
│   ├── generators/segments.ts       # 6ゾーン & ギミック用コースビルダー
│   ├── presets/                     # fullCourse / quickCourse / muralCourse
│   └── index.ts                     # COURSE_PRESETS / buildCourse()
├── engine/
│   ├── SimulationEngine.ts          # ハイブリッド連鎖物理・BroadcastEvent 発行
│   ├── GimmickSolver.ts             # 鉄球・シーソー・タワー崩壊・紙吹雪ソルバー
│   └── CameraDirector.ts            # TV 自動中継・追従・俯瞰・スローモーション制御
├── audio/AudioEngine.ts             # Web Audio API 連鎖打撃音・SE・BGM 合成
└── components/
    ├── scene/
    │   ├── VenueBuilder.ts          # 体育館木目床・コートライン・トラス照明・コース小道具
    │   └── DominoCanvas.tsx         # Three.js 描画ループ & エンジン統合
    └── hud/
        ├── BroadcastHud.tsx         # LIVE ロゴ・エリアバナー・倒壊カウンター
        ├── CommentaryBar.tsx        # 実況テロップ・ハプニング救済バナー
        ├── ControlDock.tsx          # 進行バー・チャプター・カメラ・速度・プリセット選択
        ├── StartOverlay.tsx         # スタート前誘導 & PUSH ゲージ
        └── ResultModal.tsx          # 完走リザルト & リプレイ導線
```

## ローカル開発・デプロイ

```bash
# 依存パッケージのインストール
npm install

# 開発サーバー起動
npm run dev

# 型チェック
npm run typecheck

# プロダクションビルド
npm run build

# ローカルプレビュー
npm run preview

# Cloudflare Workers へデプロイ
npm run deploy
```
