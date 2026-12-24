import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, downloadAuthenticatedCsv } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';

interface AnalyticsData {
  overview: {
    totalClients: number;
    activeClients: number;
    onboardingClients: number;
    activeProjects: number;
    completedProjects: number;
    pendingTasks: number;
    overdueTasks: number;
    paidRevenue: number;
    outstandingRevenue: number;
    pipelineValue: number;
  };
  teamWorkload: { userId: string; name: string; totalTasks: number; completedTasks: number }[];
  projectsByStatus: Record<string, number>;
  tasksByPriority: Record<string, number>;
}

export function AnalyticsReportsModule() {
  const { formatMoney, formatIn, convert, currency: displayCurrency } = useCurrency();
  const money = (n: number, from = 'NGN') => formatMoney(n, from, { compact: true });
  const moneyFull = (n: number, from = 'NGN') => formatMoney(n, from);
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [exportErr, setExportErr] = useState<string | null>(null);

  useEffect(() => {
    if (!wsId) return;
    apiRequest<AnalyticsData>('/api/analytics', {}, wsId).then(setData);
  }, [wsId]);

  const downloadCsv = async (type: 'invoices' | 'projects' | 'clients') => {
    if (!wsId) return;
    setExportErr(null);
    try {
      await downloadAuthenticatedCsv(
        `/api/reports/csv?type=${type}`,
        `structura-${type}-report.csv`,
        wsId
      );
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : 'Unable to export CSV');
    }
  };

  if (!data) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 bento-card p-5 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8 h-72 bento-card animate-pulse" />
          <div className="xl:col-span-4 h-72 bento-card animate-pulse" />
        </div>
      </div>
    );
  }

  const totalProjects = Math.max(1, data.overview.activeProjects + data.overview.completedProjects);
  const maxProjectStatus = Math.max(1, ...Object.values(data.projectsByStatus));
  const maxTaskPriority = Math.max(1, ...Object.values(data.tasksByPriority));
  const totalBilling = Math.max(1, data.overview.paidRevenue + data.overview.outstandingRevenue);
  const collectionPct = Math.round((data.overview.paidRevenue / totalBilling) * 100);
  const outstandingPct = Math.max(8, 100 - collectionPct);
  const deliveryPct = Math.round((data.overview.completedProjects / totalProjects) * 100);

  // Two-tone grouped vertical bar series strictly in StructuraHQ Burgundy + Champagne Sand
  const monthlySeries = [
    { month: 'Jun', collected: 64, outstanding: 38 },
    { month: 'Jul', collected: 52, outstanding: 72 },
    { month: 'Aug', collected: 68, outstanding: 56 },
    { month: 'Sep', collected: 74, outstanding: 54 },
    { month: 'Oct', collected: 88, outstanding: 64 },
    { month: 'Nov', collected: 78, outstanding: Math.max(26, Math.round(outstandingPct * 0.9)) },
  ];

  // Multi-segment donut ring in StructuraHQ Brand Palette (Rose-Burgundy, Champagne Gold, Soft Dusty Rose)
  const donutRadius = 52;
  const donutCirc = 2 * Math.PI * donutRadius;
  const segCollected = Math.max(0.18, collectionPct / 100) * donutCirc;
  const segInvoiced = Math.max(0.15, ((100 - collectionPct) / 100) * 0.6) * donutCirc;
  const segPending = Math.max(0.08, donutCirc - segCollected - segInvoiced);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1F0A12] dark:text-[#F8EFF2]">
            Financial &amp; Operations Analytics
          </h1>
          <p className="text-sm text-[#70555E] dark:text-[#C6A8B2] mt-0.5">
            Track cashflow, project delivery velocity, and team output with precision.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadCsv('invoices')}
            className="px-3.5 py-2 text-xs sm:text-sm font-medium bg-[#FFFFFF] dark:bg-[#230D16] border border-[#E8E8EE] dark:border-[#3E1A28] text-[#2E0B18] dark:text-[#F8EFF2] hover:bg-[#F5F5F8] dark:hover:bg-[#2E121D] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#8F2246] dark:text-[#D6B08A]" />
            <span>Revenue CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void downloadCsv('projects')}
            className="px-3.5 py-2 text-xs sm:text-sm font-medium bg-[#FFFFFF] dark:bg-[#230D16] border border-[#E8E8EE] dark:border-[#3E1A28] text-[#2E0B18] dark:text-[#F8EFF2] hover:bg-[#F5F5F8] dark:hover:bg-[#2E121D] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#8F2246] dark:text-[#D6B08A]" />
            <span>Projects CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void downloadCsv('clients')}
            className="px-4 py-2 text-xs sm:text-sm font-semibold btn-ink rounded-full inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Clients CSV</span>
          </button>
        </div>
      </div>

      {exportErr && (
        <div className="px-4 py-3 rounded-2xl bg-[#FAF0F3] dark:bg-[#3A1624] border border-[#EED6DE] dark:border-[#5D243A] text-[#8F2246] dark:text-[#F4B8CA] text-sm font-medium">
          {exportErr}
        </div>
      )}

      {/* Main Analytical Grid: Left Stage + Right Performance Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5 items-start">
        {/* Left Analytical Stage */}
        <div className="space-y-5 min-w-0">
          {/* Top 3 KPI Cards: 1 Warm Espresso-Burgundy Highlight + 2 Crisp Ivory Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl p-5 bg-gradient-to-br from-[#350D1B] to-[#56172E] text-white flex flex-col justify-between min-h-[154px] shadow-[0_10px_24px_rgba(46,11,24,0.18)] border border-[#D6B08A]/20">
              <div className="flex items-center gap-2 text-xs font-medium text-white/80">
                <span className="w-2 h-2 rounded-full bg-[#D6B08A]" />
                <span>Live Update</span>
              </div>
              <div className="my-3">
                <p className="text-[11px] text-white/65">Nov 2026 · {displayCurrency} view</p>
                <p className="text-base font-semibold leading-snug mt-1">
                  Collection rate reached{' '}
                  <span className="text-[#E6C5A3] font-bold">{collectionPct}%</span> this cycle
                </p>
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-medium text-white/80">
                <TrendingUp className="w-3.5 h-3.5 text-[#D6B08A]" />
                <span>Pipeline: {money(data.overview.pipelineValue)}</span>
              </div>
            </div>

            <div className="bento-card p-5 flex flex-col justify-between min-h-[154px]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#70555E] dark:text-[#C6A8B2]">
                  Paid Revenue ({displayCurrency})
                </span>
                <span className="w-7 h-7 rounded-xl bg-[#FAF1E4] dark:bg-[#342316] text-[#8C5E30] dark:text-[#EED0AE] flex items-center justify-center">
                  <ArrowUpRight className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl sm:text-[26px] font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums tracking-tight my-2 truncate">
                {moneyFull(data.overview.paidRevenue)}
              </p>
              <div className="inline-flex items-center gap-1.5 text-xs">
                <span className="font-semibold text-[#8C5E30] dark:text-[#D6B08A]">+35%</span>
                <span className="text-[#70555E] dark:text-[#C6A8B2]">collected vs prior cycle</span>
              </div>
            </div>

            <div className="bento-card p-5 flex flex-col justify-between min-h-[154px]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#70555E] dark:text-[#C6A8B2]">
                  Outstanding Balance
                </span>
                <span className="w-7 h-7 rounded-xl bg-[#FAF0F3] dark:bg-[#3A1624] text-[#8F2246] dark:text-[#F4B8CA] flex items-center justify-center">
                  <ArrowDownRight className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl sm:text-[26px] font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums tracking-tight my-2 truncate">
                {moneyFull(data.overview.outstandingRevenue)}
              </p>
              <div className="inline-flex items-center gap-1.5 text-xs">
                <span className="font-semibold text-[#8F2246] dark:text-[#F4B8CA]">
                  {data.overview.overdueTasks} overdue
                </span>
                <span className="text-[#70555E] dark:text-[#C6A8B2]">
                  · {data.overview.pendingTasks} open tasks
                </span>
              </div>
            </div>
          </div>

          {/* Two-Tone Vertical Grouped Bar Chart (StructuraHQ Burgundy + Champagne Sand) */}
          <div className="bento-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
              <div>
                <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Revenue Cashflow ({displayCurrency})
                </h2>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className="text-2xl font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
                    {money(data.overview.paidRevenue + data.overview.outstandingRevenue)}
                  </span>
                  <span className="text-xs font-semibold text-[#8F2246] dark:text-[#D6B08A]">
                    ↗ +{collectionPct}% collected
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs font-medium">
                <span className="inline-flex items-center gap-1.5 text-[#2E0B18] dark:text-[#F8EFF2]">
                  <span className="w-3 h-3 rounded-[4px] bg-[#6F1634]" />
                  Collected
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#70555E] dark:text-[#C6A8B2]">
                  <span className="w-3 h-3 rounded-[4px] bg-[#D6B08A]" />
                  Projected / Due
                </span>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-52 pt-6">
              {monthlySeries.map((bar) => (
                <div key={bar.month} className="flex flex-col items-center h-full justify-end gap-2">
                  <div className="w-full max-w-[54px] flex items-end justify-center gap-1.5 h-40">
                    <div
                      className="w-1/2 rounded-t-lg bg-[#6F1634] dark:bg-[#A5264F] transition-all hover:opacity-90"
                      style={{ height: `${bar.collected}%` }}
                      title={`Collected index: ${bar.collected}%`}
                    />
                    <div
                      className="w-1/2 rounded-t-lg bg-[#D6B08A] dark:bg-[#C69C72] transition-all hover:opacity-90"
                      style={{ height: `${bar.outstanding}%` }}
                      title={`Projected index: ${bar.outstanding}%`}
                    />
                  </div>
                  <span className="text-xs font-medium text-[#70555E] dark:text-[#C6A8B2]">
                    {bar.month}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Horizontal Brand Bars — Delivery & Workload Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bento-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Delivery Report
                </h2>
                <span className="text-xs font-medium text-[#8C5E30] dark:text-[#D6B08A]">
                  {deliveryPct}% completed
                </span>
              </div>
              <div className="space-y-4">
                {Object.entries(data.projectsByStatus).map(([k, v]) => {
                  const pct = Math.max(14, Math.round((v / maxProjectStatus) * 100));
                  return (
                    <div key={k} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="capitalize font-medium text-[#5C3B45] dark:text-[#E5D3D9]">
                          {k.replace('_', ' ')}
                        </span>
                        <span className="font-semibold text-[#8C5E30] dark:text-[#D6B08A] tabular-nums">
                          ({v})
                        </span>
                      </div>
                      <div className="h-3.5 rounded-lg bg-[#F5F6F8] dark:bg-[#2E131E] overflow-hidden">
                        <div
                          className="h-full rounded-lg bg-[#C99C71] dark:bg-[#D6B08A] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bento-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                  Team Workload
                </h2>
                <span className="text-xs text-[#70555E] dark:text-[#C6A8B2]">
                  {data.teamWorkload.length} members
                </span>
              </div>
              <div className="space-y-4">
                {data.teamWorkload.map((m, idx) => {
                  const pct = m.totalTasks > 0 ? Math.round((m.completedTasks / m.totalTasks) * 100) : 0;
                  const fill =
                    idx % 3 === 0
                      ? 'bg-[#6F1634]'
                      : idx % 3 === 1
                        ? 'bg-[#C99C71]'
                        : 'bg-[#9E4A65]';
                  return (
                    <div key={m.userId} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#2E0B18] dark:text-[#F8EFF2] truncate">
                          {m.name}
                        </span>
                        <span className="font-medium text-[#70555E] dark:text-[#C6A8B2] tabular-nums shrink-0 ml-2">
                          {m.completedTasks}/{m.totalTasks} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#F5F6F8] dark:bg-[#2E131E] overflow-hidden">
                        <div className={`h-full rounded-full ${fill}`} style={{ width: `${Math.max(8, pct)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Performance Donut Rail */}
        <aside className="space-y-5 min-w-0">
          <div className="bento-card p-5 sm:p-6 flex flex-col items-center text-center">
            <h2 className="text-base font-semibold text-[#2E0B18] dark:text-[#F8EFF2] self-start">
              Total Collection Performance
            </h2>

            {/* Multi-Segment Brand Donut with Floating Warm-Ivory Percentage Pills */}
            <div className="relative my-6 w-48 h-48 flex items-center justify-center">
              <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
                <circle
                  cx="66"
                  cy="66"
                  r={donutRadius}
                  fill="none"
                  stroke="#EFE6DC"
                  strokeWidth="18"
                  className="dark:stroke-[#321420]"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={donutRadius}
                  fill="none"
                  stroke="#7A1D3D"
                  strokeWidth="18"
                  strokeDasharray={`${segCollected} ${donutCirc}`}
                  strokeDashoffset="0"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={donutRadius}
                  fill="none"
                  stroke="#D6B08A"
                  strokeWidth="18"
                  strokeDasharray={`${segInvoiced} ${donutCirc}`}
                  strokeDashoffset={-segCollected}
                />
                <circle
                  cx="66"
                  cy="66"
                  r={donutRadius}
                  fill="none"
                  stroke="#C99AA9"
                  strokeWidth="18"
                  strokeDasharray={`${segPending} ${donutCirc}`}
                  strokeDashoffset={-(segCollected + segInvoiced)}
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[11px] font-medium text-[#70555E] dark:text-[#C6A8B2]">
                  Total Billed
                </span>
                <span className="text-xl font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums mt-0.5">
                  {money(data.overview.paidRevenue + data.overview.outstandingRevenue)}
                </span>
              </div>

              <span className="absolute -top-1 left-2 px-2.5 py-1 rounded-full bg-[#FFFFFF] dark:bg-[#321420] border border-[#E8E8EE] dark:border-[#4C2032] text-[11px] font-semibold text-[#2E0B18] dark:text-[#F8EFF2] shadow-[0_4px_12px_rgba(46,11,24,0.08)] tabular-nums">
                {Math.max(10, Math.round((segPending / donutCirc) * 100))}%
              </span>
              <span className="absolute top-3 right-0 px-2.5 py-1 rounded-full bg-[#FFFFFF] dark:bg-[#321420] border border-[#E8E8EE] dark:border-[#4C2032] text-[11px] font-semibold text-[#2E0B18] dark:text-[#F8EFF2] shadow-[0_4px_12px_rgba(46,11,24,0.08)] tabular-nums">
                {Math.max(15, Math.round((segInvoiced / donutCirc) * 100))}%
              </span>
              <span className="absolute bottom-1 left-5 px-2.5 py-1 rounded-full bg-[#FFFFFF] dark:bg-[#321420] border border-[#E8E8EE] dark:border-[#4C2032] text-[11px] font-semibold text-[#2E0B18] dark:text-[#F8EFF2] shadow-[0_4px_12px_rgba(46,11,24,0.08)] tabular-nums">
                {collectionPct}%
              </span>
            </div>

            <p className="text-xs text-[#70555E] dark:text-[#C6A8B2] max-w-[230px]">
              {data.overview.activeClients} of {data.overview.totalClients} active retainers contributing to current collections.
            </p>

            <div className="w-full grid grid-cols-3 gap-2 mt-5 pt-4 border-t border-[#EFEFF3] dark:border-[#3A1826] text-[11px]">
              <div className="flex items-center justify-center gap-1.5 text-[#5C3B45] dark:text-[#E5D3D9]">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-[#7A1D3D]" />
                <span>Collected</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 text-[#5C3B45] dark:text-[#E5D3D9]">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-[#D6B08A]" />
                <span>Invoiced</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 text-[#5C3B45] dark:text-[#E5D3D9]">
                <span className="w-2.5 h-2.5 rounded-[3px] bg-[#C99AA9]" />
                <span>Pending</span>
              </div>
            </div>
          </div>

          <div className="bento-card p-5 space-y-3.5">
            <h3 className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
              Tasks by Priority
            </h3>
            <div className="space-y-2.5">
              {Object.entries(data.tasksByPriority).map(([k, v]) => (
                <div key={k} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="capitalize text-[#70555E] dark:text-[#C6A8B2]">{k}</span>
                    <span className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2] tabular-nums">
                      {v}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F5F6F8] dark:bg-[#2E131E] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#B58453]"
                      style={{ width: `${Math.max(10, Math.round((v / maxTaskPriority) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Warm Champagne-Cream Export Card */}
          <div className="rounded-2xl p-5 bg-gradient-to-br from-[#FAF2E6] via-[#F6EBDC] to-[#EFE1CE] dark:from-[#2C1814] dark:to-[#241016] border border-[#E7D6C2] dark:border-[#492822] space-y-3">
            <div className="w-9 h-9 rounded-xl bg-[#FFFFFF] dark:bg-[#3A201A] text-[#8C5E30] dark:text-[#D6B08A] flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#2E0B18] dark:text-[#F8EFF2] inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#8F2246] dark:text-[#D6B08A]" />
                <span>Export Executive Ledger</span>
              </p>
              <p className="text-xs text-[#6E4F45] dark:text-[#C9B0A4] mt-1">
                Download audit-ready invoice and project tables in CSV format.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void downloadCsv('invoices')}
              className="w-full py-2.5 px-4 rounded-xl btn-ink text-xs font-semibold transition-colors"
            >
              Export CSV Report
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
