'use strict';

(() => {
  const {maxBytes, readSession, compareSessions, keyLabel} = RecorderAnalytics;
  const element = id => document.getElementById(id);
  const number = new Intl.NumberFormat('ru-RU');
  const seconds = new Intl.NumberFormat('ru-RU', {minimumFractionDigits: 3, maximumFractionDigits: 3});
  const first = {
    input: element('session-file'), status: element('import-status'), error: element('import-error'),
    session: null, latestRead: 0
  };
  const second = {
    input: element('comparison-file'), status: element('comparison-status'), error: element('comparison-error'),
    session: null, latestRead: 0
  };
  const openFile = element('open-file');
  const openComparison = element('open-comparison');
  const rankings = new Map();
  const renderMap = AnalyticsMap.mount(element('activity-map'), {
    keyLabel, count: number.format, rate, signedRate
  });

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

  function signedRate(tenths) {
    if (tenths === null) return '—';
    if (tenths === 0n) return rate(tenths);
    return tenths < 0n ? `−${rate(-tenths)}` : `+${rate(tenths)}`;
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
    const ranking = rankings.get(kind);
    const body = element(`${kind}-rows`);
    const batch = document.createDocumentFragment();
    const end = Math.min(ranking.shown + 100, ranking.rows.length);
    for (const data of ranking.rows.slice(ranking.shown, end)) {
      const row = batch.appendChild(document.createElement('tr'));
      ranking.insertCells(row, data);
    }
    const firstNewRow = batch.firstElementChild;
    body.appendChild(batch);
    const button = element(`${kind}-more`);
    if (ranking.shown > 0 && firstNewRow) {
      firstNewRow.tabIndex = -1;
      firstNewRow.focus();
    }
    ranking.shown = end;
    button.hidden = end >= ranking.rows.length;
  }

  function renderRanking(kind, rows, insertCells) {
    rankings.set(kind, {rows, shown: 0, insertCells});
    element(`${kind}-rows`).replaceChildren();
    element(`${kind}-table`).hidden = rows.length === 0;
    element(`${kind}-empty`).hidden = rows.length > 0;
    appendRows(kind);
  }

  function singleCells(row, {label, count}) {
    row.insertCell().textContent = label;
    row.insertCell().textContent = number.format(count);
  }

  function comparisonCells(row, {label, firstCount, secondCount, firstRate, secondRate, delta}) {
    const title = row.appendChild(document.createElement('th'));
    title.scope = 'row';
    title.textContent = label;
    for (const [count, frequency] of [[firstCount, firstRate], [secondCount, secondRate]]) {
      const cell = row.insertCell();
      cell.textContent = number.format(count);
      const detail = cell.appendChild(document.createElement('span'));
      detail.className = 'detail';
      detail.textContent = frequency === null ? '—' : `${rate(frequency)} / мин`;
    }
    row.insertCell().textContent = signedRate(delta);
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
    renderMap(element('single-map'), data.keys);
    renderRanking('keys', data.keys, singleCells);
    renderRanking('chords', data.chords, singleCells);
    element('session').hidden = false;
  }

  function comparisonCard(title, {fileName, data}) {
    const card = element('comparison-card').content.cloneNode(true);
    card.querySelector('h3').textContent = title;
    card.querySelector('.file-name').textContent = fileName;
    card.querySelector('.active').textContent = duration(data.activeMs);
    card.querySelector('.gap-summary').textContent = `${number.format(data.gapCount)} · ${duration(data.gapMs)} суммарно`;
    const quality = card.querySelector('.recording-quality');
    const partial = data.quality.status === 'partial';
    quality.textContent = partial ? partialReason(data) : 'Запись завершена';
    quality.classList.add(...(partial ? ['notice', 'warning'] : ['muted']));
    return card;
  }

  function showSessions() {
    const comparing = second.session !== null;
    openFile.textContent = comparing ? 'Заменить первую сессию' : 'Открыть JSON';
    openComparison.textContent = comparing ? 'Заменить вторую сессию' : 'Сравнить с другой сессией';
    openComparison.hidden = false;
    element('comparison').hidden = !comparing;
    if (!comparing) {
      showSession(first.session.fileName, first.session.data);
      return;
    }

    element('session').hidden = true;
    element('comparison-sessions').replaceChildren(
      comparisonCard('Первая сессия', first.session),
      comparisonCard('Вторая сессия', second.session)
    );
    const firstData = first.session.data;
    const secondData = second.session.data;
    const {keys, chords} = compareSessions(firstData, secondData);
    const comparisonTime = {first: firstData.activeMs > 0, second: secondData.activeMs > 0};
    element('comparison-unavailable').hidden = comparisonTime.first && comparisonTime.second;
    renderMap(element('compare-map'), keys, comparisonTime);
    renderRanking('compare-keys', keys, comparisonCells);
    renderRanking('compare-chords', chords, comparisonCells);
  }

  async function importSession(slot) {
    const {input, status, error} = slot;
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    const read = ++slot.latestRead;
    error.textContent = '';
    status.textContent = slot === second ? 'Читаем файл второй сессии…' : 'Читаем файл…';
    try {
      if (file.size > maxBytes) throw new Error('Файл превышает 16 МиБ.');
      let bytes;
      try {
        bytes = await file.arrayBuffer();
      } catch {
        throw new Error('Не удалось прочитать файл. Выберите его ещё раз.');
      }
      if (read !== slot.latestRead) return;
      slot.session = {fileName: file.name, data: readSession(bytes)};
      showSessions();
      status.textContent = slot === second ? 'Вторая сессия открыта.' : 'Сессия открыта.';
    } catch (failure) {
      if (read !== slot.latestRead) return;
      status.textContent = '';
      error.textContent = slot === second ? `Вторая сессия. ${failure.message}` : failure.message;
    }
  }

  openFile.addEventListener('click', () => first.input.click());
  openComparison.addEventListener('click', () => second.input.click());
  first.input.addEventListener('change', () => importSession(first));
  second.input.addEventListener('change', () => importSession(second));
  for (const kind of ['keys', 'chords', 'compare-keys', 'compare-chords']) {
    element(`${kind}-more`).addEventListener('click', () => appendRows(kind));
  }
  element('close-comparison').addEventListener('click', () => {
    second.latestRead++;
    second.session = null;
    second.status.textContent = '';
    second.error.textContent = '';
    element('comparison-sessions').replaceChildren();
    renderRanking('compare-keys', [], comparisonCells);
    renderRanking('compare-chords', [], comparisonCells);
    showSessions();
    openComparison.focus();
  });
})();
