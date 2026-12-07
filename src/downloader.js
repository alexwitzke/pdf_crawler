const fs = require('fs');
const path = require('path');
const axios = require('axios');

/**
 * Lädt eine PDF-Datei herunter und speichert sie im Zielordner.
 * @param {string} pdfUrl - URL der PDF-Datei
 * @param {string} outputDir - Zielverzeichnis
 * @returns {Promise<string|null>} - Pfad zur gespeicherten Datei oder null bei Fehler
 */
async function downloadPdf(pdfUrl, outputDir = './downloads') {
    try {
        const response = await axios({
            method: 'GET',
            url: pdfUrl,
            responseType: 'stream'
        });

        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }

        const fileName = path.basename(new URL(pdfUrl).pathname) || 'document.pdf';
        const filePath = path.join(outputDir, fileName);

        const writer = fs.createWriteStream(filePath);
        response.data.pipe(writer);

        return new Promise((resolve, reject) => {
            writer.on('finish', () => resolve(filePath));
            writer.on('error', reject);
        });
    } catch (error) {
        console.error(`Fehler beim Herunterladen von ${pdfUrl}:`, error.message);
        return null;
    }
}

module.exports = { downloadPdf };
