import type { Teacher, Subject, Classroom, ScheduleRequest, ScheduleConflict } from '../types';
import { PriorityScheduler } from './priorityScheduler';
import { ConflictDetector } from './conflictDetector';
import { AdjustmentListGenerator } from './adjustmentListGenerator';

export interface GeneratedEntry {
  id: string;
  timeSlot: {
    week: number;
    date: string;
    dayOfWeek: string;
    period: string;
  };
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  classroomId: string;
  classroomName: string;
  isConflict?: boolean;
  conflictReason?: string;
}

interface GenerationOptions {
  startDate: string;
  endDate: string;
  avoidMonday: boolean;
  departments: string[];
  holidays?: string[]; // 休日配列を追加
  scheduleRequests?: ScheduleRequest[]; // スケジュール調整要求を追加
}

export class AutoScheduleGenerator {
  private teachers: Teacher[];
  private subjects: Subject[];
  private classrooms: Classroom[];
  private usedSlots: Set<string>;
  private teacherSchedule: Map<string, Set<string>>;
  private classroomSchedule: Map<string, Set<string>>;
  private holidays: string[]; // 休日配列
  private scheduleRequests: ScheduleRequest[]; // スケジュール調整要求
  private conflictDetector: ConflictDetector; // 競合検出器
  private adjustmentGenerator: AdjustmentListGenerator; // 要調整リスト生成器
  private allowConflicts: boolean = false; // 競合を許容するかどうか

  constructor(teachers: Teacher[], subjects: Subject[], classrooms: Classroom[]) {
    this.teachers = teachers;
    this.subjects = subjects;
    this.classrooms = classrooms;
    this.usedSlots = new Set();
    this.teacherSchedule = new Map();
    this.classroomSchedule = new Map();
    this.holidays = []; // 初期化
    this.scheduleRequests = []; // 初期化
    this.conflictDetector = new ConflictDetector(teachers, subjects, classrooms);
    this.adjustmentGenerator = new AdjustmentListGenerator();
  }

  /**
   * 競合を許容してスケジュールを生成（新メソッド）
   */
  generateWithConflicts(options: GenerationOptions): {
    schedule: Map<string, GeneratedEntry[]>;
    conflicts: ScheduleConflict[];
    adjustmentList: ReturnType<AdjustmentListGenerator['generateList']>;
  } {
    // 競合許容モードを有効化
    this.allowConflicts = true;
    
    // 通常のスケジュール生成
    const schedule = this.generateSchedule(options);
    
    // 競合検出
    const conflicts = this.conflictDetector.detectAllConflicts(schedule);
    
    // 競合箇所にマークを付ける
    this.conflictDetector.markConflictEntries(schedule, conflicts);
    
    // 要調整リストを生成
    const adjustmentList = this.adjustmentGenerator.generateList(conflicts);
    
    // 調整リストの詳細をコンソールに出力
    console.log('\n' + this.adjustmentGenerator.formatForDisplay(adjustmentList));
    
    // 競合許容モードを無効化
    this.allowConflicts = false;
    
    return {
      schedule,
      conflicts,
      adjustmentList
    };
  }

  generateSchedule(options: GenerationOptions): Map<string, GeneratedEntry[]> {
    const schedule = new Map<string, GeneratedEntry[]>();
    const weeks = this.calculateWeeks(options.startDate, options.endDate);
    
    // 休日配列を設定
    this.holidays = options.holidays || [];
    
    // スケジュール調整要求を設定
    this.scheduleRequests = options.scheduleRequests || [];
    console.log('🎌 設定された休日:', this.holidays);
    console.log('📅 設定されたスケジュール調整要求:', this.scheduleRequests);
    
    // 全体初期化（グループ間で教師・教室情報を共有）
    this.teacherSchedule = new Map();
    this.classroomSchedule = new Map();
    this.usedSlots = new Set(); // 全グループ共通のスロット管理
    console.log('🏁 時間割生成開始 - コンビ授業のみ版');
    
    // 教師を制約の厳しさでソート
    const sortedTeachers = PriorityScheduler.sortTeachersByPriority(this.teachers);
    console.log('\n📊 教師優先度ランキング:');
    sortedTeachers.slice(0, 5).forEach((tp, index) => {
      console.log(`  ${index + 1}. ${tp.teacher.name}: 優先度 ${tp.priority} - ${PriorityScheduler.getTeacherConstraintSummary(tp.teacher)}`);
    });
    
    // 固定スケジュール教師を抽出
    const fixedTeachers = PriorityScheduler.getFixedScheduleTeachers(this.teachers);
    if (fixedTeachers.length > 0) {
      console.log('\n🔒 固定スケジュール教師:');
      fixedTeachers.forEach(tp => {
        console.log(`  - ${tp.teacher.name}: ${tp.fixedSchedule?.length}件の固定授業`);
      });
    }
    
    // 各学科・学年グループごとにスケジュールを生成
    const groups = [
      { id: 'it-1', name: 'ITソリューション 1年', department: 'ITソリューション', grade: '1年' },
      { id: 'it-2', name: 'ITソリューション 2年', department: 'ITソリューション', grade: '2年' },
      { id: 'design-1', name: '地域観光デザイン 1年', department: '地域観光デザイン', grade: '1年' },
      { id: 'design-2', name: '地域観光デザイン 2年', department: '地域観光デザイン', grade: '2年' }
    ];

    // 各グループのスケジュールを初期化
    for (const group of groups) {
      schedule.set(group.id, []);
    }

    // Phase 0: 固定スケジュールの事前配置（鈴木先生など）- 一時的に無効
    // console.log('\n🎯 Phase 0: 固定スケジュール教師の事前配置');
    // this.placeFixedSchedules(fixedTeachers, groups, options, schedule);

    // Phase 1: コンビ授業のペア同時配置（最初に配置して1週目から入るようにする）
    console.log('\n🎯 Phase 1: コンビ授業のペア同時配置開始');
    this.placeComboPairs(groups, weeks, options, schedule);
    
    // Phase 2: 全学年（合同）科目の配置 - 一時的に無効
    // console.log('\n🎯 Phase 2: 全学年（合同）科目の配置開始');
    // this.placeJointSubjectsForAllGrades(groups, weeks, options, schedule);
    
    // Phase 3: 共通科目の同学年間での同時配置 - 一時的に無効
    // console.log('\n🎯 Phase 3: 共通科目の同学年合同授業配置開始');
    // this.placeCommonSubjectsSynchronized(groups, weeks, options, schedule);
    
    // Phase 4: 各グループの専門科目配置 - 一時的に無効
    // console.log('\n🎯 Phase 4: 専門科目の個別配置開始');
    // for (const group of groups) {
    //   console.log(`\n📚 ${group.name}の専門科目配置開始`);
    //   const currentSchedule = schedule.get(group.id) || [];
    //   const updatedSchedule = this.generateGroupScheduleSpecialized(group, weeks, options, currentSchedule);
    //   schedule.set(group.id, updatedSchedule);
    //   console.log(`✅ ${group.name}完了: ${updatedSchedule.length}コマ配置`);
    // }

    console.log('\n✨ コンビ授業の配置が完了しました');
    return schedule;
  }

  /**
   * Phase 0: 固定スケジュール教師の事前配置
   * 鈴木先生のような完全固定スケジュールを最初に配置
   */
  private placeFixedSchedules(
    fixedTeachers: any[],
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    options: GenerationOptions,
    schedule: Map<string, GeneratedEntry[]>
  ): void {
    for (const tp of fixedTeachers) {
      if (!tp.fixedSchedule) continue;
      
      console.log(`\n📌 ${tp.teacher.name}の固定スケジュール配置`);
      
      for (const fixed of tp.fixedSchedule) {
        // 該当科目を探す
        const subject = this.subjects.find(s => 
          s.teacherIds.includes(tp.teacher.id) && 
          (s.name.includes('クリエイティブ') || s.name.includes('デザイン') || s.name.includes('プレゼン') || 
           s.name.includes('次世代'))
        );
        
        if (!subject) {
          console.warn(`⚠️ ${tp.teacher.name}の科目が見つかりません`);
          continue;
        }
        
        // 教室を確保（たかねこホールなど大教室優先）
        const classroom = this.classrooms.find(c => c.name === 'たかねこ') || 
                         this.classrooms.find(c => c.capacity && c.capacity >= 60) ||
                         this.classrooms[0];
        
        if (!classroom) {
          console.warn(`⚠️ 教室が見つかりません`);
          continue;
        }
        
        // 時限の処理（複数時限の場合）
        const periods = fixed.period ? 
          fixed.period.split(',').map(p => `${p.trim()}限`) : 
          ['3限', '4限']; // デフォルトは3-4限
        
        for (const period of periods) {
          // 全グループまたは特定グループに配置
          const targetGroups = subject.grade === '全学年' ? groups : 
                              groups.filter(g => g.grade === subject.grade);
          
          for (const group of targetGroups) {
            const entry: GeneratedEntry = {
              id: `${group.id}-${subject.id}-${fixed.week}-${fixed.dayOfWeek}-${period}`,
              timeSlot: {
                week: fixed.week,
                date: fixed.date,
                dayOfWeek: fixed.dayOfWeek,
                period
              },
              subjectId: subject.id,
              subjectName: `${subject.name} [固定]`,
              teacherId: tp.teacher.id,
              teacherName: tp.teacher.name,
              classroomId: classroom.id,
              classroomName: classroom.name
            };
            
            const currentSchedule = schedule.get(group.id) || [];
            currentSchedule.push(entry);
            schedule.set(group.id, currentSchedule);
            
            // スロットを使用中にマーク
            const slotKey = `${group.id}-${fixed.week}-${fixed.dayOfWeek}-${period}`;
            this.usedSlots.add(slotKey);
          }
          
          // 教師・教室スケジュールに追加
          this.addToTeacherSchedule(tp.teacher.id, fixed.week, fixed.dayOfWeek, period);
          this.addToClassroomSchedule(classroom.id, fixed.week, fixed.dayOfWeek, period);
          
          console.log(`✅ ${fixed.date} ${fixed.dayOfWeek}曜 ${period}: ${fixed.subject}`);
        }
      }
    }
  }

  private placeJointSubjectsForAllGrades(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    weeks: number,
    options: GenerationOptions,
    schedule: Map<string, GeneratedEntry[]>
  ): void {
    // 全学年（合同）科目を抽出
    const jointSubjects = this.subjects.filter(subject => 
      subject.department === '共通' && (subject.grade === '全学年' || subject.grade === '全学年（合同）')
    );
    
    console.log(`🎓 全学年（合同）科目: ${jointSubjects.map(s => s.name).join(', ')}`);
    
    for (const subject of jointSubjects) {
      // 鈴木先生の科目は既に固定配置済みならスキップ
      if (subject.teacherIds.some(tid => {
        const teacher = this.teachers.find(t => t.id === tid);
        return teacher && (teacher as any).requireConfirmed;
      })) {
        console.log(`⏩ ${subject.name}は固定スケジュール済み`);
        continue;
      }
      
      const totalSessions = subject.totalClasses || 16;
      const weeklyDistribution = this.calculateWeeklyDistribution(totalSessions, weeks, 2);
      let placedSessions = 0;
      
      console.log(`\n🎯 ${subject.name}の4グループ同時配置開始 (${totalSessions}コマ)`);
      
      // 全週をチェックして配置
      for (let week = 1; week <= weeks && placedSessions < totalSessions; week++) {
        const targetSessionsThisWeek = weeklyDistribution[week - 1] || 0;
        if (targetSessionsThisWeek === 0) continue;
        
        let weeklyPlaced = 0;
        
        // 曜日・時限で全グループが空いているスロットを探す
        const availableDays = ['火', '水', '木', '金', '月']; // 月曜は最後
        const periods = ['1限', '2限', '3限', '4限'];
        
        for (const day of availableDays) {
          if (weeklyPlaced >= targetSessionsThisWeek) break;
          
          for (const period of periods) {
            if (weeklyPlaced >= targetSessionsThisWeek) break;
            
            // 休日チェック
            const date = this.calculateDate(options.startDate, week, day);
            if (this.isHoliday(date)) {
              console.log(`⏩ 第${week}週 ${day}曜は休日のためスキップ`);
              continue;
            }
            
            // スケジュール調整要求による除外チェック
            const excludedCheck = this.isExcludedSlot(week, day, period);
            if (excludedCheck.excluded) {
              console.log(`🚫 Phase 2: 除外により配置不可 - 第${week}週 ${day}曜${period} - 理由: ${excludedCheck.reason}`);
              continue;
            }
            
            // 固定スケジュールとの競合チェック
            const fixedTeachers = PriorityScheduler.getFixedScheduleTeachers(this.teachers);
            if (PriorityScheduler.isSlotConflictWithFixed(week, day, period, fixedTeachers)) {
              continue;
            }
            
            // 全グループが同時に空いているかチェック
            const canPlaceAll = this.canPlaceForAllGroups(groups, week, day, period, options.startDate);
            if (!canPlaceAll) continue;
            
            // 教師チェック（全ての教師が利用可能か確認）
            let allTeachersAvailable = true;
            const availableTeachers: Teacher[] = [];
            
            for (const teacherId of subject.teacherIds) {
              const teacher = this.teachers.find(t => t.id === teacherId);
              if (!teacher) {
                allTeachersAvailable = false;
                break;
              }
              
              const slotKey = `${week}-${day}-${period}`;
              const teacherSched = this.teacherSchedule.get(teacherId) || new Set();
              
              // 教師が既に別の授業を持っている場合
              if (teacherSched.has(slotKey)) {
                allTeachersAvailable = false;
                break;
              }
              
              // 教師の制約をチェック（全ての教師の制約を満たす必要がある）
              if (this.allowConflicts) {
                if (!this.checkCriticalConstraints(teacher, day, period, week)) {
                  allTeachersAvailable = false;
                  console.log(`❌ ${teacher.name}先生の重要制約により${day}曜${period}は不可`);
                  break;
                }
              } else {
                if (!this.checkTeacherConstraints(teacher, day, period, week)) {
                  allTeachersAvailable = false;
                  break;
                }
              }
              
              availableTeachers.push(teacher);
            }
            
            if (!allTeachersAvailable || availableTeachers.length === 0) continue;
            
            // 主担当教師を選択（最初の教師）
            const teacher = availableTeachers[0];
            
            // 教室チェック（合同授業用の大教室）
            const classroom = this.getAvailableClassroomForJoint(subject, week, day, period);
            if (!classroom) continue;
            
            // 全グループに同時配置
            for (const group of groups) {
              const entry: GeneratedEntry = {
                id: `${group.id}-${subject.id}-${week}-${day}-${period}`,
                timeSlot: {
                  week,
                  date: this.calculateDate(options.startDate, week, day),
                  dayOfWeek: day,
                  period
                },
                subjectId: subject.id,
                subjectName: `${subject.name} [合同]`,
                teacherId: teacher.id,
                teacherName: teacher.name,
                classroomId: classroom.id,
                classroomName: classroom.name
              };
              
              const currentSchedule = schedule.get(group.id) || [];
              currentSchedule.push(entry);
              schedule.set(group.id, currentSchedule);
            }
            
            // スロットを全グループで使用中にマーク
            this.markSlotUsedForAllGroups(groups, week, day, period);
            
            // 全ての教師のスケジュールに追加（共同授業の場合）
            for (const teacherId of subject.teacherIds) {
              this.addToTeacherSchedule(teacherId, week, day, period);
            }
            
            this.addToClassroomSchedule(classroom.id, week, day, period);
            
            weeklyPlaced++;
            placedSessions++;
            
            console.log(`✅ ${subject.name} 第${week}週${day}曜${period}に全グループ配置成功`);
          }
        }
      }
      
      console.log(`📊 ${subject.name}: ${placedSessions}/${totalSessions}コマ配置完了`);
    }
  }

  /**
   * Phase 2.5: コンビ授業のペア同時配置
   * comboPairIdを持つ科目を確実に同じ時限に配置
   */
  private placeComboPairs(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    weeks: number,
    options: GenerationOptions,
    schedule: Map<string, GeneratedEntry[]>
  ): void {
    // コンビペアIDを持つ科目をグループ化
    const comboPairs = new Map<string, Subject[]>();
    
    for (const subject of this.subjects) {
      if (subject.comboPairId) {
        const existing = comboPairs.get(subject.comboPairId) || [];
        existing.push(subject);
        comboPairs.set(subject.comboPairId, existing);
      }
    }
    
    // 各コンビペアを処理
    for (const [pairId, pair] of comboPairs) {
      if (pair.length !== 2) {
        console.warn(`⚠️ コンビペア ${pairId} が不完全です（${pair.length}科目）`);
        continue;
      }
      
      const [subjectA, subjectB] = pair;
      const grade = subjectA.grade; // 1年 or 2年
      const targetGroups = groups.filter(g => g.grade === grade);
      
      console.log(`\n🤝 コンビペア配置: ${subjectA.name} ↔ ${subjectB.name} (${grade})`);
      
      const totalSessions = subjectA.totalClasses || 16;
      const weeklyDistribution = this.calculateWeeklyDistribution(totalSessions, weeks, 2);
      let placedSessions = 0;
      
      // コンビ授業は木曜1,2限に固定
      // Essential English I / ビジネス日本語 I → 木曜1限（1年生）
      // Essential English II / ビジネス日本語 II → 木曜2限（2年生）
      let fixedPeriod = '';
      if (grade === '1年') {
        fixedPeriod = '1限';
      } else if (grade === '2年') {
        fixedPeriod = '2限';
      }
      
      // 毎週木曜の固定時限に配置
      for (let week = 1; week <= weeks && placedSessions < totalSessions; week++) {
        const day = '木';
        const period = fixedPeriod;
        
        // 休日チェック
        const date = this.calculateDate(options.startDate, week, day);
        if (this.isHoliday(date)) {
          console.log(`⏩ 第${week}週 ${day}曜は休日のためスキップ`);
          continue;
        }
        
        // スケジュール調整要求による除外チェック
        const excludedCheck = this.isExcludedSlot(week, day, period);
        if (excludedCheck.excluded) {
          console.log(`⏩ 第${week}週 ${day}曜${period}は除外指定: ${excludedCheck.reason}`);
          continue;
        }
          
        // 両方の教師が利用可能かチェック
        const teacherA = this.getAvailableTeacher(subjectA, week, day, period);
        const teacherB = this.getAvailableTeacher(subjectB, week, day, period);
        
        if (!teacherA || !teacherB) {
          console.warn(`⚠️ 第${week}週: 教師が利用不可のためスキップ`);
          continue;
        }
        
        // 2つの異なる教室が利用可能かチェック
        const classroomA = this.getAvailableClassroom(subjectA, week, day, period);
        if (!classroomA) {
          console.warn(`⚠️ 第${week}週: 教室Aが利用不可のためスキップ`);
          continue;
        }
        
        const classroomB = this.classrooms.find(c => {
          if (c.id === classroomA.id) return false;
          if (subjectB.availableClassroomIds.length > 0 && 
              !subjectB.availableClassroomIds.includes(c.id)) return false;
          const slotKey = `${week}-${day}-${period}`;
          const roomSchedule = this.classroomSchedule.get(c.id) || new Set();
          return !roomSchedule.has(slotKey);
        });
        
        if (!classroomB) {
          console.warn(`⚠️ 第${week}週: 教室Bが利用不可のためスキップ`);
          continue;
        }
        
        // 対象グループが利用可能かチェック
        const canPlace = this.canPlaceForSpecificGroups(targetGroups, week, day, period, options.startDate);
        if (!canPlace) {
          console.warn(`⚠️ 第${week}週: グループのスロットが既に使用中のためスキップ`);
          continue;
        }
          
        // 各グループに両方の科目を同時配置（学生が選択可能）
        for (const group of targetGroups) {
          const entryA: GeneratedEntry = {
            id: `${group.id}-${subjectA.id}-${week}-${day}-${period}`,
            timeSlot: {
              week,
              date,
              dayOfWeek: day,
              period
            },
            subjectId: subjectA.id,
            subjectName: `${subjectA.name} [コンビ]`,
            teacherId: teacherA.id,
            teacherName: teacherA.name,
            classroomId: classroomA.id,
            classroomName: classroomA.name
          };
          
          const entryB: GeneratedEntry = {
            id: `${group.id}-${subjectB.id}-${week}-${day}-${period}`,
            timeSlot: {
              week,
              date,
              dayOfWeek: day,
              period
            },
            subjectId: subjectB.id,
            subjectName: `${subjectB.name} [コンビ]`,
            teacherId: teacherB.id,
            teacherName: teacherB.name,
            classroomId: classroomB.id,
            classroomName: classroomB.name
          };
          
          const groupSchedule = schedule.get(group.id) || [];
          groupSchedule.push(entryA);
          groupSchedule.push(entryB);
          schedule.set(group.id, groupSchedule);
        }
        
        // リソースを使用済みにマーク
        this.markSlotUsedForSpecificGroups(targetGroups, week, day, period);
        this.addToTeacherSchedule(teacherA.id, week, day, period);
        this.addToTeacherSchedule(teacherB.id, week, day, period);
        this.addToClassroomSchedule(classroomA.id, week, day, period);
        this.addToClassroomSchedule(classroomB.id, week, day, period);
        
        placedSessions++;
        
        console.log(`✅ 第${week}週 ${day}曜${period}: ${subjectA.name} & ${subjectB.name} 同時配置成功`);
      }
      
      console.log(`📊 ${subjectA.name} & ${subjectB.name}: ${placedSessions}/${totalSessions}コマ配置完了`);
    }
  }

  private placeCommonSubjectsSynchronized(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    weeks: number,
    options: GenerationOptions,
    schedule: Map<string, GeneratedEntry[]>
  ): void {
    // 共通科目を学年別にグループ化
    const gradeGroups = {
      '1年': groups.filter(g => g.grade === '1年'),
      '2年': groups.filter(g => g.grade === '2年')
    };
    
    // コンビ授業の処理済み追跡
    const processedComboSubjects = new Set<string>();
    
    for (const [grade, gradeGroupList] of Object.entries(gradeGroups)) {
      console.log(`\n📚 ${grade}共通科目の合同授業配置開始`);
      
      const commonSubjects = this.subjects.filter(subject =>
        subject.department === '共通' && 
        (subject.grade === grade || subject.grade === '全学年' || subject.grade === '全学年（合同）') &&
        subject.lessonType !== '合同'
      );
      
      for (const subject of commonSubjects) {
        if (subject.grade === '全学年' || subject.grade === '全学年（合同）') continue; // 合同授業は既に処理済み
        
        // 固定スケジュール教師の科目はスキップ
        if (subject.teacherIds.some(tid => {
          const teacher = this.teachers.find(t => t.id === tid);
          return teacher && (teacher as any).requireConfirmed;
        })) {
          console.log(`⏩ ${subject.name}は固定スケジュール済み`);
          continue;
        }
        
        // コンビ授業の場合はPhase 1で処理するためスキップ
        if (subject.lessonType === 'コンビ授業' || subject.comboPairId) {
          console.log(`⏩ ${subject.name}はPhase 1（コンビ授業専用フェーズ）で処理`);
          continue;
        }
        
        const totalSessions = subject.totalClasses || 16;
        const weeklyDistribution = this.calculateWeeklyDistribution(totalSessions, weeks, 2);
        let placedSessions = 0;
        
        // コンビ授業の相手科目を取得
        const comboSubject = subject.lessonType === 'コンビ授業' && subject.comboSubjectId 
          ? this.subjects.find(s => s.id === subject.comboSubjectId)
          : null;
        
        if (comboSubject) {
          console.log(`\n🎯 ${subject.name}の${grade}コンビ授業配置開始 (${totalSessions}コマ)`);
          console.log(`🤝 コンビペア: ${subject.name} ↔ ${comboSubject.name}`);
        } else {
          console.log(`\n🎯 ${subject.name}の${grade}合同授業配置開始 (${totalSessions}コマ)`);
        }
        
        // 配置処理（全学年合同と同様だが対象グループが異なる）
        for (let week = 1; week <= weeks && placedSessions < totalSessions; week++) {
          const targetSessionsThisWeek = weeklyDistribution[week - 1] || 0;
          if (targetSessionsThisWeek === 0) continue;
          
          let weeklyPlaced = 0;
          const availableDays = ['火', '水', '木', '金', '月'];
          const periods = ['1限', '2限', '3限', '4限'];
          
          for (const day of availableDays) {
            if (weeklyPlaced >= targetSessionsThisWeek) break;
            
            for (const period of periods) {
              if (weeklyPlaced >= targetSessionsThisWeek) break;
              
              // 休日チェック
              const date = this.calculateDate(options.startDate, week, day);
              if (this.isHoliday(date)) {
                console.log(`⏩ 第${week}週 ${day}曜は休日のためスキップ`);
                continue;
              }
              
              // スケジュール調整要求による除外チェック
              const excludedCheck = this.isExcludedSlot(week, day, period);
              if (excludedCheck.excluded) {
                console.log(`🚫 Phase 3: 除外により配置不可 - 第${week}週 ${day}曜${period} - 理由: ${excludedCheck.reason}`);
                continue;
              }
              
              // 固定スケジュールとの競合チェック
              const fixedTeachers = PriorityScheduler.getFixedScheduleTeachers(this.teachers);
              if (PriorityScheduler.isSlotConflictWithFixed(week, day, period, fixedTeachers)) {
                continue;
              }
              
              // 同学年グループが同時に空いているかチェック
              const canPlaceAll = this.canPlaceForSpecificGroups(gradeGroupList, week, day, period, options.startDate);
              if (!canPlaceAll) continue;
              
              if (comboSubject) {
                // コンビ授業の処理
                const success = this.placeComboClassForGroups(
                  gradeGroupList, subject, comboSubject, week, day, period, options.startDate, schedule
                );
                
                if (success) {
                  console.log(`✅ ${grade}コンビ授業配置成功: ${subject.name} & ${comboSubject.name} 第${week}週${day}曜${period}`);
                  processedComboSubjects.add(subject.id);
                  processedComboSubjects.add(comboSubject.id);
                  
                  weeklyPlaced++;
                  placedSessions++;
                } else {
                  continue;
                }
              } else {
                // 通常の共通科目処理
                const teacher = this.getAvailableTeacher(subject, week, day, period);
                if (!teacher) continue;
                
                const classroom = this.getAvailableClassroom(subject, week, day, period);
                if (!classroom) continue;
                
                // 同学年グループに同じ教室で同時配置（共通授業）
                for (const group of gradeGroupList) {
                  const entry: GeneratedEntry = {
                    id: `${group.id}-${subject.id}-${week}-${day}-${period}`,
                    timeSlot: {
                      week,
                      date: this.calculateDate(options.startDate, week, day),
                      dayOfWeek: day,
                      period
                    },
                    subjectId: subject.id,
                    subjectName: `${subject.name} [共通]`,
                    teacherId: teacher.id,
                    teacherName: teacher.name,
                    classroomId: classroom.id, // 同じ教室で合同授業
                    classroomName: classroom.name
                  };
                  
                  const currentSchedule = schedule.get(group.id) || [];
                  currentSchedule.push(entry);
                  schedule.set(group.id, currentSchedule);
                }
                
                // スロットを使用中にマーク
                this.markSlotUsedForSpecificGroups(gradeGroupList, week, day, period);
                this.addToTeacherSchedule(teacher.id, week, day, period);
                this.addToClassroomSchedule(classroom.id, week, day, period);
                
                weeklyPlaced++;
                placedSessions++;
                
                console.log(`✅ ${subject.name} 第${week}週${day}曜${period}に${grade}合同配置成功`);
              }
            }
          }
        }
        
        console.log(`📊 ${subject.name}: ${placedSessions}/${totalSessions}コマ配置完了`);
      }
    }
  }

  // 以降の既存メソッドは変更なし（省略）
  // ... 他のすべてのメソッドをそのまま維持 ...
  
  private generateGroupScheduleSpecialized(
    group: { id: string; name: string; department: string; grade: string },
    weeks: number,
    options: GenerationOptions,
    currentSchedule: GeneratedEntry[]
  ): GeneratedEntry[] {
    const schedule: GeneratedEntry[] = [...currentSchedule];
    
    // 専門科目を抽出（共通科目とコンビ授業は既に処理済み）
    const specializedSubjects = this.subjects.filter(subject =>
      subject.department === group.department &&
      subject.grade === group.grade &&
      subject.lessonType !== 'コンビ授業'
    );
    
    console.log(`${group.name}の専門科目: ${specializedSubjects.map(s => s.name).join(', ')}`);
    
    for (const subject of specializedSubjects) {
      // 固定スケジュール教師の科目はスキップ
      if (subject.teacherIds.some(tid => {
        const teacher = this.teachers.find(t => t.id === tid);
        return teacher && (teacher as any).requireConfirmed;
      })) {
        console.log(`⏩ ${subject.name}は固定スケジュール済み`);
        continue;
      }
      
      const totalSessions = subject.totalClasses || 16;
      let placedSessions = 0;
      
      // 週単位での分散配置
      const weeklyDistribution = this.calculateWeeklyDistribution(totalSessions, weeks, 2);
      
      for (let week = 1; week <= weeks && placedSessions < totalSessions; week++) {
        const targetSessionsThisWeek = weeklyDistribution[week - 1] || 0;
        if (targetSessionsThisWeek === 0) continue;
        
        let weeklyPlaced = 0;
        const availableDays = ['火', '水', '木', '金', '月'];
        const periods = ['1限', '2限', '3限', '4限'];
        
        for (const day of availableDays) {
          if (weeklyPlaced >= targetSessionsThisWeek) break;
          
          for (const period of periods) {
            if (weeklyPlaced >= targetSessionsThisWeek) break;
            
            // 固定スケジュールとの競合チェック
            const fixedTeachers = PriorityScheduler.getFixedScheduleTeachers(this.teachers);
            if (PriorityScheduler.isSlotConflictWithFixed(week, day, period, fixedTeachers)) {
              continue;
            }
            
            // スロットチェック
            const slotKey = `${group.id}-${week}-${day}-${period}`;
            if (this.usedSlots.has(slotKey)) continue;
            
            // 休日チェック
            const date = this.calculateDate(options.startDate, week, day);
            if (this.isHoliday(date)) continue;
            
            // スケジュール調整要求による除外チェック
            const excludedCheck = this.isExcludedSlot(week, day, period);
            if (excludedCheck.excluded) {
              console.log(`⏩ 第${week}週 ${day}曜${period}は除外指定: ${excludedCheck.reason}`);
              continue;
            }
            
            // 教師チェック
            const teacher = this.getAvailableTeacher(subject, week, day, period);
            if (!teacher) continue;
            
            // 教室チェック
            const classroom = this.getAvailableClassroom(subject, week, day, period);
            if (!classroom) continue;
            
            // 配置
            const entry: GeneratedEntry = {
              id: `${group.id}-${subject.id}-${week}-${day}-${period}`,
              timeSlot: {
                week,
                date,
                dayOfWeek: day,
                period
              },
              subjectId: subject.id,
              subjectName: `${subject.name} [専門]`,
              teacherId: teacher.id,
              teacherName: teacher.name,
              classroomId: classroom.id,
              classroomName: classroom.name
            };
            
            schedule.push(entry);
            this.usedSlots.add(slotKey);
            this.addToTeacherSchedule(teacher.id, week, day, period);
            this.addToClassroomSchedule(classroom.id, week, day, period);
            
            weeklyPlaced++;
            placedSessions++;
          }
        }
      }
      
      console.log(`📊 ${subject.name}: ${placedSessions}/${totalSessions}コマ配置完了`);
    }
    
    return schedule;
  }

  // 以下、既存のヘルパーメソッドはすべてそのまま維持
  private canPlaceForAllGroups(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    week: number,
    day: string,
    period: string,
    startDate: string
  ): boolean {
    // スケジュール調整要求による除外チェック
    const excludedCheck = this.isExcludedSlot(week, day, period);
    if (excludedCheck.excluded) {
      console.log(`🚫 canPlaceForAllGroups: 除外により配置不可 - 第${week}週 ${day}曜${period}`);
      return false;
    }
    
    for (const group of groups) {
      const slotKey = `${group.id}-${week}-${day}-${period}`;
      if (this.usedSlots.has(slotKey)) {
        return false;
      }
    }
    
    const date = this.calculateDate(startDate, week, day);
    if (this.isHoliday(date)) {
      return false;
    }
    
    return true;
  }

  private canPlaceForSpecificGroups(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    week: number,
    day: string,
    period: string,
    startDate: string
  ): boolean {
    // スケジュール調整要求による除外チェック
    const excludedCheck = this.isExcludedSlot(week, day, period);
    if (excludedCheck.excluded) {
      console.log(`🚫 canPlaceForSpecificGroups: 除外により配置不可 - 第${week}週 ${day}曜${period}`);
      return false;
    }
    
    for (const group of groups) {
      const slotKey = `${group.id}-${week}-${day}-${period}`;
      if (this.usedSlots.has(slotKey)) {
        return false;
      }
    }
    
    const date = this.calculateDate(startDate, week, day);
    if (this.isHoliday(date)) {
      return false;
    }
    
    return true;
  }

  private markSlotUsedForAllGroups(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    week: number,
    day: string,
    period: string
  ): void {
    for (const group of groups) {
      const slotKey = `${group.id}-${week}-${day}-${period}`;
      this.usedSlots.add(slotKey);
    }
  }

  private markSlotUsedForSpecificGroups(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    week: number,
    day: string,
    period: string
  ): void {
    for (const group of groups) {
      const slotKey = `${group.id}-${week}-${day}-${period}`;
      this.usedSlots.add(slotKey);
    }
  }

  private getAvailableClassroomForJoint(
    subject: Subject,
    week: number,
    day: string,
    period: string
  ): Classroom | null {
    // 大教室優先
    const largeClassrooms = this.classrooms.filter(c => 
      c.capacity && c.capacity >= 60 || c.name === 'たかねこ'
    );
    
    for (const classroom of largeClassrooms) {
      const slotKey = `${week}-${day}-${period}`;
      const roomSchedule = this.classroomSchedule.get(classroom.id) || new Set();
      if (!roomSchedule.has(slotKey)) {
        return classroom;
      }
    }
    
    // 通常の教室から探す
    for (const classroom of this.classrooms) {
      const slotKey = `${week}-${day}-${period}`;
      const roomSchedule = this.classroomSchedule.get(classroom.id) || new Set();
      if (!roomSchedule.has(slotKey)) {
        return classroom;
      }
    }
    
    return null;
  }

  private placeComboClassForGroups(
    groups: Array<{ id: string; name: string; department: string; grade: string }>,
    subject1: Subject,
    subject2: Subject,
    week: number,
    day: string,
    period: string,
    startDate: string,
    schedule: Map<string, GeneratedEntry[]>
  ): boolean {
    // コンビ授業は同じ時限に両方の科目を配置する必要がある
    // 各グループ（IT1年、TD1年など）が選択できるように同時配置
    
    // 両方の教師が利用可能かチェック
    const teacher1 = this.getAvailableTeacher(subject1, week, day, period);
    const teacher2 = this.getAvailableTeacher(subject2, week, day, period);
    
    if (!teacher1 || !teacher2) {
      return false;
    }
    
    // 異なる2つの教室が利用可能かチェック
    const availableClassrooms: Classroom[] = [];
    
    // subject1用の教室を探す
    const classroom1 = this.getAvailableClassroom(subject1, week, day, period);
    if (!classroom1) return false;
    availableClassrooms.push(classroom1);
    
    // subject2用の別の教室を探す（classroom1とは異なる）
    const classroom2 = this.classrooms.find(c => {
      if (c.id === classroom1.id) return false;
      if (!subject2.availableClassroomIds.includes(c.id)) return false;
      const slotKey = `${week}-${day}-${period}`;
      const roomSchedule = this.classroomSchedule.get(c.id) || new Set();
      return !roomSchedule.has(slotKey);
    });
    
    if (!classroom2) return false;
    
    // 全グループに両方の科目を同時に配置（学生が選択可能）
    for (const group of groups) {
      // Essential English を配置
      const entry1: GeneratedEntry = {
        id: `${group.id}-${subject1.id}-${week}-${day}-${period}`,
        timeSlot: {
          week,
          date: this.calculateDate(startDate, week, day),
          dayOfWeek: day,
          period
        },
        subjectId: subject1.id,
        subjectName: `${subject1.name} [コンビA]`,
        teacherId: teacher1.id,
        teacherName: teacher1.name,
        classroomId: classroom1.id,
        classroomName: classroom1.name
      };
      
      // ビジネス日本語を配置（同じ時限）
      const entry2: GeneratedEntry = {
        id: `${group.id}-${subject2.id}-${week}-${day}-${period}`,
        timeSlot: {
          week,
          date: this.calculateDate(startDate, week, day),
          dayOfWeek: day,
          period
        },
        subjectId: subject2.id,
        subjectName: `${subject2.name} [コンビB]`,
        teacherId: teacher2.id,
        teacherName: teacher2.name,
        classroomId: classroom2.id,
        classroomName: classroom2.name
      };
      
      // スケジュールに両方追加（同じグループ、同じ時限）
      const groupSchedule = schedule.get(group.id) || [];
      groupSchedule.push(entry1);
      groupSchedule.push(entry2);
      schedule.set(group.id, groupSchedule);
    }
    
    // スロットを使用中にマーク
    this.markSlotUsedForSpecificGroups(groups, week, day, period);
    this.addToTeacherSchedule(teacher1.id, week, day, period);
    this.addToTeacherSchedule(teacher2.id, week, day, period);
    this.addToClassroomSchedule(classroom1.id, week, day, period);
    this.addToClassroomSchedule(classroom2.id, week, day, period);
    
    return true;
  }

  // 教師取得メソッド（競合許容モード対応）
  private getAvailableTeacher(subject: Subject, week: number, day: string, period: string): Teacher | null {
    for (const teacherId of subject.teacherIds) {
      const teacher = this.teachers.find(t => t.id === teacherId);
      if (!teacher) continue;
      
      const slotKey = `${week}-${day}-${period}`;
      const teacherSched = this.teacherSchedule.get(teacherId) || new Set();
      
      // 同一教師の重複は絶対に避ける（物理的に不可能）
      if (teacherSched.has(slotKey)) {
        continue;
      }
      
      // 制約チェック（競合許容モードでは緩和）
      if (this.allowConflicts) {
        // 競合許容モードでは、確定とNGだけをチェック
        if (this.checkCriticalConstraints(teacher, day, period, week)) {
          return teacher;
        }
      } else {
        // 通常モード
        if (this.checkTeacherConstraints(teacher, day, period, week)) {
          return teacher;
        }
      }
    }
    return null;
  }
  
  // 重要な制約のみをチェック（確定とNG）
  private checkCriticalConstraints(teacher: Teacher, day: string, period: string, week: number): boolean {
    if (!teacher.constraints) return true;
    
    const constraints = teacher.constraints;
    const dayOfWeek = day as any;
    const periodAsStr = period as any;
    
    // NG条件は絶対に守る
    if (constraints.unavailable) {
      // 終日NGチェック
      if (constraints.unavailable.days?.includes(dayOfWeek) && 
          constraints.unavailable.allDay) {
        return false;
      }
      
      // 特定時限NGチェック
      if (constraints.unavailable.periods) {
        if (Array.isArray(constraints.unavailable.periods)) {
          if (constraints.unavailable.periods.includes(periodAsStr)) {
            return false;
          }
        } else {
          const dayPeriods = constraints.unavailable.periods[dayOfWeek];
          if (dayPeriods && Array.isArray(dayPeriods) && dayPeriods.includes(periodAsStr)) {
            return false;
          }
        }
      }
    }
    
    // 確定条件がある場合、それ以外の時間は使えない
    if (constraints.confirmed) {
      // 確定曜日がある場合
      if (constraints.confirmed.days && Array.isArray(constraints.confirmed.days)) {
        if (!constraints.confirmed.days.includes(dayOfWeek)) {
          return false;
        }
      }
      
      // 確定時限がある場合
      if (constraints.confirmed.periods) {
        // periodsが配列の場合
        if (Array.isArray(constraints.confirmed.periods)) {
          if (!constraints.confirmed.periods.includes(periodAsStr)) {
            return false;
          }
        }
        // periodsがオブジェクトの場合（曜日別の時限指定）
        else if (typeof constraints.confirmed.periods === 'object') {
          const dayPeriods = (constraints.confirmed.periods as any)[dayOfWeek];
          if (dayPeriods && Array.isArray(dayPeriods)) {
            if (!dayPeriods.includes(periodAsStr)) {
              return false;
            }
          }
        }
      }
    }
    
    return true;
  }

  private checkTeacherConstraints(teacher: Teacher, day: string, period: string, week: number): boolean {
    if (!teacher.constraints) return true;
    
    const constraints = teacher.constraints;
    const dayOfWeek = day as any;
    const periodNum = parseInt(period.replace('限', ''));
    
    // NG条件チェック
    if (constraints.ng) {
      if (constraints.ng.days?.includes(dayOfWeek)) return false;
      if (constraints.ng.periods?.includes(periodNum)) return false;
    }
    
    // 利用可能曜日チェック
    if (constraints.availableDays && !constraints.availableDays.includes(dayOfWeek)) {
      return false;
    }
    
    // 利用不可曜日チェック
    if (constraints.unavailableDays?.includes(dayOfWeek)) {
      return false;
    }
    
    // 隔週チェック
    if (constraints.wish?.biweekly) {
      const isOddWeek = week % 2 === 1;
      if (constraints.wish.biweekly === 'odd' && !isOddWeek) return false;
      if (constraints.wish.biweekly === 'even' && isOddWeek) return false;
    }
    
    return true;
  }

  private getAvailableClassroom(subject: Subject, week: number, day: string, period: string): Classroom | null {
    const availableClassrooms = subject.availableClassroomIds.length > 0 
      ? this.classrooms.filter(c => subject.availableClassroomIds.includes(c.id))
      : this.classrooms;
    
    // 競合許容モードでは、教室の重複を許可（後で競合として検出）
    if (this.allowConflicts && availableClassrooms.length > 0) {
      // 優先教室がある場合はそれを使用
      if (subject.availableClassroomIds.length > 0) {
        return availableClassrooms[0];
      }
      // なければ最初の教室を使用
      return this.classrooms[0];
    }
    
    // 通常モード：教室の重複をチェック
    for (const classroom of availableClassrooms) {
      const slotKey = `${week}-${day}-${period}`;
      const roomSchedule = this.classroomSchedule.get(classroom.id) || new Set();
      if (!roomSchedule.has(slotKey)) {
        return classroom;
      }
    }
    
    // 競合許容モードで教室が見つからない場合でも、何か返す
    if (this.allowConflicts && this.classrooms.length > 0) {
      return this.classrooms[0];
    }
    
    return null;
  }

  private addToTeacherSchedule(teacherId: string, week: number, day: string, period: string): void {
    const schedule = this.teacherSchedule.get(teacherId) || new Set();
    schedule.add(`${week}-${day}-${period}`);
    this.teacherSchedule.set(teacherId, schedule);
  }

  private addToClassroomSchedule(classroomId: string, week: number, day: string, period: string): void {
    const schedule = this.classroomSchedule.get(classroomId) || new Set();
    schedule.add(`${week}-${day}-${period}`);
    this.classroomSchedule.set(classroomId, schedule);
  }

  private calculateWeeks(startDate: string, endDate: string): number {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return Math.ceil(diffDays / 7);
  }

  private calculateWeeklyDistribution(total: number, weeks: number, maxPerWeek: number): number[] {
    const distribution: number[] = [];
    let remaining = total;
    
    for (let week = 0; week < weeks; week++) {
      const sessionsThisWeek = Math.min(maxPerWeek, Math.ceil(remaining / (weeks - week)));
      distribution.push(sessionsThisWeek);
      remaining -= sessionsThisWeek;
    }
    
    return distribution;
  }

  private calculateDate(startDate: string, week: number, dayOfWeek: string): string {
    const start = new Date(startDate);
    const daysFromStart = (week - 1) * 7;
    
    const dayMap: { [key: string]: number } = {
      '月': 0, '火': 1, '水': 2, '木': 3, '金': 4
    };
    
    const targetDayOffset = dayMap[dayOfWeek] || 0;
    const totalDays = daysFromStart + targetDayOffset;
    
    const targetDate = new Date(start);
    targetDate.setDate(start.getDate() + totalDays);
    
    return targetDate.toISOString().split('T')[0];
  }

  /**
   * スケジュール調整要求で除外された時限かチェック
   */
  private isExcludedSlot(week: number, day: string, period: string): { excluded: boolean; reason?: string } {
    if (!this.scheduleRequests || this.scheduleRequests.length === 0) {
      return { excluded: false };
    }
    
    for (const request of this.scheduleRequests) {
      if (request.type === 'exclude' && 
          request.week === week && 
          request.dayOfWeek === day && 
          request.period === period) {
        console.log(`🚫 除外検出: 第${week}週 ${day}曜${period} - 理由: ${request.reason}`);
        return { 
          excluded: true, 
          reason: request.reason || '管理者による時限除外'
        };
      }
    }
    
    return { excluded: false };
  }

  private isHoliday(date: string): boolean {
    return this.holidays.includes(date);
  }
}