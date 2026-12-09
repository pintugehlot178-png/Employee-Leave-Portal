require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const {
    isPostgres,
    initSchema,
    getFullState,
    saveFullState,
    addSingleLeave,
    getAdminCredentials,
    updateAdminCredentials,
    updateEmployeePassword,
    all,
    get,
    run,
    DEFAULT_SEED_DATA
} = require('./database');

const app = express();
const PORT = process.env.PORT || 5000;
const AUTH_SECRET = process.env.AUTH_SECRET || 'jd-nursing-leave-portal-secret-2026';

app.use(cors());
app.use(express.json({ limit: '20mb' }));

function generateAuthToken(userPayload) {
    const payload = Buffer.from(JSON.stringify({
        ...userPayload,
        exp: Date.now() + (14 * 24 * 60 * 60 * 1000) // 14 days
    })).toString('base64url');
    const signature = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
    return `${payload}.${signature}`;
}

function verifyAuthToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, signature] = parts;
    const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
    if (signature !== expectedSig) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (data.exp && Date.now() > data.exp) return null;
        return data;
    } catch {
        return null;
    }
}

function extractToken(req) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
        return authHeader.substring(7).trim();
    }
    return '';
}

function requireAuth(req, res, next) {
    const token = extractToken(req);
    const user = verifyAuthToken(token);
    if (!user) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    req.user = user;
    next();
}

function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ success: false, error: 'Administrator access required' });
    }
    next();
}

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
// AUTHENTICATION ENDPOINTS
// =========================================================================

app.post('/api/auth/login', async (req, res) => {
    try {
        const { userId, username, password, roleHint } = req.body || {};
        const inputUser = String(userId || username || '').trim();
        const inputPass = String(password || '').trim();

        if (!inputUser || !inputPass) {
            return res.status(400).json({ success: false, message: 'Login ID and Password are required.' });
        }

        // 1. Check Admin credentials unless explicitly restricted to tutor tab
        if (roleHint !== 'tutor') {
            const adminCreds = await getAdminCredentials();
            if (inputUser.toLowerCase() === adminCreds.username.toLowerCase() && inputPass === adminCreds.password) {
                const user = {
                    role: 'admin',
                    username: adminCreds.username,
                    displayName: 'Administrator',
                    employeeId: null
                };
                const token = generateAuthToken(user);
                return res.json({ success: true, token, user });
            }
        }

        // 2. Check Tutor credentials in employees table
        if (roleHint !== 'admin') {
            const emp = await get(
                'SELECT id, name, role, status, login_id, login_password FROM employees WHERE LOWER(login_id) = LOWER(?)',
                [inputUser]
            );
            if (emp && emp.status === 'Active' && emp.login_password === inputPass) {
                const user = {
                    role: 'tutor',
                    username: emp.login_id,
                    displayName: emp.name,
                    designation: emp.role || 'Tutor',
                    employeeId: emp.id
                };
                const token = generateAuthToken(user);
                return res.json({ success: true, token, user });
            }
        }

        return res.status(401).json({
            success: false,
            message: 'Invalid Login ID or Password.'
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ success: false, message: 'Authentication server error.' });
    }
});

app.get('/api/auth/status', async (req, res) => {
    const token = extractToken(req);
    const decoded = verifyAuthToken(token);
    if (!decoded) {
        return res.json({ authenticated: false });
    }
    if (decoded.role === 'tutor' && decoded.employeeId) {
        const emp = await get('SELECT id, name, role, status, login_id FROM employees WHERE id = ?', [decoded.employeeId]);
        if (!emp || emp.status !== 'Active') {
            return res.json({ authenticated: false });
        }
        return res.json({
            authenticated: true,
            user: {
                role: 'tutor',
                username: emp.login_id,
                displayName: emp.name,
                designation: emp.role || 'Tutor',
                employeeId: emp.id
            }
        });
    }
    return res.json({
        authenticated: true,
        user: {
            role: decoded.role,
            username: decoded.username,
            displayName: decoded.displayName,
            employeeId: decoded.employeeId || null
        }
    });
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
    try {
        const { currentPassword, newPassword, newUsername } = req.body || {};
        if (!currentPassword || !newPassword || String(newPassword).trim().length < 4) {
            return res.status(400).json({ success: false, message: 'Current password and new password (min 4 chars) are required.' });
        }

        if (req.user.role === 'admin') {
            const adminCreds = await getAdminCredentials();
            if (currentPassword.trim() !== adminCreds.password) {
                return res.status(401).json({ success: false, message: 'Current admin password is incorrect.' });
            }
            const nextUser = (newUsername && newUsername.trim()) ? newUsername.trim() : adminCreds.username;
            await updateAdminCredentials(nextUser, newPassword.trim());
            const updatedUser = {
                role: 'admin',
                username: nextUser,
                displayName: 'Administrator',
                employeeId: null
            };
            const token = generateAuthToken(updatedUser);
            return res.json({ success: true, message: 'Admin credentials updated successfully.', token, user: updatedUser });
        } else {
            const emp = await get('SELECT id, login_password FROM employees WHERE id = ?', [req.user.employeeId]);
            if (!emp || emp.login_password !== currentPassword.trim()) {
                return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
            }
            await updateEmployeePassword(emp.id, newPassword.trim());
            return res.json({ success: true, message: 'Your password has been updated.' });
        }
    } catch (err) {
        console.error('Change password error:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// =========================================================================
// API ROUTES
// =========================================================================

// 1. Health Check (public)
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'employee-leave-portal',
        database: isPostgres ? 'neon-postgres' : 'sqlite',
        timestamp: new Date().toISOString()
    });
});

// 2. Full State Synchronization (role-scoped)
app.get('/api/state', requireAuth, async (req, res) => {
    try {
        const state = await getFullState();
        if (req.user.role === 'tutor') {
            // Protect other tutors' salaries, passwords, login IDs, and private leave remarks
            const selfId = req.user.employeeId;
            state.employees = state.employees.map(emp => {
                if (emp.id === selfId) {
                    return emp;
                }
                return {
                    id: emp.id,
                    name: emp.name,
                    role: emp.role,
                    department: emp.department,
                    status: emp.status,
                    joiningDate: emp.joiningDate,
                    customEntitlements: emp.customEntitlements
                };
            });
            state.leaves = state.leaves.map(lv => {
                if (lv.employeeId === selfId) {
                    return lv;
                }
                return {
                    ...lv,
                    remarks: ''
                };
            });
        }
        res.json({ success: true, state });
    } catch (err) {
        console.error('Error fetching state:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/state', requireAuth, requireAdmin, async (req, res) => {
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

// 3. Single Leave Submission (available to both Admin & Tutor)
app.post('/api/leaves', requireAuth, async (req, res) => {
    try {
        const { leave } = req.body || {};
        if (!leave || !leave.id || !leave.leaveType || !leave.startDate || !leave.endDate) {
            return res.status(400).json({ success: false, error: 'Invalid leave payload' });
        }

        const sanitizedLeave = { ...leave };
        if (req.user.role === 'tutor') {
            sanitizedLeave.employeeId = req.user.employeeId;
            sanitizedLeave.isException = false;
        }
        if (!sanitizedLeave.employeeId) {
            return res.status(400).json({ success: false, error: 'Missing employeeId' });
        }

        await addSingleLeave(sanitizedLeave);
        res.json({ success: true, leave: sanitizedLeave });
    } catch (err) {
        console.error('Error logging leave:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// 4. Reset to Initial Seed Data (Admin only)
app.post('/api/reset', requireAuth, requireAdmin, async (req, res) => {
    try {
        await saveFullState(DEFAULT_SEED_DATA);
        const state = await getFullState();
        res.json({ success: true, message: 'Portal reset to default seed data', state });
    } catch (err) {
        console.error('Error resetting portal:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// 5. Granular REST Endpoints
app.get('/api/employees', requireAuth, requireAdmin, async (req, res) => {
    try {
        const employees = await all('SELECT * FROM employees ORDER BY name ASC');
        res.json({ success: true, employees });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/leaves', requireAuth, async (req, res) => {
    try {
        if (req.user.role === 'tutor') {
            const leaves = await all('SELECT * FROM leaves WHERE employee_id = ? ORDER BY start_date DESC', [req.user.employeeId]);
            return res.json({ success: true, leaves });
        }
        const leaves = await all('SELECT * FROM leaves ORDER BY start_date DESC');
        res.json({ success: true, leaves });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/leaves/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        await run('DELETE FROM leaves WHERE id = ?', [id]);
        res.json({ success: true, message: `Leave ${id} deleted` });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/holidays', requireAuth, async (req, res) => {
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
