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

  const bankNiftySymbols = [
    "HDFCBANK", "ICICIBANK", "SBIN", "KOTAKBANK", "AXISBANK",
    "PNB", "UNIONBANK", "BANKBARODA", "CANBK", "FEDERALBNK",
    "AUBANK", "IDFCFIRSTB", "INDUSINDBK", "YESBANK"
  ];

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
    { symbol: "^CNXFIN", name: "NIFTY FIN SERV" }
  ];

  function getExchangeDate(unixSec, gmtOffsetSec) {
    const d = new Date((unixSec + (gmtOffsetSec || 0)) * 1000);
    return (
      d.getUTCFullYear() + "-" +
      String(d.getUTCMonth() + 1).padStart(2, "0") + "-" +
      String(d.getUTCDate()).padStart(2, "0")
    );
  }

  async function fetchQuote(yahooSymbol, displaySymbol) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=5d`;
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!response.ok) return null;

      const data = await response.json();
      const result = data?.chart?.result?.[0];
      const meta = result?.meta;
      if (!meta || meta.regularMarketPrice == null) return null;

      const price = meta.regularMarketPrice;
      const gmtOffset = meta.gmtoffset ?? 19800; // Default IST (+5:30)
      const marketDate = meta.regularMarketTime
        ? getExchangeDate(meta.regularMarketTime, gmtOffset)
        : null;

      const timestamps = result?.timestamp || [];
      const closes = result?.indicators?.quote?.[0]?.close || [];

      // 1. Prioritize official exchange previousClose first
      let prevClose = meta.previousClose || null;

      // 2. Fallback to the most recent valid candle strictly before today's date
      if (prevClose == null && marketDate && timestamps.length > 0) {
        for (let i = timestamps.length - 1; i >= 0; i--) {
          if (closes[i] == null) continue;
          const candleDate = getExchangeDate(timestamps[i], gmtOffset);
          if (candleDate < marketDate) {
            prevClose = closes[i];
            break;
          }
        }
      }

      // 3. Last resort fallback
      if (prevClose == null) {
        prevClose = meta.chartPreviousClose;
      }

      const dayHigh = meta.regularMarketDayHigh || null;
      const dayLow = meta.regularMarketDayLow || null;
      const change = price - prevClose;
      const changePct = prevClose ? (change / prevClose) * 100 : 0;

      return {
        symbol: displaySymbol,
        price: Number(price.toFixed(2)),
        prevClose: Number(prevClose.toFixed(2)),
        change: Number(change.toFixed(2)),
        changePct: Number(changePct.toFixed(2)),
        isDayHigh: Boolean(dayHigh && dayHigh > 0 && price >= dayHigh * 0.997),
        isDayLow: Boolean(dayLow && dayLow > 0 && price <= dayLow * 1.003)
      };
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  async function fetchInBatches(tasks, batchSize = 20) {
    const results = [];
    for (let i = 0; i < tasks.length; i += batchSize) {
      const batch = tasks.slice(i, i + batchSize);
      const batchRes = await Promise.all(batch.map((fn) => fn()));
      results.push(...batchRes);
    }
    return results;
  }

  try {
    const uniqueStocks = [...new Set([...nifty50Symbols, ...bankNiftySymbols])];

    const indexTasks = [
      () => fetchQuote("^NSEI", "NIFTY 50"),
      () => fetchQuote("^BSESN", "SENSEX"),
      () => fetchQuote("^NSEBANK", "BANKNIFTY"),
      () => fetchQuote("^NSEMDCP50", "MIDCAP 50"),
      () => fetchQuote("^INDIAVIX", "INDIA VIX"),
      () => fetchQuote("CL=F", "WTI CRUDE"),
      () => fetchQuote("INR=X", "USDINR")
    ];

    const stockTasks = uniqueStocks.map((sym) => () => fetchQuote(`${sym}.NS`, sym));
    const sectorTasks = sectorDefinitions.map((sec) => () => fetchQuote(sec.symbol, sec.name));

    const allTasks = [...indexTasks, ...stockTasks, ...sectorTasks];
    const allResults = await fetchInBatches(allTasks, 20);

    const [niftyIndex, sensexIndex, bankNiftyIndex, midcap50Index, vixIndex, wtiCrude, usdInr] =
      allResults.slice(0, indexTasks.length);

    const stockResults = allResults.slice(indexTasks.length, indexTasks.length + stockTasks.length);
    const sectorResults = allResults.slice(indexTasks.length + stockTasks.length);

    let crudeMcx = null;
    if (wtiCrude && usdInr) {
      crudeMcx = {
        symbol: "CRUDE OIL MCX",
        price: Math.round(wtiCrude.price * usdInr.price),
        change: Number((wtiCrude.change * usdInr.price).toFixed(2)),
        changePct: wtiCrude.changePct,
        isDayHigh: wtiCrude.isDayHigh,
        isDayLow: wtiCrude.isDayLow,
        prefix: "₹"
      };
    } else if (wtiCrude) {
      crudeMcx = { ...wtiCrude, symbol: "CRUDE OIL (WTI)", prefix: "$" };
    }

    const allIndices = [
      niftyIndex,
      sensexIndex,
      bankNiftyIndex,
      midcap50Index,
      crudeMcx,
      vixIndex
    ].filter(Boolean);

    const stockMap = new Map();
    stockResults.filter(Boolean).forEach((item) => stockMap.set(item.symbol, item));

    res.setHeader("Cache-Control", "s-maxage=4, stale-while-revalidate=2");
    res.status(200).json({
      indices: {
        nifty50: niftyIndex,
        banknifty: bankNiftyIndex
      },
      allIndices,
      nifty50: nifty50Symbols.map((s) => stockMap.get(s)).filter(Boolean),
      banknifty: bankNiftySymbols.map((s) => stockMap.get(s)).filter(Boolean),
      sectors: sectorResults.filter(Boolean),
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch market data" });
  }
}
