"use client"

import { useEffect } from "react"

const KEY = "al:chunk-reload"

/**
 * After a deploy, tabs opened on the previous build request JS chunks that no
 * longer exist. Reload once to pick up the new build instead of showing the
 * error page; a second failure within a minute falls through to the UI.
 */
export function useChunkReload(error: Error) {
  useEffect(() => {
    const isChunk = error?.name === "ChunkLoadError" || /Loading (CSS )?chunk|dynamically imported module|Importing a module script failed/i.test(error?.message ?? "")
    if (!isChunk) return
    try {
      const last = Number(sessionStorage.getItem(KEY) || 0)
      if (Date.now() - last < 60_000) return
      sessionStorage.setItem(KEY, String(Date.now()))
    } catch {}
    window.location.reload()
  }, [error])
}
