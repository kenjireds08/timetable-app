import type { 
  ScheduleConflict, 
  AdjustmentRequiredList, 
  AdjustmentRequiredItem 
} from '../types';

export class AdjustmentListGenerator {
  /**
   * 競合から要調整リストを生成
   */
  generateList(conflicts: ScheduleConflict[]): AdjustmentRequiredList {
    const byTeacher = new Map<string, AdjustmentRequiredItem>();
    const byTimeSlot = new Map<string, ScheduleConflict[]>();

    // 競合を教師別・時間帯別にグループ化
    conflicts.forEach(conflict => {
      // 時間帯別にグループ化
      const timeSlotKey = `W${conflict.week}-${conflict.dayOfWeek}-${conflict.period}`;
      if (!byTimeSlot.has(timeSlotKey)) {
        byTimeSlot.set(timeSlotKey, []);
      }
      byTimeSlot.get(timeSlotKey)!.push(conflict);

      // 教師別にグループ化（教師の競合のみ）
      if (conflict.type === 'teacher' && conflict.conflicts.teacher) {
        conflict.conflicts.teacher.forEach(teacher => {
          if (!byTeacher.has(teacher.id)) {
            byTeacher.set(teacher.id, {
              teacherId: teacher.id,
              teacherName: teacher.name,
              conflicts: [],
              totalConflicts: 0,
              highSeverityCount: 0,
              mediumSeverityCount: 0,
              lowSeverityCount: 0
            });
          }
          
          const item = byTeacher.get(teacher.id)!;
          item.conflicts.push(conflict);
          item.totalConflicts++;
          
          // 重要度別にカウント
          switch (conflict.severity) {
            case 'high':
              item.highSeverityCount++;
              break;
            case 'medium':
              item.mediumSeverityCount++;
              break;
            case 'low':
              item.lowSeverityCount++;
              break;
          }
        });
      }
    });

    // アイテムをリスト化（重要度の高い順にソート）
    const items = Array.from(byTeacher.values()).sort((a, b) => {
      // 高重要度の競合が多い順
      if (a.highSeverityCount !== b.highSeverityCount) {
        return b.highSeverityCount - a.highSeverityCount;
      }
      // 中重要度の競合が多い順
      if (a.mediumSeverityCount !== b.mediumSeverityCount) {
        return b.mediumSeverityCount - a.mediumSeverityCount;
      }
      // 総競合数が多い順
      return b.totalConflicts - a.totalConflicts;
    });

    return {
      items,
      totalConflicts: conflicts.length,
      byTeacher,
      byTimeSlot
    };
  }

  /**
   * 要調整リストを人間が読みやすい形式で出力
   */
  formatForDisplay(list: AdjustmentRequiredList): string {
    let output = '📋 要調整リスト\n';
    output += '='.repeat(50) + '\n\n';
    
    output += `📊 概要\n`;
    output += `総競合数: ${list.totalConflicts}件\n`;
    output += `要調整教師数: ${list.items.length}名\n\n`;
    
    if (list.items.length === 0) {
      output += '✅ 競合はありません\n';
      return output;
    }
    
    output += '🔴 優先度別内訳\n';
    const highCount = list.items.reduce((sum, item) => sum + item.highSeverityCount, 0);
    const mediumCount = list.items.reduce((sum, item) => sum + item.mediumSeverityCount, 0);
    const lowCount = list.items.reduce((sum, item) => sum + item.lowSeverityCount, 0);
    
    output += `  高: ${highCount}件（教師の重複など）\n`;
    output += `  中: ${mediumCount}件（教室の重複など）\n`;
    output += `  低: ${lowCount}件（その他）\n\n`;
    
    output += '-'.repeat(50) + '\n\n';
    
    // 教師別の詳細
    output += '👥 教師別調整必要事項\n\n';
    
    list.items.forEach((item, index) => {
      output += `${index + 1}. ${item.teacherName}先生\n`;
      output += `   競合数: ${item.totalConflicts}件 `;
      output += `(高:${item.highSeverityCount} 中:${item.mediumSeverityCount} 低:${item.lowSeverityCount})\n`;
      
      // 競合の詳細
      item.conflicts.forEach(conflict => {
        output += `   - 第${conflict.week}週 ${conflict.dayOfWeek}曜${conflict.period}\n`;
        output += `     ${conflict.message}\n`;
        if (conflict.suggestions && conflict.suggestions.length > 0) {
          output += `     💡 提案: ${conflict.suggestions[0]}\n`;
        }
      });
      output += '\n';
    });
    
    output += '-'.repeat(50) + '\n\n';
    
    // 時間帯別の詳細
    output += '🕐 時間帯別競合状況\n\n';
    
    const sortedTimeSlots = Array.from(list.byTimeSlot.entries()).sort((a, b) => {
      // 週番号、曜日、時限の順でソート
      return a[0].localeCompare(b[0]);
    });
    
    sortedTimeSlots.forEach(([timeSlotKey, timeSlotConflicts]) => {
      const [week, day, period] = timeSlotKey.replace('W', '').split('-');
      output += `第${week}週 ${day}曜${period}: ${timeSlotConflicts.length}件の競合\n`;
      
      timeSlotConflicts.forEach(conflict => {
        const icon = conflict.severity === 'high' ? '🔴' : 
                     conflict.severity === 'medium' ? '🟡' : '🟢';
        output += `  ${icon} ${conflict.message}\n`;
      });
      output += '\n';
    });
    
    return output;
  }

  /**
   * 調整優先順位を計算
   */
  calculatePriority(item: AdjustmentRequiredItem): number {
    // 高重要度を最優先（×10ポイント）
    // 中重要度は次（×5ポイント）
    // 低重要度は最後（×1ポイント）
    return item.highSeverityCount * 10 + 
           item.mediumSeverityCount * 5 + 
           item.lowSeverityCount;
  }

  /**
   * 最も調整が必要な教師を取得
   */
  getMostCriticalTeachers(list: AdjustmentRequiredList, limit: number = 5): AdjustmentRequiredItem[] {
    return list.items
      .sort((a, b) => this.calculatePriority(b) - this.calculatePriority(a))
      .slice(0, limit);
  }

  /**
   * 最も競合の多い時間帯を取得
   */
  getMostConflictedTimeSlots(list: AdjustmentRequiredList, limit: number = 10): Array<{
    timeSlot: string;
    conflicts: ScheduleConflict[];
    count: number;
  }> {
    return Array.from(list.byTimeSlot.entries())
      .map(([timeSlot, conflicts]) => ({
        timeSlot,
        conflicts,
        count: conflicts.length
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * 解決提案をまとめて生成
   */
  generateResolutionSuggestions(list: AdjustmentRequiredList): string[] {
    const suggestions: string[] = [];
    
    // 最も問題のある教師について提案
    const criticalTeachers = this.getMostCriticalTeachers(list, 3);
    if (criticalTeachers.length > 0) {
      suggestions.push('📌 優先対応が必要な教師:');
      criticalTeachers.forEach(teacher => {
        suggestions.push(`  - ${teacher.teacherName}先生: ${teacher.totalConflicts}件の競合があります`);
      });
    }
    
    // 最も競合の多い時間帯について提案
    const conflictedSlots = this.getMostConflictedTimeSlots(list, 5);
    if (conflictedSlots.length > 0) {
      suggestions.push('\n📌 競合が集中している時間帯:');
      conflictedSlots.forEach(slot => {
        const [week, day, period] = slot.timeSlot.replace('W', '').split('-');
        suggestions.push(`  - 第${week}週 ${day}曜${period}: ${slot.count}件の競合`);
      });
    }
    
    // 一般的な解決策の提案
    suggestions.push('\n💡 解決のための一般的な提案:');
    suggestions.push('  1. 非常勤講師の出勤日調整');
    suggestions.push('  2. 代替教室の確保');
    suggestions.push('  3. オンライン授業への一部切り替え');
    suggestions.push('  4. 授業時間の分散化（集中している時間帯の解消）');
    
    return suggestions;
  }
}