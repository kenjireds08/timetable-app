import * as XLSX from 'xlsx';
import type { ScheduleConflict, AdjustmentRequiredList } from '../types';
import type { GeneratedEntry } from './autoScheduleGenerator';

export class ConflictExporter {
  /**
   * 競合レポートをExcelファイルとして出力
   */
  static exportConflictReport(
    schedule: Map<string, GeneratedEntry[]>,
    conflicts: ScheduleConflict[],
    adjustmentList: AdjustmentRequiredList,
    filename: string = 'conflict_report.xlsx'
  ): void {
    const workbook = XLSX.utils.book_new();

    // 1. サマリーシート
    this.addSummarySheet(workbook, conflicts, adjustmentList);

    // 2. 教師別競合シート
    this.addTeacherConflictsSheet(workbook, adjustmentList);

    // 3. 時間帯別競合シート
    this.addTimeSlotConflictsSheet(workbook, adjustmentList);

    // 4. 詳細競合リストシート
    this.addDetailedConflictsSheet(workbook, conflicts);

    // 5. 時間割シート（競合箇所マーク付き）
    this.addTimetableSheet(workbook, schedule, conflicts);

    // ファイル出力
    XLSX.writeFile(workbook, filename);
    console.log(`📊 競合レポートを出力しました: ${filename}`);
  }

  /**
   * サマリーシートを追加
   */
  private static addSummarySheet(
    workbook: XLSX.WorkBook,
    conflicts: ScheduleConflict[],
    adjustmentList: AdjustmentRequiredList
  ): void {
    const summaryData = [
      ['競合検出レポート サマリー'],
      [],
      ['生成日時', new Date().toLocaleString('ja-JP')],
      [],
      ['📊 概要'],
      ['総競合数', conflicts.length],
      ['要調整教師数', adjustmentList.items.length],
      [],
      ['🔴 重要度別内訳'],
      ['高（教師重複）', conflicts.filter(c => c.severity === 'high').length],
      ['中（教室重複）', conflicts.filter(c => c.severity === 'medium').length],
      ['低（その他）', conflicts.filter(c => c.severity === 'low').length],
      [],
      ['📌 最も調整が必要な教師（上位5名）'],
      ['教師名', '競合数', '高重要度', '中重要度', '低重要度']
    ];

    // 上位5名の教師を追加
    const topTeachers = adjustmentList.items.slice(0, 5);
    topTeachers.forEach(teacher => {
      summaryData.push([
        teacher.teacherName,
        teacher.totalConflicts,
        teacher.highSeverityCount,
        teacher.mediumSeverityCount,
        teacher.lowSeverityCount
      ]);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(summaryData);
    
    // 列幅設定
    worksheet['!cols'] = [
      { wch: 30 },
      { wch: 15 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 }
    ];

    XLSX.utils.book_append_sheet(workbook, worksheet, 'サマリー');
  }

  /**
   * 教師別競合シートを追加
   */
  private static addTeacherConflictsSheet(
    workbook: XLSX.WorkBook,
    adjustmentList: AdjustmentRequiredList
  ): void {
    const headers = ['教師名', '総競合数', '高重要度', '中重要度', '低重要度', '主な競合時間帯'];
    const data = [headers];

    adjustmentList.items.forEach(item => {
      const mainConflicts = item.conflicts.slice(0, 3).map(c => 
        `第${c.week}週 ${c.dayOfWeek}曜${c.period}`
      ).join(', ');

      data.push([
        item.teacherName,
        item.totalConflicts,
        item.highSeverityCount,
        item.mediumSeverityCount,
        item.lowSeverityCount,
        mainConflicts
      ]);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    // 列幅設定
    worksheet['!cols'] = [
      { wch: 20 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 50 }
    ];

    // ヘッダーのスタイル設定
    const headerRange = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
    for (let col = headerRange.s.c; col <= headerRange.e.c; col++) {
      const cellAddress = XLSX.utils.encode_cell({ r: 0, c: col });
      if (worksheet[cellAddress]) {
        worksheet[cellAddress].s = {
          fill: { fgColor: { rgb: "E5E7EB" } },
          font: { bold: true }
        };
      }
    }

    XLSX.utils.book_append_sheet(workbook, worksheet, '教師別競合');
  }

  /**
   * 時間帯別競合シートを追加
   */
  private static addTimeSlotConflictsSheet(
    workbook: XLSX.WorkBook,
    adjustmentList: AdjustmentRequiredList
  ): void {
    const headers = ['週', '曜日', '時限', '競合数', '競合タイプ', '関係教師', '詳細'];
    const data = [headers];

    // 時間帯別にソート
    const sortedSlots = Array.from(adjustmentList.byTimeSlot.entries())
      .sort((a, b) => a[0].localeCompare(b[0]));

    sortedSlots.forEach(([slotKey, conflicts]) => {
      const [week, day, period] = slotKey.replace('W', '').split('-');
      
      conflicts.forEach(conflict => {
        const teachers = conflict.conflicts.teacher?.map(t => t.name).join(', ') || '';
        const typeLabel = conflict.type === 'teacher' ? '教師重複' : 
                          conflict.type === 'classroom' ? '教室重複' : 'その他';
        
        data.push([
          `第${week}週`,
          day,
          period,
          conflicts.length,
          typeLabel,
          teachers,
          conflict.message
        ]);
      });
    });

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    // 列幅設定
    worksheet['!cols'] = [
      { wch: 10 },
      { wch: 8 },
      { wch: 8 },
      { wch: 8 },
      { wch: 12 },
      { wch: 30 },
      { wch: 60 }
    ];

    XLSX.utils.book_append_sheet(workbook, worksheet, '時間帯別競合');
  }

  /**
   * 詳細競合リストシートを追加
   */
  private static addDetailedConflictsSheet(
    workbook: XLSX.WorkBook,
    conflicts: ScheduleConflict[]
  ): void {
    const headers = ['ID', '週', '日付', '曜日', '時限', 'タイプ', '重要度', 'メッセージ', '提案'];
    const data = [headers];

    conflicts.forEach(conflict => {
      data.push([
        conflict.id,
        `第${conflict.week}週`,
        conflict.date || '',
        conflict.dayOfWeek,
        conflict.period,
        conflict.type,
        conflict.severity,
        conflict.message,
        conflict.suggestions?.join(' / ') || ''
      ]);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    
    // 列幅設定
    worksheet['!cols'] = [
      { wch: 30 },
      { wch: 10 },
      { wch: 12 },
      { wch: 8 },
      { wch: 8 },
      { wch: 10 },
      { wch: 8 },
      { wch: 60 },
      { wch: 50 }
    ];

    // 重要度によって行の背景色を設定
    const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
    for (let row = 1; row <= range.e.r; row++) {
      const severityCell = worksheet[XLSX.utils.encode_cell({ r: row, c: 6 })];
      if (severityCell) {
        const bgColor = severityCell.v === 'high' ? 'FFE2E2' :
                       severityCell.v === 'medium' ? 'FFF3CD' :
                       severityCell.v === 'low' ? 'D4EDDA' : 'FFFFFF';
        
        for (let col = 0; col <= range.e.c; col++) {
          const cellAddress = XLSX.utils.encode_cell({ r: row, c: col });
          if (worksheet[cellAddress]) {
            worksheet[cellAddress].s = {
              fill: { fgColor: { rgb: bgColor } }
            };
          }
        }
      }
    }

    XLSX.utils.book_append_sheet(workbook, worksheet, '詳細競合リスト');
  }

  /**
   * 時間割シート（競合マーク付き）を追加
   */
  private static addTimetableSheet(
    workbook: XLSX.WorkBook,
    schedule: Map<string, GeneratedEntry[]>,
    conflicts: ScheduleConflict[]
  ): void {
    // グループごとにシートを作成
    const groups = [
      { id: 'it-1', name: 'IT1年' },
      { id: 'it-2', name: 'IT2年' },
      { id: 'design-1', name: 'TD1年' },
      { id: 'design-2', name: 'TD2年' }
    ];

    groups.forEach(group => {
      const groupSchedule = schedule.get(group.id) || [];
      
      // 19週分のデータを準備
      const weeks = 19;
      const headers = ['週/曜日時限', ...['月', '火', '水', '木', '金'].flatMap(day => 
        ['1限', '2限', '3限', '4限'].map(period => `${day}${period}`)
      )];
      
      const data = [headers];

      for (let week = 1; week <= weeks; week++) {
        const weekRow = [`第${week}週`];
        
        ['月', '火', '水', '木', '金'].forEach(day => {
          ['1限', '2限', '3限', '4限'].forEach(period => {
            const entries = groupSchedule.filter(e => 
              e.timeSlot.week === week &&
              e.timeSlot.dayOfWeek === day &&
              e.timeSlot.period === period
            );

            if (entries.length === 0) {
              weekRow.push('');
            } else if (entries.length === 1) {
              const entry = entries[0];
              const cellValue = entry.isConflict ? 
                `⚠️ ${entry.subjectName}\n${entry.teacherName}` :
                `${entry.subjectName}\n${entry.teacherName}`;
              weekRow.push(cellValue);
            } else {
              // 複数エントリー（バッティング）
              const cellValue = entries.map(e => 
                `⚠️ ${e.subjectName}(${e.teacherName})`
              ).join('\n');
              weekRow.push(cellValue);
            }
          });
        });
        
        data.push(weekRow);
      }

      const worksheet = XLSX.utils.aoa_to_sheet(data);
      
      // 列幅設定
      worksheet['!cols'] = [
        { wch: 10 },
        ...Array(20).fill({ wch: 25 })
      ];

      // 競合セルに背景色を設定
      const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
      for (let row = 1; row <= range.e.r; row++) {
        for (let col = 1; col <= range.e.c; col++) {
          const cellAddress = XLSX.utils.encode_cell({ r: row, c: col });
          const cell = worksheet[cellAddress];
          if (cell && cell.v && cell.v.toString().includes('⚠️')) {
            cell.s = {
              fill: { fgColor: { rgb: 'FFE2E2' } },
              font: { color: { rgb: 'DC2626' } }
            };
          }
        }
      }

      XLSX.utils.book_append_sheet(workbook, worksheet, `時間割_${group.name}`);
    });
  }

  /**
   * 簡易競合リストをテキスト形式で出力
   */
  static exportConflictText(
    conflicts: ScheduleConflict[],
    adjustmentList: AdjustmentRequiredList
  ): string {
    let output = '='.repeat(60) + '\n';
    output += '📋 競合検出レポート\n';
    output += '='.repeat(60) + '\n\n';
    
    output += `生成日時: ${new Date().toLocaleString('ja-JP')}\n\n`;
    
    output += '【概要】\n';
    output += `・総競合数: ${conflicts.length}件\n`;
    output += `・要調整教師数: ${adjustmentList.items.length}名\n\n`;
    
    output += '【重要度別内訳】\n';
    output += `・高（教師重複）: ${conflicts.filter(c => c.severity === 'high').length}件\n`;
    output += `・中（教室重複）: ${conflicts.filter(c => c.severity === 'medium').length}件\n`;
    output += `・低（その他）: ${conflicts.filter(c => c.severity === 'low').length}件\n\n`;
    
    output += '-'.repeat(60) + '\n\n';
    
    output += '【要調整教師リスト（上位10名）】\n\n';
    
    adjustmentList.items.slice(0, 10).forEach((item, index) => {
      output += `${index + 1}. ${item.teacherName}先生\n`;
      output += `   競合数: ${item.totalConflicts}件 `;
      output += `(高:${item.highSeverityCount} 中:${item.mediumSeverityCount} 低:${item.lowSeverityCount})\n`;
      
      // 主な競合を表示
      item.conflicts.slice(0, 3).forEach(conflict => {
        output += `   - 第${conflict.week}週 ${conflict.dayOfWeek}曜${conflict.period}: `;
        output += `${conflict.message}\n`;
      });
      output += '\n';
    });
    
    output += '='.repeat(60) + '\n';
    
    return output;
  }
}