const key = location.pathname.split('/').filter(Boolean)[1];
const apiBase = `/api/${encodeURIComponent(key)}`;
let state = {
  me: null,
  participants: [],
  entries: [],
  timezone: 'Asia/Shanghai',
  authorId: null,
  query: '',
  pageSize: 40,
  limit: 40,
  hasMore: false,
  continuesEntryId: null,
};

const presets = {
  "暖白墨绿": { paper: "#f6f0df", ink: "#26342f", accent: "#8a5b3d", reply: "#e8eee5" },
  "奶油琥珀": { paper: "#fff2d6", ink: "#3f3328", accent: "#a36520", reply: "#f4dfbd" },
  "浅粉薄荷": { paper: "#fff3f5", ink: "#35524c", accent: "#b96f86", reply: "#e2f1ea" },
  "夜蓝月光": { paper: "#18212b", ink: "#e6edf1", accent: "#d8b777", reply: "#243443" },
  "夜蓝旧金": { paper: "#192331", ink: "#f0e8d7", accent: "#cba96e", reply: "#263544" },
};
const defaultTheme = presets['夜蓝旧金'];
let currentTheme = { ...defaultTheme };
const fontChoices = new Set(['default', 'wenkai', 'xiaolai']);
const defaultFonts = { title: 'xiaolai', body: 'xiaolai' };
let currentFonts = { ...defaultFonts };

function storedJSON(name, fallback) {
  try {
    return JSON.parse(localStorage.getItem(name) || 'null') || fallback;
  } catch {
    return fallback;
  }
}

function htmlEscape(value) {
  const div = document.createElement('div');
  div.textContent = value ?? '';
  return div.innerHTML;
}

function participantName(id) {
  return state.participants.find(item => item.id === id)?.display_name || id;
}

function formatDiaryTime(value) {
  return new Date(value).toLocaleString('zh-CN', { timeZone: state.timezone });
}

function formatDiaryDay(day) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
}

async function api(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || '请求失败');
  return data;
}

function dateValueForTimezone(timeZone, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function renderAudience() {
  const root = document.querySelector('#audienceList');
  root.innerHTML = '';
  state.participants.filter(item => item.id !== state.me.id).forEach(item => {
    const label = document.createElement('label');
    label.className = 'chip';
    label.innerHTML = `<input type="checkbox" value="${htmlEscape(item.id)}">${htmlEscape(item.display_name)}`;
    root.append(label);
  });
}

function setAuthorFilter(authorId) {
  state.authorId = authorId;
  state.limit = state.pageSize;
  const url = new URL(location.href);
  if (authorId) url.searchParams.set('author', authorId);
  else url.searchParams.delete('author');
  history.replaceState(null, '', url);
  renderAuthorFilters();
  loadTimeline().catch(error => {
    document.querySelector('#emptyState').textContent = `翻页失败：${error.message}`;
  });
}

function renderAuthorFilters() {
  const root = document.querySelector('#authorFilters');
  root.replaceChildren();
  const choices = [{ id: null, display_name: '全部' }, ...state.participants];
  choices.forEach(person => {
    const button = document.createElement('button');
    const selected = state.authorId === person.id;
    button.type = 'button';
    button.className = `author-filter${selected ? ' active' : ''}`;
    button.textContent = person.display_name;
    button.setAttribute('aria-pressed', String(selected));
    button.addEventListener('click', () => setAuthorFilter(person.id));
    root.append(button);
  });
}

function visibilityLabel(value) {
  return { shared: '共同可见', private: '仅自己', selected: '指定可见', challenge: '趣味锁' }[value] || value;
}

async function loadReplies(entry, root, counter) {
  if (entry.locked) return;
  if (counter) {
    counter.textContent = '查看回应';
    delete counter.dataset.loadFailed;
  }
  try {
    const data = await api(`/entries/${entry.id}/replies`);
    root.replaceChildren();
    if (counter) counter.textContent = `${data.replies.length} 条回应`;
    data.replies.forEach(reply => {
      const card = document.createElement('div');
      card.className = 'reply';
      card.dataset.replyId = reply.id;

      const meta = document.createElement('small');
      const edited = reply.updated_at && reply.updated_at !== reply.created_at ? ' · 已编辑' : '';
      meta.textContent = `${participantName(reply.author_id)} · ${formatDiaryTime(reply.created_at)}${edited}`;
      card.append(meta);

      const content = document.createElement('p');
      content.textContent = reply.body;
      card.append(content);

      if (reply.author_id === state.me.id) {
        const actions = document.createElement('div');
        actions.className = 'reply-actions';
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.className = 'text-button';
        editButton.textContent = '编辑';
        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'text-button danger-button';
        deleteButton.textContent = '删除';
        actions.append(editButton, deleteButton);
        card.append(actions);

        const editor = document.createElement('div');
        editor.className = 'reply-editor hidden';
        const input = document.createElement('textarea');
        input.rows = 3;
        input.value = reply.body;
        const editorActions = document.createElement('div');
        editorActions.className = 'reply-editor-actions';
        const status = document.createElement('span');
        status.className = 'muted';
        const cancelButton = document.createElement('button');
        cancelButton.type = 'button';
        cancelButton.className = 'text-button';
        cancelButton.textContent = '取消';
        const saveButton = document.createElement('button');
        saveButton.type = 'button';
        saveButton.className = 'text-button';
        saveButton.textContent = '保存';
        editorActions.append(status, cancelButton, saveButton);
        editor.append(input, editorActions);
        card.append(editor);

        editButton.addEventListener('click', () => {
          content.classList.add('hidden');
          actions.classList.add('hidden');
          editor.classList.remove('hidden');
          input.focus();
        });
        cancelButton.addEventListener('click', () => {
          editor.classList.add('hidden');
          content.classList.remove('hidden');
          actions.classList.remove('hidden');
          status.textContent = '';
          input.value = reply.body;
        });
        saveButton.addEventListener('click', async () => {
          if (!input.value.trim()) { status.textContent = '回应不能为空。'; return; }
          status.textContent = '正在保存……';
          try {
            await api(`/replies/${reply.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ body: input.value }),
            });
            await refreshEntryReplies(entry);
          } catch (error) { status.textContent = error.message; }
        });
        deleteButton.addEventListener('click', async () => {
          if (!window.confirm('确定删除这条回应吗？')) return;
          try {
            await api(`/replies/${reply.id}`, { method: 'DELETE' });
            await refreshEntryReplies(entry);
          } catch (error) { window.alert(error.message); }
        });
      }
      root.append(card);
    });
  } catch (_) {
    root.replaceChildren();
    if (counter) {
      counter.textContent = '回应暂不可用';
      counter.dataset.loadFailed = 'true';
    }
  }
}

async function refreshEntryReplies(entry) {
  const cards = [...document.querySelectorAll('.entry')]
    .filter(card => card.dataset.entryId === entry.id);
  await Promise.all(cards.map(card => loadReplies(
    entry,
    card.querySelector('.replies'),
    card.querySelector('.reply-count'),
  )));
}

function splitVisualTitle(value) {
  const text = String(value || '').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const first = lines[0].trim();
  const rest = lines.slice(1).join('\n').trim();
  const looksLikeTitle = first.length > 0
    && first.length <= 24
    && !/[。！？!?，,；;：:]$/.test(first)
    && rest.length > 0;
  return looksLikeTitle ? { title: first, body: rest } : { title: '', body: text };
}

function showPage(entry) {
  const dialog = document.querySelector('#entryDialog');
  document.querySelector('#openPageDay').textContent = formatDiaryDay(entry.local_day);
  document.querySelector('#openPageContent').replaceChildren(renderEntry(entry, true));
  if (!dialog.open) dialog.showModal();
}

function setContinuation(entry) {
  state.continuesEntryId = entry?.id ?? null;
  document.querySelector('#continuationContext').classList.toggle('hidden', !entry);
  document.querySelector('#continuationLabel').textContent = entry
    ? `接续自 ${formatDiaryDay(entry.local_day)} · ${participantName(entry.author_id)}` : '';
  if (entry) {
    const dialog = document.querySelector('#entryDialog');
    if (dialog.open) dialog.close();
    document.querySelector('#entryBody').focus();
  }
}

function renderEntryLinks(entry, root) {
  function add(label, reference) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.textContent = `${label} ${formatDiaryDay(reference.diary_day)} · ${participantName(reference.author_id)}`;
    button.addEventListener('click', async () => {
      try {
        const data = await api(`/entries/${encodeURIComponent(reference.id)}`);
        showPage(data.entry);
      } catch {
        button.textContent = '这页暂时无法打开';
      }
    });
    root.append(button);
  }
  if (entry.continues) add('接续自', entry.continues);
  for (const child of entry.continuations || []) add('后来', child);
}

function renderEntry(entry, inDialog = false) {
  const fragment = document.querySelector('#entryTemplate').content.cloneNode(true);
  const article = fragment.querySelector('.entry');
  article.dataset.entryId = entry.id;
  fragment.querySelector('.entry-author-name').textContent = participantName(entry.author_id);
  if (entry.unread) fragment.querySelector('.unread-dot').classList.remove('hidden');
  const entryTime = fragment.querySelector('.entry-time');
  const diaryDay = entry.local_day || entry.diary_day;
  const createdLabel = `写于 ${formatDiaryTime(entry.created_at)}`;
  entryTime.textContent = formatDiaryDay(diaryDay);
  entryTime.title = createdLabel;
  entryTime.setAttribute('aria-label', `${formatDiaryDay(diaryDay)}，${createdLabel}`);
  const createdDay = dateValueForTimezone(state.timezone, new Date(entry.created_at));
  if (createdDay !== diaryDay) {
    const createdAt = fragment.querySelector('.entry-created-at');
    createdAt.textContent = `补写于 ${formatDiaryTime(entry.created_at)}`;
    createdAt.classList.remove('hidden');
  }
  const visibilityBadge = fragment.querySelector('.visibility-badge');
  visibilityBadge.textContent = visibilityLabel(entry.visibility);
  visibilityBadge.dataset.visibility = entry.visibility;

  const preview = fragment.querySelector('.entry-preview');
  if (entry.preview) { preview.textContent = `“${entry.preview}”`; preview.classList.remove('hidden'); }

  const body = fragment.querySelector('.entry-body');
  const locked = fragment.querySelector('.locked-box');
  const replyRow = fragment.querySelector('.reply-row');
  const replies = fragment.querySelector('.replies');
  const entryTitle = fragment.querySelector('.entry-title');
  const entryFooter = fragment.querySelector('.entry-footer');
  const replyToggle = fragment.querySelector('.reply-toggle');
  const replyCount = fragment.querySelector('.reply-count');
  const entryActions = fragment.querySelector('.entry-actions');
  const editRow = fragment.querySelector('.edit-entry-row');

  if (entry.author_id === state.me.id) {
    entryActions.classList.remove('hidden');
    const editInput = editRow.querySelector('.edit-entry-input');
    const editStatus = editRow.querySelector('.edit-entry-status');
    entryActions.querySelector('.edit-entry-button').addEventListener('click', () => {
      editInput.value = entry.body || '';
      editStatus.textContent = '';
      body.classList.add('hidden');
      editRow.classList.remove('hidden');
      editInput.focus();
    });
    editRow.querySelector('.cancel-edit-button').addEventListener('click', () => {
      editRow.classList.add('hidden');
      body.classList.remove('hidden');
    });
    editRow.querySelector('.save-edit-button').addEventListener('click', async () => {
      if (!editInput.value.trim()) { editStatus.textContent = '这一页还没有字。'; return; }
      editStatus.textContent = '正在修改……';
      try {
        const data = await api(`/entries/${entry.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: editInput.value }),
        });
        if (inDialog) showPage(data.entry);
        await loadTimeline();
      } catch (error) { editStatus.textContent = error.message; }
    });
    entryActions.querySelector('.delete-entry-button').addEventListener('click', async () => {
      if (!window.confirm('确定删除这一篇日记吗？它下面的回应也会一起删除。')) return;
      try {
        await api(`/entries/${entry.id}`, { method: 'DELETE' });
        if (inDialog) document.querySelector('#entryDialog').close();
        if (state.continuesEntryId === entry.id) setContinuation(null);
        await loadTimeline();
      } catch (error) { window.alert(error.message); }
    });
  }

  if (entry.locked) {
    body.classList.add('hidden');
    locked.classList.remove('hidden');
    locked.querySelector('.lock-question').textContent = entry.challenge_question || '这一页上了锁。';
    locked.querySelector('.lock-hint').textContent = entry.challenge_hint ? `提示：${entry.challenge_hint}` : '';
    locked.querySelector('.unlock-button').addEventListener('click', async () => {
      const answer = locked.querySelector('.unlock-answer').value;
      const status = locked.querySelector('.unlock-status');
      try {
        const data = await api(`/entries/${entry.id}/unlock`, { method: 'POST', body: JSON.stringify({ answer }) });
        if (!data.unlocked) { status.textContent = '还差一点，再想想。'; return; }
        status.textContent = '咔哒——打开了。';
        await loadTimeline();
      } catch (error) { status.textContent = error.message; }
    });
  } else {
    renderEntryLinks(entry, fragment.querySelector('.entry-links'));
    fragment.querySelector('.continue-entry-button').addEventListener('click', () => setContinuation(entry));
    const visual = splitVisualTitle(entry.body);
    if (visual.title) {
      entryTitle.textContent = visual.title;
      entryTitle.classList.remove('hidden');
    }
    body.textContent = visual.body;
    entryFooter.classList.remove('hidden');
    loadReplies(entry, replies, replyCount);
    replyToggle.setAttribute('aria-expanded', 'false');
    replyToggle.addEventListener('click', () => {
      const opening = replyRow.classList.contains('hidden');
      replyRow.classList.toggle('hidden', !opening);
      replies.classList.toggle('hidden', !opening);
      replyToggle.setAttribute('aria-expanded', String(opening));
      if (opening && replyCount.dataset.loadFailed === 'true') {
        loadReplies(entry, replies, replyCount);
      }
    });
    replyRow.querySelector('.cancel-reply-button').addEventListener('click', () => {
      replyRow.classList.add('hidden');
      replies.classList.add('hidden');
      replyToggle.setAttribute('aria-expanded', 'false');
      replyToggle.focus();
    });
    replyRow.querySelector('.reply-button').addEventListener('click', async () => {
      const input = replyRow.querySelector('.reply-input');
      if (!input.value.trim()) return;
      try {
        await api(`/entries/${entry.id}/replies`, { method: 'POST', body: JSON.stringify({ body: input.value }) });
        input.value = '';
        await refreshEntryReplies(entry);
      } catch (error) { input.placeholder = error.message; }
    });
    if (entry.unread && !inDialog) {
      setTimeout(() => {
        api(`/entries/${entry.id}/read`, { method: 'POST', body: '{}' }).catch(() => {});
      }, 1200);
    }
  }
  return fragment;
}

function renderTimeline() {
  const root = document.querySelector('#timeline');
  const empty = document.querySelector('#emptyState');
  root.innerHTML = '';
  const selectedName = state.authorId ? participantName(state.authorId) : null;
  empty.textContent = state.query
    ? `没有找到包含“${state.query}”的日记。`
    : selectedName
      ? `${selectedName} 还没有留下你能看到的日记。`
      : '这里还是一页空白。第一行字在等你。';
  empty.classList.toggle('hidden', state.entries.length > 0);
  state.entries.forEach(entry => {
    root.append(renderEntry(entry));
  });
  document.querySelector('#loadMoreButton').classList.toggle('hidden', !state.hasMore);
}

async function loadTimeline() {
  const authorQuery = state.authorId ? `&author_id=${encodeURIComponent(state.authorId)}` : '';
  const searchQuery = state.query ? `&query=${encodeURIComponent(state.query)}` : '';
  const data = await api(`/timeline?limit=${state.limit + 1}${authorQuery}${searchQuery}`);
  state.hasMore = data.entries.length > state.limit;
  state.entries = data.entries.slice(0, state.limit);
  renderTimeline();
}

function selectedAudience() {
  return [...document.querySelectorAll('#audienceList input:checked')].map(input => input.value);
}

async function saveEntry() {
  const status = document.querySelector('#composerStatus');
  const visibility = document.querySelector('#visibility').value;
  const body = document.querySelector('#entryBody').value;
  if (!body.trim()) { status.textContent = '这一页还没有字。'; return; }
  const payload = {
    body,
    diary_day: document.querySelector('#diaryDay').value,
    visibility,
    audience: ['selected', 'challenge'].includes(visibility) ? selectedAudience() : [],
  };
  if (state.continuesEntryId) payload.continues_entry_id = state.continuesEntryId;
  if (visibility === 'challenge') {
    payload.challenge_question = document.querySelector('#challengeQuestion').value;
    payload.challenge_answers = document.querySelector('#challengeAnswers').value.split('|').map(x => x.trim()).filter(Boolean);
    payload.challenge_hint = document.querySelector('#challengeHint').value;
    payload.preview = document.querySelector('#preview').value;
  }
  status.textContent = '墨迹还没干……';
  const saveButton = document.querySelector('#saveEntry');
  saveButton.disabled = true;
  try {
    await api('/entries', { method: 'POST', body: JSON.stringify(payload) });
    document.querySelector('#entryBody').value = '';
    setContinuation(null);
    status.textContent = '已经写进这一页。';
    await loadTimeline();
  } catch (error) { status.textContent = error.message; }
  finally { saveButton.disabled = false; }
}

function relativeLuminance(hex) {
  const normalized = String(hex || '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return 0;
  const channels = normalized.match(/.{2}/g).map(value => parseInt(value, 16) / 255).map(value => (
    value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4
  ));
  return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
}

function contrastRatio(first, second) {
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + .05) / (darker + .05);
}

function mixHex(first, second, firstWeight) {
  const parse = value => String(value).replace('#', '').match(/.{2}/g).map(channel => parseInt(channel, 16));
  const firstChannels = parse(first);
  const secondChannels = parse(second);
  const mixed = firstChannels.map((channel, index) => (
    Math.round(channel * firstWeight + secondChannels[index] * (1 - firstWeight))
      .toString(16).padStart(2, '0')
  ));
  return `#${mixed.join('')}`;
}

function meetsContrast(foreground, backgrounds, target = 4.5) {
  const foregroundLuminance = relativeLuminance(foreground);
  return backgrounds.every(background => (
    contrastRatio(foregroundLuminance, relativeLuminance(background)) >= target
  ));
}

function readableTint(foreground, backgrounds) {
  for (let weight = .72; weight <= 1.001; weight += .04) {
    const candidate = mixHex(foreground, backgrounds[0], weight);
    if (meetsContrast(candidate, backgrounds)) return candidate;
  }
  return foreground;
}

function readableAccentText(accent, ink, backgrounds) {
  for (let accentWeight = 1; accentWeight >= -.001; accentWeight -= .1) {
    const candidate = mixHex(accent, ink, Math.max(0, accentWeight));
    if (meetsContrast(candidate, backgrounds)) return candidate;
  }
  return ink;
}

function readableAccentInk(background) {
  const backgroundLuminance = relativeLuminance(background);
  const dark = { color: '#101821', luminance: relativeLuminance('#101821') };
  const light = { color: '#fffaf0', luminance: relativeLuminance('#fffaf0') };
  return contrastRatio(backgroundLuminance, dark.luminance) >= contrastRatio(backgroundLuminance, light.luminance)
    ? dark.color : light.color;
}

function applyTheme(theme) {
  currentTheme = { ...theme };
  const root = document.documentElement;
  Object.entries(currentTheme).forEach(([name, value]) => root.style.setProperty(`--${name}`, value));
  const paperDeep = mixHex(currentTheme.paper, '#000000', .84);
  const promptBackground = mixHex(paperDeep, currentTheme.reply, .576);
  const badgeBackground = mixHex(currentTheme.accent, currentTheme.reply, .08);
  const textBackgrounds = [currentTheme.paper, currentTheme.reply, promptBackground, badgeBackground];
  root.style.setProperty('--accent-ink', readableAccentInk(currentTheme.accent));
  root.style.setProperty('--accent-text', readableAccentText(currentTheme.accent, currentTheme.ink, textBackgrounds));
  root.style.setProperty('--muted', readableTint(currentTheme.ink, textBackgrounds));
  root.style.setProperty('--danger', relativeLuminance(currentTheme.paper) < .35 ? '#f5a099' : '#943f39');
  document.querySelectorAll('[data-theme-key]').forEach(input => input.value = currentTheme[input.dataset.themeKey]);
  localStorage.setItem('shared-diary-theme', JSON.stringify(currentTheme));
}

function applyFonts(fonts) {
  const normalized = {
    title: fontChoices.has(fonts?.title) ? fonts.title : defaultFonts.title,
    body: fontChoices.has(fonts?.body) ? fonts.body : defaultFonts.body,
  };
  currentFonts = normalized;
  const root = document.documentElement;
  root.dataset.titleFont = normalized.title;
  root.dataset.bodyFont = normalized.body;
  document.querySelector('#titleFontSelect').value = normalized.title;
  document.querySelector('#bodyFontSelect').value = normalized.body;
  localStorage.setItem('shared-diary-fonts', JSON.stringify(currentFonts));
}

function setupTheme() {
  const storedTheme = storedJSON('shared-diary-theme', null);
  const storedFonts = storedJSON('shared-diary-fonts', null);
  const uiVersion = localStorage.getItem('shared-diary-ui-version');
  const legacyThemes = Object.values(presets);
  const legacyPreset = storedTheme && legacyThemes.some(theme => (
    ['paper', 'ink', 'accent', 'reply'].every(key => theme[key] === storedTheme[key])
  ));
  const shouldKeepStoredTheme = storedTheme && (uiVersion === '0.7' || !legacyPreset);
  const saved = shouldKeepStoredTheme ? storedTheme : defaultTheme;
  applyTheme(saved);
  applyFonts(storedFonts || defaultFonts);
  localStorage.setItem('shared-diary-ui-version', '0.7');
  const list = document.querySelector('#presetList');
  Object.entries(presets).forEach(([name, theme]) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'preset'; button.textContent = name;
    button.addEventListener('click', () => applyTheme(theme));
    list.append(button);
  });
  document.querySelectorAll('[data-theme-key]').forEach(input => input.addEventListener('input', () => {
    const theme = { ...currentTheme };
    document.querySelectorAll('[data-theme-key]').forEach(item => theme[item.dataset.themeKey] = item.value);
    applyTheme(theme);
  }));
  document.querySelector('#titleFontSelect').addEventListener('change', event => {
    applyFonts({ ...currentFonts, title: event.target.value });
  });
  document.querySelector('#bodyFontSelect').addEventListener('change', event => {
    applyFonts({ ...currentFonts, body: event.target.value });
  });
  document.querySelector('#themeButton').addEventListener('click', () => document.querySelector('#themeDialog').showModal());
  document.querySelector('#resetTheme').addEventListener('click', () => {
    applyTheme(defaultTheme);
    applyFonts(defaultFonts);
  });
}

async function init() {
  setupTheme();
  const identity = await api('/me');
  state.me = identity.me; state.participants = identity.participants;
  state.timezone = identity.timezone || state.timezone;
  const dayInput = document.querySelector('#diaryDay');
  dayInput.value = dateValueForTimezone(state.timezone);
  dayInput.max = dayInput.value;
  dayInput.addEventListener('focus', () => { dayInput.max = dateValueForTimezone(state.timezone); });
  const requestedAuthor = new URL(location.href).searchParams.get('author');
  state.authorId = state.participants.some(item => item.id === requestedAuthor)
    ? requestedAuthor
    : null;
  document.querySelector('#welcome').textContent = state.me.display_name;
  renderAudience();
  renderAuthorFilters();

  document.querySelector('#visibility').addEventListener('change', event => {
    const value = event.target.value;
    document.querySelector('#audiencePanel').classList.toggle('hidden', !['selected', 'challenge'].includes(value));
    document.querySelector('#challengePanel').classList.toggle('hidden', value !== 'challenge');
  });
  document.querySelector('#saveEntry').addEventListener('click', saveEntry);
  document.querySelector('#cancelContinuation').addEventListener('click', () => setContinuation(null));
  const memoryButton = document.querySelector('#memoryButton');
  memoryButton.addEventListener('click', async () => {
    memoryButton.disabled = true;
    const status = document.querySelector('#memoryStatus');
    status.textContent = '';
    try {
      const data = await api('/memory');
      if (data.entry) showPage(data.entry);
      else status.textContent = '还没有可以翻开的旧日记。';
    } catch (error) { status.textContent = error.message; }
    finally { memoryButton.disabled = false; }
  });
  document.querySelector('#entryDialog').addEventListener('close', () => {
    document.querySelector('#openPageContent').replaceChildren();
  });
  const runSearch = () => {
    state.query = document.querySelector('#searchInput').value.trim();
    state.limit = state.pageSize;
    document.querySelector('#clearSearchButton').classList.toggle('hidden', !state.query);
    loadTimeline().catch(error => {
      document.querySelector('#emptyState').textContent = `搜索失败：${error.message}`;
    });
  };
  document.querySelector('#searchButton').addEventListener('click', runSearch);
  document.querySelector('#searchInput').addEventListener('keydown', event => {
    if (event.key === 'Enter') runSearch();
  });
  document.querySelector('#clearSearchButton').addEventListener('click', () => {
    document.querySelector('#searchInput').value = '';
    runSearch();
  });
  document.querySelector('#loadMoreButton').addEventListener('click', async () => {
    state.limit += state.pageSize;
    await loadTimeline();
  });
  document.querySelector('#exportButton').addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = `${apiBase}/export`;
    link.download = '';
    document.body.append(link);
    link.click();
    link.remove();
  });
  document.querySelector('#refreshButton').addEventListener('click', loadTimeline);
  await loadTimeline();
}

init().catch(error => {
  document.querySelector('#welcome').textContent = `翻页失败：${error.message}`;
});
