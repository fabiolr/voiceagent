const express = require('express');
const session = require('express-session');
const path = require('path');
const WebSocket = require('ws');
require('dotenv').config();

const app = express();

// Configuration
const PORT = process.env.PORT || 3000;
const SERVER_IP = process.env.SERVER_IP || 'localhost';
const WEBSOCKET_PORT = process.env.WEBSOCKET_PORT || 8080;
const LOGIN_USERNAME = process.env.LOGIN_USERNAME || 'admin';
const LOGIN_PASSWORD = process.env.LOGIN_PASSWORD || 'password';

// Basic middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// Import webhook routes FIRST (before session middleware)
const webhookRoutes = require('./routes/webhooks');
app.use('/webhook', webhookRoutes);

// Session management (after webhooks)
app.use(session({
    secret: process.env.SESSION_SECRET || 'your-secret-key-change-this',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: false, // Set to true if using HTTPS
        maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
}));

// Authentication middleware
function requireAuth(req, res, next) {
    if (req.session.authenticated) {
        next();
    } else {
        res.redirect('/login');
    }
}

// Simple WebSocket setup
const wss = new WebSocket.Server({ port: WEBSOCKET_PORT });
let adminSocket = null;

wss.on('connection', (ws) => {
    console.log('Admin connected via WebSocket');
    adminSocket = ws;
    
    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            handleAdminMessage(data);
        } catch (error) {
            console.error('WebSocket message error:', error);
        }
    });
    
    ws.on('close', () => {
        console.log('Admin disconnected');
        adminSocket = null;
    });
    
    ws.on('error', (error) => {
        console.error('WebSocket error:', error);
        adminSocket = null;
    });
});

// WebSocket helper function
function notifyAdmin(message) {
    if (adminSocket && adminSocket.readyState === WebSocket.OPEN) {
        try {
            adminSocket.send(JSON.stringify(message));
        } catch (error) {
            console.error('Failed to send message to admin:', error);
            adminSocket = null;
        }
    }
}

// Store for active calls (shared across modules)
const activeCalls = new Map();

// Handle admin messages
function handleAdminMessage(data) {
    console.log('Handling admin message:', data);
    
    if (data.type === 'admin_response') {
        const callData = activeCalls.get(data.callSid);
        if (callData) {
            callData.resumeMessage = data.message;
            callData.status = 'resumed';
            
            // Also add to conversation history
            callData.conversationHistory.push({
                role: 'user',
                content: `Admin guidance: "${data.message}"`
            });
            
            console.log('Admin response received for call:', data.callSid, 'Message:', data.message);
        }
    }
}

// Make shared objects available to routes
app.locals.activeCalls = activeCalls;
app.locals.notifyAdmin = notifyAdmin;

// Import other route handlers
const authRoutes = require('./routes/auth');
const callRoutes = require('./routes/calls');
const apiRoutes = require('./routes/api');

// Use routes with authentication
app.use('/', authRoutes);
app.use('/', requireAuth, callRoutes);
app.use('/api', requireAuth, apiRoutes);

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Voice AI Agent running on port ${PORT}`);
    console.log(`WebSocket server running on port ${WEBSOCKET_PORT}`);
    console.log(`Access at: http://${SERVER_IP}:${PORT}`);
    console.log(`Login with username: ${LOGIN_USERNAME}`);
});

module.exports = app;