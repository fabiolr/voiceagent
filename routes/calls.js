const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const twilioService = require('../services/twilio');

// Main page
router.get('/', (req, res) => {
    const mainHtml = fs.readFileSync(path.join(__dirname, '../templates/main.html'), 'utf8');
    
    // Get phone numbers count
    let availableNumbers = 1;
    try {
        availableNumbers = twilioService.parseTwilioNumbers().length;
    } catch (error) {
        console.error('Error getting phone numbers:', error);
    }
    
    const config = {
        SERVER_IP: process.env.SERVER_IP,
        PORT: process.env.PORT,
        CLAUDE_MODEL: process.env.CLAUDE_MODEL,
        ELEVENLABS_VOICE_ID: process.env.ELEVENLABS_VOICE_ID,
        ELEVENLABS_MODEL: process.env.ELEVENLABS_MODEL,  
        AVAILABLE_NUMBERS: availableNumbers,
        USERNAME: req.session.username
    };
    
    let html = mainHtml;
    Object.keys(config).forEach(key => {
        html = html.replace(new RegExp('{{' + key + '}}', 'g'), config[key]);
    });
    
    res.send(html);
});

// Make outbound call
router.post('/make-call', async (req, res) => {
    const { phoneNumber, instruction, fromNumber } = req.body;
    const activeCalls = req.app.locals.activeCalls;
    const notifyAdmin = req.app.locals.notifyAdmin;
    
    try {
        const call = await twilioService.createCall(phoneNumber, fromNumber, instruction);
        
        // Store the instruction for this call
        activeCalls.set(call.sid, {
            instruction: instruction,
            conversationHistory: [],
            status: 'initiated',
            phoneNumber: phoneNumber,
            fromNumber: fromNumber,
            createdAt: new Date()
        });
        
        console.log('Call created:', call.sid, 'from:', fromNumber, 'to:', phoneNumber, 'instruction:', instruction);
        
        // Notify admin via WebSocket
        notifyAdmin({
            type: 'call_initiated',
            callSid: call.sid,
            phoneNumber: phoneNumber,
            fromNumber: fromNumber,
            instruction: instruction
        });
        
        res.json({ success: true, callSid: call.sid, redirectUrl: '/chat/' + call.sid });
    } catch (error) {
        console.error('Call creation error:', error);
        res.status(500).json({ error: 'Failed to make call: ' + error.message });
    }
});

// Chat interface for specific call
router.get('/chat/:callSid', (req, res) => {
    const { callSid } = req.params;
    const activeCalls = req.app.locals.activeCalls;
    const callData = activeCalls.get(callSid);
    
    if (!callData) {
        return res.send('<h1>Call not found</h1><p><a href="/">← Back to main page</a></p>');
    }
    
    const chatHtml = fs.readFileSync(path.join(__dirname, '../templates/chat.html'), 'utf8');
    const config = {
        CALL_SID: callSid,
        PHONE_NUMBER: callData.phoneNumber,
        FROM_NUMBER: callData.fromNumber || 'Unknown',
        INSTRUCTION: callData.instruction,
        STATUS: callData.status,
        SERVER_IP: process.env.SERVER_IP,
        WEBSOCKET_PORT: process.env.WEBSOCKET_PORT,
        TIMESTAMP: new Date().toLocaleTimeString()
    };
    
    let html = chatHtml;
    Object.keys(config).forEach(key => {
        html = html.replace(new RegExp('{{' + key + '}}', 'g'), config[key]);
    });
    
    res.send(html);
});

// End call endpoint
router.post('/end-call/:callSid', async (req, res) => {
    const { callSid } = req.params;
    const activeCalls = req.app.locals.activeCalls;
    const notifyAdmin = req.app.locals.notifyAdmin;
    
    try {
        await twilioService.endCall(callSid);
        
        // Clean up call data
        if (activeCalls.has(callSid)) {
            const callData = activeCalls.get(callSid);
            callData.status = 'ended';
            
            // Notify admin
            notifyAdmin({
                type: 'call_ended',
                callSid: callSid,
                message: 'Call ended by admin'
            });
            
            // Remove from active calls after a delay
            setTimeout(function() {
                activeCalls.delete(callSid);
            }, 5000);
        }
        
        console.log('Call ended by admin:', callSid);
        res.json({ success: true });
    } catch (error) {
        console.error('Error ending call:', error);
        res.status(500).json({ error: 'Failed to end call: ' + error.message });
    }
});

module.exports = router;