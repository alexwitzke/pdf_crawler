const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const { findPdfLinks, findProspectLinks, extractIpaperText } = require('./crawler');
const { downloadPdf } = require('./downloader');

const DEFAULT_URL = 'https://www.aldi-nord.de/prospekte.html';

function parseArgs(argv) {
    const args = { url: DEFAULT_URL, outputDir: './downloads', textDir: './downloads/text' };
    for (let i = 2; i < argv.length; i += 1) {
        if (argv[i] === '--url' && argv[i + 1]) args.url = argv[++i];
        else if (argv[i] === '--output' && argv[i + 1]) args.outputDir = argv[++i];
        else if (argv[i] === '--text-output' && argv[i + 1]) args.textDir = argv[++i];
    }
    return args;
}

async function extractPdfText(pdfPath) {
    const buffer = fs.readFileSync(pdfPath);
    const parsed = await pdfParse(buffer);
    return parsed.text;
}

async function run() {
    const args = parseArgs(process.argv);
    fs.mkdirSync(args.outputDir, { recursive: true });
    fs.mkdirSync(args.textDir, { recursive: true });

    console.log(`Durchsuche ${args.url} ...`);
    const [pdfLinks, prospectLinks] = await Promise.all([
        findPdfLinks(args.url),
        findProspectLinks(args.url)
    ]);

    const results = [];

    for (const pdfUrl of pdfLinks) {
        const pdfPath = await downloadPdf(pdfUrl, args.outputDir);
        if (!pdfPath) continue;

        try {
            const text = await extractPdfText(pdfPath);
            const textPath = path.join(args.textDir, `${path.basename(pdfPath, path.extname(pdfPath))}.txt`);
            fs.writeFileSync(textPath, text, 'utf8');
            results.push({ source: pdfUrl, pdf: pdfPath, text: textPath, type: 'pdf' });
        } catch (error) {
            console.error(`PDF-Text konnte nicht extrahiert werden: ${pdfUrl}: ${error.message}`);
        }
    }

    for (const prospectUrl of prospectLinks) {
        try {
            const lines = await extractIpaperText(prospectUrl);
            if (lines.length === 0) continue;

            let fileName;
            try {
                fileName = new URL(prospectUrl).pathname.split('/').filter(Boolean).pop();
            } catch {
                fileName = `prospekt-${results.length + 1}`;
            }
            fileName = (fileName || `prospekt-${results.length + 1}`).replace(/[<>:"/\\|?*]/g, '-');
            const textPath = path.join(args.textDir, `${fileName}.txt`);
            fs.writeFileSync(textPath, lines.join('\n'), 'utf8');
            results.push({ source: prospectUrl, text: textPath, type: 'ipaper' });
            console.log(`Extrahiert: ${prospectUrl}`);
        } catch (error) {
            console.error(`iPaper-Text konnte nicht extrahiert werden: ${prospectUrl}: ${error.message}`);
        }
    }

    const manifestPath = path.join(args.outputDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(results, null, 2), 'utf8');
    console.log(`${results.length} Prospekt(e) verarbeitet.`);
    console.log(`Ergebnisliste: ${manifestPath}`);
}

run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
