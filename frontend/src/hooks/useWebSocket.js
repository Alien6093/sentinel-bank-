/**
 * useWebSocket.js — Auto-reconnecting WebSocket hook with exponential backoff
 *
 * Fixes applied (react-compiler strict rules):
 *   - connectRef.current mutation avoided: use a plain closure-captured variable
 *     pattern instead. The reconnect timer closure captures `reconnect` directly
 *     which is a stable function reference in this pattern.
 *   - Empty catch blocks replaced with explicit e param ignore comments.
 */

import { useEffect, useRef, useCallback } from 'react';

export function useWebSocket(url, onMessage) {
  const wsRef          = useRef(null);
  const reconnectTimer = useRef(null);
  const delayRef       = useRef(1000);
  // Stable ref so onMessage identity change never recreates the socket
  const cbRef          = useRef(onMessage);

  useEffect(() => { cbRef.current = onMessage; }, [onMessage]);

  // reconnect is defined first; connect references it via closure.
  // Both are stable useCallback values that only change when `url` changes.
  const reconnect = useCallback(() => {
    delayRef.current = Math.min(delayRef.current * 2, 30_000);
    reconnectTimer.current = setTimeout(() => {
      openSocket();
    }, delayRef.current);
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const openSocket = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState < WebSocket.CLOSING) return;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('[WS] Connected');
      delayRef.current = 1000;
      try { cbRef.current({ type: '__ws_open__' }); } catch (ignored) { void ignored; }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        cbRef.current(data);
      } catch (e) {
        console.warn('[WS] Bad JSON frame:', e);
      }
    };

    ws.onclose = () => {
      console.log(`[WS] Disconnected`);
      try { cbRef.current({ type: '__ws_close__' }); } catch (ignored) { void ignored; }
      reconnect();
    };

    ws.onerror = (err) => {
      console.error('[WS] Error:', err);
      ws.close();
    };
  }, [url, reconnect]);

  useEffect(() => {
    openSocket();
    return () => {
      clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [openSocket]);
}