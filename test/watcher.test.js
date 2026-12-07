const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { matchTerms, sendTelegramMessage } = require('../src/watcher');

test('matches terms case-insensitively and returns matching offer lines', () => {
    const matches = matchTerms(
        ['Kaffee Crema 500 g', 'Bio-Bananen', 'Kakao'],
        ['kaffee', 'BANANEN', 'Tee']
    );

    assert.deepEqual(matches, [
        { term: 'kaffee', lines: ['Kaffee Crema 500 g'] },
        { term: 'BANANEN', lines: ['Bio-Bananen'] }
    ]);
});

test('ignores blank lines and terms without a match', () => {
    assert.deepEqual(matchTerms(['  ', 'Milch 1 l'], [' ', 'Käse']), []);
});

test('surfaces Telegram API error details for HTTP failures', async () => {
    const originalPost = axios.post;
    axios.post = async () => {
        const error = new Error('Request failed with status code 400');
        error.response = {
            status: 400,
            data: { description: 'Bad Request: chat not found' }
        };
        throw error;
    };

    try {
        await assert.rejects(
            sendTelegramMessage('Test', 'token', 'chat-id'),
            /Telegram-API HTTP 400: Bad Request: chat not found/
        );
    } finally {
        axios.post = originalPost;
    }
});
