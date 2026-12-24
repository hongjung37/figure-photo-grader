// static/js/shortcuts.js - Global Keyboard Shortcuts & Cheatsheet Modal

function toggleShortcutHelp() {
  const modal = document.getElementById('shortcut-help-modal');
  if (!modal) return;
  const open = modal.style.display === 'flex';
  modal.style.display = open ? 'none' : 'flex';
}
window.toggleShortcutHelp = toggleShortcutHelp;

function closeShortcutHelp(event) {
  if (event && event.target && event.target.id !== 'shortcut-help-modal') return;
  const modal = document.getElementById('shortcut-help-modal');
  if (modal) modal.style.display = 'none';
}
window.closeShortcutHelp = closeShortcutHelp;

// --- Global Keyboard Shortcuts ---
window.addEventListener('keydown', (e) => {
  const activeTag = document.activeElement?.tagName?.toLowerCase();
  if (['input', 'textarea', 'select'].includes(activeTag)) {
    if (e.key === 'Escape' && document.activeElement?.id === 'gallery-search-input') {
      if (gallerySearchQuery) clearGallerySearch();
      document.activeElement.blur();
    }
    return;
  }
  const tourModal = document.getElementById('tournament-modal');
  if (tourModal && tourModal.style.display === 'flex') {
    if (typeof handleTournamentKey === 'function') {
      handleTournamentKey(e);
    }
    return;
  }
  const pickerModal = document.getElementById('compare-picker-modal');
  const pickerOpen = pickerModal && pickerModal.style.display === 'flex';
  const detailModal = document.getElementById('detail-modal');
  const detailOpen = detailModal && detailModal.style.display === 'flex';
  const helpModal = document.getElementById('shortcut-help-modal');
  const helpOpen = helpModal && helpModal.style.display === 'flex';
  const otherModalOpen = ['usage-modal', 'upload-modal', 'model-settings-modal', 'batch-reanalyze-modal', 'blind-rating-modal'].some(id => {
    const el = document.getElementById(id);
    return el && el.style.display === 'flex';
  });
  const activeView = window.currentView || 'gallery';

  if (e.key === 'Escape') {
    if (helpOpen) { closeShortcutHelp(); return; }
    if (pickerOpen && typeof closeComparePicker === 'function') { closeComparePicker(); return; }
    if (detailOpen && typeof closeDetailModal === 'function') { closeDetailModal(); return; }
    if (otherModalOpen) {
      if (typeof closeUsageModal === 'function') closeUsageModal();
      if (typeof closeUploadModal === 'function') closeUploadModal();
      if (typeof closeModelSettingsModal === 'function') closeModelSettingsModal();
      if (typeof closeBatchReanalyzeModal === 'function') closeBatchReanalyzeModal();
      if (typeof closeBlindRatingModal === 'function') closeBlindRatingModal();
      return;
    }
    if (typeof closeToolsMenu === 'function') closeToolsMenu();
    if (isBatchSelectMode) {
      toggleBatchSelectMode(false);
    }
    return;
  }

  // Global shortcut cheatsheet toggle (?)
  if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    toggleShortcutHelp();
    return;
  }
  if (helpOpen || otherModalOpen || pickerOpen) return;

  // Detail Lightbox Shortcuts
  if (detailOpen) {
    if (e.key === 'ArrowRight' || e.key === 'k' || e.key === 'K') {
      if (typeof navigateDetail === 'function') navigateDetail(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
      if (typeof navigateDetail === 'function') navigateDetail(-1);
    } else if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      if (typeof toggleZoom === 'function') toggleZoom();
    } else if (typeof currentDetailId !== 'undefined' && currentDetailId !== null) {
      const scoreKeys = { '6': 6.0, '7': 7.0, '8': 8.0, '9': 9.0, '0': 10.0 };
      if (Object.prototype.hasOwnProperty.call(scoreKeys, e.key) && typeof setQuickUserScore === 'function') {
        setQuickUserScore(currentDetailId, scoreKeys[e.key]);
      } else if (e.key === 'e' || e.key === 'E') {
        toggleExcludeRecord(currentDetailId);
      } else if (e.key === 'p' || e.key === 'P') {
        setPhotoReviewStatus(currentDetailId, '검토 완료');
      } else if (e.key === 'w' || e.key === 'W') {
        setPhotoReviewStatus(currentDetailId, '확인 필요');
      } else if (e.key === 'u' || e.key === 'U') {
        setPhotoReviewStatus(currentDetailId, '미검토');
      }
    }
    return;
  }

  // Global Ctrl+A / Cmd+A inside Gallery view selects all filtered photos
  if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A') && activeView === 'gallery') {
    e.preventDefault();
    selectAllFilteredPhotos();
    return;
  }

  // Ignore other Ctrl/Cmd/Alt browser shortcuts
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  // Global View Tabs (1–4) & Quick UI Toggles
  if (e.key === '1' && typeof switchView === 'function') { switchView('gallery'); return; }
  if (e.key === '2' && typeof switchView === 'function') { switchView('compare'); return; }
  if (e.key === '3' && typeof switchView === 'function') { switchView('insights'); return; }
  if (e.key === '4' && typeof switchView === 'function') { switchView('timeline'); return; }
  if ((e.key === 'd' || e.key === 'D') && typeof toggleTheme === 'function') { toggleTheme(); return; }
  if (e.key === '/' && activeView === 'gallery') {
    const searchEl = document.getElementById('gallery-search-input');
    if (searchEl) {
      e.preventDefault();
      searchEl.focus();
      searchEl.select();
    }
    return;
  }

  // 1:1 Compare View Shortcuts
  if (activeView === 'compare') {
    if (e.key === 'ArrowRight' || e.key === 'k' || e.key === 'K') {
      if (typeof stepCompareFilmstrip === 'function') stepCompareFilmstrip(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
      if (typeof stepCompareFilmstrip === 'function') stepCompareFilmstrip(-1);
    } else if (e.key === 's' || e.key === 'S' || e.key === 'x' || e.key === 'X') {
      if (typeof swapCompareSlots === 'function') swapCompareSlots();
    } else if (e.key === 'a' || e.key === 'A') {
      if (typeof openComparePicker === 'function') openComparePicker('a');
    } else if (e.key === 'b' || e.key === 'B') {
      if (typeof openComparePicker === 'function') openComparePicker('b');
    }
    return;
  }

  // Gallery View Keyboard Navigation, Selection & Quick Actions
  if (activeView === 'gallery') {
    if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      moveGalleryFocusHorizontal(1, e.shiftKey);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moveGalleryFocusHorizontal(-1, e.shiftKey);
    } else if (e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
      e.preventDefault();
      moveGalleryFocusVertical(1);
    } else if (e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') {
      e.preventDefault();
      moveGalleryFocusVertical(-1);
    } else if (e.key === 'Enter' && focusedGalleryPhotoId !== null) {
      e.preventDefault();
      openDetailModal(focusedGalleryPhotoId);
    } else if (e.key === ' ' || e.code === 'Space') {
      if (focusedGalleryPhotoId !== null) {
        e.preventDefault();
        const prevWasBatch = isBatchSelectMode;
        isBatchSelectMode = true;
        toggleBatchSelectPhoto(focusedGalleryPhotoId, e);
        if (!prevWasBatch) renderGallery(false);
      }
    } else if ((e.key === 'c' || e.key === 'C') && selectedBatchIds.size === 2) {
      compareSelectedPair();
    } else if (e.key === 'm' || e.key === 'M') {
      setGalleryLayout(galleryLayout === 'mosaic' ? 'cards' : 'mosaic');
    } else if (e.key === 'h' || e.key === 'H') {
      if (typeof toggleScoreDistPanel === 'function') toggleScoreDistPanel();
    } else if (e.key === 'g' || e.key === 'G') {
      toggleHideExcluded();
    } else if ((e.key === 'e' || e.key === 'E') && focusedGalleryPhotoId !== null) {
      toggleExcludeRecord(focusedGalleryPhotoId);
    } else if ((e.key === 'p' || e.key === 'P') && focusedGalleryPhotoId !== null) {
      setPhotoReviewStatus(focusedGalleryPhotoId, '검토 완료');
    } else if ((e.key === 'w' || e.key === 'W') && focusedGalleryPhotoId !== null) {
      setPhotoReviewStatus(focusedGalleryPhotoId, '확인 필요');
    } else if ((e.key === 'u' || e.key === 'U') && focusedGalleryPhotoId !== null) {
      setPhotoReviewStatus(focusedGalleryPhotoId, '미검토');
    }
  }
});
