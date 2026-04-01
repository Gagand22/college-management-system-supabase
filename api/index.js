const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret_in_production';

// --- 1. SUPABASE CONNECTION ---
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_KEY
);

// --- 2. MIDDLEWARE ---
app.use(cors());
app.use(express.json());

// --- 3. AUTH MIDDLEWARE ---
function authMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'No token provided' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (e) {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
}

function requireRole(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        next();
    };
}

// --- 4. HELPERS ---

const subjects = {
    "BCA": ["Java Programming", "Data Structures", "DBMS", "Computer Networks", "Operating Systems"],
    "BBA": ["Business Studies", "Marketing Mgmt", "HR Management", "Business Law", "Business Ethics"],
    "BCOM": ["Accounting", "Economics", "Taxation", "Business Stats", "Banking"]
};

function generateTimetable(courseName) {
    const subs = subjects[courseName] || [];
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    let schedule = {};

    days.forEach((day, index) => {
        let isOddDay = ((index + 1) % 2 !== 0);
        if (isOddDay) {
            schedule[day] = [
                { time: "02:00 PM - 02:50 PM", subject: subs[0] || "General", room: "Room 101", period: 1 },
                { time: "02:50 PM - 03:40 PM", subject: subs[1] || "General", room: "Room 102", period: 2 },
                { time: "03:40 PM - 04:30 PM", subject: subs[2] || "General", room: "Lab A", period: 3 },
                { time: "04:30 PM - 05:20 PM", subject: subs[3] || "General", room: "Room B", period: 4 }
            ];
        } else {
            schedule[day] = [
                { time: "09:00 AM - 09:50 AM", subject: subs[4] || "General", room: "Room 201", period: 1 },
                { time: "09:50 AM - 10:40 AM", subject: subs[0] || "General", room: "Room 202", period: 2 },
                { time: "10:40 AM - 11:30 AM", subject: subs[1] || "General", room: "Room 203", period: 3 },
                { time: "11:30 AM - 12:20 PM", subject: subs[2] || "General", room: "Lab C", period: 4 }
            ];
        }
    });
    return schedule;
}

async function calculateAttendance(studentId) {
    const { data, error } = await supabase.from('attendance').select('*').eq('studentId', studentId);
    if (error) throw error;

    const rows = data || [];
    const total = rows.length;
    const present = rows.filter(r => r.status === 'present').length;
    const percent = total === 0 ? 0 : ((present / total) * 100).toFixed(1);

    // IST timezone fix
    const now = new Date();
    const istOffset = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + istOffset);
    const currentMonth = istNow.getUTCMonth();
    const currentYear = istNow.getUTCFullYear();

    const monthly = rows.filter(r => {
        const d = new Date(r.date);
        return d.getUTCMonth() === currentMonth && d.getUTCFullYear() === currentYear;
    });
    const monthlyTotal = monthly.length;
    const monthlyPresent = monthly.filter(r => r.status === 'present').length;
    const monthlyPercent = monthlyTotal === 0 ? 0 : ((monthlyPresent / monthlyTotal) * 100).toFixed(1);

    return {
        semesterPercentage: percent,
        total,
        present,
        monthlyPercentage: monthlyPercent,
        monthlyTotal,
        monthlyPresent
    };
}

async function calculateSubjectAttendance(studentId) {
    const { data, error } = await supabase.from('attendance').select('*').eq('studentId', studentId);
    if (error) return [];
    const rows = data || [];
    let subjectStats = {};

    rows.forEach(record => {
        if (!subjectStats[record.subject]) subjectStats[record.subject] = { total: 0, present: 0 };
        subjectStats[record.subject].total++;
        if (record.status === 'present') subjectStats[record.subject].present++;
    });

    let result = [];
    for (let sub in subjectStats) {
        let stats = subjectStats[sub];
        let percent = ((stats.present / stats.total) * 100).toFixed(1);
        result.push({
            subject: sub,
            present: stats.present,
            total: stats.total,
            percentage: percent,
            isShortage: percent < 75
        });
    }
    return result;
}

// --- 5. ROUTES ---

// PUBLIC: Login
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ success: false, message: 'Username and password are required' });
    }
    if (username.length > 100 || password.length > 200) {
        return res.status(400).json({ success: false, message: 'Invalid input' });
    }

    const { data: user, error } = await supabase
        .from('users')
        .select('*')
        .eq('username', username.trim())
        .single();

    if (error || !user) return res.status(401).json({ success: false, message: 'Invalid Credentials' });

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) return res.status(401).json({ success: false, message: 'Invalid Credentials' });

    const token = jwt.sign(
        { id: user.id, username: user.username, role: user.role },
        JWT_SECRET,
        { expiresIn: '8h' }
    );

    const { password: _p, ...safeUser } = user;
    res.json({ success: true, user: safeUser, token });
});

app.get('/api/student/subjects/:course', authMiddleware, (req, res) => {
    const course = req.params.course;
    if (!subjects[course]) return res.status(400).json({ error: 'Invalid course' });
    res.json(subjects[course]);
});

app.get('/api/student/timetable/:course', authMiddleware, (req, res) => {
    const course = req.params.course;
    if (!subjects[course]) return res.status(400).json({ error: 'Invalid course' });
    res.json(generateTimetable(course));
});

app.get('/api/student/attendance/:id', authMiddleware, async (req, res) => {
    if (req.user.role === 'student' && String(req.user.id) !== String(req.params.id)) {
        return res.status(403).json({ error: 'Access denied' });
    }
    try {
        const overall = await calculateAttendance(req.params.id);
        const subjectWise = await calculateSubjectAttendance(req.params.id);
        const { data: history } = await supabase
            .from('attendance')
            .select('*')
            .eq('studentId', req.params.id)
            .order('date', { ascending: false });
        res.json({ overall, subjects: subjectWise, history: history || [] });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/teacher/today', authMiddleware, requireRole('teacher', 'admin'), (req, res) => {
    const { subjectsAssigned } = req.body;
    if (!Array.isArray(subjectsAssigned)) {
        return res.status(400).json({ error: 'subjectsAssigned must be an array' });
    }
    const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
    let classes = [];
    Object.keys(subjects).forEach(c => {
        generateTimetable(c)[day]?.forEach(s => {
            if (subjectsAssigned.includes(s.subject)) classes.push({ ...s, course: c });
        });
    });
    res.json({ day, classes });
});

app.get('/api/admin/students/:course', authMiddleware, requireRole('admin', 'teacher'), async (req, res) => {
    const course = req.params.course;
    if (!subjects[course]) return res.status(400).json({ error: 'Invalid course' });

    const { data: students } = await supabase
        .from('users')
        .select('id, name, rollnumber, course, email, semester')
        .eq('course', course)
        .eq('role', 'student');

    const list = await Promise.all(
        (students || []).map(async s => ({
            ...s,
            stats: await calculateAttendance(s.id)
        }))
    );
    res.json(list);
});

app.post('/api/admin/attendance', authMiddleware, requireRole('admin', 'teacher'), async (req, res) => {
    const { date, subject, courseId, period, absentRollNumbers } = req.body;

    if (!date || !subject || !courseId || !period) {
        return res.status(400).json({ error: 'date, subject, courseId and period are required' });
    }
    if (!subjects[courseId]) {
        return res.status(400).json({ error: 'Invalid course' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' });
    }
    const periodNum = parseInt(period);
    if (isNaN(periodNum) || periodNum < 1 || periodNum > 4) {
        return res.status(400).json({ error: 'Period must be between 1 and 4' });
    }
    if (!Array.isArray(absentRollNumbers)) {
        return res.status(400).json({ error: 'absentRollNumbers must be an array' });
    }

    const { data: students } = await supabase
        .from('users')
        .select('id, rollnumber')
        .eq('course', courseId)
        .eq('role', 'student')
        .order('rollnumber', { ascending: true });

    if (!students || students.length === 0) {
        return res.status(404).json({ error: 'No students found for this course' });
    }

    const absentNums = absentRollNumbers
        .map(n => parseInt(n))
        .filter(n => !isNaN(n));

    const records = students.map((s, i) => ({
        studentId: s.id,
        date,
        subject,
        period: periodNum,
        status: absentNums.includes(i + 1) ? 'absent' : 'present'
    }));

    await supabase
        .from('attendance')
        .delete()
        .eq('date', date)
        .eq('subject', subject)
        .eq('period', periodNum);

    const { error: insertError } = await supabase.from('attendance').insert(records);
    if (insertError) return res.status(500).json({ error: insertError.message });

    res.json({ success: true, message: 'Attendance Marked Successfully' });
});

app.get('/api/admin/shortage/:course', authMiddleware, requireRole('admin', 'teacher'), async (req, res) => {
    const course = req.params.course;
    if (!subjects[course]) return res.status(400).json({ error: 'Invalid course' });

    const { data: students } = await supabase
        .from('users')
        .select('id, name, rollnumber, course')
        .eq('course', course)
        .eq('role', 'student');

    const list = [];
    for (const s of (students || [])) {
        const stats = await calculateAttendance(s.id);
        if (stats.total > 0 && parseFloat(stats.semesterPercentage) < 75) {
            list.push({ ...s, stats });
        }
    }
    res.json(list);
});

// --- 6. LOCAL & VERCEL DEPLOYMENT CONFIG ---
if (require.main === module) {
    app.use(express.static(path.join(__dirname, '..')));
    app.get('/', (req, res) => {
        res.sendFile(path.join(__dirname, '..', 'index.html'));
    });
    app.listen(PORT, () => {
        console.log(`✅ Local Server running at: http://localhost:${PORT}`);
        console.log(`🗄️  Connected to Supabase`);
    });
}

module.exports = app;