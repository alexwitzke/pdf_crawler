const fs = require('fs');
const path = require('path');
const CONFIG_DIR = path.resolve(process.env.APP_CONFIG_DIR || path.join(__dirname, '..'));
require('dotenv').config({ path: path.join(CONFIG_DIR, '.env') });
const axios = require('axios');
const pdfParse = require('pdf-parse');
const { findPdfLinks, findProspectLinks, extractIpaperText } = require('./crawler');

const DEFAULT_URL = 'https://www.aldi-nord.de/prospekte.html';
const WATCHLIST_PATH = path.join(CONFIG_DIR, 'watchlist.json');
const POLL_INTERVAL_MS = 6 * 60 * 60 * 1000;

function loadWatchTerms(filePath = WATCHLIST_PATH) {
    const contents = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!contents || !Array.isArray(contents.terms)) {
        throw new Error(`Die Watchlist ${filePath} muss ein JSON-Objekt mit einem "terms"-Array enthalten.`);
    }

    const terms = [...new Set(contents.terms
        .filter((term) => typeof term === 'string')
        .map((term) => term.trim())
        .filter(Boolean))];
    if (terms.length === 0) {
        throw new Error(`Die Watchlist ${filePath} enthält keine Suchbegriffe. Bitte Begriffe in "terms" eintragen.`);
    }
    return terms;
}

function matchTerms(lines, terms) {
    const normalizedLines = lines
        .filter((line) => typeof line === 'string')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean);

    return terms
        .filter((term) => typeof term === 'string')
        .map((term) => term.trim())
        .filter(Boolean)
        .map((term) => ({
            term,
            lines: normalizedLines.filter((line) => line.toLocaleLowerCase('de').includes(term.toLocaleLowerCase('de')))
        }))
        .filter((match) => match.lines.length > 0);
}

async function extractPdfText(pdfUrl) {
    const { data } = await axios.get(pdfUrl, {
        responseType: 'arraybuffer',
        timeout: 30000
    });
    const parsed = await pdfParse(Buffer.from(data));
    return parsed.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function formatAlert(title, sourceUrl, matches) {
    const sections = matches.map(({ term, lines }) => {
        const excerpts = lines.slice(0, 15).map((line) => `- ${line}`);
        if (lines.length > excerpts.length) excerpts.push(`... und ${lines.length - excerpts.length} weitere Treffer`);
        return `Suchbegriff: ${term}\n${excerpts.join('\n')}`;
    });

    let message = `ALDI Nord: Suchbegriff gefunden\n${title}\n${sourceUrl}\n\n${sections.join('\n\n')}`;
    if (message.length > 3900) message = `${message.slice(0, 3850)}\n\n[Nachricht gekürzt]`;
    return message;
}

async function sendTelegramMessage(message, token, chatId) {
    let data;
    try {
        const response = await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
            chat_id: chatId,
            text: message,
            disable_web_page_preview: true
        }, { timeout: 30000 });
        data = response.data;
    } catch (error) {
        const description = error.response && error.response.data && error.response.data.description;
        if (description) {
            throw new Error(`Telegram-API HTTP ${error.response.status}: ${description}`);
        }
        throw error;
    }

    if (!data.ok) {
        throw new Error(`Telegram-API: ${data.description || 'Nachricht konnte nicht gesendet werden.'}`);
    }
}

async function runPoll({ url, terms, token, chatId }) {
    const [pdfLinks, prospectLinks] = await Promise.all([
        findPdfLinks(url, { throwOnError: true }),
        findProspectLinks(url, { throwOnError: true })
    ]);

    const documents = [];
    for (const pdfUrl of pdfLinks) {
        documents.push({
            title: path.basename(new URL(pdfUrl).pathname) || 'ALDI Nord PDF-Angebote',
            url: pdfUrl,
            lines: await extractPdfText(pdfUrl)
        });
    }

    for (const prospectUrl of prospectLinks) {
        documents.push({
            title: new URL(prospectUrl).pathname.split('/').filter(Boolean).pop() || 'ALDI Nord Prospekt',
            url: prospectUrl,
            lines: await extractIpaperText(prospectUrl)
        });
    }

    let notifications = 0;
    for (const document of documents) {
        const matches = matchTerms(document.lines, terms);
        if (matches.length === 0) continue;

        await sendTelegramMessage(formatAlert(document.title, document.url, matches), token, chatId);
        notifications += 1;
        console.log(`Telegram-Alarm gesendet: ${document.title}`);
    }

    console.log(`Prüfung abgeschlossen: ${documents.length} Prospekt(e), ${notifications} Alarm(e).`);
}

async function runWatcher() {
    console.log('ALDI-Prospekt-Watcher startet...');
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) {
        throw new Error('Bitte TELEGRAM_BOT_TOKEN und TELEGRAM_CHAT_ID als Umgebungsvariablen setzen.');
    }

    const terms = loadWatchTerms();
    const url = process.env.ALDI_PROSPECT_URL || DEFAULT_URL;
    console.log(`ALDI-Prospekt-Watcher ist bereit. ${terms.length} Suchbegriff(e); Prüfung alle 6 Stunden.`);
    console.log(`Suchbegriffe: ${terms.join(', ')}`);
    try {
        await sendTelegramMessage(
            `ALDI-Prospekt-Watcher ist bereit.\nSuchbegriffe (${terms.length}):\n${terms.map((term) => `- ${term}`).join('\n')}`,
            token,
            chatId
        );
        console.log('Telegram-Startmeldung gesendet.');
    } catch (error) {
        console.error(`Telegram-Startmeldung konnte nicht gesendet werden: ${error.message}`);
    }

    while (true) {
        console.log(`Starte Prospektprüfung: ${new Date().toLocaleString('de-DE')}`);
        try {
            await runPoll({ url, terms, token, chatId });
        } catch (error) {
            console.error(`Prospektprüfung fehlgeschlagen: ${error.message}`);
        }
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
}

if (require.main === module) {
    runWatcher().catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { formatAlert, loadWatchTerms, matchTerms, runPoll, sendTelegramMessage };
