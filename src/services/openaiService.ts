import OpenAI from 'openai';
import type { Teacher, Subject, Classroom, ScheduleEntry, Group, DayOfWeek, TimeSlotPeriod } from '../types';

// OpenAI クライアントの初期化
const apiKey = import.meta.env.VITE_OPENAI_API_KEY;
const model = import.meta.env.VITE_OPENAI_MODEL || 'gpt-4o-mini';

let openai: OpenAI | null = null;

if (apiKey && apiKey !== 'sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx') {
  openai = new OpenAI({
    apiKey: apiKey,
    dangerouslyAllowBrowser: true // ブラウザからの直接呼び出しを許可（開発環境のみ推奨）
  });
}

// AI用の拡張型（groupIdとweekを含む）
interface ScheduleEntryWithGroup extends Omit<ScheduleEntry, 'timeSlot'> {
  groupId?: string;
  timeSlot: {
    week?: number;
    day?: DayOfWeek;
    date?: string;
    dayOfWeek?: DayOfWeek;
    period: TimeSlotPeriod;
  };
}

export interface TimetableGenerationRequest {
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  groups: Group[];
  existingSchedule: ScheduleEntryWithGroup[];
  startDate: string;
  endDate: string;
  holidays: string[];
}

export interface TimetableGenerationResponse {
  schedule: ScheduleEntry[];
  conflicts: ConflictInfo[];
  suggestions: string[];
}

export interface ConflictInfo {
  type: 'teacher' | 'classroom';
  resourceId: string;
  resourceName: string;
  conflictingEntries: ScheduleEntry[];
  suggestedResolution?: string;
}

function createSystemPrompt(): string {
  return `あなたは専門学校の時間割作成AIアシスタントです。
以下の制約条件を考慮して、最適な時間割を作成してください：

## 制約条件
1. 教師制約
   - 確定: その曜日・時限に必ず配置
   - NG: その曜日・時限には配置不可
   - 希望: 可能な限りその曜日・時限に配置
   - 最大授業数: 1日の授業数上限
   - 詳細: 教師ごとの特殊な条件や補足情報を必ず考慮

2. 連続授業の扱い
   - 「連続」「2コマ続き」と記載がある場合は必ず連続配置
   - 例：「火曜3-4限連続」なら火曜3限と4限に連続配置
   - 同じ教師の異なる科目を連続配置する場合も考慮

3. 教室制約
   - 各科目の「使用可能教室」リストに基づいて配置
   - 同じ日時に同じ教室を複数科目で使用不可
   - 合同授業の場合のみ、同じ教室を共有可能

4. 科目制約
   - 合同授業: 複数グループが同時に同じ教師・教室で受講
   - コンビ授業: 同時限に別々の授業（学生が選択）
   - 共通授業: 同学年の複数グループが同時受講
   - 科目ごとの教師指定を厳守（共同授業の場合は主担当を優先）

5. 詳細情報の解釈
   - 教師の「詳細」フィールドに記載された特殊条件を必ず読み取り遵守
   - 「月曜で補填」「15分遅れ」などの特殊事情も考慮
   - 科目ごとの担当教師の違いを正確に理解

## 出力形式
JSON形式で以下の構造を返してください：
{
  "schedule": [配置した授業エントリの配列],
  "conflicts": [解決できなかったバッティングの配列],
  "suggestions": [調整提案の文字列配列]
}

## 重要な注意事項
- バッティングを最小限に抑えつつ、全科目を配置
- 教師バッティング: 同じ教師が同時に異なる科目を担当は不可
- 教室バッティング: 同じ教室を同時に異なる科目で使用は不可
- ただし、合同授業・共通授業・コンビ授業は例外として扱う
- 解決できないバッティングは明確に報告し、具体的な調整案を提示
- 教師の詳細情報に記載された特殊条件を最優先で考慮`;
}

function createUserPrompt(request: TimetableGenerationRequest): string {
  const { teachers, subjects, classrooms, groups, existingSchedule, startDate, endDate, holidays } = request;

  // 既存スケジュールのマップを作成
  const scheduleMap = new Map<string, ScheduleEntryWithGroup[]>();
  existingSchedule.forEach(entry => {
    if (entry.timeSlot && entry.timeSlot.week && (entry.timeSlot.day || entry.timeSlot.dayOfWeek)) {
      const day = entry.timeSlot.day || entry.timeSlot.dayOfWeek;
      const key = `${entry.timeSlot.week}-${day}-${entry.timeSlot.period}`;
      if (!scheduleMap.has(key)) {
        scheduleMap.set(key, []);
      }
      scheduleMap.get(key)!.push(entry);
    }
  });

  return `以下の条件で時間割を作成してください：

## 基本情報
- 期間: ${startDate} 〜 ${endDate}
- 休日: ${holidays.join(', ')}
- グループ: ${groups.map(g => `${g.id}(${g.name})`).join(', ')}

## 教師情報
${teachers.map(t => {
  const constraints = t.constraints;
  let confirmedStr = 'なし';
  let ngStr = 'なし';
  let preferredStr = 'なし';
  let detailsStr = '';
  
  // 確定情報の整理
  if (constraints?.confirmed) {
    const items = [];
    if (constraints.confirmed.days) {
      items.push(`曜日: ${constraints.confirmed.days.join(', ')}`);
    }
    if (constraints.confirmed.periods) {
      if (Array.isArray(constraints.confirmed.periods)) {
        items.push(`時限: ${constraints.confirmed.periods.join(', ')}`);
      }
    }
    confirmedStr = items.join(', ') || 'なし';
  }
  
  // NG情報の整理
  if (constraints?.unavailable) {
    const items = [];
    if (constraints.unavailable.days) {
      items.push(`曜日: ${constraints.unavailable.days.join(', ')}`);
    }
    if (constraints.unavailable.periods) {
      const periods = constraints.unavailable.periods;
      if (typeof periods === 'object' && !Array.isArray(periods)) {
        // 曜日ごとの時限指定
        const dayPeriods = Object.entries(periods).map(([day, ps]) => 
          `${day}: ${Array.isArray(ps) ? ps.flat().join(',') : ps}`
        );
        items.push(dayPeriods.join(', '));
      } else if (Array.isArray(periods)) {
        items.push(`時限: ${periods.join(', ')}`);
      }
    }
    ngStr = items.join(', ') || 'なし';
  }
  
  // 希望情報の整理
  if (constraints?.preferred) {
    const items = [];
    if (constraints.preferred.days) {
      items.push(`曜日: ${constraints.preferred.days.join(', ')}`);
    }
    if (constraints.preferred.periods) {
      const periods = constraints.preferred.periods;
      if (typeof periods === 'object' && !Array.isArray(periods)) {
        // 曜日ごとの時限指定
        const dayPeriods = Object.entries(periods).map(([day, ps]) => 
          `${day}: ${Array.isArray(ps) ? ps.flat().join(',') : ps}`
        );
        items.push(dayPeriods.join(', '));
      }
    }
    if (constraints.preferred.consecutivePeriods) {
      items.push(`連続: ${constraints.preferred.consecutivePeriods.map(cp => cp.join('-')).join(', ')}`);
    }
    preferredStr = items.join(', ') || 'なし';
  }
  
  // 詳細情報
  if (constraints?.specialNotes) {
    detailsStr = `\n  詳細: ${constraints.specialNotes}`;
  }
  
  return `- ${t.name} (${t.type})
  確定: ${confirmedStr}
  NG: ${ngStr}
  希望: ${preferredStr}
  最大授業数/日: ${constraints?.maxClassesPerDay || '制限なし'}${detailsStr}`;
}).join('\n')}

## 科目情報
${subjects.map(s => {
  const teachers = s.teacherIds.map(id => request.teachers.find(t => t.id === id)?.name).join(', ');
  return `- ${s.name}
  教師: ${teachers}
  対象: ${s.department} ${s.grade}
  総コマ数: ${s.totalClasses}
  タイプ: ${s.lessonType}
  使用可能教室: ${s.availableClassroomIds.join(', ')}`;
}).join('\n')}

## 教室情報
${classrooms.map(c => `- ${c.name}: 容量${c.capacity}人, 設備[${c.equipment.join(', ')}]`).join('\n')}

## 既存のスケジュール（固定済み）
${Array.from(scheduleMap.entries()).map(([key, entries]) => {
  const [week, day, period] = key.split('-');
  return `週${week} ${day} ${period}限:
${entries.map(e => {
    const subject = subjects.find(s => s.id === e.subjectId);
    const teacher = teachers.find(t => t.id === e.teacherId);
    const classroom = classrooms.find(c => c.id === e.classroomId);
    // グループ名を取得（groupIdがある場合は使用、なければdepartmentとgradeから推測）
    const groupName = e.groupId 
      ? groups.find(g => g.id === e.groupId)?.name || `${e.department} ${e.grade}`
      : `${e.department} ${e.grade}`;
    return `  - ${groupName}: ${subject?.name} (${teacher?.name}, ${classroom?.name})`;
  }).join('\n')}`;
}).join('\n\n')}

上記の情報を基に、残りの科目を最適に配置してください。
バッティングが避けられない場合は、その詳細と調整案を提示してください。`;
}

export async function generateTimetableWithAI(
  request: TimetableGenerationRequest
): Promise<TimetableGenerationResponse> {
  if (!openai) {
    throw new Error('OpenAI APIキーが設定されていません。.env.localファイルにVITE_OPENAI_API_KEYを設定してください。');
  }

  try {
    const completion = await openai.chat.completions.create({
      model: model,
      messages: [
        { role: 'system', content: createSystemPrompt() },
        { role: 'user', content: createUserPrompt(request) }
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' }
    });

    const responseText = completion.choices[0]?.message?.content;
    if (!responseText) {
      throw new Error('AIからの応答が空でした');
    }

    const response = JSON.parse(responseText) as TimetableGenerationResponse;
    
    // レスポンスの検証
    if (!response.schedule || !Array.isArray(response.schedule)) {
      response.schedule = [];
    }
    if (!response.conflicts || !Array.isArray(response.conflicts)) {
      response.conflicts = [];
    }
    if (!response.suggestions || !Array.isArray(response.suggestions)) {
      response.suggestions = [];
    }

    return response;
  } catch (error) {
    console.error('OpenAI API エラー:', error);
    throw new Error(`時間割生成に失敗しました: ${error instanceof Error ? error.message : '不明なエラー'}`);
  }
}

export function isOpenAIConfigured(): boolean {
  return !!openai;
}