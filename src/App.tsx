import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  ChevronRight,
  Compass,
  Database,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  Layers,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Package,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { auth, formatFirebaseError, googleProvider, testConnection } from './lib/firebase';
import {
  DEFAULT_SETTINGS,
  deleteMonthDataset,
  deleteSavedView,
  loadAllMonths,
  loadAnomalyReviews,
  loadSavedViews,
  loadUserSettings,
  saveAnomalyReview,
  saveCustomView,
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
import { generateDemoDatasets } from './lib/demoData';
import { formatINR, formatNumber, formatPercent, getMonthLabel } from './lib/format';
import type {
  AiInsightsPayload,
  AnomalyStatus,
  ChatMessage,
  FilterState,
  KpiMetric,
  MonthDataset,
  NavSection,
  SavedView,
  UserSettings,
} from './types/sales';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FilterBar } from './components/FilterBar';
import { DataManagementView } from './components/DataManagementView';
import {
  NetSalesView,
  OverviewView,
  ReturnsAnalysisView,
  SalesAnalysisView,
} from './components/OverviewAndCoreViews';
import {
  HsnAnalysisView,
  ProductAnalysisView,
  StateAnalysisView,
  TimeAnalysisView,
} from './components/DimensionViews';
import {
  AnomalyDetectionView,
  ForecastingView,
  ManagementInsightsView,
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
      { id: 'sales-analysis', label: 'Sales Analysis', icon: BarChart3 },
      { id: 'returns-analysis', label: 'Sales Returns', icon: RotateCcw },
      { id: 'net-sales', label: 'Net Sales', icon: Compass },
    ],
  },
  {
    label: 'Dimensions',
    items: [
      { id: 'state-analysis', label: 'State-Wise', icon: MapPin },
      { id: 'hsn-analysis', label: 'HSN-Wise', icon: Layers },
      { id: 'product-analysis', label: 'Product Analysis', icon: Package },
      { id: 'time-analysis', label: 'Time Analysis', icon: CalendarClock },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { id: 'month-comparison', label: 'Month Comparison', icon: GitCompareArrows },
      { id: 'management-insights', label: 'Mgmt. Insights', icon: Sparkles },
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

function DashboardApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [months, setMonths] = useState<MonthDataset[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [anomalyReviews, setAnomalyReviews] = useState<Record<string, { status: AnomalyStatus; note?: string }>>({});
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);

  // Transient UI state
  const [selectedKpi, setSelectedKpi] = useState<KpiMetric | null>(null);
  const [explorerSeedSearch, setExplorerSeedSearch] = useState('');

  // AI State
  const [aiInsights, setAiInsights] = useState<AiInsightsPayload | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');

  const loadWorkspaceData = async (u: User, retryOnPerm = true) => {
    setLoadingData(true);
    setAuthError('');
    try {
      // Ensure Firebase ID token is propagated before firing Firestore queries right after popup login
      await u.getIdToken();
      const [loadedMonths, loadedSettings, loadedReviews, loadedViews] = await Promise.all([
        loadAllMonths(u.uid),
        loadUserSettings(u.uid),
        loadAnomalyReviews(u.uid),
        loadSavedViews(u.uid),
      ]);
      setMonths(loadedMonths);
      setSettings(loadedSettings);
      setAnomalyReviews(loadedReviews);
      setSavedViews(loadedViews);
    } catch (err) {
      const friendly = formatFirebaseError(err);
      if (retryOnPerm && friendly.isPermissionDenied) {
        try {
          await u.getIdToken(true);
          const [loadedMonths, loadedSettings, loadedReviews, loadedViews] = await Promise.all([
            loadAllMonths(u.uid),
            loadUserSettings(u.uid),
            loadAnomalyReviews(u.uid),
            loadSavedViews(u.uid),
          ]);
          setMonths(loadedMonths);
          setSettings(loadedSettings);
          setAnomalyReviews(loadedReviews);
          setSavedViews(loadedViews);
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
    setSavedViews([]);
    setAnomalyReviews({});
    setSettings(DEFAULT_SETTINGS);
    setAiInsights(null);
    setChatMessages([]);
    setActiveNav('overview');
  };

  // ================= CENTRALIZED CALCULATION LAYER =================
  const { sales: allSales, returns: allReturns } = useMemo(
    () => flattenDatasets(months, filters.includeArchived),
    [months, filters.includeArchived]
  );

  const filterOptions = useMemo(
    () => getFilterOptions(allSales, allReturns),
    [allSales, allReturns]
  );

  const allSalesIndex = useMemo(() => buildSalesInvoiceIndex(allSales), [allSales]);

  const filteredSales = useMemo(() => applyFilters(allSales, filters), [allSales, filters]);
  const filteredReturns = useMemo(() => applyFilters(allReturns, filters), [allReturns, filters]);

  const { prevSales, prevReturns, prevLabel } = useMemo(
    () => getPreviousPeriodSlices(months, filters),
    [months, filters]
  );

  const prevMetrics = useMemo(
    () => (prevSales.length > 0 || prevReturns.length > 0 ? computePeriodMetrics(prevSales, prevReturns, allSalesIndex) : null),
    [prevSales, prevReturns, allSalesIndex]
  );

  const currentMetrics = useMemo(
    () => computePeriodMetrics(filteredSales, filteredReturns, allSalesIndex, prevMetrics?.netInvoice ?? null),
    [filteredSales, filteredReturns, allSalesIndex, prevMetrics]
  );

  const dailySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'daily'), [filteredSales, filteredReturns]);
  const weeklySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'weekly'), [filteredSales, filteredReturns]);
  const monthlySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'monthly'), [filteredSales, filteredReturns]);
  const fullMonthlySeries = useMemo(() => buildTimeSeries(allSales, allReturns, 'monthly'), [allSales, allReturns]);
  const quarterlySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'quarterly'), [filteredSales, filteredReturns]);
  const fySeries = useMemo(() => buildTimeSeries(filteredSales, filteredReturns, 'fy'), [filteredSales, filteredReturns]);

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

  const hasDemoData = months.some((m) => m.isDemo);
  const hasData = months.length > 0 && (allSales.length > 0 || allReturns.length > 0);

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

  // Build concise verified summary payload for server-side Gemini AI
  const buildAiContext = () => ({
    periodLabel,
    comparisonPeriod: prevLabel,
    isDemoData: hasDemoData,
    metrics: {
      grossInvoiceValue: currentMetrics.grossInvoice,
      grossTaxableSales: currentMetrics.grossTaxable,
      grossGstCollected: currentMetrics.grossGst,
      salesReturnsInvoiceValue: currentMetrics.returnInvoice,
      salesReturnsTaxable: currentMetrics.returnTaxable,
      gstReversedOnReturns: currentMetrics.returnGst,
      netSalesInvoiceValue: currentMetrics.netInvoice,
      netTaxableSales: currentMetrics.netTaxable,
      netGst: currentMetrics.netGst,
      salesQuantity: currentMetrics.grossQty,
      returnQuantity: currentMetrics.returnQty,
      netQuantity: currentMetrics.netQty,
      salesInvoices: currentMetrics.salesInvoiceCount,
      returnCreditNotes: currentMetrics.returnTxnCount,
      avgInvoiceValue: currentMetrics.avgInvoiceValue,
      periodReturnPct: currentMetrics.periodReturnPct,
      cohortReturnPct: currentMetrics.cohortReturnPct,
      cohortMatchedReturns: currentMetrics.cohortMatchedReturns,
      unmatchedReturns: currentMetrics.unmatchedReturns,
      netSalesGrowthPct: currentMetrics.netSalesGrowthPct,
    },
    previousPeriodMetrics: prevMetrics
      ? {
          grossInvoiceValue: prevMetrics.grossInvoice,
          returnInvoiceValue: prevMetrics.returnInvoice,
          netInvoiceValue: prevMetrics.netInvoice,
          periodReturnPct: prevMetrics.periodReturnPct,
        }
      : null,
    monthlyTrend: fullMonthlySeries.slice(-12).map((m) => ({
      month: m.label,
      gross: m.grossInvoice,
      returns: m.returnInvoice,
      net: m.netInvoice,
      returnPct: m.returnPct,
      momGrowthPct: m.momGrowthPct,
    })),
    topStates: stateRows.slice(0, 8).map((s) => ({
      state: s.label,
      net: s.netInvoice,
      gross: s.grossInvoice,
      returns: s.returnInvoice,
      sharePct: s.contributionPct,
      returnPct: s.periodReturnPct,
      growthPct: s.growthPct,
    })),
    topProducts: productRows.slice(0, 10).map((p) => ({
      product: p.label,
      gross: p.grossInvoice,
      returns: p.returnInvoice,
      net: p.netInvoice,
      returnPct: p.periodReturnPct,
      prevReturnPct: p.prevReturnPct,
      sharePct: p.contributionPct,
      growthPct: p.growthPct,
    })),
    highestReturnProducts: [...productRows]
      .sort((a, b) => b.periodReturnPct - a.periodReturnPct)
      .slice(0, 5)
      .map((p) => ({ product: p.label, returnPct: p.periodReturnPct, returnValue: p.returnInvoice, grossValue: p.grossInvoice })),
    topHsn: hsnRows.slice(0, 8).map((h) => ({
      hsn: h.label,
      netTaxable: h.netTaxable,
      returnPct: h.periodReturnPct,
      growthPct: h.growthPct,
      sharePct: h.contributionPct,
    })),
    concentration,
    topAnomalies: anomalies.slice(0, 8).map((a) => ({
      severity: a.severity,
      title: a.title,
      ref: a.entityRef,
      reason: a.reason,
      impactInr: a.financialImpact,
      status: a.status,
    })),
  });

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
    setMonths((prev) => {
      const nonDemo = prev.filter((m) => !m.isDemo);
      const existingKeys = new Set(nonDemo.map((m) => m.monthKey));
      const merged = [...nonDemo, ...demoMonths.filter((d) => !existingKeys.has(d.monthKey))];
      return merged.sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    });
    setFilters(DEFAULT_FILTERS);
    if (user) {
      setLoadingData(true);
      try {
        for (const dm of demoMonths) {
          await saveMonthDataset(user.uid, dm);
        }
      } finally {
        setLoadingData(false);
      }
    }
  };

  const handleRemoveDemo = async () => {
    const demoKeys = months.filter((m) => m.isDemo).map((m) => m.monthKey);
    setMonths((prev) => prev.filter((m) => !m.isDemo));
    if (user) {
      for (const mk of demoKeys) {
        await deleteMonthDataset(user.uid, mk);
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
    if (user) {
      await saveUserSettings(user.uid, next);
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

  const handleDrillDown = (type: 'state' | 'product' | 'hsn' | 'invoice', value: string) => {
    if (type === 'state') {
      setFilters((f) => ({ ...f, states: [value] }));
      setExplorerSeedSearch('');
    } else if (type === 'product') {
      setFilters((f) => ({ ...f, products: [value] }));
      setExplorerSeedSearch('');
    } else if (type === 'hsn') {
      setFilters((f) => ({ ...f, hsnCodes: [value] }));
      setExplorerSeedSearch('');
    } else {
      setExplorerSeedSearch(value);
    }
    setActiveNav('transaction-explorer');
  };

  // ================= AI HANDLERS =================
  const handleGenerateInsights = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const resp = await fetch('/api/ai/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessContext: buildAiContext() }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('AI insights require the backend server and are unavailable on static hosting (such as GitHub Pages).');
      }
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate AI insights.');
      setAiInsights(data as AiInsightsPayload);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI analysis service.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSendChat = async (question: string) => {
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);
    setChatError('');
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          history: chatMessages.slice(-6),
          businessContext: buildAiContext(),
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('AI Q&A requires the backend server and is unavailable on static hosting (such as GitHub Pages).');
      }
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to answer question.');
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: data.answer,
          timestamp: data.timestamp || new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to answer question right now.');
    } finally {
      setChatLoading(false);
    }
  };

  const activeNavMeta = ALL_NAV_ITEMS.find((i) => i.id === activeNav);
  const showGlobalFilter =
    hasData &&
    !['data-management', 'settings'].includes(activeNav);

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
            <div className="w-8 h-8 rounded-lg bg-[#1B4332] border border-[#2D6A4F] text-[#F5ECE5] flex items-center justify-center font-display font-bold text-xs shrink-0 shadow-sm tracking-wider">
              SI
            </div>
            <span className="font-display font-bold text-sm text-[#FAF5F0] tracking-wide truncate">
              Sales Intelligence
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
            <div className="text-xs text-[#E5D5C8]/75 px-2 py-1">Checking account...</div>
          ) : user ? (
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#FAF5F0] truncate">{user.displayName || 'Account'}</div>
                <div className="text-[11px] text-[#E5D5C8]/75 truncate">{user.email}</div>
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
                {settings.companyName}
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
          {!hasData && activeNav !== 'data-management' && activeNav !== 'settings' ? (
            <div className="bg-[#F5ECE5] border border-[#E5D5C8] shadow-[0_6px_22px_rgba(42,24,16,0.08)] rounded-2xl p-8 lg:p-12 max-w-3xl mx-auto mt-6">
              <div className="max-w-xl">
                <h1 className="font-display text-2xl font-bold text-[#421F15]">
                  Sales Intelligence &amp; Management Decision Support
                </h1>
                <p className="text-sm text-[#59443B] mt-2 leading-relaxed">
                  Upload your monthly Excel sales and sales return registers to automatically reconcile taxable value, CGST/SGST/IGST, cohort return percentages, state &amp; HSN contributions, anomalies, AI management insights, and board-ready PDF reports.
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

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-100 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">GST-Accurate Separation</div>
                    <div className="text-slate-500 mt-0.5">Taxable value, CGST/SGST/IGST, and invoice totals never mixed.</div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">Cohort Return Tracking</div>
                    <div className="text-slate-500 mt-0.5">Matches credit notes back to original invoices across months.</div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">Raw Data Preservation</div>
                    <div className="text-slate-500 mt-0.5">Retains original uploaded rows separately from normalized tables.</div>
                  </div>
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
          ) : activeNav === 'net-sales' ? (
            <NetSalesView
              metrics={currentMetrics}
              monthlySeries={monthlySeries}
              states={stateRows}
              hsns={hsnRows}
            />
          ) : activeNav === 'state-analysis' ? (
            <StateAnalysisView
              states={stateRows}
              sales={filteredSales}
              returns={filteredReturns}
              onDrillDown={(t, v) => handleDrillDown(t, v)}
            />
          ) : activeNav === 'hsn-analysis' ? (
            <HsnAnalysisView
              hsns={hsnRows}
              onDrillDown={(t, v) => handleDrillDown(t, v)}
            />
          ) : activeNav === 'product-analysis' ? (
            <ProductAnalysisView
              products={productRows}
              onDrillDown={(t, v) => handleDrillDown(t, v)}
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
          ) : activeNav === 'management-insights' ? (
            <ManagementInsightsView
              insights={aiInsights}
              loading={aiLoading}
              error={aiError}
              onGenerate={handleGenerateInsights}
              chatMessages={chatMessages}
              chatLoading={chatLoading}
              chatError={chatError}
              onSendQuestion={handleSendChat}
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
              anomalies={anomalies}
              healthScore={healthScore}
              concentration={concentration}
              observations={observations}
              aiInsights={aiInsights}
            />
          ) : activeNav === 'data-management' ? (
            <DataManagementView
              months={months}
              defaultTaxMode={settings.defaultTaxMode}
              sellerGstin={settings.gstin}
              onSaveMultipleMonths={handleSaveMultipleMonths}
              onToggleArchive={handleToggleArchive}
              onDeleteMonth={handleDeleteMonth}
              onLoadDemo={handleLoadDemo}
              onRemoveDemo={handleRemoveDemo}
            />
          ) : (
            <SettingsView
              settings={settings}
              onSave={handleSaveSettings}
              savedViews={savedViews}
              onDeleteView={handleDeleteView}
              allKpiMeta={kpis.map((k) => ({ id: k.id, label: k.shortLabel }))}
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
