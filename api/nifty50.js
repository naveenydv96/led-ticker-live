export default async function handler(req, res) {
  const symbols = [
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

  async function fetchQuote(yahooSymbol, displaySymbol) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=1d`;
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      if (!response.ok) return null;
      const data = await response.json();
      const meta = data?.chart?.result?.[0]?.meta;
      if (!meta) return null;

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
      return null;
    }
  }

  try {
    const [indexData, ...stockResults] = await Promise.all([
      fetchQuote("^NSEI", "NIFTY 50"),
      ...symbols.map((sym) => fetchQuote(`${sym}.NS`, sym))
    ]);

    const stocks = stockResults.filter(Boolean);

    // Cache on Vercel edge for 10 seconds to stay fast and avoid rate limits
    res.setHeader("Cache-Control", "s-maxage=10, stale-while-revalidate=5");
    res.status(200).json({
      index: indexData,
      stocks,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch Nifty 50 data" });
  }
}
