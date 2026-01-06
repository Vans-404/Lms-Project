// app.js
const API_BASE = ''; // same origin (http://localhost:3000)

// ====== Auth helpers ======
function getToken() {
  return localStorage.getItem('token');
}

function getUser() {
  const u = localStorage.getItem('user');
  return u ? JSON.parse(u) : null;
}

function saveAuth(token, user) {
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
}

function clearAuth() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

// ====== Globals ======
let currentModule = null;
let moduleList = [];
let editingModuleId = null;

// YouTube globals (dashboard only)
let ytPlayer = null;
let currentVideoId = null;
let watchInterval = null;

// ====== Routing detection ======
document.addEventListener('DOMContentLoaded', () => {
  const path = window.location.pathname;

  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.onclick = () => {
      clearAuth();
      window.location.href = '/';
    };
  }

  if (path === '/' || path.endsWith('/index.html')) {
    setupAuthPage();
  } else if (path.includes('/dashboard')) {
    setupDashboardPage();
  } else if (path.includes('/admin')) {
    setupAdminPage();
  } else if (path.includes('/quiz')) {
    setupQuizPage();
  }
});

// ====== Auth Page ======
function setupAuthPage() {
  const tabs = document.querySelectorAll('.tab-button');
  const tabContents = document.querySelectorAll('.tab-content');

  tabs.forEach(btn => {
    btn.addEventListener('click', () => {
      tabs.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });

  const loginBtn = document.getElementById('loginBtn');
  const registerBtn = document.getElementById('registerBtn');

  loginBtn.addEventListener('click', async () => {
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const msg = document.getElementById('loginMsg');
    msg.textContent = '';

    try {
      const res = await fetch(`${API_BASE}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) {
        msg.textContent = data.message || 'Login failed';
        return;
      }

      saveAuth(data.token, data.user);

      if (data.user.role === 'admin') {
        window.location.href = '/admin';
      } else {
        window.location.href = '/dashboard';
      }
    } catch (err) {
      console.error(err);
      msg.textContent = 'Error connecting to server';
    }
  });

  registerBtn.addEventListener('click', async () => {
    const name = document.getElementById('regName').value;
    const email = document.getElementById('regEmail').value;
    const password = document.getElementById('regPassword').value;
    const msg = document.getElementById('regMsg');
    msg.textContent = '';

    try {
      const res = await fetch(`${API_BASE}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password })
      });
      const data = await res.json();
      if (!res.ok) {
        msg.textContent = data.message || 'Registration failed';
        return;
      }
      msg.textContent = 'Registered! Now login.';
    } catch (err) {
      console.error(err);
      msg.textContent = 'Error connecting to server';
    }
  });
}

// ====== Dashboard Page ======
async function setupDashboardPage() {
  const user = getUser();
  if (!user) {
    window.location.href = '/';
    return;
  }

  document.getElementById('userInfo').textContent =
    `${user.name} | Level ${user.level} | Score ${user.score}`;

  await loadModules();
  await loadLeaderboard();
  updateAnalytics();
}

async function loadModules() {
  try {
    const res = await fetch(`${API_BASE}/api/modules`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    const data = await res.json();
    if (!Array.isArray(data)) return;
    moduleList = data;

    const select = document.getElementById('moduleSelect');
    if (!select) return;

    select.innerHTML = '';
    data.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = `Level ${m.level}: ${m.title}`;
      select.appendChild(opt);
    });

    const user = getUser();
    let defaultModule = null;

    if (user && user.lastModuleId) {
      defaultModule = data.find(m => m.id === user.lastModuleId);
    }
    if (!defaultModule) {
      defaultModule = data[0];
    }

    if (defaultModule) {
      select.value = defaultModule.id;
      showModule(defaultModule);
    }

    select.onchange = () => {
      const id = parseInt(select.value, 10);
      const mod = moduleList.find(m => m.id === id);
      if (mod) showModule(mod);
    };

    // refresh analytics after modules loaded
    updateAnalytics();
  } catch (err) {
    console.error('loadModules error:', err);
  }
}

function extractVideoId(url) {
  if (!url) return null;
  const embedMatch = url.match(/embed\/([^?&]+)/);
  if (embedMatch) return embedMatch[1];
  const vMatch = url.match(/[?&]v=([^&]+)/);
  if (vMatch) return vMatch[1];
  return url;
}

// YouTube IFrame API (dashboard only)
window.onYouTubeIframeAPIReady = function () {
  initYouTubePlayer();
};

function initYouTubePlayer() {
  const videoContainer = document.getElementById('moduleVideo');
  if (!videoContainer) return; // we're not on dashboard

  ytPlayer = new YT.Player('moduleVideo', {
    height: '390',
    width: '640',
    videoId: currentVideoId || '',
    playerVars: { rel: 0 },
    events: {
      onReady: () => {
        if (currentVideoId) {
          ytPlayer.loadVideoById(currentVideoId);
        }
        setupVideoWatchTracking();
      }
    }
  });
}

function setupVideoWatchTracking() {
  const btn = document.getElementById('markWatchedBtn');
  const goQuizBtn = document.getElementById('goToQuizBtn');
  if (!btn || !ytPlayer) return;

  btn.style.display = 'none';
  if (goQuizBtn) goQuizBtn.style.display = 'none';

  if (watchInterval) {
    clearInterval(watchInterval);
    watchInterval = null;
  }

  watchInterval = setInterval(() => {
    if (!ytPlayer || !ytPlayer.getDuration) return;

    const duration = ytPlayer.getDuration();
    const current = ytPlayer.getCurrentTime();

    if (duration > 0 && current / duration >= 0.5) {
      btn.style.display = 'block';
      clearInterval(watchInterval);
      watchInterval = null;
    }
  }, 2000);
}

function showModule(mod) {
  currentModule = mod;
  if (!mod) return;

  const titleEl = document.getElementById('moduleTitle');
  const bannerEl = document.getElementById('moduleBanner');
  const descEl = document.getElementById('moduleDesc');
  const markBtn = document.getElementById('markWatchedBtn');
  const goQuizBtn = document.getElementById('goToQuizBtn');

  if (titleEl) titleEl.textContent = mod.title;
  if (bannerEl) bannerEl.textContent = mod.banner || `Level ${mod.level}`;
  if (descEl) descEl.textContent = mod.description || '';

  currentVideoId = extractVideoId(mod.videoUrl);

  if (markBtn) {
    markBtn.style.display = 'none';
  }
  if (goQuizBtn) {
    goQuizBtn.style.display = 'none';
  }

  if (window.YT && ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
    ytPlayer.loadVideoById(currentVideoId);
    setupVideoWatchTracking();
  }

  // When video is marked watched
  if (markBtn && goQuizBtn) {
    markBtn.onclick = () => {
      markBtn.textContent = 'Video Completed ✓';
      goQuizBtn.style.display = 'inline-block';
    };

    goQuizBtn.onclick = () => {
      if (!currentModule) return;
      window.location.href = `/quiz?moduleId=${currentModule.id}`;
    };
  }
}

function updateAnalytics() {
  const user = getUser();
  if (!user || !moduleList.length) return;

  const completed = moduleList.filter(m => m.level <= user.level).length;
  const unlocked = moduleList.length;

  const lvlEl = document.getElementById('statLevel');
  const scoreEl = document.getElementById('statScore');
  const compEl = document.getElementById('statCompleted');
  const unlocEl = document.getElementById('statUnlocked');

  if (lvlEl) lvlEl.textContent = user.level;
  if (scoreEl) scoreEl.textContent = user.score;
  if (compEl) compEl.textContent = completed;
  if (unlocEl) unlocEl.textContent = unlocked;
}

async function loadLeaderboard() {
  try {
    const res = await fetch(`${API_BASE}/api/leaderboard`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    const data = await res.json();
    const tbody = document.querySelector('#leaderboardTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    data.forEach((u, idx) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${idx + 1}</td><td>${u.name}</td><td>${u.level}</td><td>${u.score}</td>`;
      tbody.appendChild(tr);
    });
  } catch (err) {
    console.error('loadLeaderboard error:', err);
  }
}

// ====== Quiz Page ======
async function setupQuizPage() {
  const user = getUser();
  if (!user) {
    window.location.href = '/';
    return;
  }

  const quizUserInfo = document.getElementById('quizUserInfo');
  if (quizUserInfo) {
    quizUserInfo.textContent = `${user.name} | Level ${user.level} | Score ${user.score}`;
  }

  const params = new URLSearchParams(window.location.search);
  const moduleId = parseInt(params.get('moduleId'), 10);

  if (!moduleId) {
    const msg = document.getElementById('quizResult');
    if (msg) msg.textContent = 'Invalid module. Please return to dashboard.';
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/modules`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    const data = await res.json();
    if (!Array.isArray(data)) {
      throw new Error('Invalid module list');
    }
    moduleList = data;

    const mod = data.find(m => m.id === moduleId);
    if (!mod) {
      const msg = document.getElementById('quizResult');
      if (msg) msg.textContent = 'Module not found or locked. Please return to dashboard.';
      return;
    }

    currentModule = mod;
    renderQuizModule(mod);
  } catch (err) {
    console.error('setupQuizPage error:', err);
    const msg = document.getElementById('quizResult');
    if (msg) msg.textContent = 'Error loading quiz. Please try again.';
  }

  const backBtn = document.getElementById('backToDashboardBtn');
  if (backBtn) {
    backBtn.onclick = () => {
      window.location.href = '/dashboard';
    };
  }
}

function renderQuizModule(mod) {
  const titleEl = document.getElementById('quizModuleTitle');
  const bannerEl = document.getElementById('quizModuleBanner');
  const descEl = document.getElementById('quizModuleDesc');
  const quizForm = document.getElementById('quizForm');
  const submitBtn = document.getElementById('submitQuizBtn');
  const resMsg = document.getElementById('quizResult');

  if (titleEl) titleEl.textContent = mod.title;
  if (bannerEl) bannerEl.textContent = mod.banner || `Level ${mod.level}`;
  if (descEl) descEl.textContent = mod.description || '';
  if (resMsg) resMsg.textContent = '';

  quizForm.innerHTML = '';
  mod.quiz.forEach((q, i) => {
    const div = document.createElement('div');
    div.className = 'quiz-question';
    const label = document.createElement('p');
    label.textContent = `${i + 1}. ${q.question}`;
    div.appendChild(label);

    q.options.forEach((opt, idx) => {
      const optId = `q${i}_o${idx}`;
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = `q${i}`;
      radio.value = idx;
      radio.id = optId;

      const lab = document.createElement('label');
      lab.htmlFor = optId;
      lab.textContent = opt;

      const line = document.createElement('div');
      line.appendChild(radio);
      line.appendChild(lab);
      div.appendChild(line);
    });

    quizForm.appendChild(div);
  });

  if (submitBtn) {
    submitBtn.onclick = submitQuiz;
  }
}

async function submitQuiz() {
  const resMsg = document.getElementById('quizResult');
  if (resMsg) resMsg.textContent = '';

  if (!currentModule) {
    if (resMsg) resMsg.textContent = 'No module selected.';
    return;
  }

  const answers = currentModule.quiz.map((q, i) => {
    const selected = document.querySelector(`input[name="q${i}"]:checked`);
    return selected ? parseInt(selected.value, 10) : -1;
  });

  try {
    const res = await fetch(`${API_BASE}/api/modules/${currentModule.id}/quiz`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getToken()}`
      },
      body: JSON.stringify({ answers })
    });
    const data = await res.json();
    if (!res.ok) {
      if (resMsg) resMsg.textContent = data.message || 'Quiz submit failed';
      return;
    }

    const base = `Score: ${data.scorePercent.toFixed(1)}%. `;
    if (data.passed) {
      if (resMsg) resMsg.textContent = base + '✅ You passed! Next level will be available on Dashboard.';
    } else {
      if (resMsg) resMsg.textContent = base + '❌ Not passed. Please review the video and try again.';
    }

    const user = getUser();
    if (user) {
      user.level = data.newLevel;
      user.score = data.newScore;
      if (data.lastModuleId) {
        user.lastModuleId = data.lastModuleId;
      }
      saveAuth(getToken(), user);

      const quizUserInfo = document.getElementById('quizUserInfo');
      if (quizUserInfo) {
        quizUserInfo.textContent = `${user.name} | Level ${user.level} | Score ${user.score}`;
      }
    }
  } catch (err) {
    console.error('submitQuiz error:', err);
    if (resMsg) resMsg.textContent = 'Error submitting quiz. Please try again.';
  }
}

// ====== Admin Page ======
async function setupAdminPage() {
  const user = getUser();
  if (!user) {
    window.location.href = '/';
    return;
  }
  if (user.role !== 'admin') {
    window.location.href = '/dashboard';
    return;
  }

  await loadAdminModules();

  const btn = document.getElementById('createModuleBtn');
  const msgEl = document.getElementById('adminMsg');

  btn.onclick = async () => {
    const title = document.getElementById('modTitle').value.trim();
    const level = document.getElementById('modLevel').value.trim();
    const description = document.getElementById('modDesc').value.trim();
    const videoUrl = document.getElementById('modVideoUrl').value.trim();
    const banner = document.getElementById('modBanner').value.trim();
    const passPercentage = document.getElementById('modPassPercent').value.trim();

    let quiz = [];
    const quizRaw = document.getElementById('modQuizJson').value;
    try {
      quiz = quizRaw ? JSON.parse(quizRaw) : [];
      if (!Array.isArray(quiz)) throw new Error('Quiz must be an array');
    } catch (err) {
      msgEl.textContent = 'Invalid quiz JSON: ' + err.message;
      return;
    }

    const payload = {
      title,
      level,
      description,
      videoUrl,
      banner,
      quiz,
      passPercentage
    };

    try {
      let res;
      if (editingModuleId === null) {
        res = await fetch(`${API_BASE}/api/admin/modules`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${getToken()}`
          },
          body: JSON.stringify(payload)
        });
      } else {
        res = await fetch(`${API_BASE}/api/admin/modules/${editingModuleId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${getToken()}`
          },
          body: JSON.stringify(payload)
        });
      }

      const data = await res.json();

      if (!res.ok) {
        msgEl.textContent = data.message || 'Error from server';
        return;
      }

      msgEl.textContent =
        editingModuleId === null ? 'Module created!' : 'Module updated!';

      clearAdminForm();
      editingModuleId = null;
      document.getElementById('createModuleBtn').textContent = 'Create Module';

      await loadAdminModules();
    } catch (err) {
      console.error('Admin save error:', err);
      msgEl.textContent = 'Server error: ' + err.message;
    }
  };
}

async function loadAdminModules() {
  try {
    const res = await fetch(`${API_BASE}/api/admin/modules`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    const data = await res.json();

    const list = document.getElementById('adminModulesList');
    list.innerHTML = '';
    data.forEach(m => {
      const li = document.createElement('li');
      li.innerHTML = `
        <strong>#${m.id} [L${m.level}] ${m.title}</strong><br>
        <small>${m.description || ''}</small><br>
        <button class="edit-module" data-id="${m.id}">Edit</button>
        <button class="delete-module" data-id="${m.id}">Delete</button>
      `;
      list.appendChild(li);
    });

    list.querySelectorAll('.edit-module').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = parseInt(btn.dataset.id, 10);
        const mod = data.find(m => m.id === id);
        if (mod) fillAdminFormForEdit(mod);
      });
    });

    list.querySelectorAll('.delete-module').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = parseInt(btn.dataset.id, 10);
        deleteModule(id);
      });
    });
  } catch (err) {
    console.error('Load admin modules error:', err);
  }
}

function fillAdminFormForEdit(mod) {
  editingModuleId = mod.id;
  document.getElementById('modTitle').value = mod.title || '';
  document.getElementById('modLevel').value = mod.level || '';
  document.getElementById('modDesc').value = mod.description || '';
  document.getElementById('modVideoUrl').value = mod.videoUrl || '';
  document.getElementById('modBanner').value = mod.banner || '';
  document.getElementById('modPassPercent').value = mod.passPercentage || '';
  document.getElementById('modQuizJson').value = JSON.stringify(mod.quiz || [], null, 2);

  document.getElementById('createModuleBtn').textContent = 'Update Module';
  document.getElementById('adminMsg').textContent = `Editing module #${mod.id}`;
}

function clearAdminForm() {
  document.getElementById('modTitle').value = '';
  document.getElementById('modLevel').value = '';
  document.getElementById('modDesc').value = '';
  document.getElementById('modVideoUrl').value = '';
  document.getElementById('modBanner').value = '';
  document.getElementById('modPassPercent').value = '';
  document.getElementById('modQuizJson').value = '';
}

async function deleteModule(id) {
  if (!confirm(`Delete module #${id}?`)) return;
  try {
    const res = await fetch(`${API_BASE}/api/admin/modules/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.message || 'Error deleting module');
      return;
    }
    await loadAdminModules();
  } catch (err) {
    alert('Server error while deleting: ' + err.message);
  }
}
