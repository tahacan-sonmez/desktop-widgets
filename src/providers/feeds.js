//
// Dış veri kaynakları: hisse senedi, kripto, döviz ve RSS haberleri.
// Hepsi anahtarsız/ücretsiz uç noktalar kullanır.
//

import { httpGet, httpGetJson, memoize } from './util.js';

// ---------------------------------------------------------------- Hisse

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart';

async function quote(symbol) {
    const url = `${YAHOO}/${encodeURIComponent(symbol)}?range=1mo&interval=1d`;
    const data = await httpGetJson(url, { Accept: 'application/json' });

    const result = data.chart?.result?.[0];
    if (!result)
        throw new Error(`Sembol bulunamadı: ${symbol}`);

    const meta = result.meta ?? {};
    const closes = (result.indicators?.quote?.[0]?.close ?? []).filter(v => v !== null);
    const price = meta.regularMarketPrice ?? closes[closes.length - 1] ?? null;
    const previous = meta.chartPreviousClose ?? meta.previousClose ?? closes[closes.length - 2] ?? null;

    const change = (price !== null && previous !== null) ? price - previous : null;

    return {
        symbol: meta.symbol ?? symbol,
        name: meta.longName ?? meta.shortName ?? symbol,
        currency: meta.currency ?? '',
        price,
        previousClose: previous,
        change,
        changePercent: (change !== null && previous) ? (change / previous) * 100 : null,
        marketState: meta.marketState ?? '',
        // Kıvılcım grafiği için son 30 kapanış.
        sparkline: closes.slice(-30),
    };
}

export const stocks = memoize(300, async ({ symbols } = {}) => {
    const list = (symbols && symbols.length)
        ? symbols
        : ['AAPL', 'MSFT', 'NVDA', 'XU100.IS'];

    const settled = await Promise.allSettled(list.map(quote));
    return settled.map((r, i) => r.status === 'fulfilled'
        ? r.value
        : { symbol: list[i], error: r.reason.message });
});

// ---------------------------------------------------------------- Kripto

export const crypto = memoize(180, async ({ ids } = {}) => {
    const list = (ids && ids.length) ? ids : ['bitcoin', 'ethereum', 'solana'];
    const url = 'https://api.coingecko.com/api/v3/simple/price' +
        `?ids=${list.join(',')}&vs_currencies=usd,try&include_24hr_change=true`;

    const data = await httpGetJson(url);
    return list.map(id => ({
        id,
        usd: data[id]?.usd ?? null,
        try: data[id]?.try ?? null,
        change24h: data[id]?.usd_24h_change ?? null,
    }));
});

// ---------------------------------------------------------------- Döviz

export const currency = memoize(1800, async ({ base = 'USD', targets } = {}) => {
    const to = (targets && targets.length) ? targets : ['TRY', 'EUR', 'GBP'];
    const url = `https://api.frankfurter.app/latest?from=${base}&to=${to.join(',')}`;
    const data = await httpGetJson(url);
    return {
        base: data.base ?? base,
        date: data.date ?? null,
        rates: Object.entries(data.rates ?? {}).map(([code, rate]) => ({ code, rate })),
    };
});

// ---------------------------------------------------------------- Haberler

function decodeEntities(text) {
    return text
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;|&apos;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
        .replace(/&amp;/g, '&')
        .replace(/<[^>]+>/g, '')
        .trim();
}

function tag(block, name) {
    const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
    return match ? decodeEntities(match[1]) : null;
}

/** RSS 2.0 ve Atom'u kapsayan kasıtlı olarak küçük bir ayrıştırıcı. */
function parseFeed(xml) {
    const isAtom = /<feed[\s>]/i.test(xml);
    const itemTag = isAtom ? 'entry' : 'item';
    const blocks = xml.match(new RegExp(`<${itemTag}[\\s>][\\s\\S]*?</${itemTag}>`, 'gi')) ?? [];

    return blocks.slice(0, 20).map(block => {
        let link = tag(block, 'link');
        if (isAtom && !link) {
            const href = block.match(/<link[^>]*href="([^"]+)"/i);
            link = href ? href[1] : null;
        }
        const dateText = tag(block, 'pubDate') ?? tag(block, 'updated') ?? tag(block, 'published');
        const published = dateText ? Date.parse(dateText) : NaN;

        return {
            title: tag(block, 'title'),
            link,
            summary: (tag(block, 'description') ?? tag(block, 'summary') ?? '').slice(0, 240),
            published: Number.isNaN(published) ? null : published,
        };
    }).filter(item => item.title);
}

export const news = memoize(600, async ({ feeds } = {}) => {
    const urls = (feeds && feeds.length) ? feeds : [
        'https://feeds.bbci.co.uk/turkce/rss.xml',
        'https://news.google.com/rss?hl=tr&gl=TR&ceid=TR:tr',
    ];

    const settled = await Promise.allSettled(urls.map(async url => {
        const xml = await httpGet(url, { Accept: 'application/rss+xml, application/xml, text/xml' });
        const source = tag(xml.slice(0, 4000), 'title') ?? new URL(url).hostname;
        return parseFeed(xml).map(item => ({ ...item, source }));
    }));

    const items = settled
        .filter(r => r.status === 'fulfilled')
        .flatMap(r => r.value)
        .sort((a, b) => (b.published ?? 0) - (a.published ?? 0));

    const errors = settled
        .filter(r => r.status === 'rejected')
        .map(r => r.reason.message);

    return { items: items.slice(0, 30), errors };
});
