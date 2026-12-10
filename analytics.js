'use strict';

(() => {
  const {maxBytes, readSession} = RecorderAnalytics;
  const element = id => document.getElementById(id);
  const number = new Intl.NumberFormat('ru-RU');
  const seconds = new Intl.NumberFormat('ru-RU', {minimumFractionDigits: 3, maximumFractionDigits: 3});
  const input = element('session-file');
  const error = element('import-error');
  const status = element('import-status');
  const rankings = {
    keys: {rows: [], shown: 0},
    chords: {rows: [], shown: 0}
  };
  let latestRead = 0;

  function duration(ms) {
    if (ms === 0) return '0 с';
    const minutes = Math.floor(ms / 60000);
    const remainder = ms % 60000;
    const parts = [];
    if (minutes) parts.push(`${number.format(minutes)} мин`);
    if (remainder) parts.push(`${seconds.format(remainder / 1000)} с`);
    return parts.join(' ');
  }

  function rate(tenths) {
    if (tenths === null) return 'Частота недоступна';
    return `${number.format(tenths / 10n)},${tenths % 10n}`;
  }

  function partialReason({quality, endedUtc, activeMs, interrupted}) {
    const reasons = [];
    if (quality.crashRecovered) reasons.push('сессия восстановлена');
    else if (endedUtc === null) reasons.push('в файле нет отметки завершения');
    if (activeMs === 0) reasons.push('нет подтверждённого активного времени');
    if (quality.focusUncertain) reasons.push('часть ввода возле границы записи не подтверждена');
    if (quality.unmatchedUp || quality.unknownCode || quality.overrun) reasons.push('есть пропущенные события ввода');
    if (interrupted) reasons.push('есть прерванные удержания');
    if (quality.failureCode && quality.failureCode !== 'NO_CONFIRMED_INPUT') {
      reasons.push(`код Recorder — ${quality.failureCode}`);
    }
    return reasons.length ? `Запись неполная · ${reasons.join(', ')}.` : 'Запись неполная.';
  }

  function appendRows(kind) {
    const ranking = rankings[kind];
    const body = element(`${kind}-rows`);
    const batch = document.createDocumentFragment();
    const end = Math.min(ranking.shown + 100, ranking.rows.length);
    for (const {label, count} of ranking.rows.slice(ranking.shown, end)) {
      const row = batch.appendChild(document.createElement('tr'));
      row.insertCell().textContent = label;
      row.insertCell().textContent = number.format(count);
    }
    const firstNewRow = batch.firstElementChild;
    body.appendChild(batch);
    const button = element(`${kind}-more`);
    if (ranking.shown > 0) {
      firstNewRow.tabIndex = -1;
      firstNewRow.focus();
    }
    ranking.shown = end;
    button.hidden = end >= ranking.rows.length;
  }

  function renderRanking(kind, rows) {
    rankings[kind] = {rows, shown: 0};
    element(`${kind}-rows`).replaceChildren();
    element(`${kind}-table`).hidden = rows.length === 0;
    element(`${kind}-empty`).hidden = rows.length > 0;
    appendRows(kind);
  }

  function showSession(fileName, data) {
    element('session-name').textContent = fileName;
    element('active-time').textContent = duration(data.activeMs);
    element('total-downs').textContent = number.format(data.totalDowns);
    element('rate').textContent = rate(data.rateTenths);
    element('gaps').textContent = number.format(data.gapCount);
    element('gap-time').textContent = `${duration(data.gapMs)} суммарно`;
    const quality = element('quality');
    quality.hidden = data.quality.status === 'complete';
    quality.textContent = quality.hidden ? '' : partialReason(data);
    renderRanking('keys', data.keys);
    renderRanking('chords', data.chords);
    element('session').hidden = false;
  }

  element('open-file').addEventListener('click', () => input.click());
  for (const kind of Object.keys(rankings)) {
    element(`${kind}-more`).addEventListener('click', () => appendRows(kind));
  }
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    const read = ++latestRead;
    error.textContent = '';
    status.textContent = 'Читаем файл…';
    try {
      if (file.size > maxBytes) throw new Error('Файл превышает 16 МиБ.');
      let bytes;
      try {
        bytes = await file.arrayBuffer();
      } catch {
        throw new Error('Не удалось прочитать файл. Выберите его ещё раз.');
      }
      if (read !== latestRead) return;
      showSession(file.name, readSession(bytes));
      status.textContent = 'Сессия открыта.';
    } catch (failure) {
      if (read !== latestRead) return;
      status.textContent = '';
      error.textContent = failure.message;
    }
  });
})();
