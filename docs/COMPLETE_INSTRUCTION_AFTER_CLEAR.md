# 競合検出システム実装の完全指示書（/clear後用）

## 🎯 本日の実装目標
アイデアITカレッジ阿蘇の2025年度後期時間割において、全教師の制約条件を実装し、物理的に不可能な競合箇所を可視化する「要調整リスト」機能を構築する。

## 📋 前提条件
1. **プロジェクトパス**: `/Users/kikuchikenji/claude-code-projects/timetable-app/`
2. **作業ブランチ**: `conflict-detection`を作成して作業
3. **教師制約データ**: `/docs/019_TEACHERS_MASTER_2025H2_FROM_CSV.md`に全教師の制約が記載
4. **開発サーバー**: `npm run dev`で起動（http://localhost:5173）

## 🔄 実装方針の重要な変更点
```
従来の方針: 制約を満たすように調整 → 物理的に不可能で挫折
新方針: 全制約を入力 → 競合を許容 → 要調整リストとして可視化 → 学校側で講師と交渉
```

## 📚 理解すべき特殊な制約条件

### 1. コンビ授業（同時間帯に2つの選択授業）
```typescript
// Essential English と ビジネス日本語は同じ時間帯に実施
// 学生は どちらか一方を選択して受講
木曜1限: Essential English I (夏井) ⇔ ビジネス日本語 I (松永)
木曜2限: Essential English II (夏井) ⇔ ビジネス日本語 II (副島)
```

### 2. 共同授業（2人の教師が同時に教える）
```typescript
// クリエイティブコミュニケーションラボ
// 鈴木俊良 + 宮嵜真由美が共同で担当
// 全学年合同（IT1年、IT2年、TD1年、TD2年）が「たかねこ」教室に集合
```

### 3. Fiona先生の特殊制約（月曜補填）
```typescript
// 木曜3限は実際は13:15開始（15分遅れ）
// 16週 × 15分 = 240分の不足
// 月曜日に補填授業を3コマ設定する必要あり
// 3限(75分)×2 + 4限(90分)×1 = 240分
```

### 4. 連続授業の制約
```typescript
// 同じ日程（連続コマ）の意味：
// 例1: 孫寧平先生
//   - オブジェクト指向プログラミング（IT1年）: 火曜3限
//   - Webアプリ開発（IT2年）: 火曜4限
//   → 同じ火曜日の3-4限で連続実施

// 例2: 森田典子先生
//   - 進級制作（IT1年）: 水曜2限
//   - 卒業制作（IT2年）: 水曜3-4限
//   → 同じ水曜日に連続で実施
```

### 5. 鈴木俊良先生の確定スケジュール
```typescript
// デザインとプレゼンテーション（全16コマ）
const suzukiFixedSchedule = [
  { week: 2, date: '10/15', day: '水', periods: ['3限', '4限'] },
  { week: 3, date: '10/22', day: '水', periods: ['3限', '4限'] },
  { week: 4, date: '10/29', day: '水', periods: ['3限', '4限'] },
  // ... 合計16コマ
  { week: 15, date: '01/19', day: '月', periods: ['3限', '4限'] }, // 注意：月曜日
  { week: 16, date: '01/21', day: '水', periods: ['3限', '4限'] }
];
```

## 🏗️ 実装アーキテクチャ

### Phase 0: 確定スケジュール配置
```typescript
// 日付まで決まっている授業を最優先で配置
// 例: 鈴木先生のデザインとプレゼンテーション
// 例: 井手先生の11/28(金)1限
// 例: 田上先生の10/22(水)3-4限
```

### Phase 1: 全学年合同科目
```typescript
// 4グループ全員が同じ教室に集まる授業
// クリエイティブコミュニケーションラボ（鈴木・宮嵜）
// 次世代地域リーダー学（井手）
// SNS/PR実践（廣瀬）
// 地域課題実践プロジェクト（久保）
```

### Phase 2: 共通科目（学年単位）
```typescript
// 同学年が同時に受ける授業
// コンビ授業の実装が重要
// Essential English ⇔ ビジネス日本語
// グローバルスタディーズ、ビジネス実務など
```

### Phase 3: 専門科目（グループ個別）
```typescript
// 各グループ独自の専門授業
// IT1年: プログラミング基礎、データベース概論など
// IT2年: 生成AI開発、Webアプリ開発など
// TD1年: Business English、Webデザインなど
// TD2年: 観光ビジネスDX、卒業プロジェクトなど
```

## 📐 競合検出システムの実装

### 1. データ構造
```typescript
interface ScheduleConflict {
  id: string;
  type: 'teacher' | 'classroom' | 'group';
  week: number;
  date: string;
  dayOfWeek: string;
  period: string;
  conflicts: {
    teacher?: {
      id: string;
      name: string;
      subjects: string[];
    }[];
    classroom?: {
      id: string;
      name: string;
    }[];
  };
  severity: 'high' | 'medium' | 'low';
  message: string;
  suggestions?: string[];
}
```

### 2. 実装ファイル

#### A. `/src/utils/conflictDetector.ts`
```typescript
export class ConflictDetector {
  detectAllConflicts(
    schedule: Map<string, GeneratedEntry[]>,
    teachers: Teacher[],
    classrooms: Classroom[],
    subjects: Subject[]
  ): ScheduleConflict[] {
    // 全競合を検出
    // 教師の重複、教室の重複、グループの重複をチェック
  }
}
```

#### B. `/src/utils/adjustmentListGenerator.ts`
```typescript
export class AdjustmentListGenerator {
  generateList(conflicts: ScheduleConflict[]): AdjustmentRequiredList {
    // 要調整リストを生成
    // 教師別、時間帯別にグループ化
    // 優先度順にソート
  }
}
```

#### C. `/src/components/ConflictIndicator.tsx`
```typescript
export const ConflictIndicator: React.FC<{
  conflicts: ScheduleConflict[];
  onResolve: (conflictId: string) => void;
}> = ({ conflicts, onResolve }) => {
  // 競合箇所に⚠️マークを表示
  // クリックで詳細表示
  // ドラッグ&ドロップで調整可能
}
```

### 3. autoScheduleGenerator.tsの修正方針
```typescript
// 既存のcheckTeacherConstraintsを修正
// 競合を「エラー」ではなく「警告」として扱う
// 同じ時間に複数配置を許可し、conflictフラグを追加

private generateWithConflicts(options: GenerationOptions): {
  schedule: Map<string, GeneratedEntry[]>;
  conflicts: ScheduleConflict[];
} {
  // 制約チェックを緩和
  // 競合があってもスケジュールに追加
  // 競合情報を別途記録
}
```

## 🎨 UI表示の実装

### 競合セルの表示
```css
.conflict-cell {
  background: linear-gradient(135deg, #fee2e2 0%, #fecaca 100%);
  border: 2px solid #ef4444;
  position: relative;
}

.conflict-indicator {
  position: absolute;
  top: 2px;
  right: 2px;
  background: #dc2626;
  color: white;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: bold;
  content: "⚠️ 要調整";
}
```

### 要調整パネル
```typescript
const ConflictPanel = () => (
  <div className="conflict-panel">
    <h3>📋 要調整リスト（{conflicts.length}件）</h3>
    <div className="conflict-summary">
      <p>🔴 重要度[高]: {highConflicts.length}件</p>
      <p>🟡 重要度[中]: {mediumConflicts.length}件</p>
      <p>🟢 重要度[低]: {lowConflicts.length}件</p>
    </div>
    <div className="conflict-list">
      {conflicts.map(conflict => (
        <ConflictCard key={conflict.id} conflict={conflict} />
      ))}
    </div>
    <button onClick={exportConflicts}>
      📥 Excelで出力
    </button>
  </div>
);
```

## 📊 実装手順（具体的なステップ）

### Step 1: ブランチ作成と基盤準備
```bash
cd /Users/kikuchikenji/claude-code-projects/timetable-app
git checkout -b conflict-detection
npm run dev
```

### Step 2: 型定義の追加
`/src/types/index.ts`に競合関連の型を追加

### Step 3: 競合検出エンジンの実装
1. `/src/utils/conflictDetector.ts`を作成
2. 教師重複、教室重複、グループ重複の検出ロジック実装
3. 重要度判定アルゴリズムの実装

### Step 4: autoScheduleGenerator.tsの修正
1. 既存の制約チェックを緩和
2. 競合を許容してスケジュール生成
3. 競合情報を返すように修正

### Step 5: UI統合
1. `ConflictIndicator.tsx`コンポーネント作成
2. `SemesterTimetable.tsx`に競合表示を統合
3. CSSで視覚的な競合表示を実装

### Step 6: Excel出力機能
1. `/src/utils/conflictExporter.ts`を作成
2. 要調整リストのExcel出力実装

### Step 7: テストとデバッグ
1. 全科目が時間割に配置されているか確認
2. 競合が正しく検出されているか確認
3. ドラッグ&ドロップで調整可能か確認

## 🚨 重要な確認事項

### 制約の優先順位
1. **確定** → 絶対に守る（変更不可）
2. **NG** → 絶対に避ける（その時間帯は使用しない）
3. **希望** → できる限り考慮（競合時は妥協可能）
4. **補足** → 参考情報として活用

### 全科目の配置確認
- 科目管理タブにある全科目が時間割に出力されること
- 漏れがないようにログで確認
- 配置できなかった科目はエラーリストに追加

### 競合の扱い
- 競合は「エラー」ではなく「調整が必要な箇所」として扱う
- 日本語で分かりやすい説明を表示
- 学校側の担当者が講師と交渉しやすい形式で出力

## 🎯 成功基準
1. **全科目配置**: 科目管理の全科目が時間割上に存在
2. **競合検出**: 100%の競合を漏れなく検出
3. **視覚的表示**: 一目で競合箇所が分かる
4. **調整可能**: ドラッグ&ドロップで手動調整可能
5. **Excel出力**: 学校側が講師と交渉できる形式のレポート

## 📝 補足情報
- 教師名は敬称付き（〇〇先生）で表示
- 競合箇所は赤色系、通常は緑色系で表示
- パフォーマンス目標: 19週×4グループを3秒以内で処理

---

この指示書に従って実装を進めれば、競合を許容しつつ全科目を配置し、学校側が講師と調整できる実用的なシステムが構築できます。