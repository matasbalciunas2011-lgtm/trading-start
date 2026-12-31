import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BellRing, X } from 'lucide-react';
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
  openDemoPosition,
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
import { AlertsView } from './components/AlertsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  apiFetch,
  setOnPinUnauthorized,
  setPinToken,
  withPinTokenQuery,
} from './lib/pinAuth';
import type {
  AlertCondition,
  AlertRuleRecord,
  AppTab,
  DemoAccountRecord,
  PositionRecord,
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

function BellwatchApp() {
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

  // Persistent app-wide AI Auto-Trading state (NEVER stops until user clicks Stop AI!)
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiStrategy, setAiStrategy] = useState<AiStrategy>('scalp5');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [aiLogs, setAiLogs] = useState<AiLogEntry[]>([]);
  const [lastAiCheckMs, setLastAiCheckMs] = useState<number | null>(null);
  const lastAiBuyMsRef = useRef(0);
  const aiTickBusyRef = useRef(false);
  const peakPricesRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    setOnPinUnauthorized(() => {
      setPinUnlocked(false);
      setAiEnabled(false);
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

  const prioritySymbols = useMemo(() => {
    const set = new Set<string>();
    set.add(selectedSymbol);
    for (const p of positions) if (p.status === 'open') set.add(p.symbol);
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
  }, [selectedSymbol, positions, alerts, watchlist, quotes]);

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

  // Full-market discovery refresh every 3 seconds (active tickers still stream live every 1s via SSE)
  useEffect(() => {
    if (!pinUnlocked) return;
    void fetchQuotes(quotesMapRef.current.size > 0);
    const id = window.setInterval(() => {
      void fetchQuotes(true);
    }, 3000);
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
          new Notification(`Bellwatch · ${event.symbol}`, {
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

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleLockApp = () => {
    setPinToken(null);
    setPinUnlocked(false);
    setAiEnabled(false);
    void fetch('/api/auth/pin-logout', { method: 'POST' });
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
      if (refreshed.emailVerified && demoInitAttemptedRef.current !== refreshed.uid) {
        demoInitAttemptedRef.current = refreshed.uid;
        await initializeDemoAccount(refreshed.uid, 100).catch(() => {});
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

  const openPositions = useMemo(() => positions.filter((p) => p.status === 'open'), [positions]);
  const accountReturnPct = useMemo(() => {
    const start = demoAccount?.startingBalanceEur ?? 100;
    const cash = demoAccount?.cashBalanceEur ?? start;
    let openVal = 0;
    for (const p of openPositions) {
      const live = quotesMap.get(p.symbol)?.priceEur ?? p.entryPriceEur;
      openVal += p.shares * live;
    }
    return start > 0 ? ((cash + openVal - start) / start) * 100 : 0;
  }, [demoAccount, openPositions, quotesMap]);
  const aiStrategyCfg = AI_STRATEGY_CONFIG[aiStrategy];
  const topAiPicks = useMemo(
    () => rankTopAiPicks(quotes, aiStrategy, 20, 6, accountReturnPct),
    [quotes, aiStrategy, accountReturnPct]
  );

  const pushAiLog = useCallback((entry: Omit<AiLogEntry, 'id' | 'timeMs'>) => {
    setAiLogs((prev) =>
      [
        {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timeMs: Date.now(),
          ...entry,
        },
        ...prev,
      ].slice(0, 20)
    );
  }, []);

  const executeAiBuy = useCallback(
    async (pick: AiPick, isManualTrigger = false) => {
      if (!user) {
        openAuth('signin');
        return false;
      }
      if (!emailVerifiedState) {
        setAiStatusMsg('Verify your email first before AI can save demo trades.');
        return false;
      }
      const cash = demoAccount?.cashBalanceEur ?? 100;
      const openAiCount = openPositions.filter(isAiPosition).length;
      if (openPositions.some((p) => p.symbol === pick.quote.symbol)) {
        if (isManualTrigger) setAiStatusMsg(`You already hold ${pick.quote.symbol}.`);
        return false;
      }
      if (!isManualTrigger && openAiCount >= aiStrategyCfg.maxOpenPositions) {
        return false;
      }
      const targetEur = Math.min(cash, Math.max(5, Math.round(cash * pick.allocationPct * 100) / 100));
      if (cash < 2) {
        if (isManualTrigger) setAiStatusMsg('Not enough free cash left. Sell a trade or add demo balance.');
        return false;
      }
      const amountEur = Math.min(cash, targetEur);
      const entryPriceEur = pick.quote.priceEur;
      const shares = Math.round((amountEur / entryPriceEur) * 10000) / 10000;
      if (shares <= 0 || shares * entryPriceEur > cash + 0.01) return false;

      const reasonSummary = pick.reasons.join(' · ');
      const note = `AI: ${aiStrategyCfg.label} (${pick.score}/100) · ${reasonSummary}`.slice(0, 290);
      await openDemoPosition(user.uid, {
        symbol: pick.quote.symbol,
        name: pick.quote.name,
        shares,
        entryPriceEur,
        stopLossEur: pick.stopLossEur,
        target1Eur: pick.target1Eur,
        target2Eur: pick.target2Eur,
        notes: note,
      });
      lastAiBuyMsRef.current = Date.now();
      pushAiLog({
        action: 'BUY',
        symbol: pick.quote.symbol,
        priceEur: entryPriceEur,
        amountEur: Math.round(shares * entryPriceEur * 100) / 100,
        reason: `${pick.score}/100 · ${reasonSummary}`,
      });
      setAiStatusMsg(
        `Bought ${formatEur(shares * entryPriceEur)} of ${pick.quote.symbol} at ${formatEur(entryPriceEur)}`
      );
      return true;
    },
    [user, emailVerifiedState, demoAccount, openPositions, aiStrategyCfg, openAuth, pushAiLog]
  );

  const handleRunAiPickNow = useCallback(async () => {
    setAiStatusMsg(null);
    const held = new Set(openPositions.map((p) => p.symbol));
    const candidate = topAiPicks.find(
      (p) => !held.has(p.quote.symbol) && p.side !== 'AVOID'
    );
    if (!candidate) {
      setAiStatusMsg('No fresh non-bearish stock available right now (or all top picks are already open).');
      return;
    }
    setAiBusy(true);
    try {
      await executeAiBuy(candidate, true);
    } catch (err) {
      setAiStatusMsg(err instanceof Error ? err.message : 'AI buy failed.');
    } finally {
      setAiBusy(false);
    }
  }, [openPositions, topAiPicks, executeAiBuy]);

  const handleToggleAi = useCallback(() => {
    if (!user) {
      openAuth('signin');
      return;
    }
    setAiStatusMsg(null);
    setAiEnabled((v) => !v);
  }, [user, openAuth]);

  const openPositionsRef = useRef(openPositions);
  const topAiPicksRef = useRef(topAiPicks);
  const accountReturnPctRef = useRef(accountReturnPct);
  const executeAiBuyRef = useRef(executeAiBuy);
  const pushAiLogRef = useRef(pushAiLog);
  openPositionsRef.current = openPositions;
  topAiPicksRef.current = topAiPicks;
  accountReturnPctRef.current = accountReturnPct;
  executeAiBuyRef.current = executeAiBuy;
  pushAiLogRef.current = pushAiLog;

  // Continuous 1-second AI Trading loop — NEVER stops until the user clicks Stop AI!
  useEffect(() => {
    if (!pinUnlocked || !aiEnabled || !user || !emailVerifiedState) return;

    const runCycle = async () => {
      if (aiTickBusyRef.current) return;
      if (quotesMapRef.current.size === 0) return;
      aiTickBusyRef.current = true;
      setLastAiCheckMs(Date.now());
      try {
        const liveOpen = openPositionsRef.current;
        const liveReturn = accountReturnPctRef.current;
        // 1) Check all open AI trades for take-profit, breakeven shield, profit ratchet, stop-loss, or bearish/dilution news exit
        const exitDecision = evaluateAiExit(
          liveOpen,
          quotesMapRef.current,
          peakPricesRef.current,
          aiStrategy,
          liveReturn
        );
        if (exitDecision) {
          const pnlEur =
            Math.round(
              exitDecision.position.shares *
                (exitDecision.exitPriceEur - exitDecision.position.entryPriceEur) *
                100
            ) / 100;
          await closeDemoPosition(
            user.uid,
            exitDecision.position.id,
            exitDecision.exitPriceEur,
            exitDecision.position.notes
          );
          peakPricesRef.current.delete(exitDecision.position.id);
          pushAiLogRef.current({
            action: 'SELL',
            symbol: exitDecision.position.symbol,
            priceEur: exitDecision.exitPriceEur,
            pnlEur,
            reason: exitDecision.reason,
          });
          setAiStatusMsg(
            `Sold ${exitDecision.position.symbol} at ${formatEur(exitDecision.exitPriceEur)} (${formatSignedEur(pnlEur)})`
          );
          return;
        }

        // 2) Keep buying top qualifying stocks up to strategy maxOpenPositions (no trade-count limit!)
        if (Date.now() - lastAiBuyMsRef.current < aiStrategyCfg.buyCooldownMs) return;
        const openAiCount = liveOpen.filter(isAiPosition).length;
        if (openAiCount >= aiStrategyCfg.maxOpenPositions) return;

        const held = new Set(liveOpen.map((p) => p.symbol));
        const pick = topAiPicksRef.current.find((p) => !held.has(p.quote.symbol) && p.side === 'BUY');
        if (pick) {
          await executeAiBuyRef.current(pick, false);
        }
      } catch (err) {
        setAiStatusMsg(err instanceof Error ? err.message : 'AI check retrying...');
      } finally {
        aiTickBusyRef.current = false;
      }
    };

    void runCycle();
    const id = window.setInterval(() => {
      void runCycle();
    }, aiStrategyCfg.cycleIntervalMs);
    return () => window.clearInterval(id);
  }, [
    pinUnlocked,
    aiEnabled,
    aiStrategy,
    user,
    emailVerifiedState,
    aiStrategyCfg.maxOpenPositions,
    aiStrategyCfg.buyCooldownMs,
    aiStrategyCfg.cycleIntervalMs,
  ]);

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
        openPositionsCount={openPositions.length}
        unreadAlertsCount={unreadAlertsCount}
        aiActive={aiEnabled}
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
            onLogPosition={handleCreatePosition}
            onQuickAlert={handleCreateAlert}
            onSelectSymbol={handleSelectSymbol}
          />
        )}

        {activeTab === 'portfolio' && (
          <PortfolioView
            demoAccount={demoAccount}
            positions={positions}
            quotes={quotes}
            quotesMap={quotesMap}
            isSignedIn={Boolean(user)}
            emailVerified={emailVerifiedState}
            aiEnabled={aiEnabled}
            aiStrategy={aiStrategy}
            aiBusy={aiBusy}
            aiStatusMsg={aiStatusMsg}
            aiLogs={aiLogs}
            lastAiCheckMs={lastAiCheckMs}
            topAiPicks={topAiPicks}
            onToggleAi={handleToggleAi}
            onChangeAiStrategy={setAiStrategy}
            onRunAiPickNow={() => void handleRunAiPickNow()}
            onExecuteAiBuy={(pick) => executeAiBuy(pick, true)}
            onOpenAuth={openAuth}
            onResendVerification={resendVerificationEmail}
            onCheckVerification={handleCheckVerification}
            onSetBalance={handleSetBalance}
            onSelectSymbol={handleSelectSymbol}
            onCreatePosition={handleCreatePosition}
            onClosePosition={handleClosePosition}
            onDeletePosition={handleDeletePosition}
            onUpdateLevels={handleUpdatePositionLevels}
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
      <BellwatchApp />
    </ErrorBoundary>
  );
}
