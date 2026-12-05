/**
 * =====================================================
 * READY CHECK ZUSTAND STORE
 * =====================================================
 *
 * List of the user's OPEN Ready Checks (GET /ready-checks/my-active).
 * Read by HeaderDrawer and QuickNavModal through selectors.
 *
 * The store has no socket of its own - it is refreshed by the places that call
 * fetchActiveReadyChecks() (session start, app resume, push, event status
 * change, opening QuickNavModal).
 */

import { create } from 'zustand'
import customFetch from '../assets/utils/customFetch'

// =====================================================
// INTERNAL (not reactive, not for consumers)
// =====================================================

// Every fetch takes a new id; only the response of the newest fetch is applied,
// so a slow older response cannot overwrite a fresher list (or a reset).
let latestRequestId = 0

// =====================================================
// STORE
// =====================================================

export const useReadyCheckStore = create((set) => ({
  // ── Open Ready Checks (sorted by startDateTime ascending by the server) ──
  activeReadyChecks: [],

  // ═════════════════════════════════════════════════
  // ACTIONS
  // ═════════════════════════════════════════════════

  fetchActiveReadyChecks: async () => {
    latestRequestId += 1
    const requestId = latestRequestId

    try {
      const response = await customFetch.get('/ready-checks/my-active')
      if (requestId !== latestRequestId) return
      set({ activeReadyChecks: response.data.readyChecks || [] })
    } catch (error) {
      // Background refresh: no Toast, the previous list stays as it was.
      console.error('[ReadyCheckStore] Failed to fetch active Ready Checks:', error)
    }
  },

  resetReadyChecks: () => {
    latestRequestId += 1
    set({ activeReadyChecks: [] })
  },
}))

// =====================================================
// SELECTORS
// =====================================================

/**
 * Header indicator state across all open Ready Checks:
 * null - none, 'ready' - confirmed in all of them, 'pending' - at least one
 * unconfirmed, 'organizer' - only own events where the user does not play.
 * Returns a string, so the header re-renders only when the indicator changes.
 */
export const selectReadyCheckIndicator = (s) => {
  let readyCount = 0
  let pendingCount = 0

  for (const readyCheck of s.activeReadyChecks) {
    if (readyCheck.myStatus === 'ready') readyCount += 1
    if (readyCheck.myStatus === 'pending') pendingCount += 1
  }

  if (s.activeReadyChecks.length === 0) return null
  if (pendingCount > 0) return 'pending'
  if (readyCount > 0) return 'ready'
  return 'organizer'
}
