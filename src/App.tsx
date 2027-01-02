import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BellRing, Bot, Check, Copy, X } from 'lucide-react';
import {
  auth,
  reloadCurrentUser,
  resendVerificationEmail,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase';
import {
  closeDemoPosition,
  createAlertRule,
  deleteAlertRule,
  deleteDemoPosition,
  initializeDemoAccount,
  loadAiStateFromFirestore,
  openDemoPosition,
  saveAiStateToFirestore,
  setDemoBalance,
  subscribeAlerts,
  subscribeDemoAccount,
  subscribePositions,
  subscribeWatchlist,
  toggleWatchSymbol,
  updateAlertRule,
  updatePositionLevels,
} from './lib/firestoreStore';
import { formatEur, formatSignedEur } from './lib/indicators';
import { getT212SellPriceEur } from './lib/t212Pricing';
import {
  AI_STRATEGY_CONFIG,
  evaluateAiExit,
  isAiPosition,
  rankTopAiPicks,
  type AiLogEntry,
  type AiPick,
  type AiStrategy,
} from './lib/autoTrader';
import { TopNav } from './components/TopNav';
import { PinGate } from './components/PinGate';
import { AuthModal } from './components/AuthModal';
import { ScannerView } from './components/ScannerView';
import { CandleChartView } from './components/CandleChartView';
import { PortfolioView } from './components/PortfolioView';
import { ServerAiPanel } from './components/ServerAiPanel';
import { AlertsView } from './components/AlertsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  apiFetch,
  getPinToken,
  setFirebaseIdTokenGetter,
  setOnPinUnauthorized,
  setPinToken,
  withPinTokenQuery,
} from './lib/pinAuth';
import type {
  AlertCondition,
  AlertRuleRecord,
  AppTab,
  DemoAccountRecord,
  MarketSessionSummary,
  PositionRecord,
  ServerAiPosition,
  ServerAiState,
  StockQuote,
  TriggeredAlertEvent,
} from './types';

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // ignore audio block
  }
}

function BaltTradingApp() {
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('scanner');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('SOUN');

  const [user, setUser] = useState<User | null>(null);
  const [emailVerifiedState, setEmailVerifiedState] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signin');

  const [maxPriceEur, setMaxPriceEur] = useState<number>(20);
  const [quotes, setQuotes] = useState<StockQuote[]>([]);
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [marketStatus, setMarketStatus] = useState<MarketSessionSummary | null>(null);

  const quotesInFlightRef = useRef(false);
  const quotesMapRef = useRef<Map<string, StockQuote>>(new Map());
  const prioritySymbolsRef = useRef<string[]>([]);

  // Strictly server-backed state (ZERO localStorage)
  const [demoAccount, setDemoAccount] = useState<DemoAccountRecord | null>(null);
  const [positions, setPositions] = useState<PositionRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertRuleRecord[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);

  const [events, setEvents] = useState<TriggeredAlertEvent[]>([]);
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(0);
  const [activeToast, setActiveToast] = useState<TriggeredAlertEvent | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => (typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'));
  const [syncError, setSyncError] = useState<string | null>(null);

  const firedAlertIdsRef = useRef<Set<string>>(new Set());
  const demoInitAttemptedRef = useRef<string | null>(null);

  // Single persistent 24/7 Demo Account (AI Mode ON/OFF — NEVER stops on logout, lock, or closed tab!)
  const [serverAiState, setServerAiState] = useState<ServerAiState | null>(null);
  const [aiStrategy, setAiStrategy] = useState<AiStrategy>('scalp5');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiEnabled = Boolean(serverAiState?.enabled);
  const activeUserUidRef = useRef<string | null>(null);
  const hydratedUidRef = useRef<string | null>(null);
  const cloudLoadConfirmedRef = useRef<boolean>(false);
  const aiPollInFlightRef = useRef<boolean>(false);
  const aiActionEpochRef = useRef<number>(0);
  const serverAiStateRef = useRef<ServerAiState | null>(null);
  const lastAiSaveSigRef = useRef<string>('');
  const lastAiSaveAtRef = useRef<number>(0);
  const aiSaveInFlightRef = useRef<boolean>(false);
  const seenAiBuyIdsRef = useRef<Set<string> | null>(null);
  const [aiBuyPopup, setAiBuyPopup] = useState<ServerAiPosition | null>(null);
  const [aiBuyPopupCopied, setAiBuyPopupCopied] = useState(false);

  useEffect(() => {
    setFirebaseIdTokenGetter(async () => {
      if (!auth.currentUser) return null;
      return auth.currentUser.getIdToken();
    });
    return () => setFirebaseIdTokenGetter(null);
  }, []);

  useEffect(() => {
    setOnPinUnauthorized(() => {
      setPinUnlocked(false);
    });
    return () => setOnPinUnauthorized(null);
  }, []);

  useEffect(() => {
    if (!pinUnlocked) return;
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setEmailVerifiedState(Boolean(nextUser?.emailVerified));
      setAuthReady(true);
    });
    return unsub;
  }, [pinUnlocked]);

  useEffect(() => {
    if (!authReady) return;
    setSyncError(null);
    activeUserUidRef.current = user?.uid ?? null;
    hydratedUidRef.current = null;
    cloudLoadConfirmedRef.current = false;
    aiPollInFlightRef.current = false;
    aiActionEpochRef.current += 1;
    lastAiSaveSigRef.current = '';
    lastAiSaveAtRef.current = 0;
    serverAiStateRef.current = null;
    seenAiBuyIdsRef.current = null;
    setAiBuyPopup(null);
    setAiBuyPopupCopied(false);
    setServerAiState(null);
    setAiError(null);
    if (!user) {
      setDemoAccount(null);
      setPositions([]);
      setAlerts([]);
      setWatchlist([]);
      demoInitAttemptedRef.current = null;
      return;
    }

    const uid = user.uid;
    const unsubAcct = subscribeDemoAccount(
      uid,
      (acct) => {
        setDemoAccount(acct);
        if (!acct && emailVerifiedState && demoInitAttemptedRef.current !== uid) {
          demoInitAttemptedRef.current = uid;
          void initializeDemoAccount(uid, 100).catch(() => {
            // allow retry on explicit action
          });
        }
      },
      (err) => setSyncError(`Sync error: ${err.message.slice(0, 120)}`)
    );
    const unsubPos = subscribePositions(
      uid,
      (rows) => setPositions(rows),
      (err) => setSyncError(`Sync error: ${err.message.slice(0, 120)}`)
    );
    const unsubAlerts = subscribeAlerts(
      uid,
      (rows) => setAlerts(rows),
      (err) => setSyncError(`Sync error: ${err.message.slice(0, 120)}`)
    );
    const unsubWatch = subscribeWatchlist(
      uid,
      (syms) => setWatchlist(syms),
      (err) => setSyncError(`Sync error: ${err.message.slice(0, 120)}`)
    );
    return () => {
      unsubAcct();
      unsubPos();
      unsubAlerts();
      unsubWatch();
    };
  }, [authReady, user, emailVerifiedState]);

  const openAuth = useCallback((mode: 'signin' | 'signup' = 'signin') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const requireSignedIn = useCallback((): User | null => {
    if (!user) {
      openAuth('signin');
      return null;
    }
    return user;
  }, [user, openAuth]);

  const quotesMap = useMemo(() => {
    const map = new Map<string, StockQuote>();
    for (const q of quotes) map.set(q.symbol, q);
    return map;
  }, [quotes]);

  const serverOpenSymbolsKey = useMemo(() => {
    const syms = (serverAiState?.openPositions ?? []).map((p) => p.symbol);
    return Array.from(new Set(syms)).sort().join(',');
  }, [serverAiState?.openPositions]);

  const prioritySymbols = useMemo(() => {
    const set = new Set<string>();
    set.add(selectedSymbol);
    if (serverOpenSymbolsKey) {
      for (const sym of serverOpenSymbolsKey.split(',')) if (sym) set.add(sym);
    }
    for (const a of alerts) if (a.active && !a.triggered) set.add(a.symbol);
    for (const w of watchlist) set.add(w);
    // Add top active symbols in stable order so SSE stays lightweight and never reconnects needlessly
    if (set.size < 16 && quotes.length > 0) {
      for (const q of quotes) {
        if (set.size >= 16) break;
        set.add(q.symbol);
      }
    }
    return Array.from(set).slice(0, 16).sort();
  }, [selectedSymbol, serverOpenSymbolsKey, alerts, watchlist, quotes]);

  useEffect(() => {
    prioritySymbolsRef.current = prioritySymbols;
  }, [prioritySymbols]);

  useEffect(() => {
    quotesMapRef.current = quotesMap;
  }, [quotesMap]);

  const fetchQuotes = useCallback(
    async (silent = false) => {
      if (!pinUnlocked) return;
      if (silent && quotesInFlightRef.current) return;
      quotesInFlightRef.current = true;
      if (!silent && quotesMapRef.current.size === 0) setQuotesLoading(true);
      try {
        const extra = prioritySymbolsRef.current.join(',');
        const resp = await apiFetch(
          `/api/market/quotes?maxPriceEur=${encodeURIComponent(String(maxPriceEur))}&symbols=${encodeURIComponent(extra)}`
        );
        if (!resp.ok) return;
        const data = await resp.json();
        if (Array.isArray(data.quotes) && data.quotes.length > 0) {
          const nextMap = new Map<string, StockQuote>();
          for (const q of data.quotes as StockQuote[]) nextMap.set(q.symbol, q);
          quotesMapRef.current = nextMap;
          setQuotes(data.quotes);
        }
        if (data.marketStatus && typeof data.marketStatus.label === 'string') {
          setMarketStatus(data.marketStatus as MarketSessionSummary);
        }
        setLastUpdatedAt(Date.now());
      } catch {
        // silent retry on next tick
      } finally {
        quotesInFlightRef.current = false;
        setQuotesLoading(false);
      }
    },
    [maxPriceEur, pinUnlocked]
  );

  // Full-market discovery refresh every 1 second (active tickers also stream live every 1s via SSE)
  useEffect(() => {
    if (!pinUnlocked) return;
    void fetchQuotes(quotesMapRef.current.size > 0);
    const id = window.setInterval(() => {
      void fetchQuotes(true);
    }, 1000);
    return () => window.clearInterval(id);
  }, [fetchQuotes, pinUnlocked]);

  const emitAlertEvent = useCallback(
    (event: TriggeredAlertEvent) => {
      setEvents((prev) => [event, ...prev].slice(0, 40));
      setActiveToast(event);
      if (activeTab !== 'alerts') {
        setUnreadAlertsCount((c) => c + 1);
      }
      if (soundEnabled) playSoftChime();
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`Balt Trading · ${event.symbol}`, {
            body: `${event.label} (${formatEur(event.priceEur)})`,
          });
        } catch {
          // fallback toast already visible
        }
      }
    },
    [soundEnabled, activeTab]
  );

  const evaluateAlertsAgainstQuotes = useCallback(
    (freshMap: Map<string, StockQuote>) => {
      if (!user) return;
      for (const rule of alerts) {
        if (!rule.active || rule.triggered) continue;
        if (firedAlertIdsRef.current.has(rule.id)) continue;
        const q = freshMap.get(rule.symbol);
        if (!q) continue;

        let matched = false;
        let message = '';
        if (rule.condition === 'price_above' && q.priceEur >= rule.threshold) {
          matched = true;
          message = `Price reached ${formatEur(q.priceEur)} (above ${formatEur(rule.threshold)}).`;
        } else if (rule.condition === 'price_below' && q.priceEur <= rule.threshold) {
          matched = true;
          message = `Price dropped to ${formatEur(q.priceEur)} (below ${formatEur(rule.threshold)}).`;
        } else if (rule.condition === 'change_pct_above' && q.changePct >= rule.threshold) {
          matched = true;
          message = `Move hit +${q.changePct.toFixed(2)}% (above +${rule.threshold}%).`;
        } else if (rule.condition === 'rel_volume_above' && q.relVolume >= rule.threshold) {
          matched = true;
          message = `Activity hit ${q.relVolume.toFixed(2)}x (above ${rule.threshold}x).`;
        }

        if (matched) {
          firedAlertIdsRef.current.add(rule.id);
          emitAlertEvent({
            id: `ev_${Date.now()}_${rule.id}`,
            alertId: rule.id,
            symbol: rule.symbol,
            label: rule.label,
            message,
            priceEur: q.priceEur,
            triggeredAtMs: Date.now(),
          });
          void updateAlertRule(user.uid, rule.id, { triggered: true });
        }
      }
    },
    [alerts, user, emitAlertEvent]
  );

  // Silent 500ms Server-Sent Events live quote stream
  const streamSymbolsKey = prioritySymbols.join(',');
  useEffect(() => {
    if (!pinUnlocked || !streamSymbolsKey) return;
    const streamUrl = withPinTokenQuery(
      `/api/market/stream?symbols=${encodeURIComponent(streamSymbolsKey)}`
    );
    const es = new EventSource(streamUrl);
    es.onmessage = (msg) => {
      try {
        const payload = JSON.parse(msg.data);
        if (payload?.type !== 'quotes' || !Array.isArray(payload.quotes)) return;
        const incoming: StockQuote[] = payload.quotes;
        if (incoming.length === 0) return;

        const map = new Map<string, StockQuote>(quotesMapRef.current);
        let changed = false;
        for (const q of incoming) {
          const prev = map.get(q.symbol);
          if (
            !prev ||
            prev.priceEur !== q.priceEur ||
            prev.changePct !== q.changePct ||
            prev.volume !== q.volume
          ) {
            map.set(q.symbol, q);
            changed = true;
          }
        }
        if (changed) {
          quotesMapRef.current = map;
          setQuotes(Array.from(map.values()));
          evaluateAlertsAgainstQuotes(map);
        }
        setLastUpdatedAt(Date.now());
      } catch {
        // ignore
      }
    };
    return () => {
      es.close();
    };
  }, [pinUnlocked, streamSymbolsKey, evaluateAlertsAgainstQuotes]);

  useEffect(() => {
    if (!activeToast) return;
    const id = window.setTimeout(() => setActiveToast(null), 7000);
    return () => window.clearTimeout(id);
  }, [activeToast]);

  useEffect(() => {
    if (!aiBuyPopup) return;
    const id = window.setTimeout(() => {
      setAiBuyPopup(null);
      setAiBuyPopupCopied(false);
    }, 18_000);
    return () => window.clearTimeout(id);
  }, [aiBuyPopup]);

  const handleCopyPopupTrade = useCallback(async (pos: ServerAiPosition) => {
    const targetPct =
      pos.entryPriceEur > 0 ? ((pos.target1Eur - pos.entryPriceEur) / pos.entryPriceEur) * 100 : 0;
    const stopPct =
      pos.entryPriceEur > 0 ? ((pos.stopLossEur - pos.entryPriceEur) / pos.entryPriceEur) * 100 : 0;
    const text = `BUY ${pos.symbol} @ ${formatEur(pos.entryPriceEur)} | Size: ${formatEur(
      pos.shares * pos.entryPriceEur
    )} (${pos.shares} sh) | Stop: ${formatEur(pos.stopLossEur)} (${stopPct.toFixed(1)}%) | Target: ${formatEur(
      pos.target1Eur
    )} (+${targetPct.toFixed(1)}%) | Hold: up to 2h`;
    try {
      await navigator.clipboard.writeText(text);
      setAiBuyPopupCopied(true);
      window.setTimeout(() => setAiBuyPopupCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  }, []);

  const hasAiAccountHistory = useCallback((st: Partial<ServerAiState> | null | undefined): boolean => {
    if (!st) return false;
    return (
      (st.totalTicks ?? 0) > 0 ||
      (st.tradesCount ?? 0) > 0 ||
      (st.pendingOrders?.length ?? 0) > 0 ||
      (st.openPositions?.length ?? 0) > 0 ||
      (st.closedPositions?.length ?? 0) > 0 ||
      (st.logs?.length ?? 0) > 0 ||
      Boolean(st.enabled) ||
      (typeof st.stoppedAtMs === 'number' && st.stoppedAtMs > 0) ||
      (typeof st.startingBalanceEur === 'number' && st.startingBalanceEur !== 100) ||
      (typeof st.cashBalanceEur === 'number' && st.cashBalanceEur !== 100) ||
      (typeof st.maxOpenPositions === 'number' && st.maxOpenPositions !== 10)
    );
  }, []);

  const flushAiStateToCloud = useCallback(async () => {
    const uid = activeUserUidRef.current;
    const st = serverAiStateRef.current;
    const verified = Boolean(auth.currentUser?.emailVerified) || emailVerifiedState;
    if (!uid || !st || !verified) return;
    if (!cloudLoadConfirmedRef.current && !hasAiAccountHistory(st)) return;
    if (st.isFreshAccount && !hasAiAccountHistory(st)) return;
    await saveAiStateToFirestore(uid, st).catch(() => {
      // non-fatal on rapid exit
    });
  }, [emailVerifiedState, hasAiAccountHistory]);

  useEffect(() => {
    if (!pinUnlocked || !authReady || !user) return;
    const handleHide = () => {
      if (document.visibilityState === 'hidden') {
        void flushAiStateToCloud();
      }
    };
    const handlePageHide = () => {
      void flushAiStateToCloud();
    };
    document.addEventListener('visibilitychange', handleHide);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleHide);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [pinUnlocked, authReady, user, flushAiStateToCloud]);

  const handleSignOut = async () => {
    // Save latest AI trades & state to Firestore first, and DO NOT stop server AI on logout!
    await flushAiStateToCloud();
    await signOutUser();
  };

  const handleLockApp = () => {
    // Save latest AI trades & state to Firestore first, and DO NOT stop server AI on lock!
    void flushAiStateToCloud();
    const token = getPinToken();
    setPinToken(null);
    setPinUnlocked(false);
    void fetch('/api/auth/pin-logout', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };

  const handleTabChange = (tab: AppTab) => {
    setActiveTab(tab);
    if (tab === 'alerts') setUnreadAlertsCount(0);
  };

  const handleSelectSymbol = (sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setSelectedSymbol(clean);
    setActiveTab('chart');
  };

  const handleToggleWatch = async (symbol: string) => {
    const u = requireSignedIn();
    if (!u) return;
    const clean = symbol.toUpperCase();
    const isPinned = watchlist.includes(clean);
    try {
      await toggleWatchSymbol(u.uid, clean, !isPinned);
    } catch (e) {
      setSyncError(e instanceof Error ? e.message.slice(0, 140) : 'Could not update saved list.');
    }
  };

  const handleSetBalance = async (newBalanceEur: number, resetHistory: boolean) => {
    const u = requireSignedIn();
    if (!u) throw new Error('Please sign in first.');
    await setDemoBalance(u.uid, newBalanceEur, resetHistory);
  };

  const handleCreatePosition = async (input: {
    symbol: string;
    name: string;
    shares: number;
    entryPriceEur: number;
    stopLossEur: number;
    target1Eur: number;
    target2Eur: number;
    notes?: string;
  }) => {
    const u = requireSignedIn();
    if (!u) throw new Error('Please sign in first.');
    await openDemoPosition(u.uid, input);
  };

  const handleClosePosition = async (pos: PositionRecord, exitPriceEur: number) => {
    const u = requireSignedIn();
    if (!u) return;
    await closeDemoPosition(u.uid, pos.id, exitPriceEur, pos.notes);
  };

  const handleUpdatePositionLevels = async (
    id: string,
    updates: { shares: number; stopLossEur: number; target1Eur: number; target2Eur: number; notes?: string }
  ) => {
    const u = requireSignedIn();
    if (!u) return;
    await updatePositionLevels(u.uid, id, updates);
  };

  const handleDeletePosition = async (id: string) => {
    const u = requireSignedIn();
    if (!u) return;
    await deleteDemoPosition(u.uid, id);
  };

  const handleCreateAlert = async (input: {
    symbol: string;
    condition: AlertCondition;
    threshold: number;
    label: string;
  }) => {
    const u = requireSignedIn();
    if (!u) throw new Error('Please sign in first.');
    await createAlertRule(u.uid, input);
  };

  const handleToggleAlert = async (id: string, active: boolean) => {
    const u = requireSignedIn();
    if (!u) return;
    await updateAlertRule(u.uid, id, { active });
  };

  const handleResetAlert = async (id: string) => {
    const u = requireSignedIn();
    if (!u) return;
    firedAlertIdsRef.current.delete(id);
    await updateAlertRule(u.uid, id, { triggered: false, active: true });
  };

  const handleDeleteAlert = async (id: string) => {
    const u = requireSignedIn();
    if (!u) return;
    firedAlertIdsRef.current.delete(id);
    await deleteAlertRule(u.uid, id);
  };

  const handleCheckVerification = async () => {
    const refreshed = await reloadCurrentUser();
    if (refreshed) {
      setEmailVerifiedState(Boolean(refreshed.emailVerified));
      if (refreshed.emailVerified) {
        await refreshed.getIdToken(true).catch(() => {});
        if (demoInitAttemptedRef.current !== refreshed.uid) {
          demoInitAttemptedRef.current = refreshed.uid;
          await initializeDemoAccount(refreshed.uid, 100).catch(() => {});
        }
        setAiError(null);
      }
    }
  };

  const handleRequestNotifications = async () => {
    if (!('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
    } catch {
      setNotificationPermission('denied');
    }
  };

  const handleTestAlert = () => {
    const sample = quotesMap.get(selectedSymbol) ?? quotes[0];
    emitAlertEvent({
      id: `test_${Date.now()}`,
      alertId: 'test',
      symbol: sample?.symbol ?? 'SOUN',
      label: 'Test alert delivered',
      message: 'Notifications and audio chimes are active.',
      priceEur: sample?.priceEur ?? 5.0,
      triggeredAtMs: Date.now(),
    });
  };

  const accountReturnPct = useMemo(() => {
    const start = serverAiState?.startingBalanceEur ?? 100;
    const cash = serverAiState?.cashBalanceEur ?? start;
    let reservedEur = 0;
    for (const o of serverAiState?.pendingOrders ?? []) {
      reservedEur += o.reservedEur;
    }
    let openVal = 0;
    for (const p of serverAiState?.openPositions ?? []) {
      const q = quotesMap.get(p.symbol);
      const live = q && q.priceEur > 0 ? getT212SellPriceEur(q) : p.entryPriceEur;
      openVal += p.shares * live;
    }
    return start > 0 ? ((cash + reservedEur + openVal - start) / start) * 100 : 0;
  }, [serverAiState, quotesMap]);
  const topAiPicks = useMemo(
    () => rankTopAiPicks(quotes, aiStrategy, 20, 6, accountReturnPct),
    [quotes, aiStrategy, accountReturnPct]
  );

  const persistAiStateIfNeeded = useCallback(
    (uid: string, data: ServerAiState, force = false) => {
      const verified = Boolean(auth.currentUser?.emailVerified) || emailVerifiedState;
      if (!verified) return;
      if (activeUserUidRef.current !== uid) return;
      // Never wipe a user's saved cloud document with an unverified or brand-new blank serverless state
      if (!force && !cloudLoadConfirmedRef.current) return;
      if (!force && data.isFreshAccount && !hasAiAccountHistory(data)) return;
      const sig = JSON.stringify([
        data.enabled,
        data.strategy,
        data.maxOpenPositions ?? 10,
        data.startingBalanceEur,
        data.cashBalanceEur,
        data.tradesCount,
        data.winsCount,
        data.lossesCount,
        data.stoppedAtMs ?? 0,
        (data.pendingOrders ?? []).map((o) => `${o.id}:${o.reservedEur}`).join(','),
        data.openPositions.map((p) => `${p.id}:${p.shares}:${p.stopLossEur}`).join(','),
        data.closedPositions.length,
        data.logs[0]?.id ?? '',
      ]);
      const now = Date.now();
      const changed = sig !== lastAiSaveSigRef.current;
      const heartbeatDue = now - lastAiSaveAtRef.current >= 10_000 && data.totalTicks > 0;
      if (!force && !changed && !heartbeatDue) return;
      if (aiSaveInFlightRef.current && !force) return;
      aiSaveInFlightRef.current = true;
      lastAiSaveSigRef.current = sig;
      lastAiSaveAtRef.current = now;
      void saveAiStateToFirestore(uid, data)
        .catch(() => {
          // allow retry on next tick
          lastAiSaveSigRef.current = '';
        })
        .finally(() => {
          aiSaveInFlightRef.current = false;
        });
    },
    [emailVerifiedState, hasAiAccountHistory]
  );

  const applyServerAiState = useCallback(
    (data: ServerAiState, saveImmediately = false) => {
      // Detect newly opened AI buy positions (skip initial hydration so old trades never spam popups)
      const openList = data.openPositions ?? [];
      if (seenAiBuyIdsRef.current === null) {
        const initial = new Set<string>();
        for (const p of openList) initial.add(p.id);
        for (const p of data.closedPositions ?? []) initial.add(p.id);
        seenAiBuyIdsRef.current = initial;
      } else {
        const seen = seenAiBuyIdsRef.current;
        const freshAiBuys = openList.filter(
          (p) => !seen.has(p.id) && !p.notes?.startsWith('MANUAL:')
        );
        for (const p of openList) seen.add(p.id);
        for (const p of data.closedPositions ?? []) seen.add(p.id);
        if (freshAiBuys.length > 0) {
          const newest = freshAiBuys[0];
          const targetPct =
            newest.entryPriceEur > 0
              ? ((newest.target1Eur - newest.entryPriceEur) / newest.entryPriceEur) * 100
              : 0;
          setAiBuyPopup(newest);
          setAiBuyPopupCopied(false);
          if (soundEnabled) playSoftChime();
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification(`Balt Trading · AI Bought ${newest.symbol}`, {
                body: `Entry ${formatEur(newest.entryPriceEur)} · Target ${formatEur(
                  newest.target1Eur
                )} (+${targetPct.toFixed(1)}%) · Stop ${formatEur(newest.stopLossEur)}`,
              });
            } catch {
              // popup toast already visible
            }
          }
        }
      }

      serverAiStateRef.current = data;
      setServerAiState(data);
      setAiStrategy(data.strategy);
      const uid = activeUserUidRef.current;
      if (uid) {
        persistAiStateIfNeeded(uid, data, saveImmediately);
      }
    },
    [persistAiStateIfNeeded, soundEnabled]
  );

  const syncServerAiState = useCallback(async () => {
    if (!pinUnlocked || !authReady || !user) return;
    if (aiPollInFlightRef.current) return;
    const expectedUid = user.uid;
    const startEpoch = aiActionEpochRef.current;
    aiPollInFlightRef.current = true;
    try {
      // First load after login: confirm Firestore read succeeded before allowing any cloud writes
      if (hydratedUidRef.current !== expectedUid) {
        const cloudResult = await loadAiStateFromFirestore(expectedUid);
        if (activeUserUidRef.current !== expectedUid || aiActionEpochRef.current !== startEpoch) return;
        if (!cloudResult.ok) {
          // Transient Firestore read error — retry next second without overwriting saved state
          return;
        }
        cloudLoadConfirmedRef.current = true;
        if (cloudResult.state && hasAiAccountHistory(cloudResult.state)) {
          const hydrateResp = await apiFetch('/api/ai/hydrate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ snapshot: cloudResult.state }),
          });
          if (activeUserUidRef.current !== expectedUid || aiActionEpochRef.current !== startEpoch) return;
          if (!hydrateResp.ok) {
            return;
          }
          const hydrated = (await hydrateResp.json()) as ServerAiState;
          hydratedUidRef.current = expectedUid;
          setAiError(null);
          applyServerAiState(hydrated);
          return;
        }
        hydratedUidRef.current = expectedUid;
      }

      const resp = await apiFetch('/api/ai/state');
      if (activeUserUidRef.current !== expectedUid || aiActionEpochRef.current !== startEpoch) return;
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        setAiError(errData.error || `Unable to load your demo account (HTTP ${resp.status}).`);
        return;
      }
      const next = (await resp.json()) as ServerAiState;
      if (activeUserUidRef.current !== expectedUid || aiActionEpochRef.current !== startEpoch) return;

      // Guard against cold-started serverless containers (e.g. Vercel) returning a blank account:
      // never flip UI to OFF or overwrite Firestore — re-hydrate the fresh container immediately.
      const current = serverAiStateRef.current;
      if (next.isFreshAccount && current && hasAiAccountHistory(current)) {
        const rehydrateResp = await apiFetch('/api/ai/hydrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ snapshot: current }),
        });
        if (activeUserUidRef.current !== expectedUid || aiActionEpochRef.current !== startEpoch) return;
        if (rehydrateResp.ok) {
          const rehydrated = (await rehydrateResp.json()) as ServerAiState;
          setAiError(null);
          applyServerAiState(rehydrated);
        }
        return;
      }

      // Guard against stale response from another container rolling back an explicit Start/Stop/Trade
      if (
        current &&
        typeof current.stateUpdatedAtMs === 'number' &&
        typeof next.stateUpdatedAtMs === 'number' &&
        next.stateUpdatedAtMs < current.stateUpdatedAtMs
      ) {
        return;
      }

      setAiError(null);
      applyServerAiState(next);
    } catch {
      // silent retry on next poll
    } finally {
      aiPollInFlightRef.current = false;
    }
  }, [pinUnlocked, authReady, user, applyServerAiState, hasAiAccountHistory]);

  // Keep UI synced with the signed-in user's personal Demo Account every 1s (closing tab/logout NEVER stops AI Mode!)
  useEffect(() => {
    if (!pinUnlocked || !authReady || !user) return;
    void syncServerAiState();
    const id = window.setInterval(() => {
      void syncServerAiState();
    }, 1_000);
    return () => window.clearInterval(id);
  }, [pinUnlocked, authReady, user, syncServerAiState]);

  const postServerAiAction = useCallback(
    async (endpoint: string, payload?: Record<string, unknown>) => {
      const u = requireSignedIn();
      if (!u) {
        throw new Error('Please sign in to use your personal demo account.');
      }
      const expectedUid = u.uid;
      aiActionEpochRef.current += 1;
      setAiError(null);
      setAiBusy(true);
      try {
        let currentSnap = serverAiStateRef.current;
        if (!cloudLoadConfirmedRef.current && endpoint !== '/api/ai/hydrate') {
          const cloudResult = await loadAiStateFromFirestore(expectedUid);
          if (activeUserUidRef.current !== expectedUid) return;
          if (cloudResult.ok) {
            cloudLoadConfirmedRef.current = true;
            hydratedUidRef.current = expectedUid;
            if (cloudResult.state && hasAiAccountHistory(cloudResult.state)) {
              currentSnap = {
                ...(currentSnap ?? ({} as ServerAiState)),
                ...(cloudResult.state as ServerAiState),
              };
            }
          }
        }
        const bodyPayload: Record<string, unknown> = { ...(payload ?? {}) };
        if (currentSnap && hasAiAccountHistory(currentSnap) && endpoint !== '/api/ai/hydrate') {
          bodyPayload.snapshot = currentSnap;
        }
        const resp = await apiFetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || `Request failed (HTTP ${resp.status}).`);
        }
        if (activeUserUidRef.current === expectedUid) {
          aiActionEpochRef.current += 1;
          applyServerAiState(data as ServerAiState, true);
        }
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Action failed.');
        throw err;
      } finally {
        setAiBusy(false);
      }
    },
    [requireSignedIn, applyServerAiState, hasAiAccountHistory]
  );

  const handleStartServerAi = useCallback(() => {
    void postServerAiAction('/api/ai/start', {
      strategy: aiStrategy,
      maxOpenPositions: serverAiStateRef.current?.maxOpenPositions ?? 10,
    }).catch(() => {});
  }, [postServerAiAction, aiStrategy]);

  const handleStopServerAi = useCallback(() => {
    void postServerAiAction('/api/ai/stop').catch(() => {});
  }, [postServerAiAction]);

  const handleRefreshAi = useCallback(() => {
    void fetchQuotes(true);
    void postServerAiAction('/api/ai/refresh').catch(() => {});
  }, [fetchQuotes, postServerAiAction]);

  const handleChangeServerAiStrategy = useCallback(
    (next: AiStrategy) => {
      setAiStrategy(next);
      void postServerAiAction('/api/ai/strategy', { strategy: next }).catch(() => {});
    },
    [postServerAiAction]
  );

  const handleChangeMaxPositions = useCallback(
    (count: number) => {
      void postServerAiAction('/api/ai/strategy', { maxOpenPositions: count }).catch(() => {});
    },
    [postServerAiAction]
  );

  const handleServerAiBuyNow = useCallback(() => {
    void postServerAiAction('/api/ai/buy').catch(() => {});
  }, [postServerAiAction]);

  const handleServerManualBuy = useCallback(
    async (order: {
      symbol: string;
      amountEur?: number;
      shares?: number;
      stopLossEur?: number;
      target1Eur?: number;
      target2Eur?: number;
      notes?: string;
    }) => {
      await postServerAiAction('/api/ai/buy', { ...order, manual: true });
    },
    [postServerAiAction]
  );

  const handleServerAiClose = useCallback(
    async (positionId: string) => {
      await postServerAiAction('/api/ai/close', { positionId });
    },
    [postServerAiAction]
  );

  const handleCancelPendingOrder = useCallback(
    async (orderId: string) => {
      await postServerAiAction('/api/ai/cancel-order', { orderId });
    },
    [postServerAiAction]
  );

  const handleServerAiReset = useCallback(
    async (startingBalanceEur: number, resetHistory: boolean) => {
      await postServerAiAction('/api/ai/reset', { startingBalanceEur, resetHistory });
    },
    [postServerAiAction]
  );

  const executeAiBuy = useCallback(
    async (pick: AiPick) => {
      await postServerAiAction('/api/ai/buy', { symbol: pick.quote.symbol });
      return true;
    },
    [postServerAiAction]
  );

  if (!pinUnlocked) {
    return <PinGate onUnlocked={() => setPinUnlocked(true)} />;
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col">
      <TopNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        user={user}
        authLoading={!authReady}
        onSignIn={() => openAuth('signin')}
        onSignOut={handleSignOut}
        onLockApp={handleLockApp}
        openPositionsCount={serverAiState?.openPositions.length ?? 0}
        unreadAlertsCount={unreadAlertsCount}
        aiActive={aiEnabled}
        marketStatus={marketStatus ?? serverAiState?.marketStatus ?? null}
      />

      {syncError && (
        <div className="mx-auto mt-3 max-w-[1600px] w-full px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 rounded-md border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs text-zinc-200">
            <span>{syncError}</span>
            <button type="button" onClick={() => setSyncError(null)} aria-label="Dismiss message">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'scanner' && (
          <ScannerView
            quotes={quotes}
            quotesLoading={quotesLoading}
            lastUpdatedAt={lastUpdatedAt}
            maxPriceEur={maxPriceEur}
            marketStatus={marketStatus ?? serverAiState?.marketStatus ?? null}
            onMaxPriceEurChange={setMaxPriceEur}
            onRefreshQuotes={() => void fetchQuotes(false)}
            onSelectSymbol={handleSelectSymbol}
            watchlist={watchlist}
            onToggleWatch={(sym) => void handleToggleWatch(sym)}
          />
        )}

        {activeTab === 'chart' && (
          <CandleChartView
            symbol={selectedSymbol}
            liveQuote={quotesMap.get(selectedSymbol) ?? null}
            onBack={() => setActiveTab('scanner')}
            isWatched={watchlist.includes(selectedSymbol)}
            onToggleWatch={(sym) => void handleToggleWatch(sym)}
            onLogPosition={(input) =>
              handleServerManualBuy({
                symbol: input.symbol,
                shares: input.shares,
                stopLossEur: input.stopLossEur,
                target1Eur: input.target1Eur,
                target2Eur: input.target2Eur,
                notes: input.notes,
              })
            }
            onQuickAlert={handleCreateAlert}
            onSelectSymbol={handleSelectSymbol}
          />
        )}

        {activeTab === 'portfolio' && (
          <PortfolioView
            serverAiNode={
              <ServerAiPanel
                aiState={serverAiState}
                aiBusy={aiBusy}
                aiError={aiError}
                quotesMap={quotesMap}
                quotesCount={quotes.length}
                isSignedIn={Boolean(user)}
                userEmail={user?.email ?? null}
                marketStatus={marketStatus ?? serverAiState?.marketStatus ?? null}
                onStartAi={handleStartServerAi}
                onStopAi={handleStopServerAi}
                onRefreshAi={handleRefreshAi}
                onChangeStrategy={handleChangeServerAiStrategy}
                onChangeMaxPositions={handleChangeMaxPositions}
                onBuyTopPick={handleServerAiBuyNow}
                onManualBuy={handleServerManualBuy}
                onClosePosition={handleServerAiClose}
                onCancelOrder={handleCancelPendingOrder}
                onResetBalance={handleServerAiReset}
                onSelectSymbol={handleSelectSymbol}
                onDismissError={() => setAiError(null)}
              />
            }
            serverAiState={serverAiState}
            quotes={quotes}
            quotesMap={quotesMap}
            marketStatus={marketStatus ?? serverAiState?.marketStatus ?? null}
            isSignedIn={Boolean(user)}
            emailVerified={emailVerifiedState}
            aiStrategy={aiStrategy}
            aiBusy={aiBusy}
            topAiPicks={topAiPicks}
            onExecuteAiBuy={executeAiBuy}
            onManualBuySymbol={(q, amt) =>
              handleServerManualBuy({ symbol: q.symbol, amountEur: amt })
            }
            onCloseServerPosition={handleServerAiClose}
            onCancelOrder={handleCancelPendingOrder}
            onOpenAuth={openAuth}
            onResendVerification={resendVerificationEmail}
            onCheckVerification={handleCheckVerification}
            onSelectSymbol={handleSelectSymbol}
          />
        )}

        {activeTab === 'alerts' &&
          (user ? (
            <AlertsView
              alerts={alerts}
              events={events}
              quotesMap={quotesMap}
              notificationPermission={notificationPermission}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              onRequestNotificationPermission={() => void handleRequestNotifications()}
              onTestAlert={handleTestAlert}
              onCreateAlert={handleCreateAlert}
              onToggleAlert={handleToggleAlert}
              onResetAlert={handleResetAlert}
              onDeleteAlert={handleDeleteAlert}
              onClearEvents={() => setEvents([])}
              onSelectSymbol={handleSelectSymbol}
            />
          ) : (
            <div className="mx-auto max-w-[760px] px-4 py-16 sm:px-6">
              <div className="rounded-xl border border-zinc-800 bg-[#111113] p-8 text-center space-y-4">
                <h1 className="text-xl font-bold text-white">Sign in to manage alerts</h1>
                <p className="text-sm text-zinc-400">
                  Your price alerts are saved strictly to your personal account on the server.
                </p>
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => openAuth('signin')}
                    className="rounded-md bg-white px-5 py-2 text-sm font-semibold text-black hover:bg-zinc-200 transition-colors"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuth('signup')}
                    className="rounded-md border border-zinc-700 bg-zinc-900 px-5 py-2 text-sm font-semibold text-white hover:border-zinc-500 transition-colors"
                  >
                    Create account
                  </button>
                </div>
              </div>
            </div>
          ))}
      </main>

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
      />

      {aiBuyPopup && (() => {
        const targetPct =
          aiBuyPopup.entryPriceEur > 0
            ? ((aiBuyPopup.target1Eur - aiBuyPopup.entryPriceEur) / aiBuyPopup.entryPriceEur) * 100
            : 0;
        const stopPct =
          aiBuyPopup.entryPriceEur > 0
            ? ((aiBuyPopup.stopLossEur - aiBuyPopup.entryPriceEur) / aiBuyPopup.entryPriceEur) * 100
            : 0;
        const sizeEur = aiBuyPopup.shares * aiBuyPopup.entryPriceEur;
        return (
          <div
            role="status"
            aria-live="assertive"
            className={`fixed right-4 z-50 w-[calc(100%-2rem)] max-w-sm rounded-lg border border-emerald-500/60 bg-[#111113] p-4 shadow-2xl ${
              activeToast ? 'bottom-32' : 'bottom-4'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
                <Bot className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-400">
                      AI BUY
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectSymbol(aiBuyPopup.symbol);
                        setAiBuyPopup(null);
                      }}
                      className="font-mono text-sm font-bold text-white hover:underline truncate"
                    >
                      {aiBuyPopup.symbol}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiBuyPopup(null)}
                    aria-label="Dismiss AI buy popup"
                    className="text-zinc-500 hover:text-white shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded border border-zinc-800 bg-[#09090B] px-2.5 py-2 font-mono text-[11px]">
                  <div>
                    <span className="text-zinc-500 font-sans text-[10px] block">Entry</span>
                    <span className="text-white font-semibold">{formatEur(aiBuyPopup.entryPriceEur)}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-sans text-[10px] block">Size</span>
                    <span className="text-zinc-200">{formatEur(sizeEur)} ({aiBuyPopup.shares} sh)</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-sans text-[10px] block">Target</span>
                    <span className="text-emerald-400 font-semibold">
                      {formatEur(aiBuyPopup.target1Eur)} (+{targetPct.toFixed(1)}%)
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-sans text-[10px] block">Stop</span>
                    <span className="text-red-400">
                      {formatEur(aiBuyPopup.stopLossEur)} ({stopPct.toFixed(1)}%)
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                  <span>{aiBuyPopup.holdLabel || '5%+ · up to 2h'}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyPopupTrade(aiBuyPopup)}
                      className="inline-flex items-center gap-1 rounded bg-white px-2.5 py-1 text-[10px] font-semibold text-black hover:bg-zinc-200"
                    >
                      {aiBuyPopupCopied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{aiBuyPopupCopied ? 'Copied' : 'Copy Trade'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectSymbol(aiBuyPopup.symbol);
                        setAiBuyPopup(null);
                      }}
                      className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 hover:border-zinc-500"
                    >
                      Chart
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {activeToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 w-[calc(100%-2rem)] max-w-sm rounded-lg border border-zinc-500 bg-[#111113] p-4 shadow-xl"
        >
          <div className="flex items-start gap-3">
            <BellRing className="h-4 w-4 shrink-0 text-white mt-0.5" />
            <div className="flex-1 space-y-1">
              <button
                type="button"
                onClick={() => {
                  handleSelectSymbol(activeToast.symbol);
                  setActiveToast(null);
                }}
                className="font-mono text-sm font-semibold text-white hover:underline text-left"
              >
                {activeToast.symbol} · {formatEur(activeToast.priceEur)}
              </button>
              <p className="text-xs font-medium text-zinc-100">{activeToast.label}</p>
              <p className="text-[11px] text-zinc-400">{activeToast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveToast(null)}
              aria-label="Dismiss notification"
              className="text-zinc-500 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BaltTradingApp />
    </ErrorBoundary>
  );
}
