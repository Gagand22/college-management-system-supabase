let currentUser = null;
let authToken = null;
let cachedAttendance = null;

// --- TOAST NOTIFICATION ---
function showToast(message, type = 'success') {
    const existing = document.getElementById('toast-container');
    if (existing) existing.remove();

    const container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = `
        position: fixed; bottom: 30px; right: 30px; z-index: 9999;
        background: ${type === 'success' ? '#059669' : type === 'error' ? '#dc2626' : '#d97706'};
        color: white; padding: 14px 22px; border-radius: 12px;
        font-size: 0.95rem; font-weight: 600; font-family: 'Outfit', sans-serif;
        box-shadow: 0 10px 30px rgba(0,0,0,0.2);
        animation: slideInToast 0.3s ease-out forwards;
        max-width: 320px; line-height: 1.5;
    `;
    container.innerText = message;
    document.body.appendChild(container);

    setTimeout(() => {
        container.style.animation = 'slideOutToast 0.3s ease-in forwards';
        setTimeout(() => container.remove(), 300);
    }, 3500);
}

// --- AUTHENTICATED FETCH HELPER ---
async function apiFetch(url, options = {}) {
    const headers = {
        'Content-Type': 'application/json',
        ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}),
        ...options.headers
    };
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
        showToast('Session expired. Please sign in again.', 'error');
        setTimeout(() => logout(), 1500);
        throw new Error('Unauthorized');
    }
    return res;
}

// --- LOGIN ---
async function handleLogin(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    const originalText = btn.innerText;
    btn.innerText = 'Signing in...';
    btn.disabled = true;

    try {
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: document.getElementById('username').value.trim(),
                password: document.getElementById('password').value
            })
        });
        const data = await res.json();
        if (data.success) {
            currentUser = data.user;
            authToken = data.token;
            cachedAttendance = null;
            initApp();
        } else {
            showToast(data.message || 'Invalid credentials', 'error');
            btn.innerText = originalText;
            btn.disabled = false;
        }
    } catch (err) {
        showToast('Server error. Please try again.', 'error');
        btn.innerText = originalText;
        btn.disabled = false;
    }
}

function initApp() {
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app-screen').style.display = 'flex';
    document.getElementById('user-name-display').innerText = currentUser.name;
    document.getElementById('user-role-display').innerText = currentUser.role.toUpperCase();
    document.getElementById('user-avatar').innerText = currentUser.name.charAt(0);

    const menu = document.getElementById('nav-menu');

    if (currentUser.role === 'student') {
        menu.innerHTML = `
            <div class="nav-item active" onclick="navigate('dashboard', this)">📊 Dashboard</div>
            <div class="nav-item" onclick="navigate('timetable', this)">📅 Timetable</div>
            <div class="nav-item" onclick="navigate('attendance', this)">📈 Attendance</div>
            <div class="nav-item mobile-logout" onclick="logout()">🚪 Sign Out</div>
        `;
        navigate('dashboard');
    } else if (currentUser.role === 'teacher') {
        menu.innerHTML = `
            <div class="nav-item active" onclick="navigate('dashboard', this)">📅 My Schedule</div>
            <div class="nav-item" onclick="navigate('mark-attendance', this)">✏️ Mark Attendance</div>
            <div class="nav-item" onclick="navigate('students', this)">👥 Students</div>
            <div class="nav-item" onclick="navigate('shortage', this)">⚠️ Shortage List</div>
            <div class="nav-item mobile-logout" onclick="logout()">🚪 Sign Out</div>
        `;
        navigate('dashboard');
    } else {
        menu.innerHTML = `
            <div class="nav-item active" onclick="navigate('dashboard', this)">🏫 Overview</div>
            <div class="nav-item" onclick="navigate('mark-attendance', this)">✏️ Mark Attendance</div>
            <div class="nav-item" onclick="navigate('students', this)">👥 Students</div>
            <div class="nav-item" onclick="navigate('shortage', this)">⚠️ Shortage List</div>
            <div class="nav-item mobile-logout" onclick="logout()">🚪 Sign Out</div>
        `;
        navigate('dashboard');
    }
}

function logout() {
    currentUser = null;
    authToken = null;
    cachedAttendance = null;
    location.reload();
}

function navigate(page, el) {
    if (el) {
        document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
        el.classList.add('active');
    }
    const titles = {
        'dashboard': 'Dashboard',
        'timetable': 'Class Timetable',
        'attendance': 'Attendance Report',
        'mark-attendance': 'Mark Attendance',
        'students': 'Student Directory',
        'shortage': 'Attendance Shortage'
    };
    document.getElementById('page-title').innerText = titles[page] || 'Dashboard';
    const content = document.getElementById('main-content');
    content.innerHTML = '';
    content.className = 'content-area fade-in';

    if (currentUser.role === 'student') loadStudentPage(page);
    else loadAdminPage(page);
}

window.switchTab = function (tabName, btn) {
    document.querySelectorAll('.tab-content').forEach(el => el.style.display = 'none');
    document.getElementById(`tab-${tabName}`).style.display = 'block';
    document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
    btn.classList.add('active');
}

// --- STUDENT PAGES ---
async function loadStudentPage(page) {
    // Fetch attendance once and cache it
    if (!cachedAttendance) {
        try {
            const attRes = await apiFetch(`/api/student/attendance/${currentUser.id}`);
            cachedAttendance = await attRes.json();
        } catch (e) {
            if (e.message !== 'Unauthorized') showToast('Failed to load attendance data', 'error');
            return;
        }
    }
    const attData = cachedAttendance;

    if (page === 'dashboard') {
        const isLow = attData.overall.semesterPercentage < 75 && attData.overall.total > 0;
        document.getElementById('main-content').innerHTML = `
            ${isLow ? `<div class="card" style="background:#fee2e2; border-color:#fca5a5; margin-bottom:24px; display:flex; align-items:center; gap:15px;">
                <div style="font-size:2.5rem;">🚨</div>
                <div><h3 style="color:#991b1b; margin-bottom:5px;">Low Attendance Warning</h3>
                <p style="color:#b91c1c;">You are below 75%. You need to improve immediately.</p></div>
            </div>` : ''}
            <div class="grid-dashboard">
                <div class="card stat-card">
                    <div class="stat-icon" style="background:#e0f2fe; color:#0284c7">📅</div>
                    <div class="stat-info">
                        <h3>${attData.overall.monthlyPercentage}%</h3>
                        <p>Monthly Attendance</p>
                        <small style="color:var(--text-muted)">${attData.overall.monthlyPresent}/${attData.overall.monthlyTotal} Classes</small>
                    </div>
                </div>
                <div class="card stat-card">
                    <div class="stat-icon">🎓</div>
                    <div class="stat-info">
                        <h3>${attData.overall.semesterPercentage}%</h3>
                        <p>Semester Attendance</p>
                        <small style="color:var(--text-muted)">${attData.overall.present}/${attData.overall.total} Classes</small>
                    </div>
                </div>
            </div>
            <div class="card">
                <h3 style="margin-bottom:15px; border-bottom:1px solid #f3f4f6; padding-bottom:10px;">My Profile</h3>
                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:15px;">
                    <div><strong>Roll Number:</strong> ${currentUser.rollnumber || 'N/A'}</div>
                    <div><strong>Course:</strong> ${currentUser.course || 'N/A'}</div>
                    <div><strong>Email:</strong> ${currentUser.email || 'N/A'}</div>
                    <div><strong>Semester:</strong> ${currentUser.semester || 'N/A'}</div>
                </div>
            </div>
        `;

    } else if (page === 'attendance') {
        const total = attData.overall.total;
        const present = attData.overall.present;
        const absent = total - present;

        const dailyLogHtml = attData.history.map(h =>
            `<tr>
                <td><strong>${h.date}</strong></td>
                <td>${h.subject}</td>
                <td><span class="badge ${h.status === 'present' ? 'badge-green' : 'badge-red'}">${h.status.toUpperCase()}</span></td>
                <td>Period ${h.period}</td>
            </tr>`
        ).join('');

        const subjectHtml = attData.subjects.map(s =>
            `<tr>
                <td><strong>${s.subject}</strong></td>
                <td style="text-align:center">${s.total}</td>
                <td style="text-align:center; color:#059669">${s.present}</td>
                <td style="text-align:center; color:#dc2626">${s.total - s.present}</td>
                <td style="text-align:center"><span class="badge ${s.isShortage ? 'badge-red' : 'badge-green'}">${s.percentage}%</span></td>
            </tr>`
        ).join('');

        document.getElementById('main-content').innerHTML = `
            <div class="tabs">
                <button class="tab-btn active" onclick="switchTab('overview', this)">📊 Overview</button>
                <button class="tab-btn" onclick="switchTab('subjects', this)">📚 Class-wise</button>
                <button class="tab-btn" onclick="switchTab('daily', this)">📅 Daily Log</button>
            </div>
            <div id="tab-overview" class="tab-content">
                <div class="grid-dashboard">
                    <div class="card stat-card"><div class="stat-icon" style="background:#f3f4f6; color:#4b5563">📚</div><div class="stat-info"><h3>${total}</h3><p>Total Classes</p></div></div>
                    <div class="card stat-card"><div class="stat-icon" style="background:#d1fae5; color:#059669">✅</div><div class="stat-info"><h3>${present}</h3><p>Present</p></div></div>
                    <div class="card stat-card"><div class="stat-icon" style="background:#fee2e2; color:#dc2626">❌</div><div class="stat-info"><h3>${absent}</h3><p>Absent</p></div></div>
                </div>
            </div>
            <div id="tab-subjects" class="tab-content" style="display:none;">
                <div class="card" style="padding:0; overflow:hidden;">
                    <div class="table-container" style="border:none; border-radius:0;">
                        <table><thead><tr><th>Subject</th><th style="text-align:center">Total</th><th style="text-align:center">Present</th><th style="text-align:center">Absent</th><th style="text-align:center">%</th></tr></thead>
                        <tbody>${subjectHtml || '<tr><td colspan="5" style="text-align:center; padding:30px;">No records found.</td></tr>'}</tbody></table>
                    </div>
                </div>
            </div>
            <div id="tab-daily" class="tab-content" style="display:none;">
                <div class="card" style="padding:0; overflow:hidden;">
                    <div class="table-container" style="border:none; border-radius:0;">
                        <table><thead><tr><th>Date</th><th>Subject</th><th>Status</th><th>Period</th></tr></thead>
                        <tbody>${dailyLogHtml || '<tr><td colspan="4" style="text-align:center; padding:30px;">No records found.</td></tr>'}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

    } else if (page === 'timetable') {
        try {
            const res = await apiFetch(`/api/student/timetable/${currentUser.course}`);
            const schedule = await res.json();
            const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
            let html = `<div class="card">`;
            days.forEach(day => {
                const slots = schedule[day] || [];
                html += `
                    <div style="margin-bottom:20px; padding-bottom:20px; border-bottom:1px solid #f3f4f6;">
                        <h4 style="color:var(--primary); margin-bottom:12px; font-size:1.2rem;">${day}</h4>
                        ${slots.map(s => `
                            <div style="background:#f9fafb; padding:15px; margin-bottom:10px; border-radius:12px; display:flex; justify-content:space-between; align-items:center; border-left:5px solid var(--primary); box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
                                <div><span style="font-weight:700; font-size:1.05rem; color:var(--text-main);">${s.subject}</span></div>
                                <div style="text-align:right;">
                                    <span style="font-size:0.9rem; color:var(--text-muted); display:block;">${s.time}</span>
                                    <span style="font-size:0.85rem; color:var(--primary); font-weight:600;">${s.room}</span>
                                </div>
                            </div>`).join('')}
                    </div>`;
            });
            html += `</div>`;
            document.getElementById('main-content').innerHTML = html;
        } catch (e) {
            if (e.message !== 'Unauthorized') showToast('Failed to load timetable', 'error');
        }
    }
}

// --- ADMIN / TEACHER PAGES ---
async function loadAdminPage(page) {
    if (page === 'dashboard') {
        if (currentUser.role === 'teacher') {
            try {
                const res = await apiFetch('/api/teacher/today', {
                    method: 'POST',
                    body: JSON.stringify({ subjectsAssigned: currentUser.subjects || [] })
                });
                const data = await res.json();
                document.getElementById('main-content').innerHTML = `
                    <div style="margin-bottom:20px;">
                        <h2 style="margin-bottom:5px;">Good Day, ${currentUser.name}! 👋</h2>
                        <p style="color:var(--text-muted);">Here is your schedule for <strong>${data.day}</strong>.</p>
                    </div>
                    <div class="card" style="margin-bottom:30px; background:linear-gradient(135deg, #0d9488, #0f766e); color:white;">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <h3 style="font-size:1.1rem; opacity:0.9; margin-bottom:5px;">Classes Scheduled Today</h3>
                                <div style="font-size:3rem; font-weight:800;">${data.classes.length}</div>
                            </div>
                            <div style="font-size:4rem; opacity:0.3;">📅</div>
                        </div>
                    </div>
                    <h3 style="margin-bottom:20px;">Today's Classes</h3>
                    <div class="grid-dashboard">
                        ${data.classes.map(c => `
                            <div class="card stat-card">
                                <div class="stat-icon" style="background:#e0e7ff; color:#4338ca">🔔</div>
                                <div class="stat-info">
                                    <h3 style="font-size:1.2rem; line-height:1.3; margin-bottom:5px;">${c.subject}</h3>
                                    <p style="margin-bottom:2px;">Period ${c.period} • ${c.room}</p>
                                    <small style="color:var(--text-muted); font-weight:600;">${c.time}</small>
                                    <div style="margin-top:8px;"><span class="badge badge-blue">${c.course}</span></div>
                                </div>
                            </div>`).join('')}
                        ${data.classes.length === 0 ? '<p>No classes scheduled for today. Enjoy your day!</p>' : ''}
                    </div>
                `;
            } catch (e) {
                if (e.message !== 'Unauthorized') showToast('Failed to load schedule', 'error');
            }
        } else {
            document.getElementById('main-content').innerHTML = `
                <div class="card" style="text-align:center; padding:50px;">
                    <div style="font-size:3rem; margin-bottom:15px;">👨‍💻</div>
                    <h2>Welcome Admin</h2>
                    <p style="color:var(--text-muted);">System is running smoothly. Use the sidebar to manage records.</p>
                </div>`;
        }

    } else if (page === 'mark-attendance') {
        document.getElementById('main-content').innerHTML = `
            <div class="card" style="max-width:800px; margin:0 auto;">
                <h3 style="margin-bottom:20px; border-bottom:1px solid #f3f4f6; padding-bottom:15px;">Mark Attendance</h3>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label">Course</label>
                        <select id="courseSelect" class="form-input" onchange="loadSubjects()">
                            <option value="">Select Course</option>
                            <option>BCA</option><option>BBA</option><option>BCOM</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Subject</label>
                        <select id="subjectSelect" class="form-input"><option>Select Course First</option></select>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Date</label>
                        <input type="date" id="attDate" class="form-input" value="${new Date().toISOString().split('T')[0]}">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Period</label>
                        <select id="periodSelect" class="form-input">
                            <option value="1">Period 1</option>
                            <option value="2">Period 2</option>
                            <option value="3">Period 3</option>
                            <option value="4">Period 4</option>
                        </select>
                    </div>
                </div>
                <div class="form-group">
                    <label class="form-label" style="color:#dc2626">Absent Students (Serial Numbers)</label>
                    <textarea id="absentList" rows="3" placeholder="e.g. 1, 3, 5"></textarea>
                    <small style="color:var(--text-muted); font-size:0.85rem; margin-top:5px; display:block;">Enter the Serial Number (1, 2, 3...) from the class list.</small>
                </div>
                <button class="btn-primary" onclick="submitAttendance()">Submit Attendance</button>
            </div>
        `;

    } else if (page === 'students') {
        document.getElementById('main-content').innerHTML = `
            <div class="card">
                <div style="margin-bottom:20px; display:flex; justify-content:space-between; align-items:center;">
                    <h3 style="margin:0;">Student Directory</h3>
                    <select id="studentCourse" class="form-input" style="max-width:200px" onchange="loadStudents()">
                        <option value="">Select Course</option>
                        <option>BCA</option><option>BBA</option><option>BCOM</option>
                    </select>
                </div>
                <div id="studentTable" class="table-container"></div>
            </div>`;

    } else if (page === 'shortage') {
        document.getElementById('main-content').innerHTML = `
            <div class="card">
                <div style="margin-bottom:20px;">
                    <h3 style="margin-bottom:10px;">Attendance Shortage</h3>
                    <select id="shortCourse" class="form-input" style="max-width:200px" onchange="loadShortage()">
                        <option value="">Select Course</option>
                        <option>BCA</option><option>BBA</option><option>BCOM</option>
                    </select>
                </div>
                <div id="shortTable" class="table-container"></div>
            </div>`;
    }
}

async function loadSubjects() {
    const c = document.getElementById('courseSelect').value;
    if (!c) return;
    try {
        const res = await apiFetch(`/api/student/subjects/${c}`);
        const subs = await res.json();
        document.getElementById('subjectSelect').innerHTML = subs.map(s => `<option>${s}</option>`).join('');
    } catch (e) {
        if (e.message !== 'Unauthorized') showToast('Failed to load subjects', 'error');
    }
}

async function submitAttendance() {
    const courseId = document.getElementById('courseSelect').value;
    const subject = document.getElementById('subjectSelect').value;
    const date = document.getElementById('attDate').value;
    const period = document.getElementById('periodSelect').value;
    const absentRaw = document.getElementById('absentList').value;

    if (!courseId || !subject || !date || !period) {
        return showToast('Please fill all fields', 'error');
    }

    const absentRollNumbers = absentRaw
        .split(',')
        .map(s => s.trim())
        .filter(s => s !== '');

    const btn = document.querySelector('.btn-primary');
    btn.innerText = 'Submitting...';
    btn.disabled = true;

    try {
        const res = await apiFetch('/api/admin/attendance', {
            method: 'POST',
            body: JSON.stringify({ courseId, subject, date, period, absentRollNumbers })
        });
        const data = await res.json();
        if (res.ok) {
            showToast(data.message || 'Attendance marked!', 'success');
            document.getElementById('absentList').value = '';
        } else {
            showToast(data.error || 'Failed to mark attendance', 'error');
        }
    } catch (e) {
        if (e.message !== 'Unauthorized') showToast('Server error', 'error');
    } finally {
        btn.innerText = 'Submit Attendance';
        btn.disabled = false;
    }
}

async function loadStudents() {
    const c = document.getElementById('studentCourse').value;
    if (!c) return;
    document.getElementById('studentTable').innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-muted);">Loading...</div>';
    try {
        const res = await apiFetch(`/api/admin/students/${c}`);
        const s = await res.json();
        document.getElementById('studentTable').innerHTML = `
            <table><thead><tr><th>S.No</th><th>Name</th><th>Roll No</th><th>Course</th><th>Attendance %</th></tr></thead>
            <tbody>${s.map((x, i) =>
            `<tr>
                <td><strong>${i + 1}</strong></td>
                <td>${x.name}</td>
                <td>${x.rollnumber || 'N/A'}</td>
                <td>${x.course}</td>
                <td><span class="badge ${x.stats.semesterPercentage < 75 ? 'badge-red' : 'badge-green'}">${x.stats.semesterPercentage}%</span></td>
            </tr>`).join('')}
            </tbody></table>`;
    } catch (e) {
        if (e.message !== 'Unauthorized') showToast('Failed to load students', 'error');
    }
}

async function loadShortage() {
    const c = document.getElementById('shortCourse').value;
    if (!c) return;
    document.getElementById('shortTable').innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-muted);">Loading...</div>';
    try {
        const res = await apiFetch(`/api/admin/shortage/${c}`);
        const s = await res.json();
        document.getElementById('shortTable').innerHTML = s.length
            ? `<table><thead><tr><th>Name</th><th>Roll No</th><th>Attendance %</th></tr></thead>
               <tbody>${s.map(x =>
                `<tr>
                    <td><strong>${x.name}</strong></td>
                    <td>${x.rollnumber || 'N/A'}</td>
                    <td><span class="badge badge-red">${x.stats.semesterPercentage}%</span></td>
                </tr>`).join('')}
               </tbody></table>`
            : '<div style="padding:40px; text-align:center; color:var(--text-muted);">Great! No shortage found in this course.</div>';
    } catch (e) {
        if (e.message !== 'Unauthorized') showToast('Failed to load shortage data', 'error');
    }
}