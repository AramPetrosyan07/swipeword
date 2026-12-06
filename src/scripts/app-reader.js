__appMixinReader = {};
__appMixinReader['_setReadSidebarCompact'] = function(compact) {
  const ids = ['sidePdfLast', 'sidePdfViewer', 'sidePdfRecent', 'sidePdfPinned', 'sidePdfText', 'sideWords'];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = compact ? 'none' : '';
  });
};

__appMixinReader['_openReadPage'] = function(mode) {
  this._readCurrentPage = mode;
  this._rememberScreen('screen-reader');
  this._setReadSidebarCompact(false);
  document.getElementById('readHome').style.display = 'none';
  document.querySelectorAll('.read-page').forEach((p) => p.classList.remove('active'));
  const pageEl = document.getElementById('read-page-' + mode);
  if (pageEl) pageEl.classList.add('active');

  themeManager.applyPagePalette(mode);
  const globalColorsBar = document.getElementById('themeColorsBar');
  if (globalColorsBar && document.getElementById('screen-reader').classList.contains('theme-colors-mode')) {
    document.getElementById('screen-reader').classList.remove('theme-colors-mode');
  }
  ['ytColorsBar', 'pdfColorsBar'].forEach((id) => {
    const bar = document.getElementById(id);
    if (bar) bar.style.display = 'none';
  });

  document.getElementById('btnReaderBack').style.display = '';
  document.getElementById('btnReaderMenu').style.display = '';
  this._updateTranslationSidebarBtnVisibility();

  if (mode === 'pdf') {
    this._activatePdfRail();
    this._showPdfView(this._pdfViewMode);
  } else {
    this._deactivatePdfRail();
  }

  if (mode === 'youtube' && typeof this._updateYoutubeRecommendations === 'function') {
    this._updateYoutubeRecommendations();
  }

  if (mode === 'textpractice' && typeof textPractice !== 'undefined') {
    textPractice.open();
  }
};

__appMixinReader['_setPdfViewMode'] = function(view) {
  this._pdfViewMode = view;
  if (appStore.data) {
    appStore.data.pdfViewMode = view;
    appStore.save();
  }
  this._syncPdfSidebarButtons();
};

__appMixinReader['_showPdfView'] = function(view) {
  if (view === 'recent') this._pdfShowRecents();
  else if (view === 'pinned') this._pdfShowPinned();
  else if (view === 'text') this._showTextPanel();
  else if (view === 'last') this._pdfOpenLast();
  else this._pdfShowViewer();
};

__appMixinReader['_backToReadHome'] = function() {
  if (this._pdfSaveScrollTimer) clearTimeout(this._pdfSaveScrollTimer);
  this._pdfSaveScroll();
  this._resetReadPage();
  this._setReadSidebarCompact(true);
  this._deactivatePdfRail();
  document.getElementById('readHome').style.display = '';
  document.querySelectorAll('.read-page').forEach((p) => p.classList.remove('active'));
  document.getElementById('btnReaderBack').style.display = 'none';
  document.getElementById('btnReaderMenu').style.display = '';
  this._readCurrentPage = null;
  this._rememberScreen('screen-reader');
  this._updateTranslationSidebarBtnVisibility();
};

__appMixinReader['_bindPdfLayers'] = function(sourceInfo) {
  const layers = document.querySelectorAll('#pdfPages .pdf-scroll-layer');
  layers.forEach((layer) => {
    this.translationPopup.bindToContainer(layer, sourceInfo);
  });
};

__appMixinReader['_setPdfFile'] = function(file) {
  this._readPdfFile = file;
  this._readPdfPath = null;
  const dropzone = document.getElementById('readPdfDropzone');
  dropzone.classList.add('read-dropzone-loaded');
  dropzone.querySelector('.read-dropzone-text').textContent = file.name;
  document.getElementById('btnReadPdf').disabled = false;
};

__appMixinReader['_setPdfPath'] = function(path, name) {
  this._readPdfFile = null;
  this._readPdfPath = path;
  this._addPdfRecent((name || path).replace(/\.pdf$/i, ''), path);
  const dropzone = document.getElementById('readPdfDropzone');
  dropzone.classList.add('read-dropzone-loaded');
  dropzone.querySelector('.read-dropzone-text').textContent = name || path;
  document.getElementById('btnReadPdf').disabled = false;
};

__appMixinReader['_loadPdfContent'] = async function() {
  if (!this._readPdfFile && !this._readPdfPath) return;

  if (this._readPdfPath) {
    const existing = this._pdfTabs.findIndex((t) => t.path === this._readPdfPath);
    if (existing !== -1) {
      this._readPdfPath = null;
      await this._showPdfTab(existing);
      return;
    }
  }

  let data;
  let title;
  let path = this._readPdfPath;
  if (this._readPdfFile) {
    const arrayBuffer = await this._readPdfFile.arrayBuffer();
    data = new Uint8Array(arrayBuffer);
    title = this._readPdfFile.name.replace(/\.pdf$/i, '');
    this._readPdfFile = null;
  } else if (path) {
    const buf = await window.electronAPI.readFile(path);
    if (!buf) {
      this._showReadContent('pdf-error', 'Error', 'Failed to read PDF file.');
      return;
    }
    data = new Uint8Array(buf);
    title = path.replace(/.*[/\\]/, '').replace(/\.pdf$/i, '');
    this._readPdfPath = null;
  }

  try {
    await window._ensurePdfJs();
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf/pdf.worker.min.js';
    const doc = await pdfjsLib.getDocument({ data }).promise;
    const savedPos = (appStore.data.pdfScrollPositions || {})[path || title];
    this._pdfTabs.push({ path, name: title, doc, scrollTop: savedPos || 0 });
    this._pdfActiveTab = this._pdfTabs.length - 1;
    this._pdfPersistOpenTabs();
    await this._showPdfTab(this._pdfActiveTab);
  } catch (e) {
    console.error('PDF load error:', e);
    document.getElementById('readContentAreaPdf').style.display = 'none';
    document.getElementById('readTextViewPdf').style.display = 'block';
    document.getElementById('readTextViewPdf').innerHTML = 'Failed to load PDF: ' + e.message;
  }
};

__appMixinReader['_showPdfTab'] = async function(index) {
  const tab = this._pdfTabs[index];
  if (!tab) return;
  const scrollContainer = document.getElementById('pdfViewerScroll');
  const prev = this._pdfTabs[this._pdfActiveTab];
  if (prev && prev !== tab && scrollContainer) {
    prev.scrollTop = scrollContainer.scrollTop;
    const prevKey = prev.path || prev.name;
    if (prevKey) {
      if (!appStore.data.pdfScrollPositions) appStore.data.pdfScrollPositions = {};
      appStore.data.pdfScrollPositions[prevKey] = prev.scrollTop;
      if (!appStore.data.pdfZoomLevels) appStore.data.pdfZoomLevels = {};
      appStore.data.pdfZoomLevels[prevKey] = readerMode.scale;
      appStore.save();
    }
  }
  this._pdfActiveTab = index;
  appStore.data.pdfActiveTab = tab.path || tab.name;
  this._setPdfViewMode('last');
  this._renderPdfTabs();
  document.getElementById('pdfTextPanel').style.display = 'none';
  document.getElementById('read-page-pdf').querySelector('.read-page-input').style.display = 'none';
  document.getElementById('pdfLibrary').style.display = 'none';
  document.getElementById('pdfTabsBar').style.display = 'flex';
  document.getElementById('readContentAreaPdf').style.display = 'block';
  document.getElementById('pdfSplit').style.display = '';
  document.getElementById('pdfViewer').style.display = 'flex';
  document.getElementById('readTextViewPdf').style.display = 'none';
  document.getElementById('readTextViewPdf').innerHTML = '';
  this._applyReaderLangPrefs();
  await this._pdfRailSettled();
  const tabKey = tab.path || tab.name;
  const savedZoom = (appStore.data.pdfZoomLevels || {})[tabKey];
  readerMode.savedScale = savedZoom ? Math.min(Math.max(savedZoom, 0.1), 10) : null;
  await readerMode.loadPdfDoc(tab.doc);
  const detected = await readerMode.detectSourceLang();
  if (detected && detected !== this._pdfSourceLang) {
    this._pdfSourceLang = detected;
    this._applyReaderLangPrefs();
    const readAloudSel = document.getElementById('readAloudLang');
    if (readAloudSel) readAloudSel.value = detected;
  }
  let savedTop = tab.scrollTop;
  if (!savedTop && appStore.data.pdfScrollPositions) {
    savedTop = appStore.data.pdfScrollPositions[tab.path || tab.name] || 0;
  }
  if (scrollContainer && savedTop > 0) {
    scrollContainer.scrollTop = savedTop;
    readerMode.onScroll(true);
  }
  const sourceInfo = { type: 'pdf', title: tab.name, id: Date.now().toString(36) };
  this._readSourceInfo = sourceInfo;
  this._bindPdfLayers(sourceInfo);
  this._updateTranslationSidebarBtnVisibility();
  this._loadPdfSidebarWords();
  this._applyTranslationSidebar(false);
};

__appMixinReader['_renderPdfTabs'] = function() {
  const strip = document.getElementById('pdfTabsStrip');
  const bar = document.getElementById('pdfTabsBar');
  if (!strip || !bar) return;
  if (!strip._wheelBound) {
    strip._wheelBound = true;
    strip.addEventListener('wheel', (e) => {
      if (strip.scrollWidth <= strip.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        strip.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }
  if (!strip._groupDnDBound) {
    strip._groupDnDBound = true;
    strip.addEventListener('dragover', (e) => {
      if (this._pdfDragTab === null || this._pdfDragTab === undefined) return;
      if (e.target === strip || e.target === strip.parentNode) {
        e.preventDefault();
        strip.classList.add('pdf-dnd-ungroup');
      }
    });
    strip.addEventListener('dragleave', (e) => {
      if (e.target === strip) strip.classList.remove('pdf-dnd-ungroup');
    });
    strip.addEventListener('drop', (e) => {
      strip.classList.remove('pdf-dnd-ungroup');
      if (e.target !== strip) return;
      const src = this._pdfDragTab;
      if (src === null || src === undefined) return;
      const tab = this._pdfTabs[src];
      if (tab && tab.groupId) {
        e.preventDefault();
        tab.groupId = null;
        this._pdfCleanupGroups();
        this._pdfPersistOpenTabs();
        this._renderPdfTabs();
      }
    });
  }
  if (!document.body._pdfGroupOutsideBound) {
    document.body._pdfGroupOutsideBound = true;
    document.addEventListener('click', (e) => {
      if (e.target.closest && (e.target.closest('.pdf-tab-group-dropdown') || e.target.closest('.pdf-tab-group-menu') || e.target.closest('.pdf-tab-group-pill'))) return;
      this._pdfCloseGroupMenus();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this._pdfCloseGroupMenus();
    });
    document.addEventListener('dragend', () => { this._pdfDragTab = null; this._pdfDragGroup = null; this._pdfDropSide = null; });
    document.addEventListener('drop', () => { this._pdfDragTab = null; this._pdfDragGroup = null; this._pdfDropSide = null; });
  }
  strip.innerHTML = '';
  const tabs = this._pdfTabs;
  this._pdfCleanupGroups();
  this._pdfPersistOpenTabs();
  const renderedGroups = new Set();
  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    if (tab.groupId && this._pdfGetGroup(tab.groupId)) {
      if (renderedGroups.has(tab.groupId)) continue;
      renderedGroups.add(tab.groupId);
      // collect ALL members of this group wherever they sit in the strip
      const members = [];
      tabs.forEach((t, k) => { if (t.groupId === tab.groupId) members.push(k); });
      this._renderGroupPill(strip, tab.groupId, members);
      continue;
    }
    this._renderSinglePdfTab(strip, tab, i);
  }
  bar.style.display = this._pdfTabs.length ? 'flex' : 'none';
};

__appMixinReader['_makePdfTabChip'] = function(tab, index, inGroup) {
  const el = document.createElement('div');
  el.className = 'pdf-tab' + (index === this._pdfActiveTab ? ' active' : '');
  if (inGroup) el.classList.add('pdf-tab-in-group');
  const thumb = document.createElement('span');
  thumb.className = 'pdf-tab-thumb';
  const ph = document.createElement('span');
  ph.className = 'pdf-tab-thumb-ph';
  ph.textContent = 'PDF';
  const img = document.createElement('img');
  img.className = 'pdf-tab-thumb-img';
  img.alt = '';
  thumb.appendChild(ph);
  thumb.appendChild(img);
  const label = document.createElement('span');
  label.className = 'pdf-tab-name';
  label.textContent = tab.name;
  label.title = tab.name;
  const close = document.createElement('button');
  close.className = 'pdf-tab-close';
  close.textContent = '\u00d7';
  close.title = 'Close tab';
  close.addEventListener('click', (e) => {
    e.stopPropagation();
    this._closePdfTab(index);
  });
  el.appendChild(thumb);
  el.appendChild(label);
  el.appendChild(close);
  el.addEventListener('click', () => {
    if (index !== this._pdfActiveTab) this._showPdfTab(index);
  });
  // right-click: add this tab to a new or existing group
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    this._pdfCloseGroupMenus();
    const menu = document.createElement('div');
    menu.className = 'pdf-tab-group-menu';
    const apply = (gid) => {
      tab.groupId = gid;
      this._pdfCleanupGroups();
      this._pdfPersistOpenTabs();
      this._renderPdfTabs();
    };
    const newItem = document.createElement('div');
    newItem.className = 'pdf-tab-group-menu-item';
    newItem.textContent = 'Add to new group';
    newItem.addEventListener('click', () => {
      this._pdfCloseGroupMenus();
      const g = this._pdfCreateGroupObj();
      apply(g.id);
    });
    menu.appendChild(newItem);
    const groups = this._pdfEnsureGroups().filter((g) => g.id !== tab.groupId);
    if (groups.length) {
      const label = document.createElement('div');
      label.className = 'pdf-tab-group-menu-label';
      label.textContent = 'Add to group';
      menu.appendChild(label);
      groups.forEach((g) => {
        const item = document.createElement('div');
        item.className = 'pdf-tab-group-menu-item with-dot';
        const dot = document.createElement('span');
        dot.className = 'pdf-tab-group-color-dot';
        dot.style.background = g.color;
        const nm = document.createElement('span');
        nm.textContent = g.name;
        item.appendChild(dot);
        item.appendChild(nm);
        item.addEventListener('click', () => {
          this._pdfCloseGroupMenus();
          apply(g.id);
        });
        menu.appendChild(item);
      });
    }
    document.body.appendChild(menu);
    menu.style.left = Math.max(4, Math.min(e.clientX, window.innerWidth - 190)) + 'px';
    menu.style.top = Math.max(4, Math.min(e.clientY, window.innerHeight - menu.offsetHeight - 8)) + 'px';
  });
  el.setAttribute('draggable', 'true');
  el.addEventListener('dragstart', (e) => {
    this._pdfDragTab = index;
    e.dataTransfer.setData('text/plain', String(index));
    e.dataTransfer.effectAllowed = 'move';
  });
  el.addEventListener('dragend', () => { this._pdfDragTab = null; });
  const setDropSide = (e) => {
    const r = el.getBoundingClientRect();
    const after = e.clientX > r.left + r.width / 2;
    this._pdfDropSide = after ? 'after' : 'before';
    el.classList.toggle('pdf-dnd-target-right', after);
    el.classList.toggle('pdf-dnd-target-left', !after);
  };
  const clearDropSide = () => {
    this._pdfDropSide = null;
    el.classList.remove('pdf-dnd-target-left', 'pdf-dnd-target-right');
  };
  el.addEventListener('dragover', (e) => {
    if (this._pdfDragGroup !== null && this._pdfDragGroup !== undefined) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      el.classList.add('pdf-dnd-target');
      clearDropSide();
      return;
    }
    if (this._pdfDragTab === null || this._pdfDragTab === undefined || this._pdfDragTab === index) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    // Shift over two ungrouped tabs = grouping mode: show the dashed outline instead of the edge marker
    const srcTab = this._pdfTabs[this._pdfDragTab];
    if (e.shiftKey && srcTab && !srcTab.groupId && !tab.groupId) {
      el.classList.add('pdf-dnd-target');
      el.classList.remove('pdf-dnd-target-left', 'pdf-dnd-target-right');
      this._pdfDropSide = null;
      return;
    }
    el.classList.remove('pdf-dnd-target');
    setDropSide(e);
  });
  el.addEventListener('dragleave', (e) => {
    el.classList.remove('pdf-dnd-target');
    clearDropSide();
  });
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    el.classList.remove('pdf-dnd-target');
    const dragGid = this._pdfDragGroup;
    if (dragGid !== null && dragGid !== undefined) {
      this._pdfDragGroup = null;
      clearDropSide();
      this._pdfMoveGroupTo(dragGid, index);
      this._pdfPersistOpenTabs();
      this._renderPdfTabs();
      return;
    }
    const side = this._pdfDropSide;
    const shift = e.shiftKey;
    clearDropSide();
    this._pdfHandleTabDrop(index, side, shift);
  });
  this._pdfBindThumb(tab, img);
  return el;
};

__appMixinReader['_renderSinglePdfTab'] = function(strip, tab, index) {
  strip.appendChild(this._makePdfTabChip(tab, index, false));
};

__appMixinReader['_renderGroupPill'] = function(strip, gid, memberIdxs) {
  const group = this._pdfGetGroup(gid);
  if (!group) return;
  const hasActive = memberIdxs.indexOf(this._pdfActiveTab) !== -1;
  const pill = document.createElement('div');
  pill.className = 'pdf-tab-group-pill' + (hasActive ? ' active' : '');
  pill.style.setProperty('--group-color', group.color);
  pill.style.background = group.color + '2b';
  pill.title = group.name + ' — click to open, right-click for options';
  pill.dataset.groupId = gid;

  const chevron = document.createElement('span');
  chevron.className = 'pdf-tab-group-chevron';
  chevron.textContent = '\u25be';

  const name = document.createElement('span');
  name.className = 'pdf-tab-group-name';
  name.textContent = group.name;

  const count = document.createElement('span');
  count.className = 'pdf-tab-group-count';
  count.textContent = String(memberIdxs.length);

  pill.appendChild(chevron);
  pill.appendChild(name);
  pill.appendChild(count);

  // click pill -> toggle dropdown; rename only via right-click menu
  const startRename = () => {
    this._pdfCloseGroupMenus();
    pill.setAttribute('draggable', 'false');
    const input = document.createElement('input');
    input.className = 'pdf-tab-group-rename';
    input.value = group.name;
    input.maxLength = 60;
    pill.replaceChild(input, name);
    input.focus();
    input.select();
    let done = false;
    const commit = (save) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (save && v) group.name = v;
      this._pdfPersistOpenTabs();
      this._renderPdfTabs();
    };
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') commit(true);
      else if (ev.key === 'Escape') commit(false);
    });
    input.addEventListener('blur', () => commit(true));
    input.addEventListener('click', (ev) => ev.stopPropagation());
  };

  // dropdown with member tabs
  const openDropdown = (e) => {
    e.stopPropagation();
    const existing = document.querySelector('.pdf-tab-group-dropdown');
    const isOwn = existing && existing.dataset.groupId === gid;
    this._pdfCloseGroupMenus();
    if (isOwn) return;
    const dd = document.createElement('div');
    dd.className = 'pdf-tab-group-dropdown';
    dd.style.setProperty('--group-color', group.color);
    for (const k of memberIdxs) {
      const tab = this._pdfTabs[k];
      if (!tab) continue;
      const row = document.createElement('div');
      row.className = 'pdf-tab-group-item' + (k === this._pdfActiveTab ? ' active' : '');
      const thumb = document.createElement('span');
      thumb.className = 'pdf-tab-thumb';
      const ph = document.createElement('span');
      ph.className = 'pdf-tab-thumb-ph';
      ph.textContent = 'PDF';
      const img = document.createElement('img');
      img.className = 'pdf-tab-thumb-img';
      img.alt = '';
      thumb.appendChild(ph);
      thumb.appendChild(img);
      const label = document.createElement('span');
      label.className = 'pdf-tab-name';
      label.textContent = tab.name;
      label.title = tab.name;
      const ungroup = document.createElement('button');
      ungroup.className = 'pdf-tab-close';
      ungroup.textContent = '\u21e5';
      ungroup.title = 'Remove from group';
      ungroup.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const t = this._pdfTabs[k];
        if (t) t.groupId = null;
        this._pdfCleanupGroups();
        this._pdfPersistOpenTabs();
        this._renderPdfTabs();
      });
      const close = document.createElement('button');
      close.className = 'pdf-tab-close';
      close.textContent = '\u00d7';
      close.title = 'Close tab';
      close.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._pdfCloseGroupMenus();
        this._closePdfTab(k);
      });
      row.appendChild(thumb);
      row.appendChild(label);
      row.appendChild(ungroup);
      row.appendChild(close);
      row.addEventListener('click', () => {
        this._pdfCloseGroupMenus();
        if (k !== this._pdfActiveTab) this._showPdfTab(k);
      });
      // drag member out of the group: drop on empty strip -> ungroup,
      // drop on another tab/pill -> move there
      row.setAttribute('draggable', 'true');
      row.addEventListener('dragstart', (ev) => {
        this._pdfDragTab = k;
        try {
          ev.dataTransfer.setData('text/plain', String(k));
          ev.dataTransfer.effectAllowed = 'move';
        } catch (err) {}
      });
      row.addEventListener('dragend', () => { this._pdfDragTab = null; });
      // reorder within the group, or accept a tab dragged from the strip
      row.addEventListener('dragover', (ev) => {
        if (this._pdfDragTab === null || this._pdfDragTab === undefined || this._pdfDragTab === k) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'move';
        row.classList.add('pdf-dnd-target');
      });
      row.addEventListener('dragleave', () => row.classList.remove('pdf-dnd-target'));
      row.addEventListener('drop', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        row.classList.remove('pdf-dnd-target');
        const src = this._pdfDragTab;
        this._pdfDragTab = null;
        if (src === null || src === undefined || src === k) return;
        const srcTab = this._pdfTabs[src];
        if (!srcTab) return;
        if (srcTab.groupId !== gid) srcTab.groupId = gid;
        this._pdfMoveTab(src, k, false);
        this._pdfCleanupGroups();
        this._pdfNormalizeGroups();
        this._pdfPersistOpenTabs();
        this._renderPdfTabs();
        this._pdfReopenGroupDropdown(gid);
      });
      this._pdfBindThumb(tab, img);
      dd.appendChild(row);
    }
    document.body.appendChild(dd);
    dd.dataset.groupId = gid;
    const r = pill.getBoundingClientRect();
    const ddWidth = 260;
    dd.style.left = Math.min(r.left, window.innerWidth - ddWidth - 12) + 'px';
    dd.style.top = (r.bottom + 6) + 'px';
  };

  pill.addEventListener('click', (e) => openDropdown(e));

  // right-click context menu
  pill.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    this._pdfCloseGroupMenus();
    const menu = document.createElement('div');
    menu.className = 'pdf-tab-group-menu';

    const renameItem = document.createElement('div');
    renameItem.className = 'pdf-tab-group-menu-item';
    renameItem.textContent = 'Rename';
    renameItem.addEventListener('click', () => {
      this._pdfCloseGroupMenus();
      startRename();
    });
    menu.appendChild(renameItem);

    const colorRow = document.createElement('div');
    colorRow.className = 'pdf-tab-group-menu-colors';
    this._pdfGroupColors.forEach((c) => {
      const dot = document.createElement('button');
      dot.className = 'pdf-tab-group-color-dot' + (c === group.color ? ' active' : '');
      dot.style.background = c;
      dot.addEventListener('click', () => {
        group.color = c;
        this._pdfPersistOpenTabs();
        this._pdfCloseGroupMenus();
        this._renderPdfTabs();
      });
      colorRow.appendChild(dot);
    });
    menu.appendChild(colorRow);

    const ungroupItem = document.createElement('div');
    ungroupItem.className = 'pdf-tab-group-menu-item';
    ungroupItem.textContent = 'Ungroup';
    ungroupItem.addEventListener('click', () => {
      this._pdfCloseGroupMenus();
      this._pdfUngroupTabs(gid);
    });
    menu.appendChild(ungroupItem);

    const closeItem = document.createElement('div');
    closeItem.className = 'pdf-tab-group-menu-item danger';
    closeItem.textContent = 'Close group';
    closeItem.addEventListener('click', () => {
      this._pdfCloseGroupMenus();
      this._pdfCloseGroup(gid);
    });
    menu.appendChild(closeItem);

    document.body.appendChild(menu);
    const r = pill.getBoundingClientRect();
    menu.style.left = Math.min(r.left, window.innerWidth - 190) + 'px';
    menu.style.top = (r.bottom + 6) + 'px';
  });

  // DnD: dragging the pill moves the whole group in the strip;
  // dropping a dragged tab onto the pill adds it to the group
  pill.setAttribute('draggable', 'true');
  pill.addEventListener('dragstart', (e) => {
    this._pdfDragGroup = gid;
    try {
      e.dataTransfer.setData('text/plain', 'group:' + gid);
      e.dataTransfer.effectAllowed = 'move';
    } catch (err) {}
  });
  pill.addEventListener('dragend', () => { this._pdfDragGroup = null; });
  pill.addEventListener('dragover', (e) => {
    if (this._pdfDragGroup) return;
    if (this._pdfDragTab === null || this._pdfDragTab === undefined) return;
    const dragged = this._pdfTabs[this._pdfDragTab];
    if (!dragged || dragged.groupId === gid) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    pill.classList.add('pdf-dnd-target');
  });
  pill.addEventListener('dragleave', () => pill.classList.remove('pdf-dnd-target'));
  pill.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    pill.classList.remove('pdf-dnd-target');
    this._pdfHandleGroupDrop(gid);
  });

  strip.appendChild(pill);
};

__appMixinReader['_closePdfTab'] = async function(index) {
  const tab = this._pdfTabs[index];
  if (!tab) return;
  const scrollContainer = document.getElementById('pdfViewerScroll');
  if (index === this._pdfActiveTab && scrollContainer) {
    const key = tab.path || tab.name;
    if (key) {
      if (!appStore.data.pdfScrollPositions) appStore.data.pdfScrollPositions = {};
      appStore.data.pdfScrollPositions[key] = scrollContainer.scrollTop;
      appStore.save();
    }
  }
  if (tab.doc) {
    try { tab.doc.destroy(); } catch (e) {}
  }
  const wasActive = index === this._pdfActiveTab;
  this._pdfTabs.splice(index, 1);
  this._pdfCleanupGroups();
  this._pdfPersistOpenTabs();
  if (this._pdfTabs.length === 0) {
    this._pdfActiveTab = -1;
    appStore.data.pdfActiveTab = null;
    this._readSourceInfo = null;
    this._pdfSidebarWords = [];
    this._translationSidebarRender();
    readerMode.reset();
    const bar = document.getElementById('pdfTabsBar');
    const strip = document.getElementById('pdfTabsStrip');
    if (bar) bar.style.display = 'none';
    if (strip) strip.innerHTML = '';
    document.getElementById('readContentAreaPdf').style.display = 'none';
    document.getElementById('readTextViewPdf').style.display = 'none';
    document.getElementById('readTextViewPdf').innerHTML = '';
    document.getElementById('pdfViewer').style.display = 'flex';
    document.getElementById('pdfLibrary').style.display = '';
    this._pdfShowViewer();
    return;
  }
  if (wasActive) {
    this._pdfActiveTab = -1;
    await this._showPdfTab(Math.min(index, this._pdfTabs.length - 1));
  } else {
    if (index < this._pdfActiveTab) this._pdfActiveTab--;
    this._renderPdfTabs();
  }
};

__appMixinReader['_loadPdfFromPath'] = async function(filePath) {
  this._readPdfPath = filePath;
  await this._loadPdfContent();
};

__appMixinReader['_pdfOpenPath'] = function(path) {
  this._addPdfRecent(path.replace(/.*[/\\]/, '').replace(/\.pdf$/i, ''), path);
  this._resetReadPage();
  this._setPdfViewMode('last');
  this._readPdfPath = path;
  document.getElementById('read-page-pdf').querySelector('.read-page-input').style.display = 'none';
  this._loadPdfContent();
};

__appMixinReader['_addPdfRecent'] = function(name, path) {
  if (!appStore.data.pdfRecents) appStore.data.pdfRecents = [];
  const recents = appStore.data.pdfRecents;
  const idx = recents.findIndex((r) => r.path === path);
  if (idx !== -1) recents.splice(idx, 1);
  recents.unshift({ name, path, date: new Date().toISOString().slice(0, 10) });
  if (recents.length > 20) recents.length = 20;
  appStore.save();
};

__appMixinReader['_pdfSaveScrollDebounced'] = function() {
  if (this._pdfSaveScrollTimer) clearTimeout(this._pdfSaveScrollTimer);
  this._pdfSaveScrollTimer = setTimeout(() => this._pdfSaveScroll(), 300);
};

__appMixinReader['_pdfSaveScroll'] = function() {
  const tab = this._pdfTabs[this._pdfActiveTab];
  const scrollContainer = document.getElementById('pdfViewerScroll');
  if (!tab || !scrollContainer) return;
  const key = tab.path || tab.name;
  if (!key) return;
  const viewerEl = document.getElementById('readContentAreaPdf');
  const isShown = this._readCurrentPage === 'pdf' && viewerEl && viewerEl.style.display !== 'none';
  if (isShown && scrollContainer.scrollHeight > 0) {
    tab.scrollTop = scrollContainer.scrollTop;
  }
  if (tab.scrollTop > 0) {
    if (!appStore.data.pdfScrollPositions) appStore.data.pdfScrollPositions = {};
    appStore.data.pdfScrollPositions[key] = tab.scrollTop;
    appStore.save();
  }
};

__appMixinReader['_pdfSaveZoom'] = function() {
  if (typeof readerMode === 'undefined' || !readerMode || !readerMode.scale) return;
  const tab = this._pdfTabs[this._pdfActiveTab];
  if (!tab) return;
  const key = tab.path || tab.name;
  if (!key) return;
  if (!appStore.data.pdfZoomLevels) appStore.data.pdfZoomLevels = {};
  appStore.data.pdfZoomLevels[key] = Math.round(readerMode.scale * 100) / 100;
  appStore.save();
};

__appMixinReader['_updateTranslationSidebarBtnVisibility'] = function() {
  const btn = document.getElementById('btnTranslationSidebar');
  if (btn) btn.style.display = this._readCurrentPage === 'pdf' ? '' : 'none';
  const saveBtn = document.getElementById('btnSavePdfFile');
  if (saveBtn) saveBtn.style.display = (this._readCurrentPage === 'pdf' && this._pdfTabs && this._pdfTabs.length > 0) ? '' : 'none';
  const searchBtn = document.getElementById('btnPdfSearch');
  if (searchBtn) searchBtn.style.display = (this._readCurrentPage === 'pdf' && this._pdfTabs && this._pdfTabs.length > 0) ? '' : 'none';
  if (this._readCurrentPage !== 'pdf' && typeof pdfSearch !== 'undefined' && pdfSearch && pdfSearch._open) {
    pdfSearch.close();
  }
};

__appMixinReader['_saveCurrentPdfFile'] = async function() {
  if (this._readCurrentPage !== 'pdf' || !this._pdfTabs || !this._pdfTabs[this._pdfActiveTab]) return;
  const tab = this._pdfTabs[this._pdfActiveTab];
  let rawBuffer = null;

  try {
    if (tab.path) {
      const buf = await window.electronAPI.readFile(tab.path);
      if (buf) rawBuffer = new Uint8Array(buf);
    }
  } catch (e) {
    console.warn('Could not read original path for save:', e);
  }

  if (!rawBuffer && tab.doc && typeof tab.doc.getData === 'function') {
    try {
      rawBuffer = await tab.doc.getData();
    } catch (e) {}
  }

  if (!rawBuffer) {
    this._showSaveToast('Cannot find original PDF data to save', 'error');
    return;
  }

  try {
    const saveBtn = document.getElementById('btnSavePdfFile');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
    }

    const modifiedBytes = await readerMode.exportAnnotatedPdf(rawBuffer);

    let result;
    if (tab.path && window.electronAPI.writeFile) {
      // Overwrite the existing open file directly
      result = await window.electronAPI.writeFile(tab.path, modifiedBytes);
    } else {
      // If opened via file input without absolute path
      const defaultName = (tab.name || 'document') + '.pdf';
      result = await window.electronAPI.savePdf(modifiedBytes, defaultName);
    }

    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/></svg> Save PDF';
    }

    if (result && result.success) {
      this._showSaveToast('Saved changes directly to PDF file!', 'success');
    } else if (result && !result.canceled) {
      this._showSaveToast(result.error || 'Failed to save PDF', 'error');
    }
  } catch (e) {
    console.error('Error saving PDF:', e);
    const saveBtn = document.getElementById('btnSavePdfFile');
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/></svg> Save PDF';
    }
    this._showSaveToast('Error saving PDF: ' + e.message, 'error');
  }
};

__appMixinReader['_showSaveToast'] = function(msg, type) {
  const toast = document.getElementById('copyToast');
  const textEl = document.getElementById('copyToastText');
  if (!toast || !textEl) return;
  const icon = type === 'success' ? '&#10003;' : '&#9888;';
  const color = type === 'success' ? '#4caf50' : '#f44336';
  textEl.innerHTML = `<span style="color:${color};font-weight:700;">${icon}</span> ${msg}`;
  toast.classList.add('visible');
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(() => toast.classList.remove('visible'), 3000);
};

__appMixinReader['_toggleTranslationSidebar'] = function() {
  this._translationSidebarVisible = !this._translationSidebarVisible;
  if (appStore.data) {
    appStore.data.translationSidebar = this._translationSidebarVisible;
    appStore.save();
  }
  this._applyTranslationSidebar(true);
};

__appMixinReader['_applyTranslationSidebar'] = function(refit) {
  const sidebar = document.getElementById('translationSidebar');
  const btn = document.getElementById('btnTranslationSidebar');
  if (sidebar) sidebar.style.display = this._translationSidebarVisible ? 'flex' : 'none';
  if (btn) btn.classList.toggle('active', this._translationSidebarVisible);
  if (refit && this._readCurrentPage === 'pdf') {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this._readCurrentPage === 'pdf') {
          readerMode.fitToWidth();
          this._pdfSaveZoom();
        }
      });
    });
  }
};

__appMixinReader['_loadPdfSidebarWords'] = async function() {
  const tab = this._pdfTabs[this._pdfActiveTab];
  if (!tab) {
    this._pdfSidebarWords = [];
    this._translationSidebarRender();
    return;
  }
  try {
    const allWords = await appStore.loadSavedWords();
    this._pdfSidebarWords = (allWords || [])
      .filter((w) => w.sourceType === 'pdf' && w.sourceTitle === tab.name)
      .sort((a, b) => b.timestamp - a.timestamp);
  } catch (e) {
    this._pdfSidebarWords = [];
  }
  this._sidebarOpenPages = new Set();
  this._translationSidebarRender();
};

__appMixinReader['_loadPdfTextSidebarWords'] = async function() {
  try {
    const allWords = await appStore.loadSavedWords();
    this._pdfSidebarWords = (allWords || [])
      .filter((w) => w.sourceType === 'text')
      .sort((a, b) => b.timestamp - a.timestamp);
  } catch (e) {
    this._pdfSidebarWords = [];
  }
  this._translationSidebarRender();
};

__appMixinReader['_sidebarItemHtml'] = function(w, withPage) {
  const trans = w.translation || '';
  const pageHtml = withPage && w.sourceType === 'pdf' && w.page
    ? '<span class="translation-sidebar-page" title="Saved on page ' + this._escapeHtml(w.page) + '">p. ' + this._escapeHtml(w.page) + '</span>'
    : '';
  return '<div class="translation-sidebar-item" data-id="' + this._escapeHtml(w.id) + '" data-tlang="' + this._escapeHtml(w.translationLang || 'hy') + '">' +
    '<div class="translation-sidebar-word" data-copy="word" title="Left click: copy | Right click: pronounce">' + this._escapeHtml(w.word) + '</div>' +
    (trans ? '<div class="translation-sidebar-trans" data-copy="trans" title="Left click: copy | Right click: pronounce">' + this._escapeHtml(trans) + '</div>' : '') +
    '<button class="translation-sidebar-delete" title="Remove">&#10007;</button>' +
    pageHtml +
    '</div>';
};

__appMixinReader['_translationSidebarRender'] = function() {
  const listEl = document.getElementById('translationSidebarList');
  const countEl = document.getElementById('translationSidebarCount');
  const seen = new Set();
  const words = [];
  for (const w of this._pdfSidebarWords || []) {
    const key = (w.word || '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(w);
  }
  if (countEl) countEl.textContent = String(words.length);
  if (!listEl) return;
  if (words.length === 0) {
    listEl.innerHTML = '<div class="translation-sidebar-empty">No saved words yet.<br>Select a word and save it to see it here.</div>';
    return;
  }

  const hasPages = words.some((w) => w.sourceType === 'pdf' && w.page);
  if (!hasPages) {
    listEl.innerHTML = words.map((w) => this._sidebarItemHtml(w, true)).join('');
  } else {
    if (!this._sidebarOpenPages) this._sidebarOpenPages = new Set();
    const groups = new Map();
    words.forEach((w) => {
      const key = String(w.page);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(w);
    });
    const keys = [...groups.keys()].sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    if (
      this._sidebarOpenPages.size === 0 &&
      this._pdfVisiblePage != null &&
      groups.has(String(this._pdfVisiblePage))
    ) {
      this._sidebarOpenPages.add(String(this._pdfVisiblePage));
    }
    listEl.innerHTML = keys.map((key) => {
      const list = groups.get(key);
      const open = this._sidebarOpenPages.has(key);
      const current = this._pdfVisiblePage != null && String(this._pdfVisiblePage) === key;
      return '<div class="tsb-page-group' + (open ? ' open' : '') + (current ? ' current' : '') + '" data-page="' + this._escapeHtml(key) + '">' +
        '<div class="tsb-page-header"><span class="tsb-page-title">Page ' + this._escapeHtml(key) + '</span>' +
        '<span class="tsb-page-count">' + list.length + '</span>' +
        '<span class="tsb-page-arrow">&#9662;</span></div>' +
        '<div class="tsb-page-body">' + list.map((w) => this._sidebarItemHtml(w, false)).join('') + '</div>' +
        '</div>';
    }).join('');
  }

  if (!this._translationSidebarDelegated) {
    this._translationSidebarDelegated = true;
    listEl.addEventListener('click', async (e) => {
      const header = e.target.closest('.tsb-page-header');
      if (header) {
        const group = header.closest('.tsb-page-group');
        if (!group) return;
        const key = group.dataset.page;
        if (!this._sidebarOpenPages) this._sidebarOpenPages = new Set();
        if (this._sidebarOpenPages.has(key)) this._sidebarOpenPages.delete(key);
        else this._sidebarOpenPages.add(key);
        group.classList.toggle('open');
        return;
      }
      const btn = e.target.closest('.translation-sidebar-delete');
      if (btn) {
        e.stopPropagation();
        const item = btn.closest('.translation-sidebar-item');
        if (!item) return;
        await this._removeSidebarWord(item.dataset.id);
        return;
      }
      const copyTarget = e.target.closest('.translation-sidebar-word, .translation-sidebar-trans');
      if (copyTarget) {
        const item = copyTarget.closest('.translation-sidebar-item');
        if (!item || !item.dataset.id) return;
        const w = (this._pdfSidebarWords || []).find(x => x.id === item.dataset.id);
        if (!w) return;
        const text = copyTarget.classList.contains('translation-sidebar-trans')
          ? (w.translation || '')
          : (w.word || '');
        if (!text) return;
        navigator.clipboard.writeText(text).then(() => {
          const toast = document.getElementById('copyToast');
          const textEl = document.getElementById('copyToastText');
          if (toast && textEl) {
            textEl.innerHTML = '<span style="color:#4caf50;font-weight:700;">&#10003;</span> Copied';
            toast.classList.add('visible');
            clearTimeout(toast._hideTimer);
            toast._hideTimer = setTimeout(() => toast.classList.remove('visible'), 1500);
          }
        }).catch(() => {});
      }
      const itemOnly = e.target.closest('.translation-sidebar-item');
      if (itemOnly && itemOnly.dataset.id &&
          !e.target.closest('.translation-sidebar-word, .translation-sidebar-trans, .translation-sidebar-delete, .tsb-page-header')) {
        const w = (this._pdfSidebarWords || []).find(x => x.id === itemOnly.dataset.id);
        if (w) this._flashSavedWordInPdf(w);
      }
    });
    listEl.addEventListener('contextmenu', (e) => {
      const target = e.target.closest('.translation-sidebar-word, .translation-sidebar-trans');
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      const item = target.closest('.translation-sidebar-item');
      if (!item || !item.dataset.id) return;
      const w = (this._pdfSidebarWords || []).find(x => x.id === item.dataset.id);
      if (!w) return;
      const isTrans = target.classList.contains('translation-sidebar-trans');
      const text = isTrans ? (w.translation || '') : (w.word || '');
      if (!text) return;
      const lang = isTrans ? (item.dataset.tlang || 'hy') : (w.wordLang || 'en');
      this._speakSidebarWord(text, lang);
    });
  }
};

__appMixinReader['_speakSidebarWord'] = function(text, lang) {
  if (!this.translationPopup || typeof this.translationPopup._speakWord !== 'function') return;
  const map = this.translationPopup._langSpeechMap || {};
  const speechLang = map[lang] || (lang === 'hy' ? 'hy-AM' : 'en-US');
  this.translationPopup._speakWord(text, speechLang);
};

__appMixinReader['_findSavedWordSpans'] = function(layer, page, phrase) {
  const norm = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const target = norm(phrase);
  if (!target) return [];
  const spans = Array.from(layer.querySelectorAll('.rw-word'));
  if (!spans.length) return [];
  let annots = null;
  try { annots = appStore.getPdfAnnotations(readerMode._getActiveDocKey()); } catch (err) {}
  const hasAnnot = (sp) => {
    const k = page + '_' + (sp.dataset.widx || '');
    return !!(annots && annots[k]);
  };
  const matches = [];
  for (let i = 0; i < spans.length; i++) {
    let acc = '';
    for (let j = i; j < spans.length && j < i + 30; j++) {
      acc += norm(spans[j].dataset.word || spans[j].textContent);
      if (acc === target) { matches.push(spans.slice(i, j + 1)); break; }
      if (acc.length > target.length) break;
    }
  }
  if (!matches.length) return [];
  return matches.find(run => run.some(hasAnnot)) || matches[0];
};

__appMixinReader['_flashSavedWordInPdf'] = async function(w) {
  if (!w || w.sourceType !== 'pdf' || !w.page) return;
  if (typeof readerMode === 'undefined' || !readerMode.pdfDoc) return;
  const page = parseInt(w.page, 10);
  if (!page || page < 1 || page > readerMode.pageCount) return;
  const isCurrentPage = readerMode.pageNum === page;
  if (!isCurrentPage) {
    readerMode.gotoPage(page);
    try { await readerMode.renderScrollPage(page); } catch (err) {}
  }
  const slot = readerMode.slots[page - 1];
  const layer = slot && slot.querySelector('.pdf-scroll-layer');
  if (!layer) return;
  const target = this._findSavedWordSpans(layer, page, (w.word || '').toLowerCase());
  if (!target.length) return;
  const container = document.getElementById('pdfViewerScroll');
  if (container) {
    const elTop = target[0].getBoundingClientRect().top + container.scrollTop;
    const viewH = container.clientHeight;
    const pageTop = (readerMode._pageOffsets && readerMode._pageOffsets[page - 1] !== undefined)
      ? readerMode._pageOffsets[page - 1] : 0;
    if (elTop < container.scrollTop + 60 || elTop > container.scrollTop + viewH - 60) {
      const desired = Math.max(pageTop, elTop - viewH / 2);
      container.scrollTo({ top: desired, behavior: 'smooth' });
    }
  }
  let color = '#64b5f6';
  if (typeof this._getMarkSavedPrefs === 'function') {
    const prefs = this._getMarkSavedPrefs();
    if (prefs && prefs.color) color = prefs.color;
  }
  readerMode.flashSavedWord(target, color);
};

__appMixinReader['_onPdfPageChanged'] = function(page) {
  this._pdfVisiblePage = page;
  if (!this._translationSidebarVisible) return;
  if (this._readCurrentPage !== 'pdf') return;
  const listEl = document.getElementById('translationSidebarList');
  if (!listEl) return;
  const groups = listEl.querySelectorAll('.tsb-page-group');
  if (groups.length === 0) return;
  let target = null;
  groups.forEach((g) => {
    const match = g.dataset.page === String(page);
    g.classList.toggle('open', match);
    g.classList.toggle('current', match);
    if (match) target = g;
  });
  if (this._sidebarOpenPages) {
    this._sidebarOpenPages.clear();
    if (target) this._sidebarOpenPages.add(String(page));
  }
  if (target) target.scrollIntoView({ block: 'nearest' });
};

__appMixinReader['_removeSidebarWord'] = async function(id) {
  try {
    await window.electronAPI.dictionaryRemove(id);
    appStore.invalidateSavedWordsCache();
    this._pdfSidebarWords = this._pdfSidebarWords.filter(w => w.id !== id);
    this._translationSidebarRender();
  } catch (e) {
    console.error('Failed to remove word:', e);
  }
};

__appMixinReader['_setSidebarWidth'] = function(width) {
  const sidebar = document.getElementById('translationSidebar');
  if (sidebar) sidebar.style.width = width + 'px';
};

__appMixinReader['_initSidebarResizer'] = function() {
  const resizer = document.getElementById('translationSidebarResizer');
  if (!resizer) return;
  let startX = 0;
  let startWidth = 260;
  let captured = false;
  resizer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    startX = e.clientX;
    startWidth = document.getElementById('translationSidebar').offsetWidth;
    resizer.setPointerCapture(e.pointerId);
    captured = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  });
  document.addEventListener('pointermove', (e) => {
    if (!captured) return;
    const dx = startX - e.clientX;
    const newWidth = Math.max(180, Math.min(500, startWidth + dx));
    this._setSidebarWidth(newWidth);
  });
  document.addEventListener('pointerup', (e) => {
    if (!captured) return;
    if (e.target !== resizer && !resizer.hasPointerCapture(e.pointerId)) return;
    resizer.releasePointerCapture(e.pointerId);
    captured = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  });
  resizer.addEventListener('pointercancel', () => {
    if (!captured) return;
    resizer.releasePointerCapture();
    captured = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  });
};

__appMixinReader['_pdfPersistOpenTabs'] = function() {
  if (!appStore || !appStore.data) return;
  if (!appStore.data.pdfOpenTabs) appStore.data.pdfOpenTabs = [];
  const open = appStore.data.pdfOpenTabs;
  open.length = 0;
  this._pdfTabs.forEach((t) => {
    if (t.path) open.push({ path: t.path, name: t.name, groupId: t.groupId || null });
  });
  appStore.data.pdfGroups = this._pdfGroups || [];
  appStore.save();
};

__appMixinReader['_pdfRemoveOpenTab'] = function(path) {
  const open = appStore.data.pdfOpenTabs;
  if (!open) return;
  const idx = open.findIndex((e) => e.path === path);
  if (idx !== -1) {
    open.splice(idx, 1);
    appStore.save();
  }
};

// --- PDF tab groups (Chrome-style) ---

__appMixinReader['_pdfGroupColors'] = ['#e05561', '#f5a623', '#4caf7d', '#5b8def', '#9a6ee2', '#e97cb4'];

__appMixinReader['_pdfEnsureGroups'] = function() {
  if (!Array.isArray(this._pdfGroups)) this._pdfGroups = [];
  return this._pdfGroups;
};

__appMixinReader['_pdfGetGroup'] = function(gid) {
  return this._pdfEnsureGroups().find((g) => g.id === gid) || null;
};

__appMixinReader['_pdfCreateGroupObj'] = function(name) {
  const groups = this._pdfEnsureGroups();
  const g = {
    id: 'g' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36),
    name: name || 'Group',
    color: this._pdfGroupColors[groups.length % this._pdfGroupColors.length],
  };
  groups.push(g);
  return g;
};

// Remove groups left with no members
__appMixinReader['_pdfCleanupGroups'] = function() {
  const groups = this._pdfEnsureGroups();
  for (const g of groups.slice()) {
    const members = this._pdfTabs.filter((t) => t.groupId === g.id);
    if (members.length === 0) {
      members.forEach((t) => { t.groupId = null; });
      groups.splice(groups.indexOf(g), 1);
    }
  }
  this._pdfNormalizeGroups();
};

__appMixinReader['_pdfHandleTabDrop'] = function(targetIdx, side, shiftKey) {
  const src = this._pdfDragTab;
  this._pdfDragTab = null;
  if (src === null || src === undefined || src === targetIdx) return;
  const srcTab = this._pdfTabs[src];
  const dstTab = this._pdfTabs[targetIdx];
  if (!srcTab || !dstTab) return;
  const after = side === 'after';
  if (srcTab.groupId && srcTab.groupId === dstTab.groupId) {
    // same group: plain reorder, group stays contiguous
    this._pdfMoveTab(src, targetIdx, after);
  } else if (dstTab.groupId && srcTab.groupId !== dstTab.groupId) {
    srcTab.groupId = dstTab.groupId;
    this._pdfMoveTab(src, targetIdx, after);
  } else if (srcTab.groupId) {
    // group member dropped on an ungrouped tab: leave the group, land there
    srcTab.groupId = null;
    this._pdfMoveTab(this._pdfTabs.indexOf(srcTab), targetIdx, after);
  } else if (shiftKey) {
    // Shift+drop: two ungrouped tabs bundle into a new group
    const g = this._pdfCreateGroupObj();
    srcTab.groupId = g.id;
    dstTab.groupId = g.id;
    this._pdfMoveTab(src, targetIdx, after);
  } else {
    // plain drop: plain reorder in the strip
    this._pdfMoveTab(src, targetIdx, after);
  }
  this._pdfCleanupGroups();
  this._pdfNormalizeGroups();
  this._pdfPersistOpenTabs();
  this._renderPdfTabs();
};

__appMixinReader['_pdfHandleGroupDrop'] = function(gid) {
  const src = this._pdfDragTab;
  this._pdfDragTab = null;
  if (src === null || src === undefined) return;
  const tab = this._pdfTabs[src];
  if (!tab || tab.groupId === gid) return;
  tab.groupId = gid;
  this._pdfCleanupGroups();
  this._pdfNormalizeGroups();
  this._pdfPersistOpenTabs();
  this._renderPdfTabs();
};

// Move a tab so it sits directly before (or after) the given target tab
__appMixinReader['_pdfMoveTab'] = function(srcIdx, dstIdx, after) {
  const tabs = this._pdfTabs;
  if (srcIdx < 0 || srcIdx >= tabs.length) return;
  const dstTab = tabs[dstIdx];
  if (!dstTab || dstTab === tabs[srcIdx]) return;
  const activeObj = tabs[this._pdfActiveTab];
  const moved = tabs.splice(srcIdx, 1)[0];
  let at = tabs.indexOf(dstTab) + (after ? 1 : 0);
  at = Math.max(0, Math.min(at, tabs.length));
  tabs.splice(at, 0, moved);
  if (activeObj) this._pdfActiveTab = tabs.indexOf(activeObj);
};

// Move a whole group block so it sits directly before the given tab
__appMixinReader['_pdfMoveGroupTo'] = function(gid, dstIdx) {
  const tabs = this._pdfTabs;
  const dstTab = tabs[dstIdx];
  if (!dstTab || dstTab.groupId === gid) return;
  const members = tabs.filter((t) => t.groupId === gid);
  if (!members.length) return;
  const activeObj = tabs[this._pdfActiveTab];
  members.forEach((m) => { tabs.splice(tabs.indexOf(m), 1); });
  const at = Math.max(0, tabs.indexOf(dstTab));
  tabs.splice(at, 0, ...members);
  if (activeObj) this._pdfActiveTab = tabs.indexOf(activeObj);
};

// Keep each group's members contiguous in the strip (anchored at the first member)
__appMixinReader['_pdfNormalizeGroups'] = function() {
  const tabs = this._pdfTabs;
  if (!tabs.length) return;
  const activeObj = tabs[this._pdfActiveTab];
  const seen = new Set();
  const result = [];
  for (const t of tabs) {
    if (t.groupId && this._pdfGetGroup(t.groupId)) {
      if (seen.has(t.groupId)) continue;
      seen.add(t.groupId);
      tabs.forEach((x) => { if (x.groupId === t.groupId) result.push(x); });
    } else {
      result.push(t);
    }
  }
  if (result.length !== tabs.length) return;
  if (!result.some((t, i) => t !== tabs[i])) return;
  tabs.length = 0;
  result.forEach((t) => tabs.push(t));
  if (activeObj) this._pdfActiveTab = tabs.indexOf(activeObj);
};

__appMixinReader['_pdfReopenGroupDropdown'] = function(gid) {
  const pill = document.querySelector('.pdf-tab-group-pill[data-group-id="' + gid + '"]');
  if (pill) pill.click();
};

__appMixinReader['_pdfUngroupTabs'] = function(gid) {
  this._pdfTabs.forEach((t) => { if (t.groupId === gid) t.groupId = null; });
  const groups = this._pdfEnsureGroups();
  const g = groups.find((x) => x.id === gid);
  if (g) groups.splice(groups.indexOf(g), 1);
  this._pdfPersistOpenTabs();
  this._renderPdfTabs();
};

__appMixinReader['_pdfCloseGroup'] = async function(gid) {
  const indices = [];
  this._pdfTabs.forEach((t, i) => { if (t.groupId === gid) indices.push(i); });
  indices.sort((a, b) => b - a);
  for (const idx of indices) {
    await this._closePdfTab(idx);
  }
};

__appMixinReader['_pdfCloseGroupMenus'] = function() {
  document.querySelectorAll('.pdf-tab-group-dropdown, .pdf-tab-group-menu').forEach((el) => el.remove());
};

__appMixinReader['_pdfBindThumb'] = function(tab, img) {
  if (!tab.path) return;
  const key = tab.path + '|0';
  if (this._pdfThumbCache.has(key)) {
    img.src = this._pdfThumbCache.get(key);
    img.classList.add('loaded');
  } else {
    this._pdfThumbQueue.push({ path: tab.path, mtimeMs: 0, imgEl: img });
    this._pdfPumpThumbs();
  }
};

__appMixinReader['_restorePdfTabs'] = async function() {
  const saved = appStore.data.pdfOpenTabs || [];
  this._pdfGroups = (appStore.data.pdfGroups || []).slice();
  if (!saved.length) return;
  const activeKey = appStore.data.pdfActiveTab;
  for (const entry of saved) {
    if (!entry.path) continue;
    if (this._pdfTabs.some((t) => t.path === entry.path)) continue;
    const buf = await window.electronAPI.readFile(entry.path);
    if (!buf) {
      this._pdfRemoveOpenTab(entry.path);
      continue;
    }
    try {
      await window._ensurePdfJs();
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf/pdf.worker.min.js';
      const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      const savedPos = (appStore.data.pdfScrollPositions || {})[entry.path];
      this._pdfTabs.push({ path: entry.path, name: entry.name, doc, scrollTop: savedPos || 0, groupId: entry.groupId || null });
    } catch (e) {
      console.error('PDF restore error:', e);
      this._pdfRemoveOpenTab(entry.path);
    }
  }
  if (this._pdfTabs.length > 0) {
    let idx = -1;
    if (activeKey) idx = this._pdfTabs.findIndex((t) => (t.path || t.name) === activeKey);
    if (idx === -1) idx = this._pdfTabs.length - 1;
    this._pdfActiveTab = idx;
    appStore.data.pdfActiveTab = activeKey || this._pdfTabs[idx].path || this._pdfTabs[idx].name;
    this._pdfPersistOpenTabs();
    this._renderPdfTabs();
  }
};

__appMixinReader['_togglePinFolder'] = async function(path) {
  if (!appStore.data.pdfPinnedFolders) appStore.data.pdfPinnedFolders = [];
  const pinned = appStore.data.pdfPinnedFolders;
  const idx = pinned.indexOf(path);
  if (idx === -1) pinned.push(path);
  else pinned.splice(idx, 1);
  await appStore.save();
};

__appMixinReader['_pdfShowSidebarView'] = function(view) {
  if (!document.body.classList.contains('pdf-rail')) this._closeSidebar();
  this._setPdfViewMode(view);
  if (document.querySelector('.screen.active') !== document.getElementById('screen-reader')) {
    this._showReadHome();
  }
  if (this._readCurrentPage !== 'pdf') {
    this._openReadPage('pdf');
  } else {
    this._showPdfView(view);
  }
};

__appMixinReader['_pdfOpenLast'] = function() {
  document.getElementById('pdfTextPanel').style.display = 'none';
  if (this._pdfTabs.length > 0) {
    this._showPdfTab(Math.max(0, this._pdfActiveTab));
  } else {
    document.getElementById('translationSidebar').style.display = 'none';
    const page = document.getElementById('read-page-pdf');
    page.querySelector('.read-page-input').style.display = '';
    document.getElementById('pdfLibrary').style.display = 'none';
    document.getElementById('pdfTabsBar').style.display = 'none';
    document.getElementById('readContentAreaPdf').style.display = 'none';
    document.getElementById('readTextViewPdf').style.display = 'none';
    document.getElementById('pdfViewer').style.display = 'flex';
  }
};

__appMixinReader['_syncPdfSidebarButtons'] = function() {
  const map = { viewer: 'sidePdfViewer', recent: 'sidePdfRecent', pinned: 'sidePdfPinned', last: 'sidePdfLast', text: 'sidePdfText' };
  ['sidePdfViewer', 'sidePdfRecent', 'sidePdfPinned', 'sidePdfLast', 'sidePdfText'].forEach((id) => {
    document.getElementById(id).classList.toggle('active', map[this._pdfViewMode] === id);
  });
};

__appMixinReader['_pdfShowViewer'] = function() {
  document.getElementById('pdfTextPanel').style.display = 'none';
  document.getElementById('translationSidebar').style.display = 'none';
  document.getElementById('read-page-pdf').querySelector('.read-page-input').style.display = 'none';
  document.getElementById('pdfTabsBar').style.display = 'none';
  document.getElementById('readContentAreaPdf').style.display = 'none';
  document.getElementById('readTextViewPdf').style.display = 'none';
  document.getElementById('pdfLibrary').style.display = '';
  document.getElementById('pdfLibraryTitleText').textContent = 'PDF Library';
  document.getElementById('pdfLibraryTitleText').parentElement.querySelector('.pdf-library-icon').innerHTML = '&#128218;';
  document.getElementById('btnPdfChooseFolder').style.display = '';
  this._scanPdfLibrary();
};

__appMixinReader['_pdfShowRecents'] = function() {
  this._pdfShowListMode();
  document.getElementById('pdfLibraryTitleText').textContent = 'Recent Documents';
  document.getElementById('pdfLibraryTitleText').parentElement.querySelector('.pdf-library-icon').innerHTML = '&#9201;';
  document.getElementById('btnPdfChooseFolder').style.display = 'none';
  const recents = appStore.data.pdfRecents || [];
  const listEl = document.getElementById('pdfLibraryList');
  const emptyEl = document.getElementById('pdfLibraryEmpty');
  listEl.innerHTML = '';
  if (recents.length === 0) {
    emptyEl.textContent = 'No recent documents yet. Open a PDF from the library.';
    emptyEl.style.display = '';
    return;
  }
  emptyEl.style.display = 'none';
  recents.forEach((r) => {
    const row = document.createElement('div');
    row.className = 'pdf-library-item';
    const thumbHtml =
      '<span class="pdf-library-item-thumb">' +
        '<span class="pdf-library-item-thumb-ph">PDF</span>' +
        '<img class="pdf-library-item-thumb-img" alt="" />' +
      '</span>';
    row.innerHTML = thumbHtml +
      '<span class="pdf-library-item-name">' + this._escapeHtml(r.name) + '</span>' +
      '<span class="pdf-library-item-size">' + this._escapeHtml(r.date || 'PDF') + '</span>';
    row.addEventListener('click', () => this._pdfOpenPath(r.path));
    listEl.appendChild(row);

    const imgEl = row.querySelector('.pdf-library-item-thumb-img');
    const key = r.path + '|0';
    if (this._pdfThumbCache.has(key)) {
      imgEl.src = this._pdfThumbCache.get(key);
      imgEl.classList.add('loaded');
    } else {
      this._pdfThumbQueue.push({ path: r.path, mtimeMs: 0, imgEl });
      this._pdfPumpThumbs();
    }
  });
};

__appMixinReader['_pdfShowPinned'] = function() {
  this._pdfShowListMode();
  document.getElementById('pdfLibraryTitleText').textContent = 'Pinned Folders';
  document.getElementById('pdfLibraryTitleText').parentElement.querySelector('.pdf-library-icon').innerHTML = '&#128204;';
  document.getElementById('btnPdfChooseFolder').style.display = 'none';
  const pinned = appStore.data.pdfPinnedFolders || [];
  const listEl = document.getElementById('pdfLibraryList');
  const emptyEl = document.getElementById('pdfLibraryEmpty');
  listEl.innerHTML = '';
  if (pinned.length === 0) {
    emptyEl.textContent = 'No pinned folders yet. Pin folders from the PDF library with the &#128204; button.';
    emptyEl.style.display = '';
    return;
  }
  emptyEl.style.display = 'none';
  pinned.forEach((path) => {
    const label = path.replace(/[/\\]+$/, '').split(/[/\\]/).pop() || path;
    const row = document.createElement('div');
    row.className = 'pdf-library-item pdf-library-folder';
    row.innerHTML =
      '<span class="pdf-library-item-icon">&#128193;</span>' +
      '<span class="pdf-library-item-name">' + this._escapeHtml(label) + '</span>' +
      '<button class="pdf-library-item-pin pinned" title="Unpin folder">&#128204;</button>';
    row.addEventListener('click', (e) => {
      if (e.target.closest('.pdf-library-item-pin')) return;
      this._pdfDirStack = [path];
      this._pdfThumbQueue.length = 0;
      this._setPdfViewMode('viewer');
      this._pdfRenderCurrent();
    });
    row.querySelector('.pdf-library-item-pin').addEventListener('click', async (e) => {
      e.stopPropagation();
      await this._togglePinFolder(path);
      this._pdfShowPinned();
    });
    listEl.appendChild(row);
  });
};

__appMixinReader['_pdfShowListMode'] = function() {
  this._readSourceInfo = null;
  document.getElementById('pdfTextPanel').style.display = 'none';
  document.getElementById('pdfLibrary').style.display = '';
  document.getElementById('readContentAreaPdf').style.display = 'none';
  document.getElementById('pdfViewer').style.display = '';
  document.getElementById('readTextViewPdf').style.display = 'none';
  document.getElementById('read-page-pdf').querySelector('.read-page-input').style.display = 'none';
  document.getElementById('pdfBreadcrumb').style.display = 'none';
  document.getElementById('pdfLibraryNoFolder').style.display = 'none';
  document.getElementById('pdfLibraryLoading').style.display = 'none';
};

__appMixinReader['_scanPdfLibrary'] = async function() {
  const savedFolder = appStore.data && appStore.data.pdfFolder;
  if (!savedFolder) {
    this._showPdfLibraryPrompt();
    return;
  }
  this._pdfDirStack = [savedFolder];
  await this._pdfRenderCurrent();
};

__appMixinReader['_pdfChooseFolder'] = async function() {
  let folder;
  try {
    folder = await window.electronAPI.chooseFolder();
  } catch (e) {
    console.error('Folder picker failed:', e);
    return;
  }
  if (!folder) return;
  if (appStore.data) {
    appStore.data.pdfFolder = folder;
    await appStore.save();
  }
  this._pdfDirStack = [folder];
  await this._pdfRenderCurrent();
};

__appMixinReader['_showPdfLibraryPrompt'] = function() {
  const listEl = document.getElementById('pdfLibraryList');
  const emptyEl = document.getElementById('pdfLibraryEmpty');
  const noFolderEl = document.getElementById('pdfLibraryNoFolder');
  const loadingEl = document.getElementById('pdfLibraryLoading');
  const breadcrumbEl = document.getElementById('pdfBreadcrumb');
  listEl.innerHTML = '';
  emptyEl.style.display = 'none';
  noFolderEl.style.display = '';
  loadingEl.style.display = 'none';
  breadcrumbEl.style.display = 'none';
  this._pdfSyncDropzone();
};

__appMixinReader['_pdfSyncDropzone'] = function() {
  const input = document.getElementById('read-page-pdf').querySelector('.read-page-input');
  input.style.display = this._pdfDirStack.length ? 'none' : '';
};

__appMixinReader['_pdfRenderCurrent'] = async function() {
  const listEl = document.getElementById('pdfLibraryList');
  const emptyEl = document.getElementById('pdfLibraryEmpty');
  const noFolderEl = document.getElementById('pdfLibraryNoFolder');
  const loadingEl = document.getElementById('pdfLibraryLoading');
  const breadcrumbEl = document.getElementById('pdfBreadcrumb');

  listEl.innerHTML = '';
  emptyEl.style.display = 'none';
  noFolderEl.style.display = 'none';
  loadingEl.style.display = '';

  const currentPath = this._pdfDirStack[this._pdfDirStack.length - 1];

  this._pdfRenderBreadcrumb(breadcrumbEl);

  let items;
  try {
    items = await window.electronAPI.readDir(currentPath);
  } catch (e) {
    items = null;
  }
  loadingEl.style.display = 'none';

  if (!items) {
    noFolderEl.textContent = 'Folder not found. Choose another one.';
    noFolderEl.style.display = '';
    return;
  }

  if (items.length === 0) {
    emptyEl.style.display = '';
    this._pdfSyncDropzone();
    return;
  }

  items.forEach((entry) => this._pdfRenderItem(listEl, entry));
  this._pdfSyncDropzone();
};

__appMixinReader['_pdfRenderBreadcrumb'] = function(breadcrumbEl) {
  breadcrumbEl.innerHTML = '';
  if (this._pdfDirStack.length === 0) {
    breadcrumbEl.style.display = 'none';
    return;
  }
  breadcrumbEl.style.display = '';
  this._pdfDirStack.forEach((path, idx) => {
    const isLast = idx === this._pdfDirStack.length - 1;
    const label = path.replace(/[/\\]+$/, '').split(/[/\\]/).pop() || path;
    if (idx > 0) {
      const sep = document.createElement('span');
      sep.className = 'pdf-library-crumb-sep';
      sep.textContent = '\u203A';
      breadcrumbEl.appendChild(sep);
    }
    const crumb = document.createElement('span');
    crumb.className = 'pdf-library-crumb' + (isLast ? ' current' : '');
    crumb.textContent = label;
    crumb.title = path;
    if (!isLast) {
      crumb.addEventListener('click', () => this._pdfGoTo(idx));
    }
    breadcrumbEl.appendChild(crumb);
  });
};

__appMixinReader['_pdfGoTo'] = function(index) {
  this._pdfDirStack = this._pdfDirStack.slice(0, index + 1);
  this._pdfThumbQueue.length = 0;
  this._pdfRenderCurrent();
};

__appMixinReader['_pdfRenderItem'] = function(listEl, entry) {
  const row = document.createElement('div');
  const size = this._formatBytes(entry.size);

  if (entry.isDirectory) {
    const pinned = (appStore.data.pdfPinnedFolders || []).includes(entry.path);
    row.className = 'pdf-library-item pdf-library-folder';
    row.innerHTML =
      '<span class="pdf-library-item-icon">&#128193;</span>' +
      '<span class="pdf-library-item-name">' + this._escapeHtml(entry.name) + '</span>' +
      '<button class="pdf-library-item-pin' + (pinned ? ' pinned' : '') + '" title="' + (pinned ? 'Unpin folder' : 'Pin folder') + '">&#128204;</button>' +
      '<span class="pdf-library-item-size">Folder</span>';
    row.addEventListener('click', (e) => {
      if (e.target.closest('.pdf-library-item-pin')) return;
      this._pdfDirStack.push(entry.path);
      this._pdfThumbQueue.length = 0;
      this._pdfRenderCurrent();
    });
    row.querySelector('.pdf-library-item-pin').addEventListener('click', async (e) => {
      e.stopPropagation();
      await this._togglePinFolder(entry.path);
      this._pdfRenderCurrent();
    });
    listEl.appendChild(row);
    return;
  }

  const isPdf = entry.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    row.className = 'pdf-library-item pdf-library-disabled';
    row.innerHTML =
      '<span class="pdf-library-item-icon">&#128196;</span>' +
      '<span class="pdf-library-item-name">' + this._escapeHtml(entry.name) + '</span>' +
      '<span class="pdf-library-item-size">' + size + '</span>';
    listEl.appendChild(row);
    return;
  }

  row.className = 'pdf-library-item';
  const thumbHtml =
    '<span class="pdf-library-item-thumb">' +
      '<span class="pdf-library-item-thumb-ph">PDF</span>' +
      '<img class="pdf-library-item-thumb-img" alt="" />' +
    '</span>';
  row.innerHTML = thumbHtml +
    '<span class="pdf-library-item-name">' + this._escapeHtml(entry.name.replace(/\.pdf$/i, '')) + '</span>' +
    '<span class="pdf-library-item-size">' + size + '</span>';
  row.addEventListener('click', () => {
    this._pdfOpenPath(entry.path);
  });
  listEl.appendChild(row);

  const imgEl = row.querySelector('.pdf-library-item-thumb-img');
  const key = entry.path + '|' + entry.mtimeMs;
  if (this._pdfThumbCache.has(key)) {
    imgEl.src = this._pdfThumbCache.get(key);
    imgEl.classList.add('loaded');
  } else if (entry.size > 100 * 1024 * 1024) {
    imgEl.parentElement.querySelector('.pdf-library-item-thumb-ph').textContent = '\u2013';
  } else {
    this._pdfThumbQueue.push({ path: entry.path, mtimeMs: entry.mtimeMs, imgEl });
    this._pdfPumpThumbs();
  }
};

__appMixinReader['_pdfPumpThumbs'] = function() {
  while (this._pdfThumbActive < this._pdfThumbMaxConcurrent && this._pdfThumbQueue.length) {
    const job = this._pdfThumbQueue.shift();
    this._pdfThumbActive++;
    this._pdfRenderThumb(job.path, job.mtimeMs, job.imgEl).finally(() => {
      this._pdfThumbActive--;
      this._pdfPumpThumbs();
    });
  }
};

__appMixinReader['_pdfRenderThumb'] = async function(path, mtimeMs, imgEl) {
  const key = path + '|' + mtimeMs;
  try {
    const buf = await window.electronAPI.readFile(path);
    if (!buf) return;
    await window._ensurePdfJs();
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf/pdf.worker.min.js';
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = 92 / base.width;
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = vp.width;
    canvas.height = vp.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
    this._pdfThumbCache.set(key, dataUrl);
    imgEl.src = dataUrl;
    imgEl.classList.add('loaded');
    doc.destroy();
  } catch (e) {
    console.warn('Thumbnail failed:', path, e);
  }
};

__appMixinReader['_formatBytes'] = function(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes > 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  if (bytes > 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return bytes + ' B';
};

__appMixinReader['_escapeHtml'] = function(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
};

__appMixinReader['_wrapTextInSentences'] = function(text) {
  const parts = text.split(/(?<=[.!?])\s+/).map((t) => t.trim()).filter(Boolean);
  const sentences = [];
  const html = parts.map((sentence, i) => {
    const temp = document.createElement('div');
    temp.innerHTML = WordWrapper.wrap(sentence);
    temp.querySelectorAll('.rw-word').forEach((w) => w.setAttribute('data-sent', String(i)));
    sentences.push(sentence);
    return '<p>' + temp.innerHTML + '</p>';
  }).join('');
  return { sentences, html };
};

__appMixinReader['_populatePdfTextLangSelects'] = function() {
  const langs = this._langNameList();
  const sourceSel = document.getElementById('pdfTextSourceLang');
  const targetSel = document.getElementById('pdfTextTargetLang');
  if (!sourceSel || !targetSel) return;
  if (!sourceSel.options.length) {
    sourceSel.innerHTML = langs.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  }
  if (!targetSel.options.length) {
    targetSel.innerHTML = langs.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  }
  this._applyPdfTextLangPrefs();
};

__appMixinReader['_applyPdfTextLangPrefs'] = function() {
  const sourceSel = document.getElementById('pdfTextSourceLang');
  const targetSel = document.getElementById('pdfTextTargetLang');
  const wordSel = document.getElementById('pdfTextWordCount');
  if (sourceSel) sourceSel.value = this._pdfSourceLang;
  if (targetSel) targetSel.value = this._pdfTargetLang;
  if (wordSel) wordSel.value = this._pdfWordCount;
  this.translationPopup.setLanguages(this._pdfSourceLang, [this._pdfTargetLang], this._pdfWordCount);
};

__appMixinReader['_loadTextContent'] = function() {
  const textarea = document.getElementById('pdfTextMainInput');
  const text = (textarea.value || '').trim();
  if (!text) return;

  const editor = document.getElementById('pdfTextEditorSection');
  const view = document.getElementById('pdfTextView');
  editor.style.display = 'none';
  view.style.display = 'flex';

  const { sentences, html } = this._wrapTextInSentences(text);
  const body = document.getElementById('pdfTextViewBody');
  body.innerHTML = html;

  const wordCount = text.split(/\s+/).length;
  document.getElementById('pdfTextViewTitle').textContent =
    sentences.length + ' sentence' + (sentences.length === 1 ? '' : 's') + ' \u00b7 ' +
    wordCount + ' word' + (wordCount === 1 ? '' : 's');

  const sourceInfo = { type: 'text', title: 'Custom Text', id: Date.now().toString(36) };
  this._readSourceInfo = sourceInfo;
  this._pdfTextSourceText = text;
  this._applyPdfTextLangPrefs();
  this.translationPopup.bindToContainer(body, sourceInfo);
  this._updateTranslationSidebarBtnVisibility();
  this._applyTranslationSidebar(false);
  this._loadPdfTextSidebarWords();
};

__appMixinReader['_pdfTextHighlight'] = function(idx) {
  const body = document.getElementById('pdfTextViewBody');
  if (!body) return;
  body.querySelectorAll('.rw-word.pdf-read-aloud-active').forEach((w) => w.classList.remove('pdf-read-aloud-active'));
  body.querySelectorAll('.ra-underline-line').forEach((d) => d.remove());
  if (idx < 0) return;
  const words = body.querySelectorAll('.rw-word[data-sent="' + idx + '"]');
  words.forEach((w) => w.classList.add('pdf-read-aloud-active'));
  const bodyRect = body.getBoundingClientRect();
  let run = [];
  const flush = () => {
    if (!run.length) { run = []; return; }
    let minL = Infinity, maxR = -Infinity, maxB = -Infinity;
    for (const r of run) {
      minL = Math.min(minL, r.left);
      maxR = Math.max(maxR, r.left + r.width);
      maxB = Math.max(maxB, r.top + r.height);
    }
    const line = document.createElement('div');
    line.className = 'annot-underline-line ra-underline-line';
    line.style.left = (minL - bodyRect.left + body.scrollLeft) + 'px';
    line.style.top = (maxB - bodyRect.top + body.scrollTop + 1) + 'px';
    line.style.width = (maxR - minL) + 'px';
    line.style.background = '#dc2626';
    body.appendChild(line);
    run = [];
  };
  words.forEach((w) => {
    const r = w.getBoundingClientRect();
    const rr = { top: r.top - bodyRect.top, left: r.left - bodyRect.left, width: r.width, height: r.height };
    if (run.length && Math.abs(rr.top - run[0].top) > Math.max(rr.height, run[0].height) * 0.5) flush();
    run.push(rr);
  });
  flush();
  const activeEl = words[0];
  if (activeEl) {
    const elTop = activeEl.getBoundingClientRect().top + body.scrollTop;
    const viewH = body.clientHeight;
    if (elTop < body.scrollTop + 60 || elTop > body.scrollTop + viewH - 60) {
      body.scrollTo({ top: elTop - 80, behavior: 'smooth' });
    }
  }
};

__appMixinReader['_updatePdfTextReadAloudButtons'] = function() {
  const playBtn = document.getElementById('btnPdfTextReadAloud');
  const pauseBtn = document.getElementById('btnPdfTextPause');
  const stopBtn = document.getElementById('btnPdfTextStop');
  if (!readerMode._readAloudActive) {
    if (playBtn) { playBtn.style.display = ''; playBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M8 5.5v13l11-6.5z"/></svg>' + ' Read'; }
    if (pauseBtn) { pauseBtn.style.display = 'none'; }
    if (stopBtn) { stopBtn.style.display = 'none'; }
  } else {
    if (playBtn) { playBtn.style.display = 'none'; }
    if (pauseBtn) {
      pauseBtn.style.display = '';
      pauseBtn.innerHTML = readerMode._readAloudPaused ? '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M8 5.5v13l11-6.5z"/></svg>' + ' Resume' : '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/></svg>' + ' Pause';
    }
    if (stopBtn) { stopBtn.style.display = ''; }
  }
};

__appMixinReader['_startPdfTextReadAloud'] = function(startIdx) {
  const text = this._pdfTextSourceText;
  if (!text) return;
  const lang = document.getElementById('pdfTextSourceLang').value || 'en';
  const speed = parseFloat(document.getElementById('pdfTextSpeed').value) || 1;
  const voice = appStore.data.ttsVoice != null ? appStore.data.ttsVoice : 0;
  readerMode.readAloudText(text, lang, voice, speed, this._pdfTextHighlight.bind(this), startIdx || 0);
  this._updatePdfTextReadAloudButtons();
};

__appMixinReader['_showTextPanel'] = function() {
  this._pdfSaveScroll();
  this._setPdfViewMode('text');
  if (document.querySelector('.screen.active') !== document.getElementById('screen-reader')) {
    this._showReadHome();
  }
  if (this._readCurrentPage !== 'pdf') {
    if (this._readCurrentPage) {
      this._resetReadPage();
    } else {
      this._openReadPage('pdf');
    }
  }
  if (readerMode._readAloudActive) {
    readerMode.readAloudStop();
  }
  this._updatePdfTextReadAloudButtons();
  document.getElementById('read-page-pdf').querySelector('.read-page-input').style.display = 'none';
  document.getElementById('pdfLibrary').style.display = 'none';
  document.getElementById('pdfTabsBar').style.display = 'none';
  document.getElementById('readContentAreaPdf').style.display = 'none';
  document.getElementById('readTextViewPdf').style.display = 'none';
  document.getElementById('pdfTextPanel').style.display = '';
  this._populatePdfTextLangSelects();
  this._updateTranslationSidebarBtnVisibility();
  this._applyTranslationSidebar(false);
  this._loadPdfTextSidebarWords();
  const editor = document.getElementById('pdfTextEditorSection');
  const view = document.getElementById('pdfTextView');
  if (this._pdfTextSourceText) {
    editor.style.display = 'none';
    view.style.display = 'flex';
  } else {
    editor.style.display = '';
    view.style.display = 'none';
  }
  if (view.style.display === 'none') {
    document.getElementById('pdfTextMainInput').focus();
  }
};

__appMixinReader['_getPdfRenderMode'] = function() {
  return (appStore.data && appStore.data.pdfRenderMode) || 'original';
};

__appMixinReader['_togglePdfRenderMode'] = function() {
  const next = this._getPdfRenderMode() === 'original' ? 'colored' : 'original';
  themeManager.setPdfRenderMode(next);
  this._syncPdfRenderToggle();
};

__appMixinReader['_syncPdfRenderToggle'] = function() {
  const btn = document.getElementById('btnPdfRenderMode');
  if (!btn) return;
  const original = this._getPdfRenderMode() === 'original';
  btn.classList.toggle('active', original);
  btn.textContent = original ? 'Original' : 'Styled';
  btn.title = original
    ? 'Showing the original PDF page exactly as printed. Click to switch to custom-colored text mode.'
    : 'Showing custom-colored mode. Click to show the original PDF page with images and colors.';
};
