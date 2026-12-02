export default async function handler(req, res) {
  const nifty50Symbols = [
    "HDFCBANK", "ICICIBANK", "RELIANCE", "BHARTIARTL", "LT",
    "SBIN", "INFY", "AXISBANK", "KOTAKBANK", "BAJFINANCE",
    "M&M", "ITC", "ETERNAL", "TCS", "SUNPHARMA",
    "TITAN", "HINDUNILVR", "MARUTI", "BSE", "NTPC",
    "ADANIPORTS", "TATASTEEL", "ULTRACEMCO", "BEL", "HCLTECH",
    "SHRIRAMFIN", "HINDALCO", "JSWSTEEL", "INDIGO", "POWERGRID",
    "ASIANPAINT", "GRASIM", "BAJAJ-AUTO", "TECHM", "BAJAJFINSV",
    "EICHERMOT", "TRENT", "COALINDIA", "NESTLEIND", "ADANIENT",
    "APOLLOHOSP", "ONGC", "DRREDDY", "SBILIFE", "CIPLA",
    "JIOFIN", "MAXHEALTH", "TATACONSUM", "HDFCLIFE", "TMPV"
  ];

  // All 14 Nifty Bank constituents
  const bankNiftySymbols = [
    "HDFCBANK", "ICICIBANK", "SBIN", "KOTAKBANK", "AXISBANK",
    "PNB", "UNIONBANK", "BANKBARODA", "CANBK", "FEDERALBNK",
    "AUBANK", "IDFCFIRSTB", "INDUSINDBK", "YESBANK"
  ];

  // 12 major NSE Sectoral Indices on Yahoo Finance
  const sectorDefinitions = [
    { symbol: "^NSEBANK", name: "NIFTY BANK" },
    { symbol: "^CNXIT", name: "NIFTY IT" },
    { symbol: "^CNXAUTO", name: "NIFTY AUTO" },
    { symbol: "^CNXPHARMA", name: "NIFTY PHARMA" },
    { symbol: "^CNXMETAL", name: "NIFTY METAL" },
    { symbol: "^CNXFMCG", name: "NIFTY FMCG" },
    { symbol: "^CNXREALTY", name: "NIFTY REALTY" },
    { symbol: "^CNXENERGY", name: "NIFTY ENERGY" },
    { symbol: "^CNXPSUBANK", name: "NIFTY PSU BANK" },
    { symbol: "^CNXINFRA", name: "NIFTY INFRA" },
    { symbol: "^CNXMEDIA", name: "NIFTY MEDIA" },
    { symbol: "^CNXFIN", fallback: "NIFTY_FIN_SERVICE.NS", name: "NIFTY FIN SERV" }
  ];

  async function fetchQuote(yahooSymbol, displaySymbol, fallbackSymbol = null) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=1d`;
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      if (!response.ok) {
        return fallbackSymbol ? fetchQuote(fallbackSymbol, displaySymbol) : null;
      }
      const data = await response.json();
      const meta = data?.chart?.result?.[0]?.meta;
      if (!meta || meta.regularMarketPrice == null) {
        return fallbackSymbol ? fetchQuote(fallbackSymbol, displaySymbol) : null;
      }

      const price = meta.regularMarketPrice;
      const prevClose = meta.chartPreviousClose || meta.previousClose;
      const change = price - prevClose;
      const changePct = prevClose ? (change / prevClose) * 100 : 0;

      return {
        symbol: displaySymbol,
        price: Number(price.toFixed(2)),
        change: Number(change.toFixed(2)),
        changePct: Number(changePct.toFixed(2))
      };
    } catch {
      return fallbackSymbol ? fetchQuote(fallbackSymbol, displaySymbol) : null;
    }
  }

  try {
    // Deduplicate stocks so overlapping banks are fetched only once
    const uniqueStocks = [...new Set([...nifty50Symbols, ...bankNiftySymbols])];

    const [niftyIndex, bankNiftyIndex, stockResults, sectorResults] = await Promise.all([
      fetchQuote("^NSEI", "NIFTY 50"),
      fetchQuote("^NSEBANK", "BANKNIFTY"),
      Promise.all(uniqueStocks.map((sym) => fetchQuote(`${sym}.NS`, sym))),
      Promise.all(sectorDefinitions.map((sec) => fetchQuote(sec.symbol, sec.name, sec.fallback)))
    ]);

    const stockMap = new Map();
    stockResults.filter(Boolean).forEach((item) => stockMap.set(item.symbol, item));

    const nifty50 = nifty50Symbols.map((s) => stockMap.get(s)).filter(Boolean);
    const banknifty = bankNiftySymbols.map((s) => stockMap.get(s)).filter(Boolean);
    const sectors = sectorResults.filter(Boolean);

    res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=10");
    res.status(200).json({
      indices: {
        nifty50: niftyIndex,
        banknifty: bankNiftyIndex
      },
      nifty50,
      banknifty,
      sectors,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch market data" });
  }
}
