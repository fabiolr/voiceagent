const axios = require('axios');

const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID;
const ELEVENLABS_MODEL = process.env.ELEVENLABS_MODEL || 'eleven_monolingual_v1';
const ELEVENLABS_STABILITY = parseFloat(process.env.ELEVENLABS_STABILITY || '0.75');
const ELEVENLABS_SIMILARITY = parseFloat(process.env.ELEVENLABS_SIMILARITY || '0.75');

// ElevenLabs text-to-speech
async function textToSpeech(text) {
    try {
        const response = await axios.post(
            `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
            {
                text: text,
                model_id: ELEVENLABS_MODEL,
                voice_settings: {
                    stability: ELEVENLABS_STABILITY,
                    similarity_boost: ELEVENLABS_SIMILARITY
                }
            },
            {
                headers: {
                    'Accept': 'audio/mpeg',
                    'Content-Type': 'application/json',
                    'xi-api-key': ELEVENLABS_API_KEY
                },
                responseType: 'arraybuffer'
            }
        );
        
        return response.data;
    } catch (error) {
        console.error('ElevenLabs error:', error.response?.data || error.message);
        return null;
    }
}

module.exports = {
    textToSpeech
};