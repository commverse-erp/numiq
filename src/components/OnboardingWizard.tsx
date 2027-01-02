import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Database,
  LogIn,
  Plus,
  Store,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { TaxMode, UserSettings } from '../types/sales';
import { INDIA_STATES } from '../lib/indiaGeo';

interface OnboardingWizardProps {
  user: User | null;
  signingIn: boolean;
  initialSettings: UserSettings;
  onSignIn: () => Promise<void>;
  onComplete: (settings: UserSettings, nextAction: 'upload' | 'demo' | 'dashboard') => Promise<void>;
  onClose?: () => void;
  startStep?: 1 | 2 | 3 | 4;
}

const FY_OPTIONS = ['FY 2024-25', 'FY 2025-26', 'FY 2026-27', 'FY 2027-28'];
const CHANNEL_OPTIONS = ['Direct B2B', 'Direct B2C', 'E-commerce B2C'];
const DEFAULT_ECO_OPTIONS = ['Meesho', 'Amazon', 'Flipkart', 'Myntra', 'Ajio', 'Direct'];
const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  user,
  signingIn,
  initialSettings,
  onSignIn,
  onComplete,
  onClose,
  startStep = 1,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(startStep);
  const [saving, setSaving] = useState(false);

  // Step 2: Company Master draft
  const [companyName, setCompanyName] = useState(
    initialSettings.companyName && !/^(numiq|numeriq)$/i.test(initialSettings.companyName.trim())
      ? initialSettings.companyName
      : ''
  );
  const [hasGstin, setHasGstin] = useState(Boolean(initialSettings.gstin) || !initialSettings.businessState);
  const [gstin, setGstin] = useState(initialSettings.gstin || '');
  const [businessState, setBusinessState] = useState(initialSettings.businessState || '');
  const [businessStateCode, setBusinessStateCode] = useState(initialSettings.businessStateCode || '');
  const [defaultFy, setDefaultFy] = useState(initialSettings.defaultFy || 'FY 2025-26');
  const [autoCalculateTcs, setAutoCalculateTcs] = useState(initialSettings.autoCalculateTcs ?? true);
  const [tcsRateInput, setTcsRateInput] = useState(String(initialSettings.tcsRate ?? 0.5));
  const [companyError, setCompanyError] = useState('');

  // Step 3: Sales Master draft
  const [activeChannels, setActiveChannels] = useState<string[]>(
    initialSettings.activeChannels?.length ? initialSettings.activeChannels : ['Direct B2B', 'Direct B2C', 'E-commerce B2C']
  );
  const [activeEcos, setActiveEcos] = useState<string[]>(
    initialSettings.activeEcos?.length ? initialSettings.activeEcos : ['Meesho', 'Amazon', 'Flipkart', 'Direct']
  );
  const [customEco, setCustomEco] = useState('');
  const [defaultSalesType, setDefaultSalesType] = useState(initialSettings.defaultSalesType || 'E-commerce B2C');
  const [defaultEco, setDefaultEco] = useState(initialSettings.defaultEco || 'Meesho');
  const [defaultTaxMode, setDefaultTaxMode] = useState<TaxMode>(initialSettings.defaultTaxMode || 'exclusive');
  const [trackedGstRates, setTrackedGstRates] = useState<number[]>(
    initialSettings.trackedGstRates?.length ? initialSettings.trackedGstRates : [0, 5, 12, 18, 28]
  );

  // Auto-resolve state from GSTIN first 2 digits
  const detectedState = useMemo(() => {
    const clean = gstin.trim().toUpperCase();
    if (clean.length >= 2 && /^\d{2}/.test(clean)) {
      const code = clean.slice(0, 2);
      return INDIA_STATES.find((s) => s.code === code) || null;
    }
    return null;
  }, [gstin]);

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
    setGstin(upper);
    if (upper.length >= 2 && /^\d{2}/.test(upper)) {
      const st = INDIA_STATES.find((s) => s.code === upper.slice(0, 2));
      if (st) {
        setBusinessState(st.name);
        setBusinessStateCode(st.code);
      }
    }
    if (companyError) setCompanyError('');
  };

  const handleStateSelect = (name: string) => {
    setBusinessState(name);
    const st = INDIA_STATES.find((s) => s.name === name);
    setBusinessStateCode(st?.code || '');
    if (companyError) setCompanyError('');
  };

  const validateCompanyMaster = (): boolean => {
    if (!companyName.trim()) {
      setCompanyError('Please enter your Company / Business Name.');
      return false;
    }
    if (hasGstin) {
      const cleanGstin = gstin.trim().toUpperCase();
      if (!cleanGstin) {
        setCompanyError('Enter your 15-character GSTIN, or switch to "No GSTIN (Unregistered)" and select your State.');
        return false;
      }
      if (!GSTIN_REGEX.test(cleanGstin)) {
        setCompanyError('Please enter a valid 15-character GSTIN (e.g. 27AABCS1429B1Z5), or switch to unregistered.');
        return false;
      }
      if (!detectedState && !businessState) {
        setCompanyError('GSTIN state prefix is unrecognized. Please select your business state.');
        return false;
      }
    } else {
      if (!businessState) {
        setCompanyError('State is mandatory when you do not have a GSTIN.');
        return false;
      }
    }
    if (autoCalculateTcs) {
      const rate = Number(tcsRateInput);
      if (!Number.isFinite(rate) || rate < 0 || rate > 28) {
        setCompanyError('Enter a valid TCS rate between 0% and 28% (typically 0.5%).');
        return false;
      }
    }
    setCompanyError('');
    return true;
  };

  const toggleItem = (list: string[], val: string, setter: (next: string[]) => void) => {
    if (list.includes(val)) {
      if (list.length > 1) setter(list.filter((x) => x !== val));
    } else {
      setter([...list, val]);
    }
  };

  const toggleGstRate = (rate: number) => {
    if (trackedGstRates.includes(rate)) {
      if (trackedGstRates.length > 1) setTrackedGstRates(trackedGstRates.filter((r) => r !== rate));
    } else {
      setTrackedGstRates([...trackedGstRates, rate].sort((a, b) => a - b));
    }
  };

  const addCustomEco = () => {
    const clean = customEco.trim();
    if (!clean) return;
    if (!activeEcos.some((e) => e.toLowerCase() === clean.toLowerCase())) {
      setActiveEcos([...activeEcos, clean]);
    }
    setCustomEco('');
  };

  const buildFinalSettings = (): UserSettings => {
    const cleanGstin = hasGstin ? gstin.trim().toUpperCase() : '';
    const finalState = detectedState?.name || businessState;
    const finalCode = detectedState?.code || businessStateCode;
    const parsedRate = Number(tcsRateInput);
    return {
      ...initialSettings,
      companyName: companyName.trim(),
      gstin: cleanGstin,
      businessState: finalState,
      businessStateCode: finalCode,
      defaultFy: defaultFy || 'FY 2025-26',
      autoCalculateTcs,
      tcsRate: Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= 28 ? parsedRate : 0.5,
      defaultSalesType,
      defaultEco,
      activeChannels,
      activeEcos,
      trackedGstRates,
      defaultTaxMode,
      onboardingCompleted: true,
    };
  };

  const handleFinish = async (action: 'upload' | 'demo' | 'dashboard') => {
    setSaving(true);
    try {
      await onComplete(buildFinalSettings(), action);
    } finally {
      setSaving(false);
    }
  };

  const stepsMeta = [
    { num: 1, title: 'Account' },
    { num: 2, title: 'Company Master' },
    { num: 3, title: 'Sales Master' },
    { num: 4, title: 'Upload Data' },
  ] as const;

  const finalSettingsPreview = buildFinalSettings();

  return (
    <div className="min-h-screen bg-[#EFE4D9] flex items-center justify-center p-4 lg:p-8">
      <div className="w-full max-w-2xl bg-[#FAF5F0] border border-[#DFCEBE] rounded-2xl shadow-[0_18px_50px_rgba(42,24,16,0.12)] overflow-hidden">
        {/* Header Bar */}
        <div className="bg-[#421F15] text-[#FAF5F0] px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-[#FDF8EE] rounded-lg px-2 py-1 shrink-0">
              <img
                src="./assets/numeriq_logo.jpg"
                alt="NUMERIQ"
                referrerPolicy="no-referrer"
                className="h-8 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="font-display text-lg font-bold tracking-wide leading-tight">NUMERIQ Workspace Setup</div>
              <div className="text-[11px] text-[#E5D5C8] truncate">Set up your business profile in under a minute</div>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#E5D5C8] hover:text-white hover:bg-[#5C2E21]"
              aria-label="Close setup wizard"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Stepper Progress */}
        <div className="px-6 py-3.5 bg-[#F5ECE5] border-b border-[#E5D5C8]">
          <div className="flex items-center justify-between gap-2">
            {stepsMeta.map((s, idx) => {
              const active = step === s.num;
              const done = step > s.num;
              return (
                <React.Fragment key={s.num}>
                  <button
                    type="button"
                    onClick={() => {
                      if (s.num < step) setStep(s.num);
                    }}
                    disabled={s.num > step}
                    className="flex items-center gap-2 text-left shrink-0 disabled:cursor-default"
                  >
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center transition-colors ${
                        done
                          ? 'bg-[#1B4332] text-white'
                          : active
                          ? 'bg-[#5C2E21] text-white'
                          : 'bg-[#E5D5C8] text-[#6E5A51]'
                      }`}
                    >
                      {done ? <Check className="w-3.5 h-3.5" /> : s.num}
                    </span>
                    <span
                      className={`hidden sm:inline text-xs font-semibold ${
                        active ? 'text-[#421F15]' : done ? 'text-[#1B4332]' : 'text-[#8C756A]'
                      }`}
                    >
                      {s.title}
                    </span>
                  </button>
                  {idx < stepsMeta.length - 1 && (
                    <div className={`flex-1 h-0.5 rounded ${step > s.num ? 'bg-[#1B4332]' : 'bg-[#E0D0C2]'}`} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Step Content */}
        <div className="p-6 lg:p-7">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#421F15]">Welcome to NUMERIQ</h2>
                <p className="text-sm text-[#59443B] mt-1">
                  Choose whether to sign in with Google to save your data privately in the cloud, or continue right away without signing in.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white border-2 border-[#1B4332]/25 hover:border-[#1B4332] rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-[#EEF6F0] text-[#1B4332] flex items-center justify-center mb-3">
                      {user ? <UserCheck className="w-5 h-5" /> : <LogIn className="w-5 h-5" />}
                    </div>
                    <h3 className="text-sm font-bold text-[#241814]">
                      {user ? 'Signed in with Google' : 'Sign in with Google'}
                    </h3>
                    <p className="text-xs text-[#6E5A51] mt-1 leading-relaxed">
                      {user
                        ? `Connected as ${user.email}. Your Company Master, monthly sheets, and reports sync automatically.`
                        : 'Save your Company Master, uploaded monthly Excel/B2B sheets, and PDF preferences privately across devices.'}
                    </p>
                  </div>
                  {user ? (
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="h-9 px-4 w-full inline-flex items-center justify-center gap-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#122E22]"
                    >
                      Continue to Company Master
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await onSignIn();
                      }}
                      disabled={signingIn}
                      className="h-9 px-4 w-full inline-flex items-center justify-center gap-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#122E22] disabled:opacity-60"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      {signingIn ? 'Signing in...' : 'Sign in with Google'}
                    </button>
                  )}
                </div>

                <div className="bg-white border border-[#DFCEBE] hover:border-[#5C2E21] rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-[#F5ECE5] text-[#5C2E21] flex items-center justify-center mb-3">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <h3 className="text-sm font-bold text-[#241814]">Use Without Signing In</h3>
                    <p className="text-xs text-[#6E5A51] mt-1 leading-relaxed">
                      Start immediately in guest mode. Your Company Master and Sales Master preferences stay saved in this browser, and you can sign in anytime later.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="h-9 px-4 w-full inline-flex items-center justify-center gap-2 text-xs font-semibold bg-white border border-[#C9B3A1] text-[#421F15] rounded-lg hover:bg-[#F5ECE5]"
                  >
                    Continue as Guest
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#421F15]">Company Master</h2>
                <p className="text-xs text-[#6E5A51] mt-0.5">
                  Company Name and GSTIN are required (if you don&apos;t have a GSTIN, selecting your State is mandatory). Everything else is optional.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#241814] mb-1">
                    Company / Business Name <span className="text-[#8E3B2E]">*</span>
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => {
                      setCompanyName(e.target.value);
                      if (companyError) setCompanyError('');
                    }}
                    placeholder="e.g. Shreeji Apparel Pvt. Ltd."
                    className="w-full h-10 px-3 text-sm bg-white border border-[#D6C1B0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>

                {/* GSTIN Toggle */}
                <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#241814]">
                      GST Registration <span className="text-[#8E3B2E]">*</span>
                    </span>
                    <div className="inline-flex p-0.5 bg-[#F5ECE5] border border-[#E5D5C8] rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setHasGstin(true);
                          setCompanyError('');
                        }}
                        className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                          hasGstin ? 'bg-[#1B4332] text-white' : 'text-[#59443B]'
                        }`}
                      >
                        I have GSTIN
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHasGstin(false);
                          setGstin('');
                          setCompanyError('');
                        }}
                        className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                          !hasGstin ? 'bg-[#5C2E21] text-white' : 'text-[#59443B]'
                        }`}
                      >
                        No GSTIN (Unregistered)
                      </button>
                    </div>
                  </div>

                  {hasGstin ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#59443B] mb-1">
                          GSTIN (15 characters) <span className="text-[#8E3B2E]">*</span>
                        </label>
                        <input
                          type="text"
                          value={gstin}
                          onChange={(e) => handleGstinChange(e.target.value)}
                          placeholder="e.g. 27AABCS1429B1Z5"
                          className="w-full h-9 px-3 text-sm font-mono bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                        />
                        {detectedState && (
                          <div className="text-[11px] text-[#1B4332] font-medium mt-1">
                            Detected state: {detectedState.name} ({detectedState.code})
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#59443B] mb-1">
                          State (auto-filled from GSTIN)
                        </label>
                        <select
                          value={businessState}
                          onChange={(e) => handleStateSelect(e.target.value)}
                          className="w-full h-9 px-3 text-sm bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                        >
                          <option value="">Select state...</option>
                          {INDIA_STATES.map((s) => (
                            <option key={s.code} value={s.name}>
                              {s.name} ({s.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#59443B] mb-1">
                        Business State <span className="text-[#8E3B2E]">*</span>
                      </label>
                      <select
                        value={businessState}
                        onChange={(e) => handleStateSelect(e.target.value)}
                        className="w-full h-9 px-3 text-sm bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      >
                        <option value="">Select your state...</option>
                        {INDIA_STATES.map((s) => (
                          <option key={s.code} value={s.name}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Optional Fields: FY & Automatic TCS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
                    <label className="block text-xs font-semibold text-[#241814] mb-1">
                      Default Financial Year <span className="font-normal text-[#8C756A]">(Optional)</span>
                    </label>
                    <select
                      value={defaultFy}
                      onChange={(e) => setDefaultFy(e.target.value)}
                      className="w-full h-9 px-3 text-sm bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg"
                    >
                      {FY_OPTIONS.map((fy) => (
                        <option key={fy} value={fy}>{fy}</option>
                      ))}
                    </select>
                  </div>

                  <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#241814]">
                        Auto-Calculate TCS? <span className="font-normal text-[#8C756A]">(Optional)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setAutoCalculateTcs((v) => !v)}
                        className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full transition-colors ${
                          autoCalculateTcs ? 'bg-[#1B4332] text-white' : 'bg-[#E5D5C8] text-[#59443B]'
                        }`}
                      >
                        {autoCalculateTcs ? 'Yes' : 'No'}
                      </button>
                    </div>
                    {autoCalculateTcs ? (
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] text-[#59443B] whitespace-nowrap">TCS Rate (%):</label>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          max="28"
                          value={tcsRateInput}
                          onChange={(e) => setTcsRateInput(e.target.value)}
                          className="w-24 h-8 px-2.5 text-xs font-mono bg-[#FAF5F0] border border-[#D6C1B0] rounded-md"
                        />
                        <span className="text-[10.5px] text-[#6E5A51]">Default 0.5%</span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#6E5A51]">TCS will show ₹0 across all reports.</div>
                    )}
                    <div className="text-[10.5px] text-[#8A5B1F] leading-snug">
                      Applied <strong>only</strong> to taxable E-Commerce Operator (ECO) sales. B2B, Direct sales, and GST-exempt (0%) goods carry ₹0 TCS.
                    </div>
                  </div>
                </div>
              </div>

              {companyError && (
                <div className="bg-[#FBF1EE] border border-[#EBBDB2] text-[#8E3B2E] text-xs px-3.5 py-2.5 rounded-lg font-medium">
                  {companyError}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-[#E5D5C8]">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#59443B] hover:bg-[#EFE4D9] rounded-lg"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (validateCompanyMaster()) setStep(3);
                  }}
                  className="h-9 px-5 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#122E22]"
                >
                  Next: Sales Master
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#421F15]">Sales Master</h2>
                <p className="text-xs text-[#6E5A51] mt-0.5">
                  Configure your active sales channels, marketplaces (ECOs), tax mode, and GST slabs. All settings can be edited anytime in Settings.
                </p>
              </div>

              <div className="space-y-3.5">
                {/* Active Sales Types */}
                <div className="bg-white border border-[#E5D5C8] rounded-xl p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#241814] mb-2">
                    <Store className="w-3.5 h-3.5 text-[#1B4332]" />
                    Sales Channels You Deal In
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {CHANNEL_OPTIONS.map((ch) => {
                      const active = activeChannels.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => toggleItem(activeChannels, ch, setActiveChannels)}
                          className={`px-3 py-1.5 text-xs rounded-lg border font-medium transition-colors ${
                            active
                              ? 'bg-[#1B4332] text-white border-[#1B4332]'
                              : 'bg-[#FAF5F0] text-[#59443B] border-[#D6C1B0]'
                          }`}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active ECO Marketplaces */}
                <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-[#241814]">Marketplaces / ECO Platforms</div>
                  <div className="flex flex-wrap gap-2">
                    {Array.from(new Set([...DEFAULT_ECO_OPTIONS, ...activeEcos])).map((eco) => {
                      const active = activeEcos.includes(eco);
                      return (
                        <button
                          key={eco}
                          type="button"
                          onClick={() => toggleItem(activeEcos, eco, setActiveEcos)}
                          className={`px-3 py-1 text-xs rounded-lg border font-medium transition-colors ${
                            active
                              ? 'bg-[#5C2E21] text-white border-[#5C2E21]'
                              : 'bg-[#FAF5F0] text-[#59443B] border-[#D6C1B0]'
                          }`}
                        >
                          {eco}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customEco}
                      onChange={(e) => setCustomEco(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomEco();
                        }
                      }}
                      placeholder="Add another ECO (e.g. Nykaa, Jiomart)..."
                      className="flex-1 h-8 px-2.5 text-xs bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={addCustomEco}
                      className="h-8 px-3 inline-flex items-center gap-1 text-xs font-semibold bg-[#F5ECE5] border border-[#D6C1B0] text-[#421F15] rounded-lg hover:bg-[#EFE4D9]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                </div>

                {/* Defaults & GST Slabs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#59443B] mb-1">Default Sales Type</label>
                      <select
                        value={defaultSalesType}
                        onChange={(e) => setDefaultSalesType(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg"
                      >
                        {activeChannels.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#59443B] mb-1">Default ECO / Platform</label>
                      <select
                        value={defaultEco}
                        onChange={(e) => setDefaultEco(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg"
                      >
                        {activeEcos.map((e) => (
                          <option key={e} value={e}>{e}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#59443B] mb-1">Default Upload Tax Mode</label>
                      <select
                        value={defaultTaxMode}
                        onChange={(e) => setDefaultTaxMode(e.target.value as TaxMode)}
                        className="w-full h-8 px-2.5 text-xs bg-[#FAF5F0] border border-[#D6C1B0] rounded-lg"
                      >
                        <option value="exclusive">Exclusive of GST (Taxable Value)</option>
                        <option value="inclusive">Inclusive of GST (Gross Invoice)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#59443B] mb-1">GST Slabs Used</label>
                      <div className="flex flex-wrap gap-1.5">
                        {GST_RATE_OPTIONS.map((rate) => {
                          const on = trackedGstRates.includes(rate);
                          return (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => toggleGstRate(rate)}
                              className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded border ${
                                on
                                  ? 'bg-[#2A5C6B] text-white border-[#2A5C6B]'
                                  : 'bg-[#FAF5F0] text-[#59443B] border-[#D6C1B0]'
                              }`}
                            >
                              {rate}%
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E5D5C8]">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#59443B] hover:bg-[#EFE4D9] rounded-lg"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="h-9 px-5 inline-flex items-center gap-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#122E22]"
                >
                  Next: Upload Data
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#EEF6F0] text-[#1B4332] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[#421F15]">You&apos;re Ready to Upload Data</h2>
                  <p className="text-xs text-[#6E5A51] mt-0.5">
                    Review your saved Company &amp; Sales Master summary, then upload your ECO or B2B spreadsheets to launch your dashboard.
                  </p>
                </div>
              </div>

              <div className="bg-white border border-[#E5D5C8] rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-[10.5px] text-[#8C756A] uppercase font-semibold">Company</div>
                  <div className="font-bold text-[#241814] truncate mt-0.5">{finalSettingsPreview.companyName}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#8C756A] uppercase font-semibold">
                    {finalSettingsPreview.gstin ? 'GSTIN' : 'State (Unreg.)'}
                  </div>
                  <div className="font-mono font-semibold text-[#1B4332] truncate mt-0.5">
                    {finalSettingsPreview.gstin || finalSettingsPreview.businessState}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#8C756A] uppercase font-semibold">Default FY</div>
                  <div className="font-semibold text-[#241814] mt-0.5">{finalSettingsPreview.defaultFy}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#8C756A] uppercase font-semibold">ECO TCS</div>
                  <div className="font-semibold text-[#8A5B1F] mt-0.5">
                    {finalSettingsPreview.autoCalculateTcs
                      ? `${finalSettingsPreview.tcsRate}% (Taxable ECO)`
                      : 'Disabled'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinish('upload')}
                  className="h-12 px-5 inline-flex items-center justify-center gap-2 text-sm font-semibold bg-[#1B4332] text-white rounded-xl hover:bg-[#122E22] shadow-sm disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Upload Excel / B2B Data'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinish('demo')}
                  className="h-12 px-5 inline-flex items-center justify-center gap-2 text-sm font-semibold bg-white border border-[#D6C1B0] text-[#421F15] rounded-xl hover:bg-[#F5ECE5] disabled:opacity-60"
                >
                  <Database className="w-4 h-4" />
                  Explore with Demo Data
                </button>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E5D5C8]">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#59443B] hover:bg-[#EFE4D9] rounded-lg"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinish('dashboard')}
                  className="text-xs font-semibold text-[#5C2E21] hover:underline"
                >
                  Skip to Dashboard →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
