import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  Search,
  Clock,
  Wallet,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Layers} from 'lucide-react';
import { useBudget } from '../contexts/budgetState';
import { InvestmentPosition, BankAccount, StockSearchResult, StockQuote } from '../types';
import { searchStocks, fetchStockQuotes, fetchEurUsdRate, POPULAR_FRENCH_ASSETS } from '../services/stockService';

interface InvestmentPortfolioProps {
  onViewChange?: (view: string) => void;
}

export const InvestmentPortfolio: React.FC<InvestmentPortfolioProps> = () => {
  const {
    accounts,
    addAccount,
    updateAccount,
    deleteAccount,
    investmentPositions,
    addInvestmentPosition,
    updateInvestmentPosition,
    deleteInvestmentPosition
  } = useBudget();

  // Active filter tab: 'all' | 'pea' | 'cto' | 'crypto'
  const [activeTab, setActiveTab] = useState<'all' | 'pea' | 'cto' | 'crypto'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAssetType, setSelectedAssetType] = useState<string>('all');

  // Live quotes state
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [quotesMap, setQuotesMap] = useState<Record<string, StockQuote>>({});
  const [usdRate, setUsdRate] = useState<number>(1.08);

  // Modals state
  const [showAddPositionModal, setShowAddPositionModal] = useState(false);
  const [editingPosition, setEditingPosition] = useState<InvestmentPosition | null>(null);
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);

  // Form state for adding/editing position
  const [formSymbol, setFormSymbol] = useState('');
  const [formName, setFormName] = useState('');
  const [formAccountId, setFormAccountId] = useState('');
  const [formShares, setFormShares] = useState('');
  const [formBuyPrice, setFormBuyPrice] = useState('');
  const [formCurrentPrice, setFormCurrentPrice] = useState('');
  const [formAssetType, setFormAssetType] = useState<'etf' | 'stock' | 'crypto' | 'bond' | 'other'>('etf');
  const [formCurrency, setFormCurrency] = useState('EUR');
  const [formNotes, setFormNotes] = useState('');

  // Autocomplete search in modal
  const [tickerSearchInput, setTickerSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<StockSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Selected Account Filter
  const [selectedAccountIdFilter, setSelectedAccountIdFilter] = useState<string | 'all'>('all');

  // Form state for managing / editing investment accounts (PEA/CTO)
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [accountModalTab, setAccountModalTab] = useState<'create' | 'link_existing'>('create');
  const [selectedExistingAccId, setSelectedExistingAccId] = useState('');
  const [accName, setAccName] = useState('');
  const [accSubType, setAccSubType] = useState<'pea' | 'cto' | 'crypto'>('pea');
  const [accBankName, setAccBankName] = useState('BoursoBank');
  const [accCashBalance, setAccCashBalance] = useState('');
  const [accTotalDeposits, setAccTotalDeposits] = useState('');
  const [accOpeningDate, setAccOpeningDate] = useState(new Date().toISOString().substring(0, 10));
  const [autoSyncBalance, setAutoSyncBalance] = useState(true);

  // Find all investment & crypto accounts
  const investmentAccounts = useMemo(() => {
    return accounts.filter(a => a.isActive && (a.type === 'investment' || a.type === 'crypto' || a.subType === 'pea' || a.subType === 'cto'));
  }, [accounts]);

  // Separate PEA and CTO accounts
  const peaAccount = useMemo(() => {
    return investmentAccounts.find(a => a.subType === 'pea' || a.name.toLowerCase().includes('pea'));
  }, [investmentAccounts]);

  const ctoAccount = useMemo(() => {
    return investmentAccounts.find(a => a.subType === 'cto' || a.name.toLowerCase().includes('cto') || a.name.toLowerCase().includes('titres'));
  }, [investmentAccounts]);

  // Set default account for position modal
  useEffect(() => {
    if (!formAccountId && investmentAccounts.length > 0) {
      setFormAccountId(investmentAccounts[0].id);
    }
  }, [investmentAccounts, formAccountId]);

  // Stable sorted symbol key so auto-refresh triggers whenever positions change
  const positionSymbolsKey = useMemo(() => {
    return Array.from(
      new Set(investmentPositions.map(p => (p.symbol || '').trim().toUpperCase()).filter(Boolean))
    )
      .sort()
      .join(',');
  }, [investmentPositions]);

  // Fetch quotes function
  const refreshQuotes = useCallback(async () => {
    const symbols = positionSymbolsKey ? positionSymbolsKey.split(',') : [];
    if (symbols.length === 0) return;

    setIsRefreshing(true);
    try {
      const [newQuotes, rate] = await Promise.all([
        fetchStockQuotes(symbols),
        fetchEurUsdRate()
      ]);
      setQuotesMap(prev => ({ ...prev, ...newQuotes }));
      setUsdRate(rate);
      setLastRefreshedAt(new Date());
    } catch (err) {
      console.error('Failed to refresh quotes:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, [positionSymbolsKey]);

  // Auto-refresh on mount, when symbols change, every 60s, and when returning to tab
  useEffect(() => {
    if (!positionSymbolsKey) return;
    refreshQuotes();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshQuotes();
      }
    }, 60_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshQuotes();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [positionSymbolsKey, refreshQuotes]);

  // Format market quote timestamp cleanly (e.g. "Direct · 14:32" or "Clôture · 01/12 17:35")
  const formatQuoteTime = (timestampSec?: number, marketState?: string, source?: string) => {
    if (!timestampSec) return null;
    const d = new Date(timestampSec * 1000);
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const timeStr = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const dateStr = isToday
      ? timeStr
      : `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${timeStr}`;
    const isLive = marketState === 'REGULAR';
    const label = source === 'Coinbase' ? `24/7 · ${timeStr}` : isLive ? `Direct · ${dateStr}` : `Clôture · ${dateStr}`;
    return { label, isLive };
  };

  // Handle autocomplete search
  useEffect(() => {
    if (!tickerSearchInput || tickerSearchInput.trim().length < 2) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchStocks(tickerSearchInput);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [tickerSearchInput]);

  // Select a search result
  const handleSelectAsset = async (item: StockSearchResult | { symbol: string; name: string; type: string }) => {
    setFormSymbol(item.symbol);
    setFormName(item.name);
    setFormAssetType(item.type === 'stock' ? 'stock' : item.type === 'crypto' ? 'crypto' : 'etf');
    setTickerSearchInput('');
    setSearchResults([]);

    // Try fetching the live price immediately
    try {
      const quotes = await fetchStockQuotes([item.symbol]);
      const q = quotes[item.symbol];
      if (q && q.price) {
        setFormCurrentPrice(q.price.toString());
        setFormCurrency(q.currency || 'EUR');
        if (!formBuyPrice) {
          setFormBuyPrice(q.price.toString());
        }
      }
    } catch { /* Keep manually entered values when optional refresh fails. */ }
  };

  // Auto-fetch price & currency when user leaves the symbol input
  const handleSymbolBlur = async () => {
    if (!formSymbol.trim()) return;
    const sym = formSymbol.trim().toUpperCase();
    try {
      const quotes = await fetchStockQuotes([sym]);
      const q = quotes[sym];
      if (q && q.price) {
        if (!formCurrentPrice) setFormCurrentPrice(q.price.toString());
        if (!formName && q.name) setFormName(q.name);
        if (q.currency) setFormCurrency(q.currency);
      }
    } catch { /* Keep manually entered values when optional refresh fails. */ }
  };

  // Reset form
  const resetForm = () => {
    setFormSymbol('');
    setFormName('');
    setFormShares('');
    setFormBuyPrice('');
    setFormCurrentPrice('');
    setFormAssetType(activeTab === 'crypto' ? 'crypto' : activeTab === 'cto' ? 'stock' : 'etf');
    setFormCurrency(activeTab === 'cto' ? 'USD' : 'EUR');
    setFormNotes('');
    setEditingPosition(null);
    setTickerSearchInput('');

    if (activeTab === 'cto' && ctoAccount) {
      setFormAccountId(ctoAccount.id);
    } else if (activeTab === 'pea' && peaAccount) {
      setFormAccountId(peaAccount.id);
    } else if (activeTab === 'crypto') {
      const cryptoAcc = investmentAccounts.find(a => a.subType === 'crypto' || a.name.toLowerCase().includes('crypto'));
      if (cryptoAcc) setFormAccountId(cryptoAcc.id);
    }
  };

  // Open edit modal
  const handleOpenEdit = (pos: InvestmentPosition) => {
    setEditingPosition(pos);
    setFormSymbol(pos.symbol);
    setFormName(pos.name);
    setFormAccountId(pos.accountId);
    setFormShares(pos.shares.toString());
    setFormBuyPrice(pos.buyPrice.toString());
    setFormCurrentPrice(pos.currentPrice.toString());
    setFormAssetType(pos.assetType);
    setFormCurrency(pos.currency || 'EUR');
    setFormNotes(pos.notes || '');
    setShowAddPositionModal(true);
  };

  // Save position
  const handleSavePosition = async (e: React.FormEvent) => {
    e.preventDefault();
    const sharesNum = parseFloat(formShares);
    const buyPriceNum = parseFloat(formBuyPrice);
    const currentPriceNum = parseFloat(formCurrentPrice) || buyPriceNum;

    if (!formSymbol || !formName || isNaN(sharesNum) || sharesNum <= 0 || isNaN(buyPriceNum) || buyPriceNum < 0) {
      alert('Veuillez renseigner un symbole, un nom, un nombre de parts valide et un PRU.');
      return;
    }

    if (!formAccountId) {
      alert('Veuillez sélectionner un compte de détention (PEA ou CTO).');
      return;
    }

    const symbolUpper = formSymbol.trim().toUpperCase();
    const posPayload = {
      symbol: symbolUpper,
      name: formName.trim(),
      accountId: formAccountId,
      shares: sharesNum,
      buyPrice: buyPriceNum,
      currentPrice: currentPriceNum,
      assetType: formAssetType,
      currency: formCurrency,
      notes: formNotes.trim() || undefined,
      lastPriceUpdatedAt: new Date().toISOString()
    };

    if (editingPosition) {
      await updateInvestmentPosition(editingPosition.id, posPayload);
    } else {
      await addInvestmentPosition(posPayload);
    }

    setShowAddPositionModal(false);
    resetForm();

    // Immediately fetch quote for this symbol to populate live market data
    if (symbolUpper) {
      fetchStockQuotes([symbolUpper]).then(quotes => {
        if (quotes && quotes[symbolUpper]) {
          setQuotesMap(prev => ({ ...prev, ...quotes }));
        }
      }).catch(() => {});
    }
  };

  // Reset account form
  const resetAccountForm = () => {
    setEditingAccount(null);
    setAccountModalTab('create');
    setSelectedExistingAccId('');
    setAccName('');
    setAccSubType('pea');
    setAccBankName('BoursoBank');
    setAccCashBalance('');
    setAccTotalDeposits('');
    setAccOpeningDate(new Date().toISOString().substring(0, 10));
    setAutoSyncBalance(true);
  };

  // Open Add Account modal
  const handleOpenAddAccount = () => {
    resetAccountForm();
    setShowAddAccountModal(true);
  };

  // Open Edit Account modal
  const handleOpenEditAccount = (acc: BankAccount) => {
    setEditingAccount(acc);
    setAccName(acc.name);
    setAccSubType((acc.subType as typeof accSubType) || (acc.name.toLowerCase().includes('pea') ? 'pea' : 'cto'));
    setAccBankName(acc.bankName || 'BoursoBank');
    
    // Find cash portion
    const cash = acc.cashBalance !== undefined ? acc.cashBalance : acc.balance;
    setAccCashBalance(cash.toString());
    setAccTotalDeposits(acc.totalDeposits ? acc.totalDeposits.toString() : '');
    setAccOpeningDate(acc.openingDate || new Date().toISOString().substring(0, 10));
    setAutoSyncBalance(true);
    setShowAddAccountModal(true);
  };

  // Save / Update / Link Account
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) {
      alert('Veuillez nommer le compte.');
      return;
    }

    const cash = parseFloat(accCashBalance) || 0;
    const deposits = parseFloat(accTotalDeposits) || 0;

    // Calculate current titles valuation in this account
    const targetAccountId = editingAccount ? editingAccount.id : selectedExistingAccId;
    const linkedPositions = targetAccountId 
      ? portfolioMetrics.enrichedPositions.filter(p => p.accountId === targetAccountId)
      : [];
    const titlesValuation = linkedPositions.reduce((sum, p) => sum + p.currentValPos, 0);
    const targetBalance = autoSyncBalance ? (titlesValuation + cash) : cash;

    if (editingAccount) {
      await updateAccount(editingAccount.id, {
        name: accName.trim(),
        type: accSubType === 'crypto' ? 'crypto' : 'investment',
        subType: accSubType,
        balance: Math.round(targetBalance * 100) / 100,
        cashBalance: cash,
        bankName: accBankName.trim() || undefined,
        totalDeposits: deposits,
        openingDate: accOpeningDate || undefined,
        description: accSubType === 'pea' ? 'Plan d\'Épargne en Actions' : 'Compte-Titres Ordinaire'
      });
    } else if (accountModalTab === 'link_existing' && selectedExistingAccId) {
      const existing = accounts.find(a => a.id === selectedExistingAccId);
      if (existing) {
        await updateAccount(existing.id, {
          name: accName.trim() || existing.name,
          type: accSubType === 'crypto' ? 'crypto' : 'investment',
          subType: accSubType,
          cashBalance: cash || existing.balance,
          balance: autoSyncBalance ? (titlesValuation + (cash || existing.balance)) : existing.balance,
          bankName: accBankName.trim() || existing.bankName,
          totalDeposits: deposits,
          openingDate: accOpeningDate || undefined,
        });
      }
    } else {
      await addAccount({
        name: accName.trim(),
        type: accSubType === 'crypto' ? 'crypto' : 'investment',
        subType: accSubType,
        balance: Math.round(targetBalance * 100) / 100,
        cashBalance: cash,
        currency: 'EUR',
        color: accSubType === 'pea' ? '#059669' : '#4F46E5',
        isActive: true,
        order: accounts.length + 1,
        bankName: accBankName.trim() || undefined,
        totalDeposits: deposits,
        openingDate: accOpeningDate || undefined,
        description: accSubType === 'pea' ? 'Plan d\'Épargne en Actions' : 'Compte-Titres Ordinaire'
      });
    }

    setShowAddAccountModal(false);
    resetAccountForm();
  };

  // Delete an investment account
  const handleDeleteAccount = async (acc: BankAccount) => {
    const linkedCount = investmentPositions.filter(p => p.accountId === acc.id).length;
    const msg = linkedCount > 0
      ? `Attention : Le compte "${acc.name}" contient ${linkedCount} position(s). Voulez-vous vraiment le supprimer ?`
      : `Supprimer le compte "${acc.name}" ?`;
    if (window.confirm(msg)) {
      await deleteAccount(acc.id);
      if (selectedAccountIdFilter === acc.id) {
        setSelectedAccountIdFilter('all');
      }
    }
  };

  // Synchronize single account balance with portfolio value
  const syncAccountBalance = async (accId: string) => {
    const metric = accountsMetrics.find(m => m.account.id === accId);
    if (!metric) return;
    try {
      await updateAccount(accId, {
        balance: Math.round(metric.totalValuation * 100) / 100,
        cashBalance: metric.cash
      });
    } catch (err) {
      console.error('Failed to sync account balance:', err);
    }
  };

  // Synchronize all investment accounts with their portfolio value
  const syncAllAccounts = async () => {
    for (const metric of accountsMetrics) {
      try {
        await updateAccount(metric.account.id, {
          balance: Math.round(metric.totalValuation * 100) / 100,
          cashBalance: metric.cash
        });
      } catch { /* Keep manually entered values when optional refresh fails. */ }
    }
  };

  // ==========================================
  // CALCULATIONS & PORTFOLIO METRICS
  // ==========================================
  const portfolioMetrics = useMemo(() => {
    let totalInvestedEur = 0;
    let totalCurrentValueEur = 0;
    let totalDayChangeEur = 0;

    const enrichedPositions = investmentPositions.map(pos => {
      const normalizedSym = (pos.symbol || '').trim().toUpperCase();
      const quote = quotesMap[normalizedSym];
      const livePrice = quote?.price ?? pos.currentPrice;
      const prevClose = quote?.previousClose ?? pos.previousClosePrice ?? livePrice;

      // Currency conversion factor to EUR (use live quote currency if available, fallback to saved position currency)
      const effectiveCurrency = (quote?.currency || pos.currency || 'EUR').toUpperCase();
      const isUsd = effectiveCurrency === 'USD';
      const toEur = isUsd ? (1 / (usdRate || 1.08)) : 1;

      const investedPos = pos.shares * pos.buyPrice * toEur;
      const currentValPos = pos.shares * livePrice * toEur;
      const gainLossEur = currentValPos - investedPos;
      const gainLossPercent = investedPos > 0 ? (gainLossEur / investedPos) * 100 : 0;

      const dayChangePosEur = (livePrice - prevClose) * pos.shares * toEur;
      const dayChangePercent = prevClose > 0 ? ((livePrice - prevClose) / prevClose) * 100 : 0;

      totalInvestedEur += investedPos;
      totalCurrentValueEur += currentValPos;
      totalDayChangeEur += dayChangePosEur;

      const account = accounts.find(a => a.id === pos.accountId);
      const isCrypto = pos.assetType === 'crypto' || account?.subType === 'crypto' || account?.type === 'crypto' || (account?.name && account.name.toLowerCase().includes('crypto'));
      const isPea = !isCrypto && (account?.subType === 'pea' || (account?.name && account.name.toLowerCase().includes('pea')));
      const isCto = !isCrypto && !isPea;

      return {
        ...pos,
        effectiveCurrency,
        livePrice,
        prevClose,
        quoteTimestamp: quote?.timestamp,
        quoteMarketState: quote?.marketState,
        quoteSource: quote?.source,
        investedPos,
        currentValPos,
        gainLossEur,
        gainLossPercent,
        dayChangePosEur,
        dayChangePercent,
        accountName: account?.name || 'Compte Bourse',
        isPea,
        isCto,
        isCrypto,
      };
    });

    const totalGainLossEur = totalCurrentValueEur - totalInvestedEur;
    const totalGainLossPercent = totalInvestedEur > 0 ? (totalGainLossEur / totalInvestedEur) * 100 : 0;
    const totalDayChangePercent = (totalCurrentValueEur - totalDayChangeEur) > 0
      ? (totalDayChangeEur / (totalCurrentValueEur - totalDayChangeEur)) * 100
      : 0;

    // PEA specific metrics
    const peaPositions = enrichedPositions.filter(p => p.isPea);
    const peaValuation = peaPositions.reduce((sum, p) => sum + p.currentValPos, 0);
    const peaCash = peaAccount
      ? (peaAccount.cashBalance !== undefined 
          ? peaAccount.cashBalance 
          : Math.max(0, (peaAccount.balance || 0) - peaValuation))
      : 0;
    const peaTotal = peaValuation + peaCash;
    const peaDeposits = peaAccount?.totalDeposits || 0;
    const peaCeiling = 150000;
    const peaRemainingDeposit = Math.max(0, peaCeiling - peaDeposits);
    const peaCeilingProgress = (peaDeposits / peaCeiling) * 100;

    // PEA 5 years clock
    let peaAgeYears = 0;
    let peaAgeMonths = 0;
    let isPeaMature = false;
    if (peaAccount?.openingDate) {
      const openDate = new Date(peaAccount.openingDate);
      const now = new Date();
      const diffMs = now.getTime() - openDate.getTime();
      const diffDays = diffMs / (1000 * 60 * 60 * 24);
      peaAgeYears = Math.floor(diffDays / 365.25);
      peaAgeMonths = Math.floor((diffDays % 365.25) / 30.4);
      isPeaMature = diffDays >= (5 * 365.25);
    }

    // CTO specific metrics
    const ctoPositions = enrichedPositions.filter(p => p.isCto);
    const ctoValuation = ctoPositions.reduce((sum, p) => sum + p.currentValPos, 0);
    const ctoCash = ctoAccount
      ? (ctoAccount.cashBalance !== undefined 
          ? ctoAccount.cashBalance 
          : Math.max(0, (ctoAccount.balance || 0) - ctoValuation))
      : 0;
    const ctoTotal = ctoValuation + ctoCash;

    // Crypto specific metrics
    const cryptoPositions = enrichedPositions.filter(p => p.isCrypto);
    const cryptoValuation = cryptoPositions.reduce((sum, p) => sum + p.currentValPos, 0);

    // Total actual cash across all investment accounts (liquidities only, avoiding double-counting titles!)
    const totalCashEur = investmentAccounts.reduce((sum, acc) => {
      const accTitles = enrichedPositions
        .filter(p => p.accountId === acc.id)
        .reduce((s, p) => s + p.currentValPos, 0);
      const accCash = acc.cashBalance !== undefined
        ? acc.cashBalance
        : Math.max(0, (acc.balance || 0) - accTitles);
      return sum + accCash;
    }, 0);

    const grandTotalPortfolioEur = totalCurrentValueEur + totalCashEur;

    // Breakdown by asset type
    const etfVal = enrichedPositions.filter(p => p.assetType === 'etf').reduce((s, p) => s + p.currentValPos, 0);
    const stockVal = enrichedPositions.filter(p => p.assetType === 'stock').reduce((s, p) => s + p.currentValPos, 0);
    const cryptoVal = cryptoPositions.reduce((s, p) => s + p.currentValPos, 0);

    return {
      totalInvestedEur,
      totalCurrentValueEur,
      totalCashEur,
      grandTotalPortfolioEur,
      totalGainLossEur,
      totalGainLossPercent,
      totalDayChangeEur,
      totalDayChangePercent,
      enrichedPositions,
      peaPositions,
      peaValuation,
      peaCash,
      peaTotal,
      peaDeposits,
      peaCeiling,
      peaRemainingDeposit,
      peaCeilingProgress,
      peaAgeYears,
      peaAgeMonths,
      isPeaMature,
      ctoPositions,
      ctoValuation,
      ctoCash,
      ctoTotal,
      cryptoPositions,
      cryptoValuation,
      etfVal,
      stockVal,
      cryptoVal,
    };
  }, [investmentPositions, quotesMap, usdRate, accounts, investmentAccounts, peaAccount, ctoAccount]);

  // Calculate detailed metrics per account
  const accountsMetrics = useMemo(() => {
    return investmentAccounts.map(acc => {
      const accPositions = portfolioMetrics.enrichedPositions.filter(p => p.accountId === acc.id);
      const titlesValuation = accPositions.reduce((sum, p) => sum + p.currentValPos, 0);
      const investedAmount = accPositions.reduce((sum, p) => sum + p.investedPos, 0);
      const gainLossEur = titlesValuation - investedAmount;
      const gainLossPercent = investedAmount > 0 ? (gainLossEur / investedAmount) * 100 : 0;

      // Cash portion
      const cash = acc.cashBalance !== undefined 
        ? acc.cashBalance 
        : Math.max(0, acc.balance - titlesValuation);

      const totalValuation = titlesValuation + cash;
      const isSynced = Math.abs(acc.balance - totalValuation) < 0.5;

      const isPea = acc.subType === 'pea' || acc.name.toLowerCase().includes('pea');
      const isCto = acc.subType === 'cto' || acc.name.toLowerCase().includes('cto');
      const isCrypto = acc.type === 'crypto' || acc.subType === 'crypto' || acc.name.toLowerCase().includes('crypto');

      const deposits = acc.totalDeposits || 0;
      const peaCeiling = 150000;
      const remainingDeposit = Math.max(0, peaCeiling - deposits);
      const ceilingProgress = (deposits / peaCeiling) * 100;

      let ageYears = 0;
      let ageMonths = 0;
      let isMature = false;
      if (acc.openingDate) {
        const openDate = new Date(acc.openingDate);
        const now = new Date();
        const diffMs = now.getTime() - openDate.getTime();
        const diffDays = diffMs / (1000 * 60 * 60 * 24);
        ageYears = Math.floor(diffDays / 365.25);
        ageMonths = Math.floor((diffDays % 365.25) / 30.4);
        isMature = diffDays >= (5 * 365.25);
      }

      return {
        account: acc,
        positions: accPositions,
        positionsCount: accPositions.length,
        titlesValuation,
        investedAmount,
        gainLossEur,
        gainLossPercent,
        cash,
        totalValuation,
        isSynced,
        isPea,
        isCto,
        isCrypto,
        deposits,
        peaCeiling,
        remainingDeposit,
        ceilingProgress,
        ageYears,
        ageMonths,
        isMature,
      };
    });
  }, [investmentAccounts, portfolioMetrics.enrichedPositions]);

  // Filtered positions based on activeTab, account filter, search query, and assetType
  const displayedPositions = useMemo(() => {
    let list = portfolioMetrics.enrichedPositions;

    if (selectedAccountIdFilter !== 'all') {
      list = list.filter(p => p.accountId === selectedAccountIdFilter);
    }

    if (activeTab === 'pea') {
      list = list.filter(p => p.isPea);
    } else if (activeTab === 'cto') {
      list = list.filter(p => p.isCto);
    } else if (activeTab === 'crypto') {
      list = list.filter(p => p.isCrypto);
    }

    if (selectedAssetType !== 'all') {
      list = list.filter(p => p.assetType === selectedAssetType);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(p => p.symbol.toLowerCase().includes(q) || p.name.toLowerCase().includes(q));
    }

    return list;
  }, [portfolioMetrics.enrichedPositions, selectedAccountIdFilter, activeTab, selectedAssetType, searchQuery]);

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
            <div className="p-2 bg-gradient-to-tr from-indigo-600 to-purple-600 text-white rounded-xl shadow-md shrink-0">
              <TrendingUp className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <span>Bourse & Portefeuille</span>
            <span className="text-[11px] sm:text-xs font-semibold px-2.5 py-0.5 sm:py-1 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 rounded-full">
              PEA • CTO • Direct
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Suivez vos actions, ETF et cryptos avec cotations actualisées (Coinbase 24/7 + Yahoo Finance), PRU et plus-values.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:gap-2.5 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={refreshQuotes}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 shadow-sm transition"
            title="Actualiser les cours maintenant (auto toutes les 60s)"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
            <span className="truncate">{isRefreshing ? 'Actualisation...' : 'Actualiser'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowAddPositionModal(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:px-4 sm:py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-md transition"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="truncate">Ajouter un titre</span>
          </button>
        </div>
      </div>

      {/* TOP KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Portfolio Value */}
        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Valeur du Portefeuille</span>
            <Wallet className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            {portfolioMetrics.grandTotalPortfolioEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
          </div>
          <div className="text-xs text-slate-500 flex justify-between pt-1 border-t border-slate-100 dark:border-slate-700">
            <span>Titres : {portfolioMetrics.totalCurrentValueEur.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</span>
            <span>Espèces : {portfolioMetrics.totalCashEur.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</span>
          </div>
        </div>

        {/* Global Latent Gain/Loss */}
        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Plus / Moins-Value Globale</span>
            {portfolioMetrics.totalGainLossEur >= 0 ? (
              <TrendingUp className="h-4 w-4 text-emerald-500" />
            ) : (
              <TrendingDown className="h-4 w-4 text-rose-500" />
            )}
          </div>
          <div className={`text-2xl font-black ${portfolioMetrics.totalGainLossEur >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {portfolioMetrics.totalGainLossEur >= 0 ? '+' : ''}
            {portfolioMetrics.totalGainLossEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
          </div>
          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-700">
            <span className="text-slate-500">Performance latente</span>
            <span className={`font-bold ${portfolioMetrics.totalGainLossPercent >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {portfolioMetrics.totalGainLossPercent >= 0 ? '+' : ''}
              {portfolioMetrics.totalGainLossPercent.toFixed(2)} %
            </span>
          </div>
        </div>

        {/* Day Variation */}
        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Variation du Jour (24h)</span>
            {portfolioMetrics.totalDayChangeEur >= 0 ? (
              <ArrowUpRight className="h-4 w-4 text-emerald-500" />
            ) : (
              <ArrowDownRight className="h-4 w-4 text-rose-500" />
            )}
          </div>
          <div className={`text-2xl font-black ${portfolioMetrics.totalDayChangeEur >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {portfolioMetrics.totalDayChangeEur >= 0 ? '+' : ''}
            {portfolioMetrics.totalDayChangeEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
          </div>
          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-700">
            <span className="text-slate-500">Variation 24h</span>
            <span className={`font-bold ${portfolioMetrics.totalDayChangePercent >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {portfolioMetrics.totalDayChangePercent >= 0 ? '+' : ''}
              {portfolioMetrics.totalDayChangePercent.toFixed(2)} %
            </span>
          </div>
        </div>

        {/* Capital Invested vs Valuation */}
        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider">
            <span>Capital Investi (PRU)</span>
            <Layers className="h-4 w-4 text-purple-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            {portfolioMetrics.totalInvestedEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs pt-1 border-t border-slate-100 dark:border-slate-700 text-slate-500">
            <span>{investmentPositions.length} position{investmentPositions.length > 1 ? 's' : ''}</span>
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              {lastRefreshedAt
                ? `MàJ ${lastRefreshedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · 1€=${usdRate.toFixed(2)}$`
                : 'Actualisation...'}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION: MES COMPTES & ENVELOPPES D'INVESTISSEMENT */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-700/80 pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-slate-900 dark:text-white text-base">
                  Mes Comptes & Enveloppes d'Investissement
                </h2>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                  {investmentAccounts.length} compte{investmentAccounts.length > 1 ? 's' : ''}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Gérez vos PEA, CTO et comptes crypto • La valeur de chaque compte est reliée directement à vos actions et liquidités
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {investmentAccounts.length > 0 && (
              <button
                type="button"
                onClick={syncAllAccounts}
                title="Met à jour le solde de tous vos comptes dans Pathly pour correspondre exactement à la valeur réelle de vos titres"
                className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 dark:bg-slate-700 dark:hover:bg-indigo-950/40 text-slate-700 dark:text-slate-200 hover:text-indigo-600 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-transparent hover:border-indigo-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Tout synchroniser avec Pathly</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenAddAccount}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Gérer / Ajouter un compte</span>
            </button>
          </div>
        </div>

        {/* Grid of Accounts Cards */}
        {accountsMetrics.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {accountsMetrics.map(metric => {
              const acc = metric.account;
              const isSelected = selectedAccountIdFilter === acc.id;

              return (
                <div
                  key={acc.id}
                  onClick={() => setSelectedAccountIdFilter(isSelected ? 'all' : acc.id)}
                  className={`relative p-4 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-2 ring-indigo-500/20'
                      : 'border-slate-200/80 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-850 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {/* Top: Name & Badges */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: acc.color || (metric.isPea ? '#059669' : '#4F46E5') }}
                        />
                        <h4 className="font-bold text-slate-900 dark:text-white text-sm truncate" title={acc.name}>
                          {acc.name}
                        </h4>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase shrink-0 ${
                        metric.isPea
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : metric.isCrypto
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                      }`}>
                        {metric.isPea ? 'PEA' : metric.isCrypto ? 'Crypto' : 'CTO'}
                      </span>
                    </div>

                    {acc.bankName && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2 font-medium">
                        {acc.bankName}
                      </p>
                    )}

                    {/* Valuation Numbers */}
                    <div className="space-y-1 pt-1">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xs text-slate-500 dark:text-slate-400">Valeur totale :</span>
                        <span className="text-base font-black text-slate-900 dark:text-white">
                          {metric.totalValuation.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5 border-t border-slate-200/60 dark:border-slate-700/60">
                        <span>Titres ({metric.positionsCount}) : <strong>{metric.titlesValuation.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</strong></span>
                        <span>Espèces : <strong>{metric.cash.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €</strong></span>
                      </div>
                    </div>

                    {/* PEA Ceiling & Tax Clock */}
                    {metric.isPea && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-slate-700/60 space-y-2">
                        <div className="flex justify-between text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          <span>Versements : {metric.deposits.toLocaleString('fr-FR')} €</span>
                          <span>Plafond : {metric.peaCeiling.toLocaleString('fr-FR')} €</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(2, metric.ceilingProgress))}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-emerald-600" />
                            {acc.openingDate
                              ? (metric.isMature
                                  ? <strong className="text-emerald-600 font-bold">Exonération IR (5 ans atteinte)</strong>
                                  : `Ancienneté : ${metric.ageYears} an(s) ${metric.ageMonths} mois`)
                              : 'Date d\'ouverture non renseignée'}
                          </span>
                          <span className="text-slate-400">
                            Reste {metric.remainingDeposit.toLocaleString('fr-FR')} €
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom: Sync status & actions */}
                  <div className="pt-2.5 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2" onClick={e => e.stopPropagation()}>
                    <div>
                      {metric.isSynced ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Solde synchronisé</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => syncAccountBalance(acc.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 transition"
                          title="Mettre à jour le solde de ce compte dans Pathly pour correspondre à la valeur de vos actions"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Synchroniser ({metric.totalValuation.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €)</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEditAccount(acc)}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700 transition"
                        title="Gérer / Modifier ce compte"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAccount(acc)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700 transition"
                        title="Supprimer ce compte"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 text-center border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
            <p className="text-xs text-slate-500">Aucun compte d'investissement configuré.</p>
            <button
              type="button"
              onClick={handleOpenAddAccount}
              className="px-3.5 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold shadow-xs hover:bg-indigo-700 transition"
            >
              + Configurer mon premier compte (PEA / CTO)
            </button>
          </div>
        )}

        {selectedAccountIdFilter !== 'all' && (
          <div className="flex items-center justify-between p-2.5 bg-indigo-50 dark:bg-indigo-950/40 rounded-xl text-xs text-indigo-900 dark:text-indigo-200">
            <span>
              Affichage filtré sur le compte : <strong>{accounts.find(a => a.id === selectedAccountIdFilter)?.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedAccountIdFilter('all')}
              className="font-bold underline text-indigo-700 dark:text-indigo-300 hover:text-indigo-900"
            >
              Afficher tous les comptes
            </button>
          </div>
        )}
      </div>

      {/* FILTER TABS & SEARCH BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
        {/* Envelopes Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none pb-1 -mx-1 px-1">
          {[
            { id: 'all', label: 'Toutes', desktopLabel: 'Toutes les positions', count: portfolioMetrics.enrichedPositions.length },
            { id: 'pea', label: 'PEA', desktopLabel: 'Mon PEA', count: portfolioMetrics.peaPositions.length },
            { id: 'cto', label: 'CTO', desktopLabel: 'Mon CTO', count: portfolioMetrics.ctoPositions.length },
            { id: 'crypto', label: 'Cryptos', desktopLabel: 'Cryptos', count: portfolioMetrics.cryptoPositions.length },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="sm:hidden">{tab.label}</span>
              <span className="hidden sm:inline">{tab.desktopLabel}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                activeTab === tab.id
                  ? 'bg-slate-700 text-white dark:bg-slate-200 dark:text-slate-900'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Search & Asset Type Filter */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-48">
            <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filtrer ticker, nom..."
              className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500 dark:text-white"
            />
          </div>

          <select
            value={selectedAssetType}
            onChange={e => setSelectedAssetType(e.target.value)}
            className="shrink-0 px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Tous types</option>
            <option value="etf">ETF</option>
            <option value="stock">Actions</option>
            <option value="crypto">Cryptos</option>
          </select>
        </div>
      </div>

      {/* POSITIONS: MOBILE CARDS + DESKTOP TABLE */}
      {displayedPositions.length > 0 ? (
        <div className="space-y-3">
          {/* Mobile Card List */}
          <div className="space-y-2.5 md:hidden">
            {displayedPositions.map(pos => {
              const isPositive = pos.gainLossEur >= 0;
              const isDayPositive = pos.dayChangePosEur >= 0;
              const quoteTime = formatQuoteTime(pos.quoteTimestamp, pos.quoteMarketState, pos.quoteSource);
              const currSym = pos.effectiveCurrency === 'USD' ? '$' : '€';

              return (
                <div
                  key={pos.id}
                  className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-3.5 shadow-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{pos.name}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-700 dark:text-slate-300">
                          {pos.symbol}
                        </span>
                        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                          pos.assetType === 'etf'
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                            : pos.assetType === 'crypto'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                            : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        }`}>
                          {pos.assetType.toUpperCase()}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          pos.isPea
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300'
                        }`}>
                          {pos.accountName}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-black text-base text-slate-900 dark:text-white whitespace-nowrap">
                        {pos.currentValPos.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                      </p>
                      <p className={`text-xs font-bold whitespace-nowrap ${isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {isPositive ? '+' : ''}{pos.gainLossEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € ({isPositive ? '+' : ''}{pos.gainLossPercent.toFixed(1)}%)
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-700/70 text-[11px]">
                    <div>
                      <span className="text-slate-400 block">Cours</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {pos.livePrice.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: pos.livePrice < 10 ? 4 : 2 })} {currSym}
                      </span>
                      {quoteTime && (
                        <span className={`block text-[10px] ${quoteTime.isLive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                          {quoteTime.label}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-400 block">PRU · Parts</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {pos.buyPrice.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currSym}
                      </span>
                      <span className="block text-[10px] text-slate-400">
                        {pos.shares.toLocaleString('fr-FR', { maximumFractionDigits: 4 })} parts
                      </span>
                    </div>
                    <div className="text-right flex flex-col items-end justify-between">
                      <div>
                        <span className="text-slate-400 block">Var. 24h</span>
                        <span className={`font-bold ${isDayPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {isDayPositive ? '+' : ''}{pos.dayChangePercent.toFixed(2)} %
                        </span>
                      </div>
                      <div className="flex items-center gap-1 mt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(pos)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-700 dark:hover:text-indigo-400"
                          title="Modifier cette position"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Supprimer la position "${pos.name}" (${pos.symbol}) ?`)) {
                              deleteInvestmentPosition(pos.id);
                            }
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
                          title="Supprimer la position"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-3 px-4">Titre / Symbole</th>
                  <th className="py-3 px-3">Compte</th>
                  <th className="py-3 px-3 text-right">Parts</th>
                  <th className="py-3 px-3 text-right">PRU Achat</th>
                  <th className="py-3 px-3 text-right">Cours Actuel</th>
                  <th className="py-3 px-3 text-right">Valeur Totale</th>
                  <th className="py-3 px-3 text-right">Plus-Value Latente</th>
                  <th className="py-3 px-3 text-right">Var. Jour</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60 font-medium">
                {displayedPositions.map(pos => {
                  const isPositive = pos.gainLossEur >= 0;
                  const isDayPositive = pos.dayChangePosEur >= 0;
                  const quoteTime = formatQuoteTime(pos.quoteTimestamp, pos.quoteMarketState, pos.quoteSource);
                  const currSym = pos.effectiveCurrency === 'USD' ? '$' : '€';

                  return (
                    <tr key={pos.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-750/40 transition-colors">
                      {/* Name & Symbol */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center space-x-2">
                          <span>{pos.name}</span>
                        </div>
                        <div className="flex items-center space-x-1.5 mt-0.5">
                          <span className="font-mono font-bold text-[11px] px-1.5 py-0.2 bg-slate-100 dark:bg-slate-700 rounded text-slate-700 dark:text-slate-300">
                            {pos.symbol}
                          </span>
                          <span className={`text-[10px] font-bold uppercase px-1.5 py-0.2 rounded ${
                            pos.assetType === 'etf'
                              ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                              : pos.assetType === 'crypto'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                              : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                          }`}>
                            {pos.assetType.toUpperCase()}
                          </span>
                        </div>
                      </td>

                      {/* Account envelope badge */}
                      <td className="py-3 px-3">
                        <span className={`inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          pos.isPea
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300'
                        }`}>
                          {pos.accountName}
                        </span>
                      </td>

                      {/* Shares */}
                      <td className="py-3 px-3 text-right font-bold text-slate-800 dark:text-slate-200">
                        {pos.shares.toLocaleString('fr-FR', { maximumFractionDigits: 4 })}
                      </td>

                      {/* Buy Price (PRU) */}
                      <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-400">
                        {pos.buyPrice.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currSym}
                        <div className="text-[10px] text-slate-400">
                          Inv : {pos.investedPos.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} €
                        </div>
                      </td>

                      {/* Current live price + market timestamp */}
                      <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-white">
                        <div>
                          {pos.livePrice.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: pos.livePrice < 10 ? 4 : 2 })} {currSym}
                        </div>
                        {quoteTime && (
                          <div className={`text-[10px] font-medium ${quoteTime.isLive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                            {quoteTime.label}
                          </div>
                        )}
                      </td>

                      {/* Total current value in EUR */}
                      <td className="py-3 px-3 text-right font-black text-slate-900 dark:text-white text-sm">
                        {pos.currentValPos.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                      </td>

                      {/* Gain / Loss */}
                      <td className="py-3 px-3 text-right">
                        <div className={`font-black text-xs ${isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {isPositive ? '+' : ''}{pos.gainLossEur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                        </div>
                        <div className={`text-[10px] font-bold ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {isPositive ? '+' : ''}{pos.gainLossPercent.toFixed(2)} %
                        </div>
                      </td>

                      {/* Day Variation */}
                      <td className="py-3 px-3 text-right">
                        <span className={`inline-flex items-center space-x-0.5 text-[11px] font-bold ${
                          isDayPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}>
                          {isDayPositive ? '+' : ''}{pos.dayChangePercent.toFixed(2)} %
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(pos)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
                            title="Modifier cette position"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Supprimer la position "${pos.name}" (${pos.symbol}) ?`)) {
                                deleteInvestmentPosition(pos.id);
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 transition"
                            title="Supprimer la position"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center mx-auto">
            <TrendingUp className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">
              {activeTab === 'cto'
                ? 'Aucune position sur votre Compte-Titres (CTO)'
                : activeTab === 'crypto'
                ? 'Aucune position crypto'
                : activeTab === 'pea'
                ? 'Aucune position sur votre PEA'
                : 'Aucune position d\'investissement pour le moment'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
              {activeTab === 'cto'
                ? 'Ajoutez vos actions américaines en direct, fractions d\'actions ou obligations non éligibles au PEA.'
                : activeTab === 'crypto'
                ? 'Suivez vos cryptomonnaies détenues sur vos comptes d\'échange ou portefeuilles.'
                : activeTab === 'pea'
                ? 'Commencez à suivre vos ETF indiciels (S&P 500, MSCI World) ou actions européennes éligibles au PEA.'
                : 'Commencez à suivre vos investissements en ajoutant votre première position.'}
            </p>
          </div>

          {/* Quick presets chips */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 max-w-2xl mx-auto">
            {(activeTab === 'cto'
              ? POPULAR_FRENCH_ASSETS.filter(p => p.envelope === 'cto').slice(0, 6)
              : activeTab === 'crypto'
              ? POPULAR_FRENCH_ASSETS.filter(p => p.type === 'crypto')
              : POPULAR_FRENCH_ASSETS.filter(p => p.envelope === 'pea').slice(0, 6)
            ).map(preset => (
              <button
                key={preset.symbol}
                type="button"
                onClick={() => {
                  resetForm();
                  if (activeTab === 'cto' && ctoAccount) setFormAccountId(ctoAccount.id);
                  else if (activeTab === 'pea' && peaAccount) setFormAccountId(peaAccount.id);
                  handleSelectAsset(preset);
                  setShowAddPositionModal(true);
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 dark:bg-slate-700 dark:hover:bg-indigo-950/40 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 hover:text-indigo-600 transition border border-transparent hover:border-indigo-200"
              >
                <Plus className="h-3 w-3" />
                <span>{preset.symbol} ({preset.name})</span>
              </button>
            ))}
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowAddPositionModal(true);
              }}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition"
            >
              + Ajouter ma première ligne
            </button>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT POSITION */}
      {showAddPositionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 rounded-xl">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    {editingPosition ? 'Modifier la position' : 'Ajouter un titre au portefeuille'}
                  </h3>
                  <p className="text-xs text-slate-500">Action, ETF, Crypto (PEA ou CTO)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddPositionModal(false);
                  resetForm();
                }}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1"
              >
                ✕
              </button>
            </div>

            {/* Quick Autocomplete Search */}
            {!editingPosition && (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Rechercher un actif (Ticker, Nom d'action ou ETF)
                </label>
                <div className="relative">
                  <Search className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    value={tickerSearchInput}
                    onChange={e => setTickerSearchInput(e.target.value)}
                    placeholder="Ex: CW8, LVMH, S&P 500, Total, NVDA..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500 dark:text-white"
                  />
                  {isSearching && (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin absolute right-3 top-3 text-indigo-500" />
                  )}
                </div>

                {/* Search Results Dropdown */}
                {searchResults.length > 0 && (
                  <div className="p-1 bg-white dark:bg-slate-850 rounded-xl border border-slate-200 dark:border-slate-700 shadow-lg max-h-48 overflow-y-auto space-y-1">
                    {searchResults.map((item, idx) => (
                      <button
                        key={`${item.symbol}-${idx}`}
                        type="button"
                        onClick={() => handleSelectAsset(item)}
                        className="w-full p-2.5 text-left hover:bg-indigo-50 dark:hover:bg-slate-700/60 rounded-xl flex items-center justify-between text-xs transition border border-transparent hover:border-indigo-200 dark:hover:border-indigo-800"
                      >
                        <div className="flex-1 min-w-0 pr-2">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-900 dark:text-white truncate">{item.name}</span>
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-[11px] bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded flex-shrink-0">
                              {item.symbol}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2 flex-shrink-0">
                          <span className="text-[10px] text-slate-400">{item.exchange}</span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            item.currency === 'USD'
                              ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                              : 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300'
                          }`}>
                            {item.currency || 'EUR'}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Popular chips */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-400 font-medium">Suggestions PEA :</span>
                  {POPULAR_FRENCH_ASSETS.slice(0, 4).map(p => (
                    <button
                      key={p.symbol}
                      type="button"
                      onClick={() => handleSelectAsset(p)}
                      className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-indigo-100 text-slate-700 dark:text-slate-300 hover:text-indigo-700 font-medium transition"
                    >
                      {p.symbol}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Position Form */}
            <form onSubmit={handleSavePosition} className="space-y-4 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Symbole boursier (Ticker) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formSymbol}
                    onChange={e => setFormSymbol(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-mono font-bold dark:text-white"
                    onBlur={handleSymbolBlur}
                    placeholder="Ex: GOOG, CW8.PA, NVDA..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Type d'actif
                  </label>
                  <select
                    value={formAssetType}
                    onChange={e => setFormAssetType(e.target.value as typeof formAssetType)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold dark:text-white"
                  >
                    <option value="etf">ETF (Fonds indiciel)</option>
                    <option value="stock">Action d'entreprise</option>
                    <option value="crypto">Cryptomonnaie</option>
                    <option value="bond">Obligation</option>
                    <option value="other">Autre</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nom complet du titre *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold dark:text-white"
                  placeholder="Ex: Amundi MSCI World Swap UCITS ETF"
                />
              </div>

              {/* Account Selection and Currency Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Compte de détention (PEA / CTO) *
                  </label>
                  {investmentAccounts.length > 0 ? (
                    <select
                      required
                      value={formAccountId}
                      onChange={e => setFormAccountId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200"
                    >
                      {investmentAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.subType?.toUpperCase() || acc.type.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="p-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex justify-between items-center">
                      <span>Aucun compte</span>
                      <button
                        type="button"
                        onClick={() => setShowAddAccountModal(true)}
                        className="font-bold underline"
                      >
                        + Créer
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Devise de cotation
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900/60 rounded-xl border border-slate-300 dark:border-slate-600">
                    <button
                      type="button"
                      onClick={() => setFormCurrency('EUR')}
                      className={`py-1.5 text-xs font-bold rounded-lg transition ${
                        formCurrency === 'EUR'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      EUR (€)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormCurrency('USD')}
                      className={`py-1.5 text-xs font-bold rounded-lg transition ${
                        formCurrency === 'USD'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      USD ($)
                    </button>
                  </div>
                </div>
              </div>

              {/* PEA Eligibility Warning if US equity selected on PEA */}
              {(() => {
                const acc = accounts.find(a => a.id === formAccountId);
                const isPea = acc?.subType === 'pea' || acc?.name.toLowerCase().includes('pea');
                const sym = formSymbol.toUpperCase();
                const isUsDirectStock = formAssetType === 'stock' && (
                  formCurrency === 'USD' ||
                  ['GOOG', 'GOOGL', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'TSLA', 'NFLX', '4G00G', 'ABEC'].some(t => sym.includes(t)) ||
                  ['alphabet', 'google', 'apple', 'microsoft', 'nvidia', 'amazon', 'tesla'].some(n => formName.toLowerCase().includes(n)) ||
                  (!sym.endsWith('.PA') && !sym.endsWith('.AS') && !sym.endsWith('.DE'))
                );
                if (isPea && isUsDirectStock) {
                  return (
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 rounded-xl text-xs space-y-1.5">
                      <div className="flex items-center space-x-1.5 font-bold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>Rappel réglementaire : Action américaine & PEA</span>
                      </div>
                      <p className="text-amber-800/90 dark:text-amber-300/90 text-[11px] leading-relaxed">
                        Les actions américaines en direct (Alphabet/Google, Apple, Microsoft...) ne sont <strong>pas éligibles au PEA</strong> en droit fiscal français.
                      </p>
                      <div className="text-[11px] text-amber-900 dark:text-amber-200 space-y-0.5 pl-1 border-l-2 border-amber-300 dark:border-amber-700">
                        <p>• <strong>Sur CTO :</strong> Vous pouvez acheter cette action en direct (en USD ou EUR).</p>
                        <p>• <strong>Sur PEA :</strong> Privilégiez un ETF synthétique éligible (ex: <strong>PE500</strong>, <strong>ESE</strong> ou <strong>PUST</strong>).</p>
                      </div>
                    </div>
                  );
                }
                return null;
              })()}

              {/* Numbers: Shares, BuyPrice, CurrentPrice */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nombre de parts *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    required
                    value={formShares}
                    onChange={e => setFormShares(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold dark:text-white"
                    placeholder="Ex: 10 ou 15.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    PRU d'achat ({formCurrency}) *
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={formBuyPrice}
                    onChange={e => setFormBuyPrice(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold dark:text-white"
                    placeholder="Prix moyen d'achat"
                  />
                  {parseFloat(formBuyPrice) > 0 && (
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                      {formCurrency === 'USD'
                        ? `≈ ${(parseFloat(formBuyPrice) / (usdRate || 1.08)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
                        : `≈ ${(parseFloat(formBuyPrice) * (usdRate || 1.08)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`
                      }
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Cours actuel ({formCurrency})
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    value={formCurrentPrice}
                    onChange={e => setFormCurrentPrice(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400"
                    placeholder="Cours temps réel"
                  />
                  {parseFloat(formCurrentPrice) > 0 && (
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                      {formCurrency === 'USD'
                        ? `≈ ${(parseFloat(formCurrentPrice) / (usdRate || 1.08)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € (1€ = ${(usdRate || 1.08).toFixed(2)}$)`
                        : `≈ ${(parseFloat(formCurrentPrice) * (usdRate || 1.08)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ (1€ = ${(usdRate || 1.08).toFixed(2)}$)`
                      }
                    </p>
                  )}
                </div>
              </div>

              {/* Real-time Calculation Summary inside modal */}
              {parseFloat(formShares) > 0 && parseFloat(formBuyPrice) > 0 && (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
                  <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                    <span>Montant total investi :</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {(parseFloat(formShares) * parseFloat(formBuyPrice)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {formCurrency}
                      {formCurrency === 'USD' && (
                        <span className="text-slate-400 dark:text-slate-500 font-normal ml-1">
                          (≈ {((parseFloat(formShares) * parseFloat(formBuyPrice)) / (usdRate || 1.08)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €)
                        </span>
                      )}
                    </span>
                  </div>
                  {parseFloat(formCurrentPrice) > 0 && (
                    <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                      <span>Valeur actuelle :</span>
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">
                        {(parseFloat(formShares) * parseFloat(formCurrentPrice)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {formCurrency}
                        {formCurrency === 'USD' && (
                          <span className="text-slate-400 dark:text-slate-500 font-normal ml-1">
                            (≈ {((parseFloat(formShares) * parseFloat(formCurrentPrice)) / (usdRate || 1.08)).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €)
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Note / Objectif (optionnel)
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold dark:text-white"
                  placeholder="Ex: DCA mensuel, horizon 10 ans..."
                />
              </div>

              <div className="flex justify-end space-x-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddPositionModal(false);
                    resetForm();
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition"
                >
                  {editingPosition ? 'Enregistrer les modifications' : 'Ajouter au portefeuille'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: MANAGE / ADD / EDIT / LINK INVESTMENT ACCOUNT */}
      {showAddAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 rounded-xl">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">
                    {editingAccount ? `Gérer le compte : ${editingAccount.name}` : 'Compte d\'investissement'}
                  </h3>
                  <p className="text-xs text-slate-500">PEA, CTO ou Compte Crypto</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddAccountModal(false);
                  resetAccountForm();
                }}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1"
              >
                ✕
              </button>
            </div>

            {/* Mode Selector for New Account (Create vs Link Existing) */}
            {!editingAccount && (
              <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-900/50 rounded-xl text-xs font-bold text-center">
                <button
                  type="button"
                  onClick={() => setAccountModalTab('create')}
                  className={`py-1.5 rounded-lg transition ${accountModalTab === 'create' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs' : 'text-slate-500'}`}
                >
                  Nouveau compte
                </button>
                <button
                  type="button"
                  onClick={() => setAccountModalTab('link_existing')}
                  className={`py-1.5 rounded-lg transition ${accountModalTab === 'link_existing' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs' : 'text-slate-500'}`}
                >
                  Associer un compte existant
                </button>
              </div>
            )}

            <form onSubmit={handleSaveAccount} className="space-y-3.5">
              {/* If linking existing account */}
              {!editingAccount && accountModalTab === 'link_existing' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Sélectionner le compte existant dans Pathly *
                  </label>
                  <select
                    required
                    value={selectedExistingAccId}
                    onChange={e => {
                      const id = e.target.value;
                      setSelectedExistingAccId(id);
                      const acc = accounts.find(a => a.id === id);
                      if (acc) {
                        setAccName(acc.name);
                        setAccBankName(acc.bankName || '');
                        setAccCashBalance((acc.cashBalance ?? acc.balance).toString());
                        if (acc.name.toLowerCase().includes('pea')) setAccSubType('pea');
                        else if (acc.name.toLowerCase().includes('cto')) setAccSubType('cto');
                        else if (acc.type === 'crypto') setAccSubType('crypto');
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold dark:text-white"
                  >
                    <option value="">-- Choisir un compte existant --</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.type}) - {a.balance.toFixed(2)} €
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Envelope Type */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Type d'enveloppe fiscale *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAccSubType('pea');
                      if (!accName || accName.includes('CTO') || accName.includes('Crypto')) setAccName('PEA BoursoBank');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                      accSubType === 'pea'
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div>PEA</div>
                    <div className="text-[10px] font-normal text-slate-500 mt-0.5">Plafond 150k€</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAccSubType('cto');
                      if (!accName || accName.includes('PEA') || accName.includes('Crypto')) setAccName('CTO Trade Republic');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                      accSubType === 'cto'
                        ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div>CTO</div>
                    <div className="text-[10px] font-normal text-slate-500 mt-0.5">Sans plafond</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAccSubType('crypto');
                      if (!accName || accName.includes('PEA') || accName.includes('CTO')) setAccName('Portefeuille Crypto');
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                      accSubType === 'crypto'
                        ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div>Crypto</div>
                    <div className="text-[10px] font-normal text-slate-500 mt-0.5">Ledger / Exchange</div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nom du compte *
                </label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={e => setAccName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold dark:text-white"
                  placeholder="Ex: PEA BoursoBank, Fortuneo, Bourse Direct..."
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Établissement / Courtier
                </label>
                <input
                  type="text"
                  value={accBankName}
                  onChange={e => setAccBankName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold dark:text-white"
                  placeholder="Ex: BoursoBank, Trade Republic, Bourse Direct, Fortuneo..."
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Poche espèces (€)
                    <span className="block text-[10px] text-slate-400 font-normal">Liquidités non investies</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={accCashBalance}
                    onChange={e => setAccCashBalance(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold dark:text-white"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Versements cumulés (€)
                    <span className="block text-[10px] text-slate-400 font-normal">Pour le plafond des 150k€</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={accTotalDeposits}
                    onChange={e => setAccTotalDeposits(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-bold dark:text-white"
                    placeholder="Total versé"
                  />
                </div>
              </div>

              {accSubType === 'pea' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date d'ouverture du PEA
                    <span className="block text-[10px] text-slate-400 font-normal">Nécessaire pour le calcul exact des 5 ans d'ancienneté fiscale</span>
                  </label>
                  <input
                    type="date"
                    value={accOpeningDate}
                    onChange={e => setAccOpeningDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-xl text-xs font-semibold dark:text-white"
                  />
                </div>
              )}

              {/* Automatic valuation synchronization checkbox */}
              <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/40 rounded-xl border border-indigo-100 dark:border-indigo-900/60">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoSyncBalance}
                    onChange={e => setAutoSyncBalance(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500 mt-0.5 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-indigo-950 dark:text-indigo-200 block">
                      Relier la valeur du compte dans Pathly au portefeuille
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                      Le solde du compte dans Pathly prendra automatiquement la valeur globale (Titres détenus + Poche espèces).
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddAccountModal(false);
                    resetAccountForm();
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 rounded-xl transition"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition"
                >
                  {editingAccount ? 'Enregistrer les modifications' : 'Ajouter le compte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
