import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Lock, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { ChargedInNairaNote, useCurrency } from '../../context/CurrencyContext';
import type { PricingPlan } from '../../types/database';
import { NombaCheckoutModal, type NombaCheckoutTarget } from '../app/NombaCheckoutModal';

export function PlanUpgradeGate({
  featureTitle,
  featureSummary,
  requiredPlanName = 'Growth',
  highlights = [],
  onUpgraded,
}: {
  featureTitle: string;
  featureSummary: string;
  requiredPlanName?: 'Growth' | 'Scale';
  highlights?: string[];
  onUpgraded?: () => void;
}) {
  const { session } = useAuth();
  const wsId = session?.activeWorkspace.id;

  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const { formatPrice } = useCurrency();
  const [checkoutTarget, setCheckoutTarget] = useState<NombaCheckoutTarget | null>(null);

  useEffect(() => {
    if (!wsId) return;
    apiRequest<{ plans: PricingPlan[] }>('/api/billing', {}, wsId)
      .then((res) => setPlans(res.plans.filter((p) => p.isActive)))
      .catch(() => setPlans([]));
  }, [wsId]);

  const targetPlan =
    plans.find((p) => p.name.toLowerCase() === requiredPlanName.toLowerCase()) ||
    plans.find((p) => (requiredPlanName === 'Scale' ? p.id === 'plan_enterprise' : p.id === 'plan_operations')) ||
    plans[plans.length - 1];

  const amount = targetPlan
    ? cycle === 'annual'
      ? targetPlan.annualPrice * 12
      : targetPlan.monthlyPrice
    : requiredPlanName === 'Scale'
    ? 60000
    : 11000;

  return (
    <div className="max-w-2xl mx-auto py-8 sm:py-12">
      <div className="section-lavender p-7 sm:p-10 space-y-6 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FFFFFF] dark:bg-[#2E1E4E] border border-[#D9CCF5] dark:border-[#4F3780] flex items-center justify-center text-[#6D28D9] dark:text-[#D7C4FA]">
          <Lock className="w-6 h-6" />
        </div>

        <div className="space-y-2 max-w-md mx-auto">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#6D28D9] dark:text-[#D7C4FA]">
            {requiredPlanName} Plan Feature
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#2E0B18] dark:text-[#F8EFF2]">
            Unlock {featureTitle}
          </h2>
          <p className="text-sm text-[#6C525B] dark:text-[#C6A8B2]">{featureSummary}</p>
        </div>

        {highlights.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-2.5 text-left max-w-lg mx-auto">
            {highlights.map((h) => (
              <div
                key={h}
                className="px-3.5 py-2.5 rounded-xl bg-[#FFFFFF]/90 dark:bg-[#231438] border border-[#E4DCF7] dark:border-[#3D2A63] flex items-center gap-2 text-xs font-medium"
              >
                <Check className="w-3.5 h-3.5 text-[#15803D] dark:text-[#92E3B5] shrink-0" />
                <span>{h}</span>
              </div>
            ))}
          </div>
        )}

        {/* Billing Cycle Toggle + Price */}
        <div className="pt-2 flex flex-col items-center gap-4">
          <div className="inline-flex items-center p-1 rounded-full bg-[#FFFFFF] dark:bg-[#231438] border border-[#DFD5F6] dark:border-[#3D2A63]">
            {(['monthly', 'annual'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCycle(c)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors ${
                  cycle === c
                    ? 'nav-pill-active'
                    : 'text-[#6C525B] dark:text-[#C6A8B2]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="text-center">
            <p className="text-2xl font-bold tabular-nums text-[#2E0B18] dark:text-[#F8EFF2]">
              {formatPrice(amount)}
              <span className="text-xs font-medium text-[#6C525B] dark:text-[#C6A8B2]">
                /{cycle === 'annual' ? 'year' : 'month'}
              </span>
            </p>
            <p className="text-xs text-[#6C525B] dark:text-[#C6A8B2] mt-0.5">
              Current plan: {session?.activePlan?.name || 'Standard'}
            </p>
            <ChargedInNairaNote amount={amount} className="mt-1" />
          </div>

          <button
            type="button"
            disabled={!targetPlan}
            onClick={() => {
              if (!targetPlan) return;
              setCheckoutTarget({
                purpose: 'subscription_upgrade',
                title: `Upgrade to ${targetPlan.name}`,
                subtitle: `${cycle === 'annual' ? 'Annual' : 'Monthly'} subscription`,
                amount,
                planId: targetPlan.id,
                billingCycle: cycle,
              });
            }}
            className="px-6 py-3 text-sm font-semibold btn-burgundy rounded-full inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            <span>Upgrade to {targetPlan?.name || requiredPlanName} </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <NombaCheckoutModal
        open={Boolean(checkoutTarget)}
        target={checkoutTarget}
        onClose={() => setCheckoutTarget(null)}
        onSuccess={() => {
          setCheckoutTarget(null);
          onUpgraded?.();
        }}
      />
    </div>
  );
}
