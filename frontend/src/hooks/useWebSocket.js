/**
 * useWebSocket.js — Battle-hardened auto-reconnecting WebSocket hook.
 *
 * Key fixes:
 *   1. openSocket() stored in a ref so reconnect() can always call it — no
 *      "call before declaration" closure bug.
 *   2. onMessage stored in a ref — stable reference, never causes re-renders.
 *   3. Reconnect delay resets to 1 s on successful open.
 *   4. Cleanup correctly removes onclose to prevent reconnect after unmount.
 */

import { useEffect, useRef } from 'react';

export function useWebSocket(url, onMessage) {
  const wsRef          = useRef(null);
  const reconnectTimer = useRef(null);
  const delayRef       = useRef(1000);
  const onMessageRef   = useRef(onMessage);
  const openSocketRef  = useRef(null);   // ref so reconnect can call openSocket safely
  const unmountedRef   = useRef(false);

  // Keep callback ref fresh without closing the socket
  useEffect(() => { onMessageRef.current = onMessage; }, [onMessage]);

  useEffect(() => {
    unmountedRef.current = false;

    function openSocket() {
      if (unmountedRef.current) return;

      // Don't open if already open/connecting
      const ws = wsRef.current;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

      console.log('[WS] Connecting to', url);
      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
        if (unmountedRef.current) { socket.close(); return; }
        console.log('[WS] Connected ✓');
        delayRef.current = 1000;   // reset backoff
        clearTimeout(reconnectTimer.current);
        try { onMessageRef.current({ type: '__ws_open__' }); } catch {}
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          onMessageRef.current(data);
        } catch (e) {
          console.warn('[WS] Bad JSON:', e);
        }
      };

      socket.onclose = (evt) => {
        if (unmountedRef.current) return;
        console.log('[WS] Disconnected, code=', evt.code, '— reconnecting in', delayRef.current, 'ms');
        try { onMessageRef.current({ type: '__ws_close__' }); } catch {}
        reconnectTimer.current = setTimeout(() => {
          if (!unmountedRef.current) openSocketRef.current?.();
        }, delayRef.current);
        delayRef.current = Math.min(delayRef.current * 2, 30_000);
      };

      socket.onerror = () => {
        // onclose fires after onerror, handles reconnect
        socket.close();
      };
    }

    // Store in ref so the reconnect closure can always reach the latest version
    openSocketRef.current = openSocket;
    openSocket();

    return () => {
      unmountedRef.current = true;
      clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;   // prevent reconnect on intentional close
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [url]); // only re-runs if url changes
}