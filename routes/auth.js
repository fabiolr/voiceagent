const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

const LOGIN_USERNAME = process.env.LOGIN_USERNAME || 'admin';
const LOGIN_PASSWORD = process.env.LOGIN_PASSWORD || 'password';

// Login page
router.get('/login', (req, res) => {
    if (req.session.authenticated) {
        return res.redirect('/');
    }
    
    const loginHtml = fs.readFileSync(path.join(__dirname, '../templates/login.html'), 'utf8');
    res.send(loginHtml);
});

// Login POST
router.post('/login', (req, res) => {
    const { username, password } = req.body;
    
    if (username === LOGIN_USERNAME && password === LOGIN_PASSWORD) {
        req.session.authenticated = true;
        req.session.username = username;
        res.redirect('/');
    } else {
        const loginHtml = fs.readFileSync(path.join(__dirname, '../templates/login.html'), 'utf8');
        const errorHtml = '<div class="error">Invalid username or password</div>';
        const finalHtml = loginHtml.replace('<form method="POST"', errorHtml + '<form method="POST"');
        res.send(finalHtml);
    }
});

// Logout
router.post('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

// Redirect root to login if not authenticated
router.get('/', (req, res, next) => {
    if (!req.session.authenticated) {
        return res.redirect('/login');
    }
    next();
});

module.exports = router;