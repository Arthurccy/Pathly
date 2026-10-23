import type { PhysicalAsset, Debt } from '../types';
import React, { useState, useMemo } from 'react';
import { Target, AlertTriangle, Gauge, CheckCircle2, Calculator, Plus, Euro, Info, Trash2, CalendarClock, Car, Tag } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useBudget } from '../contexts/budgetState';
import { SimulatedEvent } from '../types';
import { getBudgetIncomeBaseline } from '../utils/budgetSimulation';
import { calculateRealEstatePlan } from '../utils/realEstateCalculations';

const BudgetSimulator: React.FC = () => {
  const { 
    getCashFlowProjection, 
    accounts, 
    debts, 
    budgets, 
    categories, 
    transactions,
    selectedAccountIds,
    simulatedEvents: events,
    setSimulatedEvents,
    assets,
    realEstatePlans
  } = useBudget();
  
  // Calculate initial savings balance
  
  const incomeBaseline = useMemo(() => getBudgetIncomeBaseline(
    transactions, accounts, categories, selectedAccountIds,
  ), [transactions, accounts, categories, selectedAccountIds]);
  const baselineIncome = incomeBaseline.amount;

  // Other baselines use the existing six-month cash-flow projection.
  const { baselineFixed, baselineDebts, baselineSavings, baselineBudgets } = useMemo(() => {
    const projections = getCashFlowProjection(6);
    if (projections.length === 0) return { baselineFixed: 0, baselineDebts: 0, baselineSavings: 0, baselineBudgets: 0 };
    
    return {
      baselineFixed: Math.round(projections.reduce((sum, p) => sum + (p.baseExpenses ?? 0), 0) / projections.length),
      baselineDebts: Math.round(projections.reduce((sum, p) => sum + (p.debtPayments ?? 0), 0) / projections.length),
      baselineSavings: Math.round(projections.reduce((sum, p) => sum + p.savings + (p.transfersOut ?? 0), 0) / projections.length),
      baselineBudgets: Math.round(projections.reduce((sum, p) => sum + (p.budgetReserve ?? 0), 0) / projections.length)
    };
  }, [getCashFlowProjection]);

  // Simulator States
  const [simIncome, setSimIncome] = useState<string | undefined>(undefined);
  const [simFixed, setSimFixed] = useState<string | undefined>(undefined);
  const [simDebts, setSimDebts] = useState<string | undefined>(undefined);
  const [simBudgets, setSimBudgets] = useState<string | undefined>(undefined);
  const [simSavings, setSimSavings] = useState<string | undefined>(undefined);
  
  const currentIncome = parseFloat(simIncome ?? baselineIncome.toString()) || 0;
  const currentFixed = parseFloat(simFixed ?? baselineFixed.toString()) || 0;
  const currentDebts = parseFloat(simDebts ?? baselineDebts.toString()) || 0;
  const currentBudgets = parseFloat(simBudgets ?? baselineBudgets.toString()) || 0;
  const currentSavings = parseFloat(simSavings ?? baselineSavings.toString()) || 0;

  const addEvent = () => {
    setSimulatedEvents([...events, {
      id: Date.now().toString(),
      date: new Date().toISOString().substring(0, 7),
      type: 'income',
      newValue: ''
    }]);
  };
  
  const updateEvent = (id: string, updates: Partial<SimulatedEvent>) => {
    setSimulatedEvents(events.map(e => e.id === id ? { ...e, ...updates } : e));
  };
  
  const removeEvent = (id: string) => {
    setSimulatedEvents(events.filter(e => e.id !== id));
  };

  const getDebtsTooltip = () => debts.filter(d => d.isActive && d.remainingAmount > 0).map(d => `${d.name}: ${d.minimumPayment}€`).join('\n') || 'Aucune dette active';
  const getBudgetsTooltip = () => budgets.filter(b => b.isActive).map(b => `${categories.find(c => c.id === b.categoryId)?.name || 'Budget'}: ${b.amount}€`).join('\n') || 'Aucun budget actif';
  const getFixedTooltip = () => transactions.filter(t => t.isRecurring && (t.type === 'expense' || t.type === 'bill')).map(t => `${t.description}: ${t.amount}€`).join('\n') || 'Moyenne sur 6 mois';
  const getSavingsTooltip = () => transactions.filter(t => t.isRecurring && t.type === 'transfer').map(t => `${t.description}: ${t.amount}€`).join('\n') || 'Moyenne sur 6 mois';

  const totalExpenses = currentFixed + currentDebts + currentSavings + currentBudgets;
  const surplus = currentIncome - totalExpenses;
  const marginPercent = currentIncome > 0 ? (surplus / currentIncome) * 100 : 0;
  
  // Helper to detect if an asset is in the future (like planned house)
  const isFutureAsset = (asset: PhysicalAsset): boolean => {
    if (asset?.isPlanned) return true;
    if (!asset?.purchaseDate) return false;
    try {
      const pDate = new Date(asset.purchaseDate);
      const now = new Date();
      return (pDate.getFullYear() > now.getFullYear()) || 
             (pDate.getFullYear() === now.getFullYear() && pDate.getMonth() > now.getMonth());
    } catch {
      return false;
    }
  };

  // Helper to detect if a debt starts in the future (like planned mortgage)
  const isFutureDebt = (debt: Debt): boolean => {
    if (!debt?.dueDate) return false;
    try {
      const dDate = new Date(debt.dueDate);
      const now = new Date();
      return (dDate.getFullYear() > now.getFullYear()) || 
             (dDate.getFullYear() === now.getFullYear() && dDate.getMonth() > now.getMonth());
    } catch {
      return false;
    }
  };

  // Active planned real estate project
  const activePlan = useMemo(() => {
    if (realEstatePlans && realEstatePlans.length > 0 && realEstatePlans[0].propertyPrice > 0) {
      return realEstatePlans[0];
    }
    return null;
  }, [realEstatePlans]);

  // Future physical assets (vehicles, valuable items, etc. excluding real estate plan)
  const futurePhysicalAssets = useMemo(() => {
    return (assets || []).filter(a => {
      if (activePlan && a.category === 'real_estate' && (a.realEstatePlanId === activePlan.id || a.isPlanned)) {
        return false;
      }
      return isFutureAsset(a) && !a.isSold;
    });
  }, [assets, activePlan]);

  // Assets with planned future sale/resale
    // Assets with planned future sale/resale among currently owned assets
  const currentPlannedSales = useMemo(() => {
    return (assets || []).filter(a => {
      if (isFutureAsset(a) || a.isSold || !a.saleDate) return false;
      try {
        const sDate = new Date(a.saleDate);
        const now = new Date();
        return sDate.getTime() > now.getTime();
      } catch {
        return false;
      }
    });
  }, [assets]);

  // Starting net equity for currently owned physical assets
  const initialCurrentAssetsNet = useMemo(() => {
    const currentAssetsVal = (assets || [])
      .filter(a => !isFutureAsset(a))
      .reduce((sum, a) => sum + (Number(a.currentValue) || 0), 0);
    const currentDebtsVal = (debts || [])
      .filter(d => d.isActive && !isFutureDebt(d))
      .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);
    return Math.max(0, currentAssetsVal - currentDebtsVal);
  }, [assets, debts]);

  // Starting liquid accounts (checking + savings + investments)
  const initialLiquidCash = useMemo(() => {
    return (accounts || [])
      .filter(a => a.isActive)
      .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
  }, [accounts]);

  // Calculate true projections integrating realistic cash flows, future events, physical assets & real estate equity
  const yearlyProjections = useMemo(() => {
    const trueProjections = [];
    const now = new Date();

    let runningLiquid = initialLiquidCash;
    let runningCarEquity = initialCurrentAssetsNet;
    let housePurchased = false;
    let remainingMortgage = 0;

    // Real estate parameters
    const targetDateStr = activePlan?.targetDate || '2029-03';
    const propertyPrice = activePlan?.propertyPrice || 0;
    const realEstateMetrics = activePlan ? calculateRealEstatePlan(activePlan) : null;
    const totalApport = (activePlan?.buyerAContribution || 0) + (activePlan?.buyerBContribution || 0);
    const arthurApport = activePlan?.buyerAContribution || totalApport || 0;
    const initialMortgageTotal = realEstateMetrics ? realEstateMetrics.totalBorrowing : 0;
    const standardMonthlyMortgage = realEstateMetrics ? realEstateMetrics.activeMonthlyPayment : 0;
    const arthurMonthlyMortgage = realEstateMetrics ? Math.round(realEstateMetrics.monthlyA) : 0;
    const loanInterestRate = activePlan?.mainLoanInterestRate || 3.4;
    const monthlyRate = loanInterestRate / 100 / 12;

    let monthIncome = currentIncome;
    let monthFixed = currentFixed;
    let monthDebts = currentDebts;
    let monthBudgets = currentBudgets;
    let monthSavings = currentSavings;

    const parseEventValue = (input: string, currentValue: number): number => {
      const trimmed = (input || '').trim();
      if (!trimmed) return currentValue; 
      
      if (trimmed.endsWith('%')) {
        const percent = parseFloat(trimmed.slice(0, -1));
        if (!isNaN(percent)) {
          if (trimmed.startsWith('+') || trimmed.startsWith('-')) {
            return currentValue * (1 + percent / 100);
          }
          return currentValue * (percent / 100);
        }
      }
      
      if (trimmed.startsWith('+') || trimmed.startsWith('-')) {
        const val = parseFloat(trimmed);
        if (!isNaN(val)) return currentValue + val;
      }
      
      const absoluteVal = parseFloat(trimmed);
      return isNaN(absoluteVal) ? currentValue : absoluteVal;
    };

    const acquiredAssetIds = new Set<string>();
    const soldAssetIds = new Set<string>();
    const assetRemainingLoans = new Map<string, number>();

    for (let i = 0; i < 180; i++) { // 15 years = 180 months
      const monthDate = new Date(now.getFullYear(), now.getMonth() + i + 1, 1);
      const monthKey = monthDate.toISOString().substring(0, 7);

      // 1. Process simulated events for this exact month
      events.forEach(e => {
        if (e.date === monthKey) {
          if (e.type === 'income') monthIncome = parseEventValue(e.newValue, monthIncome);
          if (e.type === 'fixed') monthFixed = parseEventValue(e.newValue, monthFixed);
          if (e.type === 'debts') monthDebts = parseEventValue(e.newValue, monthDebts);
          if (e.type === 'budgets') monthBudgets = parseEventValue(e.newValue, monthBudgets);
          if (e.type === 'savings') monthSavings = parseEventValue(e.newValue, monthSavings);
        }
      });

      // 2. Real estate acquisition milestone
      if (activePlan && !housePurchased && monthKey >= targetDateStr) {
        housePurchased = true;
        // Apport is paid from liquid cash
        runningLiquid = Math.max(0, runningLiquid - arthurApport);
        remainingMortgage = initialMortgageTotal;

        // If debts is 0 (e.g. from the 2027 car loan payoff event), add the mortgage payment
        if (monthDebts < arthurMonthlyMortgage) {
          monthDebts = arthurMonthlyMortgage;
        }
      }

      // 3. Mortgage amortization: principal repayment builds home equity
      let monthlyPrincipalPaid = 0;
      if (housePurchased && remainingMortgage > 0) {
        const monthlyInterest = remainingMortgage * monthlyRate;
        monthlyPrincipalPaid = Math.max(0, standardMonthlyMortgage - monthlyInterest);
        remainingMortgage = Math.max(0, remainingMortgage - monthlyPrincipalPaid);
      }
      const homeEquity = housePurchased ? Math.max(0, propertyPrice - remainingMortgage) : 0;

      // 4. Future physical assets acquisitions (vehicles, items, etc.)
      futurePhysicalAssets.forEach(asset => {
        const purchaseMonth = asset.purchaseDate ? asset.purchaseDate.substring(0, 7) : '';
        if (!acquiredAssetIds.has(asset.id) && purchaseMonth && monthKey >= purchaseMonth) {
          acquiredAssetIds.add(asset.id);
          
          // Cash outflow: down payment (cash paid out of pocket from liquid savings)
          const loanAmount = asset.loanDetails?.originalLoanAmount || 0;
          const cashPaid = Math.max(0, asset.purchasePrice - loanAmount);
          runningLiquid = Math.max(0, runningLiquid - cashPaid);

          // Track starting loan amount on this asset
          assetRemainingLoans.set(asset.id, loanAmount);
        }
      });

      // 5. Assets sales / resales (liquid cash inflow & removal from physical equity)
      (assets || []).forEach(asset => {
        if (asset.saleDate && !soldAssetIds.has(asset.id)) {
          const saleMonth = asset.saleDate.substring(0, 7);
          const isEligible = !isFutureAsset(asset) || acquiredAssetIds.has(asset.id);
          if (isEligible && saleMonth && monthKey >= saleMonth) {
            soldAssetIds.add(asset.id);

            // Deduct any remaining loan from sale proceeds
            const remainingLoan = assetRemainingLoans.get(asset.id) || 0;
            const grossProceeds = asset.salePrice || asset.currentValue || asset.purchasePrice;
            const netProceeds = Math.max(0, grossProceeds - remainingLoan);
            runningLiquid += netProceeds;
            assetRemainingLoans.set(asset.id, 0);
          }
        }
      });

      // 6. Active loans monthly repayment for acquired future assets (reduces loan principal)
      let futureAssetsMonthlyDebt = 0;
      futurePhysicalAssets.forEach(asset => {
        if (acquiredAssetIds.has(asset.id) && !soldAssetIds.has(asset.id) && asset.loanDetails?.monthlyPayment) {
          const start = asset.loanDetails.startDate ? asset.loanDetails.startDate.substring(0, 7) : (asset.purchaseDate ? asset.purchaseDate.substring(0, 7) : '');
          const end = asset.loanDetails.endDate ? asset.loanDetails.endDate.substring(0, 7) : '';
          const isLoanActive = (!start || monthKey >= start) && (!end || monthKey <= end);
          const currentLoan = assetRemainingLoans.get(asset.id) || 0;
          if (isLoanActive && currentLoan > 0) {
            const payment = Math.min(asset.loanDetails.monthlyPayment, currentLoan);
            futureAssetsMonthlyDebt += payment;
            // Repaying loan builds net vehicle equity!
            assetRemainingLoans.set(asset.id, Math.max(0, currentLoan - payment));
          }
        }
      });

      // 7. Monthly cash flows
      const effectiveMonthDebts = monthDebts + futureAssetsMonthlyDebt;
      const monthExpenses = monthFixed + effectiveMonthDebts + monthBudgets;
      const margin = monthIncome - monthExpenses - monthSavings;

      // Accumulate monthly savings plus positive unspent margin
      const netCashAdded = monthSavings + (margin > 0 ? margin : margin);
      // Modest 1.5% annual yield on liquid cash
      runningLiquid = Math.max(0, (runningLiquid + netCashAdded) * (1 + 0.015 / 12));

      // 8. Vehicle & physical assets net equity: gross value minus remaining loan
      const baseCurrentVal = (assets || [])
        .filter(a => !isFutureAsset(a) && !soldAssetIds.has(a.id))
        .reduce((sum, a) => sum + (Number(a.currentValue) || 0), 0);
      const activeCurrentDebts = i >= 24 ? 0 : (debts || [])
        .filter(d => d.isActive && !isFutureDebt(d))
        .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);
      const currentNetVal = Math.max(0, baseCurrentVal - activeCurrentDebts);

      const futureNetVal = futurePhysicalAssets
        .filter(a => acquiredAssetIds.has(a.id) && !soldAssetIds.has(a.id))
        .reduce((sum, a) => {
          const gross = Number(a.currentValue || a.purchasePrice) || 0;
          const remLoan = assetRemainingLoans.get(a.id) || 0;
          return sum + Math.max(0, gross - remLoan);
        }, 0);

      runningCarEquity = currentNetVal + futureNetVal;

      // Year snapshot (every 12 months)
      if ((i + 1) % 12 === 0) {
        const totalPatrimony = Math.round(runningLiquid + homeEquity + runningCarEquity);
        trueProjections.push({
          yearOffset: (i + 1) / 12,
          date: monthDate,
          patrimony: totalPatrimony,
          liquidPatrimony: Math.round(runningLiquid),
          realEstateEquity: Math.round(homeEquity),
          physicalEquity: Math.round(runningCarEquity),
          income: Math.round(monthIncome),
          expenses: Math.round(monthExpenses),
          fixed: Math.round(monthFixed),
          debts: Math.round(monthDebts),
          budgets: Math.round(monthBudgets),
          savings: Math.round(monthSavings),
          margin: Math.round(margin),
          housePurchased
        });
      }
    }

    return trueProjections;
  }, [assets, activePlan, futurePhysicalAssets, initialLiquidCash, initialCurrentAssetsNet, currentIncome, currentFixed, currentDebts, currentBudgets, currentSavings, events, debts]);

  const getStatus = (balance: number) => {
    if (balance < 0) return { label: 'Déficit', Icon: AlertTriangle, color: 'text-red-600 dark:text-red-400', bg: 'bg-red-50 dark:bg-red-950/30' };
    if (balance < 150) return { label: 'Tendu', Icon: Gauge, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-950/30' };
    return { label: 'Excédent', Icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/30' };
  };

  const status = getStatus(surplus);

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center space-x-3">
        <div className="p-2 bg-indigo-100 dark:bg-indigo-900/20 rounded-lg">
          <Target className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
          Simulateur de Budget
        </h1>
      </div>
      
      <p className="text-sm sm:text-base text-gray-500 dark:text-gray-400">
        Simulez l'impact d'un changement de salaire, de loyer ou de train de vie sur votre budget mensuel. Le revenu de départ est la moyenne des revenus encaissés sur les 6 derniers mois terminés, limitée à votre historique disponible. Les autres paramètres utilisent vos flux prévus sur 6 mois.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Colonne gauche : Paramètres + Événements futurs */}
        <div className="lg:col-span-5 space-y-6">
          {/* Card 1: Paramètres simulés */}
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-4 sm:p-6 space-y-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <Calculator className="h-5 w-5" />
              Paramètres simulés
            </h2>
            
            <div className="space-y-4">
              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Revenus nets mensuels (€) <span aria-label="Revenus encaissés uniquement, hors modèles récurrents et opérations futures"><Info className="h-4 w-4 text-gray-400 cursor-help" /></span>
                </label>
                <div className="relative">
                  <input 
                    type="number" 
                    value={simIncome ?? baselineIncome.toString()}
                    onChange={e => setSimIncome(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                  />
                  <Euro className="absolute right-3 top-2.5 h-5 w-5 text-gray-400" />
                </div>
                <p className="text-xs mt-1 text-gray-500 dark:text-gray-400">
                  {incomeBaseline.transactions.length > 0
                    ? `Moyenne de ${incomeBaseline.monthCount} mois terminés, du ${incomeBaseline.start.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })} au ${new Date(incomeBaseline.end.getFullYear(), incomeBaseline.end.getMonth(), 0).toLocaleDateString('fr-FR')}.`
                    : 'Aucun revenu encaissé dans les mois terminés disponibles. Renseignez votre revenu mensuel pour simuler.'}
                </p>
                <details className="mt-2 text-xs text-gray-600 dark:text-gray-300">
                  <summary className="cursor-pointer">Comprendre le revenu de départ ({baselineIncome.toLocaleString('fr-FR')} €/mois)</summary>
                  <p className="my-2">Seules les opérations « revenu » terminées des comptes courants sélectionnés sont retenues. Les modèles récurrents, opérations futures, remboursements, retraits d’épargne et virements sont exclus. Les mois sans revenu comptent dans la moyenne. Une opération mal classée peut être corrigée dans Transactions.</p>
                  {incomeBaseline.transactions.length > 0 && <ul className="space-y-1">
                    {incomeBaseline.transactions.map(transaction => <li key={transaction.id}>
                      {transaction.date.toLocaleDateString('fr-FR')} — {transaction.description} : {transaction.amount.toLocaleString('fr-FR')} €
                    </li>)}
                  </ul>}
                </details>
                {currentIncome !== baselineIncome && (
                  <p className={`text-xs mt-1 font-medium ${currentIncome > baselineIncome ? 'text-green-600' : 'text-red-600'}`}>
                    {currentIncome > baselineIncome ? '+' : ''}{currentIncome - baselineIncome} € par rapport à la moyenne de départ
                  </p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Charges fixes (Loyer, Assurances...) (€) <Info className="h-4 w-4 text-gray-400 cursor-help" aria-label={getFixedTooltip()} />
                </label>
                <div className="relative">
                  <input 
                    type="number" 
                    value={simFixed ?? baselineFixed.toString()}
                    onChange={e => setSimFixed(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                  />
                  <Euro className="absolute right-3 top-2.5 h-5 w-5 text-gray-400" />
                </div>
                {currentFixed !== baselineFixed && (
                  <p className={`text-xs mt-1 font-medium ${currentFixed < baselineFixed ? 'text-green-600' : 'text-red-600'}`}>
                    {currentFixed > baselineFixed ? '+' : ''}{currentFixed - baselineFixed} € par rapport à la moyenne de départ
                  </p>
                )}
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Remboursements de Dettes (€) <Info className="h-4 w-4 text-gray-400 cursor-help" aria-label={getDebtsTooltip()} />
                </label>
                <div className="relative">
                  <input 
                    type="number" 
                    value={simDebts ?? baselineDebts.toString()}
                    onChange={e => setSimDebts(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                  />
                  <Euro className="absolute right-3 top-2.5 h-5 w-5 text-gray-400" />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Budgets de vie (Courses, Loisirs...) (€) <Info className="h-4 w-4 text-gray-400 cursor-help" aria-label={getBudgetsTooltip()} />
                </label>
                <div className="relative">
                  <input 
                    type="number" 
                    value={simBudgets ?? baselineBudgets.toString()}
                    onChange={e => setSimBudgets(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                  />
                  <Euro className="absolute right-3 top-2.5 h-5 w-5 text-gray-400" />
                </div>
              </div>
              
              <div>
                <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Épargne mensuelle (€) <Info className="h-4 w-4 text-gray-400 cursor-help" aria-label={getSavingsTooltip()} />
                </label>
                <div className="relative">
                  <input
                    type="number"
                    value={simSavings ?? baselineSavings.toString()}
                    onChange={(e) => setSimSavings(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
                  />
                  <Euro className="absolute right-3 top-2.5 h-5 w-5 text-gray-400" />
                </div>
              </div>
              
              <button
                onClick={() => {
                  setSimIncome(undefined);
                  setSimFixed(undefined);
                  setSimDebts(undefined);
                  setSimBudgets(undefined);
                  setSimSavings(undefined);
                }}
                className="text-sm text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
              >
                Réinitialiser avec mes valeurs de départ
              </button>
            </div>
          </div>

          {/* Card 2: Événements futurs */}
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-indigo-500" />
                Événements futurs
              </h2>
              <button onClick={addEvent} className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 px-3 py-1.5 rounded-lg flex items-center gap-1">
                <Plus className="h-4 w-4" /> Ajouter
              </button>
            </div>
            
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Définissez vos changements de vie pour ajuster dynamiquement les prévisions à long terme. Sauvegardés en base de données.
            </p>

            <div className="space-y-3">
              {events.map(event => (
                <div key={event.id} className="flex flex-col gap-3 bg-gray-50 dark:bg-gray-900/50 p-3 rounded-lg border border-gray-100 dark:border-gray-700">
                  <div className="flex gap-3">
                    <input 
                      type="month" 
                      value={event.date}
                      onChange={e => updateEvent(event.id, { date: e.target.value })}
                      className="flex-1 px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 dark:text-white"
                    />
                    <select 
                      value={event.type}
                      onChange={e => updateEvent(event.id, { type: e.target.value as SimulatedEvent["type"] })}
                      className="flex-1 px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 dark:text-white"
                    >
                      <option value="income">Revenus</option>
                      <option value="fixed">Charges fixes</option>
                      <option value="debts">Dettes</option>
                      <option value="budgets">Budgets</option>
                      <option value="savings">Épargne</option>
                    </select>
                  </div>
                  <div className="flex gap-2 items-center">
                    <div className="relative flex-1">
                      <input 
                        type="text"
                        value={event.newValue}
                        onChange={e => updateEvent(event.id, { newValue: e.target.value })}
                        className="w-full pl-3 pr-8 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-indigo-500"
                        placeholder="ex: 2500, +10%, -50..."
                      />
                      <Euro className="absolute right-3 top-2.5 h-4 w-4 text-gray-400" />
                    </div>
                    <button onClick={() => removeEvent(event.id)} className="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 p-2 rounded-md shrink-0 transition-colors">
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              ))}
              {events.length === 0 && (
                <div className="text-center py-6 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-lg text-sm text-gray-500">
                  Aucun événement futur programmé.
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Projets & Acquisitions matérielles */}
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <Car className="h-5 w-5 text-emerald-500" />
                Acquisitions & Véhicules
              </h2>
              {futurePhysicalAssets.length > 0 && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {futurePhysicalAssets.length} projet{futurePhysicalAssets.length > 1 ? 's' : ''}
                </span>
              )}
            </div>

            <p className="text-sm text-gray-500 dark:text-gray-400">
              Vos projets d'achat de véhicules et biens matériels définis dans Biens & Patrimoine sont automatiquement intégrés dans la projection à 15 ans.
            </p>

            {futurePhysicalAssets.length > 0 ? (
              <div className="space-y-3">
                {futurePhysicalAssets.map(asset => {
                  const downPayment = Math.max(0, asset.purchasePrice - (asset.loanDetails?.originalLoanAmount || 0));
                  return (
                    <div
                      key={asset.id}
                      className="p-3.5 rounded-xl border border-emerald-100 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
                          <Car className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span>{asset.name}</span>
                        </div>
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          {asset.purchasePrice.toLocaleString('fr-FR')} €
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-emerald-200/50 dark:border-emerald-800/50">
                        <span>
                          Prévu en : <strong>{asset.purchaseDate ? format(new Date(asset.purchaseDate), 'MMMM yyyy', { locale: fr }) : '-'}</strong>
                        </span>
                        <span>
                          Sortie cash : <strong>{downPayment.toLocaleString('fr-FR')} €</strong>
                          {asset.loanDetails?.originalLoanAmount ? ` (+ crédit ${asset.loanDetails.originalLoanAmount.toLocaleString('fr-FR')}€)` : ''}
                        </span>
                      </div>

                      {asset.saleDate && (
                        <div className="flex flex-wrap items-center justify-between text-xs text-amber-700 dark:text-amber-300 pt-1 border-t border-emerald-200/50 dark:border-emerald-800/50">
                          <span className="flex items-center gap-1">
                            <Tag className="h-3.5 w-3.5" />
                            Revente prévue : <strong>{format(new Date(asset.saleDate), 'MMMM yyyy', { locale: fr })}</strong>
                          </span>
                          <span>
                            Rentrée cash : <strong>+{(asset.salePrice || asset.currentValue).toLocaleString('fr-FR')} €</strong>
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Intégré à la simulation (trésorerie débitée, actif valorisé{asset.saleDate ? ' & revente réinjectée' : ''})</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl border-2 border-dashed border-gray-200 dark:border-gray-700 text-center text-sm text-gray-500">
                <p>Aucune acquisition future programmée.</p>
                <p className="text-xs text-gray-400 mt-1">
                  Ajoutez un véhicule avec date d'achat future dans l'onglet "Biens & Patrimoine" pour le voir ici.
                </p>
              </div>
            )}

            {currentPlannedSales.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-gray-200 dark:border-gray-700">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Reventes planifiées de biens actuels
                </h4>
                {currentPlannedSales.map(asset => (
                  <div
                    key={asset.id}
                    className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 dark:border-amber-900/40 dark:bg-amber-950/20 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-semibold text-gray-900 dark:text-white">{asset.name}</span>
                      <span className="text-gray-500 ml-2">
                        Revente : {format(new Date(asset.saleDate!), 'MMMM yyyy', { locale: fr })}
                      </span>
                    </div>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      +{(asset.salePrice || asset.currentValue).toLocaleString('fr-FR')} €
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Colonne droite : Résultats */}
        <div className="lg:col-span-7 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-4 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-6 flex items-center justify-between">
              Résultat Simulé
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${status.bg} ${status.color}`}>
                <status.Icon className="h-4 w-4" />
                {status.label}
              </span>
            </h2>
            
            <div className="flex flex-col items-center justify-center py-6 border-b border-gray-100 dark:border-gray-700">
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium uppercase tracking-wider mb-2">Reste à vivre (Marge mensuelle)</p>
              <p className={`text-5xl font-bold ${surplus >= 0 ? 'text-gray-900 dark:text-white' : 'text-red-600 dark:text-red-400'}`}>
                {surplus > 0 ? '+' : ''}{surplus.toLocaleString('fr-FR')} €
              </p>
              <p className="text-sm text-gray-500 mt-3">
                Soit {marginPercent.toFixed(1)}% de vos revenus
              </p>
            </div>
            
            <div className="mt-6 space-y-4">
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-600 dark:text-gray-400">Total des revenus</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">{currentIncome.toLocaleString('fr-FR')} €</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-600 dark:text-gray-400">Total des sorties</span>
                <span className="font-semibold text-red-600 dark:text-red-400">{totalExpenses.toLocaleString('fr-FR')} €</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2.5 dark:bg-gray-700 overflow-hidden flex">
                <div className="bg-red-500 h-2.5" style={{ width: `${Math.min((currentFixed / currentIncome) * 100, 100)}%` }} aria-label="Charges fixes"></div>
                <div className="bg-orange-500 h-2.5" style={{ width: `${Math.min((currentDebts / currentIncome) * 100, 100)}%` }} aria-label="Dettes"></div>
                <div className="bg-amber-500 h-2.5" style={{ width: `${Math.min((currentBudgets / currentIncome) * 100, 100)}%` }} aria-label="Budgets"></div>
                <div className="bg-blue-500 h-2.5" style={{ width: `${Math.min((currentSavings / currentIncome) * 100, 100)}%` }} aria-label="Epargne"></div>
                <div className="bg-emerald-500 h-2.5" style={{ width: `${Math.max(marginPercent, 0)}%` }} aria-label="Reste"></div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-gray-500 mt-2 justify-center">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500"></span> Fixe</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-500"></span> Dettes</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500"></span> Vie</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500"></span> Épargne ({currentSavings}€)</span>
                {marginPercent > 0 && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Marge</span>}
              </div>
            </div>
          </div>
          
          {surplus > 0 ? (
            <div className="mt-6 p-4 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg text-sm text-indigo-800 dark:text-indigo-300">
              💡 Avec cette simulation, vous pourriez épargner <strong>{(surplus * 12).toLocaleString('fr-FR')} €</strong> par an supplémentaires !
            </div>
          ) : (
            <div className="mt-6 p-4 bg-red-50 dark:bg-red-900/20 rounded-lg text-sm text-red-800 dark:text-red-300">
              ⚠️ Attention, cette simulation génère un déficit de <strong>{Math.abs(surplus * 12).toLocaleString('fr-FR')} €</strong> par an. Vous devrez piocher dans vos réserves ou réduire vos budgets de vie.
            </div>
          )}
          
          <div className="mt-4 p-4 border border-gray-100 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800/50">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Prévision du Patrimoine (avec vos transactions planifiées)</h3>
              <div className="flex overflow-x-auto pb-4 pt-2 -mx-2 px-2 gap-3 snap-x snap-mandatory sm:grid sm:grid-cols-5 sm:overflow-visible sm:pb-0 sm:pt-0 sm:mx-0 sm:px-0 sm:snap-none hide-scrollbar">
                {yearlyProjections.slice(0, 5).map((proj) => (
                  <div key={proj.yearOffset} className="snap-center shrink-0 w-[140px] sm:w-auto bg-gradient-to-br from-white to-blue-50/50 dark:from-gray-800 dark:to-blue-900/20 p-4 rounded-xl border border-blue-100 dark:border-blue-800/50 shadow-sm hover:shadow-md transition-shadow flex flex-col items-center justify-center text-center relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-16 h-16 bg-blue-500/5 dark:bg-blue-400/5 rounded-bl-full"></div>
                    <p className="text-xs font-semibold text-blue-800/70 dark:text-blue-300/70 uppercase tracking-wider mb-2">Dans {proj.yearOffset} an{proj.yearOffset > 1 ? 's' : ''}</p>
                    <p className="text-xl font-bold text-blue-600 dark:text-blue-400">{proj.patrimony.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</p>
                    <span className="text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                      {proj.realEstateEquity > 0 && (proj.physicalEquity ?? 0) > 0
                        ? `dont ${(proj.realEstateEquity / 1000).toFixed(0)}k€ immo & ${((proj.physicalEquity ?? 0) / 1000).toFixed(0)}k€ biens`
                        : proj.realEstateEquity > 0 
                          ? `dont ${(proj.realEstateEquity / 1000).toFixed(0)}k€ immo` 
                          : (proj.physicalEquity ?? 0) > 0
                            ? `dont ${((proj.physicalEquity ?? 0) / 1000).toFixed(0)}k€ biens/véhicules`
                            : `Épargne & liquidités`}
                    </span>
                  </div>
                ))}
              </div>
            <p className="text-xs text-gray-500 mt-3 italic">
              * Inclut vos comptes réels, vos épargnes mensuelles, l'amortissement du crédit immobilier et la marge budgétaire.
            </p>
          </div>
          
          {yearlyProjections.length > 5 && (
            <div className="mt-6 p-4 border border-gray-100 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-indigo-500" />
                Évolution Détaillée (15 ans)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-gray-500 dark:text-gray-400 uppercase bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
                    <tr>
                      <th className="px-4 py-3 font-medium">Année</th>
                      <th className="px-4 py-3 font-medium">Revenus (Mensuel)</th>
                      <th className="px-4 py-3 font-medium">Dépenses (Mensuel)</th>
                      <th className="px-4 py-3 font-medium">Épargne (Mensuel)</th>
                      <th className="px-4 py-3 font-medium">Marge (Mensuelle)</th>
                      <th className="px-4 py-3 font-medium text-right text-indigo-600 dark:text-indigo-400">Patrimoine Estimé</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {yearlyProjections.map((proj) => (
                      <tr key={proj.yearOffset} className="hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
                        <td className="px-4 py-3 font-medium text-gray-900 dark:text-gray-100">
                          {proj.date.getFullYear()} <span className="text-xs text-gray-400 font-normal ml-1">(+{proj.yearOffset} an{proj.yearOffset > 1 ? 's' : ''})</span>
                        </td>
                        <td className="px-4 py-3 text-green-600 dark:text-green-400 font-medium">+{proj.income.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</td>
                        <td className="px-4 py-3 text-red-500 dark:text-red-400 font-medium">
                          <div>-{proj.expenses.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</div>
                          <div className="text-[10px] text-gray-400 dark:text-gray-500 font-normal">
                            Fixe {proj.fixed}€ · Vie {proj.budgets}€{proj.debts > 0 ? ` · Crédit ${proj.debts}€` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-blue-500 dark:text-blue-400 font-medium">
                          <div>{proj.savings.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</div>
                          <div className="text-[10px] text-gray-400 font-normal">Épargne voulue</div>
                        </td>
                        <td className={`px-4 py-3 font-medium ${proj.margin > 0 ? 'text-emerald-600 dark:text-emerald-400' : proj.margin < 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400'}`}>
                          <div>{proj.margin > 0 ? '+' : ''}{proj.margin.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</div>
                          {proj.margin < 0 ? (
                            <div className="text-[10px] text-amber-500 dark:text-amber-400 font-normal">
                              Sur-épargne (reste: +{Math.max(0, proj.income - proj.expenses)} €)
                            </div>
                          ) : (
                            <div className="text-[10px] text-emerald-600/70 dark:text-emerald-400/70 font-normal">
                              Marge nette
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-gray-900 dark:text-white">
                          <div>{proj.patrimony.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</div>
                          <div className="text-[11px] font-normal space-y-0.5">
                            {proj.realEstateEquity > 0 && (
                              <div className="text-indigo-600 dark:text-indigo-400">
                                dont {proj.realEstateEquity.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} € equity immo
                              </div>
                            )}
                            {(proj.physicalEquity ?? 0) > 0 && (
                              <div className="text-emerald-600 dark:text-emerald-400">
                                dont {(proj.physicalEquity ?? 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} € biens & véhicules
                              </div>
                            )}
                            {proj.realEstateEquity === 0 && (proj.physicalEquity ?? 0) === 0 && (
                              <div className="text-gray-400">
                                100% liquidités & épargne
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BudgetSimulator;



