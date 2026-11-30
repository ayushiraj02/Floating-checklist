/* ================================================================
   Floating Checklist — Renderer Logic
   Date-wise tracking · Sections · Carry-forward
   ================================================================ */

(() => {
  'use strict';

  // ── Storage keys ───────────────────────────────────────────────
  const TASKS_KEY = 'floating-checklist-tasks';
  const SECTIONS_KEY = 'floating-checklist-sections';

  // ── State ──────────────────────────────────────────────────────
  let tasks = [];
  let sections = [];
  let selectedDate = getTodayStr();
  let currentFilter = 'all';
  let selectedPriority = 'low';
  let selectedSectionId = '';

  // ── DOM refs ───────────────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);
  const taskInput = $('#task-input');
  const btnAdd = $('#btn-add');
  const taskContainer = $('#task-container');
  const emptyState = $('#empty-state');
  const taskCount = $('#task-count');
  const btnPin = $('#btn-pin');
  const btnMinimize = $('#btn-minimize');
  const btnClose = $('#btn-close');
  const opacitySlider = $('#opacity-slider');
  const opacityValue = $('#opacity-value');
  const btnClearDone = $('#btn-clear-done');
  const priorityBtns = document.querySelectorAll('.priority-btn');
  const filterBtns = document.querySelectorAll('.filter-btn');

  // Date nav
  const dateText = $('#date-text');
  const btnPrevDay = $('#btn-prev-day');
  const btnNextDay = $('#btn-next-day');
  const btnToday = $('#btn-today');

  // Overdue
  const overdueBanner = $('#overdue-banner');
  const overdueText = $('#overdue-text');
  const btnCarryForward = $('#btn-carry-forward');

  // Sections
  const sectionInput = $('#section-input');
  const btnAddSection = $('#btn-add-section');
  const sectionSelect = $('#section-select');
  const inputArea = $('#input-area');
  const addSectionRow = $('#add-section-row');

  // ── Date helpers ───────────────────────────────────────────────
  function getTodayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function shiftDate(isoStr, days) {
    const d = new Date(isoStr + 'T12:00:00');
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatDateLabel(isoStr) {
    const today = getTodayStr();
    const yesterday = shiftDate(today, -1);
    const tomorrow = shiftDate(today, 1);
    if (isoStr === today) return 'Today';
    if (isoStr === yesterday) return 'Yesterday';
    if (isoStr === tomorrow) return 'Tomorrow';
    const d = new Date(isoStr + 'T12:00:00');
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function formatFullDate(isoStr) {
    const d = new Date(isoStr + 'T12:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function isToday(isoStr) {
    return isoStr === getTodayStr();
  }

  function isPast(isoStr) {
    return isoStr < getTodayStr();
  }

  // ── Persistence ────────────────────────────────────────────────
  function saveTasks() {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
  }

  function loadTasks() {
    try {
      const raw = localStorage.getItem(TASKS_KEY);
      if (raw) {
        tasks = JSON.parse(raw);
        // Migration: add date to old tasks that don't have one
        tasks.forEach((t) => {
          if (!t.date) t.date = getTodayStr();
          if (t.sectionId === undefined) t.sectionId = '';
        });
      }
    } catch (_) {
      tasks = [];
    }
  }

  function saveSections() {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify(sections));
  }

  function loadSections() {
    try {
      const raw = localStorage.getItem(SECTIONS_KEY);
      if (raw) sections = JSON.parse(raw);
    } catch (_) {
      sections = [];
    }
  }

  // ── Unique ID ──────────────────────────────────────────────────
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // ── Overdue detection ─────────────────────────────────────────
  function getOverdueTasks() {
    const today = getTodayStr();
    return tasks.filter((t) => !t.done && t.date < today);
  }

  function updateOverdueBanner() {
    const overdue = getOverdueTasks();
    if (isToday(selectedDate) && overdue.length > 0) {
      overdueBanner.classList.remove('hidden');
      overdueText.textContent = `${overdue.length} overdue task${overdue.length > 1 ? 's' : ''} from previous days`;
    } else {
      overdueBanner.classList.add('hidden');
    }
  }

  function carryForward() {
    const today = getTodayStr();
    tasks.forEach((t) => {
      if (!t.done && t.date < today) {
        t.date = today;
      }
    });
    saveTasks();
    render();
  }

  // ── Date navigation ───────────────────────────────────────────
  function updateDateDisplay() {
    const label = formatDateLabel(selectedDate);
    const full = formatFullDate(selectedDate);
    dateText.textContent = label === 'Today' || label === 'Yesterday' || label === 'Tomorrow'
      ? `${label}, ${full}`
      : full;
    dateText.classList.toggle('is-today', isToday(selectedDate));

    // Show/hide "Jump to Today" button
    btnToday.classList.toggle('hidden', isToday(selectedDate));

    // Show/hide input area for past dates
    const showInput = isToday(selectedDate) || !isPast(selectedDate);
    inputArea.classList.toggle('hidden-for-past', !showInput);
    addSectionRow.classList.toggle('hidden-for-past', !showInput);
  }

  // ── Sections management ────────────────────────────────────────
  function addSection(name) {
    if (!name.trim()) return;
    sections.push({
      id: uid(),
      name: name.trim(),
      order: sections.length,
      collapsed: false,
    });
    saveSections();
    updateSectionSelect();
    render();
  }

  function deleteSection(id) {
    // Move tasks from this section to General
    tasks.forEach((t) => {
      if (t.sectionId === id) t.sectionId = '';
    });
    sections = sections.filter((s) => s.id !== id);
    saveSections();
    saveTasks();
    updateSectionSelect();
    render();
  }

  function renameSection(id, newName) {
    const s = sections.find((s) => s.id === id);
    if (s && newName.trim()) {
      s.name = newName.trim();
      saveSections();
      updateSectionSelect();
    }
  }

  function toggleSectionCollapse(id) {
    const s = sections.find((s) => s.id === id);
    if (s) {
      s.collapsed = !s.collapsed;
      saveSections();
      render();
    }
  }

  function updateSectionSelect() {
    sectionSelect.innerHTML = '<option value="">General</option>';
    sections.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name;
      sectionSelect.appendChild(opt);
    });
    sectionSelect.value = selectedSectionId;
  }

  // ── Render ─────────────────────────────────────────────────────
  function render() {
    updateDateDisplay();
    updateOverdueBanner();

    // Get tasks for the selected date
    let dateTasks = tasks.filter((t) => t.date === selectedDate);

    // If viewing today, also include overdue tasks shown inline
    let overdueTasks = [];
    if (isToday(selectedDate)) {
      overdueTasks = getOverdueTasks();
    }

    // Apply filter
    const filterFn = (t) => {
      if (currentFilter === 'active') return !t.done;
      if (currentFilter === 'completed') return t.done;
      return true;
    };

    dateTasks = dateTasks.filter(filterFn);
    overdueTasks = overdueTasks.filter(filterFn);

    // Combine: overdue tasks show at top of their respective sections
    const allVisibleIds = new Set([...dateTasks.map((t) => t.id), ...overdueTasks.map((t) => t.id)]);
    const allVisible = tasks.filter((t) => allVisibleIds.has(t.id));

    // Build section groups
    const sectionGroups = buildSectionGroups(allVisible, overdueTasks);

    // Render
    taskContainer.innerHTML = '';

    let totalVisible = 0;

    sectionGroups.forEach((group) => {
      const card = createSectionCard(group, overdueTasks);
      taskContainer.appendChild(card);
      totalVisible += group.tasks.length;
    });

    // Empty state
    if (totalVisible === 0) {
      emptyState.classList.add('visible');
    } else {
      emptyState.classList.remove('visible');
    }

    // Count (for selected date)
    const activeDateTasks = tasks.filter((t) => t.date === selectedDate && !t.done).length;
    taskCount.textContent = `${activeDateTasks} remaining`;
  }

  function buildSectionGroups(visibleTasks, overdueTasks) {
    const overdueIds = new Set(overdueTasks.map((t) => t.id));
    const groups = [];

    // General section (tasks with no sectionId)
    const generalTasks = visibleTasks.filter((t) => !t.sectionId);
    groups.push({
      id: '',
      name: 'General',
      collapsed: false,
      isDefault: true,
      tasks: generalTasks,
    });

    // User-created sections
    sections.forEach((s) => {
      const sectionTasks = visibleTasks.filter((t) => t.sectionId === s.id);
      groups.push({
        id: s.id,
        name: s.name,
        collapsed: s.collapsed,
        isDefault: false,
        tasks: sectionTasks,
      });
    });

    return groups;
  }

  function createSectionCard(group, overdueTasks) {
    const overdueIds = new Set(overdueTasks.map((t) => t.id));
    const card = document.createElement('div');
    card.className = 'section-card' + (group.collapsed ? ' collapsed' : '');
    card.dataset.sectionId = group.id;

    // Header
    const header = document.createElement('div');
    header.className = 'section-header';

    // Collapse icon
    const collapseIcon = document.createElement('span');
    collapseIcon.className = 'section-collapse-icon';
    collapseIcon.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

    // Section name
    const name = document.createElement('span');
    name.className = 'section-name';
    name.textContent = group.name;
    if (!group.isDefault) {
      name.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        startSectionEdit(name, group.id);
      });
    }

    // Count badge
    const count = document.createElement('span');
    count.className = 'section-count';
    count.textContent = group.tasks.length;

    header.append(collapseIcon, name, count);

    // Delete button (only for non-default sections)
    if (!group.isDefault) {
      const del = document.createElement('button');
      del.className = 'section-delete';
      del.title = 'Delete section';
      del.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="5" x2="19" y2="19"></line><line x1="19" y1="5" x2="5" y2="19"></line></svg>`;
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteSection(group.id);
      });
      header.appendChild(del);
    }

    // Click header to collapse/expand
    header.addEventListener('click', () => {
      if (group.isDefault) {
        // Don't collapse general
        return;
      }
      toggleSectionCollapse(group.id);
    });

    // Task list
    const ul = document.createElement('ul');
    ul.className = 'section-tasks';
    ul.dataset.sectionId = group.id;

    group.tasks.forEach((task) => {
      const li = createTaskElement(task, overdueIds.has(task.id));
      ul.appendChild(li);
    });

    // Drop zone for empty sections
    if (group.tasks.length === 0 && !group.collapsed) {
      ul.classList.add('empty-drop-zone');
      ul.textContent = 'Drop tasks here';
    }

    // Section-level drop events (for dropping tasks into sections)
    ul.addEventListener('dragover', onSectionDragOver);
    ul.addEventListener('dragenter', onSectionDragEnter);
    ul.addEventListener('dragleave', onSectionDragLeave);
    ul.addEventListener('drop', onSectionDrop);

    card.append(header, ul);
    return card;
  }

  function createTaskElement(task, isOverdue = false) {
    const li = document.createElement('li');
    li.className = 'task-item' + (task.done ? ' completed' : '') + (isOverdue ? ' carried-over' : '');
    li.dataset.id = task.id;
    li.dataset.priority = task.priority;
    li.draggable = true;

    // Checkbox
    const checkbox = document.createElement('div');
    checkbox.className = 'task-checkbox';
    checkbox.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    checkbox.addEventListener('click', () => toggleTask(task.id));

    // Text
    const text = document.createElement('span');
    text.className = 'task-text';
    text.textContent = task.text;
    text.addEventListener('dblclick', () => startInlineEdit(text, task.id));

    // Delete
    const del = document.createElement('button');
    del.className = 'task-delete';
    del.title = 'Delete task';
    del.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="5" x2="19" y2="19"></line><line x1="19" y1="5" x2="5" y2="19"></line></svg>`;
    del.addEventListener('click', () => removeTask(task.id, li));

    li.append(checkbox, text, del);

    // Task drag events
    li.addEventListener('dragstart', onDragStart);
    li.addEventListener('dragover', onDragOver);
    li.addEventListener('dragenter', onDragEnter);
    li.addEventListener('dragleave', onDragLeave);
    li.addEventListener('drop', onDrop);
    li.addEventListener('dragend', onDragEnd);

    return li;
  }

  // ── Task CRUD ──────────────────────────────────────────────────
  function addTask(text) {
    if (!text.trim()) return;
    tasks.unshift({
      id: uid(),
      text: text.trim(),
      done: false,
      priority: selectedPriority,
      date: selectedDate,
      sectionId: selectedSectionId,
      createdAt: Date.now(),
    });
    saveTasks();
    render();
  }

  function toggleTask(id) {
    const t = tasks.find((t) => t.id === id);
    if (t) {
      t.done = !t.done;
      saveTasks();
      render();
    }
  }

  function removeTask(id, el) {
    el.classList.add('removing');
    el.addEventListener('animationend', () => {
      tasks = tasks.filter((t) => t.id !== id);
      saveTasks();
      render();
    }, { once: true });
  }

  function updateTaskText(id, newText) {
    const t = tasks.find((t) => t.id === id);
    if (t && newText.trim()) {
      t.text = newText.trim();
      saveTasks();
    } else {
      render();
    }
  }

  function clearCompleted() {
    tasks = tasks.filter((t) => !(t.done && t.date === selectedDate));
    saveTasks();
    render();
  }

  // ── Inline edit (task text) ────────────────────────────────────
  function startInlineEdit(span, id) {
    span.contentEditable = true;
    span.focus();

    const range = document.createRange();
    range.selectNodeContents(span);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);

    function finish() {
      span.contentEditable = false;
      updateTaskText(id, span.textContent);
    }

    span.addEventListener('blur', finish, { once: true });
    span.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        span.blur();
      }
      if (e.key === 'Escape') {
        const t = tasks.find((t) => t.id === id);
        if (t) span.textContent = t.text;
        span.blur();
      }
    });
  }

  // ── Inline edit (section name) ─────────────────────────────────
  function startSectionEdit(span, sectionId) {
    span.contentEditable = true;
    span.focus();

    const range = document.createRange();
    range.selectNodeContents(span);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);

    function finish() {
      span.contentEditable = false;
      renameSection(sectionId, span.textContent);
    }

    span.addEventListener('blur', finish, { once: true });
    span.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        span.blur();
      }
      if (e.key === 'Escape') {
        const s = sections.find((s) => s.id === sectionId);
        if (s) span.textContent = s.name;
        span.blur();
      }
    });
  }

  // ── Drag & drop (task reorder within section) ──────────────────
  let dragSrcId = null;

  function onDragStart(e) {
    dragSrcId = this.dataset.id;
    this.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', this.dataset.id);
  }

  function onDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }

  function onDragEnter(e) {
    e.preventDefault();
    this.classList.add('drag-over');
  }

  function onDragLeave() {
    this.classList.remove('drag-over');
  }

  function onDrop(e) {
    e.stopPropagation();
    this.classList.remove('drag-over');

    const targetId = this.dataset.id;
    if (dragSrcId === targetId) return;

    const srcIdx = tasks.findIndex((t) => t.id === dragSrcId);
    const tgtIdx = tasks.findIndex((t) => t.id === targetId);
    if (srcIdx < 0 || tgtIdx < 0) return;

    // Also move to the same section as target
    const targetTask = tasks[tgtIdx];
    tasks[srcIdx].sectionId = targetTask.sectionId;

    const [moved] = tasks.splice(srcIdx, 1);
    tasks.splice(tgtIdx, 0, moved);

    saveTasks();
    render();
  }

  function onDragEnd() {
    this.classList.remove('dragging');
    document.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    document.querySelectorAll('.drag-over-section').forEach((el) => el.classList.remove('drag-over-section'));
  }

  // ── Drag & drop (into section) ─────────────────────────────────
  function onSectionDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }

  function onSectionDragEnter(e) {
    e.preventDefault();
    const card = this.closest('.section-card');
    if (card) card.classList.add('drag-over-section');
  }

  function onSectionDragLeave(e) {
    // Only remove if actually leaving the section
    const card = this.closest('.section-card');
    if (card && !card.contains(e.relatedTarget)) {
      card.classList.remove('drag-over-section');
    }
  }

  function onSectionDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    const card = this.closest('.section-card');
    if (card) card.classList.remove('drag-over-section');

    const sectionId = this.dataset.sectionId;
    const taskId = e.dataTransfer.getData('text/plain');
    if (!taskId) return;

    const task = tasks.find((t) => t.id === taskId);
    if (task) {
      task.sectionId = sectionId;
      saveTasks();
      render();
    }
  }

  // ── Priority selector ─────────────────────────────────────────
  priorityBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      priorityBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedPriority = btn.dataset.priority;
    });
  });

  // ── Filter buttons ─────────────────────────────────────────────
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      render();
    });
  });

  // ── Section select ─────────────────────────────────────────────
  sectionSelect.addEventListener('change', () => {
    selectedSectionId = sectionSelect.value;
  });

  // ── Add task triggers ──────────────────────────────────────────
  btnAdd.addEventListener('click', () => {
    addTask(taskInput.value);
    taskInput.value = '';
    taskInput.focus();
  });

  taskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      addTask(taskInput.value);
      taskInput.value = '';
    }
  });

  // ── Add section triggers ───────────────────────────────────────
  btnAddSection.addEventListener('click', () => {
    addSection(sectionInput.value);
    sectionInput.value = '';
    sectionInput.focus();
  });

  sectionInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      addSection(sectionInput.value);
      sectionInput.value = '';
    }
  });

  // ── Clear completed ────────────────────────────────────────────
  btnClearDone.addEventListener('click', clearCompleted);

  // ── Carry forward ──────────────────────────────────────────────
  btnCarryForward.addEventListener('click', carryForward);

  // ── Date navigation ────────────────────────────────────────────
  btnPrevDay.addEventListener('click', () => {
    selectedDate = shiftDate(selectedDate, -1);
    render();
  });

  btnNextDay.addEventListener('click', () => {
    selectedDate = shiftDate(selectedDate, 1);
    render();
  });

  btnToday.addEventListener('click', () => {
    selectedDate = getTodayStr();
    render();
  });

  // ── Window controls (via preload bridge) ───────────────────────
  if (window.electronAPI) {
    btnMinimize.addEventListener('click', () => window.electronAPI.minimize());
    btnClose.addEventListener('click', () => window.electronAPI.close());

    btnPin.addEventListener('click', async () => {
      const pinned = await window.electronAPI.togglePin();
      btnPin.classList.toggle('pinned', pinned);
      btnPin.title = pinned ? 'Unpin from top' : 'Pin to top';
    });

    window.electronAPI.getPinState().then((pinned) => {
      btnPin.classList.toggle('pinned', pinned);
      btnPin.title = pinned ? 'Unpin from top' : 'Pin to top';
    });

    window.electronAPI.getOpacity().then((val) => {
      opacitySlider.value = val;
      opacityValue.textContent = Math.round(val * 100) + '%';
    });

    opacitySlider.addEventListener('input', () => {
      const val = parseFloat(opacitySlider.value);
      opacityValue.textContent = Math.round(val * 100) + '%';
      window.electronAPI.setOpacity(val);
    });
  }

  // ── Init ───────────────────────────────────────────────────────
  loadTasks();
  loadSections();
  updateSectionSelect();
  render();
})();
