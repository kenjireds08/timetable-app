import type { 
  Teacher, 
  Subject, 
  Classroom, 
  ScheduleConflict, 
  ConflictSeverity 
} from '../types';
import type { GeneratedEntry } from './autoScheduleGenerator';

export class ConflictDetector {
  private teachers: Map<string, Teacher>;
  private subjects: Map<string, Subject>;
  private classrooms: Map<string, Classroom>;

  constructor(
    teachers: Teacher[], 
    subjects: Subject[], 
    classrooms: Classroom[]
  ) {
    this.teachers = new Map(teachers.map(t => [t.id, t]));
    this.subjects = new Map(subjects.map(s => [s.id, s]));
    this.classrooms = new Map(classrooms.map(c => [c.id, c]));
  }

  /**
   * 全ての競合を検出
   */
  detectAllConflicts(
    schedule: Map<string, GeneratedEntry[]>
  ): ScheduleConflict[] {
    const conflicts: ScheduleConflict[] = [];
    const processedSlots = new Set<string>();

    // 時間スロット毎にエントリーをグループ化
    const entriesByTimeSlot = new Map<string, GeneratedEntry[]>();
    
    schedule.forEach((entries, groupId) => {
      entries.forEach(entry => {
        const slotKey = `${entry.timeSlot.week}-${entry.timeSlot.dayOfWeek}-${entry.timeSlot.period}`;
        if (!entriesByTimeSlot.has(slotKey)) {
          entriesByTimeSlot.set(slotKey, []);
        }
        entriesByTimeSlot.get(slotKey)!.push(entry);
      });
    });

    // 各時間スロットで競合をチェック
    entriesByTimeSlot.forEach((entries, slotKey) => {
      const [weekStr, dayOfWeek, period] = slotKey.split('-');
      const week = parseInt(weekStr);
      
      // 教師の競合をチェック（同一教師が複数授業を持つ場合）
      const teacherConflicts = this.detectTeacherConflicts(entries, week, dayOfWeek, period);
      conflicts.push(...teacherConflicts);
      
      // 教室の競合をチェック（同一教室が複数授業で使用される場合）
      const classroomConflicts = this.detectClassroomConflicts(entries, week, dayOfWeek, period);
      conflicts.push(...classroomConflicts);
    });

    return conflicts;
  }

  /**
   * 教師の競合を検出
   */
  private detectTeacherConflicts(
    entries: GeneratedEntry[],
    week: number,
    dayOfWeek: string,
    period: string
  ): ScheduleConflict[] {
    const conflicts: ScheduleConflict[] = [];
    const teacherGroups = new Map<string, GeneratedEntry[]>();

    // 教師ごとにエントリーをグループ化
    entries.forEach(entry => {
      if (!teacherGroups.has(entry.teacherId)) {
        teacherGroups.set(entry.teacherId, []);
      }
      teacherGroups.get(entry.teacherId)!.push(entry);
    });

    // 同一教師が複数の授業を持つ場合は競合（ただし合同・共通授業は除く）
    teacherGroups.forEach((teacherEntries, teacherId) => {
      if (teacherEntries.length > 1) {
        const teacher = this.teachers.get(teacherId);
        const date = teacherEntries[0].timeSlot.date;
        
        // 同じ科目の複数エントリーか確認（合同授業・共通授業の場合）
        const uniqueSubjects = new Set(teacherEntries.map(e => e.subjectId));
        if (uniqueSubjects.size === 1) {
          // 同じ科目が複数グループに配置されている = 合同授業または共通授業
          return; // 競合ではない
        }
        
        // コンビ授業の場合も競合としない
        const isComboLesson = teacherEntries.every(e => {
          const subject = this.subjects.get(e.subjectId);
          return subject?.lessonType === 'コンビ授業';
        });
        
        if (!isComboLesson) {
          conflicts.push({
            id: `teacher-conflict-${teacherId}-w${week}-${dayOfWeek}-${period}`,
            type: 'teacher',
            week,
            date,
            dayOfWeek,
            period,
            conflicts: {
              teacher: [{
                id: teacherId,
                name: teacher?.name || '不明',
                subjects: teacherEntries.map(e => e.subjectName)
              }]
            },
            severity: 'high', // 教師の競合は重要度高
            message: `${teacher?.name || '不明'}先生が同時に複数の授業（${teacherEntries.map(e => e.subjectName).join('、')}）を担当しています`,
            suggestions: [
              `いずれかの授業を別の時間帯に移動してください`,
              `代替教師の検討をお願いします`
            ]
          });

          // 該当エントリーに競合フラグを追加
          teacherEntries.forEach(entry => {
            entry.isConflict = true;
            entry.conflictReason = '教師の重複';
          });
        }
      }
    });

    return conflicts;
  }

  /**
   * 教室の競合を検出
   */
  private detectClassroomConflicts(
    entries: GeneratedEntry[],
    week: number,
    dayOfWeek: string,
    period: string
  ): ScheduleConflict[] {
    const conflicts: ScheduleConflict[] = [];
    const classroomGroups = new Map<string, GeneratedEntry[]>();

    // 教室ごとにエントリーをグループ化
    entries.forEach(entry => {
      if (!classroomGroups.has(entry.classroomId)) {
        classroomGroups.set(entry.classroomId, []);
      }
      classroomGroups.get(entry.classroomId)!.push(entry);
    });

    // 同一教室が複数の授業で使用される場合は競合
    classroomGroups.forEach((classroomEntries, classroomId) => {
      if (classroomEntries.length > 1) {
        const classroom = this.classrooms.get(classroomId);
        const date = classroomEntries[0].timeSlot.date;
        
        // 同じ科目IDの複数エントリーか確認（合同・共通・コンビ授業の場合）
        const uniqueSubjects = new Set(classroomEntries.map(e => e.subjectId));
        if (uniqueSubjects.size === 1) {
          // 同じ科目が複数グループに配置されている = 合同・共通・コンビ授業
          console.log(`✅ 教室 ${classroom?.name}: 同一科目の複数グループ配置（合同/共通/コンビ）のため競合なし`);
          return; // 競合ではない
        }
        
        // 合同授業の場合は競合としない（科目名に[合同]が含まれる）
        const isJointLesson = classroomEntries.every(e => {
          const subject = this.subjects.get(e.subjectId);
          return subject?.lessonType === '合同' || 
                 subject?.grade === '全学年' ||
                 e.subjectName.includes('[合同]');
        });
        
        // 共通科目の場合も競合としない（科目名に[共通]が含まれる）
        const isCommonLesson = classroomEntries.every(e => {
          const subject = this.subjects.get(e.subjectId);
          return subject?.department === '共通' || 
                 e.subjectName.includes('[共通]');
        });
        
        // コンビ授業の場合も競合としない
        const isComboLesson = classroomEntries.every(e => {
          const subject = this.subjects.get(e.subjectId);
          return subject?.lessonType === 'コンビ授業' || 
                 e.subjectName.includes('[コンビ]');
        });
        
        // 合同・共通・コンビ授業でない場合のみ競合として扱う
        if (!isJointLesson && !isCommonLesson && !isComboLesson) {
          conflicts.push({
            id: `classroom-conflict-${classroomId}-w${week}-${dayOfWeek}-${period}`,
            type: 'classroom',
            week,
            date,
            dayOfWeek,
            period,
            conflicts: {
              classroom: [{
                id: classroomId,
                name: classroom?.name || '不明',
                subjects: classroomEntries.map(e => e.subjectName)
              }]
            },
            severity: 'medium', // 教室の競合は重要度中
            message: `${classroom?.name || '不明'}教室が同時に複数の授業（${classroomEntries.map(e => e.subjectName).join('、')}）で使用されています`,
            suggestions: [
              `いずれかの授業を別の教室に変更してください`,
              `時間帯の調整を検討してください`
            ]
          });

          // 該当エントリーに競合フラグを追加
          classroomEntries.forEach(entry => {
            entry.isConflict = true;
            entry.conflictReason = entry.conflictReason ? 
              `${entry.conflictReason}、教室の重複` : '教室の重複';
          });
        } else {
          console.log(`✅ 教室 ${classroom?.name}: 合同/共通/コンビ授業のため競合として扱わない`);
        }
      }
    });

    return conflicts;
  }

  /**
   * 競合の重要度を判定
   */
  determineSeverity(conflict: ScheduleConflict): ConflictSeverity {
    // 教師の競合は最も重要
    if (conflict.type === 'teacher') {
      return 'high';
    }
    
    // 教室の競合は中程度
    if (conflict.type === 'classroom') {
      // 大教室（たかねこホール等）の競合は重要度高
      const classroomName = conflict.conflicts.classroom?.[0]?.name || '';
      if (classroomName.includes('たかねこ') || classroomName.includes('ホール')) {
        return 'high';
      }
      return 'medium';
    }
    
    // その他は低
    return 'low';
  }

  /**
   * 競合の解決提案を生成
   */
  generateSuggestions(conflict: ScheduleConflict): string[] {
    const suggestions: string[] = [];
    
    if (conflict.type === 'teacher') {
      const teacherName = conflict.conflicts.teacher?.[0]?.name || '該当教師';
      suggestions.push(
        `${teacherName}先生のスケジュール調整が必要です`,
        `代替教師の検討をご検討ください`,
        `授業時間の変更を${teacherName}先生と相談してください`
      );
    } else if (conflict.type === 'classroom') {
      const classroomName = conflict.conflicts.classroom?.[0]?.name || '該当教室';
      suggestions.push(
        `${classroomName}以外の教室への変更を検討してください`,
        `時間帯をずらすことで解決可能です`,
        `オンライン授業への切り替えも検討してください`
      );
    }
    
    return suggestions;
  }

  /**
   * 競合エントリーにマークを付ける
   */
  markConflictEntries(
    schedule: Map<string, GeneratedEntry[]>,
    conflicts: ScheduleConflict[]
  ): void {
    conflicts.forEach(conflict => {
      const slotKey = `${conflict.week}-${conflict.dayOfWeek}-${conflict.period}`;
      
      schedule.forEach((entries) => {
        entries.forEach(entry => {
          const entrySlotKey = `${entry.timeSlot.week}-${entry.timeSlot.dayOfWeek}-${entry.timeSlot.period}`;
          
          if (entrySlotKey === slotKey) {
            // 教師の競合
            if (conflict.type === 'teacher' && 
                conflict.conflicts.teacher?.some(t => t.id === entry.teacherId)) {
              entry.isConflict = true;
              entry.conflictReason = '教師の競合あり';
            }
            
            // 教室の競合
            if (conflict.type === 'classroom' && 
                conflict.conflicts.classroom?.some(c => c.id === entry.classroomId)) {
              entry.isConflict = true;
              entry.conflictReason = entry.conflictReason ? 
                `${entry.conflictReason}、教室の競合あり` : '教室の競合あり';
            }
          }
        });
      });
    });
  }
}