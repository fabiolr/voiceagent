const twilio = require('twilio');

const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const YOUR_TWILIO_NUMBER = process.env.YOUR_TWILIO_NUMBER;
const TWILIO_PHONE_NUMBERS = process.env.TWILIO_PHONE_NUMBERS || '';

const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

// Parse Twilio phone numbers from env
function parseTwilioNumbers() {
    if (!TWILIO_PHONE_NUMBERS) return [{ number: YOUR_TWILIO_NUMBER, label: 'Default' }];
    
    try {
        return TWILIO_PHONE_NUMBERS.split(',').map(item => {
            const [number, label] = item.split(':');
            return { number: number.trim(), label: label ? label.trim() : number.trim() };
        });
    } catch (error) {
        console.error('Error parsing TWILIO_PHONE_NUMBERS:', error);
        return [{ number: YOUR_TWILIO_NUMBER, label: 'Default' }];
    }
}

// Create outbound call
async function createCall(phoneNumber, fromNumber, instruction) {
    const selectedFromNumber = fromNumber || YOUR_TWILIO_NUMBER;
    
    const call = await client.calls.create({
        to: phoneNumber,
        from: selectedFromNumber,
        url: `http://${process.env.SERVER_IP}:${process.env.PORT}/webhook/voice`,
        method: 'POST'
    });
    
    return call;
}

// End call
async function endCall(callSid) {
    await client.calls(callSid).update({ status: 'completed' });
}

module.exports = {
    parseTwilioNumbers,
    createCall,
    endCall,
    client
};