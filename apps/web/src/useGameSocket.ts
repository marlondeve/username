import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { ActionAck, AppLanguage, PublicSessionView, RoleType } from '@meritum/protocol';
import { APP_BASE_PATH } from './basePath.js';
import { getGlobalAppLanguage, setGlobalAppLanguage } from './i18n.js';

export interface UseGameSocketOptions {
  role: RoleType;
  tokenKey: string;
  defaultSessionId?: string;
}

export function useGameSocket(options: UseGameSocketOptions) {
  const [token, setTokenState] = useState<string | null>(() =>
    localStorage.getItem(options.tokenKey)
  );
  const [sessionView, setSessionView] = useState<PublicSessionView | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [gameRemainingSeconds, setGameRemainingSeconds] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const sessionViewRef = useRef<PublicSessionView | null>(null);
  const tokenRef = useRef<string | null>(token);

  sessionViewRef.current = sessionView;
  tokenRef.current = token;

  const setToken = useCallback(
    (newToken: string | null) => {
      if (newToken) {
        localStorage.setItem(options.tokenKey, newToken);
      } else {
        localStorage.removeItem(options.tokenKey);
      }
      setTokenState(newToken);
    },
    [options.tokenKey]
  );

  useEffect(() => {
    const socket = io({
      path: `${APP_BASE_PATH}/socket.io`,
      auth: {
        token: token || undefined,
        role: options.role,
        sessionId: options.defaultSessionId,
      },
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionAttempts: Infinity,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (token) {
        socket.emit('session.join', {
          token,
          sessionId: options.defaultSessionId,
          requestId: `rejoin_${Date.now()}`,
        });
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('state.sync', (view: PublicSessionView) => {
      setSessionView(view);
      if (view.rules?.language === 'es' || view.rules?.language === 'en') {
        setGlobalAppLanguage(view.rules.language);
      }
      if (view.serverNow) {
        const srvMs = new Date(view.serverNow).getTime();
        setClockOffsetMs(srvMs - Date.now());
      }
    });

    socket.on(
      'session.language',
      (payload: { sessionId?: string; isDemo?: boolean; language?: AppLanguage }) => {
        if (payload?.language !== 'es' && payload?.language !== 'en') return;
        const targetHint = (options.defaultSessionId || '').toLowerCase();
        const isViewingDemo = targetHint.includes('demo');
        if (
          !payload.sessionId ||
          payload.sessionId === options.defaultSessionId ||
          Boolean(payload.isDemo) === isViewingDemo
        ) {
          setGlobalAppLanguage(payload.language);
        }
      }
    );

    socket.on('session.reset', () => {
      if (options.role === 'TEAM') {
        localStorage.removeItem(options.tokenKey);
        setTokenState(null);
        setSessionView(null);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, options.role, options.defaultSessionId, options.tokenKey]);

  // Synchronized phase & 1h30m global game countdown timers derived from authoritative server deadlines
  useEffect(() => {
    const updateClock = () => {
      if (!sessionView) {
        setRemainingSeconds(null);
        setGameRemainingSeconds(null);
        return;
      }
      const estimatedServerNow = Date.now() + clockOffsetMs;

      if (sessionView.paused) {
        setRemainingSeconds(
          sessionView.pausedRemainingMs !== null
            ? Math.ceil(sessionView.pausedRemainingMs / 1000)
            : null
        );
      } else if (!sessionView.phaseDeadlineAt) {
        setRemainingSeconds(null);
      } else {
        const deadlineMs = new Date(sessionView.phaseDeadlineAt).getTime();
        const diffSec = Math.max(0, Math.ceil((deadlineMs - estimatedServerNow) / 1000));
        setRemainingSeconds(diffSec);
      }

      if (sessionView.paused || sessionView.phase === 'FINISHED') {
        setGameRemainingSeconds(
          sessionView.gamePausedRemainingMs !== null &&
            sessionView.gamePausedRemainingMs !== undefined
            ? Math.max(0, Math.ceil(sessionView.gamePausedRemainingMs / 1000))
            : null
        );
      } else if (sessionView.gameDeadlineAt) {
        const gameDeadlineMs = new Date(sessionView.gameDeadlineAt).getTime();
        const gameDiffSec = Math.max(
          0,
          Math.ceil((gameDeadlineMs - estimatedServerNow) / 1000)
        );
        setGameRemainingSeconds(gameDiffSec);
      } else {
        setGameRemainingSeconds(null);
      }
    };

    updateClock();
    const timer = setInterval(updateClock, 250);
    return () => clearInterval(timer);
  }, [sessionView, clockOffsetMs]);

  const emitAction = useCallback(
    <T = unknown>(event: string, payload: Record<string, unknown>): Promise<ActionAck<T>> => {
      return new Promise((resolve) => {
        const sock = socketRef.current;
        const requestId =
          (payload.requestId as string) ||
          `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        if (!sock || !sock.connected) {
          const isEn = getGlobalAppLanguage() === 'en';
          const errAck: ActionAck<T> = {
            ok: false,
            requestId,
            code: 'OFFLINE',
            error: isEn
              ? 'No server connection. Waiting to reconnect...'
              : 'Sin conexión con el servidor. Esperando reconexión...',
          };
          setLastError(errAck.error!);
          resolve(errAck);
          return;
        }
        const currentView = sessionViewRef.current;
        const fullPayload = {
          sessionId: currentView?.id ?? options.defaultSessionId ?? 'ses_live_meritum',
          roundId: currentView?.currentRoundId ?? 0,
          version: currentView?.version ?? 1,
          ...payload,
          requestId,
        };
        sock.emit(event, fullPayload, (ack: ActionAck<T>) => {
          if (!ack?.ok && ack?.error) {
            setLastError(ack.error);
          } else {
            setLastError(null);
          }
          resolve(ack);
        });
      });
    },
    [options.defaultSessionId]
  );

  const switchSession = useCallback(
    async (sessionIdOrCode: string) => {
      return emitAction('session.join', {
        sessionId: sessionIdOrCode,
        joinCode: sessionIdOrCode,
        token: tokenRef.current || undefined,
      });
    },
    [emitAction]
  );

  return {
    socket: socketRef.current,
    token,
    setToken,
    sessionView,
    setSessionView,
    connected,
    remainingSeconds,
    gameRemainingSeconds,
    lastError,
    setLastError,
    emitAction,
    switchSession,
  };
}
