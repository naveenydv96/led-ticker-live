export default async function handler(request, response) {
  const indices = [
    { name: 'NIFTY', ticker: '^NSEI' },
    { name: 'SENSEX', ticker: '^BSESN' },
    { name: 'BANKNIFTY', ticker: '^NSEBANK' }
  ];

  const nifty50 = [
    'ADANIENT', 'ADANIPORTS', 'APOLLOHOSP', 'ASIANPAINT', 'AXISBANK',
    'BAJAJ-AUTO', 'BAJFINANCE', 'BAJAJFINSV', 'BEL', 'BHARTIARTL',
    'CIPLA', 'COALINDIA', 'DRREDDY', 'EICHERMOT', 'ETERNAL',
    'GRASIM', 'HCLTECH', 'HDFCBANK', 'HDFCLIFE', 'HINDALCO',
    'HINDUNILVR', 'ICICIBANK', 'INDIGO', 'INFY', 'ITC',
    'JIOFIN', 'JSWSTEEL', 'KOTAKBANK', 'LT', 'M&M',
    'MARUTI', 'MAXHEALTH', 'NESTLEIND', 'NTPC', 'ONGC',
    'POWERGRID', 'RELIANCE', 'SBILIFE', 'SBIN', 'SHRIRAMFIN',
    'SUNPHARMA', 'TATACONSUM', 'TATAMOTORS', 'TATASTEEL', 'TCS',
    'TECHM', 'TITAN', 'TRENT', 'ULTRACEMCO', 'WIPRO'
  ].map((sym) => ({ name: sym, ticker: `${sym}.NS` }));

  const fetchWithTimeout = async (url, ms = 3500) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        }
      });
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchQuote = async (item, useBackup = false) => {
    const hosts = useBackup
      ? ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']
      : ['query1.finance.yahoo.com'];

    for (const host of hosts) {
      try {
        const encoded = encodeURIComponent(item.ticker);
        const res = await fetchWithTimeout(
          `https://${host}/v8/finance/chart/${encoded}?ts=${Date.now()}`,
          3500
        );
        if (!res.ok) continue;

        const data = await res.json();
        const meta = data?.chart?.result?.[0]?.meta;
        const price = meta?.regularMarketPrice;
        const previousClose = meta?.chartPreviousClose ?? meta?.previousClose;
        if (price == null || !previousClose) continue;

        const priceChange = price - previousClose;
        const percentNum = (priceChange / previousClose) * 100;

        return { name: item.name, price, priceChange, percentNum };
      } catch {
        continue;
      }
    }
    return null;
  };

  const formatItem = (item) => {
    const pct = item.percentNum.toFixed(2);
    let trend = '';
    let color = '#FFFFFF';
    let percentDisplay = '(0.00%)';

    if (item.priceChange > 0) {
      trend = '▲';
      color = '#00FF00';
      percentDisplay = `(+${pct}%)`;
    } else if (item.priceChange < 0) {
      trend = '▼';
      color = '#FF0000';
      percentDisplay = `(${pct}%)`;
    }

    return `<span style="color: ${color};">${item.name} ${item.price.toFixed(2)} ${trend} ${percentDisplay}</span>`;
  };

  try {
    const [indexSettled, stockSettled] = await Promise.all([
      Promise.allSettled(indices.map((idx) => fetchQuote(idx, true))),
      Promise.allSettled(nifty50.map((stk) => fetchQuote(stk, false)))
    ]);

    const validIndices = indexSettled
      .map((r) => (r.status === 'fulfilled' ? r.value : null))
      .filter(Boolean);

    const validStocks = stockSettled
      .map((r) => (r.status === 'fulfilled' ? r.value : null))
      .filter(Boolean)
      .sort((a, b) => b.percentNum - a.percentNum);

    const top3 = validStocks.slice(0, 3);
    const bottom3 = validStocks.slice(-3).reverse();

    const finalFeed = [...validIndices, ...top3, ...bottom3].map(formatItem);
    const separator = ' &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ';
    const singleText = finalFeed.length
      ? finalFeed.join(separator) + separator
      : '<span style="color: #FFFFFF;">MARKET DATA LOADING...</span>' + separator;

    const htmlDesign = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Geist+Mono:wght@700&family=Geist:wght@700&display=swap');

            body {
              background-color: black;
              color: white;
              font-family: 'Geist', 'Geist Mono', sans-serif;
              font-variant-numeric: tabular-nums;
              font-weight: 700;
              font-size: 50px;
              margin: 0;
              height: 100vh;
              display: flex;
              align-items: center;
              overflow: hidden;
              white-space: nowrap;
            }
            .ticker-wrap {
              display: flex;
              width: max-content;
              animation: ticker 30s linear infinite;
            }
            .ticker-item {
              display: flex;
              align-items: center;
              flex-shrink: 0;
            }
            @keyframes ticker {
              0% { transform: translateX(0); }
              100% { transform: translateX(-50%); }
            }
          </style>
        </head>
        <body>
          <div class="ticker-wrap">
            <div class="ticker-item">${singleText}</div>
            <div class="ticker-item">${singleText}</div>
          </div>
        </body>
      </html>
    `;

    response.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    response.setHeader('Content-Type', 'text/html');
    response.status(200).send(htmlDesign);
  } catch (error) {
    response
      .status(500)
      .send(`<html><body style='background:black;color:red;font-size:30px;'>ERROR: ${error.message}</body></html>`);
  }
}
