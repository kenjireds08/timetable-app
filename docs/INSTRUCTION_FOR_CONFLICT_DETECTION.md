# 競合検出システム実装の完全指示書

## 🎯 目的
アイデアITカレッジ阿蘇の時間割作成において、教師の制約条件が物理的に成立しない箇所を明確に洗い出し、学校側が講師と交渉するための「要調整リスト」を自動生成する。

## 📋 前提条件
1. **プロジェクトパス**: `/Users/kikuchikenji/claude-code-projects/timetable-app/`
2. **作業ブランチ**: `conflict-detection`
3. **教師制約データ**: `/docs/019_TEACHERS_MASTER_2025H2_FROM_CSV.md`に全教師の必須要望が記載
4. **開発サーバー**: `npm run dev`で起動済み（http://localhost:5173）

## 🔄 実装方針
```
従来: 制約を満たすように調整 → 物理的に不可能
新方針: 全制約を入力 → 競合を検出 → 要調整リストとして可視化
```

## 📐 システム設計

### 1. データ構造
```typescript
// 競合情報を保持する型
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
      capacity: number;
    }[];
    group?: {
      id: string;
      name: string;
    }[];
  };
  severity: 'high' | 'medium' | 'low';  // 重要度
  message: string;  // 日本語の説明
  suggestions?: string[];  // 調整案
}

// 要調整リスト
interface AdjustmentRequiredList {
  generatedAt: string;
  totalConflicts: number;
  conflictsByTeacher: Map<string, ScheduleConflict[]>;
  conflictsByTimeSlot: Map<string, ScheduleConflict[]>;
  criticalConflicts: ScheduleConflict[];  // 優先対応が必要
}
```

### 2. 実装する機能

#### A. 競合検出エンジン (`src/utils/conflictDetector.ts`)
```typescript
export class ConflictDetector {
  // 全教師の制約を一括チェック
  detectAllConflicts(
    schedule: Map<string, GeneratedEntry[]>,
    teachers: Teacher[],
    classrooms: Classroom[],
    subjects: Subject[]
  ): ScheduleConflict[]
  
  // 教師の重複をチェック
  detectTeacherConflicts(
    teacher: Teacher,
    schedule: Map<string, GeneratedEntry[]>
  ): ScheduleConflict[]
  
  // 教室の重複をチェック
  detectClassroomConflicts(
    classroom: Classroom,
    schedule: Map<string, GeneratedEntry[]>
  ): ScheduleConflict[]
  
  // 競合の重要度を判定
  calculateSeverity(conflict: ScheduleConflict): 'high' | 'medium' | 'low'
  
  // 調整案を生成
  generateSuggestions(conflict: ScheduleConflict): string[]
}
```

#### B. 要調整リスト生成 (`src/utils/adjustmentListGenerator.ts`)
```typescript
export class AdjustmentListGenerator {
  // 要調整リストを生成
  generateList(conflicts: ScheduleConflict[]): AdjustmentRequiredList
  
  // 教師別にグループ化
  groupByTeacher(conflicts: ScheduleConflict[]): Map<string, ScheduleConflict[]>
  
  // 時間帯別にグループ化
  groupByTimeSlot(conflicts: ScheduleConflict[]): Map<string, ScheduleConflict[]>
  
  // 優先度順にソート
  sortByPriority(conflicts: ScheduleConflict[]): ScheduleConflict[]
  
  // 日本語レポートを生成
  generateReport(list: AdjustmentRequiredList): string
}
```

#### C. UI表示コンポーネント (`src/components/ConflictIndicator.tsx`)
```typescript
// 競合表示コンポーネント
export const ConflictIndicator: React.FC<{
  conflicts: ScheduleConflict[];
  onResolve: (conflictId: string) => void;
}> = ({ conflicts, onResolve }) => {
  // 競合箇所に⚠️マークを表示
  // クリックで詳細表示
  // ドラッグ&ドロップで調整可能
}
```

#### D. Excel出力機能 (`src/utils/conflictExporter.ts`)
```typescript
export class ConflictExporter {
  // Excelファイルを生成
  exportToExcel(list: AdjustmentRequiredList): void
  
  // シート1: 競合サマリー
  createSummarySheet(workbook: XLSX.WorkBook, list: AdjustmentRequiredList): void
  
  // シート2: 教師別競合リスト
  createTeacherSheet(workbook: XLSX.WorkBook, list: AdjustmentRequiredList): void
  
  // シート3: 時間帯別競合リスト
  createTimeSlotSheet(workbook: XLSX.WorkBook, list: AdjustmentRequiredList): void
  
  // シート4: 調整提案
  createSuggestionsSheet(workbook: XLSX.WorkBook, list: AdjustmentRequiredList): void
}
```

### 3. autoScheduleGenerator.tsの修正

```typescript
// 既存のgenerateメソッドを修正
generate(options: GenerationOptions): {
  schedule: Map<string, GeneratedEntry[]>;
  conflicts: ScheduleConflict[];  // 追加
  adjustmentList: AdjustmentRequiredList;  // 追加
} {
  // 1. 通常通りスケジュール生成（競合を許容）
  const schedule = this.generateWithConflicts(options);
  
  // 2. 競合を検出
  const detector = new ConflictDetector();
  const conflicts = detector.detectAllConflicts(
    schedule,
    this.teachers,
    this.classrooms,
    this.subjects
  );
  
  // 3. 要調整リストを生成
  const listGenerator = new AdjustmentListGenerator();
  const adjustmentList = listGenerator.generateList(conflicts);
  
  // 4. コンソールに出力
  console.log('🚨 競合検出結果:');
  console.log(`  - 総競合数: ${conflicts.length}`);
  console.log(`  - 重要度[高]: ${conflicts.filter(c => c.severity === 'high').length}`);
  console.log(`  - 重要度[中]: ${conflicts.filter(c => c.severity === 'medium').length}`);
  console.log(`  - 重要度[低]: ${conflicts.filter(c => c.severity === 'low').length}`);
  
  return { schedule, conflicts, adjustmentList };
}

// 競合を許容してスケジュールを生成
private generateWithConflicts(options: GenerationOptions): Map<string, GeneratedEntry[]> {
  // 既存のロジックを修正
  // checkTeacherConstraintsを緩和
  // 同じ時間に複数配置を許可
  // conflictフラグを追加
}
```

### 4. UIの表示変更

```typescript
// SemesterTimetable.tsxの修正
const SemesterTimetable = () => {
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);
  const [showConflictPanel, setShowConflictPanel] = useState(false);
  
  // 競合がある場合の表示
  const renderConflictCell = (entries: SemesterEntry[], conflicts: ScheduleConflict[]) => {
    if (conflicts.length > 0) {
      return (
        <div className="conflict-cell">
          <div className="conflict-indicator">⚠️ 要調整</div>
          {entries.map(entry => (
            <div key={entry.id} className="conflict-entry">
              {entry.subjectName}
              <span className="conflict-teacher">{entry.teacherName}</span>
            </div>
          ))}
        </div>
      );
    }
    // 通常表示
  };
  
  // 要調整パネル
  const ConflictPanel = () => (
    <div className="conflict-panel">
      <h3>📋 要調整リスト（{conflicts.length}件）</h3>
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
}
```

### 5. スタイリング (App.css)

```css
/* 競合表示のスタイル */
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
}

.conflict-entry {
  padding: 4px;
  margin: 2px;
  background: rgba(255, 255, 255, 0.8);
  border-radius: 3px;
  font-size: 11px;
  border-left: 3px solid #ef4444;
}

.conflict-panel {
  position: fixed;
  right: 20px;
  top: 100px;
  width: 400px;
  max-height: 70vh;
  background: white;
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  padding: 20px;
  overflow-y: auto;
  z-index: 1000;
}

.conflict-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 16px 0;
}

.conflict-card {
  background: #fef2f2;
  border: 1px solid #fca5a5;
  border-radius: 8px;
  padding: 12px;
}

.conflict-card.high-severity {
  border-color: #dc2626;
  border-width: 2px;
}

.conflict-card .teacher-name {
  font-weight: bold;
  color: #7f1d1d;
}

.conflict-card .time-slot {
  color: #991b1b;
  font-size: 14px;
  margin: 4px 0;
}

.conflict-card .suggestion {
  background: #fef3c7;
  padding: 8px;
  border-radius: 4px;
  margin-top: 8px;
  font-size: 12px;
  color: #78350f;
}
```

## 📊 実装手順

### Step 1: 基盤作成
1. `conflictDetector.ts`を作成
2. `adjustmentListGenerator.ts`を作成
3. `conflictExporter.ts`を作成
4. 型定義を`types/index.ts`に追加

### Step 2: 検出ロジック実装
1. 教師の重複検出
2. 教室の重複検出
3. 重要度判定アルゴリズム
4. 調整案生成ロジック

### Step 3: UI統合
1. `ConflictIndicator.tsx`コンポーネント作成
2. `SemesterTimetable.tsx`に統合
3. 競合パネルの実装
4. スタイル適用

### Step 4: Excel出力
1. xlsxライブラリで出力機能実装
2. 4シート構成のレポート生成
3. 日本語での説明文追加

### Step 5: テスト
1. teachers_formatted_2025H2.mdの全教師を入力
2. 競合が正しく検出されるか確認
3. Excel出力が適切か確認
4. UI表示が分かりやすいか確認

## 🎯 成功基準

1. **競合検出率**: 100%の競合を漏れなく検出
2. **表示**: 一目で競合箇所が分かる
3. **レポート**: 学校側が講師と交渉しやすい形式
4. **調整機能**: ドラッグ&ドロップで簡単に調整可能
5. **パフォーマンス**: 19週×4グループを3秒以内で処理

## 📝 注意事項

- 競合を「エラー」ではなく「調整が必要な箇所」として扱う
- 日本語で分かりやすい説明を表示
- 学校側の担当者（技術者でない）でも理解できるUI
- 講師名は敬称付き（〇〇先生）で表示

## 🚀 開始コマンド

```bash
# 1. プロジェクトディレクトリに移動
cd /Users/kikuchikenji/claude-code-projects/timetable-app

# 2. ブランチ確認
git checkout conflict-detection

# 3. 開発サーバー起動
npm run dev

# 4. 実装開始
# この指示書に従って実装を進める
```

---

この指示書に従って実装すれば、完璧な競合検出システムが構築できます。