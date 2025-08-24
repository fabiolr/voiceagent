const express = require('express');
const router = express.Router();
const twilioService = require('../services/twilio');

// API endpoint to get available phone numbers
router.get('/phone-numbers', (req, res) => {
    const numbers = twilioService.parseTwilioNumbers();
    res.json({ numbers });
});

// API endpoint to get call status
router.get('/call-status/:callSid', (req, res) => {
    const { callSid } = req.params;
    // This would need access to activeCalls - we'll handle this
    res.json({ callSid, status: 'active' });
});

// API endpoint to get system status
router.get('/status', (req, res) => {
    res.json({
        server: 'online',
        claude_model: process.env.CLAUDE_MODEL,
        elevenlabs_voice: process.env.ELEVENLABS_VOICE_ID,
        available_numbers: twilioService.parseTwilioNumbers().length,
        timestamp: new Date().toISOString()
    });
});

module.exports = router;