require('dotenv').config();
const path = require('path');
const fs = require('fs');

const isPostgres = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres'));

let db = null;
let pgPool = null;
let run, get, all, exec, initSchema, getFullState, saveFullState, addSingleLeave, getAdminCredentials, updateAdminCredentials, updateEmployeePassword;

// Initial Demo Seed Data
const DEFAULT_SEED_DATA = {
    activeYear: 2026,
    sandwichRuleEnabled: true,
    defaultEntitlements: {
        CL: 12,
        SL: 6,
        EL: 6,
        COFF: 0,
        ML: 7,
        LWP: 365
    },
    leaveTypes: [
        { code: 'CL', name: 'Casual Leave', defaultDays: 12 },
        { code: 'SL', name: 'Sick Leave', defaultDays: 6 },
        { code: 'EL', name: 'Education Leave', defaultDays: 6 },
        { code: 'COFF', name: 'Compensatory Off (C-Off)', defaultDays: 0 },
        { code: 'ML', name: 'Marriage Leave', defaultDays: 7 },
        { code: 'LWP', name: 'Leave Without Pay', defaultDays: 365 }
    ],
    holidays: [
        { date: "2026-01-14", name: "Makar Sankranti" },
        { date: "2026-01-26", name: "Republic Day" },
        { date: "2026-03-04", name: "Dhuleti (Holi)" },
        { date: "2026-03-21", name: "Ramjan-Eid (Eid-Ul-Fitr)" },
        { date: "2026-03-26", name: "Shree Ram Navmi" },
        { date: "2026-03-31", name: "Mahavir Janma Kalyanak" },
        { date: "2026-04-03", name: "Good Friday" },
        { date: "2026-04-14", name: "Dr. Babasaheb Ambedkar Jayanti" },
        { date: "2026-05-27", name: "Eid-Ul-Adha (Bakri-Eid)" },
        { date: "2026-08-15", name: "Independence Day" },
        { date: "2026-08-28", name: "Raksha Bandhan" },
        { date: "2026-09-04", name: "Janmashtami" },
        { date: "2026-10-02", name: "Mahatma Gandhi Jayanti" },
        { date: "2026-10-20", name: "Dusshera (Vijaya Dashmi)" },
        { date: "2026-10-31", name: "Sardar Vallabhbhai Patel Jayanti" },
        { date: "2026-11-10", name: "Vikram Samvant New Year" },
        { date: "2026-12-25", name: "Christmas" }
    ],
    employees: [
        {
            id: "emp-vance101",
            name: "Dr. Alistair Vance",
            email: "a.vance@academy.com",
            role: "Senior Math Tutor",
            department: "Mathematics",
            status: "Active",
            joiningDate: "2024-01-10",
            salary: 60000,
            loginId: "vance",
            loginPassword: "tutor123",
            customEntitlements: null
        },
        {
            id: "emp-jenkins102",
            name: "Prof. Sarah Jenkins",
            email: "s.jenkins@academy.com",
            role: "Chemistry Tutor",
            department: "Science",
            status: "Active",
            joiningDate: "2024-09-15",
            salary: 50000,
            loginId: "jenkins",
            loginPassword: "tutor123",
            customEntitlements: {
                CL: 10,
                SL: 12,
                EL: 20
            }
        },
        {
            id: "emp-brody103",
            name: "Marcus Brody",
            email: "m.brody@academy.com",
            role: "History Tutor",
            department: "Humanities",
            status: "Active",
            joiningDate: "2025-02-20",
            salary: 45000,
            loginId: "brody",
            loginPassword: "tutor123",
            customEntitlements: null
        }
    ],
    leaves: [
        {
            id: "leave-vance01",
            employeeId: "emp-vance101",
            leaveType: "CL",
            startDate: "2026-01-15",
            endDate: "2026-01-16",
            remarks: "Attending educational research conference",
            loggedAt: "2026-01-14T09:00:00"
        },
        {
            id: "leave-vance02",
            employeeId: "emp-vance101",
            leaveType: "SL",
            startDate: "2026-03-10",
            endDate: "2026-03-12",
            remarks: "Medical leave - Wisdom tooth surgery recovery",
            loggedAt: "2026-03-09T14:30:00"
        },
        {
            id: "leave-jenkins01",
            employeeId: "emp-jenkins102",
            leaveType: "CL",
            startDate: "2026-06-18",
            endDate: "2026-06-23",
            remarks: "Daughter's graduation ceremony trip",
            loggedAt: "2026-06-15T11:20:00"
        },
        {
            id: "leave-brody01",
            employeeId: "emp-brody103",
            leaveType: "EL",
            startDate: "2026-07-06",
            endDate: "2026-07-10",
            remarks: "Professional certification exam prep & research seminar",
            loggedAt: "2026-07-01T10:00:00"
        }
    ],
    unexpectedHolidays: [],
    weekendWorkingDays: []
};

function generateDefaultLoginId(name, usedIds) {
    const cleaned = String(name || 'tutor')
        .toLowerCase()
        .replace(/^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?)\s+/i, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    let base = cleaned.length > 0 ? cleaned[0] : 'tutor';
    if (base.length < 3 && cleaned.length > 1) {
        base = cleaned.join('');
    }
    let candidate = base;
    let counter = 2;
    while (usedIds.has(candidate.toLowerCase())) {
        candidate = `${base}${counter++}`;
    }
    usedIds.add(candidate.toLowerCase());
    return candidate;
}

if (isPostgres) {
    const { Pool } = require('pg');
    let cleanConnectionString = process.env.DATABASE_URL
        .replace(/&?channel_binding=[^&]+/gi, '')
        .replace(/&?sslmode=[^&]+/gi, '')
        .replace(/\?&/g, '?')
        .replace(/\?$/g, '');

    console.log('🔗 Connecting to Neon PostgreSQL database...');
    pgPool = new Pool({
        connectionString: cleanConnectionString,
        ssl: { rejectUnauthorized: false },
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
    });

    pgPool.on('error', (err) => {
        console.error('Unexpected error on idle PostgreSQL client:', err.message);
    });

    const toPgSql = (sql) => {
        let paramIdx = 1;
        let converted = sql.replace(/\?/g, () => `$${paramIdx++}`);
        converted = converted.replace(/\bLIKE\b/gi, 'ILIKE');
        return converted;
    };

    run = async (sql, params = [], client = null) => {
        const pgSql = toPgSql(sql);
        const target = client || pgPool;
        const res = await target.query(pgSql, params);
        return { changes: res.rowCount };
    };

    get = async (sql, params = []) => {
        const pgSql = toPgSql(sql);
        const res = await pgPool.query(pgSql, params);
        return res.rows[0] || null;
    };

    all = async (sql, params = []) => {
        const pgSql = toPgSql(sql);
        const res = await pgPool.query(pgSql, params);
        return res.rows;
    };

    exec = async (sql) => {
        await pgPool.query(sql);
    };

    initSchema = async () => {
        const schema = `
            CREATE TABLE IF NOT EXISTS settings (
                key VARCHAR(100) PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS leave_types (
                code VARCHAR(20) PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                default_days INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS holidays (
                id SERIAL PRIMARY KEY,
                date VARCHAR(20) NOT NULL,
                name VARCHAR(255) NOT NULL
            );

            CREATE TABLE IF NOT EXISTS employees (
                id VARCHAR(100) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255),
                role VARCHAR(100),
                department VARCHAR(100),
                status VARCHAR(50) DEFAULT 'Active',
                joining_date VARCHAR(20),
                salary NUMERIC(12, 2) DEFAULT 0,
                custom_entitlements TEXT,
                login_id VARCHAR(100),
                login_password VARCHAR(255),
                payroll_details TEXT
            );

            ALTER TABLE employees ADD COLUMN IF NOT EXISTS login_id VARCHAR(100);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS login_password VARCHAR(255);
            ALTER TABLE employees ADD COLUMN IF NOT EXISTS payroll_details TEXT;

            CREATE TABLE IF NOT EXISTS leaves (
                id VARCHAR(100) PRIMARY KEY,
                employee_id VARCHAR(100) NOT NULL,
                leave_type VARCHAR(20) NOT NULL,
                start_date VARCHAR(20) NOT NULL,
                end_date VARCHAR(20) NOT NULL,
                remarks TEXT,
                logged_at VARCHAR(50)
            );

            ALTER TABLE leaves ADD COLUMN IF NOT EXISTS reporting_date VARCHAR(20);
            ALTER TABLE leaves ADD COLUMN IF NOT EXISTS is_exception BOOLEAN DEFAULT FALSE;

            CREATE TABLE IF NOT EXISTS unexpected_holidays (
                date VARCHAR(20) PRIMARY KEY,
                name VARCHAR(255) NOT NULL
            );

            CREATE TABLE IF NOT EXISTS weekend_working_days (
                date VARCHAR(20) PRIMARY KEY,
                name VARCHAR(255) NOT NULL
            );
        `;
        await exec(schema);
        await seedIfEmpty();
        await ensureAuthBackfill();
    };

    db = pgPool;
} else {
    // SQLite Fallback (Local Offline Mode)
    const sqlite3 = require('sqlite3').verbose();
    const dataDir = path.join(__dirname, 'data');
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath = path.join(dataDir, 'leave_portal.db');
    console.log('📁 Connecting to local SQLite database at:', dbPath);

    const sdb = new sqlite3.Database(dbPath);

    run = (sql, params = []) => {
        return new Promise((resolve, reject) => {
            sdb.run(sql, params, function (err) {
                if (err) return reject(err);
                resolve({ lastID: this.lastID, changes: this.changes });
            });
        });
    };

    get = (sql, params = []) => {
        return new Promise((resolve, reject) => {
            sdb.get(sql, params, (err, row) => {
                if (err) return reject(err);
                resolve(row || null);
            });
        });
    };

    all = (sql, params = []) => {
        return new Promise((resolve, reject) => {
            sdb.all(sql, params, (err, rows) => {
                if (err) return reject(err);
                resolve(rows || []);
            });
        });
    };

    exec = (sql) => {
        return new Promise((resolve, reject) => {
            sdb.exec(sql, (err) => {
                if (err) return reject(err);
                resolve();
            });
        });
    };

    initSchema = async () => {
        const schema = `
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS leave_types (
                code TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                default_days INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS holidays (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                name TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS employees (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT,
                role TEXT,
                department TEXT,
                status TEXT DEFAULT 'Active',
                joining_date TEXT,
                salary REAL DEFAULT 0,
                custom_entitlements TEXT,
                login_id TEXT,
                login_password TEXT,
                payroll_details TEXT
            );

            CREATE TABLE IF NOT EXISTS leaves (
                id TEXT PRIMARY KEY,
                employee_id TEXT NOT NULL,
                leave_type TEXT NOT NULL,
                start_date TEXT NOT NULL,
                end_date TEXT NOT NULL,
                remarks TEXT,
                logged_at TEXT,
                reporting_date TEXT,
                is_exception INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS unexpected_holidays (
                date TEXT PRIMARY KEY,
                name TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS weekend_working_days (
                date TEXT PRIMARY KEY,
                name TEXT NOT NULL
            );
        `;
        await exec(schema);

        // Migrate existing SQLite columns if upgrading
        const empCols = await all('PRAGMA table_info(employees)');
        const empColNames = new Set(empCols.map(c => c.name));
        if (!empColNames.has('login_id')) await run('ALTER TABLE employees ADD COLUMN login_id TEXT');
        if (!empColNames.has('login_password')) await run('ALTER TABLE employees ADD COLUMN login_password TEXT');
        if (!empColNames.has('payroll_details')) await run('ALTER TABLE employees ADD COLUMN payroll_details TEXT');

        const leaveCols = await all('PRAGMA table_info(leaves)');
        const leaveColNames = new Set(leaveCols.map(c => c.name));
        if (!leaveColNames.has('reporting_date')) await run('ALTER TABLE leaves ADD COLUMN reporting_date TEXT');
        if (!leaveColNames.has('is_exception')) await run('ALTER TABLE leaves ADD COLUMN is_exception INTEGER DEFAULT 0');

        await seedIfEmpty();
        await ensureAuthBackfill();
    };

    db = sdb;
}

// Seed initial state if tables are brand new and empty
async function seedIfEmpty() {
    const row = await get('SELECT COUNT(*) as count FROM employees');
    const count = parseInt(row?.count || row?.COUNT || 0, 10);
    if (count === 0) {
        console.log('🌱 Seeding initial portal data...');
        await saveFullState(DEFAULT_SEED_DATA);
    }
}

// Ensure admin credentials & tutor login IDs/passwords exist on existing databases
async function ensureAuthBackfill() {
    const defaultAdminUser = process.env.ADMIN_USER || 'admin';
    const defaultAdminPass = process.env.ADMIN_PASSWORD || 'admin123';

    const existingUser = await get('SELECT value FROM settings WHERE key = ?', ['adminUser']);
    if (!existingUser) {
        await run(
            isPostgres
                ? 'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING'
                : 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
            ['adminUser', JSON.stringify(defaultAdminUser)]
        );
    }
    const existingPass = await get('SELECT value FROM settings WHERE key = ?', ['adminPassword']);
    if (!existingPass) {
        await run(
            isPostgres
                ? 'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING'
                : 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
            ['adminPassword', JSON.stringify(defaultAdminPass)]
        );
    }

    const empRows = await all('SELECT id, name, login_id, login_password FROM employees');
    const usedIds = new Set(
        empRows.map(e => (e.login_id || '').trim().toLowerCase()).filter(Boolean)
    );
    usedIds.add(defaultAdminUser.toLowerCase());

    for (const emp of empRows) {
        let needsUpdate = false;
        let loginId = emp.login_id ? emp.login_id.trim() : '';
        let loginPassword = emp.login_password ? emp.login_password : '';

        if (!loginId) {
            loginId = generateDefaultLoginId(emp.name, usedIds);
            needsUpdate = true;
        }
        if (!loginPassword) {
            loginPassword = 'tutor123';
            needsUpdate = true;
        }

        if (needsUpdate) {
            await run('UPDATE employees SET login_id = ?, login_password = ? WHERE id = ?', [loginId, loginPassword, emp.id]);
        }
    }
}

getAdminCredentials = async () => {
    const uRow = await get('SELECT value FROM settings WHERE key = ?', ['adminUser']);
    const pRow = await get('SELECT value FROM settings WHERE key = ?', ['adminPassword']);
    let username = process.env.ADMIN_USER || 'admin';
    let password = process.env.ADMIN_PASSWORD || 'admin123';
    if (uRow && uRow.value) {
        try { username = JSON.parse(uRow.value); } catch { username = uRow.value; }
    }
    if (pRow && pRow.value) {
        try { password = JSON.parse(pRow.value); } catch { password = pRow.value; }
    }
    return { username: String(username || 'admin'), password: String(password || 'admin123') };
};

updateAdminCredentials = async (newUsername, newPassword) => {
    if (newUsername) {
        await run(
            isPostgres
                ? 'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2'
                : 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
            ['adminUser', JSON.stringify(newUsername.trim())]
        );
    }
    if (newPassword) {
        await run(
            isPostgres
                ? 'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2'
                : 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
            ['adminPassword', JSON.stringify(newPassword.trim())]
        );
    }
};

updateEmployeePassword = async (employeeId, newPassword) => {
    await run('UPDATE employees SET login_password = ? WHERE id = ?', [String(newPassword).trim(), employeeId]);
};

// Reconstruct complete state object from relational tables
getFullState = async () => {
    const settingRows = await all('SELECT key, value FROM settings');
    const settingsMap = {};
    settingRows.forEach(r => {
        try {
            settingsMap[r.key] = JSON.parse(r.value);
        } catch {
            settingsMap[r.key] = r.value;
        }
    });

    const leaveTypeRows = await all('SELECT code, name, default_days FROM leave_types ORDER BY code');
    const leaveTypes = leaveTypeRows.map(r => ({
        code: r.code,
        name: r.name,
        defaultDays: parseInt(r.default_days || 0, 10)
    }));

    const holidayRows = await all('SELECT date, name FROM holidays ORDER BY date ASC');
    const holidays = holidayRows.map(r => ({ date: r.date, name: r.name }));

    const empRows = await all('SELECT id, name, email, role, department, status, joining_date, salary, custom_entitlements, login_id, login_password, payroll_details FROM employees ORDER BY name ASC');
    const usedIds = new Set(['admin']);
    empRows.forEach(r => {
        if (r.login_id) usedIds.add(r.login_id.trim().toLowerCase());
    });

    const employees = empRows.map(r => {
        let customEntitlements = null;
        if (r.custom_entitlements) {
            try {
                customEntitlements = typeof r.custom_entitlements === 'string'
                    ? JSON.parse(r.custom_entitlements)
                    : r.custom_entitlements;
            } catch {
                customEntitlements = null;
            }
        }
        let payrollDetails = null;
        if (r.payroll_details) {
            try {
                payrollDetails = typeof r.payroll_details === 'string'
                    ? JSON.parse(r.payroll_details)
                    : r.payroll_details;
            } catch {
                payrollDetails = null;
            }
        }
        return {
            id: r.id,
            name: r.name,
            email: r.email,
            role: r.role,
            department: r.department,
            status: r.status,
            joiningDate: r.joining_date,
            salary: parseFloat(r.salary) || 0,
            loginId: r.login_id || generateDefaultLoginId(r.name, usedIds),
            loginPassword: r.login_password || 'tutor123',
            customEntitlements,
            payrollDetails
        };
    });

    const leaveRows = await all('SELECT id, employee_id, leave_type, start_date, end_date, remarks, logged_at, reporting_date, is_exception FROM leaves ORDER BY start_date DESC');
    const leaves = leaveRows.map(r => ({
        id: r.id,
        employeeId: r.employee_id,
        leaveType: r.leave_type,
        startDate: r.start_date,
        endDate: r.end_date,
        remarks: r.remarks,
        loggedAt: r.logged_at,
        reportingDate: r.reporting_date || undefined,
        isException: Boolean(r.is_exception)
    }));

    const unexpectedRows = await all('SELECT date, name FROM unexpected_holidays ORDER BY date ASC');
    const unexpectedHolidays = unexpectedRows.map(r => ({ date: r.date, name: r.name }));

    const weekendRows = await all('SELECT date, name FROM weekend_working_days ORDER BY date ASC');
    const weekendWorkingDays = weekendRows.map(r => ({ date: r.date, name: r.name }));

    return {
        activeYear: settingsMap.activeYear || DEFAULT_SEED_DATA.activeYear,
        sandwichRuleEnabled: settingsMap.sandwichRuleEnabled !== undefined ? settingsMap.sandwichRuleEnabled : DEFAULT_SEED_DATA.sandwichRuleEnabled,
        defaultEntitlements: settingsMap.defaultEntitlements || DEFAULT_SEED_DATA.defaultEntitlements,
        leaveTypes: leaveTypes.length > 0 ? leaveTypes : DEFAULT_SEED_DATA.leaveTypes,
        holidays,
        employees,
        leaves,
        unexpectedHolidays,
        weekendWorkingDays
    };
};

// Save a single leave entry atomically (used by Tutor self-service leave submission)
addSingleLeave = async (lv) => {
    await run(
        'INSERT INTO leaves (id, employee_id, leave_type, start_date, end_date, remarks, logged_at, reporting_date, is_exception) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
            lv.id,
            lv.employeeId,
            lv.leaveType,
            lv.startDate,
            lv.endDate,
            lv.remarks || '',
            lv.loggedAt || new Date().toISOString(),
            lv.reportingDate || lv.startDate,
            isPostgres ? Boolean(lv.isException) : (lv.isException ? 1 : 0)
        ]
    );
};

// Transactionally save complete state object into relational tables
saveFullState = async (state) => {
    if (!state) return;

    let pgClient = null;
    if (isPostgres) {
        pgClient = await pgPool.connect();
        await pgClient.query('BEGIN');
    } else {
        await run('BEGIN TRANSACTION');
    }

    const txRun = async (sql, params = []) => {
        return isPostgres ? run(sql, params, pgClient) : run(sql, params);
    };

    try {
        // 1. Settings
        const settingsToSave = [
            ['activeYear', JSON.stringify(state.activeYear || 2026)],
            ['sandwichRuleEnabled', JSON.stringify(state.sandwichRuleEnabled !== false)],
            ['defaultEntitlements', JSON.stringify(state.defaultEntitlements || DEFAULT_SEED_DATA.defaultEntitlements)]
        ];
        for (const [key, val] of settingsToSave) {
            await txRun(
                isPostgres
                    ? 'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2'
                    : 'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
                [key, val]
            );
        }

        // 2. Leave Types
        if (Array.isArray(state.leaveTypes)) {
            await txRun('DELETE FROM leave_types');
            for (const lt of state.leaveTypes) {
                await txRun(
                    'INSERT INTO leave_types (code, name, default_days) VALUES (?, ?, ?)',
                    [lt.code, lt.name, lt.defaultDays || 0]
                );
            }
        }

        // 3. Holidays
        if (Array.isArray(state.holidays)) {
            await txRun('DELETE FROM holidays');
            for (const h of state.holidays) {
                await txRun(
                    'INSERT INTO holidays (date, name) VALUES (?, ?)',
                    [h.date, h.name]
                );
            }
        }

        // 4. Employees
        if (Array.isArray(state.employees)) {
            await txRun('DELETE FROM employees');
            const usedIds = new Set(['admin']);
            state.employees.forEach(e => {
                if (e.loginId) usedIds.add(e.loginId.trim().toLowerCase());
            });
            for (const emp of state.employees) {
                const customEntStr = emp.customEntitlements ? JSON.stringify(emp.customEntitlements) : null;
                const payrollDetStr = emp.payrollDetails ? JSON.stringify(emp.payrollDetails) : null;
                const loginId = (emp.loginId || '').trim() || generateDefaultLoginId(emp.name, usedIds);
                const loginPassword = emp.loginPassword || 'tutor123';
                await txRun(
                    'INSERT INTO employees (id, name, email, role, department, status, joining_date, salary, custom_entitlements, login_id, login_password, payroll_details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [emp.id, emp.name, emp.email || '', emp.role || '', emp.department || '', emp.status || 'Active', emp.joiningDate || '', emp.salary || 0, customEntStr, loginId, loginPassword, payrollDetStr]
                );
            }
        }

        // 5. Leaves
        if (Array.isArray(state.leaves)) {
            await txRun('DELETE FROM leaves');
            for (const lv of state.leaves) {
                await txRun(
                    'INSERT INTO leaves (id, employee_id, leave_type, start_date, end_date, remarks, logged_at, reporting_date, is_exception) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        lv.id,
                        lv.employeeId,
                        lv.leaveType,
                        lv.startDate,
                        lv.endDate,
                        lv.remarks || '',
                        lv.loggedAt || new Date().toISOString(),
                        lv.reportingDate || lv.startDate,
                        isPostgres ? Boolean(lv.isException) : (lv.isException ? 1 : 0)
                    ]
                );
            }
        }

        // 6. Unexpected Holidays
        if (Array.isArray(state.unexpectedHolidays)) {
            await txRun('DELETE FROM unexpected_holidays');
            for (const uh of state.unexpectedHolidays) {
                await txRun(
                    'INSERT INTO unexpected_holidays (date, name) VALUES (?, ?)',
                    [uh.date, uh.name]
                );
            }
        }

        // 7. Weekend Working Days
        if (Array.isArray(state.weekendWorkingDays)) {
            await txRun('DELETE FROM weekend_working_days');
            for (const ww of state.weekendWorkingDays) {
                await txRun(
                    'INSERT INTO weekend_working_days (date, name) VALUES (?, ?)',
                    [ww.date, ww.name]
                );
            }
        }

        if (isPostgres) {
            await pgClient.query('COMMIT');
        } else {
            await run('COMMIT');
        }
    } catch (err) {
        if (isPostgres) {
            await pgClient.query('ROLLBACK').catch(() => {});
        } else {
            await run('ROLLBACK').catch(() => {});
        }
        throw err;
    } finally {
        if (pgClient) pgClient.release();
    }
};

module.exports = {
    isPostgres,
    db,
    run,
    get,
    all,
    exec,
    initSchema,
    getFullState,
    saveFullState,
    addSingleLeave,
    getAdminCredentials,
    updateAdminCredentials,
    updateEmployeePassword,
    DEFAULT_SEED_DATA
};
