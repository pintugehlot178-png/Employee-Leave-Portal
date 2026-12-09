require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const {
    isPostgres,
    initSchema,
    getFullState,
    saveFullState,
    all,
    run,
    DEFAULT_SEED_DATA
} = require('./database');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '20mb' }));

// Ensure database schema is initialized on first request (cold-start safe for Vercel)
let isInitialized = false;
let initPromise = null;
const ensureInitialized = () => {
    if (isInitialized) return Promise.resolve();
    if (!initPromise) {
        initPromise = initSchema().then(() => {
            isInitialized = true;
            console.log('✅ Database schema verified & ready.');
        }).catch(err => {
            initPromise = null;
            console.error('❌ Database schema initialization error:', err);
            throw err;
        });
    }
    return initPromise;
};

app.use(async (req, res, next) => {
    try {
        await ensureInitialized();
        next();
    } catch (err) {
        console.error('Database connection error:', err);
        res.status(500).json({ error: 'Database connection failed', details: err.message });
    }
});

// Serve static frontend assets from public/
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir, {
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
    }
}));

// =========================================================================
// API ROUTES
// =========================================================================

// 1. Health Check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'employee-leave-portal',
        database: isPostgres ? 'neon-postgres' : 'sqlite',
        timestamp: new Date().toISOString()
    });
});

// 2. Full State Synchronization (Primary Client-Sync Endpoints)
app.get('/api/state', async (req, res) => {
    try {
        const state = await getFullState();
        res.json({ success: true, state });
    } catch (err) {
        console.error('Error fetching state:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/state', async (req, res) => {
    try {
        const { state } = req.body;
        if (!state) {
            return res.status(400).json({ success: false, error: 'Missing state in request body' });
        }
        await saveFullState(state);
        res.json({ success: true, message: 'State saved successfully' });
    } catch (err) {
        console.error('Error saving state:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// 3. Reset to Initial Seed Data
app.post('/api/reset', async (req, res) => {
    try {
        await saveFullState(DEFAULT_SEED_DATA);
        const state = await getFullState();
        res.json({ success: true, message: 'Portal reset to default seed data', state });
    } catch (err) {
        console.error('Error resetting portal:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// 4. Granular REST Endpoints
app.get('/api/employees', async (req, res) => {
    try {
        const employees = await all('SELECT * FROM employees ORDER BY name ASC');
        res.json({ success: true, employees });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/leaves', async (req, res) => {
    try {
        const leaves = await all('SELECT * FROM leaves ORDER BY start_date DESC');
        res.json({ success: true, leaves });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/leaves/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await run('DELETE FROM leaves WHERE id = ?', [id]);
        res.json({ success: true, message: `Leave ${id} deleted` });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/holidays', async (req, res) => {
    try {
        const holidays = await all('SELECT * FROM holidays ORDER BY date ASC');
        res.json({ success: true, holidays });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Fallback: route any unknown GET request to public/index.html for SPA support
app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'Endpoint not found' });
    }
    res.sendFile(path.join(publicDir, 'index.html'));
});

// Start local server if executed directly
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`=======================================================`);
        console.log(`  J & D INSTITUTE - EMPLOYEE LEAVE PORTAL SERVER`);
        console.log(`  URL: http://localhost:${PORT}`);
        console.log(`  Database: ${isPostgres ? 'Neon PostgreSQL (Cloud)' : 'SQLite (Local Offline)'}`);
        console.log(`=======================================================`);
    });
}

module.exports = app;
