import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AlertCondition,
  AlertRuleRecord,
  DemoAccountRecord,
  PendingAiOrder,
  PositionRecord,
  ServerAiLogEntry,
  ServerAiPosition,
  ServerAiState,
} from '../types';

const SYMBOL_REGEX = /^[A-Z0-9.\-]{1,16}$/;
export const DEFAULT_DEMO_BALANCE_EUR = 100;

function sanitizeSymbol(symbol: string): string {
  const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 16);
  if (!SYMBOL_REGEX.test(clean)) {
    throw new Error(`Invalid ticker symbol: ${symbol}`);
  }
  return clean;
}

function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.slice(0, 64);
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function subscribeDemoAccount(
  uid: string,
  onData: (account: DemoAccountRecord | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/account/profile`;
  return onSnapshot(
    doc(db, `users/${uid}/account`, 'profile'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        ownerId: String(data.ownerId ?? uid),
        startingBalanceEur: Number(data.startingBalanceEur ?? DEFAULT_DEMO_BALANCE_EUR),
        cashBalanceEur: Number(data.cashBalanceEur ?? DEFAULT_DEMO_BALANCE_EUR),
        realizedPnlEur: Number(data.realizedPnlEur ?? 0),
        tradesCount: Number(data.tradesCount ?? 0),
        winsCount: Number(data.winsCount ?? 0),
        lossesCount: Number(data.lossesCount ?? 0),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function initializeDemoAccount(
  uid: string,
  startingBalanceEur = DEFAULT_DEMO_BALANCE_EUR
): Promise<void> {
  const path = `users/${uid}/account/profile`;
  const accountRef = doc(db, `users/${uid}/account`, 'profile');
  const cleanBalance = Math.max(1, Math.min(10_000_000, roundMoney(Number(startingBalanceEur))));
  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(accountRef);
      if (existing.exists()) {
        // Never overwrite a returning user's existing demo account
        return;
      }
      tx.set(accountRef, {
        ownerId: uid,
        startingBalanceEur: cleanBalance,
        cashBalanceEur: cleanBalance,
        realizedPnlEur: 0,
        tradesCount: 0,
        winsCount: 0,
        lossesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function setDemoBalance(
  uid: string,
  newBalanceEur: number,
  resetHistory: boolean
): Promise<void> {
  const cleanBalance = Math.max(1, Math.min(10_000_000, roundMoney(Number(newBalanceEur))));
  const accountRef = doc(db, `users/${uid}/account`, 'profile');
  const path = `users/${uid}/account/profile`;

  try {
    if (resetHistory) {
      const posSnap = await getDocs(
        query(collection(db, `users/${uid}/positions`), where('ownerId', '==', uid), limit(100))
      );
      const batch = writeBatch(db);
      for (const d of posSnap.docs) batch.delete(d.ref);
      batch.set(
        accountRef,
        {
          ownerId: uid,
          startingBalanceEur: cleanBalance,
          cashBalanceEur: cleanBalance,
          realizedPnlEur: 0,
          tradesCount: 0,
          winsCount: 0,
          lossesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
      await batch.commit();
      return;
    }

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(accountRef);
      if (!snap.exists()) {
        tx.set(accountRef, {
          ownerId: uid,
          startingBalanceEur: cleanBalance,
          cashBalanceEur: cleanBalance,
          realizedPnlEur: 0,
          tradesCount: 0,
          winsCount: 0,
          lossesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }
      const data = snap.data();
      const prevStart = Number(data.startingBalanceEur ?? cleanBalance);
      const prevCash = Number(data.cashBalanceEur ?? cleanBalance);
      const delta = cleanBalance - prevStart;
      const nextCash = Math.max(0, Math.min(10_000_000, roundMoney(prevCash + delta)));
      tx.update(accountRef, {
        startingBalanceEur: cleanBalance,
        cashBalanceEur: nextCash,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePositions(
  uid: string,
  onData: (positions: PositionRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/positions`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: PositionRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          symbol: String(data.symbol ?? ''),
          name: String(data.name ?? ''),
          status: data.status === 'closed' ? 'closed' : 'open',
          shares: Number(data.shares ?? 0),
          entryPriceEur: Number(data.entryPriceEur ?? 0),
          stopLossEur: Number(data.stopLossEur ?? 0),
          target1Eur: Number(data.target1Eur ?? 0),
          target2Eur: Number(data.target2Eur ?? 0),
          exitPriceEur: data.exitPriceEur !== undefined ? Number(data.exitPriceEur) : undefined,
          realizedPnlEur: data.realizedPnlEur !== undefined ? Number(data.realizedPnlEur) : undefined,
          notes: typeof data.notes === 'string' ? data.notes : undefined,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
          closedAtMs: data.closedAt ? toMillis(data.closedAt) : undefined,
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function openDemoPosition(
  uid: string,
  input: {
    symbol: string;
    name: string;
    shares: number;
    entryPriceEur: number;
    stopLossEur: number;
    target1Eur: number;
    target2Eur: number;
    notes?: string;
  }
): Promise<string> {
  const id = generateDocId('pos');
  const posRef = doc(db, `users/${uid}/positions`, id);
  const accountRef = doc(db, `users/${uid}/account`, 'profile');
  const path = `users/${uid}/positions/${id}`;
  const symbol = sanitizeSymbol(input.symbol);
  const shares = Math.max(0.0001, Math.min(1_000_000, Number(input.shares)));
  const entryPriceEur = Math.max(0.0001, Math.min(10_000, Number(input.entryPriceEur)));
  const costEur = roundMoney(shares * entryPriceEur);
  const notes = input.notes?.trim().slice(0, 300);

  try {
    await runTransaction(db, async (tx) => {
      const acctSnap = await tx.get(accountRef);
      let cashBalanceEur = DEFAULT_DEMO_BALANCE_EUR;
      let acctExists = false;

      if (acctSnap.exists()) {
        acctExists = true;
        cashBalanceEur = Number(acctSnap.data().cashBalanceEur ?? 0);
      }

      if (costEur > cashBalanceEur + 0.01) {
        throw new Error(
          `Not enough demo cash. Need €${costEur.toFixed(2)} but available balance is €${cashBalanceEur.toFixed(2)}.`
        );
      }

      const nextCash = Math.max(0, roundMoney(cashBalanceEur - costEur));
      if (!acctExists) {
        tx.set(accountRef, {
          ownerId: uid,
          startingBalanceEur: DEFAULT_DEMO_BALANCE_EUR,
          cashBalanceEur: nextCash,
          realizedPnlEur: 0,
          tradesCount: 0,
          winsCount: 0,
          lossesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(accountRef, {
          cashBalanceEur: nextCash,
          updatedAt: serverTimestamp(),
        });
      }

      const payload: Record<string, unknown> = {
        ownerId: uid,
        symbol,
        name: input.name.trim().slice(0, 80) || symbol,
        status: 'open',
        shares,
        entryPriceEur,
        stopLossEur: Math.max(0.0001, Math.min(10_000, Number(input.stopLossEur))),
        target1Eur: Math.max(0.0001, Math.min(10_000, Number(input.target1Eur))),
        target2Eur: Math.max(0.0001, Math.min(10_000, Number(input.target2Eur))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (notes) payload.notes = notes;
      tx.set(posRef, payload);
    });
    return id;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Not enough demo cash.')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePositionLevels(
  uid: string,
  positionId: string,
  updates: {
    shares: number;
    stopLossEur: number;
    target1Eur: number;
    target2Eur: number;
    notes?: string;
  }
): Promise<void> {
  const path = `users/${uid}/positions/${positionId}`;
  const payload: Record<string, unknown> = {
    shares: Math.max(0.0001, Math.min(1_000_000, Number(updates.shares))),
    stopLossEur: Math.max(0.0001, Math.min(10_000, Number(updates.stopLossEur))),
    target1Eur: Math.max(0.0001, Math.min(10_000, Number(updates.target1Eur))),
    target2Eur: Math.max(0.0001, Math.min(10_000, Number(updates.target2Eur))),
    updatedAt: serverTimestamp(),
  };
  if (updates.notes !== undefined) {
    payload.notes = updates.notes.trim().slice(0, 300);
  }
  try {
    await updateDoc(doc(db, `users/${uid}/positions`, positionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeDemoPosition(
  uid: string,
  positionId: string,
  exitPriceEur: number,
  notes?: string
): Promise<void> {
  const posRef = doc(db, `users/${uid}/positions`, positionId);
  const accountRef = doc(db, `users/${uid}/account`, 'profile');
  const path = `users/${uid}/positions/${positionId}`;
  const cleanExit = Math.max(0.0001, Math.min(10_000, Number(exitPriceEur)));

  try {
    await runTransaction(db, async (tx) => {
      const posSnap = await tx.get(posRef);
      if (!posSnap.exists()) throw new Error('Trade not found.');
      const posData = posSnap.data();
      if (posData.status !== 'open') return;

      const shares = Number(posData.shares ?? 0);
      const entry = Number(posData.entryPriceEur ?? 0);
      const proceeds = roundMoney(shares * cleanExit);
      const pnl = roundMoney(shares * (cleanExit - entry));

      const acctSnap = await tx.get(accountRef);
      if (acctSnap.exists()) {
        const acct = acctSnap.data();
        const prevCash = Number(acct.cashBalanceEur ?? 0);
        const prevRealized = Number(acct.realizedPnlEur ?? 0);
        const prevTrades = Number(acct.tradesCount ?? 0);
        const prevWins = Number(acct.winsCount ?? 0);
        const prevLosses = Number(acct.lossesCount ?? 0);

        tx.update(accountRef, {
          cashBalanceEur: Math.min(10_000_000, roundMoney(prevCash + proceeds)),
          realizedPnlEur: Math.max(-10_000_000, Math.min(10_000_000, roundMoney(prevRealized + pnl))),
          tradesCount: prevTrades + 1,
          winsCount: pnl > 0 ? prevWins + 1 : prevWins,
          lossesCount: pnl < 0 ? prevLosses + 1 : prevLosses,
          updatedAt: serverTimestamp(),
        });
      }

      const payload: Record<string, unknown> = {
        status: 'closed',
        exitPriceEur: cleanExit,
        realizedPnlEur: Math.max(-1_000_000, Math.min(1_000_000, pnl)),
        closedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (notes !== undefined) {
        payload.notes = notes.trim().slice(0, 300);
      }
      tx.update(posRef, payload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDemoPosition(uid: string, positionId: string): Promise<void> {
  const posRef = doc(db, `users/${uid}/positions`, positionId);
  const accountRef = doc(db, `users/${uid}/account`, 'profile');
  const path = `users/${uid}/positions/${positionId}`;
  try {
    await runTransaction(db, async (tx) => {
      const posSnap = await tx.get(posRef);
      if (!posSnap.exists()) return;
      const data = posSnap.data();
      if (data.status === 'open') {
        const acctSnap = await tx.get(accountRef);
        if (acctSnap.exists()) {
          const refund = roundMoney(Number(data.shares ?? 0) * Number(data.entryPriceEur ?? 0));
          const prevCash = Number(acctSnap.data().cashBalanceEur ?? 0);
          tx.update(accountRef, {
            cashBalanceEur: Math.min(10_000_000, roundMoney(prevCash + refund)),
            updatedAt: serverTimestamp(),
          });
        }
      }
      tx.delete(posRef);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAlerts(
  uid: string,
  onData: (alerts: AlertRuleRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/alerts`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: AlertRuleRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          symbol: String(data.symbol ?? ''),
          condition: (data.condition ?? 'price_above') as AlertCondition,
          threshold: Number(data.threshold ?? 0),
          label: String(data.label ?? ''),
          active: Boolean(data.active),
          triggered: Boolean(data.triggered),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function createAlertRule(
  uid: string,
  input: {
    symbol: string;
    condition: AlertCondition;
    threshold: number;
    label: string;
  }
): Promise<string> {
  const id = generateDocId('alr');
  const path = `users/${uid}/alerts/${id}`;
  const symbol = sanitizeSymbol(input.symbol);
  try {
    await setDoc(doc(db, `users/${uid}/alerts`, id), {
      ownerId: uid,
      symbol,
      condition: input.condition,
      threshold: Math.max(-1000, Math.min(10_000, Number(input.threshold))),
      label: input.label.trim().slice(0, 120) || `${symbol} alert`,
      active: true,
      triggered: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAlertRule(
  uid: string,
  alertId: string,
  updates: Partial<{
    active: boolean;
    triggered: boolean;
    condition: AlertCondition;
    threshold: number;
    label: string;
  }>
): Promise<void> {
  const path = `users/${uid}/alerts/${alertId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.active !== undefined) payload.active = updates.active;
  if (updates.triggered !== undefined) payload.triggered = updates.triggered;
  if (updates.condition !== undefined) payload.condition = updates.condition;
  if (updates.threshold !== undefined) payload.threshold = Number(updates.threshold);
  if (updates.label !== undefined) payload.label = updates.label.trim().slice(0, 120);
  try {
    await updateDoc(doc(db, `users/${uid}/alerts`, alertId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAlertRule(uid: string, alertId: string): Promise<void> {
  const path = `users/${uid}/alerts/${alertId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/alerts`, alertId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeWatchlist(
  uid: string,
  onData: (symbols: string[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/watchlist`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => String(d.data().symbol ?? d.id)));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function toggleWatchSymbol(uid: string, symbol: string, pinned: boolean): Promise<void> {
  const clean = sanitizeSymbol(symbol);
  const path = `users/${uid}/watchlist/${clean}`;
  try {
    if (pinned) {
      await setDoc(doc(db, `users/${uid}/watchlist`, clean), {
        ownerId: uid,
        symbol: clean,
        addedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(doc(db, `users/${uid}/watchlist`, clean));
    }
  } catch (error) {
    handleFirestoreError(error, pinned ? OperationType.CREATE : OperationType.DELETE, path);
  }
}

function cleanAiPositionForFirestore(p: ServerAiPosition): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: String(p.id).slice(0, 64),
    symbol: String(p.symbol).toUpperCase().slice(0, 16),
    name: String(p.name || p.symbol).slice(0, 80),
    status: p.status === 'closed' ? 'closed' : 'open',
    shares: Number(p.shares) || 0,
    entryPriceEur: Number(p.entryPriceEur) || 0,
    stopLossEur: Number(p.stopLossEur) || 0,
    target1Eur: Number(p.target1Eur) || 0,
    target2Eur: Number(p.target2Eur) || 0,
    peakPriceEur: Number(p.peakPriceEur) || Number(p.entryPriceEur) || 0,
    holdHorizon: p.holdHorizon === 'HOLD_1H' ? 'HOLD_1H' : 'SCALP',
    holdLabel: String(p.holdLabel || '').slice(0, 40),
    notes: String(p.notes || '').slice(0, 300),
    createdAtMs: Number(p.createdAtMs) || Date.now(),
    updatedAtMs: Number(p.updatedAtMs) || Date.now(),
  };
  if (p.exitPriceEur !== undefined && Number.isFinite(Number(p.exitPriceEur))) {
    out.exitPriceEur = Number(p.exitPriceEur);
  }
  if (p.realizedPnlEur !== undefined && Number.isFinite(Number(p.realizedPnlEur))) {
    out.realizedPnlEur = Number(p.realizedPnlEur);
  }
  if (p.closedAtMs !== undefined && Number.isFinite(Number(p.closedAtMs))) {
    out.closedAtMs = Number(p.closedAtMs);
  }
  return out;
}

function cleanAiLogForFirestore(l: ServerAiLogEntry): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: String(l.id).slice(0, 64),
    timeMs: Number(l.timeMs) || Date.now(),
    action: l.action === 'BUY' || l.action === 'SELL' ? l.action : 'INFO',
    symbol: String(l.symbol || 'AI').toUpperCase().slice(0, 16),
    priceEur: Number(l.priceEur) || 0,
    reason: String(l.reason || '').slice(0, 240),
  };
  if (l.amountEur !== undefined && Number.isFinite(Number(l.amountEur))) {
    out.amountEur = Number(l.amountEur);
  }
  if (l.pnlEur !== undefined && Number.isFinite(Number(l.pnlEur))) {
    out.pnlEur = Number(l.pnlEur);
  }
  return out;
}

function cleanPendingOrderForFirestore(o: PendingAiOrder): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: String(o.id).slice(0, 64),
    symbol: String(o.symbol || '').toUpperCase().slice(0, 16),
    name: String(o.name || o.symbol || '').slice(0, 80),
    mode: o.mode === 'MANUAL' ? 'MANUAL' : 'AI',
    reservedEur: Math.max(0.01, Math.min(10_000_000, roundMoney(Number(o.reservedEur) || 0))),
    estimatedPriceEur: Math.max(0.0001, Math.min(10_000, Number(o.estimatedPriceEur) || 0.01)),
    createdAtMs: Number(o.createdAtMs) || Date.now(),
  };
  if (o.stopLossEur !== undefined && Number.isFinite(Number(o.stopLossEur)) && Number(o.stopLossEur) > 0) {
    out.stopLossEur = Number(o.stopLossEur);
  }
  if (o.target1Eur !== undefined && Number.isFinite(Number(o.target1Eur)) && Number(o.target1Eur) > 0) {
    out.target1Eur = Number(o.target1Eur);
  }
  if (o.target2Eur !== undefined && Number.isFinite(Number(o.target2Eur)) && Number(o.target2Eur) > 0) {
    out.target2Eur = Number(o.target2Eur);
  }
  if (typeof o.notes === 'string' && o.notes.length > 0) {
    out.notes = o.notes.slice(0, 200);
  }
  return out;
}

export async function loadAiStateFromFirestore(
  uid: string
): Promise<{ ok: boolean; state: Partial<ServerAiState> | null }> {
  const path = `users/${uid}/ai_state/main`;
  try {
    const snap = await getDoc(doc(db, `users/${uid}/ai_state`, 'main'));
    if (!snap.exists()) return { ok: true, state: null };
    const data = snap.data();
    return {
      ok: true,
      state: {
        enabled: Boolean(data.enabled),
        strategy:
          data.strategy === 'conservative' || data.strategy === 'balanced' || data.strategy === 'aggressive'
            ? data.strategy
            : 'scalp5',
        maxOpenPositions:
          typeof data.maxOpenPositions === 'number' && Number.isFinite(data.maxOpenPositions)
            ? Math.max(1, Math.min(10, Math.round(data.maxOpenPositions)))
            : 10,
        startingBalanceEur: Number(data.startingBalanceEur ?? 100),
        cashBalanceEur: Number(data.cashBalanceEur ?? 100),
        realizedPnlEur: Number(data.realizedPnlEur ?? 0),
        tradesCount: Number(data.tradesCount ?? 0),
        winsCount: Number(data.winsCount ?? 0),
        lossesCount: Number(data.lossesCount ?? 0),
        startedAtMs: typeof data.startedAtMs === 'number' ? data.startedAtMs : null,
        stoppedAtMs: typeof data.stoppedAtMs === 'number' ? data.stoppedAtMs : null,
        lastTickAtMs: typeof data.lastTickAtMs === 'number' ? data.lastTickAtMs : null,
        totalTicks: Number(data.totalTicks ?? 0),
        stateUpdatedAtMs: Number(data.stateUpdatedAtMs ?? 0),
        lastStatusMsg: typeof data.lastStatusMsg === 'string' ? data.lastStatusMsg : null,
        openPositions: Array.isArray(data.openPositions) ? (data.openPositions as ServerAiPosition[]) : [],
        closedPositions: Array.isArray(data.closedPositions) ? (data.closedPositions as ServerAiPosition[]) : [],
        pendingOrders: Array.isArray(data.pendingOrders) ? (data.pendingOrders as PendingAiOrder[]) : [],
        logs: Array.isArray(data.logs) ? (data.logs as ServerAiLogEntry[]) : [],
      },
    };
  } catch (error) {
    console.warn(`Could not load AI state from ${path}:`, error);
    return { ok: false, state: null };
  }
}

export async function saveAiStateToFirestore(uid: string, state: ServerAiState): Promise<void> {
  const path = `users/${uid}/ai_state/main`;
  const ref = doc(db, `users/${uid}/ai_state`, 'main');
  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      const base: Record<string, unknown> = {
        ownerId: uid,
        enabled: Boolean(state.enabled),
        strategy: state.strategy,
        maxOpenPositions: Math.max(1, Math.min(10, Math.round(Number(state.maxOpenPositions) || 10))),
        startingBalanceEur: Math.max(1, Math.min(10_000_000, roundMoney(Number(state.startingBalanceEur) || 100))),
        cashBalanceEur: Math.max(0, Math.min(10_000_000, roundMoney(Number(state.cashBalanceEur) || 0))),
        realizedPnlEur: Math.max(-10_000_000, Math.min(10_000_000, roundMoney(Number(state.realizedPnlEur) || 0))),
        tradesCount: Math.max(0, Math.min(1_000_000, Math.floor(Number(state.tradesCount) || 0))),
        winsCount: Math.max(0, Math.min(1_000_000, Math.floor(Number(state.winsCount) || 0))),
        lossesCount: Math.max(0, Math.min(1_000_000, Math.floor(Number(state.lossesCount) || 0))),
        totalTicks: Math.max(0, Math.min(100_000_000, Math.floor(Number(state.totalTicks) || 0))),
        stateUpdatedAtMs: Math.max(0, Number(state.stateUpdatedAtMs) || Date.now()),
        openPositions: (state.openPositions ?? []).slice(0, 20).map(cleanAiPositionForFirestore),
        closedPositions: (state.closedPositions ?? []).slice(0, 50).map(cleanAiPositionForFirestore),
        pendingOrders: (state.pendingOrders ?? []).slice(0, 20).map(cleanPendingOrderForFirestore),
        logs: (state.logs ?? []).slice(0, 30).map(cleanAiLogForFirestore),
        updatedAt: serverTimestamp(),
      };
      if (typeof state.startedAtMs === 'number' && Number.isFinite(state.startedAtMs)) {
        base.startedAtMs = Math.max(0, state.startedAtMs);
      }
      if (typeof state.stoppedAtMs === 'number' && Number.isFinite(state.stoppedAtMs)) {
        base.stoppedAtMs = Math.max(0, state.stoppedAtMs);
      }
      if (typeof state.lastTickAtMs === 'number' && Number.isFinite(state.lastTickAtMs)) {
        base.lastTickAtMs = Math.max(0, state.lastTickAtMs);
      }
      if (typeof state.lastStatusMsg === 'string' && state.lastStatusMsg.length > 0) {
        base.lastStatusMsg = state.lastStatusMsg.slice(0, 300);
      }

      if (existing.exists()) {
        const createdAt = existing.data().createdAt ?? serverTimestamp();
        tx.update(ref, {
          ...base,
          createdAt,
        });
      } else {
        tx.set(ref, {
          ...base,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
