# THE 史上最大ドミノ倒し 〜超長尺・特番シミュレーター〜

日本のテレビ特別番組の「大スケール・ドミノ倒し」をブラウザ上でリアルタイム 3D 鑑賞できる Web アプリケーションです。デフォルトの **「ドミノ建築・世界遺産大崩壊」（床上・壁画 10,151 枚 ＋ 崩壊する木製ドミノ建造物 2,739 ブロック / 全 8 関門）** をはじめ、計 5 種類のコースで巨大建造物崩壊・3D 立体ミニギミック・世界遺産ジオラマ・4,200 枚の富士山パノラマ壁画を、面取り木製ドミノと物理的に自然な連鎖挙動で楽しめます。

- **Live Demo (Cloudflare Workers)**: https://domino-tv-show.enjoy-kyousin.workers.dev
- **GitHub Repository**: https://github.com/kjmanz/domino-tv-show

## 主な機能

- **3D 屋外パビリオン & 風景テーマ (`昼` / `夕暮れ` / `夜`)**:
  - 開放的な木製展示テラス＆石灰岩プロムナードを囲む、パノラマスカイドーム・流れる雲・遠景の山並み＆冠雪の富士山・渓谷湖・松＆桜公園・石灯籠・舞い散る桜の花びら（`SceneryBuilder`）。
  - `カメラ調整` パネル内の `風景` セレクターで **`昼` (`day`) / `夕暮れ` (`sunset`) / `夜` (`night`)** をリアルタイム切替（空模様・太陽／月・長影・石灯籠の灯りが連動）。
- **面取り木製ドミノ & 6 種の物理崩壊カラクリ / 世界遺産ランドマーク**:
  - Three.js の `THREE.InstancedMesh` と面取り加工ジオメトリ＋木目バンプマップにより、10,000〜19,000 枚超の木製ドミノをリアルな質感で描画。
  - `MechanismBuilder` & 二段階物理ソルバー（`GimmickSolver`）による **6 種の物理カラクリ崩壊ギミック**（`button_hammer` スイッチ連動ハンマー、`spring_piston` バネ式ピストン、`wrecking_ball` 鉄球クレーン、`catapult_boulder` カタパルト投石、`battering_ram` 破城槌、`drop_weight_pulley` 滑車落とし錘）が実ブロック座標 `impactLocalPos` に合わせて正確に命中し、作動→衝撃→連鎖崩壊をリアルに演出（専用駆動音＋木製崩壊音付き）。
  - **8 大ドミノ建造物連続崩壊**（京都の大鳥居・五重塔・姫路城・ギザの大ピラミッド・ローマのコロッセオ・パリの凱旋門・エッフェル塔・東京タワー、計 2,739 ブロック）および `LandmarkBuilder` による 19 種の建築ジオラマ 58 基（`world-heritage` コース）。
- **物理リアリズム & 立体ミニハイライト**:
  - 二分木 Y 字分岐・合流（`addMultiLaneSection`）、スパイラル越え木製立体高架橋（`addSpiralAndTower`）、斜め V 字フィーダーバーからの壁画一斉倒し（`addMural`）により平面上の不自然な交差や重なりを排除。
  - 各関門の 3D 立体ギミック（`WaveHill` 二連ウェーブヒル、3D 8の字立体交差 `CrossoverBridge`、6 レーン段差ウェーブ壁 `SpeedWaveWall`、全方位対応 `StaircaseBridgeRamp`・`BallRun`・`Seesaw`）と、隣枚間隔に応じた幾何学的寄りかかり停止角＋硬木マイクロバウンスを演出。
- **4 つのカメラモード & リアルタイム「カメラ調整」パネル**:
  - `おまかせ` (`1`): コース上の `CameraCue` に応じて自動カット割り・スローモーションを演出。
  - `追従` (`2`): 先頭ドミノの斜め後方を追うドローン視点。
  - `俯瞰` (`3`): 分岐や巨大壁画の全景を見渡す天井俯瞰視点。
  - `自由` (`4`): `OrbitControls` による自由な回転・パン・ズーム。
  - **カメラ調整パネル**: 5 つのワンクリックプリセット（`標準` / `ローアングル` / `正面` / `横追跡` / `ワイド`）、リアルタイムスライダー（`距離`・`高さ`・`角度`・`画角 (FOV)`・`追従スピード`）、`風景` テーマ切替（`昼` / `夕暮れ` / `夜`）、`自動スロー` ON/OFF、さらに `自由` モード以外での**マウスホイールズーム**に対応。
- **スムーズ再生速度調整 (`0.2x–4.0x`) & インタラクティブシークバー**:
  - スライダーによる無段階調整に加え、`0.5x` / `1x` / `2x` / `4x` プリセットやキーボードショートカットでテンポを自在に変更。
  - 下部のプログレスバーはクリック＆ドラッグで前後シーク（早送り／巻き戻し）に対応し、ホバー／ドラッグ中に進行率・予想倒壊枚数・対応ゾーン名のライブプレビューツールチップを表示。
- **邪魔しないミニマル UI & Web Audio サウンド**:
  - 実況テロップや派手な番組ロゴを排し、左上のコース切替ピル、右上の倒壊数・タイムピル、下部の半透明コントロールバー、ワンクリックの UI 非表示 (`H`) を採用。
  - Web Audio API による木製ドミノ打撃音・高密度波音レイヤー・BGM（デフォルト `domino_only`、`full` / `mute` 切替可）。

## コースプリセット

| プリセット ID | コース名 | 規模・時間目安 | 内容 |
| :--- | :--- | :--- | :--- |
| `domino-monuments` | **ドミノ建築・世界遺産大崩壊**（デフォルト） | **10,151 枚 ＋ 2,739 建造物ブロック** / 約 320 秒 | **全 8 関門**: ①京都の大鳥居＆WaveHill＆シーソー → ②8の字立体交差＆京都・五重塔＆SpeedWaveWall → ③立体階段＆姫路城 → ④鉄球＆ギザの大ピラミッド → ⑤SpeedWaveWall＆ローマのコロッセオ → ⑥鉄球＆パリの凱旋門 → ⑦立体階段＆エッフェル塔（スロー演出）→ ⑧WaveHill＆東京タワー（スロー演出）＋ 4,200 枚富士山パノラマ壁画 |
| `world-heritage` | **世界遺産＆日本名所ツアー** | **19,202 枚** / **58 ランドマーク** / 約 360 秒 | **全 8 関門**: ①京都（千本鳥居・祇園・五重塔）→ ②姫路城＆立体階段＆スカイブリッジ → ③欧州旧市街＆運河 → ④ローマ（コロッセオ・水道橋・パルテノン神殿）→ ⑤パリ（凱旋門 8 レーン・エッフェル塔）→ ⑥エジプト（ピラミッド＆オベリスク）→ ⑦タージマハル＆万里の長城＆スパイラル崩壊 → ⑧東京タワー＆高層ビル群＋4,200 枚富士山パノラマ壁画 |
| `full-special` | **王道特番フルコース** | 10,052 枚 / 約 210 秒 | Zone 1〜6（12 連 Y 字シンクロ分岐、立体階段＆スカイブリッジ、鉄球＆シーソー、12 重スパイラル＆立体高架橋＆タワー崩壊、V 字フィーダー富士山と桜壁画） |
| `quick-highlights` | **サクッと見どころコース** | 2,615 枚 / 約 70 秒 | 全ギミックのハイライトとコンパクト富士壁画を手軽に体験 |
| `mural-showcase` | **フィナーレ壁画特化コース** | 5,492 枚 / 約 95 秒 | 短い導入から「富士山と桜」＆「祝・制覇花火」の W 巨大壁画を鑑賞 |

## 操作方法・ショートカット

- **スタート / レスキュー**: 画面の最初の 1 枚をクリック／長押しドラッグ、`スタート` ボタン、または `Space`
- **一時停止 / 再開**: `Space`（進行中 / 一時停止中）
- **早送り / 巻き戻し（シーク）**: 下部シークバーをクリック／ドラッグ、または `→` (`+5%`) / `←` (`-5%`) キー
- **再生速度調整**: `-` / `[` (`-0.25x`)、`+` / `=` / `]` (`+0.25x`)、または下部バーのスライダー・プリセット (`0.2x–4.0x`)
- **カメラ切替 & ズーム**: `1` (おまかせ) / `2` (追従) / `3` (俯瞰) / `4` (自由)、マウスホイールで距離ズーム（`自由` モード時は Orbit ズーム）
- **リセット**: `R`
- **UI 表示切替**: `H`
- **チャプタージャンプ・コース選択・カメラ調整・音量切替**: 下部 `ControlDock` / 左上ピルから操作可能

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
│   ├── murals/muralData.ts          # 富士山パノラマ(84×50)・富士山と桜・祝花火・ミニ富士壁画
│   ├── generators/segments.ts       # マルチゾーン & ギミック用コースビルダー
│   ├── presets/                     # dominoMonumentsCourse / worldHeritageCourse / fullCourse / quickCourse / muralCourse
│   └── index.ts                     # COURSE_PRESETS / buildCourse()
├── engine/
│   ├── SimulationEngine.ts          # ハイブリッド連鎖物理・BroadcastEvent 発行
│   ├── GimmickSolver.ts             # 6種崩壊カラクリ二段階物理・8大建造物・鉄球・シーソー・紙吹雪
│   └── CameraDirector.ts            # 自動カメラワーク・追従・俯瞰・スローモーション制御
├── audio/AudioEngine.ts             # Web Audio API 連鎖打撃音・カラクリ駆動音・SE・BGM 合成
└── components/
    ├── scene/
    │   ├── SceneryBuilder.ts        # パノラマ空・雲・遠景富士＆山並み・湖・桜公園・石灯籠
    │   ├── MechanismBuilder.ts      # 6種の3D物理カラクリ装置（ハンマー/ピストン/鉄球/投石/破城槌/滑車）
    │   ├── LandmarkBuilder.ts       # 19種・58基の世界遺産＆日本名所3Dジオラマ生成
    │   ├── VenueBuilder.ts          # 開放木製展示テラス・石灰岩プロムナード・昼/夕暮れ/夜ライティング
    │   └── DominoCanvas.tsx         # Three.js 描画ループ & エンジン統合
    └── hud/
        ├── BroadcastHud.tsx         # 左上コース切替ピル・右上倒壊数/タイマー
        ├── ControlDock.tsx          # 進行バー・Zone ドット・速度スライダー・カメラ調整・音量
        ├── StartOverlay.tsx         # 下部スタート誘導ピル & PUSH ゲージ
        └── ResultModal.tsx          # ミニマル完走モーダル & リプレイ導線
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
