export interface TabState {
  openTabIds: string[];
  pinnedDocIds: string[];
}

/**
 * Normalizes persisted open/pinned tab lists against the current document set:
 * - Drops IDs for deleted documents and deduplicates entries.
 * - Ensures every pinned doc is present in `openTabIds`.
 * - Ensures `activeDocId` is present in `openTabIds`.
 * - Keeps pinned tabs anchored on the left in deterministic order.
 */
export function normalizeTabState(
  availableDocIds: string[],
  openTabIds: string[],
  pinnedDocIds: string[],
  activeDocId: string,
): TabState {
  const validSet = new Set(availableDocIds);
  const pinned: string[] = [];
  const pinnedSet = new Set<string>();

  for (const id of pinnedDocIds) {
    if (validSet.has(id) && !pinnedSet.has(id)) {
      pinnedSet.add(id);
      pinned.push(id);
    }
  }

  const unpinned: string[] = [];
  const seenOpen = new Set<string>(pinned);

  for (const id of openTabIds) {
    if (validSet.has(id) && !seenOpen.has(id)) {
      seenOpen.add(id);
      unpinned.push(id);
    }
  }

  if (validSet.has(activeDocId) && !seenOpen.has(activeDocId)) {
    seenOpen.add(activeDocId);
    unpinned.unshift(activeDocId);
  }

  const combined = [...pinned, ...unpinned];
  if (combined.length === 0 && availableDocIds.length > 0) {
    combined.push(availableDocIds[0]);
  }

  return {
    openTabIds: combined,
    pinnedDocIds: pinned,
  };
}

/** Ensures `docId` is present in `openTabIds` without duplicating it. */
export function openDocInTabs(state: TabState, docId: string): TabState {
  if (state.openTabIds.includes(docId)) {
    return state;
  }
  const pinnedSet = new Set(state.pinnedDocIds);
  const pinned = state.openTabIds.filter((id) => pinnedSet.has(id));
  const unpinned = state.openTabIds.filter((id) => !pinnedSet.has(id));
  return {
    openTabIds: [...pinned, docId, ...unpinned],
    pinnedDocIds: state.pinnedDocIds,
  };
}

/** Toggles pin status for `docId` and anchors pinned tabs on the left. */
export function togglePinTab(state: TabState, docId: string): TabState {
  const isPinned = state.pinnedDocIds.includes(docId);
  const nextPinned = isPinned
    ? state.pinnedDocIds.filter((id) => id !== docId)
    : [...state.pinnedDocIds, docId];

  const nextPinnedSet = new Set(nextPinned);
  const baseOpen = state.openTabIds.includes(docId)
    ? state.openTabIds
    : [...state.openTabIds, docId];

  const orderedPinned = nextPinned.filter((id) => baseOpen.includes(id));
  const orderedUnpinned = baseOpen.filter((id) => !nextPinnedSet.has(id));

  return {
    openTabIds: [...orderedPinned, ...orderedUnpinned],
    pinnedDocIds: orderedPinned,
  };
}

/**
 * Closes an unpinned tab and selects the adjacent tab if closing the active one.
 * Pinned tabs and the final remaining tab cannot be closed directly.
 */
export function closeTab(
  state: TabState,
  docId: string,
  currentActiveId: string,
): { nextState: TabState; nextActiveId: string } {
  if (state.pinnedDocIds.includes(docId) || state.openTabIds.length <= 1) {
    return { nextState: state, nextActiveId: currentActiveId };
  }

  const idx = state.openTabIds.indexOf(docId);
  if (idx === -1) {
    return { nextState: state, nextActiveId: currentActiveId };
  }

  const nextOpen = state.openTabIds.filter((id) => id !== docId);
  let nextActiveId = currentActiveId;
  if (currentActiveId === docId) {
    nextActiveId = nextOpen[Math.min(idx, nextOpen.length - 1)] ?? nextOpen[0];
  }

  return {
    nextState: {
      openTabIds: nextOpen,
      pinnedDocIds: state.pinnedDocIds,
    },
    nextActiveId,
  };
}

/**
 * Closes all unpinned tabs, preserving every pinned tab. If no tabs are pinned,
 * keeps `currentActiveId` open so the workspace never becomes empty.
 */
export function closeUnpinnedTabs(
  state: TabState,
  currentActiveId: string,
): { nextState: TabState; nextActiveId: string } {
  const pinnedSet = new Set(state.pinnedDocIds);
  const pinnedOpen = state.openTabIds.filter((id) => pinnedSet.has(id));

  if (pinnedOpen.length > 0) {
    const nextActiveId = pinnedSet.has(currentActiveId) ? currentActiveId : pinnedOpen[0];
    return {
      nextState: {
        openTabIds: pinnedOpen,
        pinnedDocIds: pinnedOpen,
      },
      nextActiveId,
    };
  }

  const keepId = state.openTabIds.includes(currentActiveId)
    ? currentActiveId
    : (state.openTabIds[0] ?? currentActiveId);

  return {
    nextState: {
      openTabIds: keepId ? [keepId] : [],
      pinnedDocIds: [],
    },
    nextActiveId: keepId,
  };
}
