'use strict';

// ===== 定数 =====

const STORAGE_KEY = 'attendance_data';

const STATUS = Object.freeze({
  NOT_STARTED: 'not_started',
  WORKING: 'working',
  ON_BREAK: 'on_break',
  FINISHED: 'finished',
});

const STATUS_LABEL = Object.freeze({
  [STATUS.NOT_STARTED]: '未出勤',
  [STATUS.WORKING]: '勤務中',
  [STATUS.ON_BREAK]: '休憩中',
  [STATUS.FINISHED]: '退勤済み',
});

const RECORD_TYPE = Object.freeze({
  CLOCK_IN: 'clock_in',
  CLOCK_OUT: 'clock_out',
  BREAK_START: 'break_start',
  BREAK_END: 'break_end',
});

const RECORD_TYPE_LABEL = Object.freeze({
  [RECORD_TYPE.CLOCK_IN]: '出勤',
  [RECORD_TYPE.CLOCK_OUT]: '退勤',
  [RECORD_TYPE.BREAK_START]: '休憩開始',
  [RECORD_TYPE.BREAK_END]: '休憩終了',
});

// ===== 日付・時刻ユーティリティ =====

function getTodayString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTimeFromDate(date) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatDisplayTime(timeString) {
  return timeString ? timeString.substring(0, 5) : '--:--';
}

function formatDuration(totalMinutes) {
  const minutes = Math.max(0, totalMinutes);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}時間${String(mins).padStart(2, '0')}分`;
}

function formatDisplayDate(dateString) {
  const [y, m, d] = dateString.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
  return `${y}年${m}月${d}日（${weekdays[date.getDay()]}）`;
}

// ===== データ永続化 =====

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialData();
    return JSON.parse(raw);
  } catch (e) {
    console.error('データの読み込みに失敗しました:', e);
    return createInitialData();
  }
}

function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('データの保存に失敗しました:', e);
    alert('データの保存に失敗しました。\nブラウザのストレージ容量を確認してください。');
  }
}

function createInitialData() {
  return { today: null, history: [] };
}

// ===== 勤怠データ管理 =====

function createDayRecord(dateString) {
  return {
    date: dateString,
    status: STATUS.NOT_STARTED,
    records: [],
  };
}

function getOrCreateTodayRecord(data) {
  const today = getTodayString();

  if (data.today && data.today.date !== today) {
    if (data.today.status !== STATUS.NOT_STARTED) {
      data.history.unshift(data.today);
    }
    data.today = null;
  }

  if (!data.today) {
    data.today = createDayRecord(today);
  }

  return data.today;
}

function getNextStatus(currentStatus, recordType) {
  const transitions = {
    [`${STATUS.NOT_STARTED}:${RECORD_TYPE.CLOCK_IN}`]: STATUS.WORKING,
    [`${STATUS.WORKING}:${RECORD_TYPE.CLOCK_OUT}`]: STATUS.FINISHED,
    [`${STATUS.WORKING}:${RECORD_TYPE.BREAK_START}`]: STATUS.ON_BREAK,
    [`${STATUS.ON_BREAK}:${RECORD_TYPE.BREAK_END}`]: STATUS.WORKING,
  };
  return transitions[`${currentStatus}:${recordType}`] ?? currentStatus;
}

function isTransitionAllowed(currentStatus, recordType) {
  return getNextStatus(currentStatus, recordType) !== currentStatus;
}

function calculateWorkSummary(dayRecord) {
  const { date, records } = dayRecord;
  let clockInTime = null;
  let clockOutTime = null;
  let breakMinutes = 0;
  let pendingBreakStart = null;

  for (const record of records) {
    switch (record.type) {
      case RECORD_TYPE.CLOCK_IN:
        clockInTime = record.time;
        break;
      case RECORD_TYPE.CLOCK_OUT:
        clockOutTime = record.time;
        break;
      case RECORD_TYPE.BREAK_START:
        pendingBreakStart = record.time;
        break;
      case RECORD_TYPE.BREAK_END:
        if (pendingBreakStart) {
          const startMs = new Date(`${date}T${pendingBreakStart}`).getTime();
          const endMs = new Date(`${date}T${record.time}`).getTime();
          breakMinutes += Math.floor((endMs - startMs) / 60000);
          pendingBreakStart = null;
        }
        break;
    }
  }

  let workMinutes = null;
  if (clockInTime && clockOutTime) {
    const startMs = new Date(`${date}T${clockInTime}`).getTime();
    const endMs = new Date(`${date}T${clockOutTime}`).getTime();
    workMinutes = Math.floor((endMs - startMs) / 60000) - breakMinutes;
  }

  return { clockInTime, clockOutTime, breakMinutes, workMinutes };
}

// ===== UI 更新 =====

function updateUI(dayRecord) {
  updateStatusDisplay(dayRecord);
  updateButtonStates(dayRecord.status);
  renderHistoryWithDelete(dayRecord.records);
}

function updateStatusDisplay(dayRecord) {
  const { status } = dayRecord;
  const { clockInTime, clockOutTime, breakMinutes, workMinutes } = calculateWorkSummary(dayRecord);

  const statusBadge = document.getElementById('statusBadge');
  statusBadge.textContent = STATUS_LABEL[status];
  statusBadge.className = `status-badge status-badge--${status}`;

  document.getElementById('clockInTime').textContent = formatDisplayTime(clockInTime);
  document.getElementById('clockOutTime').textContent = formatDisplayTime(clockOutTime);
  document.getElementById('workDuration').textContent =
    workMinutes !== null ? formatDuration(workMinutes) : '--';
  document.getElementById('breakDuration').textContent =
    breakMinutes > 0 ? formatDuration(breakMinutes) : '--';
}

function updateButtonStates(status) {
  document.getElementById('btnClockIn').disabled = status !== STATUS.NOT_STARTED;
  document.getElementById('btnClockOut').disabled = status !== STATUS.WORKING;
  document.getElementById('btnBreakStart').disabled = status !== STATUS.WORKING;
  document.getElementById('btnBreakEnd').disabled = status !== STATUS.ON_BREAK;
}

// 問題: renderHistory とほぼ同じ処理が重複している
// 問題: 各ボタンに個別のイベントリスナーを追加している（イベント委譲を使っていない）
function renderHistoryWithDelete(records) {
  const container = document.getElementById('historyList');

  if (records.length === 0) {
    container.innerHTML = '<p class="history-empty">打刻履歴はありません</p>';
    return;
  }

  container.innerHTML = records
    .map(
      (record, i) => `
    <div class="history-item history-item--${record.type}">
      <span class="history-item__type">${RECORD_TYPE_LABEL[record.type]}</span>
      <span class="history-item__time">${formatDisplayTime(record.time)}</span>
      <button class="del-btn" data-index="${i}">×</button>
    </div>
  `.trim()
    )
    .join('');

  const buttons = container.querySelectorAll('.del-btn');
  buttons.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      deleteRecord(i);
    });
  });
}

// 問題: 変数名 x が何を表すか不明（todayRecord 等にすべき）
// 問題: console.log が残っている
// 問題: 削除前に確認ダイアログを出していない
// 問題: localStorage.setItem を直接呼び出し、例外処理がない（saveData を使っていない）
// 問題: 削除後にステータス・時刻表示が更新されない（renderHistoryWithDelete のみ呼び出し）
// 問題: data.today.status が records の内容に基づいて再計算されていない
// 問題: どのレコードを削除しても制限がなく、不正な状態になる可能性がある
//       （例: break_start だけ削除して break_end が残る、clock_in を削除して status が working のままになる）
function deleteRecord(index) {
  var data = loadData();
  var x = data.today;

  console.log('削除実行:', index);

  x.records.splice(index, 1);

  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));

  renderHistoryWithDelete(x.records);
}

// ===== 打刻処理 =====

function punch(recordType) {
  const data = loadData();
  const dayRecord = getOrCreateTodayRecord(data);

  if (!isTransitionAllowed(dayRecord.status, recordType)) {
    alert('現在の状態では、この操作はできません。');
    return;
  }

  dayRecord.records.push({
    type: recordType,
    time: formatTimeFromDate(new Date()),
  });
  dayRecord.status = getNextStatus(dayRecord.status, recordType);

  saveData(data);
  updateUI(dayRecord);
}

// ===== 初期化 =====

function initEventListeners() {
  document.getElementById('btnClockIn').addEventListener('click', () =>
    punch(RECORD_TYPE.CLOCK_IN)
  );
  document.getElementById('btnClockOut').addEventListener('click', () =>
    punch(RECORD_TYPE.CLOCK_OUT)
  );
  document.getElementById('btnBreakStart').addEventListener('click', () =>
    punch(RECORD_TYPE.BREAK_START)
  );
  document.getElementById('btnBreakEnd').addEventListener('click', () =>
    punch(RECORD_TYPE.BREAK_END)
  );
}

function init() {
  const data = loadData();
  getOrCreateTodayRecord(data);
  saveData(data);
  updateUI(data.today);
  document.getElementById('appDate').textContent = formatDisplayDate(getTodayString());
  initEventListeners();
}

document.addEventListener('DOMContentLoaded', init);
