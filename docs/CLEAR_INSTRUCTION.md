# /clear後の実装指示

アイデアITカレッジ阿蘇の時間割自動生成システムで、競合検出システムを実装してください。

## 【重要な前提】
- 教師の制約条件が物理的に成立しない可能性があることを前提とする
- 競合は「エラー」ではなく「要調整箇所」として扱う
- 学校側が講師と交渉するための材料を提供することが目的
- 科目管理タブの全科目を必ず時間割に配置する（バッティング許容）

## 【作業内容】
1. 以下のファイルを順番に読み込んでください：
   - `/Users/kikuchikenji/claude-code-projects/timetable-app/docs/000_PROJECT_STATUS.md` - プロジェクトの現状
   - `/Users/kikuchikenji/claude-code-projects/timetable-app/docs/019_TEACHERS_MASTER_2025H2_FROM_CSV.md` - 全教師の制約条件（最新）
   - `/Users/kikuchikenji/claude-code-projects/timetable-app/docs/COMPLETE_INSTRUCTION_AFTER_CLEAR.md` - 実装の詳細指示

2. 読み込んだ指示書に完全に従って実装を進めてください

3. ブランチは `conflict-detection` を作成して使用

4. 開発サーバーは `npm run dev` で起動

## 【特に理解すべき複雑な制約】
- **コンビ授業**: Essential EnglishとビジネスOur日本語は同時間帯に実施（学生が選択）
- **Fiona先生**: 木曜3限の15分遅れ×16週=240分を月曜3コマで補填
- **連続授業**: 「同じ日程（連続コマ）」は同じ曜日の連続した時限で実施
  - 孫先生: オブジェクト指向プログラミング → Webアプリ開発（連続）
  - 森田先生: 進級制作 → 卒業制作（連続）
- **共同授業**: クリエイティブコミュニケーションラボは鈴木・宮嵜が共同担当

## 【期待する成果物】
1. 競合検出エンジン（ConflictDetector）
2. 要調整リスト自動生成（AdjustmentListGenerator）
3. 視覚的な競合表示UI（⚠️マーク、赤枠表示）
4. Excel形式の競合レポート出力
5. ドラッグ&ドロップでの手動調整機能

## 【成功基準】
- 全科目が時間割上に配置されている
- 競合箇所が赤色で視覚的に分かる
- 要調整リストがExcelで出力できる
- 日本語で分かりやすい説明が表示される

よろしくお願いします。