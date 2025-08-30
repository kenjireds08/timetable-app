import React from 'react';
import type { ScheduleConflict } from '../types';

interface ConflictIndicatorProps {
  conflicts: ScheduleConflict[];
  onResolve?: (conflictId: string) => void;
  compact?: boolean;
}

export const ConflictIndicator: React.FC<ConflictIndicatorProps> = ({ 
  conflicts, 
  onResolve, 
  compact = false 
}) => {
  if (conflicts.length === 0) {
    return null;
  }

  // 重要度別に分類
  const highConflicts = conflicts.filter(c => c.severity === 'high');
  const mediumConflicts = conflicts.filter(c => c.severity === 'medium');
  const lowConflicts = conflicts.filter(c => c.severity === 'low');

  if (compact) {
    // コンパクト表示（セル内用）
    return (
      <div className="conflict-indicator-compact">
        {highConflicts.length > 0 && (
          <span className="conflict-badge conflict-high" title="教師の重複">
            ⚠️ {highConflicts.length}
          </span>
        )}
        {mediumConflicts.length > 0 && (
          <span className="conflict-badge conflict-medium" title="教室の重複">
            ⚠️ {mediumConflicts.length}
          </span>
        )}
      </div>
    );
  }

  // 詳細表示
  return (
    <div className="conflict-indicator-detailed">
      <h3 className="conflict-header">
        📋 競合検出結果（{conflicts.length}件）
      </h3>
      
      {highConflicts.length > 0 && (
        <div className="conflict-section">
          <h4 className="conflict-severity-high">
            🔴 重要度[高] - 教師の重複（{highConflicts.length}件）
          </h4>
          {highConflicts.map(conflict => (
            <ConflictCard 
              key={conflict.id} 
              conflict={conflict} 
              onResolve={onResolve}
            />
          ))}
        </div>
      )}

      {mediumConflicts.length > 0 && (
        <div className="conflict-section">
          <h4 className="conflict-severity-medium">
            🟡 重要度[中] - 教室の重複（{mediumConflicts.length}件）
          </h4>
          {mediumConflicts.map(conflict => (
            <ConflictCard 
              key={conflict.id} 
              conflict={conflict} 
              onResolve={onResolve}
            />
          ))}
        </div>
      )}

      {lowConflicts.length > 0 && (
        <div className="conflict-section">
          <h4 className="conflict-severity-low">
            🟢 重要度[低] - その他（{lowConflicts.length}件）
          </h4>
          {lowConflicts.map(conflict => (
            <ConflictCard 
              key={conflict.id} 
              conflict={conflict} 
              onResolve={onResolve}
            />
          ))}
        </div>
      )}
    </div>
  );
};

// 個別の競合カード
const ConflictCard: React.FC<{
  conflict: ScheduleConflict;
  onResolve?: (conflictId: string) => void;
}> = ({ conflict, onResolve }) => {
  return (
    <div className={`conflict-card conflict-${conflict.severity}`}>
      <div className="conflict-time">
        📅 第{conflict.week}週 {conflict.dayOfWeek}曜{conflict.period}
        {conflict.date && ` (${conflict.date})`}
      </div>
      
      <div className="conflict-message">
        {conflict.message}
      </div>
      
      {conflict.suggestions && conflict.suggestions.length > 0 && (
        <div className="conflict-suggestions">
          <strong>💡 提案:</strong>
          <ul>
            {conflict.suggestions.map((suggestion, index) => (
              <li key={index}>{suggestion}</li>
            ))}
          </ul>
        </div>
      )}
      
      {onResolve && (
        <button 
          className="conflict-resolve-btn"
          onClick={() => onResolve(conflict.id)}
        >
          ✅ 解決済みにする
        </button>
      )}
    </div>
  );
};

// スタイル定義
const styles = `
  .conflict-indicator-compact {
    display: flex;
    gap: 4px;
    margin-top: 4px;
  }

  .conflict-badge {
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: bold;
    color: white;
  }

  .conflict-high {
    background-color: #dc2626;
  }

  .conflict-medium {
    background-color: #f59e0b;
  }

  .conflict-low {
    background-color: #10b981;
  }

  .conflict-indicator-detailed {
    padding: 16px;
    background-color: #f9fafb;
    border-radius: 8px;
    margin: 16px 0;
  }

  .conflict-header {
    margin: 0 0 16px 0;
    font-size: 18px;
    font-weight: bold;
    color: #111827;
  }

  .conflict-section {
    margin-bottom: 20px;
  }

  .conflict-section h4 {
    margin: 12px 0 8px 0;
    font-size: 14px;
    font-weight: 600;
  }

  .conflict-severity-high {
    color: #dc2626;
  }

  .conflict-severity-medium {
    color: #f59e0b;
  }

  .conflict-severity-low {
    color: #10b981;
  }

  .conflict-card {
    background: white;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
    padding: 12px;
    margin: 8px 0;
    border-left-width: 4px;
  }

  .conflict-card.conflict-high {
    border-left-color: #dc2626;
    background-color: #fef2f2;
  }

  .conflict-card.conflict-medium {
    border-left-color: #f59e0b;
    background-color: #fffbeb;
  }

  .conflict-card.conflict-low {
    border-left-color: #10b981;
    background-color: #f0fdf4;
  }

  .conflict-time {
    font-weight: 600;
    color: #374151;
    margin-bottom: 4px;
    font-size: 13px;
  }

  .conflict-message {
    color: #4b5563;
    margin: 8px 0;
    font-size: 13px;
  }

  .conflict-suggestions {
    margin-top: 8px;
    padding: 8px;
    background-color: rgba(59, 130, 246, 0.05);
    border-radius: 4px;
    font-size: 12px;
  }

  .conflict-suggestions ul {
    margin: 4px 0 0 20px;
    padding: 0;
  }

  .conflict-suggestions li {
    color: #4b5563;
    margin: 2px 0;
  }

  .conflict-resolve-btn {
    margin-top: 8px;
    padding: 4px 12px;
    background-color: #10b981;
    color: white;
    border: none;
    border-radius: 4px;
    font-size: 12px;
    cursor: pointer;
    transition: background-color 0.2s;
  }

  .conflict-resolve-btn:hover {
    background-color: #059669;
  }
`;

// スタイルを追加
if (typeof document !== 'undefined') {
  const styleSheet = document.createElement('style');
  styleSheet.textContent = styles;
  document.head.appendChild(styleSheet);
}

export default ConflictIndicator;