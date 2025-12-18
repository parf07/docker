// server.js
import express from 'express';
import sqlite3 from 'sqlite3';
import bodyParser from 'body-parser';
import cors from 'cors';

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Initialize SQLite database
const db = new sqlite3.Database('./family_members.db', (err) => {
    if (err) {
        console.error('Error opening database', err.message);
    } else {
        console.log('Connected to SQLite database.');
    }
});

// Create tables if they don't exist
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS families (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        family_name TEXT NOT NULL,
        sector TEXT NOT NULL DEFAULT 'Kibungo'
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        family_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        relationship TEXT NOT NULL,
        FOREIGN KEY(family_id) REFERENCES families(id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS performance_duties (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER,
        family_id INTEGER,
        duty TEXT NOT NULL,
        status TEXT DEFAULT 'Pending',
        FOREIGN KEY(member_id) REFERENCES members(id),
        FOREIGN KEY(family_id) REFERENCES families(id)
    )`);
});

// Routes
app.get('/', (req, res) => {
    res.json({ message: 'DUHIGURE MU MIRYANGO API is running' });
});

// ========== FAMILY ROUTES ==========
app.get('/families', (req, res) => {
    db.all(`SELECT * FROM families ORDER BY family_name`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.get('/families/:id', (req, res) => {
    const { id } = req.params;
    db.get(`SELECT * FROM families WHERE id = ?`, [id], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: 'Family not found' });
        res.json(row);
    });
});

app.post('/families', (req, res) => {
    const { family_name, sector } = req.body;
    if (!family_name) {
        return res.status(400).json({ error: 'Family name is required' });
    }

    db.run(
        `INSERT INTO families (family_name, sector) VALUES (?, ?)`,
        [family_name, sector || 'Kibungo'],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.status(201).json({
                message: 'Family created successfully',
                family_id: this.lastID
            });
        }
    );
});

app.put('/families/:id', (req, res) => {
    const { id } = req.params;
    const { family_name, sector } = req.body;

    db.run(
        `UPDATE families SET family_name = ?, sector = ? WHERE id = ?`,
        [family_name, sector || 'Kibungo', id],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            if (this.changes === 0) return res.status(404).json({ error: 'Family not found' });
            res.json({ message: 'Family updated successfully' });
        }
    );
});

app.delete('/families/:id', (req, res) => {
    const { id } = req.params;

    db.run(`DELETE FROM performance_duties WHERE family_id = ?`, [id], () => {
        db.run(`DELETE FROM members WHERE family_id = ?`, [id], () => {
            db.run(`DELETE FROM families WHERE id = ?`, [id], function (err) {
                if (err) return res.status(500).json({ error: err.message });
                if (this.changes === 0) return res.status(404).json({ error: 'Family not found' });
                res.json({ message: 'Family and all related data deleted successfully' });
            });
        });
    });
});

// ========== MEMBER ROUTES ==========
app.get('/members', (req, res) => {
    db.all(`SELECT * FROM members ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/members', (req, res) => {
    const { family_id, name, email, phone, relationship, performanceDuties } = req.body;

    if (!family_id || !name || !email || !phone || !relationship) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    db.run(
        `INSERT INTO members (family_id, name, email, phone, relationship) VALUES (?, ?, ?, ?, ?)`,
        [family_id, name, email, phone, relationship],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });

            const memberId = this.lastID;

            if (performanceDuties?.length) {
                performanceDuties.forEach(duty => {
                    db.run(
                        `INSERT INTO performance_duties (member_id, family_id, duty) VALUES (?, ?, ?)`,
                        [memberId, family_id, duty]
                    );
                });
            }

            res.status(201).json({
                message: 'Member created successfully',
                member_id: memberId
            });
        }
    );
});

// ========== DUTY ROUTES ==========
app.get('/duties', (req, res) => {
    db.all(`SELECT * FROM performance_duties ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/duties', (req, res) => {
    const { family_id, member_id, duty, status } = req.body;

    if (!family_id || !duty) {
        return res.status(400).json({ error: 'Family ID and duty are required' });
    }

    db.run(
        `INSERT INTO performance_duties (family_id, member_id, duty, status) VALUES (?, ?, ?, ?)`,
        [family_id, member_id || null, duty, status || 'Pending'],
        function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.status(201).json({
                message: 'Duty assigned successfully',
                duty_id: this.lastID
            });
        }
    );
});

// ========== STATS ==========
app.get('/stats', (req, res) => {
    const stats = {};
    db.get(`SELECT COUNT(*) count FROM families`, (_, r1) => {
        stats.totalFamilies = r1.count;
        db.get(`SELECT COUNT(*) count FROM members`, (_, r2) => {
            stats.totalMembers = r2.count;
            db.get(`SELECT COUNT(*) count FROM performance_duties`, (_, r3) => {
                stats.totalDuties = r3.count;
                db.get(
                    `SELECT COUNT(*) count FROM performance_duties WHERE status='Pending'`,
                    (_, r4) => {
                        stats.pendingDuties = r4.count;
                        res.json(stats);
                    }
                );
            });
        });
    });
});

// ✅ FIXED SERVER START (KUBERNETES READY)
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    console.log(`API endpoints available:`);
    console.log(`  - GET    /families`);
    console.log(`  - POST   /families`);
    console.log(`  - GET    /members`);
    console.log(`  - POST   /members`);
    console.log(`  - GET    /duties`);
    console.log(`  - POST   /duties`);
    console.log(`  - GET    /stats`);
});
