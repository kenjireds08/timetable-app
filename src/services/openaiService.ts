import OpenAI from 'openai';
import { Teacher, Subject, Classroom, ScheduleEntry, Group } from '../types';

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

export interface TimetableGenerationRequest {
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  groups: Group[];
  existingSchedule: ScheduleEntry[];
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
   - 連続授業制限: 連続して担当できる授業数

2. 教室制約
   - 容量: 学生数を超えてはいけない
   - 設備: 必要な設備がある教室のみ使用可能

3. 科目制約
   - 合同授業: 複数グループが同時に受講（同じ教師・教室）
   - コンビ授業: 同じ時限に別々の授業を実施（学生が選択）
   - 共通授業: 同学年の複数グループが同時受講
   - 順序制約: A→B→Cの順で実施

## 出力形式
JSON形式で以下の構造を返してください：
{
  "schedule": [配置した授業エントリの配列],
  "conflicts": [解決できなかったバッティングの配列],
  "suggestions": [調整提案の文字列配列]
}

## 重要な注意事項
- バッティングを最小限に抑えつつ、全科目を配置
- 物理的に不可能な配置（同じ教師が同時に別科目、同じ教室を同時に別科目で使用）は避ける
- ただし、合同授業・共通授業・コンビ授業の場合は、同じ教師が複数グループを担当可能
- 解決できないバッティングは明確に報告し、調整案を提示`;
}

function createUserPrompt(request: TimetableGenerationRequest): string {
  const { teachers, subjects, classrooms, groups, existingSchedule, startDate, endDate, holidays } = request;

  // 既存スケジュールのマップを作成
  const scheduleMap = new Map<string, ScheduleEntry[]>();
  existingSchedule.forEach(entry => {
    const key = `${entry.timeSlot.week}-${entry.timeSlot.day}-${entry.timeSlot.period}`;
    if (!scheduleMap.has(key)) {
      scheduleMap.set(key, []);
    }
    scheduleMap.get(key)!.push(entry);
  });

  return `以下の条件で時間割を作成してください：

## 基本情報
- 期間: ${startDate} 〜 ${endDate}
- 休日: ${holidays.join(', ')}
- グループ: ${groups.map(g => `${g.id}(${g.name})`).join(', ')}

## 教師情報
${teachers.map(t => {
  const constraints = t.constraints;
  return `- ${t.name} (${t.type})
  確定: ${constraints?.fixed?.map(f => `${f.day}${f.period}限`).join(', ') || 'なし'}
  NG: ${constraints?.unavailable?.map(u => `${u.day}${u.period}限`).join(', ') || 'なし'}
  希望: ${constraints?.preferred?.map(p => `${p.day}${p.period}限`).join(', ') || 'なし'}
  最大授業数/日: ${constraints?.maxClassesPerDay || '制限なし'}`;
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
    return `  - ${groups.find(g => g.id === e.groupId)?.name}: ${subject?.name} (${teacher?.name}, ${classroom?.name})`;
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