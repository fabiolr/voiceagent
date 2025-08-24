const axios = require('axios');

const CLAUDE_API_KEY = process.env.CLAUDE_API_KEY;
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514';

// Claude API interaction
async function askClaude(prompt, conversationHistory = []) {
    try {
        const response = await axios.post('https://api.anthropic.com/v1/messages', {
            model: CLAUDE_MODEL,
            max_tokens: 1000,
            messages: [
                ...conversationHistory,
                { role: 'user', content: prompt }
            ]
        }, {
            headers: {
                'x-api-key': CLAUDE_API_KEY,
                'Content-Type': 'application/json',
                'anthropic-version': '2023-06-01'
            }
        });
        
        return response.data.content[0].text;
    } catch (error) {
        console.error('Claude API error:', error.response?.data || error.message);
        return 'I apologize, but I\'m having trouble processing that right now.';
    }
}

module.exports = {
    askClaude
};