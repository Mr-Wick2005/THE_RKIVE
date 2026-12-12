'use client';

import { useEffect, useRef } from 'react';

interface UseReadingTrackerOptions {
  magazineId: string;
  currentPage: number;
  totalPages: number;
}

const HEARTBEAT_INTERVAL_MS = 15_000;

function generateSessionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rs-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Tracks a single authenticated reading visit without excessive DB writes.
 *
 * - One stable clientSessionKey per mount (no duplicate sessions on re-render).
 * - Batches visited pages and active reading duration (paused while tab hidden).
 * - Flushes every 15s and on visibilitychange/pagehide/unmount via keepalive fetch.
 * - Unauthenticated responses (401) are silently ignored.
 */
export function useReadingTracker({
  magazineId,
  currentPage,
  totalPages,
}: UseReadingTrackerOptions): string {
  const sessionKeyRef = useRef<string>(generateSessionKey());
  const visitedPagesRef = useRef<Set<number>>(new Set([currentPage]));
  const lastPageRef = useRef<number>(currentPage);
  const totalPagesRef = useRef<number>(totalPages);
  const accumulatedSecondsRef = useRef<number>(0);
  const activeStartRef = useRef<number | null>(null);
  const dirtyRef = useRef<boolean>(true);
  const disabledRef = useRef<boolean>(false);

  // Track newly visited pages in memory
  useEffect(() => {
    totalPagesRef.current = Math.max(1, totalPages);
    if (currentPage >= 1) {
      if (!visitedPagesRef.current.has(currentPage)) {
        visitedPagesRef.current.add(currentPage);
        dirtyRef.current = true;
      }
      if (currentPage > lastPageRef.current) {
        lastPageRef.current = currentPage;
        dirtyRef.current = true;
      }
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (!magazineId || typeof window === 'undefined') return;

    const commitElapsed = () => {
      if (activeStartRef.current !== null) {
        const deltaMs = Date.now() - activeStartRef.current;
        if (deltaMs > 0) {
          accumulatedSecondsRef.current += deltaMs / 1000;
          dirtyRef.current = true;
        }
        activeStartRef.current = document.visibilityState === 'visible' ? Date.now() : null;
      }
    };

    const flush = (ended = false) => {
      if (disabledRef.current) return;
      commitElapsed();

      if (!ended && !dirtyRef.current) return;
      dirtyRef.current = false;

      const payload = JSON.stringify({
        magazineId,
        clientSessionKey: sessionKeyRef.current,
        pagesVisited: Array.from(visitedPagesRef.current),
        lastPageReached: lastPageRef.current,
        totalPages: totalPagesRef.current,
        durationSeconds: Math.round(accumulatedSecondsRef.current),
        ended,
      });

      fetch('/api/reader/activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      })
        .then((res) => {
          // Stop pinging if unauthenticated or tracking table not yet available
          if (res.status === 401 || res.status === 503) {
            disabledRef.current = true;
          }
        })
        .catch(() => {
          // Non-fatal: mark dirty so next heartbeat retries
          dirtyRef.current = true;
        });
    };

    // Begin counting active time only while page is visible
    activeStartRef.current = document.visibilityState === 'visible' ? Date.now() : null;

    // Record session start once
    flush(false);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        flush(false);
      }
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush(false);
        activeStartRef.current = null;
      } else {
        activeStartRef.current = Date.now();
      }
    };

    const handlePageHide = () => {
      flush(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      flush(true);
    };
  }, [magazineId]);

  return sessionKeyRef.current;
}
