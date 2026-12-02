async function fetchCoinbaseCryptoQuote(symbol) {
  if (!/^[A-Z0-9]+-(USD|EUR)$/.test(symbol)) return null;
  try {
    const response = await fetch(`https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/stats`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'Pathly/1.0',
        'Accept': 'application/json',
      }
    });
    if (!response.ok) return null;
    const stats = await response.json();
    const price = parseFloat(stats.last);
    if (!Number.isFinite(price) || price <= 0) return null;
    const open24h = parseFloat(stats.open);
    const previousClose = Number.isFinite(open24h) && open24h > 0 ? open24h : price;
    const change = price - previousClose;
    const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;
    const currency = symbol.endsWith('-EUR') ? 'EUR' : 'USD';

    return {
      symbol,
      price,
      previousClose,
      change: Math.round(change * 1000000) / 1000000,
      changePercent: Math.round(changePercent * 100) / 100,
      currency,
      name: symbol,
      timestamp: Math.floor(Date.now() / 1000),
      marketState: 'REGULAR',
      exchange: 'Coinbase 24/7',
      source: 'Coinbase',
    };
  } catch {
    return null;
  }
}

async function fetchYahooQuote(symbol) {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/json',
  };

  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1m&range=1d&includePrePost=false&_=${Date.now()}`;
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000), headers });
      if (!response.ok) continue;

      const data = await response.json();
      const result = data.chart?.result?.[0];
      const meta = result?.meta;
      if (!meta) continue;

      // Prefer regularMarketPrice; fallback to last non-null 1m intraday close
      const closes = result?.indicators?.quote?.[0]?.close || [];
      let lastIntradayClose = null;
      for (let i = closes.length - 1; i >= 0; i--) {
        if (typeof closes[i] === 'number' && Number.isFinite(closes[i]) && closes[i] > 0) {
          lastIntradayClose = closes[i];
          break;
        }
      }

      const price = typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
        ? meta.regularMarketPrice
        : lastIntradayClose;
      if (typeof price !== 'number' || !Number.isFinite(price)) continue;

      const previousClose = (typeof meta.previousClose === 'number' && meta.previousClose > 0)
        ? meta.previousClose
        : (typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0 ? meta.chartPreviousClose : price);

      const change = price - previousClose;
      const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;

      const nowSec = Math.floor(Date.now() / 1000);
      const regularPeriod = meta.currentTradingPeriod?.regular;
      let marketState = meta.marketState || '';
      if (!marketState && regularPeriod) {
        if (nowSec >= regularPeriod.start && nowSec <= regularPeriod.end) {
          marketState = 'REGULAR';
        } else {
          marketState = 'CLOSED';
        }
      }

      return {
        symbol,
        price,
        previousClose,
        change: Math.round(change * 1000000) / 1000000,
        changePercent: Math.round(changePercent * 100) / 100,
        currency: meta.currency || 'EUR',
        name: meta.shortName || meta.longName || symbol,
        timestamp: meta.regularMarketTime || nowSec,
        marketState: marketState || 'CLOSED',
        exchange: meta.exchangeName || meta.fullExchangeName || '',
        source: 'Yahoo',
      };
    } catch (err) {
      console.error(`Error fetching quote for ${symbol} from ${host}:`, err.message);
    }
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { symbols } = req.query;
  if (typeof symbols !== 'string' || symbols.length > 660) {
    return res.status(400).json({ error: 'Invalid symbols parameter' });
  }
  const symbolList = [...new Set(symbols.split(',').map(s => s.trim().toUpperCase()))];
  if (symbolList.length === 0 || symbolList.length > 20 || symbolList.some(s => !/^[A-Z0-9^=.-]{1,32}$/.test(s))) {
    return res.status(400).json({ error: 'Provide 1 to 20 valid ticker symbols' });
  }

  const quotes = {};

  await Promise.allSettled(
    symbolList.map(async (symbol) => {
      // Use real-time 24/7 Coinbase spot/stats API for crypto pairs, fallback to Yahoo Finance
      const cryptoQuote = await fetchCoinbaseCryptoQuote(symbol);
      if (cryptoQuote) {
        quotes[symbol] = cryptoQuote;
        return;
      }

      const yahooQuote = await fetchYahooQuote(symbol);
      if (yahooQuote) {
        quotes[symbol] = yahooQuote;
      }
    })
  );

  return res.status(200).json({ quotes, fetchedAt: Math.floor(Date.now() / 1000) });
}
