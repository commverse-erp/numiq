import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AnomalyStatus,
  B2bRecord,
  DataQualitySummary,
  GstLedgerBalances,
  MonthDataset,
  RawSourceRecord,
  RecordKind,
  SalesRecord,
  SavedView,
  UserSettings,
} from '../types/sales';
import { safeSlug } from './format';

const CHUNK_SIZE = 180; // Safely under 1MB Firestore document limit and <= 250 rules cap

export const DEFAULT_SETTINGS: UserSettings = {
  companyName: 'NUMERIQ',
  gstin: '',
  businessState: '',
  businessStateCode: '',
  defaultFy: 'FY 2025-26',
  autoCalculateTcs: true,
  tcsRate: 0.5,
  defaultSalesType: 'E-commerce B2C',
  defaultEco: 'Meesho',
  activeChannels: ['Direct B2B', 'Direct B2C', 'E-commerce B2C'],
  activeEcos: ['Meesho', 'Amazon', 'Flipkart', 'Direct'],
  trackedGstRates: [0, 5, 12, 18, 28],
  onboardingCompleted: false,
  defaultTaxMode: 'exclusive',
  logoDataUrl: '',
  currency: 'INR',
  hiddenKpis: [],
  sectionOrder: ['kpis', 'trends', 'health', 'insights'],
  chartTypes: { mainTrend: 'bar', returnsTrend: 'line' },
};

export const DEFAULT_GST_LEDGER_BALANCES: GstLedgerBalances = {
  openingCreditIgst: 0,
  openingCreditCgst: 0,
  openingCreditSgst: 0,
  cashLedgerIgst: 0,
  cashLedgerCgst: 0,
  cashLedgerSgst: 0,
  openingTcsBalance: 0,
  useAutoTcsForCash: true,
};

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

// Sanitize objects before sending to Firestore (strip undefined values)
function cleanForFirestore<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export async function loadUserSettings(uid: string): Promise<UserSettings> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return DEFAULT_SETTINGS;
    const d = snap.data();
    return {
      companyName:
        typeof d.companyName === 'string' && d.companyName.trim().toUpperCase() !== 'NUMIQ'
          ? d.companyName
          : DEFAULT_SETTINGS.companyName,
      gstin: typeof d.gstin === 'string' ? d.gstin : '',
      businessState: typeof d.businessState === 'string' ? d.businessState : '',
      businessStateCode: typeof d.businessStateCode === 'string' ? d.businessStateCode : '',
      defaultFy: typeof d.defaultFy === 'string' ? d.defaultFy : DEFAULT_SETTINGS.defaultFy,
      autoCalculateTcs: typeof d.autoCalculateTcs === 'boolean' ? d.autoCalculateTcs : true,
      tcsRate: typeof d.tcsRate === 'number' && Number.isFinite(d.tcsRate) ? Math.max(0, Math.min(28, d.tcsRate)) : 0.5,
      defaultSalesType: typeof d.defaultSalesType === 'string' ? d.defaultSalesType : DEFAULT_SETTINGS.defaultSalesType,
      defaultEco: typeof d.defaultEco === 'string' ? d.defaultEco : DEFAULT_SETTINGS.defaultEco,
      activeChannels: Array.isArray(d.activeChannels) ? d.activeChannels.map(String) : DEFAULT_SETTINGS.activeChannels,
      activeEcos: Array.isArray(d.activeEcos) ? d.activeEcos.map(String) : DEFAULT_SETTINGS.activeEcos,
      trackedGstRates: Array.isArray(d.trackedGstRates)
        ? d.trackedGstRates.map(Number).filter((n) => Number.isFinite(n))
        : DEFAULT_SETTINGS.trackedGstRates,
      onboardingCompleted: typeof d.onboardingCompleted === 'boolean'
        ? d.onboardingCompleted
        : Boolean(d.companyName && !/^(numiq|numeriq)$/i.test(String(d.companyName).trim())),
      defaultTaxMode: d.defaultTaxMode === 'inclusive' ? 'inclusive' : 'exclusive',
      logoDataUrl: typeof d.logoDataUrl === 'string' ? d.logoDataUrl : '',
      currency: 'INR',
      hiddenKpis: Array.isArray(d.hiddenKpis) ? d.hiddenKpis : [],
      sectionOrder: Array.isArray(d.sectionOrder) ? d.sectionOrder : DEFAULT_SETTINGS.sectionOrder,
      chartTypes: d.chartTypes && typeof d.chartTypes === 'object' ? d.chartTypes : DEFAULT_SETTINGS.chartTypes,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserSettings(uid: string, settings: UserSettings): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    const safeTcsRate = Number.isFinite(settings.tcsRate)
      ? Math.max(0, Math.min(28, Math.round(settings.tcsRate * 1000) / 1000))
      : 0.5;
    const payload = {
      companyName: settings.companyName.trim().slice(0, 120) || 'NUMERIQ',
      gstin: settings.gstin.trim().toUpperCase().slice(0, 20),
      businessState: (settings.businessState || '').trim().slice(0, 64),
      businessStateCode: (settings.businessStateCode || '').trim().slice(0, 4),
      defaultFy: (settings.defaultFy || '').trim().slice(0, 16),
      autoCalculateTcs: Boolean(settings.autoCalculateTcs),
      tcsRate: safeTcsRate,
      defaultSalesType: (settings.defaultSalesType || 'E-commerce B2C').trim().slice(0, 40),
      defaultEco: (settings.defaultEco || 'Meesho').trim().slice(0, 40),
      activeChannels: (settings.activeChannels || DEFAULT_SETTINGS.activeChannels).map(String).slice(0, 20),
      activeEcos: (settings.activeEcos || DEFAULT_SETTINGS.activeEcos).map(String).slice(0, 30),
      trackedGstRates: (settings.trackedGstRates || DEFAULT_SETTINGS.trackedGstRates)
        .map(Number)
        .filter((n) => Number.isFinite(n))
        .slice(0, 15),
      onboardingCompleted: Boolean(settings.onboardingCompleted),
      defaultTaxMode: settings.defaultTaxMode,
      logoDataUrl: settings.logoDataUrl.slice(0, 175000),
      hiddenKpis: settings.hiddenKpis.slice(0, 30),
      sectionOrder: settings.sectionOrder.slice(0, 20),
      chartTypes: settings.chartTypes,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        currency: 'INR',
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAllMonths(uid: string): Promise<MonthDataset[]> {
  const path = `users/${uid}/months`;
  try {
    const q = query(collection(db, 'users', uid, 'months'), where('ownerId', '==', uid), limit(60));
    const snap = await getDocs(q);
    const results: MonthDataset[] = [];

    for (const monthDoc of snap.docs) {
      const m = monthDoc.data();
      const monthKey = String(m.monthKey || monthDoc.id);
      const chunksPath = `users/${uid}/months/${monthKey}/chunks`;
      const cq = query(
        collection(db, 'users', uid, 'months', monthKey, 'chunks'),
        where('ownerId', '==', uid),
        limit(200)
      );
      const cSnap = await getDocs(cq);

      const sales: SalesRecord[] = [];
      const returns: SalesRecord[] = [];
      const rawSales: RawSourceRecord[] = [];
      const rawReturns: RawSourceRecord[] = [];

      const sortedChunks = cSnap.docs
        .map((d) => d.data())
        .sort((a, b) => Number(a.chunkIndex || 0) - Number(b.chunkIndex || 0));

      for (const ch of sortedChunks) {
        const rows = Array.isArray(ch.rows) ? ch.rows : [];
        if (ch.kind === 'sales' && ch.stage === 'normalized') sales.push(...(rows as SalesRecord[]));
        if (ch.kind === 'returns' && ch.stage === 'normalized') returns.push(...(rows as SalesRecord[]));
        if (ch.kind === 'sales' && ch.stage === 'raw') rawSales.push(...(rows as RawSourceRecord[]));
        if (ch.kind === 'returns' && ch.stage === 'raw') rawReturns.push(...(rows as RawSourceRecord[]));
      }

      if (chunksPath) {
        results.push({
          monthKey,
          financialYear: String(m.financialYear || ''),
          label: String(m.label || monthKey),
          salesFileName: String(m.salesFileName || ''),
          returnsFileName: String(m.returnsFileName || ''),
          salesRowCount: Number(m.salesRowCount || sales.length),
          returnsRowCount: Number(m.returnsRowCount || returns.length),
          salesTaxMode: m.salesTaxMode === 'inclusive' ? 'inclusive' : 'exclusive',
          returnsTaxMode: m.returnsTaxMode === 'inclusive' ? 'inclusive' : 'exclusive',
          isDemo: Boolean(m.isDemo),
          archived: Boolean(m.archived),
          dataQualitySummary: (m.dataQualitySummary as MonthDataset['dataQualitySummary']) || {},
          sales,
          returns,
          rawSales,
          rawReturns,
          createdAt: m.createdAt?.toDate?.()?.toISOString?.() || undefined,
          updatedAt: m.updatedAt?.toDate?.()?.toISOString?.() || undefined,
        });
      }
    }

    return results.sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function compactQuality(q?: DataQualitySummary): Record<string, unknown> | null {
  if (!q) return null;
  return {
    totalRows: q.totalRows,
    importedRows: q.importedRows,
    skippedRows: q.skippedRows,
    blankFieldCount: q.blankFieldCount,
    duplicateCount: q.duplicateCount,
    invalidDateCount: q.invalidDateCount,
    clampedDateCount: q.clampedDateCount ?? 0,
    missingHsnCount: q.missingHsnCount,
    missingStateCount: q.missingStateCount,
    gstMismatchCount: q.gstMismatchCount,
    stateGstinMismatchCount: q.stateGstinMismatchCount,
    unexpectedGstRateCount: q.unexpectedGstRateCount,
    negativeValueCount: q.negativeValueCount,
    positiveTotalValue: q.positiveTotalValue ?? 0,
    negativeTotalValue: q.negativeTotalValue ?? 0,
    consolidatedTotalValue: q.consolidatedTotalValue ?? 0,
    unmappedColumns: q.unmappedColumns.slice(0, 20),
    issues: [], // Keep metadata doc compact; full issues live in session quality modal
  };
}

export async function saveMonthDataset(uid: string, dataset: MonthDataset): Promise<void> {
  const monthPath = `users/${uid}/months/${dataset.monthKey}`;
  try {
    const monthRef = doc(db, 'users', uid, 'months', dataset.monthKey);
    const existingSnap = await getDoc(monthRef);

    // Delete old chunks if replacing an existing month
    if (existingSnap.exists()) {
      const oldChunks = await getDocs(
        query(collection(db, 'users', uid, 'months', dataset.monthKey, 'chunks'), where('ownerId', '==', uid), limit(250))
      );
      const delBatch = writeBatch(db);
      oldChunks.docs.forEach((d) => delBatch.delete(d.ref));
      if (!oldChunks.empty) await delBatch.commit();
    }

    const salesChunks = chunkArray(cleanForFirestore(dataset.sales), CHUNK_SIZE);
    const returnsChunks = chunkArray(cleanForFirestore(dataset.returns), CHUNK_SIZE);
    // Keep raw snapshots capped compactly to protect free-tier writes & document sizing
    const rawSalesChunks = chunkArray(cleanForFirestore(dataset.rawSales.slice(0, 1200)), CHUNK_SIZE);
    const rawReturnsChunks = chunkArray(cleanForFirestore(dataset.rawReturns.slice(0, 1200)), CHUNK_SIZE);

    const qualitySummary: Record<string, unknown> = {};
    const cs = compactQuality(dataset.dataQualitySummary?.sales);
    const cr = compactQuality(dataset.dataQualitySummary?.returns);
    if (cs) qualitySummary.sales = cs;
    if (cr) qualitySummary.returns = cr;

    const commonMeta = {
      salesFileName: (dataset.salesFileName || '').slice(0, 200),
      returnsFileName: (dataset.returnsFileName || '').slice(0, 200),
      salesRowCount: dataset.sales.length,
      returnsRowCount: dataset.returns.length,
      salesTaxMode: dataset.salesTaxMode,
      returnsTaxMode: dataset.returnsTaxMode,
      chunkCountSales: salesChunks.length,
      chunkCountReturns: returnsChunks.length,
      isDemo: Boolean(dataset.isDemo),
      archived: Boolean(dataset.archived),
      dataQualitySummary: qualitySummary,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(monthRef, commonMeta);
    } else {
      await setDoc(monthRef, {
        ownerId: uid,
        monthKey: dataset.monthKey,
        financialYear: dataset.financialYear.slice(0, 12),
        label: dataset.label.slice(0, 32),
        ...commonMeta,
        createdAt: serverTimestamp(),
      });
    }

    // Write chunks in batches
    const writeChunks = async (kind: RecordKind, stage: 'normalized' | 'raw', groups: unknown[][]) => {
      let batch = writeBatch(db);
      let ops = 0;
      for (let i = 0; i < groups.length; i++) {
        const chunkId = `${kind}_${stage}_${String(i).padStart(3, '0')}`;
        const cRef = doc(db, 'users', uid, 'months', dataset.monthKey, 'chunks', chunkId);
        batch.set(cRef, {
          ownerId: uid,
          monthKey: dataset.monthKey,
          kind,
          stage,
          chunkIndex: i,
          rows: groups[i],
          createdAt: serverTimestamp(),
        });
        ops++;
        if (ops >= 15) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
    };

    await writeChunks('sales', 'normalized', salesChunks);
    await writeChunks('returns', 'normalized', returnsChunks);
    await writeChunks('sales', 'raw', rawSalesChunks);
    await writeChunks('returns', 'raw', rawReturnsChunks);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, monthPath);
  }
}

export async function toggleMonthArchived(uid: string, monthKey: string, archived: boolean): Promise<void> {
  const path = `users/${uid}/months/${monthKey}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'months', monthKey), {
      archived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMonthDataset(uid: string, monthKey: string): Promise<void> {
  const path = `users/${uid}/months/${monthKey}`;
  try {
    const oldChunks = await getDocs(
      query(collection(db, 'users', uid, 'months', monthKey, 'chunks'), where('ownerId', '==', uid), limit(250))
    );
    const delBatch = writeBatch(db);
    oldChunks.docs.forEach((d) => delBatch.delete(d.ref));
    if (!oldChunks.empty) await delBatch.commit();
    await deleteDoc(doc(db, 'users', uid, 'months', monthKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAnomalyReviews(
  uid: string
): Promise<Record<string, { status: AnomalyStatus; note?: string }>> {
  const path = `users/${uid}/anomalyReviews`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'anomalyReviews'), where('ownerId', '==', uid), limit(200))
    );
    const map: Record<string, { status: AnomalyStatus; note?: string }> = {};
    for (const d of snap.docs) {
      const data = d.data();
      if (data.anomalyKey) {
        map[String(data.anomalyKey)] = {
          status: data.status === 'resolved' ? 'resolved' : data.status === 'reviewed' ? 'reviewed' : 'open',
          note: typeof data.note === 'string' ? data.note : '',
        };
      }
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAnomalyReview(
  uid: string,
  anomalyKey: string,
  status: AnomalyStatus,
  note = ''
): Promise<void> {
  const docId = safeSlug(anomalyKey).slice(0, 120);
  const path = `users/${uid}/anomalyReviews/${docId}`;
  try {
    const ref = doc(db, 'users', uid, 'anomalyReviews', docId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        status,
        note: note.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        anomalyKey: anomalyKey.slice(0, 160),
        status,
        note: note.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSavedViews(uid: string): Promise<SavedView[]> {
  const path = `users/${uid}/savedViews`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'savedViews'), where('ownerId', '==', uid), limit(50))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || 'Saved View'),
        filters: data.filters as SavedView['filters'],
        hiddenKpis: Array.isArray(data.hiddenKpis) ? data.hiddenKpis : [],
        chartTypes: data.chartTypes && typeof data.chartTypes === 'object' ? data.chartTypes : {},
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCustomView(uid: string, view: SavedView): Promise<void> {
  const docId = safeSlug(view.id || view.name).slice(0, 100);
  const path = `users/${uid}/savedViews/${docId}`;
  try {
    const ref = doc(db, 'users', uid, 'savedViews', docId);
    const snap = await getDoc(ref);
    const cleanFilters = cleanForFirestore(view.filters);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: view.name.slice(0, 80),
        filters: cleanFilters,
        hiddenKpis: (view.hiddenKpis || []).slice(0, 30),
        chartTypes: view.chartTypes || {},
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        name: view.name.slice(0, 80),
        filters: cleanFilters,
        hiddenKpis: (view.hiddenKpis || []).slice(0, 30),
        chartTypes: view.chartTypes || {},
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSavedView(uid: string, viewId: string): Promise<void> {
  const path = `users/${uid}/savedViews/${viewId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedViews', viewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ================= B2B TRANSACTIONS REGISTER PERSISTENCE =================

export async function loadAllB2bRecords(uid: string): Promise<B2bRecord[]> {
  const path = `users/${uid}/b2bChunks`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'b2bChunks'), where('ownerId', '==', uid), limit(200))
    );
    const sorted = snap.docs
      .map((d) => d.data())
      .sort((a, b) => Number(a.chunkIndex || 0) - Number(b.chunkIndex || 0));
    const records: B2bRecord[] = [];
    for (const ch of sorted) {
      if (Array.isArray(ch.rows)) {
        records.push(...(ch.rows as B2bRecord[]));
      }
    }
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAllB2bRecords(uid: string): Promise<void> {
  const path = `users/${uid}/b2bChunks`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'b2bChunks'), where('ownerId', '==', uid), limit(250))
    );
    if (snap.empty) return;
    let batch = writeBatch(db);
    let ops = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      ops++;
      if (ops >= 200) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }
    if (ops > 0) await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveB2bRecords(
  uid: string,
  records: B2bRecord[],
  meta?: { fileName?: string; isDemo?: boolean }
): Promise<void> {
  const path = `users/${uid}/b2bChunks`;
  try {
    await deleteAllB2bRecords(uid);
    if (records.length === 0) return;
    const cleaned = cleanForFirestore(records);
    const groups = chunkArray(cleaned, CHUNK_SIZE);
    let batch = writeBatch(db);
    let ops = 0;
    for (let i = 0; i < groups.length; i++) {
      const chunkId = `b2b_${String(i).padStart(4, '0')}`;
      const ref = doc(db, 'users', uid, 'b2bChunks', chunkId);
      batch.set(ref, {
        ownerId: uid,
        chunkIndex: i,
        rows: groups[i],
        fileName: (meta?.fileName || '').slice(0, 200),
        isDemo: Boolean(meta?.isDemo),
        createdAt: serverTimestamp(),
      });
      ops++;
      if (ops >= 15) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }
    if (ops > 0) await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ================= GST ELECTRONIC CASH & CREDIT LEDGER PERSISTENCE =================

function sanitizeNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0;
}

export async function loadGstLedgerBalances(uid: string): Promise<GstLedgerBalances> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return DEFAULT_GST_LEDGER_BALANCES;
    const raw = snap.data()?.gstLedgerBalances;
    if (!raw || typeof raw !== 'object') return DEFAULT_GST_LEDGER_BALANCES;
    const b = raw as Partial<GstLedgerBalances>;
    return {
      openingCreditIgst: sanitizeNum(b.openingCreditIgst),
      openingCreditCgst: sanitizeNum(b.openingCreditCgst),
      openingCreditSgst: sanitizeNum(b.openingCreditSgst),
      cashLedgerIgst: sanitizeNum(b.cashLedgerIgst),
      cashLedgerCgst: sanitizeNum(b.cashLedgerCgst),
      cashLedgerSgst: sanitizeNum(b.cashLedgerSgst),
      openingTcsBalance: sanitizeNum(b.openingTcsBalance),
      useAutoTcsForCash: typeof b.useAutoTcsForCash === 'boolean' ? b.useAutoTcsForCash : true,
    };
  } catch {
    return DEFAULT_GST_LEDGER_BALANCES;
  }
}

export async function saveGstLedgerBalances(uid: string, balances: GstLedgerBalances): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    const safe: GstLedgerBalances = {
      openingCreditIgst: sanitizeNum(balances.openingCreditIgst),
      openingCreditCgst: sanitizeNum(balances.openingCreditCgst),
      openingCreditSgst: sanitizeNum(balances.openingCreditSgst),
      cashLedgerIgst: sanitizeNum(balances.cashLedgerIgst),
      cashLedgerCgst: sanitizeNum(balances.cashLedgerCgst),
      cashLedgerSgst: sanitizeNum(balances.cashLedgerSgst),
      openingTcsBalance: sanitizeNum(balances.openingTcsBalance),
      useAutoTcsForCash: Boolean(balances.useAutoTcsForCash),
    };
    if (snap.exists()) {
      await updateDoc(ref, { gstLedgerBalances: safe, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        companyName: DEFAULT_SETTINGS.companyName,
        defaultTaxMode: DEFAULT_SETTINGS.defaultTaxMode,
        currency: 'INR',
        gstLedgerBalances: safe,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
