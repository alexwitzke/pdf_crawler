const axios = require('axios');
const cheerio = require('cheerio');

/**
 * Durchsucht eine URL nach PDF-Links.
 * @param {string} url - Die zu crawlende Webseite
 * @returns {Promise<string[]>} - Liste von gefundenen PDF-URLs
 */
async function findPdfLinks(url, { throwOnError = false } = {}) {
    try {
        const { data } = await axios.get(url);
        const $ = cheerio.load(data);
        const pdfLinks = new Set();

        $('a').each((_, element) => {
            const href = $(element).attr('href');
            if (href) {
                const normalizedHref = href.split('#')[0].split('?')[0];
                if (normalizedHref.toLowerCase().endsWith('.pdf')) {
                    const absoluteUrl = new URL(href, url).href;
                    pdfLinks.add(absoluteUrl);
                }
            }
        });

        return [...pdfLinks];
    } catch (error) {
        console.error(`Fehler beim Crawlen von ${url}:`, error.message);
        if (throwOnError) throw error;
        return [];
    }
}

async function findProspectLinks(url, { throwOnError = false } = {}) {
    try {
        const { data } = await axios.get(url, { timeout: 30000 });
        const $ = cheerio.load(data);
        const links = new Set();
        const pagesToVisit = new Set();

        $('a[href]').each((_, element) => {
            const href = $(element).attr('href');
            if (!href) return;

            const absoluteUrl = new URL(href, url).href;
            const urlObject = new URL(absoluteUrl);
            if (urlObject.hostname === 'magazine.aldi-nord.de') {
                if (/^\/[^/]+\/[^/]+\/\d{4}\//.test(urlObject.pathname)) {
                    if (absoluteUrl.endsWith('/')) links.add(absoluteUrl);
                }
            }
            if (urlObject.hostname === 'www.aldi-nord.de' && /\/prospekte\//i.test(urlObject.pathname)) {
                pagesToVisit.add(absoluteUrl);
            }
        });

        const magazineMatches = String(data).match(/https?:\/\/magazine\.aldi-nord\.de\/[^"'\\s<>]+/gi) || [];
        magazineMatches.forEach((match) => {
            const cleanMatch = match.replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
            if (/\/\d{4}\//.test(cleanMatch) && cleanMatch.endsWith('/')) links.add(cleanMatch);
        });

        for (const pageUrl of pagesToVisit) {
            if (pageUrl === url) continue;
            try {
                const { data: pageHtml } = await axios.get(pageUrl, { timeout: 30000 });
                const pageMagazineMatches =
                    String(pageHtml).match(/https?:\/\/magazine\.aldi-nord\.de\/[^"'\\s<>]+/gi) || [];
                pageMagazineMatches.forEach((match) => {
                    const cleanMatch = match.replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
                    if (/\/\d{4}\//.test(cleanMatch) && cleanMatch.endsWith('/')) links.add(cleanMatch);
                });
            } catch (error) {
                console.error(`Fehler beim Öffnen des Prospektlinks ${pageUrl}: ${error.message}`);
                if (throwOnError) throw error;
            }
        }

        return [...links];
    } catch (error) {
        console.error(`Fehler beim Crawlen von ${url}:`, error.message);
        if (throwOnError) throw error;
        return [];
    }
}

async function extractIpaperText(prospectUrl) {
    const { data: html } = await axios.get(prospectUrl, { timeout: 30000 });
    const urls = new Set();
    const urlPattern = /https?:\/\/cdn\.ipaper\.io\/[^"'\s<>]+?Page\d+-\d+\.json\?[^"'\s<>]+/gi;
    let match;

    while ((match = urlPattern.exec(String(html))) !== null) {
        urls.add(match[0].replace(/\\u0026/g, '&').replace(/&amp;/g, '&'));
    }

    if (urls.size === 0) return [];

    const texts = [];
    for (const chunkUrl of urls) {
        const { data } = await axios.get(chunkUrl, { timeout: 30000 });
        collectStrings(data, texts);
    }

    return [...new Set(texts
        .map((text) => text.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim())
        .filter((text) => text.length >= 2))];
}

function collectStrings(value, output, key = '') {
    if (typeof value === 'string') {
        if (/text|title|name|content|headline|description|label|value/i.test(key)) {
            output.push(value);
        }
        return;
    }

    if (Array.isArray(value)) {
        value.forEach((item) => collectStrings(item, output, key));
        return;
    }

    if (value && typeof value === 'object') {
        Object.entries(value).forEach(([childKey, childValue]) => {
            collectStrings(childValue, output, childKey);
        });
    }
}

module.exports = { findPdfLinks, findProspectLinks, extractIpaperText };
