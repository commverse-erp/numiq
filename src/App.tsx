import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  ChevronRight,
  Database,
  FileSpreadsheet,
  FileText,
  FileUp,
  GitCompareArrows,
  Landmark,
  LayoutDashboard,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Package,
  RefreshCw,
  RotateCcw,
  Scale,
  Settings,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { auth, formatFirebaseError, googleProvider, testConnection } from './lib/firebase';
import {
  DEFAULT_GST_LEDGER_BALANCES,
  DEFAULT_SETTINGS,
  deleteAllB2bRecords,
  deleteMonthDataset,
  deleteSavedView,
  loadAllB2bRecords,
  loadAllMonths,
  loadAnomalyReviews,
  loadGstLedgerBalances,
  loadSavedViews,
  loadUserSettings,
  saveAnomalyReview,
  saveB2bRecords,
  saveCustomView,
  saveGstLedgerBalances,
  saveMonthDataset,
  saveUserSettings,
  toggleMonthArchived,
} from './lib/firestoreService';
import {
  DEFAULT_FILTERS,
  applyFilters,
  buildContributorBreakdown,
  buildKpiCards,
  buildSalesInvoiceIndex,
  buildTimeSeries,
  computeBusinessHealthScore,
  computeConcentration,
  computeForecast,
  computePeriodMetrics,
  detectAnomalies,
  flattenDatasets,
  generateDeterministicObservations,
  getFilterOptions,
  getPreviousPeriodSlices,
} from './lib/calculationEngine';
import { b2bRecordsToSalesRecords } from './lib/b2bAnalytics';
import { generateDemoB2bRecords, generateDemoDatasets } from './lib/demoData';
import { formatINR, formatNumber, formatPercent, getMonthLabel, round2 } from './lib/format';
import type {
  AnomalyStatus,
  B2bRecord,
  B2bTxnType,
  FilterState,
  GstLedgerBalances,
  KpiMetric,
  MonthDataset,
  NavSection,
  RecordKind,
  SalesRecord,
  SavedView,
  UserSettings,
} from './types/sales';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FilterBar } from './components/FilterBar';
import { DataManagementView } from './components/DataManagementView';
import { SegmentAnalysisView } from './components/SegmentAnalysisView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { GstReturnsView } from './components/GstReturnsView';
import { Gstr2bUploadView } from './components/Gstr2bUploadView';
import {
  OverviewView,
  ReturnsAnalysisView,
  SalesAnalysisView,
} from './components/OverviewAndCoreViews';
import {
  ProductHsnAnalysisView,
  StateAnalysisView,
  TimeAnalysisView,
} from './components/DimensionViews';
import {
  AnomalyDetectionView,
  ForecastingView,
  MonthComparisonView,
} from './components/IntelligenceViews';
import {
  PdfReportsView,
  SettingsView,
  TransactionExplorerView,
} from './components/OperationsViews';

const NAV_GROUPS: {
  label: string;
  items: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    label: 'Executive',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'sales-analysis', label: 'Sales & Net Revenue', icon: BarChart3 },
      { id: 'returns-analysis', label: 'Sales Returns', icon: RotateCcw },
    ],
  },
  {
    label: 'Dimensions',
    items: [
      { id: 'state-analysis', label: 'State-Wise', icon: MapPin },
      { id: 'product-hsn-analysis', label: 'Products & HSN', icon: Package },
      { id: 'time-analysis', label: 'Time Analysis', icon: CalendarClock },
    ],
  },
  {
    label: 'B2B & B2C',
    items: [
      { id: 'segment-analysis', label: 'B2B vs B2C Split', icon: Scale },
    ],
  },
  {
    label: 'GST & Tax',
    items: [
      { id: 'gstr2b-upload', label: 'GSTR-2B Upload', icon: FileUp },
      { id: 'gst-returns', label: 'GST Returns (R1 & 3B)', icon: Landmark },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { id: 'month-comparison', label: 'Month Comparison', icon: GitCompareArrows },
      { id: 'anomaly-detection', label: 'Anomalies', icon: AlertTriangle },
      { id: 'forecasting', label: 'Forecasting', icon: TrendingUp },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'transaction-explorer', label: 'Transactions', icon: FileSpreadsheet },
      { id: 'pdf-reports', label: 'PDF Reports', icon: FileText },
      { id: 'data-management', label: 'Data Management', icon: Database },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const GUEST_SETTINGS_KEY = 'numiq_guest_settings_v1';
const GUEST_GST_LEDGER_KEY = 'numiq_gst_ledger_v1';

function readGuestGstLedger(): GstLedgerBalances {
  try {
    const raw = window.localStorage.getItem(GUEST_GST_LEDGER_KEY);
    if (!raw) return DEFAULT_GST_LEDGER_BALANCES;
    return { ...DEFAULT_GST_LEDGER_BALANCES, ...(JSON.parse(raw) as Partial<GstLedgerBalances>) };
  } catch {
    return DEFAULT_GST_LEDGER_BALANCES;
  }
}

function writeGuestGstLedger(b: GstLedgerBalances) {
  try {
    window.localStorage.setItem(GUEST_GST_LEDGER_KEY, JSON.stringify(b));
  } catch {
    // ignore storage errors
  }
}

function readGuestSettings(): UserSettings {
  try {
    const raw = window.localStorage.getItem(GUEST_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      tcsRate:
        typeof parsed.tcsRate === 'number' && Number.isFinite(parsed.tcsRate)
          ? Math.max(0, Math.min(28, parsed.tcsRate))
          : DEFAULT_SETTINGS.tcsRate,
      autoCalculateTcs:
        typeof parsed.autoCalculateTcs === 'boolean' ? parsed.autoCalculateTcs : DEFAULT_SETTINGS.autoCalculateTcs,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function writeGuestSettings(s: UserSettings) {
  try {
    window.localStorage.setItem(GUEST_SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

function DashboardApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStartStep, setWizardStartStep] = useState<1 | 2 | 3 | 4>(1);
  const [wizardDismissed, setWizardDismissed] = useState(false);

  const [months, setMonths] = useState<MonthDataset[]>([]);
  const [b2bRecords, setB2bRecords] = useState<B2bRecord[]>([]);
  const [gstLedgerBalances, setGstLedgerBalances] = useState<GstLedgerBalances>(() => readGuestGstLedger());
  const [gstReturnsInitialTab, setGstReturnsInitialTab] = useState<'gstr1' | 'gstr3b'>('gstr1');
  const [settings, setSettings] = useState<UserSettings>(() => readGuestSettings());
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [anomalyReviews, setAnomalyReviews] = useState<Record<string, { status: AnomalyStatus; note?: string }>>({});
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);

  // Transient UI state
  const [selectedKpi, setSelectedKpi] = useState<KpiMetric | null>(null);
  const [explorerSeedSearch, setExplorerSeedSearch] = useState('');

  const loadWorkspaceData = async (u: User, retryOnPerm = true) => {
    setLoadingData(true);
    setAuthError('');
    try {
      // Ensure Firebase ID token is propagated before firing Firestore queries right after popup login
      await u.getIdToken();
      const [loadedMonths, loadedSettings, loadedReviews, loadedViews, loadedB2b, loadedLedger] = await Promise.all([
        loadAllMonths(u.uid),
        loadUserSettings(u.uid),
        loadAnomalyReviews(u.uid),
        loadSavedViews(u.uid),
        loadAllB2bRecords(u.uid).catch(() => [] as B2bRecord[]),
        loadGstLedgerBalances(u.uid).catch(() => DEFAULT_GST_LEDGER_BALANCES),
      ]);
      setMonths(loadedMonths);
      setB2bRecords(loadedB2b);
      setGstLedgerBalances(loadedLedger);
      setSettings(loadedSettings);
      setAnomalyReviews(loadedReviews);
      setSavedViews(
        loadedViews.map((v) => ({
          ...v,
          filters: {
            ...DEFAULT_FILTERS,
            ...v.filters,
            salesTypes: v.filters?.salesTypes || [],
            ecos: v.filters?.ecos || [],
            registerScope: v.filters?.registerScope || 'all',
          },
        }))
      );
      if (loadedMonths.length === 0 && loadedB2b.length === 0 && !loadedSettings.onboardingCompleted) {
        setWizardStartStep(2);
        setWizardOpen(true);
      }
    } catch (err) {
      const friendly = formatFirebaseError(err);
      if (retryOnPerm && friendly.isPermissionDenied) {
        try {
          await u.getIdToken(true);
          const [loadedMonths, loadedSettings, loadedReviews, loadedViews, loadedB2b] = await Promise.all([
            loadAllMonths(u.uid),
            loadUserSettings(u.uid),
            loadAnomalyReviews(u.uid),
            loadSavedViews(u.uid),
            loadAllB2bRecords(u.uid).catch(() => [] as B2bRecord[]),
          ]);
          setMonths(loadedMonths);
          setB2bRecords(loadedB2b);
          setSettings(loadedSettings);
          setAnomalyReviews(loadedReviews);
          setSavedViews(
            loadedViews.map((v) => ({
              ...v,
              filters: {
                ...DEFAULT_FILTERS,
                ...v.filters,
                salesTypes: v.filters?.salesTypes || [],
                ecos: v.filters?.ecos || [],
                registerScope: v.filters?.registerScope || 'all',
              },
            }))
          );
          if (loadedMonths.length === 0 && loadedB2b.length === 0 && !loadedSettings.onboardingCompleted) {
            setWizardStartStep(2);
            setWizardOpen(true);
          }
          return;
        } catch (retryErr) {
          console.error('Error loading user data after token refresh:', retryErr);
          const retryFriendly = formatFirebaseError(retryErr);
          setAuthError(retryFriendly.message || 'Unable to load saved workspace data.');
          return;
        }
      }
      console.error('Error loading user data:', err);
      if (!friendly.ignore) {
        setAuthError(friendly.message || 'Unable to load saved workspace data.');
      }
    } finally {
      setLoadingData(false);
    }
  };

  // Boot Firebase auth & connectivity check
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        await loadWorkspaceData(u);
      } else {
        const guest = readGuestSettings();
        setSettings(guest);
        if (!guest.onboardingCompleted) {
          setWizardStartStep(1);
          setWizardOpen(true);
        }
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google Sign-In error:', err);
      const friendly = formatFirebaseError(err);
      if (!friendly.ignore) {
        setAuthError(friendly.message || 'Google Sign-In failed.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAuthError('');
    setMonths([]);
    setB2bRecords([]);
    setSavedViews([]);
    setAnomalyReviews({});
    setSettings(DEFAULT_SETTINGS);
    setActiveNav('overview');
  };

  // ================= CENTRALIZED CALCULATION LAYER =================
  const { sales: b2cSalesAll, returns: b2cReturnsAll } = useMemo(
    () => flattenDatasets(months, filters.includeArchived),
    [months, filters.includeArchived]
  );

  const sellerStateCode = useMemo(
    () =>
      settings.gstin && /^\d{2}/.test(settings.gstin)
        ? settings.gstin.slice(0, 2)
        : settings.businessStateCode || undefined,
    [settings.gstin, settings.businessStateCode]
  );

  const tcsConfig = useMemo(
    () => ({
      autoCalculateTcs: settings.autoCalculateTcs ?? true,
      tcsRate: typeof settings.tcsRate === 'number' && Number.isFinite(settings.tcsRate) ? settings.tcsRate : 0.5,
    }),
    [settings.autoCalculateTcs, settings.tcsRate]
  );

  const { sales: b2bSalesConverted, returns: b2bReturnsConverted } = useMemo(
    () => b2bRecordsToSalesRecords(b2bRecords, sellerStateCode),
    [b2bRecords, sellerStateCode]
  );

  // Unified Sales & Returns across BOTH B2B and B2C / ECO registers (filtered via global FilterBar!)
  const allSales = useMemo(
    () => [...b2cSalesAll, ...b2bSalesConverted],
    [b2cSalesAll, b2bSalesConverted]
  );
  const allReturns = useMemo(
    () => [...b2cReturnsAll, ...b2bReturnsConverted],
    [b2cReturnsAll, b2bReturnsConverted]
  );

  const filterOptions = useMemo(
    () => getFilterOptions(allSales, allReturns),
    [allSales, allReturns]
  );

  const allSalesIndex = useMemo(() => buildSalesInvoiceIndex(allSales), [allSales]);

  const filteredSales = useMemo(() => applyFilters(allSales, filters), [allSales, filters]);
  const filteredReturns = useMemo(() => applyFilters(allReturns, filters), [allReturns, filters]);

  const { prevSales, prevReturns, prevLabel } = useMemo(
    () => getPreviousPeriodSlices(months, filters, b2bSalesConverted, b2bReturnsConverted),
    [months, filters, b2bSalesConverted, b2bReturnsConverted]
  );

  const prevMetrics = useMemo(
    () =>
      prevSales.length > 0 || prevReturns.length > 0
        ? computePeriodMetrics(prevSales, prevReturns, allSalesIndex, null, tcsConfig)
        : null,
    [prevSales, prevReturns, allSalesIndex, tcsConfig]
  );

  const currentMetrics = useMemo(
    () =>
      computePeriodMetrics(
        filteredSales,
        filteredReturns,
        allSalesIndex,
        prevMetrics?.netInvoice ?? null,
        tcsConfig
      ),
    [filteredSales, filteredReturns, allSalesIndex, prevMetrics, tcsConfig]
  );

  const dailySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'daily', tcsConfig), [filteredSales, filteredReturns, tcsConfig]);
  const weeklySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'weekly', tcsConfig), [filteredSales, filteredReturns, tcsConfig]);
  const monthlySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'monthly', tcsConfig), [filteredSales, filteredReturns, tcsConfig]);
  const fullMonthlySeries = useMemo(() => buildTimeSeries(allSales, allReturns, 'monthly', tcsConfig), [allSales, allReturns, tcsConfig]);
  const quarterlySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'quarterly', tcsConfig), [filteredSales, filteredReturns, tcsConfig]);
  const fySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'fy', tcsConfig), [filteredSales, filteredReturns, tcsConfig]);

  const stateRows = useMemo(
    () => buildContributorBreakdown(filteredSales, filteredReturns, prevSales, prevReturns, 'state', allReturns),
    [filteredSales, filteredReturns, prevSales, prevReturns, allReturns]
  );
  const hsnRows = useMemo(
    () => buildContributorBreakdown(filteredSales, filteredReturns, prevSales, prevReturns, 'hsn', allReturns),
    [filteredSales, filteredReturns, prevSales, prevReturns, allReturns]
  );
  const productRows = useMemo(
    () => buildContributorBreakdown(filteredSales, filteredReturns, prevSales, prevReturns, 'product', allReturns),
    [filteredSales, filteredReturns, prevSales, prevReturns, allReturns]
  );
  const customerRows = useMemo(
    () => buildContributorBreakdown(filteredSales, filteredReturns, prevSales, prevReturns, 'customer', allReturns),
    [filteredSales, filteredReturns, prevSales, prevReturns, allReturns]
  );
  const gstSlabRows = useMemo(
    () => buildContributorBreakdown(filteredSales, filteredReturns, prevSales, prevReturns, 'gstRate', allReturns),
    [filteredSales, filteredReturns, prevSales, prevReturns, allReturns]
  );
  const salesTypeRows = useMemo(
    () => buildContributorBreakdown(filteredSales, filteredReturns, prevSales, prevReturns, 'salesType', allReturns),
    [filteredSales, filteredReturns, prevSales, prevReturns, allReturns]
  );
  const ecoRows = useMemo(
    () => buildContributorBreakdown(filteredSales, filteredReturns, prevSales, prevReturns, 'eco', allReturns),
    [filteredSales, filteredReturns, prevSales, prevReturns, allReturns]
  );

  const kpis = useMemo(
    () => buildKpiCards(currentMetrics, prevMetrics, monthlySeries),
    [currentMetrics, prevMetrics, monthlySeries]
  );

  const concentration = useMemo(
    () => computeConcentration(productRows, hsnRows, stateRows),
    [productRows, hsnRows, stateRows]
  );

  const healthScore = useMemo(
    () => computeBusinessHealthScore(currentMetrics, prevMetrics, dailySeries, concentration, fullMonthlySeries),
    [currentMetrics, prevMetrics, dailySeries, concentration, fullMonthlySeries]
  );

  const anomalies = useMemo(
    () => detectAnomalies(filteredSales, filteredReturns, allSalesIndex, dailySeries, productRows, hsnRows, anomalyReviews),
    [filteredSales, filteredReturns, allSalesIndex, dailySeries, productRows, hsnRows, anomalyReviews]
  );

  const forecast = useMemo(() => computeForecast(fullMonthlySeries), [fullMonthlySeries]);

  const observations = useMemo(
    () => generateDeterministicObservations(currentMetrics, prevMetrics, prevLabel, stateRows, hsnRows, productRows, dailySeries),
    [currentMetrics, prevMetrics, prevLabel, stateRows, hsnRows, productRows, dailySeries]
  );

  const hasDemoData = months.some((m) => m.isDemo) || b2bRecords.some((r) => r.isDemo);
  const hasData = (months.length > 0 && (b2cSalesAll.length > 0 || b2cReturnsAll.length > 0)) || b2bRecords.length > 0;

  const periodLabel = useMemo(() => {
    if (filters.dateFrom || filters.dateTo) return `${filters.dateFrom || 'Start'} to ${filters.dateTo || 'End'}`;
    if (filters.months.length === 1) return getMonthLabel(filters.months[0]);
    if (filters.months.length > 1) {
      const sorted = [...filters.months].sort();
      return `${getMonthLabel(sorted[0])} – ${getMonthLabel(sorted[sorted.length - 1])}`;
    }
    if (filters.quarter !== 'ALL') return `${filters.financialYear !== 'ALL' ? filters.financialYear + ' ' : ''}${filters.quarter}`;
    if (filters.financialYear !== 'ALL') return filters.financialYear;
    if (fullMonthlySeries.length === 0) return 'No Data';
    if (fullMonthlySeries.length === 1) return fullMonthlySeries[0].label;
    return `${fullMonthlySeries[0].label} – ${fullMonthlySeries[fullMonthlySeries.length - 1].label}`;
  }, [filters, fullMonthlySeries]);

  // ================= PERSISTENCE HANDLERS =================
  const handleSaveMultipleMonths = async (datasets: MonthDataset[]) => {
    setMonths((prev) => {
      const map = new Map(prev.map((m) => [m.monthKey, m]));
      for (const ds of datasets) {
        map.set(ds.monthKey, ds);
      }
      return Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    });
    if (user) {
      for (const ds of datasets) {
        await saveMonthDataset(user.uid, ds);
      }
    }
  };

  const handleToggleArchive = async (monthKey: string, archived: boolean) => {
    setMonths((prev) => prev.map((m) => (m.monthKey === monthKey ? { ...m, archived } : m)));
    if (user) {
      await toggleMonthArchived(user.uid, monthKey, archived);
    }
  };

  const handleDeleteMonth = async (monthKey: string) => {
    setMonths((prev) => prev.filter((m) => m.monthKey !== monthKey));
    if (user) {
      await deleteMonthDataset(user.uid, monthKey);
    }
  };

  const handleLoadDemo = async () => {
    const demoMonths = generateDemoDatasets();
    const demoB2b = generateDemoB2bRecords();
    setMonths((prev) => {
      const nonDemo = prev.filter((m) => !m.isDemo);
      const existingKeys = new Set(nonDemo.map((m) => m.monthKey));
      const merged = [...nonDemo, ...demoMonths.filter((d) => !existingKeys.has(d.monthKey))];
      return merged.sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    });
    setB2bRecords((prev) => {
      const nonDemo = prev.filter((r) => !r.isDemo);
      return nonDemo.length > 0 ? nonDemo : demoB2b;
    });
    setFilters(DEFAULT_FILTERS);
    if (user) {
      setLoadingData(true);
      try {
        for (const dm of demoMonths) {
          await saveMonthDataset(user.uid, dm);
        }
        const existingRealB2b = b2bRecords.some((r) => !r.isDemo);
        if (!existingRealB2b) {
          await saveB2bRecords(user.uid, demoB2b, { fileName: 'DEMO_B2B_Register_FY25-26.xlsx', isDemo: true });
        }
      } finally {
        setLoadingData(false);
      }
    }
  };

  const handleRemoveDemo = async () => {
    const demoKeys = months.filter((m) => m.isDemo).map((m) => m.monthKey);
    const nonDemoB2b = b2bRecords.filter((r) => !r.isDemo);
    setMonths((prev) => prev.filter((m) => !m.isDemo));
    setB2bRecords(nonDemoB2b);
    if (user) {
      for (const mk of demoKeys) {
        await deleteMonthDataset(user.uid, mk);
      }
      if (nonDemoB2b.length === 0 && b2bRecords.some((r) => r.isDemo)) {
        await deleteAllB2bRecords(user.uid);
      } else if (nonDemoB2b.length !== b2bRecords.length) {
        await saveB2bRecords(user.uid, nonDemoB2b, { fileName: 'B2B_Register.xlsx', isDemo: false });
      }
    }
  };

  const handleSaveB2b = async (records: B2bRecord[], meta: { fileName: string; isDemo: boolean }) => {
    setB2bRecords(records);
    if (user) {
      await saveB2bRecords(user.uid, records, meta);
    }
  };

  const handleClearB2b = async () => {
    setB2bRecords([]);
    if (user) {
      await deleteAllB2bRecords(user.uid);
    }
  };

  // Granular B2C / ECO sheet & entry edit/delete handlers
  const handleUpdateMonthEntries = async (monthKey: string, kind: RecordKind, updated: SalesRecord[]) => {
    let targetDataset: MonthDataset | undefined;
    setMonths((prev) =>
      prev.map((m) => {
        if (m.monthKey !== monthKey) return m;
        const nextSales = kind === 'sales' ? updated : m.sales;
        const nextReturns = kind === 'returns' ? updated : m.returns;
        const dq = { ...m.dataQualitySummary };
        const rows = kind === 'sales' ? nextSales : nextReturns;
        dq[kind] = {
          totalRows: rows.length,
          importedRows: rows.length,
          skippedRows: 0,
          blankFieldCount: 0,
          duplicateCount: rows.filter((r) => r.isDuplicate).length,
          invalidDateCount: 0,
          clampedDateCount: rows.filter((r) => r.dateAdjustedToMonthStart).length,
          missingHsnCount: rows.filter((r) => !r.hsnCode).length,
          missingStateCount: rows.filter((r) => r.state === 'Unspecified').length,
          gstMismatchCount: 0,
          stateGstinMismatchCount: 0,
          unexpectedGstRateCount: 0,
          negativeValueCount: rows.filter((r) => r.isNegativeSource).length,
          positiveTotalValue: round2(rows.filter((r) => r.totalInvoiceValue >= 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
          negativeTotalValue: round2(rows.filter((r) => r.totalInvoiceValue < 0).reduce((a, b) => a + b.totalInvoiceValue, 0)),
          consolidatedTotalValue: round2(rows.reduce((a, b) => a + b.totalInvoiceValue, 0)),
          unmappedColumns: dq[kind]?.unmappedColumns || [],
          issues: [],
        };
        targetDataset = {
          ...m,
          sales: nextSales,
          returns: nextReturns,
          salesRowCount: nextSales.length,
          returnsRowCount: nextReturns.length,
          dataQualitySummary: dq,
        };
        return targetDataset;
      })
    );
    if (user && targetDataset) {
      await saveMonthDataset(user.uid, targetDataset);
    }
  };

  const handleDeleteMonthSheet = async (monthKey: string, kind: RecordKind) => {
    const existing = months.find((m) => m.monthKey === monthKey);
    if (!existing) return;
    const otherEmpty = kind === 'sales' ? existing.returns.length === 0 : existing.sales.length === 0;
    if (otherEmpty) {
      await handleDeleteMonth(monthKey);
      return;
    }
    const updated: MonthDataset = {
      ...existing,
      sales: kind === 'sales' ? [] : existing.sales,
      returns: kind === 'returns' ? [] : existing.returns,
      rawSales: kind === 'sales' ? [] : existing.rawSales,
      rawReturns: kind === 'returns' ? [] : existing.rawReturns,
      salesFileName: kind === 'sales' ? '' : existing.salesFileName,
      returnsFileName: kind === 'returns' ? '' : existing.returnsFileName,
      salesRowCount: kind === 'sales' ? 0 : existing.sales.length,
      returnsRowCount: kind === 'returns' ? 0 : existing.returns.length,
    };
    setMonths((prev) => prev.map((m) => (m.monthKey === monthKey ? updated : m)));
    if (user) {
      await saveMonthDataset(user.uid, updated);
    }
  };

  // Granular B2B month + transaction type sheet & entry edit/delete handlers
  const handleUpdateB2bSheetEntries = async (
    monthKey: string,
    txnFilter: B2bTxnType | 'ALL',
    updated: B2bRecord[]
  ) => {
    const kept = b2bRecords.filter(
      (r) => !(r.monthKey === monthKey && (txnFilter === 'ALL' || r.txnType === txnFilter))
    );
    const next = [...kept, ...updated];
    setB2bRecords(next);
    if (user) {
      await saveB2bRecords(user.uid, next, {
        fileName: 'B2B_Register.xlsx',
        isDemo: next.every((r) => r.isDemo),
      });
    }
  };

  const handleDeleteB2bSheet = async (monthKey: string, txnFilter: B2bTxnType | 'ALL') => {
    const next = b2bRecords.filter(
      (r) => !(r.monthKey === monthKey && (txnFilter === 'ALL' || r.txnType === txnFilter))
    );
    setB2bRecords(next);
    if (user) {
      if (next.length === 0) await deleteAllB2bRecords(user.uid);
      else {
        await saveB2bRecords(user.uid, next, {
          fileName: 'B2B_Register.xlsx',
          isDemo: next.every((r) => r.isDemo),
        });
      }
    }
  };

  const handleUpdateAnomalyStatus = async (anomalyKey: string, status: AnomalyStatus, note = '') => {
    setAnomalyReviews((prev) => ({ ...prev, [anomalyKey]: { status, note } }));
    if (user) {
      await saveAnomalyReview(user.uid, anomalyKey, status, note);
    }
  };

  const handleSaveSettings = async (next: UserSettings) => {
    setSettings(next);
    writeGuestSettings(next);
    if (user) {
      await saveUserSettings(user.uid, next);
    }
  };

  const handleSaveGstLedgerBalances = async (next: GstLedgerBalances) => {
    setGstLedgerBalances(next);
    writeGuestGstLedger(next);
    if (user) {
      await saveGstLedgerBalances(user.uid, next);
    }
  };

  const handleCompleteOnboarding = async (
    nextSettings: UserSettings,
    nextAction: 'upload' | 'demo' | 'dashboard'
  ) => {
    await handleSaveSettings({ ...nextSettings, onboardingCompleted: true });
    setWizardOpen(false);
    setWizardDismissed(true);
    if (nextAction === 'upload') {
      setActiveNav('data-management');
    } else if (nextAction === 'demo') {
      await handleLoadDemo();
      setActiveNav('overview');
    } else {
      setActiveNav('overview');
    }
  };

  const handleToggleKpiVisibility = (id: string) => {
    const hidden = settings.hiddenKpis.includes(id)
      ? settings.hiddenKpis.filter((x) => x !== id)
      : [...settings.hiddenKpis, id];
    handleSaveSettings({ ...settings, hiddenKpis: hidden });
  };

  const handleSaveView = async (name: string) => {
    const view: SavedView = {
      id: `view_${Date.now()}`,
      name,
      filters,
      hiddenKpis: settings.hiddenKpis,
      chartTypes: settings.chartTypes,
    };
    setSavedViews((prev) => [...prev, view]);
    if (user) {
      await saveCustomView(user.uid, view);
    }
  };

  const handleDeleteView = async (id: string) => {
    setSavedViews((prev) => prev.filter((v) => v.id !== id));
    if (user) {
      await deleteSavedView(user.uid, id);
    }
  };

  const handleDrillDown = (type: 'state' | 'product' | 'hsn' | 'invoice' | 'salesType' | 'eco', value: string) => {
    if (type === 'state') {
      setFilters((f) => ({ ...f, states: [value] }));
      setExplorerSeedSearch('');
    } else if (type === 'product') {
      setFilters((f) => ({ ...f, products: [value] }));
      setExplorerSeedSearch('');
    } else if (type === 'hsn') {
      setFilters((f) => ({ ...f, hsnCodes: [value] }));
      setExplorerSeedSearch('');
    } else if (type === 'salesType') {
      setFilters((f) => ({ ...f, salesTypes: [value] }));
      setExplorerSeedSearch('');
    } else if (type === 'eco') {
      setFilters((f) => ({ ...f, ecos: [value] }));
      setExplorerSeedSearch('');
    } else {
      setExplorerSeedSearch(value);
    }
    setActiveNav('transaction-explorer');
  };

  const activeNavMeta = ALL_NAV_ITEMS.find((i) => i.id === activeNav);
  const showGlobalFilter =
    hasData &&
    !['data-management', 'settings', 'segment-analysis', 'gstr2b-upload'].includes(activeNav);

  // Full-screen First-Time Setup Wizard (Sign In / Guest -> Company Master -> Sales Master -> Upload Data)
  if (authReady && !loadingData && wizardOpen && (!wizardDismissed || !settings.onboardingCompleted || wizardStartStep === 2)) {
    return (
      <OnboardingWizard
        user={user}
        signingIn={signingIn}
        initialSettings={settings}
        startStep={user && wizardStartStep === 1 ? 2 : wizardStartStep}
        onSignIn={handleSignIn}
        onComplete={handleCompleteOnboarding}
        onClose={
          hasData || settings.onboardingCompleted
            ? () => {
                setWizardOpen(false);
                setWizardDismissed(true);
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FCF9F6] flex text-[#421F15]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Enterprise Navigation Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[250px] shrink-0 bg-[#421F15] text-[#FAF5F0] border-r border-[#5C2E21] flex flex-col transition-transform lg:translate-x-0 shadow-[4px_0_18px_rgba(42,24,16,0.14)] ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#5C2E21] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-10 w-14 rounded-lg bg-[#FDF8EE] border border-[#E8C589]/40 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
              <img
                src="./assets/numeriq_logo.jpg"
                alt="NUMERIQ"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain scale-[1.22]"
              />
            </div>
            <span className="font-display font-bold text-base text-[#FAF5F0] tracking-[0.14em] truncate">
              NUMERIQ
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-[#E5D5C8] hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.label}>
              <div className="px-2.5 mb-1.5 text-[10.5px] font-semibold text-[#E8C589]/80 tracking-widest uppercase">
                {grp.label}
              </div>
              <div className="space-y-0.5">
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveNav(item.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1B4332] text-[#FFFFFF] font-semibold shadow-sm border border-[#2D6A4F]/60'
                          : 'text-[#E5D5C8] hover:bg-[#5C2E21] hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                      {item.id === 'anomaly-detection' && anomalies.filter((a) => a.status === 'open').length > 0 && (
                        <span className={`ml-auto font-mono text-[10px] font-semibold ${active ? 'text-[#E8C589]' : 'text-[#F0CEBE]'}`}>
                          {anomalies.filter((a) => a.status === 'open').length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Auth Area */}
        <div className="p-3 border-t border-[#5C2E21] bg-[#361810] shrink-0">
          {!authReady ? (
            <div className="text-xs text-[#E5D5C8] px-2 py-1">Checking account...</div>
          ) : user ? (
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#FAF5F0] truncate">{user.displayName || 'Account'}</div>
                <div className="text-[11px] text-[#E5D5C8] truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="p-1.5 text-[#E5D5C8] hover:text-white rounded-md hover:bg-[#5C2E21] shrink-0"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="w-full h-9 px-3 inline-flex items-center justify-center gap-2 text-xs font-semibold bg-[#F5ECE5] text-[#421F15] rounded-lg hover:bg-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <LogIn className="w-3.5 h-3.5" />
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-[#F5ECE5]/95 backdrop-blur-sm border-b border-[#E5D5C8] px-4 lg:px-6 flex items-center justify-between gap-4 shadow-[0_2px_10px_rgba(42,24,16,0.05)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-[#5C2E21] hover:text-[#241814]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-[#6E5A51] truncate">
              <span className="hidden sm:inline font-display font-bold tracking-wider uppercase text-[#5C2E21] truncate max-w-[200px]">
                {!settings.companyName || /^(your business name|my business|sales intelligence|numiq)$/i.test(settings.companyName.trim())
                  ? 'NUMERIQ'
                  : settings.companyName}
              </span>
              <ChevronRight className="hidden sm:inline w-3.5 h-3.5 shrink-0 text-[#9C867B]" />
              <span className="font-semibold text-[#1B4332] truncate">{activeNavMeta?.label || 'Dashboard'}</span>
              {hasDemoData && (
                <span className="ml-2 text-[11px] font-semibold text-[#8A5B1F] whitespace-nowrap">
                  · DEMO DATA
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveNav('data-management')}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#421F15] bg-white border border-[#E5D5C8] hover:bg-[#FAF5F0] rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Excel
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('pdf-reports')}
              className="h-8 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1B4332] hover:bg-[#122E22] rounded-md whitespace-nowrap shadow-sm"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF Report
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1520px] w-full mx-auto">
          {authError && (
            <div
              role="alert"
              className="mb-4 bg-[#FBF1EE] border border-[#EBBDB2] rounded-lg px-4 py-2.5 text-xs text-[#8E3B2E] flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#8E3B2E]" />
                <span className="leading-relaxed break-words">{authError}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {user && (
                  <button
                    type="button"
                    onClick={() => void loadWorkspaceData(user)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#8E3B2E] hover:bg-[#F5E0DA] rounded transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAuthError('')}
                  className="p-1 text-[#8E3B2E]/70 hover:text-[#8E3B2E] hover:bg-[#F5E0DA] rounded transition-colors"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {loadingData && (
            <div className="mb-4 bg-[#F5ECE5] border border-[#E5D5C8] rounded-lg px-4 py-3 text-xs text-[#59443B]">
              Synchronizing your saved monthly datasets...
            </div>
          )}

          {showGlobalFilter && (
            <FilterBar
              filters={filters}
              onChange={setFilters}
              months={months}
              options={filterOptions}
              savedViews={savedViews}
              onSaveView={handleSaveView}
              onLoadView={(v) => {
                setFilters(v.filters);
                if (v.hiddenKpis) setSettings((s) => ({ ...s, hiddenKpis: v.hiddenKpis! }));
              }}
            />
          )}

          {/* Empty State Onboarding when no data uploaded yet */}
          {!hasData && activeNav !== 'data-management' && activeNav !== 'settings' && activeNav !== 'segment-analysis' && activeNav !== 'gstr2b-upload' ? (
            <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_22px_rgba(42,24,16,0.08)] rounded-2xl p-8 lg:p-12 max-w-5xl mx-auto mt-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                <div className="lg:col-span-7">
                  <h1 className="font-display text-3xl font-bold text-[#421F15] tracking-wide">
                    NUMERIQ
                  </h1>
                  <p className="text-sm text-[#59443B] mt-3 leading-relaxed">
                    Upload your monthly Excel sales and sales return registers to automatically reconcile taxable value, CGST/SGST/IGST, order-matched return percentages, state &amp; HSN contributions, anomalies, and board-ready PDF reports.
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveNav('data-management')}
                      className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold bg-[#1B4332] text-white rounded-md hover:bg-[#122E22] shadow-sm"
                    >
                      <Upload className="w-4 h-4" />
                      Upload Monthly Excel Files
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadDemo}
                      className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold bg-white border border-[#D6C1B0] text-[#421F15] rounded-md hover:bg-[#FAF5F0]"
                    >
                      <Database className="w-4 h-4" />
                      Explore with Demo Data (6 Months)
                    </button>
                  </div>

                  {!user && (
                    <div className="mt-6 pt-5 border-t border-[#E5D5C8] text-xs text-[#59443B] flex flex-wrap items-center justify-between gap-3">
                      <span>Sign in with Google to save your uploaded monthly datasets privately across sessions.</span>
                      <button
                        type="button"
                        onClick={handleSignIn}
                        className="font-semibold text-[#5C2E21] hover:underline whitespace-nowrap"
                      >
                        Sign in with Google
                      </button>
                    </div>
                  )}

                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-[#E5D5C8] text-xs">
                    <div>
                      <div className="font-semibold text-[#421F15]">GST-Accurate Separation</div>
                      <div className="text-[#6E564C] mt-0.5">Taxable value, CGST/SGST/IGST, and invoice totals never mixed.</div>
                    </div>
                    <div>
                      <div className="font-semibold text-[#421F15]">Order-Matched Return Tracking</div>
                      <div className="text-[#6E564C] mt-0.5">Matches credit notes back to original invoices across months.</div>
                    </div>
                    <div>
                      <div className="font-semibold text-[#421F15]">Raw Data Preservation</div>
                      <div className="text-[#6E564C] mt-0.5">Retains original uploaded rows separately from normalized tables.</div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 flex flex-col items-center justify-center bg-[#FDF6E6] border border-[#E5D5C8] rounded-2xl px-6 py-8 lg:px-8 lg:py-10 shadow-[0_8px_28px_rgba(42,24,16,0.08)] text-center">
                  <img
                    src="./assets/numeriq_logo.jpg"
                    alt="NUMERIQ"
                    referrerPolicy="no-referrer"
                    className="w-full max-w-[300px] h-auto object-contain"
                  />
                  <div className="w-14 h-0.5 bg-[#C48A3A] rounded-full my-4" />
                  <p className="font-display text-base lg:text-lg font-semibold text-[#1B4332] leading-snug tracking-tight">
                    Every Number. Every Return.
                    <br />
                    Clearly Yours.
                  </p>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-[#7A5E4B] font-medium mt-2">
                    Precision Sales &amp; GST Intelligence
                  </p>
                </div>
              </div>
            </div>
          ) : activeNav === 'overview' ? (
            <OverviewView
              metrics={currentMetrics}
              kpis={kpis}
              hiddenKpis={settings.hiddenKpis}
              onToggleKpiVisibility={handleToggleKpiVisibility}
              onSelectKpi={setSelectedKpi}
              monthlySeries={monthlySeries}
              fullMonthlySeries={fullMonthlySeries}
              healthScore={healthScore}
              concentration={concentration}
              observations={observations}
              topStates={stateRows}
              topProducts={productRows}
              gstSlabs={gstSlabRows}
              chartType={settings.chartTypes.mainTrend || 'bar'}
              onChangeChartType={(t) =>
                handleSaveSettings({ ...settings, chartTypes: { ...settings.chartTypes, mainTrend: t } })
              }
              onDrillDown={handleDrillDown}
              onNavigate={(sec) => setActiveNav(sec)}
              anomalyCount={anomalies.filter((a) => a.status === 'open').length}
            />
          ) : activeNav === 'sales-analysis' ? (
            <SalesAnalysisView
              metrics={currentMetrics}
              monthlySeries={monthlySeries}
              states={stateRows}
              hsns={hsnRows}
              products={productRows}
              customers={customerRows}
              gstSlabs={gstSlabRows}
              onDrillDown={handleDrillDown}
            />
          ) : activeNav === 'returns-analysis' ? (
            <ReturnsAnalysisView
              metrics={currentMetrics}
              monthlySeries={monthlySeries}
              products={productRows}
              states={stateRows}
              hsns={hsnRows}
              onDrillDown={handleDrillDown}
            />
          ) : activeNav === 'state-analysis' ? (
            <StateAnalysisView
              states={stateRows}
              sales={filteredSales}
              returns={filteredReturns}
              onDrillDown={(t, v) => handleDrillDown(t, v)}
            />
          ) : activeNav === 'product-hsn-analysis' ? (
            <ProductHsnAnalysisView
              hsns={hsnRows}
              products={productRows}
              onDrillDown={(t, v) => handleDrillDown(t, v)}
            />
          ) : activeNav === 'segment-analysis' ? (
            <SegmentAnalysisView
              b2bRecords={b2bRecords}
              b2cSales={b2cSalesAll}
              b2cReturns={b2cReturnsAll}
              salesTypes={salesTypeRows}
              ecos={ecoRows}
              allSales={filteredSales}
              allReturns={filteredReturns}
              tcsConfig={tcsConfig}
              onDrillDown={(t, v) => handleDrillDown(t, v)}
              onGoToUpload={() => setActiveNav('data-management')}
              onLoadDemo={handleLoadDemo}
            />
          ) : activeNav === 'gstr2b-upload' ? (
            <Gstr2bUploadView
              b2bRecords={b2bRecords}
              defaultFy={settings.defaultFy || 'FY 2026-27'}
              sellerStateCode={sellerStateCode || ''}
              ledgerBalances={gstLedgerBalances}
              onSaveLedgerBalances={handleSaveGstLedgerBalances}
              onSaveAllB2bRecords={handleSaveB2b}
              onOpenGstr3b={() => {
                setGstReturnsInitialTab('gstr3b');
                setActiveNav('gst-returns');
              }}
            />
          ) : activeNav === 'gst-returns' ? (
            <GstReturnsView
              sales={filteredSales}
              returns={filteredReturns}
              b2bRecords={b2bRecords}
              selectedMonthKeys={filters.months}
              periodLabel={periodLabel}
              sellerGstin={settings.gstin}
              sellerStateCode={sellerStateCode || ''}
              tcsConfig={tcsConfig}
              ledgerBalances={gstLedgerBalances}
              onSaveLedgerBalances={handleSaveGstLedgerBalances}
              onOpenGstr2b={() => setActiveNav('gstr2b-upload')}
              initialTab={gstReturnsInitialTab}
            />
          ) : activeNav === 'time-analysis' ? (
            <TimeAnalysisView
              dailySeries={dailySeries}
              weeklySeries={weeklySeries}
              monthlySeries={monthlySeries}
              quarterlySeries={quarterlySeries}
              fySeries={fySeries}
              sales={filteredSales}
              returns={filteredReturns}
            />
          ) : activeNav === 'month-comparison' ? (
            <MonthComparisonView
              months={months}
              monthlySeries={fullMonthlySeries}
              observations={observations}
            />
          ) : activeNav === 'anomaly-detection' ? (
            <AnomalyDetectionView
              anomalies={anomalies}
              onUpdateStatus={handleUpdateAnomalyStatus}
            />
          ) : activeNav === 'forecasting' ? (
            <ForecastingView forecast={forecast} />
          ) : activeNav === 'transaction-explorer' ? (
            <TransactionExplorerView
              sales={filteredSales}
              returns={filteredReturns}
              allSalesIndex={allSalesIndex}
              months={months}
              initialSearch={explorerSeedSearch}
            />
          ) : activeNav === 'pdf-reports' ? (
            <PdfReportsView
              settings={settings}
              periodLabel={periodLabel}
              prevPeriodLabel={prevLabel}
              isDemoIncluded={hasDemoData}
              current={currentMetrics}
              previous={prevMetrics}
              sales={filteredSales}
              returns={filteredReturns}
              monthlySeries={fullMonthlySeries}
              weeklySeries={weeklySeries}
              states={stateRows}
              hsns={hsnRows}
              products={productRows}
              gstSlabs={gstSlabRows}
              salesTypes={salesTypeRows}
              ecos={ecoRows}
              anomalies={anomalies}
              healthScore={healthScore}
              concentration={concentration}
              observations={observations}
              aiInsights={null}
              b2bRecords={b2bRecords}
              selectedMonthKeys={filters.months}
              ledgerBalances={gstLedgerBalances}
            />
          ) : activeNav === 'data-management' ? (
            <DataManagementView
              months={months}
              defaultTaxMode={settings.defaultTaxMode}
              sellerGstin={settings.gstin}
              onSaveMultipleMonths={handleSaveMultipleMonths}
              onToggleArchive={handleToggleArchive}
              onDeleteMonth={handleDeleteMonth}
              onUpdateMonthEntries={handleUpdateMonthEntries}
              onDeleteMonthSheet={handleDeleteMonthSheet}
              onLoadDemo={handleLoadDemo}
              onRemoveDemo={handleRemoveDemo}
              b2bRecords={b2bRecords}
              onSaveB2b={handleSaveB2b}
              onUpdateB2bSheetEntries={handleUpdateB2bSheetEntries}
              onDeleteB2bSheet={handleDeleteB2bSheet}
              onClearB2b={handleClearB2b}
              onOpenB2bAnalysis={() => setActiveNav('segment-analysis')}
            />
          ) : (
            <SettingsView
              settings={settings}
              onSave={handleSaveSettings}
              savedViews={savedViews}
              onDeleteView={handleDeleteView}
              allKpiMeta={kpis.map((k) => ({ id: k.id, label: k.shortLabel }))}
              onOpenSetupWizard={() => {
                setWizardDismissed(false);
                setWizardStartStep(2);
                setWizardOpen(true);
              }}
            />
          )}
        </main>
      </div>

      {/* KPI Detail Drawer */}
      {selectedKpi && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setSelectedKpi(null)}
        >
          <div
            className="bg-[#FAF5F0] border border-[#E5D5C8] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-[#6E5A51] capitalize">{selectedKpi.category} metric</div>
                <h3 className="font-display text-lg font-bold text-[#421F15]">{selectedKpi.label}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedKpi(null)}
                className="text-[#9C867B] hover:text-[#241814]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="font-mono text-3xl font-bold text-[#1B4332] tabular-nums">
              {selectedKpi.format === 'currency'
                ? formatINR(selectedKpi.current)
                : selectedKpi.format === 'percent'
                ? formatPercent(selectedKpi.current, selectedKpi.id === 'netGrowthPct')
                : formatNumber(selectedKpi.current)}
            </div>
            <p className="text-xs text-[#59443B] leading-relaxed">{selectedKpi.subtitle}</p>
            <div className="bg-white border border-[#E5D5C8] rounded-lg p-3 text-xs text-[#421F15] font-mono tabular-nums">
              {selectedKpi.breakdownNote}
            </div>
            {selectedKpi.previous !== null && (
              <div className="text-xs text-slate-600 flex justify-between pt-2 border-t border-slate-100">
                <span>Prior period ({prevLabel}):</span>
                <span className="font-mono tabular-nums font-medium">
                  {selectedKpi.format === 'currency'
                    ? formatINR(selectedKpi.previous)
                    : selectedKpi.format === 'percent'
                    ? formatPercent(selectedKpi.previous)
                    : formatNumber(selectedKpi.previous)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
