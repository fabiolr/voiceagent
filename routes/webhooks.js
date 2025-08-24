const express = require('express');
const router = express.Router();
const twilio = require('twilio');
const fs = require('fs');
const path = require('path');
const claudeService = require('../services/claude');
const elevenlabsService = require('../services/elevenlabs');

// Twilio webhook for voice calls
router.post('/voice', async (req, res) => {
    const { CallSid, From, To } = req.body;
    const activeCalls = req.app.locals.activeCalls;
    const notifyAdmin = req.app.locals.notifyAdmin;
    
    console.log('Webhook called with CallSid:', CallSid);
    console.log('Active calls:', Array.from(activeCalls.keys()));
    
    const callData = activeCalls.get(CallSid);
    console.log('Call data found:', callData ? 'YES' : 'NO');
    
    if (!callData) {
        console.log('No call data found, returning generic response');
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.say('Hello, this is an AI assistant. I was not expecting this call.');
        twiml.hangup();
        return res.type('text/xml').send(twiml.toString());
    }
    
    console.log('Updating call status to connected');
    callData.status = 'connected';
    
    console.log('Notifying admin...');
    notifyAdmin({
        type: 'call_started',
        callSid: CallSid,
        message: 'Call connected, AI is speaking...'
    });
    
    console.log('Generating initial response for instruction:', callData.instruction);
    try {
        const greeting = await generateInitialResponse(callData.instruction);
        console.log('Generated greeting:', greeting);
        
        // Check if the initial response needs admin input
        if (greeting.includes('NEED_ADMIN_INPUT:')) {
            console.log('Initial response needs admin input');
            const parts = greeting.split('NEED_ADMIN_INPUT:');
            const spokenPart = parts[0].trim();
            const questionPart = parts[1] ? parts[1].trim() : 'What should I say?';
            
            // Update call status
            callData.status = 'waiting_for_admin';
            callData.pendingQuestion = questionPart;
            
            // Notify admin
            notifyAdmin({
                type: 'need_input',
                callSid: CallSid,
                question: questionPart,
                context: 'Initial call setup'
            });
            
            const twiml = new twilio.twiml.VoiceResponse();
            if (spokenPart) {
                const audioData = await elevenlabsService.textToSpeech(spokenPart);
                if (audioData) {
                    const audioPath = `/tmp/greeting_${CallSid}.mp3`;
                    fs.writeFileSync(audioPath, audioData);
                    twiml.play(`http://${process.env.SERVER_IP}:${process.env.PORT}/webhook/audio/greeting_${CallSid}.mp3`);
                } else {
                    twiml.say(spokenPart);
                }
            }
            twiml.pause({ length: 3 });
            twiml.redirect(`/webhook/resume/${CallSid}`);
            
            return res.type('text/xml').send(twiml.toString());
        }
        
        console.log('Attempting text-to-speech...');
        const audioData = await elevenlabsService.textToSpeech(greeting);
        console.log('Audio data received:', audioData ? 'YES' : 'NO');
        
        const twiml = new twilio.twiml.VoiceResponse();
        
        if (audioData) {
            console.log('Creating audio file...');
            const audioPath = `/tmp/greeting_${CallSid}.mp3`;
            fs.writeFileSync(audioPath, audioData);
            console.log('Audio file created:', audioPath);
            
            const audioUrl = `http://${process.env.SERVER_IP}:${process.env.PORT}/webhook/audio/greeting_${CallSid}.mp3`;
            console.log('Playing audio from URL:', audioUrl);
            twiml.play(audioUrl);
        } else {
            console.log('No audio data, using text-to-speech fallback');
            twiml.say(greeting);
        }
        
        console.log('Adding speech gathering...');
        twiml.gather({
            input: 'speech',
            action: `/webhook/speech/${CallSid}`,
            method: 'POST',
            speechTimeout: 'auto',
            timeout: 10
        });
        
        console.log('Sending TwiML response');
        res.type('text/xml').send(twiml.toString());
        
    } catch (error) {
        console.error('Error in voice webhook:', error);
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.say('Sorry, there was an error processing your call.');
        twiml.hangup();
        res.type('text/xml').send(twiml.toString());
    }
});

// Handle speech input
router.post('/speech/:callSid', async (req, res) => {
    const { callSid } = req.params;
    const { SpeechResult } = req.body;
    const activeCalls = req.app.locals.activeCalls;
    const notifyAdmin = req.app.locals.notifyAdmin;
    const callData = activeCalls.get(callSid);
    
    console.log('Speech received for call:', callSid, 'Speech:', SpeechResult);
    
    if (!callData) {
        console.log('No call data found for speech input');
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.hangup();
        return res.type('text/xml').send(twiml.toString());
    }
    
    // Add to conversation history
    callData.conversationHistory.push({
        role: 'user',
        content: `Person said: "${SpeechResult}"`
    });
    
    // Notify admin of what person said
    notifyAdmin({
        type: 'speech_received',
        callSid: callSid,
        message: `Person said: "${SpeechResult}"`
    });
    
    // Generate response using Claude
    const prompt = `You are making a phone call on behalf of your user. 
Original instruction: ${callData.instruction}

The person just said: "${SpeechResult}"

Conversation so far: ${JSON.stringify(callData.conversationHistory)}

If you need clarification from your user, respond with exactly: "NEED_ADMIN_INPUT: [your question]"
Otherwise, provide a natural spoken response to continue the conversation.
Keep responses under 50 words and conversational.`;
    
    const response = await claudeService.askClaude(prompt, callData.conversationHistory);
    console.log('Claude response:', response);
    
    // Check if AI needs admin input
    if (response.startsWith('NEED_ADMIN_INPUT:')) {
        const question = response.replace('NEED_ADMIN_INPUT:', '').trim();
        
        // Update call status
        callData.status = 'waiting_for_admin';
        callData.pendingQuestion = question;
        
        // Notify admin - this should trigger the input box
        notifyAdmin({
            type: 'need_input',
            callSid: callSid,
            question: question,
            context: SpeechResult
        });
        
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.say('Please hold on for just a moment while I check on something.');
        twiml.pause({ length: 3 });
        twiml.redirect(`/webhook/resume/${callSid}`);
        
        res.type('text/xml').send(twiml.toString());
    } else {
        // Continue conversation
        callData.conversationHistory.push({
            role: 'assistant',
            content: response
        });
        
        // Notify admin of AI response
        notifyAdmin({
            type: 'ai_response',
            callSid: callSid,
            message: `AI said: "${response}"`
        });
        
        const audioData = await elevenlabsService.textToSpeech(response);
        const twiml = new twilio.twiml.VoiceResponse();
        
        if (audioData) {
            const audioPath = `/tmp/response_${callSid}_${Date.now()}.mp3`;
            fs.writeFileSync(audioPath, audioData);
            twiml.play(`http://${process.env.SERVER_IP}:${process.env.PORT}/webhook/audio/${path.basename(audioPath)}`);
        } else {
            twiml.say(response);
        }
        
        twiml.gather({
            input: 'speech',
            action: `/webhook/speech/${callSid}`,
            method: 'POST',
            speechTimeout: 'auto',
            timeout: 10
        });
        
        res.type('text/xml').send(twiml.toString());
    }
});

// Resume call after admin input
router.post('/resume/:callSid', (req, res) => {
    const { callSid } = req.params;
    const activeCalls = req.app.locals.activeCalls;
    const callData = activeCalls.get(callSid);
    
    if (callData && callData.status === 'resumed') {
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.say(callData.resumeMessage || 'Thank you for waiting. Let me continue.');
        twiml.gather({
            input: 'speech',
            action: `/webhook/speech/${callSid}`,
            method: 'POST',
            speechTimeout: 'auto',
            timeout: 10
        });
        
        callData.status = 'active';
        delete callData.pendingQuestion;
        delete callData.resumeMessage;
        res.type('text/xml').send(twiml.toString());
    } else if (callData && callData.status === 'waiting_for_admin') {
        // Still waiting for admin input, keep checking
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.pause({ length: 2 });
        twiml.redirect(`/webhook/resume/${callSid}`);
        res.type('text/xml').send(twiml.toString());
    } else {
        // Call might have ended or other issue
        const twiml = new twilio.twiml.VoiceResponse();
        twiml.say('Thank you for calling. Goodbye.');
        twiml.hangup();
        res.type('text/xml').send(twiml.toString());
    }
});

// Serve audio files
router.get('/audio/:filename', (req, res) => {
    const filename = req.params.filename;
    const filePath = `/tmp/${filename}`;
    
    console.log('Serving audio file:', filePath);
    
    if (fs.existsSync(filePath)) {
        res.setHeader('Content-Type', 'audio/mpeg');
        fs.createReadStream(filePath).pipe(res);
    } else {
        console.log('Audio file not found:', filePath);
        res.status(404).send('Audio file not found');
    }
});

// Generate initial response
async function generateInitialResponse(instruction) {
    const prompt = `You are about to make a phone call on behalf of your user. 
The instruction is: ${instruction}

Generate a natural, friendly opening line for this phone call. 
Keep it under 30 words and don't be too robotic.`;
    
    return await claudeService.askClaude(prompt);
}

module.exports = router;