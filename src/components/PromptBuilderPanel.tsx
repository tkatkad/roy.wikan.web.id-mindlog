import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check,
  CheckSquare,
  Clock,
  Copy,
  Cpu,
  Download,
  Edit3,
  Feather,
  FileText,
  PenTool,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IMPORT_MARKDOWN_TEMPLATE,
  IMPORT_MARKDOWN_TEMPLATE_EN,
} from '../lib/noteImporter';
import type { Note, SiteLanguage } from '../types/note';

interface PromptBuilderDraft {
  var_akibat: string;
  var_maka: string;
  var_padahal: string;
  var_bahkan: string;
  var_tetapi: string;
  var_bahasa: string;
  var_proposaljudul: string;
  ruleFormatGuide: boolean;
  ruleSeoEeat: boolean;
  ruleNoH1: boolean;
  ruleSingleMdFile: boolean;
  ruleHelpfulDepthFaq: boolean;
  ruleHelpfulMinWords: number;
  ruleVisitorNeedsSection: boolean;
  humanTouchEnabled: boolean;
  humanFirstHandExp: boolean;
  humanAiCadence: boolean;
  humanClearStance: boolean;
  humanTypoEnabled: boolean;
  humanTypoMaxPerArticle: number;
  columnistBriefEnabled: boolean;
  var_bidang: string;
  var_target_reader1: string;
  var_target_reader2: string;
  var_topic: string;
  var_A: string;
  var_B: string;
  var_berbagai_segi_vital: string;
  columnistIncludeAntiCadence: boolean;
  columnistIncludeStructure: boolean;
  stage3DraftText: string;
  stage3RuleDeepen: boolean;
  stage3RuleRhythm: boolean;
  stage3RuleCleanAi: boolean;
  stage3RulePreserveFacts: boolean;
  stage3ActionPrimary: string;
  stage3ActionSecondary: string;
  stage3Tones: string[];
  stage3Persona: string;
  stage3Expertise: string;
  stage3AddBullets: boolean;
  stage3BulletsStyle: string;
  stage3AddTable: boolean;
  stage3TableStyle: string;
  stage3AddQuotes: boolean;
  stage3QuoteStyle: string;
  stage3AddImage: boolean;
  stage3ImageSize: 'kecil' | 'sedang' | 'thumbnail';
  stage3ImageSourceRule: string;
  stage3OutputFormat: 'markdown' | 'plain text' | 'html';
  stage3DirectCopyNoWrapper: boolean;
  stage3SelectedNoteSlug: string;
  stage3RecentNoteSlugs: string[];
  widgetTargetMode: 'aistudio-button' | 'markdown-block' | 'both';
  widgetToolCategory: string;
  widgetToolName: string;
  widgetToolId: string;
  widgetSeoKeyword: string;
  widgetTargetAudience: string;
  widgetInputsSpec: string;
  widgetFormulaSpec: string;
  widgetOutputKpi: boolean;
  widgetOutputChartBar: boolean;
  widgetOutputTable: boolean;
  widgetOutputCopyBtn: boolean;
  widgetOutputXlsxExport: boolean;
  widgetSchemaType: string;
  widgetInitialHeight: number;
  widgetLanguage: string;
  widgetIncludeSeoArticle: boolean;
  widgetIncludeVisitorNeeds: boolean;
  widgetRuleSandboxTheme: boolean;
  widgetRuleNoExternalCdn: boolean;
  widgetRulePureOoxmlXlsx: boolean;
  widgetRuleSeoAdsenseGuard: boolean;
  widgetEnableVariableSliders: boolean;
  widgetSliderVariablesSpec: string;
  widgetSliderImpactNarration: boolean;
  widgetSliderScenarioPresets: boolean;
  widgetSliderSensitivityMatrix: boolean;
}

export interface Stage3PolishRequest {
  nonce: number;
  title: string;
  contentMd: string;
  slug?: string;
  fromEditor?: boolean;
}

interface PromptBuilderPanelProps {
  onBack: () => void;
  onBackToEditor?: () => void;
  onOpenNoteInEditor?: (note: Note) => void;
  onOpenWidgetEditor?: () => void;
  onOpenImport: () => void;
  stage3Preset?: Stage3PolishRequest | null;
  notes?: Note[];
  language?: SiteLanguage;
  en: boolean;
}

const STORAGE_KEY = 'mindlog_prompt_builder_draft_v1';

const DEFAULT_DRAFT: PromptBuilderDraft = {
  var_akibat: '',
  var_maka: '',
  var_padahal: '',
  var_bahkan: '',
  var_tetapi: '',
  var_bahasa: 'Bahasa Indonesia',
  var_proposaljudul: '',
  ruleFormatGuide: true,
  ruleSeoEeat: true,
  ruleNoH1: true,
  ruleSingleMdFile: true,
  ruleHelpfulDepthFaq: true,
  ruleHelpfulMinWords: 800,
  ruleVisitorNeedsSection: true,
  humanTouchEnabled: false,
  humanFirstHandExp: true,
  humanAiCadence: true,
  humanClearStance: true,
  humanTypoEnabled: true,
  humanTypoMaxPerArticle: 2,
  columnistBriefEnabled: true,
  var_bidang: '',
  var_target_reader1: '',
  var_target_reader2: '',
  var_topic: '',
  var_A: '',
  var_B: '',
  var_berbagai_segi_vital: '',
  columnistIncludeAntiCadence: true,
  columnistIncludeStructure: true,
  stage3DraftText: '',
  stage3RuleDeepen: true,
  stage3RuleRhythm: true,
  stage3RuleCleanAi: true,
  stage3RulePreserveFacts: true,
  stage3ActionPrimary: 'Sunting ulang',
  stage3ActionSecondary: 'kembangkan',
  stage3Tones: ['hidup', 'bernas', 'natural'],
  stage3Persona: 'editor',
  stage3Expertise: 'pendidikan dasar',
  stage3AddBullets: true,
  stage3BulletsStyle: 'point-point',
  stage3AddTable: true,
  stage3TableStyle: 'tabel',
  stage3AddQuotes: true,
  stage3QuoteStyle: 'quotes/highlight',
  stage3AddImage: true,
  stage3ImageSize: 'kecil',
  stage3ImageSourceRule: 'boleh hanya url dari luar website',
  stage3OutputFormat: 'markdown',
  stage3DirectCopyNoWrapper: true,
  stage3SelectedNoteSlug: '',
  stage3RecentNoteSlugs: [],
  widgetTargetMode: 'both',
  widgetToolCategory: 'Kombinasi (Kalkulator + Konverter + Export .xlsx)',
  widgetToolName: 'Kalkulator HPP, Break-Even Point & Margin Profit UMKM + Template Excel (.xlsx)',
  widgetToolId: 'kalkulator-hpp-umkm',
  widgetSeoKeyword: 'cara menghitung hpp dan margin keuntungan usaha',
  widgetTargetAudience: 'pemilik UMKM, penjual online shop, dan pelaku usaha kuliner',
  widgetInputsSpec:
    'Modal bahan baku, biaya kemasan per unit, biaya tenaga kerja & operasional, jumlah unit produksi, biaya admin marketplace (%), dan target margin keuntungan (%)',
  widgetFormulaSpec:
    'HPP/unit = Total Biaya Produksi / Jumlah Unit; Harga Jual Ideal = HPP / (1 - (Margin% + BiayaAdmin%)/100); Laba Bersih/unit = Harga Jual - HPP - Biaya Admin; BEP Unit = Biaya Tetap / (Harga Jual - Biaya Variabel/unit)',
  widgetOutputKpi: true,
  widgetOutputChartBar: true,
  widgetOutputTable: true,
  widgetOutputCopyBtn: true,
  widgetOutputXlsxExport: true,
  widgetSchemaType: 'BusinessApplication',
  widgetInitialHeight: 600,
  widgetLanguage: 'Bahasa Indonesia',
  widgetIncludeSeoArticle: true,
  widgetIncludeVisitorNeeds: true,
  widgetRuleSandboxTheme: true,
  widgetRuleNoExternalCdn: true,
  widgetRulePureOoxmlXlsx: true,
  widgetRuleSeoAdsenseGuard: true,
  widgetEnableVariableSliders: true,
  widgetSliderVariablesSpec:
    'Modal bahan baku, biaya kemasan per unit, biaya admin marketplace (%), target margin keuntungan (%)',
  widgetSliderImpactNarration: true,
  widgetSliderScenarioPresets: true,
  widgetSliderSensitivityMatrix: true,
};

function getLocalizedDefaultDraft(en: boolean): PromptBuilderDraft {
  if (!en) return DEFAULT_DRAFT;
  return {
    ...DEFAULT_DRAFT,
    var_bahasa: 'English',
    widgetToolName: 'COGS, Break-Even Point & Profit Margin Calculator + Excel (.xlsx)',
    widgetToolId: 'cogs-profit-margin-calculator',
    widgetSeoKeyword: 'cogs break even point and profit margin calculator',
    widgetTargetAudience: 'small business owners, e-commerce sellers, and F&B operators',
    widgetInputsSpec:
      'Raw material cost, packaging cost per unit, labor & overhead cost, production units, marketplace fee (%), and target profit margin (%)',
    widgetFormulaSpec:
      'COGS/unit = Total Production Cost / Units; Ideal Selling Price = COGS / (1 - (Margin% + MarketplaceFee%)/100); Net Profit/unit = Selling Price - COGS - Marketplace Fee; Break-Even Units = Fixed Cost / (Selling Price - Variable Cost/unit)',
    widgetLanguage: 'English',
    widgetSliderVariablesSpec:
      'Raw material cost, packaging cost per unit, marketplace fee (%), target profit margin (%)',
  };
}

const QUICK_LANGUAGES = ['Bahasa Indonesia', 'English', 'Basa Jawa', 'Bahasa Melayu'];

interface BilingualOption {
  value: string;
  labelId: string;
  labelEn: string;
}

const STAGE3_ACTION_PRIMARY_OPTIONS: BilingualOption[] = [
  { value: 'Sunting ulang', labelId: 'Sunting ulang', labelEn: 'Re-edit' },
  { value: 'Perbaiki alur', labelId: 'Perbaiki alur', labelEn: 'Improve flow' },
  { value: 'Rombak struktur', labelId: 'Rombak struktur', labelEn: 'Restructure' },
  { value: 'Ringkas & rapikan', labelId: 'Ringkas & rapikan', labelEn: 'Condense & tidy' },
  { value: 'Audit & poles', labelId: 'Audit & poles', labelEn: 'Audit & polish' },
];

const STAGE3_ACTION_SECONDARY_OPTIONS: BilingualOption[] = [
  { value: 'kembangkan', labelId: 'dan kembangkan', labelEn: 'and expand' },
  { value: 'perdalam argumennya', labelId: 'dan perdalam argumennya', labelEn: 'and deepen arguments' },
  { value: 'perkaya contoh nyatanya', labelId: 'dan perkaya contoh nyatanya', labelEn: 'and enrich real examples' },
  { value: 'pertajam sudut pandangnya', labelId: 'dan pertajam sudut pandangnya', labelEn: 'and sharpen perspective' },
  { value: '', labelId: 'tanpa pengembangan tambahan', labelEn: 'without extra expansion' },
];

const STAGE3_TONE_OPTIONS: BilingualOption[] = [
  { value: 'hidup', labelId: 'hidup', labelEn: 'lively' },
  { value: 'bernas', labelId: 'bernas', labelEn: 'insightful' },
  { value: 'natural', labelId: 'natural', labelEn: 'natural' },
  { value: 'mengalir', labelId: 'mengalir', labelEn: 'flowing' },
  { value: 'empatik', labelId: 'empatik', labelEn: 'empathetic' },
  { value: 'kritis', labelId: 'kritis', labelEn: 'critical' },
  { value: 'ringkas', labelId: 'ringkas', labelEn: 'concise' },
  { value: 'persuasif', labelId: 'persuasif', labelEn: 'persuasive' },
  { value: 'informatif', labelId: 'informatif', labelEn: 'informative' },
];

const STAGE3_PERSONA_OPTIONS: BilingualOption[] = [
  { value: 'editor', labelId: 'editor', labelEn: 'editor' },
  { value: 'kolumnis', labelId: 'kolumnis', labelEn: 'columnist' },
  { value: 'jurnalis', labelId: 'jurnalis', labelEn: 'journalist' },
  { value: 'praktisi', labelId: 'praktisi', labelEn: 'practitioner' },
  { value: 'penulis esai', labelId: 'penulis esai', labelEn: 'essayist' },
  { value: 'mentor', labelId: 'mentor', labelEn: 'mentor' },
];

const STAGE3_QUICK_EXPERTISE: BilingualOption[] = [
  { value: 'pendidikan dasar', labelId: 'pendidikan dasar', labelEn: 'elementary education' },
  { value: 'parenting & keluarga', labelId: 'parenting & keluarga', labelEn: 'parenting & family' },
  { value: 'teknologi & software', labelId: 'teknologi & software', labelEn: 'technology & software' },
  { value: 'keuangan pribadi', labelId: 'keuangan pribadi', labelEn: 'personal finance' },
  { value: 'kesehatan', labelId: 'kesehatan', labelEn: 'health & wellness' },
  { value: 'bisnis & UMKM', labelId: 'bisnis & UMKM', labelEn: 'business & SMBs' },
  { value: 'literasi digital', labelId: 'literasi digital', labelEn: 'digital literacy' },
];

const STAGE3_BULLET_STYLE_OPTIONS: BilingualOption[] = [
  { value: 'point-point', labelId: 'point-point', labelEn: 'bullet points' },
  { value: 'daftar poin bernomor', labelId: 'daftar poin bernomor', labelEn: 'numbered list' },
  { value: 'checklist langkah praktis', labelId: 'checklist langkah praktis', labelEn: 'actionable checklist' },
];

const STAGE3_TABLE_STYLE_OPTIONS: BilingualOption[] = [
  { value: 'tabel', labelId: 'tabel', labelEn: 'table' },
  { value: 'tabel perbandingan', labelId: 'tabel perbandingan', labelEn: 'comparison table' },
  { value: 'tabel ringkasan praktis', labelId: 'tabel ringkasan praktis', labelEn: 'quick-reference summary table' },
];

const STAGE3_QUOTE_STYLE_OPTIONS: BilingualOption[] = [
  { value: 'quotes/highlight', labelId: 'quotes/highlight', labelEn: 'quotes/highlights' },
  { value: 'blockquote kutipan penting', labelId: 'blockquote kutipan penting', labelEn: 'key takeaway blockquote' },
  { value: 'highlight poin kunci', labelId: 'highlight poin kunci', labelEn: 'key insight callout' },
];

const STAGE3_IMAGE_SIZE_OPTIONS: Array<{
  value: 'kecil' | 'sedang' | 'thumbnail';
  labelId: string;
  labelEn: string;
}> = [
  { value: 'kecil', labelId: 'kecil', labelEn: 'small' },
  { value: 'sedang', labelId: 'sedang', labelEn: 'medium' },
  { value: 'thumbnail', labelId: 'thumbnail', labelEn: 'thumbnail' },
];

const STAGE3_IMAGE_SOURCE_OPTIONS: BilingualOption[] = [
  {
    value: 'boleh hanya url dari luar website',
    labelId: 'boleh hanya url dari luar website',
    labelEn: 'external image URLs only are allowed',
  },
  {
    value: 'gunakan URL gambar berlisensi bebas (Wikimedia/Unsplash) yang relevan',
    labelId: 'gunakan URL gambar berlisensi bebas (Wikimedia/Unsplash) yang relevan',
    labelEn: 'use relevant open-licensed image URLs (Wikimedia/Unsplash)',
  },
  {
    value: 'cukup beri saran penempatan & deskripsi gambar (tanpa URL acak)',
    labelId: 'cukup beri saran penempatan & deskripsi gambar (tanpa URL acak)',
    labelEn: 'only suggest placement & alt descriptions (no random URLs)',
  },
];

const WIDGET_TOOL_CATEGORIES: BilingualOption[] = [
  {
    value: 'Kombinasi (Kalkulator + Konverter + Export .xlsx)',
    labelId: 'Kombinasi (Kalkulator + Konverter + Export .xlsx)',
    labelEn: 'All-in-One (Calculator + Converter + .xlsx Export)',
  },
  {
    value: 'Simulasi Mortgage / Kredit / Properti',
    labelId: 'Simulasi Mortgage / Kredit / Properti',
    labelEn: 'Mortgage / Loan / Real Estate Simulator',
  },
  {
    value: 'Kalkulator Finansial / Bisnis / Pajak',
    labelId: 'Kalkulator Finansial / Bisnis / Pajak',
    labelEn: 'Financial / Business / Tax Calculator',
  },
  {
    value: 'Kalkulator Asuransi / Hukum / Investasi & Energi',
    labelId: 'Kalkulator Asuransi / Hukum / Investasi & Energi',
    labelEn: 'Insurance / Legal / Investment & Energy Calculator',
  },
  {
    value: 'Konverter Satuan / Unit Converter Multi-Skala',
    labelId: 'Konverter Satuan / Unit Converter Multi-Skala',
    labelEn: 'Multi-Scale Unit Converter',
  },
  {
    value: 'Generator Template Excel (.xlsx) Berumus Aktif',
    labelId: 'Generator Template Excel (.xlsx) Berumus Aktif',
    labelEn: 'Formula-Active Excel (.xlsx) Template Generator',
  },
  {
    value: 'Kalkulator Kesehatan / Edukasi / Teknik',
    labelId: 'Kalkulator Kesehatan / Edukasi / Teknik',
    labelEn: 'Health / Education / Engineering Calculator',
  },
];

function getOptionLabel(options: BilingualOption[], value: string, en: boolean): string {
  const found = options.find((opt) => opt.value === value);
  if (found) return en ? found.labelEn : found.labelId;
  return value;
}

type WidgetCountryCode =
  | 'USA'
  | 'AU'
  | 'NZ'
  | 'UK'
  | 'CA'
  | 'HK'
  | 'CH'
  | 'BE'
  | 'DE'
  | 'FR'
  | 'SE'
  | 'ES'
  | 'SG'
  | 'ID'
  | 'GLOBAL';

type WidgetNicheCode =
  | 'mortgage'
  | 'tax'
  | 'credit-invest'
  | 'insurance-legal'
  | 'auto-energy'
  | 'b2b-ecom';

const WIDGET_COUNTRY_FILTERS: Array<{
  code: 'ALL' | WidgetCountryCode;
  labelId: string;
  labelEn: string;
}> = [
  { code: 'ALL', labelId: 'Semua Negara (14 Market + Global)', labelEn: 'All Markets (14 Countries + Global)' },
  { code: 'USA', labelId: 'USA States', labelEn: 'USA States' },
  { code: 'AU', labelId: 'Australia', labelEn: 'Australia' },
  { code: 'NZ', labelId: 'New Zealand (NZ)', labelEn: 'New Zealand (NZ)' },
  { code: 'UK', labelId: 'United Kingdom (UK)', labelEn: 'United Kingdom (UK)' },
  { code: 'CA', labelId: 'Canada', labelEn: 'Canada' },
  { code: 'HK', labelId: 'Hong Kong', labelEn: 'Hong Kong' },
  { code: 'CH', labelId: 'Switzerland', labelEn: 'Switzerland' },
  { code: 'BE', labelId: 'Belgium', labelEn: 'Belgium' },
  { code: 'DE', labelId: 'Germany', labelEn: 'Germany' },
  { code: 'FR', labelId: 'France', labelEn: 'France' },
  { code: 'SE', labelId: 'Sweden', labelEn: 'Sweden' },
  { code: 'ES', labelId: 'Spain', labelEn: 'Spain' },
  { code: 'SG', labelId: 'Singapore', labelEn: 'Singapore' },
  { code: 'ID', labelId: 'Indonesia', labelEn: 'Indonesia' },
  { code: 'GLOBAL', labelId: 'Global Tier-1 (SaaS / Wealth)', labelEn: 'Global Tier-1 (SaaS / Wealth)' },
];

const WIDGET_NICHE_FILTERS: Array<{
  code: 'ALL' | WidgetNicheCode;
  labelId: string;
  labelEn: string;
}> = [
  { code: 'ALL', labelId: 'Semua Niche CPC Tinggi', labelEn: 'All High-CPC Niches' },
  { code: 'mortgage', labelId: 'Mortgage, KPR & Properti', labelEn: 'Mortgage & Real Estate' },
  { code: 'tax', labelId: 'Pajak & Take-Home Pay', labelEn: 'Income Tax & Payroll' },
  { code: 'credit-invest', labelId: 'Kredit, Hutang & Investasi', labelEn: 'Debt, Credit & Retirement' },
  { code: 'insurance-legal', labelId: 'Asuransi, Proteksi & Klaim', labelEn: 'Insurance & Protection' },
  { code: 'auto-energy', labelId: 'Otomotif, EV & Solar ROI', labelEn: 'Auto Finance, EV & Solar' },
  { code: 'b2b-ecom', labelId: 'Bisnis, SaaS, UMKM & RAB', labelEn: 'B2B SaaS, E-Com & Budget' },
];

interface WidgetQuickIdea {
  id: string;
  country: WidgetCountryCode;
  countryLabel: string;
  niche: WidgetNicheCode;
  nicheTag: string;
  searchCue: string;
  labelId: string;
  labelEn: string;
  category: string;
  name: string;
  toolId: string;
  keyword: string;
  audience: string;
  inputs: string;
  formula: string;
  schema: 'UtilitiesApplication' | 'FinancialProduct' | 'BusinessApplication' | 'EducationalApplication';
  height: number;
  language: string;
  xlsx: boolean;
}

const WIDGET_QUICK_IDEAS: WidgetQuickIdea[] = [
  {
    id: 'usa-state-mortgage-piti',
    country: 'USA',
    countryLabel: 'USA States',
    niche: 'mortgage',
    nicheTag: 'Mortgage • Top CPC',
    searchCue: '>100K/mo',
    labelId: 'USA States Mortgage PITI, Property Tax & PMI + .xlsx',
    labelEn: 'USA States Mortgage PITI, Property Tax & PMI + .xlsx',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'USA States Mortgage Payment (PITI), Property Tax, PMI & Amortization Simulator + .xlsx',
    toolId: 'usa-states-mortgage-piti',
    keyword: 'mortgage calculator with taxes and insurance by state',
    audience: 'US homebuyers, refinancers, and real estate investors comparing state property taxes',
    inputs:
      'US State selector (with preset average property tax % & closing cost % for CA, TX, FL, NY, WA, IL, NJ, OH, etc.), Home Price ($), Down Payment ($ or %), Loan Term (15/20/30 yr), Interest Rate (APR %), PMI (%) when LTV > 80%, Homeowners Insurance ($/yr), HOA ($/mo), and Extra Monthly Principal ($)',
    formula:
      'Loan Principal = Home Price - Down Payment; Monthly Rate r = APR/12/100; P&I = P * (r*(1+r)^n)/((1+r)^n - 1); Monthly Property Tax = Home Price * StateTaxRate / 12; PMI = (LTV > 80% ? Principal * PMI% / 12 : 0); Total PITI = P&I + Tax + Insurance + PMI + HOA; Build full year-by-year amortization table & .xlsx schedule with =PMT and =SUM formulas',
    schema: 'FinancialProduct',
    height: 660,
    language: 'English (US)',
    xlsx: true,
  },
  {
    id: 'usa-state-paycheck-1099',
    country: 'USA',
    countryLabel: 'USA States',
    niche: 'tax',
    nicheTag: 'Tax & Payroll • High CPC',
    searchCue: '>50K/mo',
    labelId: 'USA Federal + State Paycheck & 1099 Self-Employed Tax',
    labelEn: 'USA Federal + State Paycheck & 1099 Self-Employed Tax',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'USA Federal + State Take-Home Paycheck & 1099 Self-Employment Tax Calculator + .xlsx',
    toolId: 'usa-paycheck-1099-tax',
    keyword: 'take home pay calculator by state',
    audience: 'US W-2 employees, 1099 contractors, and remote workers comparing no-tax vs high-tax states',
    inputs:
      'Worker Type (W-2 Employee vs 1099 Contractor), Filing Status (Single, Married Filing Jointly, Head of Household), US State selector (0% states like TX/FL/WA vs progressive states like CA/NY/NJ/IL), Gross Annual Income ($), Pay Frequency (Weekly/Bi-weekly/Monthly), 401(k) Contribution (%), and HSA/Health Deduction ($)',
    formula:
      'Taxable Income = Gross - 401k - HSA - Standard Deduction (or QBI 20% for 1099); Compute progressive Federal Tax brackets; FICA = 6.2% Social Security (up to wage cap) + 1.45% Medicare (or 15.3% SE Tax on 92.35% net for 1099 with 50% deduction); State Tax via state rate preset; Net Pay = Gross - Federal - State - FICA - Pre-tax Deductions',
    schema: 'FinancialProduct',
    height: 640,
    language: 'English (US)',
    xlsx: true,
  },
  {
    id: 'usa-solar-roi-itc',
    country: 'USA',
    countryLabel: 'USA States',
    niche: 'auto-energy',
    nicheTag: 'Solar ROI • Top CPC',
    searchCue: '>15K/mo',
    labelId: 'USA Solar Panel ROI, 30% Federal ITC & Payback + .xlsx',
    labelEn: 'USA Solar Panel ROI, 30% Federal ITC & Payback + .xlsx',
    category: 'Kalkulator Asuransi / Hukum / Investasi & Energi',
    name: 'USA Home Solar Panel Cost, 30% Federal Tax Credit (ITC) & 25-Year ROI Simulator',
    toolId: 'usa-solar-roi-calculator',
    keyword: 'solar panel cost and savings calculator by state',
    audience: 'US homeowners in sunny or high-rate states (CA, TX, FL, AZ, NY, MA) evaluating solar installation',
    inputs:
      'US State / Utility Rate preset ($/kWh & peak sun hours), Monthly Electric Bill ($), Roof Sun Exposure (Full/Partial), System Size (kW), Installed Cost ($/Watt), Cash vs Solar Loan (APR % & term), Federal 30% ITC toggle, State Rebate ($), and Annual Utility Inflation (%)',
    formula:
      'Gross System Cost = kW * 1000 * CostPerWatt; Net Cost = Gross * (1 - 0.30) - StateRebate; Annual kWh = kW * SunHours * 365 * 0.80; Year 1 Savings = min(AnnualBill, Annual kWh * UtilityRate); Project 25-year cumulative savings with 0.5%/yr panel degradation and utility inflation; Break-Even Year = first year cumulative savings >= Net Cost',
    schema: 'UtilitiesApplication',
    height: 620,
    language: 'English (US)',
    xlsx: true,
  },
  {
    id: 'usa-debt-avalanche-apr',
    country: 'USA',
    countryLabel: 'USA States',
    niche: 'credit-invest',
    nicheTag: 'Debt & APR • High CPC',
    searchCue: '>40K/mo',
    labelId: 'Credit Card Debt Payoff (Avalanche vs Snowball) + .xlsx',
    labelEn: 'Credit Card Debt Payoff (Avalanche vs Snowball) + .xlsx',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Credit Card Debt Payoff (Avalanche vs Snowball) & Consolidation Loan APR Simulator + .xlsx',
    toolId: 'credit-card-payoff-avalanche',
    keyword: 'credit card payoff calculator avalanche vs snowball',
    audience: 'US/UK/CA/AU consumers paying down multiple high-APR credit cards or comparing debt consolidation loans',
    inputs:
      'Dynamic list of Credit Cards (Card Name, Current Balance $, APR %, Minimum Payment $), Extra Monthly Budget ($), Optional Consolidation Loan APR (%) & Origination Fee (%)',
    formula:
      'Simulate month-by-month payoff under Snowball (lowest balance first) vs Avalanche (highest APR first) vs Consolidation Loan; Track total interest paid, payoff months, interest saved vs minimum payments, and exact debt-free date; Export month-by-month .xlsx payoff tracker',
    schema: 'FinancialProduct',
    height: 640,
    language: 'English (US)',
    xlsx: true,
  },
  {
    id: 'usa-life-insurance-dime',
    country: 'USA',
    countryLabel: 'USA States',
    niche: 'insurance-legal',
    nicheTag: 'Insurance • Ultra High CPC',
    searchCue: '>20K/mo',
    labelId: 'Term Life Insurance Needs (DIME Method) & Estate Gap',
    labelEn: 'Term Life Insurance Needs (DIME Method) & Estate Gap',
    category: 'Kalkulator Asuransi / Hukum / Investasi & Energi',
    name: 'Term Life Insurance Coverage Calculator (DIME Method) & Family Protection Gap Estimator',
    toolId: 'life-insurance-dime-calculator',
    keyword: 'how much life insurance do i need calculator',
    audience: 'Parents, breadwinners, and homeowners in USA/CA/UK/AU comparing 20-year vs 30-year term policies',
    inputs:
      'Annual Income ($), Income Replacement Years, Outstanding Debts ($), Remaining Mortgage Balance ($), Education/College Fund per Child ($), Final Expenses ($), Existing Life Insurance & Liquid Savings ($)',
    formula:
      'DIME Total = Debt + (Annual Income * Replacement Years) + Mortgage + Education + Final Expenses; Net Coverage Needed = max(0, DIME Total - Existing Insurance - Liquid Assets); Show component ratio bar & recommended 20-yr/30-yr term tier breakdown',
    schema: 'FinancialProduct',
    height: 580,
    language: 'English (US)',
    xlsx: true,
  },
  {
    id: 'au-home-loan-stamp-duty',
    country: 'AU',
    countryLabel: 'Australia',
    niche: 'mortgage',
    nicheTag: 'Mortgage & Duty • Top CPC',
    searchCue: '>40K/mo',
    labelId: 'Australia Home Loan, Offset Account & State Stamp Duty',
    labelEn: 'Australia Home Loan, Offset Account & State Stamp Duty',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Australia Home Loan Repayment, Offset Savings & State Stamp Duty Calculator + .xlsx',
    toolId: 'au-home-loan-stamp-duty',
    keyword: 'stamp duty and mortgage repayment calculator australia',
    audience: 'Australian homebuyers and first-home buyers in NSW, VIC, QLD, WA, SA, TAS, ACT, NT',
    inputs:
      'State/Territory (NSW, VIC, QLD, WA, SA, TAS, ACT, NT), Buyer Type (First Home Buyer / Owner-Occupier / Investor), Property Value (AUD), Deposit (AUD), Interest Rate (% p.a.), Loan Term (years), Repayment Frequency (Weekly/Fortnightly/Monthly), and Offset Account Balance (AUD)',
    formula:
      'Calculate state Stamp Duty tier & First Home Buyer concession; Flag LMI if LVR > 80%; Effective Principal = Loan - Offset Balance; Compute Weekly/Fortnightly/Monthly repayment and years + AUD interest saved via offset account',
    schema: 'FinancialProduct',
    height: 640,
    language: 'English (Australia)',
    xlsx: true,
  },
  {
    id: 'au-payg-stage3-hecs',
    country: 'AU',
    countryLabel: 'Australia',
    niche: 'tax',
    nicheTag: 'PAYG & Super • High CPC',
    searchCue: '>50K/mo',
    labelId: 'Australia PAYG Income Tax, Stage 3, HECS-HELP & Super',
    labelEn: 'Australia PAYG Income Tax, Stage 3, HECS-HELP & Super',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Australia Take-Home Pay, Stage 3 Tax Brackets, HECS-HELP & Superannuation Calculator',
    toolId: 'au-payg-tax-hecs-super',
    keyword: 'australia income tax and hecs calculator',
    audience: 'Australian full-time employees, contractors, and graduates checking net weekly/fortnightly pay',
    inputs:
      'Gross Salary (AUD), Includes Super toggle, Pay Cycle (Weekly/Fortnightly/Monthly/Annual), Superannuation Rate (11.5% / 12%), HECS-HELP Debt toggle, Private Hospital Cover toggle (Medicare Levy Surcharge), and Salary Sacrifice (AUD)',
    formula:
      'Taxable Income = Base Salary - Salary Sacrifice; Apply Australian Stage 3 Resident Income Tax brackets + LITO offset + 2% Medicare Levy (+ MLS if no private hospital cover & above threshold) + HECS-HELP repayment tier %; Net Pay = Taxable - Total Tax & Levies',
    schema: 'FinancialProduct',
    height: 600,
    language: 'English (Australia)',
    xlsx: true,
  },
  {
    id: 'nz-mortgage-lvr-stress',
    country: 'NZ',
    countryLabel: 'New Zealand',
    niche: 'mortgage',
    nicheTag: 'Mortgage • High CPC',
    searchCue: '>20K/mo',
    labelId: 'NZ Mortgage Repayment, LVR Equity & Interest Stress Test',
    labelEn: 'NZ Mortgage Repayment, LVR Equity & Interest Stress Test',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'New Zealand Mortgage Repayment, LVR Low-Equity Fee & Interest Rate Stress-Test Simulator',
    toolId: 'nz-mortgage-repayment-stress',
    keyword: 'nz mortgage repayment calculator',
    audience: 'New Zealand first-home buyers, property owners refixing rates, and Auckland/Wellington investors',
    inputs:
      'Property Price (NZD), Deposit / KiwiSaver First-Home Equity (NZD), Interest Rate (% p.a.), Stress-Test Rate (+1.5% / +2.5%), Loan Term (years), Payment Frequency (Weekly/Fortnightly/Monthly), and Extra Payment per Cycle (NZD)',
    formula:
      'LVR = (Price - Deposit)/Price; Flag low-equity margin if LVR > 80%; Compute exact weekly/fortnightly/monthly P&I payment at current rate vs stress-test rate; Calculate total interest saved and years shaved off by extra repayments',
    schema: 'FinancialProduct',
    height: 600,
    language: 'English (New Zealand)',
    xlsx: true,
  },
  {
    id: 'nz-paye-kiwisaver',
    country: 'NZ',
    countryLabel: 'New Zealand',
    niche: 'tax',
    nicheTag: 'PAYE & KiwiSaver • High CPC',
    searchCue: '>30K/mo',
    labelId: 'NZ PAYE Take-Home Pay, ACC Earner Levy, KiwiSaver & SL',
    labelEn: 'NZ PAYE Take-Home Pay, ACC Earner Levy, KiwiSaver & SL',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'New Zealand PAYE Income Tax, ACC Levy, KiwiSaver & Student Loan Take-Home Calculator',
    toolId: 'nz-paye-kiwisaver-calculator',
    keyword: 'nz paye tax calculator kiwisaver',
    audience: 'New Zealand salaried workers, job seekers, and graduates reviewing after-tax pay',
    inputs:
      'Annual Salary or Hourly Rate (NZD), Hours/Week, KiwiSaver Employee Contribution (0%, 3%, 4%, 6%, 8%, 10%), Student Loan toggle (12% above threshold), and Pay Frequency (Weekly/Fortnightly/Monthly)',
    formula:
      'Apply NZ progressive PAYE income tax brackets (10.5%, 17.5%, 30%, 33%, 39%) + ACC Earner Levy % (up to cap) + KiwiSaver % + Student Loan 12% on income over repayment threshold; Output weekly, fortnightly, monthly, and annual net pay',
    schema: 'FinancialProduct',
    height: 580,
    language: 'English (New Zealand)',
    xlsx: true,
  },
  {
    id: 'uk-sdlt-mortgage',
    country: 'UK',
    countryLabel: 'United Kingdom',
    niche: 'mortgage',
    nicheTag: 'Mortgage & SDLT • Top CPC',
    searchCue: '>60K/mo',
    labelId: 'UK Mortgage Repayment & Stamp Duty Land Tax (SDLT)',
    labelEn: 'UK Mortgage Repayment & Stamp Duty Land Tax (SDLT)',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'UK Mortgage Monthly Repayment, LTV & Stamp Duty Land Tax (SDLT / LBTT / LTT) Calculator',
    toolId: 'uk-mortgage-stamp-duty',
    keyword: 'uk stamp duty and mortgage calculator',
    audience: 'UK homebuyers in England/NI (SDLT), Scotland (LBTT), and Wales (LTT) including first-time buyers',
    inputs:
      'Region (England & NI SDLT / Scotland LBTT / Wales LTT), Buyer Status (First-Time Buyer / Moving Home / Additional Property +5%), Property Price (£), Deposit (£ or %), Mortgage Rate (% p.a.), Term (years), and Repayment vs Interest-Only toggle',
    formula:
      'Compute banded Stamp Duty tax + First-Time Buyer relief or Additional Property surcharge; Loan = Price - Deposit; LTV = Loan / Price; Monthly Payment = Standard Annuity (or Loan*r/12 for Interest-Only); Show upfront cash needed (Deposit + SDLT) & .xlsx amortization',
    schema: 'FinancialProduct',
    height: 640,
    language: 'English (UK)',
    xlsx: true,
  },
  {
    id: 'uk-paye-ni-student',
    country: 'UK',
    countryLabel: 'United Kingdom',
    niche: 'tax',
    nicheTag: 'PAYE & NI • Top CPC',
    searchCue: '>90K/mo',
    labelId: 'UK Salary Take-Home Pay, PAYE, National Insurance & Pension',
    labelEn: 'UK Salary Take-Home Pay, PAYE, National Insurance & Pension',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'UK Salary Take-Home Pay, Income Tax (England/Scotland), National Insurance & Student Loan',
    toolId: 'uk-salary-take-home-pay',
    keyword: 'uk salary take home pay calculator',
    audience: 'UK employees, contractors, and graduates checking net monthly pay after pension and student loan',
    inputs:
      'Tax Region (England/Wales/NI vs Scotland), Gross Annual Salary (£), Workplace Pension Contribution (%), Student Loan Plan (None, Plan 1, Plan 2, Plan 4, Plan 5, Postgraduate), Bonus (£), and Salary Sacrifice toggle',
    formula:
      'Adjust Personal Allowance (£12,570, tapered £1 per £2 over £100k); Apply Income Tax bands + Class 1 National Insurance (8% between £12,570–£50,270, 2% above) + Student Loan threshold deduction (9% or 6% Postgrad); Output annual, monthly, weekly net pay',
    schema: 'FinancialProduct',
    height: 610,
    language: 'English (UK)',
    xlsx: true,
  },
  {
    id: 'ca-mortgage-cmhc-ltt',
    country: 'CA',
    countryLabel: 'Canada',
    niche: 'mortgage',
    nicheTag: 'Mortgage & CMHC • Top CPC',
    searchCue: '>40K/mo',
    labelId: 'Canada Mortgage, CMHC Insurance & Provincial Land Transfer Tax',
    labelEn: 'Canada Mortgage, CMHC Insurance & Provincial Land Transfer Tax',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Canada Mortgage Payment (Semi-Annual Compounding), CMHC & Land Transfer Tax Calculator',
    toolId: 'ca-mortgage-cmhc-ltt',
    keyword: 'canada mortgage and land transfer tax calculator',
    audience: 'Canadian homebuyers in Ontario/Toronto, BC, Alberta, and Quebec comparing down payment tiers',
    inputs:
      'Province/City (ON, Toronto ON, BC, AB, QC, NS, etc.), First-Time Home Buyer toggle, Home Price (CAD), Down Payment (CAD), Mortgage Rate (%), Amortization (25 or 30 years), and Payment Frequency (Monthly, Bi-Weekly, Accelerated Bi-Weekly)',
    formula:
      'Compute mandatory CMHC default insurance premium (4.00%, 3.10%, 2.80% when down payment < 20%); Apply Canadian semi-annual compounding conversion: r_eff = (1 + rate/2)^(2/periods) - 1; Calculate Provincial + Municipal Land Transfer Tax minus First-Time rebate',
    schema: 'FinancialProduct',
    height: 650,
    language: 'English (Canada)',
    xlsx: true,
  },
  {
    id: 'ca-tax-rrsp-tfsa',
    country: 'CA',
    countryLabel: 'Canada',
    niche: 'tax',
    nicheTag: 'Tax & RRSP/TFSA • High CPC',
    searchCue: '>25K/mo',
    labelId: 'Canada Provincial Income Tax, CPP/EI & RRSP vs TFSA',
    labelEn: 'Canada Provincial Income Tax, CPP/EI & RRSP vs TFSA',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Canada Federal + Provincial Income Tax, CPP/EI & RRSP Tax Refund vs TFSA Calculator',
    toolId: 'ca-income-tax-rrsp-tfsa',
    keyword: 'canada tax calculator rrsp vs tfsa',
    audience: 'Canadian salaried workers and investors across ON, BC, AB, QC optimizing RRSP refunds vs TFSA growth',
    inputs:
      'Province (ON, BC, AB, QC, MB, SK, NS), Employment Income (CAD), Self-Employed toggle, RRSP Contribution (CAD), TFSA Contribution (CAD), Expected Investment Return (%), and Expected Retirement Marginal Tax Rate (%)',
    formula:
      'Compute Federal + Provincial progressive brackets minus Basic Personal Amount + CPP/CPP2 & EI deductions; RRSP Immediate Tax Refund = Tax(Income) - Tax(Income - RRSP); Compare after-tax future value of RRSP (reinvesting refund) vs tax-free TFSA growth',
    schema: 'FinancialProduct',
    height: 620,
    language: 'English (Canada)',
    xlsx: true,
  },
  {
    id: 'hk-mortgage-stamp-duty',
    country: 'HK',
    countryLabel: 'Hong Kong',
    niche: 'mortgage',
    nicheTag: 'Mortgage & Stamp Duty • High CPC',
    searchCue: '>15K/mo',
    labelId: 'Hong Kong Mortgage (Hibor/P Cap), LTV & Stamp Duty',
    labelEn: 'Hong Kong Mortgage (Hibor/P Cap), LTV & Stamp Duty',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Hong Kong Mortgage Monthly Payment, Income Requirement & Ad Valorem Stamp Duty Calculator',
    toolId: 'hk-mortgage-stamp-duty',
    keyword: 'hong kong mortgage and stamp duty calculator',
    audience: 'Hong Kong first-time buyers, upgraders, and mortgage refinancers calculating HKMA DSR & stamp duty',
    inputs:
      'Property Price (HKD), LTV / Down Payment (%), Mortgage Rate (% p.a., HIBOR Cap / Prime), Tenor (years), Existing Monthly Debt (HKD), and Buyer Residency/First-Property status',
    formula:
      'Loan Amount = Price * LTV%; Monthly Payment = Standard Annuity; DSR 50% Minimum Monthly Income = (Monthly Payment + Existing Debt) / 0.50; Compute HK Scale 2 Ad Valorem Stamp Duty tiered bands (from HK$100 up to 4.25%); Show total cash outlay (Down Payment + Stamp Duty + Agent 1%)',
    schema: 'FinancialProduct',
    height: 620,
    language: 'English (Hong Kong) / 繁體中文',
    xlsx: true,
  },
  {
    id: 'hk-salaries-tax-mpf',
    country: 'HK',
    countryLabel: 'Hong Kong',
    niche: 'tax',
    nicheTag: 'Salaries Tax • High CPC',
    searchCue: '>10K/mo',
    labelId: 'Hong Kong Salaries Tax (Progressive vs 15% Standard) & MPF',
    labelEn: 'Hong Kong Salaries Tax (Progressive vs 15% Standard) & MPF',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Hong Kong Salaries Tax (Progressive vs Standard Rate) & MPF Net Income Calculator',
    toolId: 'hk-salaries-tax-mpf',
    keyword: 'hong kong salaries tax calculator',
    audience: 'Hong Kong professionals, expats, and salaried employees estimating IRD annual tax payable',
    inputs:
      'Monthly Salary (HKD), Annual Bonus (HKD), Marital Status (Single / Married), Number of Children, Home Loan Interest or Qualifying Rent Deduction (HKD), Voluntary MPF / VHIS Deduction (HKD)',
    formula:
      'Mandatory MPF = min(5% * Income, HK$18,000/yr); Progressive Tax on Net Chargeable Income (Income - MPF - Allowances - Deductions) across 2%/6%/10%/14%/17% bands vs Standard Rate (15% on first HK$5M, 16% above); Final Tax = min(Progressive, Standard)',
    schema: 'FinancialProduct',
    height: 590,
    language: 'English (Hong Kong)',
    xlsx: true,
  },
  {
    id: 'ch-hypothek-tragbarkeit',
    country: 'CH',
    countryLabel: 'Switzerland',
    niche: 'mortgage',
    nicheTag: 'Hypothek • Ultra High CPC',
    searchCue: '>8K/mo',
    labelId: 'Switzerland Hypothek Tragbarkeit (5% Rule) & Eigenkapital',
    labelEn: 'Switzerland Mortgage Affordability (Tragbarkeit 5% Rule)',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Schweiz Hypothekenrechner: Tragbarkeit (5%-Regel), Eigenkapital & Amortisation',
    toolId: 'ch-hypothek-tragbarkeit',
    keyword: 'hypothekenrechner tragbarkeit schweiz',
    audience: 'Swiss homebuyers in Zurich, Geneva, Basel, and Zug checking bank affordability (Tragbarkeit <= 33%)',
    inputs:
      'Kaufpreis / Property Value (CHF), Eigenkapital Cash + Säule 3a (CHF), Pensionskasse Vorbezug (CHF), Brutto-Jahreseinkommen Haushalt (CHF), Effektiver Hypothekarzins (SARON/Fest %), und Nebenkosten (% p.a., default 1%)',
    formula:
      'Belehnung (LTV) = (Kaufpreis - Total Eigenkapital)/Kaufpreis (max 80%, min 10% hard cash); 2. Hypothek (über 66.7% LTV) muss in 15 Jahren amortisiert werden; Kalkulatorische Tragbarkeit = (5% * Hypothek + 1% * Kaufpreis + Pflichtamortisation) / Bruttoeinkommen (Ampel: <= 33.3% Grün, > 33.3% Rot); Vergleich mit effektivem Zins',
    schema: 'FinancialProduct',
    height: 630,
    language: 'Deutsch / Français (Switzerland)',
    xlsx: true,
  },
  {
    id: 'ch-saeule3a-steuer',
    country: 'CH',
    countryLabel: 'Switzerland',
    niche: 'tax',
    nicheTag: 'Säule 3a & Tax • High CPC',
    searchCue: '>6K/mo',
    labelId: 'Switzerland Säule 3a Steuerersparnis & Nettolohn Rechner',
    labelEn: 'Switzerland Pillar 3a Tax Savings & Net Salary Calculator',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Schweiz Säule 3a Steuerersparnis & Nettolohn-Rechner (AHV/ALV/BVG)',
    toolId: 'ch-saeule3a-steuerersparnis',
    keyword: 'saeule 3a steuerersparnis rechner',
    audience: 'Swiss employees and self-employed workers maximizing annual Pillar 3a tax deductions',
    inputs:
      'Kanton (ZH, GE, ZG, BE, BS, VD), Bruttojahreslohn (CHF), Beschäftigungsstatus (Angestellt mit PK vs Selbständig ohne PK), Einzahlung Säule 3a (CHF), Zivilstand, und Erwartete Rendite (% p.a.)',
    formula:
      'AHV/IV/EO (5.3%) + ALV (1.1% bis CHF 148.200) + NBU + BVG-Schätzung = Nettolohn; Steuerersparnis = Einzahlung Säule 3a × Geschätzter Grenzsteuersatz je Kanton; Langfristiges 3a-Endkapital mit Zinseszins minus Kapitalauszahlungssteuer',
    schema: 'FinancialProduct',
    height: 600,
    language: 'Deutsch / Français (Switzerland)',
    xlsx: true,
  },
  {
    id: 'be-woonkrediet-registratie',
    country: 'BE',
    countryLabel: 'Belgium',
    niche: 'mortgage',
    nicheTag: 'Woonkrediet • High CPC',
    searchCue: '>10K/mo',
    labelId: 'Belgium Woonkrediet & Registratierechten (VL / BXL / WAL)',
    labelEn: 'Belgium Mortgage (Woonkrediet) & Regional Registration Tax',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'België Woonkrediet Simulator, Quotiteit & Registratierechten (Vlaanderen / Brussel / Wallonië)',
    toolId: 'be-woonkrediet-registratierechten',
    keyword: 'woonkrediet simulator en registratierechten belgie',
    audience: 'Belgian homebuyers comparing Flanders 2%/3%, Brussels abattement, and Wallonia 3%/12.5% registration duties',
    inputs:
      'Gewest (Vlaanderen / Brussel / Wallonië), Enige & Eigen Woning toggle, Aankoopprijs (€), Eigen Inbreng (€), Netto Maandinkomen Gezin (€), Rentevoet (% jaarlijks), en Looptijd (15/20/25 jaar)',
    formula:
      'Bereken Registratierechten + Notariskosten per gewest; Quotiteit = (Aankoopprijs - Eigen Inbreng) / Aankoopprijs; Maandelijkse Aflossing (annuïteit); Schuldratio = Aflossing / Netto Gezinsinkomen (streefwaarde <= 33–40%); Totaal te financieren eigen middelen',
    schema: 'FinancialProduct',
    height: 630,
    language: 'Nederlands / Français (Belgium)',
    xlsx: true,
  },
  {
    id: 'be-bruto-netto-rsz',
    country: 'BE',
    countryLabel: 'Belgium',
    niche: 'tax',
    nicheTag: 'Bruto-Netto & RSZ • High CPC',
    searchCue: '>15K/mo',
    labelId: 'Belgium Bruto-Netto Loon, RSZ, Bedrijfsvoorheffing & VAA',
    labelEn: 'Belgium Gross-to-Net Salary, RSZ Social Security & VAA',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'België Bruto-Netto Calculator (Bediende/Arbeider), RSZ & Maaltijdcheques / Bedrijfswagen',
    toolId: 'be-bruto-netto-rsz',
    keyword: 'bruto netto berekenen belgie',
    audience: 'Belgian employees, HR managers, and job candidates evaluating net pay and salary package benefits',
    inputs:
      'Bruto Maandloon (€), Statuut (Bediende / Arbeider), Gezinssituatie (Alleenstaand / Gehuwd + Personen ten laste), Maaltijdcheques (€/dag), Netto Onkostenvergoeding (€), en Bedrijfswagen VAA (€)',
    formula:
      'RSZ-bijdrage werknemer = 13.07% van Bruto (met werkbonus correctie bij lagere lonen); Belastbaar Loon = Bruto - RSZ + VAA; Bereken progressieve Bedrijfsvoorheffing + Bijzondere Bijdrage Sociale Zekerheid; Nettoloon = Belastbaar - Voorheffing - BBSZ + Netto vergoedingen',
    schema: 'FinancialProduct',
    height: 610,
    language: 'Nederlands / Français (Belgium)',
    xlsx: true,
  },
  {
    id: 'de-baufinanzierung-tilgung',
    country: 'DE',
    countryLabel: 'Germany',
    niche: 'mortgage',
    nicheTag: 'Baufinanzierung • Top CPC',
    searchCue: '>40K/mo',
    labelId: 'Germany Baufinanzierung, Tilgungsplan & Kaufnebenkosten',
    labelEn: 'Germany Baufinanzierung, Amortization & Buying Costs + .xlsx',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Deutschland Baufinanzierung-Rechner: Monatsrate, Kaufnebenkosten & Tilgungsplan + .xlsx',
    toolId: 'de-baufinanzierung-tilgung',
    keyword: 'baufinanzierung rechner mit tilgungsplan',
    audience: 'German homebuyers across all 16 Bundesländer calculating Grunderwerbsteuer and mortgage amortization',
    inputs:
      'Bundesland (Grunderwerbsteuer 3.5% Bayern bis 6.5% NRW/Brandenburg), Kaufpreis (€), Eigenkapital (€), Maklerprovision (%), Notar & Grundbuch (2%), Sollzins (% p.a.), Anfängliche Tilgung (% p.a.), Zinsbindung (10/15/20 Jahre), und Sondertilgung (€/Jahr)',
    formula:
      'Kaufnebenkosten = Kaufpreis * (GrESt% + Makler% + 2%); Darlehenssumme = Kaufpreis + Nebenkosten - Eigenkapital; Monatsrate = Darlehen * (Sollzins% + Tilgung%) / 12 / 100; Berechne jährlichen Tilgungsplan inkl. Sondertilgung, Restschuld nach Zinsbindung und Gesamtlaufzeit + Export .xlsx',
    schema: 'FinancialProduct',
    height: 660,
    language: 'Deutsch (German)',
    xlsx: true,
  },
  {
    id: 'de-brutto-netto-ev',
    country: 'DE',
    countryLabel: 'Germany',
    niche: 'tax',
    nicheTag: 'Brutto-Netto & EV • Top CPC',
    searchCue: '>90K/mo',
    labelId: 'Germany Brutto-Netto-Rechner (Steuerklasse) & 0,25% E-Auto',
    labelEn: 'Germany Brutto-Netto Tax Calculator & 0.25% EV Company Car',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Deutschland Brutto-Netto-Rechner (Steuerklasse I–VI) & Dienstwagen 1% / 0,25% E-Auto Rechner',
    toolId: 'de-brutto-netto-dienstwagen',
    keyword: 'brutto netto rechner steuerklasse',
    audience: 'German employees, freelancers, and company car drivers comparing Steuerklasse and EV tax benefits',
    inputs:
      'Bruttogehalt (Monat/Jahr €), Steuerklasse (I bis VI), Bundesland & Kirchensteuer (0%/8%/9%), Krankenkasse Zusatzbeitrag (%), Kinderfreibeträge, Dienstwagen Bruttolistenpreis (€), Antriebsart (Verbrenner 1% / Hybrid 0.5% / E-Auto 0.25%), und Entfernung Wohnung-Arbeit (km)',
    formula:
      'Geldwerter Vorteil = Listenpreis * (1% | 0.5% | 0.25%) + Listenpreis * 0.03% * km * Faktor; Berechne Renten- (9.3%), Arbeitslosen- (1.3%), Kranken- (~7.3%+Zusatz/2) und Pflegeversicherung (bis Beitragsbemessungsgrenze) + Lohnsteuer-Tarif + Kirchensteuer; Nettolohn = Brutto - Sozialabgaben - Steuern',
    schema: 'FinancialProduct',
    height: 640,
    language: 'Deutsch (German)',
    xlsx: true,
  },
  {
    id: 'fr-pret-immobilier-notaire',
    country: 'FR',
    countryLabel: 'France',
    niche: 'mortgage',
    nicheTag: 'Prêt Immobilier • Top CPC',
    searchCue: '>50K/mo',
    labelId: 'France Prêt Immobilier, Taux Endettement 35% & Frais Notaire',
    labelEn: 'France Mortgage Simulator, 35% Debt Ratio & Notary Fees',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'France Simulateur Prêt Immobilier, Capacité d’Emprunt (35% HCSF) & Frais de Notaire',
    toolId: 'fr-pret-immobilier-notaire',
    keyword: 'simulateur pret immobilier et frais de notaire',
    audience: 'French homebuyers evaluating ancien (~7.5%) vs neuf (~2.5%) notary fees and HCSF 35% borrowing cap',
    inputs:
      'Type de bien (Ancien ~7.5% vs Neuf VEFA ~2.5%), Prix du bien (€), Apport personnel (€), Revenus nets mensuels du foyer (€), Crédits en cours (€), Taux d’intérêt (% annuel), Assurance emprunteur (%), et Durée (15/20/25 ans)',
    formula:
      'Frais de Notaire estimés selon Ancien/Neuf; Montant emprunté = Prix + Notaire - Apport; Mensualité (capital + intérêts + assurance); Taux d’endettement = (Mensualité + Crédits en cours) / Revenus nets (alerte règle HCSF 35%); Tableau d’amortissement annuel + export .xlsx',
    schema: 'FinancialProduct',
    height: 640,
    language: 'Français (French)',
    xlsx: true,
  },
  {
    id: 'fr-salaire-brut-net',
    country: 'FR',
    countryLabel: 'France',
    niche: 'tax',
    nicheTag: 'Brut en Net • Top CPC',
    searchCue: '>80K/mo',
    labelId: 'France Calculateur Salaire Brut en Net (Cadre) & Impôt',
    labelEn: 'France Gross-to-Net Salary (Cadre/Non-Cadre) & Withholding Tax',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'France Calculateur Salaire Brut en Net (Cadre / Non-Cadre) & Prélèvement à la Source',
    toolId: 'fr-salaire-brut-net',
    keyword: 'calcul salaire brut en net france',
    audience: 'French employees, cadres, and job candidates converting annual/monthly gross salary to net after tax',
    inputs:
      'Salaire Brut (Horaire/Mensuel/Annuel €), Statut (Non-Cadre ~22%, Cadre ~25%, Fonction Publique ~15%), Temps de travail (%), Nombre de mois (12 ou 13 mois), et Taux de prélèvement à la source (%)',
    formula:
      'Salaire Net Avant Impôt = Brut * (1 - Taux Cotisations Sociales); Net Imposable ≈ Net Avant Impôt + CSG/CRDS non déductible (~2.9% du brut); Impôt sur le Revenu = Net Imposable * Taux PAS (ou barème progressif par parts); Net Après Impôt = Net Avant Impôt - Impôt',
    schema: 'FinancialProduct',
    height: 590,
    language: 'Français (French)',
    xlsx: true,
  },
  {
    id: 'se-bolan-amortering',
    country: 'SE',
    countryLabel: 'Sweden',
    niche: 'mortgage',
    nicheTag: 'Bolån & Amortering • High CPC',
    searchCue: '>20K/mo',
    labelId: 'Sweden Bolånekalkyl, Amorteringskrav & Ränteavdrag',
    labelEn: 'Sweden Mortgage (Bolån), Amortization Rules & Tax Deduction',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Sverige Bolånekalkyl: Månadskostnad, Amorteringskrav (Skuldkvot) & Ränteavdrag',
    toolId: 'se-bolan-amorteringskrav',
    keyword: 'bolanekalkyl och amorteringskrav',
    audience: 'Swedish apartment (BRF) & house buyers calculating mandatory Finansinspektionen amortization rules',
    inputs:
      'Bostadspris (SEK), Kontantinsats (SEK, min 15%), Hushållets Bruttoårsinkomst (SEK), Bolåneränta (% per år), Månadsavgift BRF / Driftkostnad (SEK), och Kvar-att-leva-på (KALP) jämförelse',
    formula:
      'Belåningsgrad (LTV) = Lån / Pris; Amorteringskrav = 2% om LTV > 70%, 1% om 50% < LTV <= 70%, +1% extra om Lån > 4.5 × Bruttoårsinkomst (Skuldkvot); Brutto Ränta/mån = Lån * Ränta / 12; Ränteavdrag (30% upp till 100k SEK/person, 21% över); Total Nettokostnad/mån',
    schema: 'FinancialProduct',
    height: 630,
    language: 'Svenska (Swedish)',
    xlsx: true,
  },
  {
    id: 'se-nettolon-skatt',
    country: 'SE',
    countryLabel: 'Sweden',
    niche: 'tax',
    nicheTag: 'Nettolön & Skatt • High CPC',
    searchCue: '>25K/mo',
    labelId: 'Sweden Räkna ut Nettolön (Kommunalskatt & Statlig Skatt)',
    labelEn: 'Sweden Net Salary Calculator (Municipal & State Tax)',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Sverige Skatteuträkning: Räkna ut Nettolön efter Kommunalskatt, Jobbskatteavdrag & Statlig Skatt',
    toolId: 'se-nettolon-skatt',
    keyword: 'rakna ut nettolon efter skatt',
    audience: 'Swedish workers and professionals checking monthly take-home pay across municipalities (29%–35%)',
    inputs:
      'Bruttolön per månad (SEK), Kommunalskattesats (%, t.ex. Stockholm ~30.36%, Göteborg ~32.6%, Malmö ~32.4%), Kyrkoavgift toggle (+~1%), och Tjänstepension / Förmånsbil (SEK)',
    formula:
      'Grundavdrag enligt inkomstskikt; Kommunalskatt = Beskattningsbar inkomst * Kommunalskatt%; Statlig Inkomstskatt = 20% på årsinkomst över brytpunkt (~615.300 SEK); Dra av Jobbskatteavdrag; Visa Nettolön/månad, effektiv skattesats och marginalskatt',
    schema: 'FinancialProduct',
    height: 590,
    language: 'Svenska (Swedish)',
    xlsx: true,
  },
  {
    id: 'es-hipoteca-itp',
    country: 'ES',
    countryLabel: 'Spain',
    niche: 'mortgage',
    nicheTag: 'Hipoteca & ITP • Top CPC',
    searchCue: '>40K/mo',
    labelId: 'Spain Simulador de Hipoteca, Gastos (ITP/IVA + AJD) & Cuota',
    labelEn: 'Spain Mortgage Simulator, Buyer Taxes (ITP/IVA) & Monthly Quota',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'España Simulador de Hipoteca (Fija/Variable) y Gastos de Compra (ITP / IVA + AJD + Notaría) + .xlsx',
    toolId: 'es-hipoteca-gastos',
    keyword: 'simulador hipoteca y gastos compra españa',
    audience: 'Spanish homebuyers across Madrid (6%), Cataluña (10%), Andalucía (7%), and Valencia (10%)',
    inputs:
      'Comunidad Autónoma (ITP preset 6%–10%), Tipo de Vivienda (Segunda Mano ITP vs Obra Nueva 10% IVA + AJD), Precio (€), Ahorro Aportado (€), Ingresos Netos Mensuales (€), Interés TIN (%), y Plazo (años)',
    formula:
      'Impuestos Compra = Precio * (ITP% o 10% IVA + AJD%) + ~1.500€ Notaría/Registro; Importe Hipoteca = Precio - (Ahorro - Impuestos); Cuota Mensual sistema francés; Ratio Endeudamiento = Cuota / Ingresos Netos (aviso > 35%); Cuadro amortización anual + .xlsx',
    schema: 'FinancialProduct',
    height: 640,
    language: 'Español (Spanish)',
    xlsx: true,
  },
  {
    id: 'es-sueldo-neto-irpf',
    country: 'ES',
    countryLabel: 'Spain',
    niche: 'tax',
    nicheTag: 'Sueldo Neto & IRPF • Top CPC',
    searchCue: '>50K/mo',
    labelId: 'Spain Calculadora Sueldo Neto, IRPF & Seguridad Social',
    labelEn: 'Spain Net Salary Calculator (IRPF & Social Security)',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'España Calculadora de Sueldo Neto Anual y Mensual (12 o 14 Pagas), Retención IRPF y Seguridad Social',
    toolId: 'es-sueldo-neto-irpf',
    keyword: 'calculadora sueldo neto irpf españa',
    audience: 'Spanish salaried employees comparing 12 vs 14 payments (pagas extras) and IRPF withholding',
    inputs:
      'Salario Bruto Anual (€), Número de Pagas (12 o 14 pagas), Edad, Situación Familiar (Soltero/Casado + Hijos a cargo), Tipo Contrato (Indefinido vs Temporal), y Comunidad Autónoma',
    formula:
      'Cotización Seguridad Social trabajador (~6.47% hasta base máxima: contingencias comunes 4.7% + desempleo + MEI + FP); Base Liquidable IRPF = Bruto - Seg. Social - Reducción rendimientos trabajo - Mínimo personal/familiar; Aplicar tramos estatales + autonómicos IRPF; Sueldo Neto por paga',
    schema: 'FinancialProduct',
    height: 610,
    language: 'Español (Spanish)',
    xlsx: true,
  },
  {
    id: 'sg-bto-absd-tdsr',
    country: 'SG',
    countryLabel: 'Singapore',
    niche: 'mortgage',
    nicheTag: 'BTO/Condo ABSD • Ultra High CPC',
    searchCue: '>15K/mo',
    labelId: 'Singapore Mortgage, TDSR/MSR 30%/55% & ABSD/BSD Stamp Duty',
    labelEn: 'Singapore Mortgage, TDSR/MSR & ABSD/BSD Stamp Duty',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Singapore Property Mortgage, TDSR/MSR Affordability & BSD/ABSD Stamp Duty Calculator + .xlsx',
    toolId: 'sg-mortgage-absd-tdsr',
    keyword: 'singapore absd tdsr mortgage calculator',
    audience: 'Singapore Citizens, PRs, and foreigners buying HDB BTO/Resale, EC, or Private Condo',
    inputs:
      'Property Type (HDB/EC capped by 30% MSR vs Private Condo 55% TDSR), Residency & Property Count (SC 1st/2nd/3rd, PR 1st/2nd, Foreigner), Property Price (SGD), Loan-to-Value (75% Bank / 80% HDB), Interest Rate (%), Stress-Test Rate (4% MAS), Tenor (years), Gross Monthly Household Income & Existing Debt (SGD)',
    formula:
      'Compute tiered BSD (1% to 6%) + ABSD (0%, 20%, 30%, 60%); Compute Actual Monthly Payment vs MAS 4% Stress-Test Payment; Check MSR <= 30% (HDB/EC) and TDSR <= 55% (all properties); Show Cash + CPF OA required upfront & amortization .xlsx',
    schema: 'FinancialProduct',
    height: 650,
    language: 'English (Singapore)',
    xlsx: true,
  },
  {
    id: 'sg-cpf-iras-tax',
    country: 'SG',
    countryLabel: 'Singapore',
    niche: 'tax',
    nicheTag: 'CPF & IRAS Tax • High CPC',
    searchCue: '>20K/mo',
    labelId: 'Singapore Take-Home Pay, CPF OA/SA/MA & IRAS Tax Estimator',
    labelEn: 'Singapore Take-Home Pay, CPF Split & IRAS Tax Estimator',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Singapore Take-Home Salary, CPF Contribution (OA/SA/MA) & IRAS Income Tax Calculator',
    toolId: 'sg-cpf-iras-tax',
    keyword: 'singapore cpf and income tax calculator',
    audience: 'Singapore employees and PMETs calculating monthly cash take-home, CPF OA housing budget, and YA tax',
    inputs:
      'Monthly Ordinary Wage (SGD, subject to OW ceiling), Annual Bonus / AWS (SGD), Age Bracket (<=55, 55-60, 60-65, 65-70, >70), Residency (SC/PR vs EP/Foreigner), and Extra Tax Reliefs (SRS, Parent, Course Fees SGD)',
    formula:
      'Apply age-based Employee (up to 20%) & Employer (up to 17%) CPF rates capped at OW & Annual CPF Ceiling; Allocate CPF into OA, SA, and MA buckets; Chargeable Income = Annual Gross - Employee CPF - Earned Income Relief - Extra Reliefs; Apply IRAS progressive brackets (0%–24%)',
    schema: 'FinancialProduct',
    height: 620,
    language: 'English (Singapore)',
    xlsx: true,
  },
  {
    id: 'b2b-saas-roas-ltv-cac',
    country: 'GLOBAL',
    countryLabel: 'Global Tier-1',
    niche: 'b2b-ecom',
    nicheTag: 'B2B SaaS / Ads • Ultra High CPC',
    searchCue: '>12K/mo',
    labelId: 'B2B SaaS & Paid Ads Unit Economics (ROAS, LTV:CAC) + .xlsx',
    labelEn: 'B2B SaaS & Paid Ads Unit Economics (ROAS, LTV:CAC) + .xlsx',
    category: 'Kombinasi (Kalkulator + Konverter + Export .xlsx)',
    name: 'B2B SaaS & E-Commerce Unit Economics Simulator: LTV:CAC, Payback Months & Break-Even ROAS + .xlsx',
    toolId: 'saas-ltv-cac-roas-simulator',
    keyword: 'saas ltv cac ratio and roas calculator',
    audience: 'Founders, performance marketers, and SaaS CFOs across US, UK, EU, AU, and SG',
    inputs:
      'ARPA / Average Order Value ($), Gross Margin (%), Monthly Logo Churn Rate (%), Monthly Ad & Sales Spend ($), New Customers Acquired / Month, and Onboarding Cost ($)',
    formula:
      'CAC = Monthly Ad & Sales Spend / New Customers; LTV = (ARPA * Gross Margin%) / Monthly Churn%; LTV:CAC Ratio = LTV / CAC (Target >= 3.0x); CAC Payback (months) = CAC / (ARPA * Gross Margin%); Break-Even ROAS = 1 / Gross Margin%; Export 12-month SaaS cohort .xlsx',
    schema: 'BusinessApplication',
    height: 620,
    language: 'English (US)',
    xlsx: true,
  },
  {
    id: 'fire-compound-etf-inflation',
    country: 'GLOBAL',
    countryLabel: 'Global Tier-1',
    niche: 'credit-invest',
    nicheTag: 'Wealth & FIRE • High CPC',
    searchCue: '>60K/mo',
    labelId: 'Compound Interest, ETF Portfolio & Inflation FIRE + .xlsx',
    labelEn: 'Compound Interest, ETF Portfolio & Inflation FIRE + .xlsx',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Compound Interest, Index ETF Wealth & Inflation-Adjusted FIRE Retirement Simulator + .xlsx',
    toolId: 'compound-interest-fire-simulator',
    keyword: 'compound interest and fire retirement calculator',
    audience: 'Retail investors, FIRE planners, and wealth builders in US, UK, EU, AU, CA, SG, and ID',
    inputs:
      'Currency selector (USD $, EUR €, GBP £, AUD A$, SGD S$, IDR Rp), Starting Principal, Monthly Contribution, Annual Contribution Step-Up (%), Expected Annual Return (%), Inflation Rate (%), Expense Ratio / Fee (%), Years to Invest, and Safe Withdrawal Rate (4% rule)',
    formula:
      'Monthly Effective Return = ((1 + NominalRate - Fee)^(1/12)) - 1; Simulate month-by-month compounding with annual step-up contributions; Real Purchasing Power = Nominal Balance / (1 + Inflation)^Years; Monthly Safe Withdrawal Income = Real Balance * SWR% / 12; Export year-by-year .xlsx projection',
    schema: 'FinancialProduct',
    height: 640,
    language: 'English (US)',
    xlsx: true,
  },
  {
    id: 'id-kpr-bphtb-cicilan',
    country: 'ID',
    countryLabel: 'Indonesia',
    niche: 'mortgage',
    nicheTag: 'KPR & Properti • Top CPC ID',
    searchCue: '>40K/mo',
    labelId: 'Simulasi KPR Bank (Fix + Floating), DSR & BPHTB + .xlsx',
    labelEn: 'Indonesia KPR Mortgage (Fix + Floating) & BPHTB + .xlsx',
    category: 'Simulasi Mortgage / Kredit / Properti',
    name: 'Kalkulator Simulasi KPR Bank (Bunga Fix & Floating), Rasio DSR 30% & Biaya BPHTB + Excel (.xlsx)',
    toolId: 'simulasi-kpr-bphtb-id',
    keyword: 'simulasi kpr bank cicilan per bulan dan biaya akad',
    audience: 'calon pembeli rumah pertama, karyawan, dan keluarga muda di Indonesia',
    inputs:
      'Harga Rumah (Rp), Uang Muka / DP (% atau Rp), Tenor KPR (tahun), Masa & Bunga Fix (% p.a., misal 3 tahun 5.5%), Estimasi Bunga Floating (% p.a., misal 11.5%), Penghasilan Bersih Bulanan (Rp), Cicilan Lain (Rp), dan NPOPTKP Daerah (Rp 60–80 juta)',
    formula:
      'Plafon KPR = Harga - DP; Cicilan Masa Fix = Anuitas pada Bunga Fix; Sisa Pokok akhir masa fix dihitung ulang dengan Bunga Floating untuk sisa tenor; Rasio DSR = (Cicilan Tertinggi + Cicilan Lain) / Penghasilan; Estimasi BPHTB = 5% × max(0, Harga - NPOPTKP); Export tabel angsuran .xlsx berumus =PMT/=SUM',
    schema: 'FinancialProduct',
    height: 650,
    language: 'Bahasa Indonesia',
    xlsx: true,
  },
  {
    id: 'hpp-umkm',
    country: 'ID',
    countryLabel: 'Indonesia',
    niche: 'b2b-ecom',
    nicheTag: 'UMKM & Margin • High Search ID',
    searchCue: '>25K/mo',
    labelId: 'Kalkulator HPP & Margin UMKM + .xlsx',
    labelEn: 'COGS & Profit Margin Calculator + .xlsx',
    category: 'Kombinasi (Kalkulator + Konverter + Export .xlsx)',
    name: 'Kalkulator HPP, Break-Even Point & Margin Profit UMKM + Template Excel (.xlsx)',
    toolId: 'kalkulator-hpp-umkm',
    keyword: 'cara menghitung hpp dan margin keuntungan usaha',
    audience: 'pemilik UMKM, penjual online shop, dan pelaku usaha kuliner',
    inputs:
      'Modal bahan baku, biaya kemasan per unit, biaya tenaga kerja & operasional, jumlah unit produksi, biaya admin marketplace (%), dan target margin keuntungan (%)',
    formula:
      'HPP/unit = Total Biaya Produksi / Jumlah Unit; Harga Jual Ideal = HPP / (1 - (Margin% + BiayaAdmin%)/100); Laba Bersih/unit = Harga Jual - HPP - Biaya Admin; BEP Unit = Biaya Tetap / (Harga Jual - Biaya Variabel/unit)',
    schema: 'BusinessApplication',
    height: 600,
    language: 'Bahasa Indonesia',
    xlsx: true,
  },
  {
    id: 'pph21-gaji',
    country: 'ID',
    countryLabel: 'Indonesia',
    niche: 'tax',
    nicheTag: 'Pajak & Gaji • High Search ID',
    searchCue: '>30K/mo',
    labelId: 'Kalkulator Gaji Bersih & PPh 21 TER + Slip .xlsx',
    labelEn: 'Net Salary & PPh 21 TER Calculator + .xlsx',
    category: 'Kalkulator Finansial / Bisnis / Pajak',
    name: 'Kalkulator Gaji Bersih (Take Home Pay) & Simulasi Potongan PPh 21 TER + Slip Excel (.xlsx)',
    toolId: 'kalkulator-gaji-bersih',
    keyword: 'kalkulator gaji bersih take home pay dan potongan pajak',
    audience: 'karyawan swasta, HRD, dan freelancer di Indonesia',
    inputs:
      'Gaji pokok bulanan, tunjangan tetap, status PTKP (TK/0, K/0, K/1, K/2), iuran BPJS Kesehatan & Ketenagakerjaan (%), serta bonus/lembur',
    formula:
      'Penghasilan Bruto = Gaji Pokok + Tunjangan + Bonus; Potongan BPJS = Bruto × Persentase Iuran; Estimasi Pajak Bulanan = Bruto × Tarif Efektif sesuai kategori PTKP; Take Home Pay = Bruto - Total Potongan',
    schema: 'FinancialProduct',
    height: 580,
    language: 'Bahasa Indonesia',
    xlsx: true,
  },
  {
    id: 'konverter-tanah',
    country: 'ID',
    countryLabel: 'Indonesia',
    niche: 'mortgage',
    nicheTag: 'Properti & Konverter • High Search ID',
    searchCue: '>15K/mo',
    labelId: 'Konverter Luas Tanah & Estimasi Biaya Bangunan + .xlsx',
    labelEn: 'Land Area Converter & Build Cost Estimator + .xlsx',
    category: 'Konverter Satuan / Unit Converter Multi-Skala',
    name: 'Konverter Luas Tanah (m², Hektar, Ubin/Tumbak) & Estimasi RAB Bangunan',
    toolId: 'konverter-tanah-rab',
    keyword: 'konverter luas tanah tumbak ubin ke meter persegi dan estimasi rab',
    audience: 'calon pembeli tanah, arsitek, kontraktor, dan pemilik rumah',
    inputs:
      'Luas lahan, satuan asal (m², Hektar, Are, Ubin/Tumbak 14m², Bata), rasio KDB bangunan (%), serta estimasi biaya bangun per m² (Rp)',
    formula:
      'Konversi serentak ke seluruh satuan (1 ha = 10.000 m², 1 tumbak/ubin = 14 m², 1 are = 100 m²); Luas Bangunan Maksimal = Luas m² × KDB%; Estimasi RAB Awal = Luas Bangunan × Biaya/m²',
    schema: 'UtilitiesApplication',
    height: 540,
    language: 'Bahasa Indonesia',
    xlsx: true,
  },
  {
    id: 'rab-sekolah',
    country: 'ID',
    countryLabel: 'Indonesia',
    niche: 'b2b-ecom',
    nicheTag: 'Template Excel .xlsx • High Search ID',
    searchCue: '>10K/mo',
    labelId: 'Generator Template RAB Kegiatan / Sekolah (.xlsx)',
    labelEn: 'Dynamic Budget & Event Planner (.xlsx) Generator',
    category: 'Generator Template Excel (.xlsx) Berumus Aktif',
    name: 'Generator Rencana Anggaran Biaya (RAB) Dinamis + Export Excel (.xlsx) Berumus',
    toolId: 'generator-rab-dinamis',
    keyword: 'contoh format rab kegiatan dan template excel otomatis',
    audience: 'panitia kegiatan, guru/bendahara sekolah, komunitas, dan UKM',
    inputs:
      'Nama kegiatan, daftar pos anggaran (tambah/hapus baris item dinamis: nama item, volume, satuan, harga satuan, kategori), serta dana cadangan/pajak (%)',
    formula:
      'Subtotal per item = Volume × Harga Satuan; Total Anggaran Dasar = SUM(Subtotal); Dana Cadangan = Total Dasar × Cadangan%; Grand Total = Total Dasar + Dana Cadangan (di Excel pakai rumus =C*D dan =SUM)',
    schema: 'EducationalApplication',
    height: 620,
    language: 'Bahasa Indonesia',
    xlsx: true,
  },
];

function clampTypoMax(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 2;
  return Math.max(1, Math.min(5, Math.round(num)));
}

function clampWidgetHeight(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 560;
  return Math.max(260, Math.min(1400, Math.round(num)));
}

function deriveSliderVariablesHint(inputsSpec: string, en = false): string {
  const cleaned = (inputsSpec || '')
    .replace(/\([^)]*\)/g, '')
    .split(/[,;]/)
    .map((part) => part.replace(/^\s*(?:dan|and|serta|plus)\s+/i, '').trim())
    .filter(
      (part) =>
        part.length >= 4 &&
        !/^(?:us state|state|province|region|country|currency|tax region|type|status|buyer|residency|pilihan|jenis)/i.test(
          part
        )
    )
    .slice(0, 4);

  if (cleaned.length === 0) {
    return en
      ? 'Key numeric & percentage variables in the formula (two-way sync slider <-> number input)'
      : 'Variabel numerik & persentase utama dalam formula (sinkron dua arah slider <-> kolom angka)';
  }
  return cleaned.join(', ');
}

function loadSavedDraft(en = false): PromptBuilderDraft {
  const fallback = getLocalizedDefaultDraft(en);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PromptBuilderDraft> & {
      humanSentenceRhythm?: boolean;
      humanReflectiveTone?: boolean;
    };
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      var_akibat: typeof parsed.var_akibat === 'string' ? parsed.var_akibat : '',
      var_maka: typeof parsed.var_maka === 'string' ? parsed.var_maka : '',
      var_padahal: typeof parsed.var_padahal === 'string' ? parsed.var_padahal : '',
      var_bahkan: typeof parsed.var_bahkan === 'string' ? parsed.var_bahkan : '',
      var_tetapi: typeof parsed.var_tetapi === 'string' ? parsed.var_tetapi : '',
      var_bahasa:
        typeof parsed.var_bahasa === 'string' && parsed.var_bahasa.trim()
          ? parsed.var_bahasa
          : fallback.var_bahasa,
      var_proposaljudul:
        typeof parsed.var_proposaljudul === 'string' ? parsed.var_proposaljudul : '',
      ruleFormatGuide:
        typeof parsed.ruleFormatGuide === 'boolean' ? parsed.ruleFormatGuide : true,
      ruleSeoEeat: typeof parsed.ruleSeoEeat === 'boolean' ? parsed.ruleSeoEeat : true,
      ruleNoH1: typeof parsed.ruleNoH1 === 'boolean' ? parsed.ruleNoH1 : true,
      ruleSingleMdFile:
        typeof parsed.ruleSingleMdFile === 'boolean' ? parsed.ruleSingleMdFile : true,
      ruleHelpfulDepthFaq:
        typeof parsed.ruleHelpfulDepthFaq === 'boolean' ? parsed.ruleHelpfulDepthFaq : true,
      ruleHelpfulMinWords: Math.max(
        500,
        Math.min(2500, Math.round(Number(parsed.ruleHelpfulMinWords) || 800))
      ),
      ruleVisitorNeedsSection:
        typeof parsed.ruleVisitorNeedsSection === 'boolean'
          ? parsed.ruleVisitorNeedsSection
          : true,
      humanTouchEnabled:
        typeof parsed.humanTouchEnabled === 'boolean' ? parsed.humanTouchEnabled : false,
      humanFirstHandExp:
        typeof parsed.humanFirstHandExp === 'boolean'
          ? parsed.humanFirstHandExp
          : typeof parsed.humanReflectiveTone === 'boolean'
          ? parsed.humanReflectiveTone
          : true,
      humanAiCadence:
        typeof parsed.humanAiCadence === 'boolean'
          ? parsed.humanAiCadence
          : typeof parsed.humanSentenceRhythm === 'boolean'
          ? parsed.humanSentenceRhythm
          : true,
      humanClearStance:
        typeof parsed.humanClearStance === 'boolean'
          ? parsed.humanClearStance
          : typeof parsed.humanReflectiveTone === 'boolean'
          ? parsed.humanReflectiveTone
          : true,
      humanTypoEnabled:
        typeof parsed.humanTypoEnabled === 'boolean' ? parsed.humanTypoEnabled : true,
      humanTypoMaxPerArticle: clampTypoMax(parsed.humanTypoMaxPerArticle),
      columnistBriefEnabled:
        typeof parsed.columnistBriefEnabled === 'boolean' ? parsed.columnistBriefEnabled : true,
      var_bidang: typeof parsed.var_bidang === 'string' ? parsed.var_bidang : '',
      var_target_reader1:
        typeof parsed.var_target_reader1 === 'string' ? parsed.var_target_reader1 : '',
      var_target_reader2:
        typeof parsed.var_target_reader2 === 'string' ? parsed.var_target_reader2 : '',
      var_topic: typeof parsed.var_topic === 'string' ? parsed.var_topic : '',
      var_A: typeof parsed.var_A === 'string' ? parsed.var_A : '',
      var_B: typeof parsed.var_B === 'string' ? parsed.var_B : '',
      var_berbagai_segi_vital:
        typeof parsed.var_berbagai_segi_vital === 'string'
          ? parsed.var_berbagai_segi_vital
          : '',
      columnistIncludeAntiCadence:
        typeof parsed.columnistIncludeAntiCadence === 'boolean'
          ? parsed.columnistIncludeAntiCadence
          : true,
      columnistIncludeStructure:
        typeof parsed.columnistIncludeStructure === 'boolean'
          ? parsed.columnistIncludeStructure
          : true,
      stage3DraftText:
        typeof parsed.stage3DraftText === 'string' ? parsed.stage3DraftText : '',
      stage3RuleDeepen:
        typeof parsed.stage3RuleDeepen === 'boolean' ? parsed.stage3RuleDeepen : true,
      stage3RuleRhythm:
        typeof parsed.stage3RuleRhythm === 'boolean' ? parsed.stage3RuleRhythm : true,
      stage3RuleCleanAi:
        typeof parsed.stage3RuleCleanAi === 'boolean' ? parsed.stage3RuleCleanAi : true,
      stage3RulePreserveFacts:
        typeof parsed.stage3RulePreserveFacts === 'boolean'
          ? parsed.stage3RulePreserveFacts
          : true,
      stage3ActionPrimary:
        typeof parsed.stage3ActionPrimary === 'string' && parsed.stage3ActionPrimary.trim()
          ? parsed.stage3ActionPrimary
          : DEFAULT_DRAFT.stage3ActionPrimary,
      stage3ActionSecondary:
        typeof parsed.stage3ActionSecondary === 'string'
          ? parsed.stage3ActionSecondary
          : DEFAULT_DRAFT.stage3ActionSecondary,
      stage3Tones:
        Array.isArray(parsed.stage3Tones) && parsed.stage3Tones.length > 0
          ? parsed.stage3Tones.filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
          : DEFAULT_DRAFT.stage3Tones,
      stage3Persona:
        typeof parsed.stage3Persona === 'string' && parsed.stage3Persona.trim()
          ? parsed.stage3Persona
          : DEFAULT_DRAFT.stage3Persona,
      stage3Expertise:
        typeof parsed.stage3Expertise === 'string'
          ? parsed.stage3Expertise
          : DEFAULT_DRAFT.stage3Expertise,
      stage3AddBullets:
        typeof parsed.stage3AddBullets === 'boolean'
          ? parsed.stage3AddBullets
          : DEFAULT_DRAFT.stage3AddBullets,
      stage3BulletsStyle:
        typeof parsed.stage3BulletsStyle === 'string' && parsed.stage3BulletsStyle.trim()
          ? parsed.stage3BulletsStyle
          : DEFAULT_DRAFT.stage3BulletsStyle,
      stage3AddTable:
        typeof parsed.stage3AddTable === 'boolean'
          ? parsed.stage3AddTable
          : DEFAULT_DRAFT.stage3AddTable,
      stage3TableStyle:
        typeof parsed.stage3TableStyle === 'string' && parsed.stage3TableStyle.trim()
          ? parsed.stage3TableStyle
          : DEFAULT_DRAFT.stage3TableStyle,
      stage3AddQuotes:
        typeof parsed.stage3AddQuotes === 'boolean'
          ? parsed.stage3AddQuotes
          : DEFAULT_DRAFT.stage3AddQuotes,
      stage3QuoteStyle:
        typeof parsed.stage3QuoteStyle === 'string' && parsed.stage3QuoteStyle.trim()
          ? parsed.stage3QuoteStyle
          : DEFAULT_DRAFT.stage3QuoteStyle,
      stage3AddImage:
        typeof parsed.stage3AddImage === 'boolean'
          ? parsed.stage3AddImage
          : DEFAULT_DRAFT.stage3AddImage,
      stage3ImageSize:
        parsed.stage3ImageSize === 'sedang' || parsed.stage3ImageSize === 'thumbnail'
          ? parsed.stage3ImageSize
          : 'kecil',
      stage3ImageSourceRule:
        typeof parsed.stage3ImageSourceRule === 'string' && parsed.stage3ImageSourceRule.trim()
          ? parsed.stage3ImageSourceRule
          : DEFAULT_DRAFT.stage3ImageSourceRule,
      stage3OutputFormat:
        parsed.stage3OutputFormat === 'plain text' || parsed.stage3OutputFormat === 'html'
          ? parsed.stage3OutputFormat
          : 'markdown',
      stage3DirectCopyNoWrapper:
        typeof parsed.stage3DirectCopyNoWrapper === 'boolean'
          ? parsed.stage3DirectCopyNoWrapper
          : DEFAULT_DRAFT.stage3DirectCopyNoWrapper,
      stage3SelectedNoteSlug:
        typeof parsed.stage3SelectedNoteSlug === 'string'
          ? parsed.stage3SelectedNoteSlug.trim()
          : '',
      stage3RecentNoteSlugs: Array.isArray(parsed.stage3RecentNoteSlugs)
        ? Array.from(
            new Set(
              parsed.stage3RecentNoteSlugs
                .filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
                .map((s) => s.trim())
            )
          ).slice(0, 8)
        : [],
      widgetTargetMode:
        parsed.widgetTargetMode === 'aistudio-button' ||
        parsed.widgetTargetMode === 'markdown-block' ||
        parsed.widgetTargetMode === 'both'
          ? parsed.widgetTargetMode
          : DEFAULT_DRAFT.widgetTargetMode,
      widgetToolCategory:
        typeof parsed.widgetToolCategory === 'string' && parsed.widgetToolCategory.trim()
          ? parsed.widgetToolCategory
          : DEFAULT_DRAFT.widgetToolCategory,
      widgetToolName:
        typeof parsed.widgetToolName === 'string' ? parsed.widgetToolName : DEFAULT_DRAFT.widgetToolName,
      widgetToolId:
        typeof parsed.widgetToolId === 'string' ? parsed.widgetToolId : DEFAULT_DRAFT.widgetToolId,
      widgetSeoKeyword:
        typeof parsed.widgetSeoKeyword === 'string'
          ? parsed.widgetSeoKeyword
          : DEFAULT_DRAFT.widgetSeoKeyword,
      widgetTargetAudience:
        typeof parsed.widgetTargetAudience === 'string'
          ? parsed.widgetTargetAudience
          : DEFAULT_DRAFT.widgetTargetAudience,
      widgetInputsSpec:
        typeof parsed.widgetInputsSpec === 'string'
          ? parsed.widgetInputsSpec
          : DEFAULT_DRAFT.widgetInputsSpec,
      widgetFormulaSpec:
        typeof parsed.widgetFormulaSpec === 'string'
          ? parsed.widgetFormulaSpec
          : DEFAULT_DRAFT.widgetFormulaSpec,
      widgetOutputKpi:
        typeof parsed.widgetOutputKpi === 'boolean'
          ? parsed.widgetOutputKpi
          : DEFAULT_DRAFT.widgetOutputKpi,
      widgetOutputChartBar:
        typeof parsed.widgetOutputChartBar === 'boolean'
          ? parsed.widgetOutputChartBar
          : DEFAULT_DRAFT.widgetOutputChartBar,
      widgetOutputTable:
        typeof parsed.widgetOutputTable === 'boolean'
          ? parsed.widgetOutputTable
          : DEFAULT_DRAFT.widgetOutputTable,
      widgetOutputCopyBtn:
        typeof parsed.widgetOutputCopyBtn === 'boolean'
          ? parsed.widgetOutputCopyBtn
          : DEFAULT_DRAFT.widgetOutputCopyBtn,
      widgetOutputXlsxExport:
        typeof parsed.widgetOutputXlsxExport === 'boolean'
          ? parsed.widgetOutputXlsxExport
          : DEFAULT_DRAFT.widgetOutputXlsxExport,
      widgetSchemaType:
        typeof parsed.widgetSchemaType === 'string' && parsed.widgetSchemaType.trim()
          ? parsed.widgetSchemaType
          : DEFAULT_DRAFT.widgetSchemaType,
      widgetInitialHeight: clampWidgetHeight(parsed.widgetInitialHeight),
      widgetLanguage:
        typeof parsed.widgetLanguage === 'string' && parsed.widgetLanguage.trim()
          ? parsed.widgetLanguage
          : DEFAULT_DRAFT.widgetLanguage,
      widgetIncludeSeoArticle:
        typeof parsed.widgetIncludeSeoArticle === 'boolean'
          ? parsed.widgetIncludeSeoArticle
          : DEFAULT_DRAFT.widgetIncludeSeoArticle,
      widgetIncludeVisitorNeeds:
        typeof parsed.widgetIncludeVisitorNeeds === 'boolean'
          ? parsed.widgetIncludeVisitorNeeds
          : DEFAULT_DRAFT.widgetIncludeVisitorNeeds,
      widgetRuleSandboxTheme:
        typeof parsed.widgetRuleSandboxTheme === 'boolean'
          ? parsed.widgetRuleSandboxTheme
          : DEFAULT_DRAFT.widgetRuleSandboxTheme,
      widgetRuleNoExternalCdn:
        typeof parsed.widgetRuleNoExternalCdn === 'boolean'
          ? parsed.widgetRuleNoExternalCdn
          : DEFAULT_DRAFT.widgetRuleNoExternalCdn,
      widgetRulePureOoxmlXlsx:
        typeof parsed.widgetRulePureOoxmlXlsx === 'boolean'
          ? parsed.widgetRulePureOoxmlXlsx
          : DEFAULT_DRAFT.widgetRulePureOoxmlXlsx,
      widgetRuleSeoAdsenseGuard:
        typeof parsed.widgetRuleSeoAdsenseGuard === 'boolean'
          ? parsed.widgetRuleSeoAdsenseGuard
          : DEFAULT_DRAFT.widgetRuleSeoAdsenseGuard,
      widgetEnableVariableSliders:
        typeof parsed.widgetEnableVariableSliders === 'boolean'
          ? parsed.widgetEnableVariableSliders
          : DEFAULT_DRAFT.widgetEnableVariableSliders,
      widgetSliderVariablesSpec:
        typeof parsed.widgetSliderVariablesSpec === 'string'
          ? parsed.widgetSliderVariablesSpec
          : DEFAULT_DRAFT.widgetSliderVariablesSpec,
      widgetSliderImpactNarration:
        typeof parsed.widgetSliderImpactNarration === 'boolean'
          ? parsed.widgetSliderImpactNarration
          : DEFAULT_DRAFT.widgetSliderImpactNarration,
      widgetSliderScenarioPresets:
        typeof parsed.widgetSliderScenarioPresets === 'boolean'
          ? parsed.widgetSliderScenarioPresets
          : DEFAULT_DRAFT.widgetSliderScenarioPresets,
      widgetSliderSensitivityMatrix:
        typeof parsed.widgetSliderSensitivityMatrix === 'boolean'
          ? parsed.widgetSliderSensitivityMatrix
          : DEFAULT_DRAFT.widgetSliderSensitivityMatrix,
    };
  } catch {
    return DEFAULT_DRAFT;
  }
}

function pushStage3RecentSlug(prevList: string[], slug: string): string[] {
  const clean = slug.trim();
  if (!clean) return prevList;
  return [clean, ...prevList.filter((item) => item !== clean)].slice(0, 8);
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback di bawah
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const PromptBuilderPanel: React.FC<PromptBuilderPanelProps> = ({
  onBack,
  onBackToEditor,
  onOpenNoteInEditor,
  onOpenWidgetEditor,
  onOpenImport,
  stage3Preset = null,
  notes = [],
  en,
}) => {
  const [draft, setDraft] = useState<PromptBuilderDraft>(() => loadSavedDraft(en));
  const [activeStep, setActiveStep] = useState<'all' | 1 | 2 | 3 | 'widget'>(() =>
    stage3Preset ? 3 : 'all'
  );
  const [copiedStage, setCopiedStage] = useState<1 | 2 | 3 | 'widget' | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [selectedNoteSlug, setSelectedNoteSlug] = useState<string>(
    () => stage3Preset?.slug || loadSavedDraft(en).stage3SelectedNoteSlug || ''
  );
  const [stage3NoteQuery, setStage3NoteQuery] = useState('');
  const [stage3StatusFilter, setStage3StatusFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [widgetCountryFilter, setWidgetCountryFilter] = useState<'ALL' | WidgetCountryCode>('ALL');
  const [widgetNicheFilter, setWidgetNicheFilter] = useState<'ALL' | WidgetNicheCode>('ALL');
  const [widgetIdeaQuery, setWidgetIdeaQuery] = useState('');

  const stage1Ref = useRef<HTMLElement | null>(null);
  const stage2Ref = useRef<HTMLElement | null>(null);
  const stage3Ref = useRef<HTMLElement | null>(null);
  const widgetRef = useRef<HTMLElement | null>(null);
  const proposalStage2InputRef = useRef<HTMLTextAreaElement | null>(null);
  const stage3TextInputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastAppliedPresetNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!stage3Preset) return;
    if (lastAppliedPresetNonceRef.current === stage3Preset.nonce) return;
    lastAppliedPresetNonceRef.current = stage3Preset.nonce;

    const textWithTitle = stage3Preset.title.trim()
      ? `${stage3Preset.title.trim()}\n\n${stage3Preset.contentMd || ''}`.trim()
      : stage3Preset.contentMd || '';
    const presetSlug = (stage3Preset.slug || '').trim();

    setDraft((prev) => ({
      ...prev,
      stage3DraftText: textWithTitle,
      stage3SelectedNoteSlug: presetSlug,
      stage3RecentNoteSlugs: pushStage3RecentSlug(prev.stage3RecentNoteSlugs, presetSlug),
    }));
    setSelectedNoteSlug(presetSlug);
    setActiveStep(3);

    const timer = window.setTimeout(() => {
      stage3Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      stage3TextInputRef.current?.focus();
    }, 90);
    return () => window.clearTimeout(timer);
  }, [stage3Preset]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
  }, [draft]);

  const updateField = <K extends keyof PromptBuilderDraft>(
    key: K,
    value: PromptBuilderDraft[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const stage1Prompt = useMemo(() => {
    const akibat = draft.var_akibat.trim() || '[var_akibat]';
    const maka = draft.var_maka.trim() || '[var_maka]';
    const padahal = draft.var_padahal.trim() || '[var_padahal]';
    const bahkan = draft.var_bahkan.trim() || '[var_bahkan]';
    const tetapi = draft.var_tetapi.trim() || '[var_tetapi]';
    const bahasa = draft.var_bahasa.trim() || (en ? 'English' : '[var_bahasa]');

    if (en) {
      return [
        `In your view, as a consequence / impact of: ${akibat}`,
        `therefore: ${maka}`,
        `Yet in reality, ${padahal},`,
        `in fact ${bahkan}.`,
        '',
        `However, ${tetapi}.`,
        '',
        'From that tension, first propose an overarching theme angle.',
        `Then generate 10 compelling article title ideas around this topic in ${bahasa}, so I can shortlist them. Do not write the full articles yet until I tell you which ones to expand.`,
      ].join('\n');
    }

    return [
      `Menurutmu akibat / dampak dari : ${akibat}`,
      `maka : ${maka}`,
      `Padahal, ${padahal},`,
      `bahkan ${bahkan}.`,
      '',
      `Tetapi, ${tetapi}.`,
      '',
      'Dari fenomena tersebut, coba buat dulu ide tema besarnya.',
      `Lalu buat 10 ide judul artikel yang terkait topik itu, dalam bahasa ${bahasa}, nanti aku pilah. Jangan bikin artikelnya dulu sebelum kusuruh.`,
    ].join('\n');
  }, [
    en,
    draft.var_akibat,
    draft.var_maka,
    draft.var_padahal,
    draft.var_bahkan,
    draft.var_tetapi,
    draft.var_bahasa,
  ]);

  const proposalTitleLines = useMemo(
    () =>
      draft.var_proposaljudul
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [draft.var_proposaljudul]
  );

  const stage2Prompt = useMemo(() => {
    const rawProposal = draft.var_proposaljudul.trim();
    const formattedProposal = !rawProposal
      ? '[var_proposaljudul]'
      : rawProposal.includes('\n')
      ? `\n${rawProposal}`
      : rawProposal;

    const lines: string[] = [];

    if (en) {
      if (draft.ruleFormatGuide) {
        lines.push(
          'I have uploaded the article formatting guide file expected by the Mind Log importer.'
        );
      }

      lines.push(`Your task: write full articles for these selected title proposals: ${formattedProposal},`);

      if (draft.ruleFormatGuide) {
        lines.push('strictly following the formatting schema in the uploaded .md guide file,');
      }

      if (draft.ruleSeoEeat && draft.ruleNoH1) {
        lines.push('applying strong on-page SEO and E-E-A-T principles. Do not include any H1 (#) tag inside the article body.');
      } else if (draft.ruleSeoEeat) {
        lines.push('applying strong on-page SEO and E-E-A-T principles.');
      } else if (draft.ruleNoH1) {
        lines.push('Do not include any H1 (#) tag inside the article body.');
      }

      if (draft.columnistBriefEnabled) {
        const bidang = draft.var_bidang.trim() || '[var_bidang]';
        const bahasa = draft.var_bahasa.trim() || 'English';
        const reader1 = draft.var_target_reader1.trim() || '[var_target_reader1]';
        const reader2 = draft.var_target_reader2.trim() || '[var_target_reader2]';
        const topic =
          draft.var_topic.trim() ||
          '[var_topic: e.g. general high school vs. specialized vocational tracks in the AI era]';
        const sideA = draft.var_A.trim() || '[var_A]';
        const sideB = draft.var_B.trim() || '[var_B]';
        const segiVital = draft.var_berbagai_segi_vital.trim() || '[var_berbagai_segi_vital]';

        lines.push('');
        lines.push(
          `Write as a realistic, empathetic, and incisive ${bidang} columnist—not a cliché motivational speaker or stiff encyclopedia. Use crisp, natural, grounded ${bahasa} tailored for ${reader1} and ${reader2}.`
        );
        lines.push('');
        lines.push('Context & Angle:');
        lines.push(`Explore this topic: ${topic}.`);
        lines.push(
          `Avoid simplistic black-and-white answers. Show the real paradoxes and trade-offs: when ${sideA} excels, when ${sideB} makes more sense, and what hidden pitfalls exist in each path ${segiVital}`
        );

        if (draft.columnistIncludeAntiCadence) {
          lines.push('');
          lines.push('Style & Rhythm Rules (Anti-"AI Cadence"):');
          lines.push(
            '- Target roughly 900–1,100 words so every claim has concrete depth rather than shallow bullet filler.'
          );
          lines.push(
            '- Vary sentence length naturally: alternate analytical multi-clause sentences with short, punchy statements that let the reader breathe.'
          );
          lines.push(
            '- Never open paragraphs with robotic transitions such as "In today\'s modern era,", "Undeniably,", "Ultimately,", "Moreover,", or "Furthermore,".'
          );
          lines.push(
            '- Weave in 1–2 concrete everyday scenarios (e.g., family budget trade-offs, workplace dynamics, or real learning habits) without fabricating fake statistics.'
          );
          lines.push(
            '- Acknowledge real-world limitations or uncertainty honestly so the writing feels seasoned and human.'
          );
        }

        if (draft.columnistIncludeStructure) {
          lines.push('');
          lines.push('Structure:');
          lines.push('- An opening hook that immediately touches the core tension.');
          lines.push('- Informative, specific H2 subheadings (##) rather than generic labels.');
          lines.push(
            '- A closing section offering a practical decision framework rather than preachy platitudes.'
          );
        }
      }

      if (draft.humanTouchEnabled) {
        const humanRules: string[] = [];
        const typoLimit = clampTypoMax(draft.humanTypoMaxPerArticle);

        if (draft.humanFirstHandExp) {
          humanRules.push(
            '- First-Hand Experience & Local Context: rely on tangible everyday situations (family, work, local reality) instead of abstract generic examples; admit trade-offs openly (when an approach works and when it backfires).'
          );
        }

        if (draft.humanAiCadence) {
          humanRules.push(
            '- Break "AI Cadence": mix direct short sentences with natural flowing prose; eliminate stacked robotic transitions at the start of paragraphs so shifts feel organic and conversational.'
          );
        }

        if (draft.humanClearStance) {
          humanRules.push(
            '- Clear Voice & Field Reality: take a reasoned stance on what matters most instead of flatly summarizing pros and cons; contrast ideal theory against real-world friction.'
          );
        }

        if (draft.humanTypoEnabled) {
          humanRules.push(
            `- Subtle 1-Letter Slip (controlled human typo): include at most ${typoLimit} minor natural typos per article only on common narrative words.`
          );
        }

        if (humanRules.length > 0) {
          humanRules.push(
            '- SEO & E-E-A-T Quality Guardrail: preserve accuracy and structure; NEVER alter headings (H2/H3), technical/code terms, numbers/stats, URLs/links, brand names, or target SEO keywords.'
          );
          lines.push('');
          lines.push('Human Touch Additions (Natural Pacing & Voice):');
          lines.push(...humanRules);
        }
      }

      if (draft.ruleHelpfulDepthFaq || draft.ruleVisitorNeedsSection) {
        const minWords = Math.max(
          500,
          Math.min(2500, Math.round(Number(draft.ruleHelpfulMinWords) || 800))
        );
        lines.push('');
        lines.push(
          'Article Depth Architecture (AdSense Thin-Content & Google Helpful Content Safe):'
        );
        if (draft.ruleHelpfulDepthFaq) {
          lines.push(
            `- Informative prose length of at least ${minWords} words so coverage is thorough, genuinely useful, and passes Google Helpful Content & AdSense quality checks.`
          );
          lines.push(
            '- Open with 1–2 intro paragraphs that directly answer search intent without throat-clearing fluff.'
          );
        }
        if (draft.ruleVisitorNeedsSection) {
          lines.push(
            '- Include a dedicated section ## Who Needs This Information, Strategy, Formula, or Tool? — clearly explain which reader segments need this guide/tool, the real-world situations where they rely on it, and the exact decisions it helps them make.'
          );
        }
        if (draft.ruleHelpfulDepthFaq) {
          lines.push(
            '- Include an ## Frequently Asked Questions (FAQ) section near the end before the conclusion (3–5 authentic reader questions with concise, honest, actionable answers).'
          );
        }
      }

      if (draft.ruleSingleMdFile) {
        lines.push('');
        lines.push(
          'Combine all generated articles into a single downloadable .md file ready to upload into the Mind Log article importer.'
        );
      }

      return lines.join('\n');
    }

    if (draft.ruleFormatGuide) {
      lines.push(
        'Saya sudah unggah file panduan format artikel yang ditetapkan oleh code pengimpor artikel.'
      );
    }

    lines.push(`Perintah buatmu, bikinkan artikel dari proposal judul-judul : ${formattedProposal},`);

    if (draft.ruleFormatGuide) {
      lines.push('dengan mematuhi pola format dari file .md yang saya unggah,');
    }

    if (draft.ruleSeoEeat && draft.ruleNoH1) {
      lines.push('dengan memperhatikan on-page SEO dan EEAT. Tidak perlu bikin tag H1.');
    } else if (draft.ruleSeoEeat) {
      lines.push('dengan memperhatikan on-page SEO dan EEAT.');
    } else if (draft.ruleNoH1) {
      lines.push('Tidak perlu bikin tag H1 di dalam isi artikel.');
    }

    if (draft.columnistBriefEnabled) {
      const bidang = draft.var_bidang.trim() || '[var_bidang]';
      const bahasa = draft.var_bahasa.trim() || '[var_bahasa]';
      const reader1 = draft.var_target_reader1.trim() || '[var_target_reader1]';
      const reader2 = draft.var_target_reader2.trim() || '[var_target_reader2]';
      const topic =
        draft.var_topic.trim() ||
        '[var_topic : masukkan topik, misal: memilih SMA umum vs. SMK strategis di era AI]';
      const sideA = draft.var_A.trim() || '[var_A]';
      const sideB = draft.var_B.trim() || '[var_B]';
      const segiVital = draft.var_berbagai_segi_vital.trim() || '[var_berbagai_segi_vital]';

      lines.push('');
      lines.push(
        `Tulis sebagai kolumnis bidang ${bidang} yang realistis, empatik, dan tajam—bukan motivator klise atau ensiklopedia kaku. Gunakan bahasa ${bahasa} yang luwes, jernih, dan membumi untuk ${reader1} serta pembaca ${reader2}.`
      );
      lines.push('');
      lines.push('Konteks & Sudut Pandang:');
      lines.push(`Bahas topik: ${topic}.`);
      lines.push(
        `Jangan beri jawaban hitam-putih yang simplistis. Tunjukkan paradoks dan trade-off nyata: kapan ${sideA} unggul, kapan ${sideB} lebih masuk akal, dan apa jebakan tersembunyi di masing-masing pilihan ${segiVital}`
      );

      if (draft.columnistIncludeAntiCadence) {
        lines.push('');
        lines.push('Aturan Gaya & Ritme (Anti-"AI Cadence"):');
        lines.push(
          '- Panjang target sekitar 900–1.100 kata agar setiap klaim punya penjelasan konkret, bukan sekadar daftar poin dangkal.'
        );
        lines.push(
          '- Variasikan panjang kalimat secara alami: selingi kalimat analitis yang agak panjang dengan kalimat pendek yang lugas untuk memberi napas baca.'
        );
        lines.push(
          '- Dilarang keras membuka paragraf dengan transisi klise seperti "Di era modern ini,", "Tidak dapat dipungkiri,", "Seiring perkembangan zaman,", "Pada akhirnya,", atau "Selain itu,".'
        );
        lines.push(
          '- Sisipkan 1–2 skenario atau situasi sehari-hari yang konkret (misalnya dinamika diskusi keluarga, tekanan biaya, atau perbedaan cara belajar anak) tanpa mengarang data statistik palsu.'
        );
        lines.push(
          '- Akui keterbatasan atau ketidakpastian di lapangan secara jujur agar tulisan terasa matang dan manusiawi.'
        );
      }

      if (draft.columnistIncludeStructure) {
        lines.push('');
        lines.push('Struktur:');
        lines.push('- Pembuka yang langsung menyentuh ketegangan masalah.');
        lines.push('- Subjudul (##) yang informatif dan spesifik (bukan label kosong).');
        lines.push(
          '- Penutup yang memberi kerangka keputusan praktis, bukan khotbah penutup yang menggurui.'
        );
      }
    }

    if (draft.humanTouchEnabled) {
      const humanRules: string[] = [];
      const typoLimit = clampTypoMax(draft.humanTypoMaxPerArticle);

      if (draft.humanFirstHandExp) {
        humanRules.push(
          '- Pengalaman Nyata & Konteks Lokal (First-Hand Experience): gunakan detail konkret dan situasi sehari-hari yang familier (keluarga, kerja, keseharian sekitar) alih-alih contoh generik abstrak; akui pula keterbatasan atau trade-off (kapan sebuah cara berhasil, dan kapan cara yang sama justru gagal atau merepotkan).'
        );
      }

      if (draft.humanAiCadence) {
        humanRules.push(
          '- Pecah Pola "AI Cadence" (Ritme Kalimat & Transisi): campurkan kalimat pendek yang lugas dengan kalimat lebih panjang yang mengalir alami; hindari penumpukan frasa klise/robotik di awal paragraf ("Di era modern ini,", "Pada akhirnya,", "Selain itu,", "Tidak dapat dipungkiri") agar lompatan ke inti poin terasa natural; gunakan bahasa percakapan yang wajar dan membumi sesuai pembaca target.'
        );
      }

      if (draft.humanClearStance) {
        humanRules.push(
          '- Sudut Pandang & Sikap yang Jelas (Voice & Realitas Lapangan): ambil posisi atau keberpihakan argumen yang tegas dan beralasan (mana yang paling krusial), bukan sekadar merangkum pro-kontra secara datar; pertentangkan teori ideal dengan realitas di lapangan (selaras dengan alur kontras Akibat–Maka–Padahal–Bahkan–Tetapi dari Tahap 1).'
        );
      }

      if (draft.humanTypoEnabled) {
        humanRules.push(
          `- Luput 1 huruf (typo kecil manusiawi): selipkan maksimal ${typoLimit} kali per artikel secara wajar hanya pada kata umum di paragraf narasi.`
        );
      }

      if (humanRules.length > 0) {
        humanRules.push(
          '- Aturan Pengaman Kualitas (SEO & E-E-A-T): tetap jaga keakuratan dan struktur; JANGAN mengubah heading (H2/H3), istilah teknis/kode, angka/data, URL/tautan, nama merek, atau kata kunci utama (terutama saat menyelipkan luput 1 huruf), agar artikel tetap kredibel, rapi, dan terbaca wajar.'
        );
        lines.push('');
        lines.push('Tambahan Gaya Penulisan Humanis (Human Touch / Natural Imperfection):');
        lines.push(...humanRules);
      }
    }

    if (draft.ruleHelpfulDepthFaq || draft.ruleVisitorNeedsSection) {
      const minWords = Math.max(
        500,
        Math.min(2500, Math.round(Number(draft.ruleHelpfulMinWords) || 800))
      );
      lines.push('');
      lines.push(
        'Struktur Kedalaman Artikel (Lolos Filter Thin Content AdSense & Helpful Content Google):'
      );
      if (draft.ruleHelpfulDepthFaq) {
        lines.push(
          `- Panjang narasi informatif minimal ${minWords} kata agar pembahasan tuntas, bernilai guna tinggi, dan lolos filter Thin Content AdSense maupun Helpful Content Google.`
        );
        lines.push(
          '- Awali artikel dengan 1–2 paragraf pengantar yang langsung menjawab intensi pencarian (search intent) pembaca tanpa basa-basi klise.'
        );
      }
      if (draft.ruleVisitorNeedsSection) {
        lines.push(
          '- Sertakan bagian paragraf khusus dengan subjudul ## Siapa Saja Visitor yang Membutuhkan Informasi, Strategi, Rumus, atau Alat Ini? — jelaskan secara konkret siapa saja segmen pembaca yang membutuhkan informasi/artikel/keterangan/strategi/rumus/alat/tools pada bahasan ini, situasi nyata kapan mereka memerlukannya, dan keputusan apa yang langsung terbantu.'
        );
      }
      if (draft.ruleHelpfulDepthFaq) {
        lines.push(
          '- Sertakan subjudul ## Pertanyaan Umum (FAQ) di bagian akhir sebelum penutup (berisi 3–5 pertanyaan nyata pembaca beserta jawaban ringkas, jujur, dan aplikatif).'
        );
      }
    }

    if (draft.ruleSingleMdFile) {
      lines.push('');
      lines.push(
        'Hasil kesemuanya taruh dalam 1 file .md , yang siap didownload dan nanti saya export ke code pengimpor artikle.'
      );
    }

    return lines.join('\n');
  }, [
    en,
    draft.var_proposaljudul,
    draft.var_bahasa,
    draft.ruleFormatGuide,
    draft.ruleSeoEeat,
    draft.ruleNoH1,
    draft.ruleSingleMdFile,
    draft.ruleHelpfulDepthFaq,
    draft.ruleHelpfulMinWords,
    draft.ruleVisitorNeedsSection,
    draft.columnistBriefEnabled,
    draft.var_bidang,
    draft.var_target_reader1,
    draft.var_target_reader2,
    draft.var_topic,
    draft.var_A,
    draft.var_B,
    draft.var_berbagai_segi_vital,
    draft.columnistIncludeAntiCadence,
    draft.columnistIncludeStructure,
    draft.humanTouchEnabled,
    draft.humanFirstHandExp,
    draft.humanAiCadence,
    draft.humanClearStance,
    draft.humanTypoEnabled,
    draft.humanTypoMaxPerArticle,
  ]);

  const stage3Prompt = useMemo(() => {
    const actionPrimary = getOptionLabel(
      STAGE3_ACTION_PRIMARY_OPTIONS,
      draft.stage3ActionPrimary.trim() || 'Sunting ulang',
      en
    );
    const actionSecondaryRaw = draft.stage3ActionSecondary.trim();
    const actionSecondary = actionSecondaryRaw
      ? en
        ? getOptionLabel(STAGE3_ACTION_SECONDARY_OPTIONS, actionSecondaryRaw, true)
        : actionSecondaryRaw
      : '';
    const actionPhrase = actionSecondary
      ? en
        ? `${actionPrimary} ${actionSecondary}`
        : `${actionPrimary} dan ${actionSecondary}`
      : actionPrimary;

    const cleanTones = draft.stage3Tones
      .map((t) => getOptionLabel(STAGE3_TONE_OPTIONS, t.trim(), en))
      .filter(Boolean);
    const tonePhrase =
      cleanTones.length === 0
        ? en
          ? 'lively, insightful, and natural'
          : 'hidup, bernas, dan natural'
        : cleanTones.length === 1
        ? cleanTones[0]
        : cleanTones.length === 2
        ? `${cleanTones[0]} ${en ? 'and' : 'dan'} ${cleanTones[1]}`
        : `${cleanTones.slice(0, -1).join(', ')}, ${en ? 'and' : 'dan'} ${
            cleanTones[cleanTones.length - 1]
          }`;

    const persona = getOptionLabel(
      STAGE3_PERSONA_OPTIONS,
      draft.stage3Persona.trim() || 'editor',
      en
    );
    const expertiseRaw = draft.stage3Expertise.trim();
    const expertise = expertiseRaw
      ? getOptionLabel(STAGE3_QUICK_EXPERTISE, expertiseRaw, en)
      : '';

    if (en) {
      const expertiseClauseEn = expertise ? ` specializing in ${expertise}` : '';
      const leadSentences: string[] = [
        `${actionPhrase} the following article so it reads more ${tonePhrase}, as if written by an experienced human ${persona}${expertiseClauseEn}.`,
      ];

      if (draft.stage3AddBullets) {
        const style = getOptionLabel(
          STAGE3_BULLET_STYLE_OPTIONS,
          draft.stage3BulletsStyle.trim() || 'point-point',
          true
        );
        leadSentences.push(
          `Add ${style} for ideas that are easier to scan and digest.`
        );
      }
      if (draft.stage3AddTable) {
        const style = getOptionLabel(
          STAGE3_TABLE_STYLE_OPTIONS,
          draft.stage3TableStyle.trim() || 'tabel',
          true
        );
        leadSentences.push(
          `Include a clear ${style} where comparisons or structured takeaways work better visually.`
        );
      }
      if (draft.stage3AddQuotes) {
        const style = getOptionLabel(
          STAGE3_QUOTE_STYLE_OPTIONS,
          draft.stage3QuoteStyle.trim() || 'quotes/highlight',
          true
        );
        leadSentences.push(
          `Use ${style} for core insights readers should remember.`
        );
      }
      if (draft.stage3AddImage) {
        const imgSize =
          STAGE3_IMAGE_SIZE_OPTIONS.find((s) => s.value === draft.stage3ImageSize)?.labelEn ||
          'small';
        const imgRule = getOptionLabel(
          STAGE3_IMAGE_SOURCE_OPTIONS,
          draft.stage3ImageSourceRule.trim() || 'boleh hanya url dari luar website',
          true
        );
        leadSentences.push(
          `Include ${imgSize}-sized supporting image suggestions where visual clarity helps (${imgRule}).`
        );
      }

      const lines: string[] = [
        'Task for AI:',
        leadSentences.join(' '),
        '',
        'Editing Instructions:',
      ];

      const instructions: string[] = [];
      if (draft.stage3RuleDeepen) {
        instructions.push(
          '- Deepen arguments: Expand sections that feel too brief or generic with clearer cause-and-effect reasoning and concrete everyday scenarios.'
        );
      }
      if (draft.stage3RuleRhythm) {
        instructions.push(
          '- Improve sentence rhythm: Break up overly long, convoluted sentences and combine choppy short fragments so the prose flows smoothly when read aloud.'
        );
      }
      if (draft.stage3RuleCleanAi) {
        instructions.push(
          '- Clean AI patterns: Remove repetitive ideas that add no value, trim excessive adjectives, and replace stiff transitions with natural connectors.'
        );
      }
      if (draft.stage3RulePreserveFacts) {
        instructions.push(
          '- Preserve facts & meaning: Do not alter the core argument stance or invent unsupported claims or numbers.'
        );
      }

      if (instructions.length > 0) {
        lines.push(...instructions);
      } else {
        lines.push('- Edit for natural flow, clarity, and readability without altering facts.');
      }

      lines.push('');
      lines.push(
        `Format your response in ${draft.stage3OutputFormat} so it can be copy-pasted directly back into the text editor without cleanup.`
      );
      if (draft.stage3DirectCopyNoWrapper) {
        lines.push(
          'Output note: Return only the polished article body directly with no intro/outro chatter and no code fence wrapper (```). Do not include an H1 (#) heading.'
        );
      }

      lines.push('');
      lines.push('Draft Text:');
      lines.push(draft.stage3DraftText.trim() || '[paste your article draft here]');

      return lines.join('\n');
    }

    const expertiseClause = expertise ? ` dalam bidang ${expertise}` : '';

    const leadSentences: string[] = [
      `${actionPhrase} artikel berikut agar terasa lebih ${tonePhrase} seperti tulisan ${persona} manusia berpengalaman${expertiseClause}.`,
    ];

    if (draft.stage3AddBullets) {
      const style = draft.stage3BulletsStyle.trim() || 'point-point';
      leadSentences.push(
        `Berikan ${style} di masalah yang bisa dicerna lebih mudah dengan point.`
      );
    }
    if (draft.stage3AddTable) {
      const style = draft.stage3TableStyle.trim() || 'tabel';
      leadSentences.push(
        `Berikan ${style} di masalah yang lebih mudah dicerna dengan tabel.`
      );
    }
    if (draft.stage3AddQuotes) {
      const style = draft.stage3QuoteStyle.trim() || 'quotes/highlight';
      leadSentences.push(
        `Berikan ${style} di masalah yang lebih mudah diingat dengan quotes/highlight.`
      );
    }
    if (draft.stage3AddImage) {
      const imgSize = draft.stage3ImageSize || 'kecil';
      const imgRule =
        draft.stage3ImageSourceRule.trim() || 'boleh hanya url dari luar website';
      leadSentences.push(
        `Berikan gambar berukuran ${imgSize} di masalah yang lebih mudah dicerna dengan gambar. Gambar ${imgRule}.`
      );
    }

    const lines: string[] = [
      'Tugas untuk AI:',
      leadSentences.join(' '),
      '',
      'Instruksi Penyuntingan:',
    ];

    const instructions: string[] = [];
    if (draft.stage3RuleDeepen) {
      instructions.push(
        '- Perdalam argumen: Kembangkan bagian yang masih terlalu ringkas atau umum dengan alasan sebab-akibat yang lebih spesifik dan contoh situasi nyata yang masuk akal.'
      );
    }
    if (draft.stage3RuleRhythm) {
      instructions.push(
        '- Perbaiki ritme kalimat: Pecah kalimat yang terlalu panjang dan berbelit, serta gabungkan kalimat pendek yang terpotong-potong agar alurnya mengalir enak saat dibaca bersuara.'
      );
    }
    if (draft.stage3RuleCleanAi) {
      instructions.push(
        '- Bersihkan pola AI: Hapus pengulangan ide yang tidak menambah nilai, kurangi kata sifat berlebihan, dan ganti frasa transisi yang kaku menjadi penghubung yang lebih wajar.'
      );
    }
    if (draft.stage3RulePreserveFacts) {
      instructions.push(
        '- Pertahankan fakta & makna: Jangan mengubah inti posisi argumen atau menambahkan klaim/angka yang tidak berdasar.'
      );
    }

    if (instructions.length > 0) {
      lines.push(...instructions);
    } else {
      lines.push('- Sunting agar lebih natural, jernih, dan enak dibaca tanpa mengubah fakta.');
    }

    lines.push('');
    lines.push(
      `Output tanggapanmu harus berformat : ${draft.stage3OutputFormat} yang bisa dicopy paste langsung tanpa editing ke form text editor kembali.`
    );
    if (draft.stage3DirectCopyNoWrapper) {
      lines.push(
        'Catatan output: Berikan langsung isi artikel hasil suntingan saja tanpa kata pengantar, tanpa catatan penutup, dan tanpa pembungkus blok kode (```). Tidak perlu membuat heading H1 (#).'
      );
    }

    lines.push('');
    lines.push('Teks:');
    lines.push(draft.stage3DraftText.trim() || '[tempel draf artikel di sini]');

    return lines.join('\n');
  }, [
    en,
    draft.stage3ActionPrimary,
    draft.stage3ActionSecondary,
    draft.stage3Tones,
    draft.stage3Persona,
    draft.stage3Expertise,
    draft.stage3AddBullets,
    draft.stage3BulletsStyle,
    draft.stage3AddTable,
    draft.stage3TableStyle,
    draft.stage3AddQuotes,
    draft.stage3QuoteStyle,
    draft.stage3AddImage,
    draft.stage3ImageSize,
    draft.stage3ImageSourceRule,
    draft.stage3RuleDeepen,
    draft.stage3RuleRhythm,
    draft.stage3RuleCleanAi,
    draft.stage3RulePreserveFacts,
    draft.stage3OutputFormat,
    draft.stage3DirectCopyNoWrapper,
    draft.stage3DraftText,
  ]);

  const sortedNotesForStage3 = useMemo(() => {
    return [...notes].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
      return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
    });
  }, [notes]);

  const activeStage3NoteSlug = selectedNoteSlug || draft.stage3SelectedNoteSlug || '';

  const selectedStage3Note = useMemo(() => {
    if (!activeStage3NoteSlug) return null;
    return notes.find((n) => n.slug === activeStage3NoteSlug) || null;
  }, [notes, activeStage3NoteSlug]);

  const recentStage3Notes = useMemo(() => {
    return draft.stage3RecentNoteSlugs
      .map((slug) => notes.find((n) => n.slug === slug))
      .filter((n): n is Note => Boolean(n));
  }, [draft.stage3RecentNoteSlugs, notes]);

  const filteredNotesForStage3 = useMemo(() => {
    const q = stage3NoteQuery.trim().toLowerCase();
    return sortedNotesForStage3.filter((n) => {
      if (stage3StatusFilter !== 'all' && n.status !== stage3StatusFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.slug.toLowerCase().includes(q) ||
        (n.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [sortedNotesForStage3, stage3NoteQuery, stage3StatusFilter]);

  const dropdownNotesSlice = useMemo(() => {
    const maxDropdownOptions = 250;
    const recentSlugs = new Set(recentStage3Notes.map((n) => n.slug));
    const list = filteredNotesForStage3
      .filter((n) => !recentSlugs.has(n.slug))
      .slice(0, maxDropdownOptions);
    if (
      selectedStage3Note &&
      !recentSlugs.has(selectedStage3Note.slug) &&
      !list.some((n) => n.slug === selectedStage3Note.slug)
    ) {
      list.unshift(selectedStage3Note);
    }
    return list;
  }, [filteredNotesForStage3, recentStage3Notes, selectedStage3Note]);

  const stage3DraftWordCount = useMemo(() => {
    const trimmed = draft.stage3DraftText.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
  }, [draft.stage3DraftText]);

  const widgetToolsPrompt = useMemo(() => {
    const toolName =
      draft.widgetToolName.trim() ||
      (en ? '[Interactive Widget Title]' : '[Nama/Judul Widget Alat Interaktif]');
    const cleanToolId =
      draft.widgetToolId
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'custom-interactive-tool';
    const category = getOptionLabel(
      WIDGET_TOOL_CATEGORIES,
      draft.widgetToolCategory.trim() || 'Kalkulator / Konverter Interaktif',
      en
    );
    const keyword =
      draft.widgetSeoKeyword.trim() ||
      (en ? '[target SEO keyword]' : '[kata kunci SEO target]');
    const audience =
      draft.widgetTargetAudience.trim() ||
      (en ? '[target readers]' : '[target pembaca]');
    const inputs =
      draft.widgetInputsSpec.trim() ||
      (en ? '[list of user input fields]' : '[daftar kolom input pengguna]');
    const formula =
      draft.widgetFormulaSpec.trim() ||
      (en ? '[calculation formula / logic]' : '[rumus / logika perhitungan]');
    const schema = draft.widgetSchemaType.trim() || 'UtilitiesApplication';
    const height = clampWidgetHeight(draft.widgetInitialHeight);
    const lang = draft.widgetLanguage.trim() || (en ? 'English' : 'Bahasa Indonesia');

    if (en) {
      const outputsEn: string[] = [];
      if (draft.widgetOutputKpi) {
        outputsEn.push('Primary KPI summary cards (live on input change, tabular-nums)');
      }
      if (draft.widgetOutputChartBar) {
        outputsEn.push('Visual ratio / breakdown bar comparing result components');
      }
      if (draft.widgetOutputTable) {
        outputsEn.push('Responsive breakdown / simulation table for mobile & desktop');
      }
      if (draft.widgetOutputCopyBtn) {
        outputsEn.push('1-click Copy Result button');
      }
      if (draft.widgetOutputXlsxExport) {
        outputsEn.push('Download Excel Template (.xlsx) button with live native Excel formulas');
      }

      const lines: string[] = [];
      if (draft.widgetTargetMode === 'aistudio-button') {
        lines.push(
          'Instruction for AI Studio: Build a new interactive widget preset button in the Mind Log Note Editor following the Isolated Widget Block architecture (Option 1 / :::widget{...}) so it can be inserted from the "JS Tool Widget (PoC)" modal.'
        );
      } else if (draft.widgetTargetMode === 'markdown-block') {
        lines.push(
          'Instruction for AI: Write an isolated interactive widget block in :::widget{...} ... ::: format (Mind Log Option 1) along with its complete SEO article ready to copy-paste or import.'
        );
      } else {
        lines.push(
          'Instruction for AI Studio: Add a new interactive widget preset button inside the "JS Tool Widget (PoC)" modal of the Mind Log Editor together with a complete SEO + AdSense article template using the Isolated Widget Block architecture (Option 1 / :::widget{...}).'
        );
      }

      lines.push('');
      lines.push('1. TOOL & FORMULA SPECIFICATION:');
      lines.push(`- Widget / Tool Title: ${toolName}`);
      lines.push(`- Unique Block ID: ${cleanToolId}`);
      lines.push(`- Tool Category: ${category}`);
      lines.push(`- UI & Article Language: ${lang}`);
      lines.push(`- Target SEO Keyword: ${keyword}`);
      lines.push(`- Target Audience: ${audience}`);
      lines.push(`- Schema.org (JSON-LD WebApplication): ${schema}`);
      lines.push(`- Initial Container Height (Anti-CLS): ${height} px`);
      lines.push(`- Required User Inputs: ${inputs}`);
      lines.push(`- Mandatory Formula / Logic: ${formula}`);
      lines.push(
        `- Output Components Inside Widget: ${
          outputsEn.length > 0 ? outputsEn.join('; ') : 'Clean real-time calculation summary'
        }.`
      );

      lines.push('');
      lines.push('2. ISOLATED WIDGET BLOCK ARCHITECTURE RULES (OPTION 1):');
      lines.push(
        `- Block Fence Format: Wrap HTML + <style> + <script> inside this exact fence (opening and closing ::: must each sit on their own line):\n  :::widget{id="${cleanToolId}" title="${toolName}" height="${height}" schema="${schema}"}\n  ...widget code...\n  :::`
      );
      lines.push(
        '- Parser Safety: NEVER write a line containing only ":::" inside comments, JS strings, or CSS.'
      );

      if (draft.widgetRuleSandboxTheme) {
        lines.push(
          '- Sandbox Isolation & Theme Sync: Rendered inside <iframe sandbox="allow-scripts allow-downloads allow-forms"> without allow-same-origin. Do not access localStorage, sessionStorage, cookies, or parent DOM. Use host CSS variables (--ml-bg, --ml-surface, --ml-surface-alt, --ml-text, --ml-muted, --ml-border, --ml-accent) so light, dark, and all palettes stay consistent.'
        );
      }
      if (draft.widgetRuleNoExternalCdn) {
        lines.push(
          '- Zero External CDN & Core Web Vitals: Write self-contained HTML, CSS, and Vanilla JS (no external <script src="https://..."> or external stylesheets) to keep LCP/INP fast.'
        );
      }
      if (draft.widgetOutputXlsxExport && draft.widgetRulePureOoxmlXlsx) {
        lines.push(
          '- Pure OOXML Excel (.xlsx) Generator with Active Formulas: Build a genuine .xlsx archive in the browser using Store ZIP + CRC32 + OOXML XML ([Content_Types].xml, xl/workbook.xml, xl/styles.xml, xl/worksheets/sheet1.xml) with native <f>...</f> Excel formulas, number formats (#,##0), styled headers, and clean column widths. Never fake .xls with HTML tables.'
        );
      }

      if (draft.widgetEnableVariableSliders) {
        const sliderVars =
          draft.widgetSliderVariablesSpec.trim() || deriveSliderVariablesHint(inputs, true);
        lines.push('');
        lines.push('2B. FORMULA VARIABLE SLIDERS & WHAT-IF SIMULATION PANEL:');
        lines.push(
          `- Two-Way Synced Variable Sliders (<input type="range"> <-> <input type="number">): Provide interactive sliders for key formula variables (${sliderVars}) with realistic min/max/step bounds. Every slider change must immediately update number inputs, KPI cards, ratio bars, and tables without layout shift (and vice versa).`
        );
        if (draft.widgetSliderImpactNarration) {
          lines.push(
            '- Live Impact Insight Box: Automatically compare current slider values against the baseline and explain in plain language what the shift means for the final decision (nominal & % delta, break-even shift, risk threshold).'
          );
        }
        if (draft.widgetSliderScenarioPresets) {
          lines.push(
            '- Quick Scenario Preset Buttons: Include 3 one-click scenario buttons above the sliders (e.g., "Conservative", "Moderate / Baseline", "Optimistic") that move sliders to each perspective.'
          );
        }
        if (draft.widgetSliderSensitivityMatrix) {
          lines.push(
            '- Mini Sensitivity Matrix: Include a compact comparison table showing outcomes when the primary driver shifts across steps (-20%, -10%, Current, +10%, +20%).'
          );
        }
      }

      if (
        draft.widgetRuleSeoAdsenseGuard ||
        draft.widgetIncludeSeoArticle ||
        draft.widgetIncludeVisitorNeeds
      ) {
        lines.push('');
        lines.push('3. SEO SERP, TOC, SCHEMA & ADSENSE SAFETY RULES:');
        if (draft.widgetIncludeSeoArticle) {
          lines.push(
            draft.widgetIncludeVisitorNeeds
              ? '- Write a complete accompanying article OUTSIDE the widget block (at least 500–800 informative words for AdSense & Helpful Content compliance) in order: (a) 1–2 search-intent intro paragraphs, (b) :::widget{...} block, (c) ## How to Use & Formula Breakdown, (d) Pure Markdown reference/comparison table, (e) "Who Needs This Information, Strategy, Formula, or Tool?" section, and (f) ## Frequently Asked Questions (FAQ).'
              : '- Write a complete accompanying article OUTSIDE the widget block (at least 500–800 informative words for AdSense & Helpful Content compliance) in order: (a) 1–2 search-intent intro paragraphs, (b) :::widget{...} block, (c) ## How to Use & Formula Breakdown, (d) Pure Markdown reference/comparison table, and (e) ## Frequently Asked Questions (FAQ).'
          );
        }
        if (draft.widgetIncludeVisitorNeeds) {
          lines.push(
            `- Visitor Profile & Needs Section (Outside Widget Block): Add a dedicated subsection answering "Who needs this information, strategy, formula, or tool?" mapping target reader segments (${audience}), concrete situations, pain points, and decision benefits.`
          );
        }
        if (draft.widgetRuleSeoAdsenseGuard || draft.widgetIncludeSeoArticle) {
          lines.push(
            '- Do not put any H1 (# or <h1>) inside the article body because the article title already renders as the single H1.'
          );
          lines.push(
            '- Keep all prose, formulas, Markdown tables, and FAQs outside :::widget{...} so meta descriptions, TOC, related notes, JSON-LD WebApplication, and Mid-Article ad/related injection never clip or break the widget.'
          );
          lines.push(
            '- Maintain comfortable padding around action buttons (Calculate / Reset / Download .xlsx) to avoid layout shift (CLS) or accidental clicks near ad units.'
          );
        }
      }

      if (draft.widgetTargetMode !== 'markdown-block') {
        lines.push('');
        lines.push('4. EXPECTED OUTPUT FROM AI STUDIO:');
        lines.push(
          '- Add this new tool preset to the editor preset registry so it can be inserted with 1 click either as a standalone :::widget{...} block or full SEO article template.'
        );
        lines.push(
          '- Preserve all existing PoC presets and verify clean TypeScript compile and lint.'
        );
      } else {
        lines.push('');
        lines.push('4. OUTPUT FORMAT:');
        lines.push(
          '- Return the complete Markdown output directly (ready to paste or save as .md for IMPORT) with no conversational filler.'
        );
      }

      return lines.join('\n');
    }

    const outputs: string[] = [];
    if (draft.widgetOutputKpi) {
      outputs.push('Kartu ringkasan KPI angka utama (real-time saat input berubah, tabular-nums)');
    }
    if (draft.widgetOutputChartBar) {
      outputs.push('Bar / visualisasi rasio perbandingan antar komponen hasil');
    }
    if (draft.widgetOutputTable) {
      outputs.push('Tabel rincian / simulasi / daftar konversi yang responsif di layar HP maupun desktop');
    }
    if (draft.widgetOutputCopyBtn) {
      outputs.push('Tombol salin hasil cepat (1 klik)');
    }
    if (draft.widgetOutputXlsxExport) {
      outputs.push('Tombol Download Template Excel (.xlsx) dengan rumus Excel aktif');
    }

    const lines: string[] = [];

    if (draft.widgetTargetMode === 'aistudio-button') {
      lines.push(
        'Perintah untuk AI Studio: Buatkan fitur + tombol preset widget interaktif baru di editor Mind Log mengikuti arsitektur Blok Widget Terisolasi (Opsi 1 / :::widget{...}) agar bisa langsung disisipkan ke artikel dari modal "Widget Alat JS (PoC)".'
      );
    } else if (draft.widgetTargetMode === 'markdown-block') {
      lines.push(
        'Perintah untuk AI: Buatkan kode widget interaktif terisolasi dalam format blok :::widget{...} ... ::: (Opsi 1 Mind Log) beserta artikel SEO lengkapnya agar siap saya copy-paste ke editor atau impor ke artikel.'
      );
    } else {
      lines.push(
        'Perintah untuk AI Studio: Buatkan preset tombol widget interaktif baru di modal "Widget Alat JS (PoC)" pada editor Mind Log sekaligus paket template artikel SEO + AdSense lengkapnya menggunakan arsitektur Blok Widget Terisolasi (Opsi 1 / :::widget{...}).'
      );
    }

    lines.push('');
    lines.push('1. SPESIFIKASI ALAT & FORMULA:');
    lines.push(`- Nama / Judul Widget: ${toolName}`);
    lines.push(`- ID Blok Unik: ${cleanToolId}`);
    lines.push(`- Kategori Alat: ${category}`);
    lines.push(`- Bahasa Antarmuka & Artikel: ${lang}`);
    lines.push(`- Target Kata Kunci SEO: ${keyword}`);
    lines.push(`- Target Pembaca: ${audience}`);
    lines.push(`- Kategori Schema.org (JSON-LD WebApplication): ${schema}`);
    lines.push(`- Tinggi Awal Wadah (Anti-CLS): ${height} px`);
    lines.push(`- Input Pengguna yang Harus Ada: ${inputs}`);
    lines.push(`- Rumus / Logika Perhitungan Wajib: ${formula}`);
    lines.push(
      `- Elemen Output di Dalam Widget: ${
        outputs.length > 0 ? outputs.join('; ') : 'Hasil perhitungan real-time yang rapi dan jelas'
      }.`
    );

    lines.push('');
    lines.push('2. ATURAN ARSITEKTUR BLOK WIDGET TERISOLASI (POIN WAJIB OPSI 1):');
    lines.push(
      `- Format Blok Penanda: Bungkus HTML + <style> + <script> di dalam tag blok persis berikut (pembuka dan penutup ::: wajib berdiri sendiri di barisnya):\n  :::widget{id="${cleanToolId}" title="${toolName}" height="${height}" schema="${schema}"}\n  ...kode widget...\n  :::`
    );
    lines.push(
      '- Anti-Pecah Parser: DILARANG menulis baris yang hanya berisi ":::" di dalam komentar, string JS, maupun CSS widget.'
    );

    if (draft.widgetRuleSandboxTheme) {
      lines.push(
        '- Isolasi Sandbox & Sinkronisasi Tema: Widget dirender di dalam <iframe sandbox="allow-scripts allow-downloads allow-forms"> tanpa allow-same-origin. Jangan mengakses localStorage, sessionStorage, cookie, atau DOM halaman induk. Gunakan CSS variables bawaan host (--ml-bg, --ml-surface, --ml-surface-alt, --ml-text, --ml-muted, --ml-border, --ml-accent) agar otomatis cocok di mode terang, mode gelap, dan semua palet tema.'
      );
    }

    if (draft.widgetRuleNoExternalCdn) {
      lines.push(
        '- Zero External CDN & Core Web Vitals: Tulis seluruh HTML, CSS, dan Vanilla JavaScript secara mandiri (tanpa <script src="https://..."> atau stylesheet eksternal) supaya LCP/INP tetap secepat halaman statis dan tahan pemblokiran jaringan.'
      );
    }

    if (draft.widgetOutputXlsxExport && draft.widgetRulePureOoxmlXlsx) {
      lines.push(
        '- Generator Excel (.xlsx) OOXML Murni Berumus Aktif: Bangun file .xlsx asli di browser menggunakan Store ZIP + CRC32 + XML OOXML ([Content_Types].xml, xl/workbook.xml, xl/styles.xml, xl/worksheets/sheet1.xml). Wajib menyertakan rumus Excel native di tag <f>...</f> (misalnya SUM, perkalian/pengurangan antar-sel) beserta format angka (#,##0), header berwarna, dan lebar kolom rapi. DILARANG memakai trik tabel HTML yang diberi ekstensi .xls agar Microsoft Excel & Google Sheets tidak memunculkan peringatan file korup/berbeda format.'
      );
    }

    if (draft.widgetEnableVariableSliders) {
      const sliderVars =
        draft.widgetSliderVariablesSpec.trim() || deriveSliderVariablesHint(inputs, false);
      lines.push('');
      lines.push('2B. PANEL SLIDER VARIABEL FORMULA & SIMULASI MULTI-SUDUT PANDANG (WHAT-IF):');
      lines.push(
        `- Slider Variabel Sinkron Dua Arah (<input type="range"> <-> <input type="number">): Sediakan panel slider interaktif khusus untuk mengubah nilai variabel kunci pada formula (${sliderVars}) lengkap dengan batas min/max/step yang realistis dan label nilai aktif. Setiap pergeseran slider wajib langsung memperbarui input angka, seluruh KPI hasil, bar rasio, dan tabel tanpa delay maupun layout shift (dan sebaliknya jika user mengetik angka manual).`
      );
      if (draft.widgetSliderImpactNarration) {
        lines.push(
          '- Penjelasan Arti Perubahan Variabel Terhadap Hasil (Live Impact Insight): Tampilkan kotak analisis dinamis yang otomatis membaca posisi slider saat ini dibanding kondisi awal/baseline, lalu menjelaskan dengan bahasa sederhana APA ARTI perubahan tersebut terhadap hasil akhir (misal: selisih nominal & persen perubahan output, pergeseran titik impas/BEP, perubahan rasio aman/risiko, serta implikasi keputusan bagi pengguna).'
        );
      }
      if (draft.widgetSliderScenarioPresets) {
        lines.push(
          '- Tombol Perspektif Skenario Cepat: Sertakan 3 tombol skenario di atas slider (misalnya "Konservatif / Pesimistis", "Moderat / Dasar", dan "Optimistis / Agresif") yang sekali klik menggeser seluruh slider variabel ke kombinasi masing-masing sudut pandang agar pengguna bisa melihat berbagai kemungkinan hasil dengan cepat.'
        );
      }
      if (draft.widgetSliderSensitivityMatrix) {
        lines.push(
          '- Matriks Sensitivitas Mini: Tambahkan tabel ringkas perbandingan hasil jika variabel pendorong utama digeser bertahap (misal -20%, -10%, Posisi Saat Ini, +10%, +20% atau variasi poin persentase) agar pembaca langsung memahami sensitivitas formula dari banyak sudut pandang.'
        );
      }
    }

    if (
      draft.widgetRuleSeoAdsenseGuard ||
      draft.widgetIncludeSeoArticle ||
      draft.widgetIncludeVisitorNeeds
    ) {
      lines.push('');
      lines.push('3. ATURAN SEO SERP, TOC, SKEMA & KEAMANAN ADSENSE:');
      if (draft.widgetIncludeSeoArticle) {
        lines.push(
          draft.widgetIncludeVisitorNeeds
            ? '- Susun Artikel Lengkap di Luar Blok Widget (minimal 500–800 kata narasi informatif agar lolos filter Thin Content AdSense & Helpful Content Google) dengan urutan: (a) 1–2 paragraf pengantar yang menjawab intensi pencarian, (b) Blok :::widget{...}, (c) Subjudul ## Cara Menggunakan & Penjelasan Rumus Manual, (d) Tabel Referensi/Perbandingan dalam Markdown murni, (e) Bagian paragraf "Siapa Saja Visitor yang Membutuhkan Informasi, Strategi, Rumus, atau Alat Ini?", dan (f) Subjudul ## Pertanyaan Umum (FAQ).'
            : '- Susun Artikel Lengkap di Luar Blok Widget (minimal 500–800 kata narasi informatif agar lolos filter Thin Content AdSense & Helpful Content Google) dengan urutan: (a) 1–2 paragraf pengantar yang menjawab intensi pencarian, (b) Blok :::widget{...}, (c) Subjudul ## Cara Menggunakan & Penjelasan Rumus Manual, (d) Tabel Referensi/Perbandingan dalam Markdown murni, dan (e) Subjudul ## Pertanyaan Umum (FAQ).'
        );
      }
      if (draft.widgetIncludeVisitorNeeds) {
        lines.push(
          `- Bagian Paragraf Profil Visitor (Wajib di Luar Blok Widget): Sertakan subjudul dan paragraf khusus yang menjawab "Siapa sajakah visitor yang membutuhkan informasi, artikel, keterangan, strategi, rumus, atau alat/tools ini?" — petakan segmen pembaca (${audience}) beserta situasi nyata di lapangan, masalah spesifik yang dihadapi, dan manfaat langsung dari rumus maupun alat ini.`
        );
      }
      if (draft.widgetRuleSeoAdsenseGuard || draft.widgetIncludeSeoArticle) {
        lines.push(
          '- Jangan menaruh tag H1 (# atau <h1>) di dalam isi artikel karena judul artikel sudah otomatis menjadi H1 tunggal.'
        );
        lines.push(
          '- Pastikan seluruh teks edukasi, rumus, tabel Markdown, dan FAQ berada di LUAR blok :::widget{...} supaya cuplikan meta description, Daftar Isi (TOC), kata kunci artikel terkait, JSON-LD WebApplication, serta pemecah otomatis iklan Mid-Article & Baca Juga berjalan normal tanpa pernah memotong atau merusak widget.'
        );
        lines.push(
          '- Jaga jarak aman tombol aksi (Hitung / Reset / Download .xlsx) dengan pinggir wadah agar tidak pernah memicu Layout Shift (CLS) atau accidental clicks di dekat slot AdSense.'
        );
      }
    }

    if (draft.widgetTargetMode !== 'markdown-block') {
      lines.push('');
      lines.push('4. KELUARAN YANG DIMINTA DARI AI STUDIO:');
      lines.push(
        '- Tambahkan preset tombol baru untuk alat ini ke daftar preset di editor (file preset widget PoC & modal Widget Alat JS) sehingga saya bisa memilihnya lewat tombol di toolbar editor: baik untuk menyisipkan blok :::widget{...} saja maupun memuat draf artikel SEO lengkapnya ke editor dalam 1 klik.'
      );
      lines.push(
        '- Pertahankan seluruh tombol preset PoC yang sudah ada sebelumnya agar tidak terhapus, lalu verifikasi compile dan lint hingga bersih.'
      );
    } else {
      lines.push('');
      lines.push('4. FORMAT KELUARAN:');
      lines.push(
        '- Berikan langsung hasil lengkap dalam format Markdown siap copy-paste (atau siap simpan jadi file .md untuk menu IMPORT) tanpa pengantar/penutup obrolan.'
      );
    }

    return lines.join('\n');
  }, [
    en,
    draft.widgetTargetMode,
    draft.widgetToolCategory,
    draft.widgetToolName,
    draft.widgetToolId,
    draft.widgetSeoKeyword,
    draft.widgetTargetAudience,
    draft.widgetInputsSpec,
    draft.widgetFormulaSpec,
    draft.widgetOutputKpi,
    draft.widgetOutputChartBar,
    draft.widgetOutputTable,
    draft.widgetOutputCopyBtn,
    draft.widgetOutputXlsxExport,
    draft.widgetSchemaType,
    draft.widgetInitialHeight,
    draft.widgetLanguage,
    draft.widgetIncludeSeoArticle,
    draft.widgetIncludeVisitorNeeds,
    draft.widgetRuleSandboxTheme,
    draft.widgetRuleNoExternalCdn,
    draft.widgetRulePureOoxmlXlsx,
    draft.widgetRuleSeoAdsenseGuard,
    draft.widgetEnableVariableSliders,
    draft.widgetSliderVariablesSpec,
    draft.widgetSliderImpactNarration,
    draft.widgetSliderScenarioPresets,
    draft.widgetSliderSensitivityMatrix,
  ]);

  const handleCopyPrompt = async (stage: 1 | 2 | 3 | 'widget') => {
    const text =
      stage === 1
        ? stage1Prompt
        : stage === 2
        ? stage2Prompt
        : stage === 3
        ? stage3Prompt
        : widgetToolsPrompt;
    const ok = await copyTextWithFallback(text);
    if (ok) {
      if (stage === 3 && activeStage3NoteSlug) {
        setDraft((prev) => ({
          ...prev,
          stage3SelectedNoteSlug: activeStage3NoteSlug,
          stage3RecentNoteSlugs: pushStage3RecentSlug(
            prev.stage3RecentNoteSlugs,
            activeStage3NoteSlug
          ),
        }));
      }
      setCopiedStage(stage);
      setCopyToast(
        stage === 'widget'
          ? en
            ? 'Widget Tools prompt copied to clipboard!'
            : 'Prompt Widget Tools berhasil disalin ke clipboard!'
          : en
          ? `Stage ${stage} prompt copied to clipboard!`
          : `Prompt Tahap ${stage} berhasil disalin ke clipboard!`
      );
      window.setTimeout(() => {
        setCopiedStage((prev) => (prev === stage ? null : prev));
      }, 2200);
    }
  };

  const handleResetWidgetTools = () => {
    const localizedDefaults = getLocalizedDefaultDraft(en);
    setDraft((prev) => ({
      ...prev,
      widgetTargetMode: localizedDefaults.widgetTargetMode,
      widgetToolCategory: localizedDefaults.widgetToolCategory,
      widgetToolName: localizedDefaults.widgetToolName,
      widgetToolId: localizedDefaults.widgetToolId,
      widgetSeoKeyword: localizedDefaults.widgetSeoKeyword,
      widgetTargetAudience: localizedDefaults.widgetTargetAudience,
      widgetInputsSpec: localizedDefaults.widgetInputsSpec,
      widgetFormulaSpec: localizedDefaults.widgetFormulaSpec,
      widgetOutputKpi: localizedDefaults.widgetOutputKpi,
      widgetOutputChartBar: localizedDefaults.widgetOutputChartBar,
      widgetOutputTable: localizedDefaults.widgetOutputTable,
      widgetOutputCopyBtn: localizedDefaults.widgetOutputCopyBtn,
      widgetOutputXlsxExport: localizedDefaults.widgetOutputXlsxExport,
      widgetSchemaType: localizedDefaults.widgetSchemaType,
      widgetInitialHeight: localizedDefaults.widgetInitialHeight,
      widgetLanguage: localizedDefaults.widgetLanguage,
      widgetIncludeSeoArticle: localizedDefaults.widgetIncludeSeoArticle,
      widgetIncludeVisitorNeeds: localizedDefaults.widgetIncludeVisitorNeeds,
      widgetRuleSandboxTheme: localizedDefaults.widgetRuleSandboxTheme,
      widgetRuleNoExternalCdn: localizedDefaults.widgetRuleNoExternalCdn,
      widgetRulePureOoxmlXlsx: localizedDefaults.widgetRulePureOoxmlXlsx,
      widgetRuleSeoAdsenseGuard: localizedDefaults.widgetRuleSeoAdsenseGuard,
      widgetEnableVariableSliders: localizedDefaults.widgetEnableVariableSliders,
      widgetSliderVariablesSpec: localizedDefaults.widgetSliderVariablesSpec,
      widgetSliderImpactNarration: localizedDefaults.widgetSliderImpactNarration,
      widgetSliderScenarioPresets: localizedDefaults.widgetSliderScenarioPresets,
      widgetSliderSensitivityMatrix: localizedDefaults.widgetSliderSensitivityMatrix,
    }));
    setCopyToast(null);
  };

  const filteredWidgetIdeas = useMemo(() => {
    const q = widgetIdeaQuery.trim().toLowerCase();
    return WIDGET_QUICK_IDEAS.filter((idea) => {
      if (widgetCountryFilter !== 'ALL' && idea.country !== widgetCountryFilter) return false;
      if (widgetNicheFilter !== 'ALL' && idea.niche !== widgetNicheFilter) return false;
      if (!q) return true;
      const haystack = `${idea.labelId} ${idea.labelEn} ${idea.countryLabel} ${idea.nicheTag} ${idea.keyword} ${idea.audience}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [widgetCountryFilter, widgetNicheFilter, widgetIdeaQuery]);

  const applyWidgetQuickIdea = (idea: WidgetQuickIdea) => {
    setDraft((prev) => ({
      ...prev,
      widgetToolCategory: idea.category,
      widgetToolName: idea.name,
      widgetToolId: idea.toolId,
      widgetSeoKeyword: idea.keyword,
      widgetTargetAudience: idea.audience,
      widgetInputsSpec: idea.inputs,
      widgetFormulaSpec: idea.formula,
      widgetSchemaType: idea.schema,
      widgetInitialHeight: idea.height,
      widgetLanguage: idea.language,
      widgetOutputXlsxExport: idea.xlsx,
      widgetSliderVariablesSpec: deriveSliderVariablesHint(idea.inputs, en),
    }));
  };

  const handleResetStage1 = () => {
    setDraft((prev) => ({
      ...prev,
      var_akibat: '',
      var_maka: '',
      var_padahal: '',
      var_bahkan: '',
      var_tetapi: '',
      var_bahasa: en ? 'English' : 'Bahasa Indonesia',
    }));
    setCopyToast(null);
  };

  const handleResetStage2 = () => {
    setDraft((prev) => ({
      ...prev,
      var_proposaljudul: '',
      ruleFormatGuide: true,
      ruleSeoEeat: true,
      ruleNoH1: true,
      ruleSingleMdFile: true,
      ruleHelpfulDepthFaq: true,
      ruleHelpfulMinWords: 800,
      ruleVisitorNeedsSection: true,
      humanTouchEnabled: false,
      humanFirstHandExp: true,
      humanAiCadence: true,
      humanClearStance: true,
      humanTypoEnabled: true,
      humanTypoMaxPerArticle: 2,
      columnistBriefEnabled: true,
      var_bidang: '',
      var_target_reader1: '',
      var_target_reader2: '',
      var_topic: '',
      var_A: '',
      var_B: '',
      var_berbagai_segi_vital: '',
      columnistIncludeAntiCadence: true,
      columnistIncludeStructure: true,
    }));
    setCopyToast(null);
  };

  const handleResetStage3 = () => {
    setDraft((prev) => ({
      ...prev,
      stage3DraftText: '',
      stage3RuleDeepen: true,
      stage3RuleRhythm: true,
      stage3RuleCleanAi: true,
      stage3RulePreserveFacts: true,
      stage3ActionPrimary: DEFAULT_DRAFT.stage3ActionPrimary,
      stage3ActionSecondary: DEFAULT_DRAFT.stage3ActionSecondary,
      stage3Tones: DEFAULT_DRAFT.stage3Tones,
      stage3Persona: DEFAULT_DRAFT.stage3Persona,
      stage3Expertise: DEFAULT_DRAFT.stage3Expertise,
      stage3AddBullets: DEFAULT_DRAFT.stage3AddBullets,
      stage3BulletsStyle: DEFAULT_DRAFT.stage3BulletsStyle,
      stage3AddTable: DEFAULT_DRAFT.stage3AddTable,
      stage3TableStyle: DEFAULT_DRAFT.stage3TableStyle,
      stage3AddQuotes: DEFAULT_DRAFT.stage3AddQuotes,
      stage3QuoteStyle: DEFAULT_DRAFT.stage3QuoteStyle,
      stage3AddImage: DEFAULT_DRAFT.stage3AddImage,
      stage3ImageSize: DEFAULT_DRAFT.stage3ImageSize,
      stage3ImageSourceRule: DEFAULT_DRAFT.stage3ImageSourceRule,
      stage3OutputFormat: DEFAULT_DRAFT.stage3OutputFormat,
      stage3DirectCopyNoWrapper: DEFAULT_DRAFT.stage3DirectCopyNoWrapper,
      stage3SelectedNoteSlug: '',
    }));
    setSelectedNoteSlug('');
    setCopyToast(null);
  };

  const toggleStage3Tone = (tone: string) => {
    setDraft((prev) => {
      const exists = prev.stage3Tones.includes(tone);
      if (exists && prev.stage3Tones.length <= 1) {
        return prev;
      }
      return {
        ...prev,
        stage3Tones: exists
          ? prev.stage3Tones.filter((t) => t !== tone)
          : [...prev.stage3Tones, tone],
      };
    });
  };

  const applyStage3ScenarioPreset = (
    preset: 'editorial-lengkap' | 'esai-naratif' | 'panduan-scannable' | 'ringkas-plain'
  ) => {
    setDraft((prev) => {
      switch (preset) {
        case 'esai-naratif':
          return {
            ...prev,
            stage3ActionPrimary: 'Sunting ulang',
            stage3ActionSecondary: 'pertajam sudut pandangnya',
            stage3Tones: ['hidup', 'mengalir', 'empatik', 'natural'],
            stage3Persona: 'kolumnis',
            stage3AddBullets: false,
            stage3AddTable: false,
            stage3AddQuotes: true,
            stage3QuoteStyle: 'quotes/highlight',
            stage3AddImage: false,
            stage3OutputFormat: 'markdown',
          };
        case 'panduan-scannable':
          return {
            ...prev,
            stage3ActionPrimary: 'Audit & poles',
            stage3ActionSecondary: 'perkaya contoh nyatanya',
            stage3Tones: ['bernas', 'informatif', 'ringkas'],
            stage3Persona: 'praktisi',
            stage3AddBullets: true,
            stage3BulletsStyle: 'point-point',
            stage3AddTable: true,
            stage3TableStyle: 'tabel perbandingan',
            stage3AddQuotes: true,
            stage3QuoteStyle: 'quotes/highlight',
            stage3AddImage: true,
            stage3ImageSize: 'kecil',
            stage3ImageSourceRule: 'boleh hanya url dari luar website',
            stage3OutputFormat: 'markdown',
          };
        case 'ringkas-plain':
          return {
            ...prev,
            stage3ActionPrimary: 'Ringkas & rapikan',
            stage3ActionSecondary: '',
            stage3Tones: ['natural', 'ringkas'],
            stage3Persona: 'editor',
            stage3AddBullets: false,
            stage3AddTable: false,
            stage3AddQuotes: false,
            stage3AddImage: false,
            stage3OutputFormat: 'plain text',
          };
        default:
          return {
            ...prev,
            stage3ActionPrimary: 'Sunting ulang',
            stage3ActionSecondary: 'kembangkan',
            stage3Tones: ['hidup', 'bernas', 'natural'],
            stage3Persona: 'editor',
            stage3AddBullets: true,
            stage3BulletsStyle: 'point-point',
            stage3AddTable: true,
            stage3TableStyle: 'tabel',
            stage3AddQuotes: true,
            stage3QuoteStyle: 'quotes/highlight',
            stage3AddImage: true,
            stage3ImageSize: 'kecil',
            stage3ImageSourceRule: 'boleh hanya url dari luar website',
            stage3OutputFormat: 'markdown',
          };
      }
    });
  };

  const handleLoadNoteToStage3 = (slug: string) => {
    const cleanSlug = slug.trim();
    setSelectedNoteSlug(cleanSlug);
    if (!cleanSlug) {
      setDraft((prev) => ({
        ...prev,
        stage3SelectedNoteSlug: '',
      }));
      return;
    }
    const found = notes.find((n) => n.slug === cleanSlug);
    if (!found) return;
    const textWithTitle = found.title?.trim()
      ? `${found.title.trim()}\n\n${found.contentMd || ''}`.trim()
      : found.contentMd || '';
    setDraft((prev) => ({
      ...prev,
      stage3DraftText: textWithTitle,
      stage3SelectedNoteSlug: cleanSlug,
      stage3RecentNoteSlugs: pushStage3RecentSlug(prev.stage3RecentNoteSlugs, cleanSlug),
    }));
  };

  const handleSendToStage2 = () => {
    if (activeStep === 1 || activeStep === 3) {
      setActiveStep(2);
    }
    window.setTimeout(() => {
      stage2Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      proposalStage2InputRef.current?.focus();
    }, 60);
  };

  const handleGoToStage3 = () => {
    if (activeStep !== 'all' && activeStep !== 3) {
      setActiveStep(3);
    }
    window.setTimeout(() => {
      stage3Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      stage3TextInputRef.current?.focus();
    }, 60);
  };

  const handleDownloadMdGuide = () => {
    const content = en ? IMPORT_MARKDOWN_TEMPLATE_EN : IMPORT_MARKDOWN_TEMPLATE;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = en ? 'mindlog-article-format-guide.md' : 'panduan-format-artikel-mindlog.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const stage1FilledCount = [
    draft.var_akibat,
    draft.var_maka,
    draft.var_padahal,
    draft.var_bahkan,
    draft.var_tetapi,
  ].filter((v) => v.trim().length > 0).length;

  return (
    <div className="space-y-6">
      {/* Header Panel */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {onBackToEditor && (
              <button
                type="button"
                onClick={onBackToEditor}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{en ? 'Back to Article Editor' : 'Kembali ke Editor Artikel'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{en ? 'Back to Notes' : 'Kembali ke Daftar Catatan'}</span>
            </button>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
              <Sparkles className="w-3 h-3" />
              <span>{en ? 'Auto-saved to Draft' : 'Tersimpan Otomatis Lokal'}</span>
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white pt-1">
            {en
              ? 'AI Prompt Builder — 3-Stage Article Workflow'
              : 'AI Prompt Builder — Mekanisme Pembuatan Artikel 3 Tahap'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {en
              ? 'Compose Stage 1 title proposals, generate a single .md import prompt in Stage 2, and polish AI drafts into crisp human-edited prose in Stage 3.'
              : 'Rangkai proposal tema & 10 judul di Tahap 1, buat prompt generasi artikel .md di Tahap 2, lalu poles draf hasil AI agar lebih bernas dan natural di Tahap 3.'}
          </p>
        </div>

        {/* View Stepper & Quick Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex flex-wrap items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
            {(
              [
                { id: 'all' as const, label: en ? 'All Stages' : 'Semua Tahap' },
                { id: 1 as const, label: en ? 'Stage 1' : 'Tahap 1' },
                { id: 2 as const, label: en ? 'Stage 2' : 'Tahap 2' },
                { id: 3 as const, label: en ? 'Stage 3' : 'Tahap 3' },
                { id: 'widget' as const, label: en ? 'Widget Tools' : 'Widget Tools' },
              ] as const
            ).map((stepItem) => (
              <button
                key={String(stepItem.id)}
                type="button"
                onClick={() => setActiveStep(stepItem.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  activeStep === stepItem.id
                    ? 'ml-accent-bg shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {stepItem.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadMdGuide}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={
              en
                ? 'Download sample .md guide format for the article importer'
                : 'Unduh file .md panduan format resmi code pengimpor artikel'
            }
          >
            <Download className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
            <span>{en ? 'Download .md Guide' : 'Panduan Format .md'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{en ? 'Open IMPORT' : 'Buka IMPORT'}</span>
          </button>
        </div>
      </div>

      {copyToast && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/35 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{copyToast}</span>
          </span>
          <button
            type="button"
            onClick={() => setCopyToast(null)}
            className="text-[11px] underline underline-offset-2 opacity-80 hover:opacity-100"
          >
            {en ? 'Dismiss' : 'Tutup'}
          </button>
        </div>
      )}

      {/* TAHAP 1: PROPOSAL TEMA & 10 JUDUL */}
      {(activeStep === 'all' || activeStep === 1) && (
        <section
          ref={stage1Ref}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ml-accent-bg">
                  1
                </span>
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Stage 1 — Article Title Proposal Prompt Builder'
                    : 'Tahap 1 — Form Prompt Builder Proposal Judul Artikel'}
                </h3>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                  {stage1FilledCount}/5 {en ? 'vars' : 'variabel'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {en
                  ? 'Fill in the cause-and-contrast argument variables to generate a big theme idea and 10 article title proposals.'
                  : 'Isi 5 variabel argumen sebab-akibat & kontras serta bahasa output untuk meminta AI menyusun ide tema besar dan 10 ide judul artikel.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetStage1}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{en ? 'Reset Stage 1' : 'Reset Tahap 1'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: 5 Variable Inputs + Language + var_proposaljudul */}
            <div className="lg:col-span-7 space-y-3.5">
              <div>
                <label
                  htmlFor="pb-var-akibat"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  <span>{en ? 'Cause / Trigger' : 'Akibat / Dampak dari'}</span>
                  <code className="text-[10px] font-mono text-slate-400">var_akibat</code>
                </label>
                <textarea
                  id="pb-var-akibat"
                  rows={2}
                  value={draft.var_akibat}
                  onChange={(e) => updateField('var_akibat', e.target.value)}
                  placeholder={
                    en
                      ? 'Core phenomenon or trigger (e.g., unlimited screen time among young children)'
                      : 'Fenomena atau pemicu utama (misal: penggunaan gadget tanpa batas waktu pada anak usia dini)'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="pb-var-maka"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  <span>{en ? 'Therefore (Direct Effect)' : 'Maka'}</span>
                  <code className="text-[10px] font-mono text-slate-400">var_maka</code>
                </label>
                <textarea
                  id="pb-var-maka"
                  rows={2}
                  value={draft.var_maka}
                  onChange={(e) => updateField('var_maka', e.target.value)}
                  placeholder={
                    en
                      ? 'Immediate consequence (e.g., attention span drops and tantrums spike when the screen turns off)'
                      : 'Dampak langsung yang terjadi (misal: fokus belajar menurun dan emosi mudah meledak saat layar dimatikan)'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="pb-var-padahal"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  <span>{en ? 'Yet in Reality' : 'Padahal'}</span>
                  <code className="text-[10px] font-mono text-slate-400">var_padahal</code>
                </label>
                <textarea
                  id="pb-var-padahal"
                  rows={2}
                  value={draft.var_padahal}
                  onChange={(e) => updateField('var_padahal', e.target.value)}
                  placeholder={
                    en
                      ? 'Contrasting truth or expectation (e.g., early childhood is a golden window for neural wiring and empathy)'
                      : 'Fakta/kondisi umum atau ekspektasi yang bertolak belakang (misal: masa kecil adalah periode emas membangun koneksi saraf dan empati)'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="pb-var-bahkan"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  <span>{en ? 'Even Worse / Escalation' : 'Bahkan'}</span>
                  <code className="text-[10px] font-mono text-slate-400">var_bahkan</code>
                </label>
                <textarea
                  id="pb-var-bahkan"
                  rows={2}
                  value={draft.var_bahkan}
                  onChange={(e) => updateField('var_bahkan', e.target.value)}
                  placeholder={
                    en
                      ? 'Extreme reality or escalation (e.g., warm dinner-table conversations get replaced by individual screens)'
                      : 'Eskalasi atau kondisi ekstrem dari realitas tersebut (misal: obrolan hangat di meja makan keluarga pun tergantikan layar masing-masing)'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="pb-var-tetapi"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  <span>{en ? 'However (Turning Point)' : 'Tetapi'}</span>
                  <code className="text-[10px] font-mono text-slate-400">var_tetapi</code>
                </label>
                <textarea
                  id="pb-var-tetapi"
                  rows={2}
                  value={draft.var_tetapi}
                  onChange={(e) => updateField('var_tetapi', e.target.value)}
                  placeholder={
                    en
                      ? 'Nuanced turning point or practical resolution (e.g., technology still helps when paired with consistent screen boundaries)'
                      : 'Sudut pandang kontras, celah solusi, atau titik balik argumen (misal: teknologi tetap bermanfaat jika ada aturan screen time yang konsisten)'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="pb-var-bahasa"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  <span>{en ? 'Output Language' : 'Bahasa Output'}</span>
                  <code className="text-[10px] font-mono text-slate-400">var_bahasa</code>
                </label>
                <input
                  id="pb-var-bahasa"
                  type="text"
                  value={draft.var_bahasa}
                  onChange={(e) => updateField('var_bahasa', e.target.value)}
                  placeholder={en ? 'English' : 'Bahasa Indonesia'}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {QUICK_LANGUAGES.map((langOpt) => {
                    const active = draft.var_bahasa.trim().toLowerCase() === langOpt.toLowerCase();
                    return (
                      <button
                        key={langOpt}
                        type="button"
                        onClick={() => updateField('var_bahasa', langOpt)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                          active
                            ? 'ml-accent-border bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {langOpt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Live Prompt Preview Stage 1 + Proposal Judul Staging */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
                    <span>{en ? 'Live Preview — Stage 1' : 'Live Preview Prompt Tahap 1'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt(1)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
                  >
                    {copiedStage === 1 ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedStage === 1
                        ? en
                          ? 'Copied!'
                          : 'Tersalin!'
                        : en
                        ? 'Copy Prompt'
                        : 'Salin Prompt'}
                    </span>
                  </button>
                </div>

                <pre className="whitespace-pre-wrap break-words text-xs font-mono leading-relaxed p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 max-h-[300px] overflow-y-auto">
                  {stage1Prompt}
                </pre>
              </div>

              {/* Bridging Input: var_proposaljudul */}
              <div className="rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/20 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pb-var-proposaljudul-s1"
                    className="text-xs font-display font-bold text-amber-950 dark:text-amber-100"
                  >
                    {en
                      ? 'Selected Article Title(s) for Stage 2'
                      : 'Judul Terpilih dari Output Tahap 1'}
                  </label>
                  <code className="text-[10px] font-mono text-amber-800/80 dark:text-amber-300/80">
                    var_proposaljudul
                  </code>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {en
                    ? 'Paste the selected title(s) from the AI response (one title per line). Automatically synced to Stage 2.'
                    : 'Tempel judul hasil pilahan Anda dari output AI Tahap 1 (bisa beberapa baris sekaligus). Otomatis tersimpan ke Tahap 2.'}
                </p>
                <textarea
                  id="pb-var-proposaljudul-s1"
                  rows={4}
                  value={draft.var_proposaljudul}
                  onChange={(e) => updateField('var_proposaljudul', e.target.value)}
                  placeholder={
                    en
                      ? '1. First Article Title\n2. Second Article Title\n3. Third Article Title'
                      : '1. Judul Artikel Pertama\n2. Judul Artikel Kedua\n3. Judul Artikel Ketiga'
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-amber-300/80 dark:border-amber-800/70 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {proposalTitleLines.length}{' '}
                    {en ? 'title line(s) ready' : 'baris judul siap diproses'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSendToStage2}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors"
                  >
                    <span>{en ? 'Use in Stage 2' : 'Lanjut ke Tahap 2'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAHAP 2: GENERASI ARTIKEL KE FILE .MD */}
      {(activeStep === 'all' || activeStep === 2) && (
        <section
          ref={stage2Ref}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ml-accent-bg">
                  2
                </span>
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Stage 2 — Article Generation Prompt Builder (Export .md)'
                    : 'Tahap 2 — Form Prompt Builder Generasi Artikel (Export .md)'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {en
                  ? 'Refine your chosen title(s), toggle technical checklists, and copy the Stage 2 prompt to generate a ready-to-import single .md file.'
                  : 'Tinjau atau edit daftar judul pilihan dari Tahap 1, pilih pengingat aturan teknis, lalu salin prompt Tahap 2 untuk menghasilkan 1 file .md siap impor.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetStage2}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{en ? 'Reset Stage 2' : 'Reset Tahap 2'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: var_proposaljudul + Checklist Rules */}
            <div className="lg:col-span-7 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="pb-var-proposaljudul-s2"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {en
                      ? 'Proposal Titles Input (Multi-line supported)'
                      : 'Input / Pratinjau Proposal Judul (Mendukung Multi-Baris)'}
                  </label>
                  <code className="text-[10px] font-mono text-slate-400">var_proposaljudul</code>
                </div>
                <textarea
                  ref={proposalStage2InputRef}
                  id="pb-var-proposaljudul-s2"
                  rows={5}
                  value={draft.var_proposaljudul}
                  onChange={(e) => updateField('var_proposaljudul', e.target.value)}
                  placeholder={
                    en
                      ? 'Enter one or more selected article titles (one per line)...'
                      : 'Masukkan satu atau beberapa judul terpilih dari Tahap 1 (satu judul per baris)...'
                  }
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {proposalTitleLines.length > 0
                    ? en
                      ? `${proposalTitleLines.length} title line(s) included in Stage 2 prompt.`
                      : `${proposalTitleLines.length} baris judul terdeteksi dan otomatis masuk ke prompt Tahap 2.`
                    : en
                    ? 'Tip: Fill this in Stage 1 or paste directly here.'
                    : 'Tip: Isi dari kolom hasil pilahan Tahap 1 atau ketik langsung di sini.'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-800 dark:text-slate-100">
                  <CheckSquare className="w-4 h-4 text-[var(--ml-accent-text)]" />
                  <span>
                    {en
                      ? 'Technical Rules Included in Prompt'
                      : 'Checklist Aturan Teknis (Otomatis Masuk ke Prompt)'}
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.ruleFormatGuide}
                      onChange={(e) => updateField('ruleFormatGuide', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en ? (
                        <>
                          Follow the uploaded <code className="font-mono">.md</code> article importer
                          formatting guide.
                        </>
                      ) : (
                        <>
                          Mengacu pada file <code className="font-mono">.md</code> panduan format
                          pengimpor artikel yang diunggah pengguna.
                        </>
                      )}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.ruleSeoEeat}
                      onChange={(e) => updateField('ruleSeoEeat', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en
                        ? 'Apply On-Page SEO and E-E-A-T principles (Experience, Expertise, Authoritativeness, Trustworthiness).'
                        : 'Menerapkan kaidah On-Page SEO dan E-E-A-T (Experience, Expertise, Authoritativeness, Trustworthiness).'}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.ruleNoH1}
                      onChange={(e) => updateField('ruleNoH1', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en
                        ? 'Do not include H1 tags inside article body.'
                        : 'Tanpa tag H1 di dalam isi artikel.'}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.ruleSingleMdFile}
                      onChange={(e) => updateField('ruleSingleMdFile', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en ? (
                        <>
                          Combine all generated articles into one downloadable{' '}
                          <code className="font-mono">.md</code> file ready for the article importer.
                        </>
                      ) : (
                        <>
                          Menggabungkan seluruh artikel hasil generasi ke dalam satu file{' '}
                          <code className="font-mono">.md</code> tunggal yang siap diunduh untuk
                          diimpor ke code pengimpor artikel.
                        </>
                      )}
                    </span>
                  </label>

                  <div className="pt-2 mt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.ruleHelpfulDepthFaq}
                          onChange={(e) => updateField('ruleHelpfulDepthFaq', e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>SEO &amp; AdSense Depth:</strong> Minimum informative word
                              count (passes AdSense Thin-Content &amp; Google Helpful Content checks),
                              1–2 search-intent opening paragraphs, and an{' '}
                              <code className="font-mono">## Frequently Asked Questions (FAQ)</code>{' '}
                              section.
                            </>
                          ) : (
                            <>
                              <strong>Kedalaman SEO &amp; AdSense:</strong> Minimal kata narasi
                              informatif (lolos filter Thin Content AdSense &amp; Helpful Content
                              Google), 1–2 paragraf pengantar penjawab intensi pencarian, serta
                              subjudul <code className="font-mono">## Pertanyaan Umum (FAQ)</code>.
                            </>
                          )}
                        </span>
                      </label>
                      {draft.ruleHelpfulDepthFaq && (
                        <div className="flex items-center gap-1.5 pl-6 sm:pl-0 shrink-0">
                          <label
                            htmlFor="pb-s2-min-words"
                            className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                          >
                            {en ? 'Min. words:' : 'Min. kata:'}
                          </label>
                          <input
                            id="pb-s2-min-words"
                            type="number"
                            min={500}
                            max={2500}
                            step={100}
                            value={draft.ruleHelpfulMinWords}
                            onChange={(e) =>
                              updateField(
                                'ruleHelpfulMinWords',
                                Math.max(500, Math.min(2500, Math.round(Number(e.target.value) || 800)))
                              )
                            }
                            className="w-20 px-2 py-1 text-xs font-mono text-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>

                    <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.ruleVisitorNeedsSection}
                        onChange={(e) => updateField('ruleVisitorNeedsSection', e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                      />
                      <span>
                        {en ? (
                          <>
                            <strong>Visitor Profile &amp; Needs Section:</strong> Include a
                            subsection answering{' '}
                            <em>
                              &ldquo;Who needs this information, strategy, formula, or tool?&rdquo;
                            </em>{' '}
                            with concrete scenarios and benefits.
                          </>
                        ) : (
                          <>
                            <strong>Paragraf Profil &amp; Kebutuhan Visitor:</strong> Sertakan
                            bagian{' '}
                            <em>
                              &ldquo;Siapa sajakah visitor yang membutuhkan informasi, artikel,
                              keterangan, strategi, rumus, atau alat/tools ini?&rdquo;
                            </em>{' '}
                            beserta situasi nyata dan manfaatnya.
                          </>
                        )}
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Brief Kolumnis, Konteks & Aturan Anti-"AI Cadence" */}
              <div
                className={`rounded-xl border p-4 space-y-3.5 transition-colors ${
                  draft.columnistBriefEnabled
                    ? 'border-[var(--ml-accent)]/40 bg-slate-50/90 dark:bg-slate-950/75'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-900 dark:text-white">
                      <PenTool className="w-4 h-4 text-[var(--ml-accent-text)]" />
                      <span>
                        {en
                          ? 'Columnist Persona, Context & Anti-"AI Cadence" Brief'
                          : 'Brief Kolumnis, Konteks & Aturan Anti-"AI Cadence"'}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                          draft.columnistBriefEnabled
                            ? 'ml-accent-soft-bg'
                            : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {draft.columnistBriefEnabled
                          ? en
                            ? 'Active in Prompt'
                            : 'Aktif di Prompt'
                          : en
                          ? 'Off'
                          : 'Nonaktif'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {en
                        ? 'Define columnist field, target readers, A vs B trade-offs, target word count (900–1,100), and sharp ## article structure.'
                        : 'Atur persona kolumnis, pembaca sasaran, paradoks & trade-off pilihan A vs B, aturan gaya 900–1.100 kata, serta struktur artikel.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.columnistBriefEnabled}
                    onClick={() =>
                      updateField('columnistBriefEnabled', !draft.columnistBriefEnabled)
                    }
                    className="inline-flex items-center gap-2 shrink-0 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        draft.columnistBriefEnabled
                          ? 'bg-[var(--ml-accent)]'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          draft.columnistBriefEnabled ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </span>
                    <span>
                      {en ? 'Include Columnist Brief' : 'Sertakan Brief Kolumnis'}
                    </span>
                  </button>
                </div>

                {draft.columnistBriefEnabled && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="pb-var-bidang"
                          className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          <span>{en ? 'Columnist Domain' : 'Bidang Kolumnis'}</span>
                          <code className="text-[10px] font-mono text-slate-400">var_bidang</code>
                        </label>
                        <input
                          id="pb-var-bidang"
                          type="text"
                          value={draft.var_bidang}
                          onChange={(e) => updateField('var_bidang', e.target.value)}
                          placeholder={
                            en
                              ? 'e.g., education & career strategy'
                              : 'Misal: pendidikan & strategi karier'
                          }
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pb-var-bahasa-s2"
                          className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          <span>
                            {en ? 'Language (Synced from Stage 1)' : 'Bahasa (Sinkron Tahap 1)'}
                          </span>
                          <code className="text-[10px] font-mono text-slate-400">var_bahasa</code>
                        </label>
                        <input
                          id="pb-var-bahasa-s2"
                          type="text"
                          value={draft.var_bahasa}
                          onChange={(e) => updateField('var_bahasa', e.target.value)}
                          placeholder={en ? 'English' : 'Bahasa Indonesia'}
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pb-var-reader1"
                          className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          <span>{en ? 'Target Reader 1' : 'Target Pembaca 1'}</span>
                          <code className="text-[10px] font-mono text-slate-400">
                            var_target_reader1
                          </code>
                        </label>
                        <input
                          id="pb-var-reader1"
                          type="text"
                          value={draft.var_target_reader1}
                          onChange={(e) => updateField('var_target_reader1', e.target.value)}
                          placeholder={en ? 'e.g., parents' : 'Misal: orang tua siswa'}
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pb-var-reader2"
                          className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          <span>{en ? 'Target Reader 2' : 'Target Pembaca 2'}</span>
                          <code className="text-[10px] font-mono text-slate-400">
                            var_target_reader2
                          </code>
                        </label>
                        <input
                          id="pb-var-reader2"
                          type="text"
                          value={draft.var_target_reader2}
                          onChange={(e) => updateField('var_target_reader2', e.target.value)}
                          placeholder={
                            en
                              ? 'e.g., high school students weighing career options'
                              : 'Misal: siswa SMP/SMA yang menimbang masa depan'
                          }
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="pb-var-topic"
                        className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                      >
                        <span>{en ? 'Core Topic' : 'Topik Utama'}</span>
                        <code className="text-[10px] font-mono text-slate-400">var_topic</code>
                      </label>
                      <input
                        id="pb-var-topic"
                        type="text"
                        value={draft.var_topic}
                        onChange={(e) => updateField('var_topic', e.target.value)}
                        placeholder={
                          en
                            ? 'Enter topic, e.g.: general academic vs. specialized vocational tracks in the AI era'
                            : 'Masukkan topik, misal: memilih SMA umum vs. SMK strategis di era AI'
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="pb-var-a"
                          className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          <span>{en ? 'Option / Side A' : 'Pilihan / Sisi A'}</span>
                          <code className="text-[10px] font-mono text-slate-400">var_A</code>
                        </label>
                        <input
                          id="pb-var-a"
                          type="text"
                          value={draft.var_A}
                          onChange={(e) => updateField('var_A', e.target.value)}
                          placeholder={en ? 'e.g., general academic track' : 'Misal: SMA umum'}
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pb-var-b"
                          className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          <span>{en ? 'Option / Side B' : 'Pilihan / Sisi B'}</span>
                          <code className="text-[10px] font-mono text-slate-400">var_B</code>
                        </label>
                        <input
                          id="pb-var-b"
                          type="text"
                          value={draft.var_B}
                          onChange={(e) => updateField('var_B', e.target.value)}
                          placeholder={en ? 'e.g., specialized vocational track' : 'Misal: SMK strategis'}
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="pb-var-segi-vital"
                        className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                      >
                        <span>
                          {en
                            ? 'Hidden Traps & Vital Trade-Offs Compared'
                            : 'Jebakan & Segi Vital yang Dibandingkan'}
                        </span>
                        <code className="text-[10px] font-mono text-slate-400">
                          var_berbagai_segi_vital
                        </code>
                      </label>
                      <textarea
                        id="pb-var-segi-vital"
                        rows={2}
                        value={draft.var_berbagai_segi_vital}
                        onChange={(e) => updateField('var_berbagai_segi_vital', e.target.value)}
                        placeholder={
                          en
                            ? 'e.g., (in terms of cost, job readiness, college flexibility, and skill obsolescence risk).'
                            : 'Misal: (dari sisi biaya, kesiapan kerja, fleksibilitas kuliah, hingga risiko keusangan keahlian).'
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                      />
                    </div>

                    <div className="space-y-2 pt-1">
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/70 p-3">
                        <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={draft.columnistIncludeAntiCadence}
                            onChange={(e) =>
                              updateField('columnistIncludeAntiCadence', e.target.checked)
                            }
                            className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                          />
                          <div className="space-y-1">
                            <span className="font-semibold block">
                              {en
                                ? 'Style & Rhythm Rules (Anti-"AI Cadence")'
                                : 'Aturan Gaya & Ritme (Anti-"AI Cadence")'}
                            </span>
                            {en ? (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>Target 900–1,100 words with concrete, grounded explanation.</li>
                                <li>Alternate longer analytical sentences with crisp short ones.</li>
                                <li>
                                  Ban cliché openers (&ldquo;In today&rsquo;s modern era,&rdquo;,
                                  &ldquo;Undeniably,&rdquo;, &ldquo;Ultimately,&rdquo;, etc.).
                                </li>
                                <li>
                                  Include 1–2 realistic everyday scenarios without invented stats &amp;
                                  admit real-world limits.
                                </li>
                              </ul>
                            ) : (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>Target 900–1.100 kata dengan penjelasan konkret.</li>
                                <li>Variasikan kalimat analitis panjang dan kalimat pendek lugas.</li>
                                <li>
                                  Larang pembuka klise (&ldquo;Di era modern ini,&rdquo;, &ldquo;Tidak
                                  dapat dipungkiri,&rdquo;, &ldquo;Pada akhirnya,&rdquo;, dll.).
                                </li>
                                <li>
                                  Sisipkan 1–2 skenario sehari-hari konkret tanpa statistik palsu &amp;
                                  akui keterbatasan di lapangan.
                                </li>
                              </ul>
                            )}
                          </div>
                        </label>
                      </div>

                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/70 p-3">
                        <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={draft.columnistIncludeStructure}
                            onChange={(e) =>
                              updateField('columnistIncludeStructure', e.target.checked)
                            }
                            className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                          />
                          <div className="space-y-1">
                            <span className="font-semibold block">
                              {en
                                ? 'Columnist Structure (Hook, ## Subheadings, Practical Close)'
                                : 'Struktur Kolumnis (Pembuka, Subjudul ##, Penutup Praktis)'}
                            </span>
                            {en ? (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>An opening that touches the core tension right away.</li>
                                <li>
                                  Informative, specific subheadings (<code className="font-mono">##</code>).
                                </li>
                                <li>
                                  A closing built as a practical decision framework, not preachy advice.
                                </li>
                              </ul>
                            ) : (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>Pembuka yang langsung menyentuh ketegangan masalah.</li>
                                <li>Subjudul (<code className="font-mono">##</code>) yang informatif dan spesifik.</li>
                                <li>Penutup berupa kerangka keputusan praktis, bukan khotbah menggurui.</li>
                              </ul>
                            )}
                          </div>
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Sentuhan Humanis (Opsional) */}
              <div
                className={`rounded-xl border p-4 space-y-3 transition-colors ${
                  draft.humanTouchEnabled
                    ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50/60 dark:bg-amber-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-900 dark:text-white">
                      <Feather className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>
                        {en
                          ? 'Human Touch (Optional)'
                          : 'Sentuhan Humanis (Opsional)'}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                          draft.humanTouchEnabled
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {draft.humanTouchEnabled
                          ? en
                            ? 'Active in Prompt'
                            : 'Aktif di Prompt'
                          : en
                          ? 'Off'
                          : 'Nonaktif'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {en
                        ? 'Natural pacing, reflective perspective, and controlled human imperfection while keeping SEO & E-E-A-T intact.'
                        : 'Tambahkan ritme alami dan ketidaksempurnaan manusiawi terkontrol tanpa merusak SEO, fakta, atau struktur artikel.'}
                    </p>
                  </div>

                  {/* Main Toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.humanTouchEnabled}
                    onClick={() => updateField('humanTouchEnabled', !draft.humanTouchEnabled)}
                    className="inline-flex items-center gap-2 shrink-0 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        draft.humanTouchEnabled
                          ? 'bg-amber-600 dark:bg-amber-500'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          draft.humanTouchEnabled ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </span>
                    <span>
                      {en ? 'Enable Human Writing Style' : 'Aktifkan Gaya Penulisan Humanis'}
                    </span>
                  </button>
                </div>

                {draft.humanTouchEnabled && (
                  <div className="pt-2 border-t border-amber-200/80 dark:border-amber-800/50 space-y-3">
                    <div className="space-y-2.5">
                      {/* Pilar 1: Pengalaman Nyata & Konteks Lokal */}
                      <div className="rounded-lg border border-amber-200/70 dark:border-amber-800/50 bg-white/85 dark:bg-slate-900/70 p-3">
                        <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={draft.humanFirstHandExp}
                            onChange={(e) => updateField('humanFirstHandExp', e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                          />
                          <div className="space-y-1">
                            <span className="font-semibold block">
                              {en
                                ? '1. First-Hand Experience & Local Context'
                                : '1. Pengalaman Nyata & Konteks Lokal (First-Hand Experience)'}
                            </span>
                            {en ? (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>
                                  Use tangible details and familiar everyday situations (family, work,
                                  daily life) instead of abstract generic examples.
                                </li>
                                <li>
                                  Acknowledge limits or <em>trade-offs</em> (when a method works, and
                                  when the same method fails or backfires).
                                </li>
                              </ul>
                            ) : (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>
                                  Gunakan detail konkret &amp; situasi sehari-hari yang familier
                                  (keluarga, kerja, keseharian sekitar) alih-alih contoh generik abstrak.
                                </li>
                                <li>
                                  Akui keterbatasan atau <em>trade-off</em> (kapan sebuah cara
                                  berhasil, dan kapan cara yang sama justru gagal atau merepotkan).
                                </li>
                              </ul>
                            )}
                          </div>
                        </label>
                      </div>

                      {/* Pilar 2: Pecah Pola "AI Cadence" */}
                      <div className="rounded-lg border border-amber-200/70 dark:border-amber-800/50 bg-white/85 dark:bg-slate-900/70 p-3">
                        <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={draft.humanAiCadence}
                            onChange={(e) => updateField('humanAiCadence', e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                          />
                          <div className="space-y-1">
                            <span className="font-semibold block">
                              {en
                                ? '2. Break "AI Cadence" (Sentence Rhythm & Transitions)'
                                : '2. Pecah Pola "AI Cadence" (Ritme Kalimat & Transisi)'}
                            </span>
                            {en ? (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>Mix crisp short sentences with natural longer flowing ones.</li>
                                <li>
                                  Avoid stacked cliché openers (&ldquo;In today&rsquo;s modern era,&rdquo;,
                                  &ldquo;Ultimately,&rdquo;, &ldquo;Moreover,&rdquo;) so transitions feel organic.
                                </li>
                                <li>Use grounded conversational phrasing that fits the audience.</li>
                              </ul>
                            ) : (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>
                                  Campurkan kalimat pendek yang lugas dengan kalimat lebih panjang yang
                                  mengalir alami.
                                </li>
                                <li>
                                  Hindari penumpukan frasa klise/robotik di awal paragraf (&ldquo;Di
                                  era modern ini,&rdquo;, &ldquo;Pada akhirnya,&rdquo;, &ldquo;Selain
                                  itu,&rdquo;, &ldquo;Tidak dapat dipungkiri&rdquo;); biarkan lompatan
                                  ke inti poin terasa natural.
                                </li>
                                <li>
                                  Gunakan bahasa percakapan yang wajar dan membumi sesuai pembaca
                                  target.
                                </li>
                              </ul>
                            )}
                          </div>
                        </label>
                      </div>

                      {/* Pilar 3: Sudut Pandang & Sikap yang Jelas */}
                      <div className="rounded-lg border border-amber-200/70 dark:border-amber-800/50 bg-white/85 dark:bg-slate-900/70 p-3">
                        <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={draft.humanClearStance}
                            onChange={(e) => updateField('humanClearStance', e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                          />
                          <div className="space-y-1">
                            <span className="font-semibold block">
                              {en
                                ? '3. Clear Stance & Ground Reality (Editorial Voice)'
                                : '3. Sudut Pandang & Sikap yang Jelas (Voice & Realitas Lapangan)'}
                            </span>
                            {en ? (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>
                                  Take a reasoned stance on what matters most rather than writing a
                                  flat pro-con list.
                                </li>
                                <li>
                                  Contrast textbook theory with real-world friction aligned with your
                                  Stage 1 tension flow.
                                </li>
                              </ul>
                            ) : (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <li>
                                  Ambil posisi atau keberpihakan argumen yang tegas dan beralasan (mana
                                  yang paling krusial), bukan sekadar merangkum pro-kontra secara
                                  datar.
                                </li>
                                <li>
                                  Pertentangkan teori ideal dengan realitas di lapangan (selaras dengan
                                  alur kontras Akibat–Maka–Padahal–Bahkan–Tetapi dari Tahap 1).
                                </li>
                              </ul>
                            )}
                          </div>
                        </label>
                      </div>

                      {/* 4. Luput 1 huruf (typo kecil manusiawi) */}
                      <div className="rounded-lg border border-amber-200/70 dark:border-amber-800/50 bg-white/85 dark:bg-slate-900/70 p-3 space-y-2">
                        <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={draft.humanTypoEnabled}
                            onChange={(e) => updateField('humanTypoEnabled', e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                          />
                          <div className="space-y-0.5">
                            <span className="font-semibold block">
                              {en
                                ? 'Subtle 1-Letter Slip (controlled human typo)'
                                : 'Luput 1 huruf (typo kecil manusiawi)'}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                              {en
                                ? 'Only on common narrative words (never technical terms or brand names) so SEO and accuracy stay intact.'
                                : 'Khusus pada kata umum di paragraf narasi (non-istilah teknis, non-merek) agar tidak mengganggu SEO maupun fakta.'}
                            </span>
                          </div>
                        </label>

                        {draft.humanTypoEnabled && (
                          <div className="pl-6 flex flex-wrap items-center gap-2">
                            <label
                              htmlFor="pb-human-typo-max"
                              className="text-[11px] font-medium text-slate-600 dark:text-slate-300"
                            >
                              {en ? 'Max per article:' : 'Batas maksimal per artikel:'}
                            </label>
                            <div className="inline-flex items-center gap-1">
                              <input
                                id="pb-human-typo-max"
                                type="number"
                                min={1}
                                max={5}
                                value={draft.humanTypoMaxPerArticle}
                                onChange={(e) =>
                                  updateField(
                                    'humanTypoMaxPerArticle',
                                    clampTypoMax(e.target.value)
                                  )
                                }
                                className="w-16 px-2 py-1 text-xs font-mono text-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {en ? 'times / article' : 'kali / artikel'}
                              </span>
                            </div>
                            <div className="inline-flex items-center gap-1">
                              {[1, 2, 3].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => updateField('humanTypoMaxPerArticle', preset)}
                                  className={`px-2 py-0.5 text-[11px] font-mono rounded border transition-colors ${
                                    draft.humanTypoMaxPerArticle === preset
                                      ? 'border-amber-500 bg-amber-600 text-white'
                                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  {preset}x
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Aturan Pengaman Kualitas */}
                    <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-3 flex items-start gap-2 text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="font-semibold block">
                          {en
                            ? 'SEO & E-E-A-T Quality Guardrail Active:'
                            : 'Pengaman Kualitas SEO & E-E-A-T Aktif:'}
                        </strong>
                        <span>
                          {en
                            ? 'Headings (H2/H3), technical/code terms, numbers/stats, URLs/links, brand names, and primary keywords are strictly excluded from typos to keep credibility and search rankings safe.'
                            : 'Heading (H2/H3), istilah teknis/kode, angka/data, URL/tautan, nama merek, dan kata kunci utama dikecualikan dari luput huruf agar artikel tetap kredibel dan aman di mesin pencari.'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Live Prompt Preview Stage 2 */}
            <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-20">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
                    <span>{en ? 'Live Preview — Stage 2' : 'Live Preview Prompt Tahap 2'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt(2)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
                  >
                    {copiedStage === 2 ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedStage === 2
                        ? en
                          ? 'Copied!'
                          : 'Tersalin!'
                        : en
                        ? 'Copy Prompt'
                        : 'Salin Prompt'}
                    </span>
                  </button>
                </div>

                <pre className="whitespace-pre-wrap break-words text-xs font-mono leading-relaxed p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 max-h-[340px] overflow-y-auto">
                  {stage2Prompt}
                </pre>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    {en
                      ? 'Upload the .md format guide with this prompt, then download and import the output.'
                      : 'Unggah file panduan .md bersama prompt ini, lalu impor file .md hasilnya.'}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={onOpenImport}
                      className="inline-flex items-center gap-1 font-semibold ml-accent-text hover:underline"
                    >
                      <Upload className="w-3 h-3" />
                      <span>{en ? 'Go to Importer' : 'Ke Pengimpor Artikel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleGoToStage3}
                      className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300 hover:underline"
                    >
                      <span>{en ? 'Polish in Stage 3' : 'Poles di Tahap 3'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAHAP 3: POLES & SUNTING DRAF ARTIKEL HASIL AI */}
      {(activeStep === 'all' || activeStep === 3) && (
        <section
          ref={stage3Ref}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ml-accent-bg">
                  3
                </span>
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>
                    {en
                      ? 'Stage 3 — Polish & Human-Edit AI Draft (Post-Stage 2)'
                      : 'Tahap 3 — Poles & Sunting Draf Artikel Hasil AI'}
                  </span>
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {en
                  ? 'If your draft is out (e.g., from your imported .md drafts) and you want to deepen arguments while breaking stiff AI cadence, load or paste it below.'
                  : 'Kalau drafnya sudah keluar (misal dari daftar artikel draft hasil import file .md) dan Anda ingin menaikkan kedalaman sekaligus memecah kekakuan ritmenya.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedStage3Note && onOpenNoteInEditor && (
                <button
                  type="button"
                  onClick={() => onOpenNoteInEditor(selectedStage3Note)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
                  title={selectedStage3Note.title}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>
                    {en ? 'Open Selected Article in Editor' : 'Edit Artikel Terpilih'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetStage3}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{en ? 'Reset Stage 3' : 'Reset Tahap 3'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Draft Picker + Draft Text + Editing Checklist */}
            <div className="lg:col-span-7 space-y-4">
              {sortedNotesForStage3.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="pb-stage3-note-picker"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
                      <span>
                        {en
                          ? 'Quick-Load Draft from Notes List (.md Import)'
                          : 'Pilih Artikel / Draft yang Akan Dipoles'}
                      </span>
                    </label>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {filteredNotesForStage3.length.toLocaleString()} /{' '}
                      {sortedNotesForStage3.length.toLocaleString()}{' '}
                      {en ? 'notes' : 'artikel'}
                    </span>
                  </div>

                  {/* Cari Cepat + Filter Status untuk ribuan artikel */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={stage3NoteQuery}
                        onChange={(e) => setStage3NoteQuery(e.target.value)}
                        placeholder={
                          en
                            ? 'Search title, slug, or #tag...'
                            : 'Cari kata kunci judul, slug, atau tag...'
                        }
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                      />
                    </div>
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0">
                      {(
                        [
                          { id: 'all', label: en ? 'All' : 'Semua' },
                          { id: 'draft', label: 'Draft' },
                          { id: 'published', label: en ? 'Published' : 'Terbit' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setStage3StatusFilter(st.id)}
                          className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            stage3StatusFilter === st.id
                              ? 'ml-accent-bg'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <select
                    id="pb-stage3-note-picker"
                    value={activeStage3NoteSlug}
                    onChange={(e) => handleLoadNoteToStage3(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                  >
                    <option value="">
                      {en
                        ? '— Select an article/draft to load into Teks —'
                        : '— Pilih draf / artikel untuk dimuat ke kotak Teks —'}
                    </option>
                    {recentStage3Notes.length > 0 && (
                      <optgroup
                        label={
                          en
                            ? 'Recently Worked On in Stage 3'
                            : 'Terakhir Dipilih / Diproses di Tahap 3'
                        }
                      >
                        {recentStage3Notes.map((n) => (
                          <option key={`recent-${n.slug}`} value={n.slug}>
                            ★ [{n.status === 'draft' ? 'DRAFT' : en ? 'PUB' : 'TERBIT'}] {n.title}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup
                      label={
                        filteredNotesForStage3.length > 250
                          ? en
                            ? `Matching Articles (first 250 of ${filteredNotesForStage3.length})`
                            : `Daftar Artikel (250 teratas dari ${filteredNotesForStage3.length} — gunakan pencarian di atas)`
                          : en
                          ? 'Matching Articles'
                          : 'Daftar Artikel'
                      }
                    >
                      {dropdownNotesSlice.map((n) => (
                        <option key={n.slug} value={n.slug}>
                          [{n.status === 'draft' ? 'DRAFT' : en ? 'PUB' : 'TERBIT'}] {n.title}
                        </option>
                      ))}
                    </optgroup>
                  </select>

                  {/* Active Target Article + Direct Jump to Editor */}
                  {selectedStage3Note && onOpenNoteInEditor && (
                    <div className="rounded-lg border border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/35 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                          <span>
                            {en ? 'Active Target Article' : 'Artikel Target yang Sedang Diproses'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 border border-emerald-200 dark:border-emerald-800 font-mono">
                            {selectedStage3Note.status === 'draft'
                              ? 'DRAFT'
                              : en
                              ? 'PUBLISHED'
                              : 'TERBIT'}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                          {selectedStage3Note.title}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenNoteInEditor(selectedStage3Note)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg ml-cta-btn shrink-0 shadow-2xs"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>
                          {en ? 'Open & Edit in Editor' : 'Langsung Edit Artikel Ini'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Riwayat Artikel Terakhir Diproses (anti lupa di antara ribuan artikel) */}
                  {recentStage3Notes.length > 0 && (
                    <div className="pt-1 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
                        <span>
                          {en
                            ? 'Recent Stage 3 History (1-click reload or jump to editor):'
                            : 'Riwayat Cepat Terakhir Diproses (tidak perlu ingat judul di ribuan artikel):'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recentStage3Notes.map((rn) => {
                          const isCurrent = rn.slug === activeStage3NoteSlug;
                          return (
                            <div
                              key={`chip-${rn.slug}`}
                              className={`inline-flex items-center rounded-lg border text-[11px] overflow-hidden max-w-full ${
                                isCurrent
                                  ? 'border-[var(--ml-accent)] bg-white dark:bg-slate-900 ring-1 ring-[var(--ml-accent)]'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleLoadNoteToStage3(rn.slug)}
                                title={
                                  en
                                    ? `Load "${rn.title}" to Stage 3`
                                    : `Muat "${rn.title}" ke kotak Teks Tahap 3`
                                }
                                className="px-2.5 py-1 text-left font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 truncate max-w-[210px]"
                              >
                                <span className="text-[10px] font-mono text-slate-400 mr-1">
                                  {rn.status === 'draft' ? '[D]' : '[T]'}
                                </span>
                                {rn.title}
                              </button>
                              {onOpenNoteInEditor && (
                                <button
                                  type="button"
                                  onClick={() => onOpenNoteInEditor(rn)}
                                  title={
                                    en
                                      ? `Edit "${rn.title}" in Editor`
                                      : `Buka editor untuk "${rn.title}"`
                                  }
                                  className="px-2 py-1 border-l border-slate-200 dark:border-slate-700 text-[var(--ml-accent-text)] hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 font-semibold shrink-0"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>{en ? 'Edit' : 'Edit'}</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="pb-stage3-draft-text"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {en ? 'Article Draft Text (Teks)' : 'Draf Artikel yang Akan Disunting (Teks)'}
                  </label>
                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                    {stage3DraftWordCount.toLocaleString()} {en ? 'words' : 'kata'} ·{' '}
                    {draft.stage3DraftText.length.toLocaleString()} {en ? 'chars' : 'karakter'}
                  </span>
                </div>
                <textarea
                  ref={stage3TextInputRef}
                  id="pb-stage3-draft-text"
                  rows={10}
                  value={draft.stage3DraftText}
                  onChange={(e) => updateField('stage3DraftText', e.target.value)}
                  placeholder={
                    en
                      ? 'Paste the Stage 2 article draft here (or select one from the dropdown above)...'
                      : 'Tempel draf artikel hasil Tahap 2 di sini (atau pilih langsung dari daftar catatan di atas)...'
                  }
                  className="w-full px-3 py-2.5 text-xs sm:text-sm font-mono leading-relaxed rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                />
              </div>

              {/* Skenario Penyuntingan, Keahlian Bidang, Elemen Visual & Format Output */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-900 dark:text-white">
                    <Sparkles className="w-4 h-4 text-[var(--ml-accent-text)]" />
                    <span>
                      {en
                        ? 'Scenario, Domain Expertise & Output Format'
                        : 'Skenario Penyuntingan, Bidang Keahlian & Format Output'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        {
                          id: 'editorial-lengkap',
                          label: en ? 'Full Editorial' : 'Editorial Lengkap',
                        },
                        {
                          id: 'esai-naratif',
                          label: en ? 'Narrative Essay' : 'Esai Naratif',
                        },
                        {
                          id: 'panduan-scannable',
                          label: en ? 'Scannable Guide' : 'Panduan + Tabel',
                        },
                        {
                          id: 'ringkas-plain',
                          label: en ? 'Clean Plain Text' : 'Ringkas Plain Text',
                        },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyStage3ScenarioPreset(preset.id)}
                        className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[var(--ml-accent)] hover:text-[var(--ml-accent-text)] transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 1. Aksi Utama + Aksi Tambahan */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pb-stage3-action-primary"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      {en ? 'Primary Editing Action' : 'Tindakan Utama'}
                    </label>
                    <select
                      id="pb-stage3-action-primary"
                      value={draft.stage3ActionPrimary}
                      onChange={(e) => updateField('stage3ActionPrimary', e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {STAGE3_ACTION_PRIMARY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {en ? opt.labelEn : opt.labelId}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="pb-stage3-action-secondary"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      {en ? 'Follow-up Action' : 'Pengembangan Lanjutan'}
                    </label>
                    <select
                      id="pb-stage3-action-secondary"
                      value={draft.stage3ActionSecondary}
                      onChange={(e) => updateField('stage3ActionSecondary', e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {STAGE3_ACTION_SECONDARY_OPTIONS.map((opt) => (
                        <option key={opt.value || 'none'} value={opt.value}>
                          {en ? opt.labelEn : opt.labelId}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 2. Karakter Rasa Tulisan (multi-select) */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {en
                      ? 'Desired Tone & Feel (select one or more)'
                      : 'Karakter Rasa Tulisan (pilih satu atau lebih)'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {STAGE3_TONE_OPTIONS.map((tone) => {
                      const active = draft.stage3Tones.includes(tone.value);
                      return (
                        <button
                          key={tone.value}
                          type="button"
                          onClick={() => toggleStage3Tone(tone.value)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                            active
                              ? 'ml-accent-bg border-transparent shadow-2xs'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                          }`}
                        >
                          {en ? tone.labelEn : tone.labelId}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Peran Penulis + Input Form Bidang Keahlian */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="pb-stage3-persona"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      {en ? 'Experienced Human Persona' : 'Peran Manusia Berpengalaman'}
                    </label>
                    <select
                      id="pb-stage3-persona"
                      value={draft.stage3Persona}
                      onChange={(e) => updateField('stage3Persona', e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {STAGE3_PERSONA_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {en ? p.labelEn : p.labelId}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-7 space-y-1.5">
                    <label
                      htmlFor="pb-stage3-expertise"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {en ? 'Domain / Field of Expertise' : 'Dalam Bidang (Isian Form Bebas)'}
                    </label>
                    <input
                      id="pb-stage3-expertise"
                      type="text"
                      value={draft.stage3Expertise}
                      onChange={(e) => updateField('stage3Expertise', e.target.value)}
                      placeholder={
                        en ? 'e.g. elementary education...' : 'Misal: pendidikan dasar...'
                      }
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
                    />
                    <div className="flex flex-wrap gap-1">
                      {STAGE3_QUICK_EXPERTISE.map((item) => {
                        const matched =
                          draft.stage3Expertise.trim().toLowerCase() === item.value.toLowerCase();
                        return (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => updateField('stage3Expertise', item.value)}
                            className={`px-2 py-0.5 text-[10px] rounded border transition-colors ${
                              matched
                                ? 'ml-accent-bg border-transparent'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                            }`}
                          >
                            {en ? item.labelEn : item.labelId}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 4. Elemen Pelengkap Konten (Poin, Tabel, Quotes/Highlight, Gambar) */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {en
                      ? 'Content Clarity Elements (include where helpful)'
                      : 'Elemen Penyajian Masalah yang Mudah Dicerna'}
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Point-point */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1.5">
                      <label className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.stage3AddBullets}
                          onChange={(e) => updateField('stage3AddBullets', e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>Bullet Points:</strong> for sections easier to scan as lists.
                            </>
                          ) : (
                            <>
                              <strong>Point-point:</strong> untuk bagian yang lebih mudah dicerna
                              dengan daftar poin.
                            </>
                          )}
                        </span>
                      </label>
                      {draft.stage3AddBullets && (
                        <select
                          aria-label={en ? 'Bullet list style' : 'Jenis daftar poin'}
                          value={draft.stage3BulletsStyle}
                          onChange={(e) => updateField('stage3BulletsStyle', e.target.value)}
                          className="w-full px-2.5 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                        >
                          {STAGE3_BULLET_STYLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {en ? opt.labelEn : opt.labelId}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {/* Tabel */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1.5">
                      <label className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.stage3AddTable}
                          onChange={(e) => updateField('stage3AddTable', e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>Table:</strong> for comparisons or structured data easier to
                              read.
                            </>
                          ) : (
                            <>
                              <strong>Tabel:</strong> untuk perbandingan/data yang lebih mudah dicerna
                              dengan tabel.
                            </>
                          )}
                        </span>
                      </label>
                      {draft.stage3AddTable && (
                        <select
                          aria-label={en ? 'Table style' : 'Jenis tabel'}
                          value={draft.stage3TableStyle}
                          onChange={(e) => updateField('stage3TableStyle', e.target.value)}
                          className="w-full px-2.5 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                        >
                          {STAGE3_TABLE_STYLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {en ? opt.labelEn : opt.labelId}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {/* Quotes / Highlight */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1.5">
                      <label className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.stage3AddQuotes}
                          onChange={(e) => updateField('stage3AddQuotes', e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>Quotes / Highlights:</strong> for memorable core takeaways.
                            </>
                          ) : (
                            <>
                              <strong>Quotes / Highlight:</strong> untuk inti gagasan yang perlu
                              mudah diingat pembaca.
                            </>
                          )}
                        </span>
                      </label>
                      {draft.stage3AddQuotes && (
                        <select
                          aria-label={en ? 'Quote/highlight style' : 'Jenis quotes/highlight'}
                          value={draft.stage3QuoteStyle}
                          onChange={(e) => updateField('stage3QuoteStyle', e.target.value)}
                          className="w-full px-2.5 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                        >
                          {STAGE3_QUOTE_STYLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {en ? opt.labelEn : opt.labelId}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {/* Gambar */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1.5">
                      <label className="flex items-start gap-2 text-xs text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.stage3AddImage}
                          onChange={(e) => updateField('stage3AddImage', e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>Images:</strong> suggest supporting visuals where a concept is
                              clearer visually.
                            </>
                          ) : (
                            <>
                              <strong>Gambar:</strong> sisipkan gambar pendukung di bagian yang lebih
                              mudah dipahami secara visual.
                            </>
                          )}
                        </span>
                      </label>
                      {draft.stage3AddImage && (
                        <div className="space-y-1.5 pt-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                              {en ? 'Size:' : 'Ukuran:'}
                            </span>
                            {STAGE3_IMAGE_SIZE_OPTIONS.map((sz) => (
                              <button
                                key={sz.value}
                                type="button"
                                onClick={() => updateField('stage3ImageSize', sz.value)}
                                className={`px-2 py-0.5 text-[10px] font-medium rounded border transition-colors ${
                                  draft.stage3ImageSize === sz.value
                                    ? 'ml-accent-bg border-transparent'
                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {en ? sz.labelEn : sz.labelId}
                              </button>
                            ))}
                          </div>
                          <select
                            aria-label={en ? 'External image URL rule' : 'Aturan sumber gambar'}
                            value={draft.stage3ImageSourceRule}
                            onChange={(e) => updateField('stage3ImageSourceRule', e.target.value)}
                            className="w-full px-2.5 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                          >
                            {STAGE3_IMAGE_SOURCE_OPTIONS.map((rule) => (
                              <option key={rule.value} value={rule.value}>
                                {en ? `Images: ${rule.labelEn}` : `Gambar ${rule.labelId}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 5. Format Output Copy-Paste Langsung */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      {en
                        ? 'Response Output Format (Direct Copy-Paste to Editor)'
                        : 'Format Output Tanggapan AI (Siap Copy-Paste ke Text Editor)'}
                    </span>
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      {(
                        [
                          { id: 'markdown', label: 'Markdown' },
                          { id: 'plain text', label: 'Plain Text' },
                          { id: 'html', label: 'HTML' },
                        ] as const
                      ).map((fmt) => (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => updateField('stage3OutputFormat', fmt.id)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            draft.stage3OutputFormat === fmt.id
                              ? 'ml-accent-bg shadow-2xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {fmt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.stage3DirectCopyNoWrapper}
                      onChange={(e) =>
                        updateField('stage3DirectCopyNoWrapper', e.target.checked)
                      }
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en
                        ? 'Instruct AI to output clean article body directly (no intro/outro chatter, no ``` code wrapper, no H1).'
                        : 'Minta AI mengeluarkan isi artikel langsung tanpa pengantar/penutup, tanpa bungkus ```, dan tanpa tag H1.'}
                    </span>
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-800 dark:text-slate-100">
                  <CheckSquare className="w-4 h-4 text-[var(--ml-accent-text)]" />
                  <span>
                    {en
                      ? 'Editorial Polishing Instructions'
                      : 'Instruksi Penyuntingan (Otomatis Masuk ke Prompt Tahap 3)'}
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.stage3RuleDeepen}
                      onChange={(e) => updateField('stage3RuleDeepen', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en ? (
                        <>
                          <strong>Deepen arguments:</strong> Expand overly brief or generic sections
                          with clearer cause-and-effect reasoning and realistic scenarios.
                        </>
                      ) : (
                        <>
                          <strong>Perdalam argumen:</strong> Kembangkan bagian yang masih terlalu
                          ringkas atau umum dengan alasan sebab-akibat yang lebih spesifik dan contoh
                          situasi nyata yang masuk akal.
                        </>
                      )}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.stage3RuleRhythm}
                      onChange={(e) => updateField('stage3RuleRhythm', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en ? (
                        <>
                          <strong>Improve sentence rhythm:</strong> Break up long convoluted sentences
                          and smooth choppy fragments so the prose reads naturally aloud.
                        </>
                      ) : (
                        <>
                          <strong>Perbaiki ritme kalimat:</strong> Pecah kalimat yang terlalu panjang
                          dan berbelit, serta gabungkan kalimat pendek yang terpotong-potong agar
                          alurnya mengalir enak saat dibaca bersuara.
                        </>
                      )}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.stage3RuleCleanAi}
                      onChange={(e) => updateField('stage3RuleCleanAi', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en ? (
                        <>
                          <strong>Clean AI patterns:</strong> Remove repetitive filler ideas, trim
                          overused adjectives, and replace stiff transitions with natural phrasing.
                        </>
                      ) : (
                        <>
                          <strong>Bersihkan pola AI:</strong> Hapus pengulangan ide yang tidak menambah
                          nilai, kurangi kata sifat berlebihan, dan ganti frasa transisi yang kaku
                          menjadi penghubung yang lebih wajar.
                        </>
                      )}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.stage3RulePreserveFacts}
                      onChange={(e) => updateField('stage3RulePreserveFacts', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                    />
                    <span>
                      {en ? (
                        <>
                          <strong>Preserve facts &amp; meaning:</strong> Keep the core argument intact
                          and never invent unsupported claims or numbers.
                        </>
                      ) : (
                        <>
                          <strong>Pertahankan fakta &amp; makna:</strong> Jangan mengubah inti posisi
                          argumen atau menambahkan klaim/angka yang tidak berdasar.
                        </>
                      )}
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* Right Column: Live Prompt Preview Stage 3 */}
            <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-20">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
                    <span>{en ? 'Live Preview — Stage 3' : 'Live Preview Prompt Tahap 3'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt(3)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
                  >
                    {copiedStage === 3 ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedStage === 3
                        ? en
                          ? 'Copied!'
                          : 'Tersalin!'
                        : en
                        ? 'Copy Prompt'
                        : 'Salin Prompt'}
                    </span>
                  </button>
                </div>

                <pre className="whitespace-pre-wrap break-words text-xs font-mono leading-relaxed p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 max-h-[420px] overflow-y-auto">
                  {stage3Prompt}
                </pre>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {en
                    ? 'Copy this prompt to polish your draft, then paste the refined result back into your note editor.'
                    : 'Salin prompt ini ke AI untuk memoles draf, lalu tempel hasil akhirnya kembali ke editor catatan Anda.'}
                </p>

                {selectedStage3Note && onOpenNoteInEditor && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {en ? 'Target article:' : 'Artikel tujuan:'}{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {selectedStage3Note.title}
                      </strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenNoteInEditor(selectedStage3Note)}
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>
                        {en
                          ? 'Done with AI? Edit This Article Now'
                          : 'Sudah dapat hasil AI? Edit Artikel Ini Sekarang'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BAGIAN KHUSUS: PROMPT BUILDER WIDGET TOOLS (OPSI 1 ISOLATED WIDGET + SEO + ADSENSE) */}
      {(activeStep === 'all' || activeStep === 'widget') && (
        <section
          ref={widgetRef}
          className="rounded-xl border border-emerald-300/70 dark:border-emerald-800/70 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold bg-emerald-600 text-white">
                  <Cpu className="w-3.5 h-3.5" />
                </span>
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'PROMPT BUILDER WIDGET TOOLS — Isolated Interactive Tools (Option 1)'
                    : 'PROMPT BUILDER WIDGET TOOLS — Generator Prompt Alat Interaktif Terisolasi (Opsi 1)'}
                </h3>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                  {en ? 'SEO · TOC · AdSense Safe' : 'Aman SEO · TOC · AdSense'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {en
                  ? 'Generate a precision prompt instructing AI Studio to build a new isolated interactive widget preset button (calculator, unit converter, or formula-active .xlsx generator) ready to insert into full SEO articles.'
                  : 'Rangkai prompt presisi untuk memerintahkan AI Studio membuat fitur/formula/tombol preset widget interaktif terisolasi baru (kalkulator, unit converter, atau generator .xlsx berumus) yang aman masuk ke artikel SEO + AdSense lengkap.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenWidgetEditor && (
                <button
                  type="button"
                  onClick={onOpenWidgetEditor}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>
                    {en ? 'Open Editor (Widget Tool)' : 'Buka Editor (+ Widget Alat JS)'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetWidgetTools}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{en ? 'Reset' : 'Reset'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Form Spesifikasi Widget Tools */}
            <div className="lg:col-span-7 space-y-4">
              {/* Target Perintah Prompt */}
              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-2.5">
                <span className="block text-xs font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Prompt Target Mode'
                    : 'Target Perintah Prompt'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'both' as const,
                        titleId: 'Tombol Editor + Artikel SEO',
                        titleEn: 'Editor Button + SEO Article',
                        descId: 'Perintahkan AI Studio buat tombol preset di editor + draf artikel lengkap',
                        descEn: 'Add editor preset button + complete SEO article template',
                      },
                      {
                        id: 'aistudio-button' as const,
                        titleId: 'Tombol Widget di Editor',
                        titleEn: 'Editor Widget Button Only',
                        descId: 'Fokus perintahkan AI Studio menambah preset tombol di modal Widget Alat JS',
                        descEn: 'Focus on adding a new preset button in the editor widget modal',
                      },
                      {
                        id: 'markdown-block' as const,
                        titleId: 'Blok :::widget + Artikel .md',
                        titleEn: 'Markdown :::widget + Article',
                        descId: 'Hasilkan blok :::widget{...} + artikel lengkap siap copy-paste / IMPORT',
                        descEn: 'Output :::widget{...} block + full SEO Markdown ready to paste',
                      },
                    ] as const
                  ).map((mode) => {
                    const active = draft.widgetTargetMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => updateField('widgetTargetMode', mode.id)}
                        className={`text-left p-2.5 rounded-lg border transition-colors ${
                          active
                            ? 'border-emerald-600 bg-white dark:bg-slate-900 ring-1 ring-emerald-500'
                            : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-950/60 hover:bg-white dark:hover:bg-slate-900'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                          {en ? mode.titleEn : mode.titleId}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {en ? mode.descEn : mode.descId}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ide Cepat Siap Pakai (High-CPC Tier-1 & ID) */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {en
                        ? 'High-CPC Tool Blueprints (>1K/mo Search, 14 Target Markets):'
                        : 'Contoh Ide Alat Siap Isi (1 Klik) — Niche CPC Tinggi (>1.000 Search/bln):'}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {en
                        ? `Showing ${filteredWidgetIdeas.length} of ${WIDGET_QUICK_IDEAS.length} presets across USA States, AU, NZ, UK, CA, HK, CH, BE, DE, FR, SE, ES, SG & ID.`
                        : `Menampilkan ${filteredWidgetIdeas.length} dari ${WIDGET_QUICK_IDEAS.length} preset untuk USA States, AU, NZ, UK, CA, HK, CH, BE, DE, FR, SE, ES, SG & Indonesia.`}
                    </span>
                  </div>
                  {(widgetCountryFilter !== 'ALL' ||
                    widgetNicheFilter !== 'ALL' ||
                    widgetIdeaQuery.trim() !== '') && (
                    <button
                      type="button"
                      onClick={() => {
                        setWidgetCountryFilter('ALL');
                        setWidgetNicheFilter('ALL');
                        setWidgetIdeaQuery('');
                      }}
                      className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-emerald-500"
                    >
                      {en ? 'Reset Filter' : 'Reset Filter'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    aria-label={en ? 'Filter by target country' : 'Filter negara target'}
                    value={widgetCountryFilter}
                    onChange={(e) =>
                      setWidgetCountryFilter(e.target.value as 'ALL' | WidgetCountryCode)
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    {WIDGET_COUNTRY_FILTERS.map((country) => (
                      <option key={country.code} value={country.code}>
                        {en ? country.labelEn : country.labelId}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={en ? 'Filter by high-CPC niche' : 'Filter niche CPC tinggi'}
                    value={widgetNicheFilter}
                    onChange={(e) =>
                      setWidgetNicheFilter(e.target.value as 'ALL' | WidgetNicheCode)
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    {WIDGET_NICHE_FILTERS.map((niche) => (
                      <option key={niche.code} value={niche.code}>
                        {en ? niche.labelEn : niche.labelId}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={widgetIdeaQuery}
                      onChange={(e) => setWidgetIdeaQuery(e.target.value)}
                      placeholder={
                        en ? 'Search mortgage, tax, solar, .xlsx...' : 'Cari mortgage, tax, kpr, solar...'
                      }
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {filteredWidgetIdeas.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
                    {en
                      ? 'No preset matches your current filter. Try resetting the filters.'
                      : 'Tidak ada preset yang cocok dengan filter ini. Klik Reset Filter untuk melihat semua.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[290px] overflow-y-auto pr-1">
                    {filteredWidgetIdeas.map((idea) => {
                      const isSelected = draft.widgetToolId === idea.toolId;
                      return (
                        <button
                          key={idea.id}
                          type="button"
                          onClick={() => applyWidgetQuickIdea(idea)}
                          className={`text-left p-2.5 rounded-lg border transition-colors ${
                            isSelected
                              ? 'border-emerald-600 bg-white dark:bg-slate-900 ring-1 ring-emerald-500'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 hover:border-emerald-500'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <span>{idea.countryLabel}</span>
                            <span className="text-slate-500 dark:text-slate-400 font-normal">
                              {idea.nicheTag} · {idea.searchCue}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {en ? idea.labelEn : idea.labelId}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            kw: {idea.keyword}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Identitas & Kategori Widget */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="pb-widget-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    {en ? 'Widget / Tool Title' : 'Nama / Judul Alat Interaktif'}
                  </label>
                  <input
                    id="pb-widget-name"
                    type="text"
                    value={draft.widgetToolName}
                    onChange={(e) => updateField('widgetToolName', e.target.value)}
                    placeholder={
                      en
                        ? 'e.g. COGS & Profit Margin Calculator + Excel (.xlsx)'
                        : 'Misal: Kalkulator HPP & Margin Profit UMKM + Excel (.xlsx)'
                    }
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pb-widget-category"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    {en ? 'Tool Category' : 'Jenis / Kategori Alat'}
                  </label>
                  <select
                    id="pb-widget-category"
                    value={draft.widgetToolCategory}
                    onChange={(e) => updateField('widgetToolCategory', e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {WIDGET_TOOL_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {en ? cat.labelEn : cat.labelId}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pb-widget-id"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    {en ? 'Unique Widget Block ID' : 'ID Blok Unik (slug alat)'}
                  </label>
                  <input
                    id="pb-widget-id"
                    type="text"
                    value={draft.widgetToolId}
                    onChange={(e) => updateField('widgetToolId', e.target.value)}
                    placeholder={en ? 'e.g. smb-cogs-margin-calc' : 'kalkulator-hpp-umkm'}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pb-widget-keyword"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    {en ? 'Primary SEO Keyword' : 'Target Kata Kunci SEO SERP'}
                  </label>
                  <input
                    id="pb-widget-keyword"
                    type="text"
                    value={draft.widgetSeoKeyword}
                    onChange={(e) => updateField('widgetSeoKeyword', e.target.value)}
                    placeholder={
                      en
                        ? 'how to calculate cogs and profit margin'
                        : 'cara menghitung hpp dan margin usaha'
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pb-widget-audience"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    {en ? 'Target Reader / User' : 'Target Pembaca / Pengguna'}
                  </label>
                  <input
                    id="pb-widget-audience"
                    type="text"
                    value={draft.widgetTargetAudience}
                    onChange={(e) => updateField('widgetTargetAudience', e.target.value)}
                    placeholder={
                      en
                        ? 'small business owners, e-commerce sellers, food founders'
                        : 'pemilik UMKM, toko online, kuliner'
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Input & Rumus */}
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="pb-widget-inputs"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    {en
                      ? 'User Input Fields Inside the Tool'
                      : 'Daftar Input Pengguna di Dalam Widget'}
                  </label>
                  <textarea
                    id="pb-widget-inputs"
                    rows={2}
                    value={draft.widgetInputsSpec}
                    onChange={(e) => updateField('widgetInputsSpec', e.target.value)}
                    className="w-full px-3 py-2 text-xs leading-relaxed rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pb-widget-formula"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    {en
                      ? 'Formula / Calculation Logic'
                      : 'Formula / Rumus & Logika Perhitungan'}
                  </label>
                  <textarea
                    id="pb-widget-formula"
                    rows={3}
                    value={draft.widgetFormulaSpec}
                    onChange={(e) => updateField('widgetFormulaSpec', e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono leading-relaxed rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Output & Parameter Teknis */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="pb-widget-schema"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Schema.org WebApplication
                    </label>
                    <select
                      id="pb-widget-schema"
                      value={draft.widgetSchemaType}
                      onChange={(e) => updateField('widgetSchemaType', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="UtilitiesApplication">UtilitiesApplication</option>
                      <option value="FinancialProduct">FinancialProduct</option>
                      <option value="BusinessApplication">BusinessApplication</option>
                      <option value="EducationalApplication">EducationalApplication</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="pb-widget-height"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      {en ? 'Initial Height (px)' : 'Tinggi Awal Anti-CLS (px)'}
                    </label>
                    <input
                      id="pb-widget-height"
                      type="number"
                      min={260}
                      max={1400}
                      step={20}
                      value={draft.widgetInitialHeight}
                      onChange={(e) =>
                        updateField('widgetInitialHeight', clampWidgetHeight(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pb-widget-lang"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      {en ? 'Language' : 'Bahasa Alat & Artikel'}
                    </label>
                    <input
                      id="pb-widget-lang"
                      type="text"
                      value={draft.widgetLanguage}
                      onChange={(e) => updateField('widgetLanguage', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {en ? 'Widget Output Components:' : 'Komponen Output di Dalam Widget:'}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.widgetOutputKpi}
                        onChange={(e) => updateField('widgetOutputKpi', e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        {en ? 'Primary KPI Cards (Real-Time)' : 'Kartu KPI Utama (Real-Time)'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.widgetOutputChartBar}
                        onChange={(e) => updateField('widgetOutputChartBar', e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        {en
                          ? 'Visual Ratio / Breakdown Bar'
                          : 'Bar Visual Rasio / Komposisi'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.widgetOutputTable}
                        onChange={(e) => updateField('widgetOutputTable', e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        {en
                          ? 'Responsive Breakdown / Schedule Table'
                          : 'Tabel Rincian / Simulasi Responsif'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.widgetOutputCopyBtn}
                        onChange={(e) => updateField('widgetOutputCopyBtn', e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        {en ? 'Copy Result Button (1-Click)' : 'Tombol Salin Hasil (1 Klik)'}
                      </span>
                    </label>
                    <label className="sm:col-span-2 flex items-center gap-2 cursor-pointer select-none font-medium text-emerald-800 dark:text-emerald-300">
                      <input
                        type="checkbox"
                        checked={draft.widgetOutputXlsxExport}
                        onChange={(e) => updateField('widgetOutputXlsxExport', e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        {en
                          ? 'Download Excel (.xlsx) Template Button with Active Formulas'
                          : 'Tombol Download Template Excel (.xlsx) OOXML dengan Rumus Aktif'}
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Slider Variabel Formula & Simulasi Perubahan (What-If) */}
              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/45 dark:bg-emerald-950/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-display font-bold text-slate-900 dark:text-slate-100 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.widgetEnableVariableSliders}
                      onChange={(e) =>
                        updateField('widgetEnableVariableSliders', e.target.checked)
                      }
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {en
                        ? 'Interactive Formula Variable Sliders & What-If Impact Analysis'
                        : 'Panel Slider Variabel Formula & Arti Perubahan Hasil (What-If)'}
                    </span>
                  </label>
                  {draft.widgetEnableVariableSliders && (
                    <button
                      type="button"
                      onClick={() =>
                        updateField(
                          'widgetSliderVariablesSpec',
                          deriveSliderVariablesHint(draft.widgetInputsSpec, en)
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
                    >
                      {en ? 'Sync from Input Fields' : 'Ambil Variabel dari Daftar Input'}
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {en
                    ? 'Instructs AI to build synchronized range sliders for key formula variables plus real-time interpretation of what each change means for the final result.'
                    : 'Memerintahkan AI membuat slider rentang interaktif untuk variabel utama formula agar pembaca bisa menguji berbagai sudut pandang sekaligus memahami arti setiap perubahan terhadap hasil akhir.'}
                </p>

                {draft.widgetEnableVariableSliders && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label
                        htmlFor="pb-widget-slider-vars"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                      >
                        {en
                          ? 'Formula Variables Controlled by Sliders (min–max–step)'
                          : 'Variabel Formula yang Dijadikan Slider Interaktif'}
                      </label>
                      <input
                        id="pb-widget-slider-vars"
                        type="text"
                        value={draft.widgetSliderVariablesSpec}
                        onChange={(e) =>
                          updateField('widgetSliderVariablesSpec', e.target.value)
                        }
                        placeholder={
                          en
                            ? 'e.g. Down Payment %, Interest Rate APR %, Loan Term, Extra Payment'
                            : 'Misal: Uang Muka %, Suku Bunga %, Tenor (Tahun), Margin Target %'
                        }
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.widgetSliderImpactNarration}
                          onChange={(e) =>
                            updateField('widgetSliderImpactNarration', e.target.checked)
                          }
                          className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>Live Impact Insight Box:</strong> Automatically explain what
                              moving the sliders means for the outcome (nominal/% delta, break-even
                              shift, and risk thresholds).
                            </>
                          ) : (
                            <>
                              <strong>Kotak Arti Perubahan (Live Impact Insight):</strong> Jelaskan
                              secara otomatis apa makna pergeseran slider terhadap hasil (selisih
                              nominal/%, pergeseran BEP, dan ambang batas aman/risiko).
                            </>
                          )}
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.widgetSliderScenarioPresets}
                          onChange={(e) =>
                            updateField('widgetSliderScenarioPresets', e.target.checked)
                          }
                          className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>Scenario Perspective Buttons:</strong> Add 3 quick presets (
                              <em>Conservative</em>, <em>Moderate</em>, <em>Optimistic</em>) that
                              shift sliders across different possibilities.
                            </>
                          ) : (
                            <>
                              <strong>Tombol Sudut Pandang Skenario:</strong> Tambahkan 3 tombol
                              cepat (<em>Konservatif</em>, <em>Moderat</em>, <em>Optimistis</em>)
                              yang menggeser slider ke berbagai perspektif kemungkinan.
                            </>
                          )}
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.widgetSliderSensitivityMatrix}
                          onChange={(e) =>
                            updateField('widgetSliderSensitivityMatrix', e.target.checked)
                          }
                          className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          {en ? (
                            <>
                              <strong>Mini Sensitivity Matrix:</strong> Show a comparison table when
                              the primary driver changes (-20%, -10%, Base, +10%, +20%).
                            </>
                          ) : (
                            <>
                              <strong>Matriks Sensitivitas Mini:</strong> Tampilkan tabel perbandingan
                              dampak jika variabel kunci naik/turun bertahap (-20%, -10%, Basis,
                              +10%, +20%).
                            </>
                          )}
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Guardrails Opsi 1 (Sandbox, Zero CDN, Pure XLSX, SEO/TOC/AdSense) */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-800 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {en
                      ? 'Option 1 Architecture, SEO & AdSense Guardrails'
                      : 'Aturan Pengaman Opsi 1 (Sandbox, SEO, TOC & AdSense)'}
                  </span>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.widgetRuleSandboxTheme}
                    onChange={(e) => updateField('widgetRuleSandboxTheme', e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    {en ? (
                      <>
                        <strong>Sandbox Isolation &amp; Theme Sync:</strong> Use host CSS variables (
                        <code>--ml-bg</code>, <code>--ml-surface</code>, <code>--ml-accent</code>)
                        without accessing parent DOM or cookies.
                      </>
                    ) : (
                      <>
                        <strong>Isolasi Sandbox &amp; Sinkron Tema:</strong> Gunakan CSS variables
                        host (<code>--ml-bg</code>, <code>--ml-surface</code>,{' '}
                        <code>--ml-accent</code>) tanpa akses cookie/DOM induk.
                      </>
                    )}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.widgetRuleNoExternalCdn}
                    onChange={(e) => updateField('widgetRuleNoExternalCdn', e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    {en ? (
                      <>
                        <strong>Zero External CDN:</strong> Pure self-contained HTML/CSS/JS to keep
                        Core Web Vitals (LCP/INP) fast.
                      </>
                    ) : (
                      <>
                        <strong>Zero CDN Eksternal:</strong> Vanilla HTML/CSS/JS murni agar Core Web
                        Vitals (LCP/INP) tetap cepat.
                      </>
                    )}
                  </span>
                </label>

                {draft.widgetOutputXlsxExport && (
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.widgetRulePureOoxmlXlsx}
                      onChange={(e) => updateField('widgetRulePureOoxmlXlsx', e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>
                      {en ? (
                        <>
                          <strong>Native OOXML `.xlsx` (Active Formulas):</strong> Build real
                          ZIP+XML with native <code>&lt;f&gt;</code> tags so Excel never flags
                          format warnings.
                        </>
                      ) : (
                        <>
                          <strong>OOXML `.xlsx` Asli (Rumus Excel Aktif):</strong> Bangun ZIP+XML
                          native dengan tag rumus <code>&lt;f&gt;</code> agar bebas warning file
                          korup di Excel.
                        </>
                      )}
                    </span>
                  </label>
                )}

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.widgetIncludeSeoArticle}
                    onChange={(e) => updateField('widgetIncludeSeoArticle', e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    {en ? (
                      <>
                        <strong>Complete SEO Article Bundle (500–800+ Words):</strong> Include
                        intro, usage guide, manual formulas, Markdown reference table, and FAQ
                        outside the widget block.
                      </>
                    ) : (
                      <>
                        <strong>Paket Artikel SEO Lengkap (500–800+ Kata):</strong> Sertakan
                        pengantar, cara pakai, rumus manual, tabel referensi Markdown, dan FAQ di
                        luar blok widget.
                      </>
                    )}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.widgetIncludeVisitorNeeds}
                    onChange={(e) => updateField('widgetIncludeVisitorNeeds', e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    {en ? (
                      <>
                        <strong>Visitor Profile &amp; Needs Section:</strong> Include a dedicated{' '}
                        <em>
                          &ldquo;Who needs this information, strategy, formula, or tool?&rdquo;
                        </em>{' '}
                        section outside the widget block.
                      </>
                    ) : (
                      <>
                        <strong>Paragraf Profil &amp; Kebutuhan Visitor:</strong> Sertakan bagian
                        khusus{' '}
                        <em>
                          &ldquo;Siapa sajakah visitor yang membutuhkan informasi, artikel,
                          keterangan, strategi, rumus, atau alat/tools ini?&rdquo;
                        </em>{' '}
                        di luar blok widget.
                      </>
                    )}
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.widgetRuleSeoAdsenseGuard}
                    onChange={(e) => updateField('widgetRuleSeoAdsenseGuard', e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    {en ? (
                      <>
                        <strong>Meta, TOC &amp; AdSense Protection:</strong> Keep H1 out of article
                        body and prose outside <code>:::widget</code> so TOC, JSON-LD, and
                        Mid-Article ads stay clean.
                      </>
                    ) : (
                      <>
                        <strong>Perlindungan Meta, TOC &amp; AdSense:</strong> Tanpa H1 di isi
                        artikel, teks narasi di luar <code>:::widget</code> agar TOC, JSON-LD, dan
                        iklan Mid-Article tetap rapi.
                      </>
                    )}
                  </span>
                </label>
              </div>
            </div>

            {/* Right Column: Live Preview Prompt Widget Tools */}
            <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-20">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {en
                        ? 'Live Preview — Widget Tools Prompt'
                        : 'Live Preview — Prompt Widget Tools'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt('widget')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 transition-colors"
                  >
                    {copiedStage === 'widget' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedStage === 'widget'
                        ? en
                          ? 'Copied!'
                          : 'Tersalin!'
                        : en
                        ? 'Copy Prompt'
                        : 'Salin Prompt'}
                    </span>
                  </button>
                </div>

                <pre className="whitespace-pre-wrap break-words text-xs font-mono leading-relaxed p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 max-h-[520px] overflow-y-auto">
                  {widgetToolsPrompt}
                </pre>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {draft.widgetTargetMode === 'markdown-block'
                    ? en
                      ? 'Paste this prompt into an AI chat, then paste the returned Markdown article (including :::widget{...}) into the Note Editor or IMPORT.'
                      : 'Tempel prompt ini ke AI, lalu salin artikel Markdown hasilnya (beserta blok :::widget{...}) ke Editor Catatan atau menu IMPORT.'
                    : en
                    ? 'Copy and paste this prompt directly into AI Studio to add a new ready-to-click Widget Tool button into the Note Editor.'
                    : 'Salin prompt ini langsung ke AI Studio untuk membuatkan tombol preset Widget Tool baru di Editor Artikel sehingga bisa disisipkan 1 klik.'}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
