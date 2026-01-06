// server.js
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');
const OpenAI = require('openai');

const app = express();
const PORT = 3000;
const JWT_SECRET = 'supersecretkey'; // use .env in real project

// JSON files for persistence
const MODULES_FILE = path.join(__dirname, 'modules.json');
const USERS_FILE = path.join(__dirname, 'users.json');

// ⚠️ Put your REAL key here locally, never commit it to GitHub
const openai = new OpenAI({
  apiKey: 'YOUR_OPENAI_API_KEY_HERE'
});

// ---------- Middleware ----------
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// ========== In-memory defaults (used only if JSON files missing) ==========

let users = [
  {
    id: 1,
    name: 'Admin',
    email: 'admin@example.com',
    passwordHash: bcrypt.hashSync('Admin@123', 10),
    role: 'admin',
    level: 4,
    score: 100,
    lastModuleId: 1
  }
];

let modules = [
  {
    id: 1,
    title: 'Introduction to Cyber Security',
    level: 1,
    description: 'Basics of cyber security awareness.',
    videoUrl: 'https://www.youtube.com/embed/rNkSkhqUvLM?si=t_DXC9Rm2pYpKnmC',
    banner: 'Welcome to Level 1 – Beginner',
    quiz: [
      {
        question: 'What is phishing?',
        options: [
          'A type of social engineering attack',
          'A firewall configuration',
          'An antivirus software',
          'A backup method'
        ],
        correctIndex: 0
      },
      {
        question: 'Which is a safe behavior?',
        options: [
          'Clicking any link in email',
          'Sharing password with friend',
          'Checking URL before entering credentials',
          'Ignoring browser warnings'
        ],
        correctIndex: 2
      }
    ],
    passPercentage: 70
  },
  {
    id: 2,
    title: 'Email Security – Intermediate',
    level: 2,
    description: 'Learn how to protect your email.',
    videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    banner: 'Level 2 – Intermediate',
    quiz: [
      {
        question: 'What is 2FA?',
        options: [
          'Two-Factor Authentication',
          'Two-Firewall Access',
          'Fast Access',
          'File Authorization'
        ],
        correctIndex: 0
      }
    ],
    passPercentage: 70
  }
];

// --------- USERS persistence ----------
function loadUsersFromFile() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const raw = fs.readFileSync(USERS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        users = parsed;
        console.log('Loaded users from users.json');
      }
    } else {
      saveUsersToFile();
    }
  } catch (err) {
    console.error('Error loading users.json:', err.message);
  }
}

function saveUsersToFile() {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
    console.log('Users saved to users.json');
  } catch (err) {
    console.error('Error saving users.json:', err.message);
  }
}

// --------- MODULES persistence ----------
function loadModulesFromFile() {
  try {
    if (fs.existsSync(MODULES_FILE)) {
      const raw = fs.readFileSync(MODULES_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        modules = parsed;
        console.log('Loaded modules from modules.json');
      }
    } else {
      // first run: save defaults
      saveModulesToFile();
    }
  } catch (err) {
    console.error('Error loading modules.json:', err.message);
  }
}

function saveModulesToFile() {
  try {
    fs.writeFileSync(MODULES_FILE, JSON.stringify(modules, null, 2), 'utf-8');
    console.log('Modules saved to modules.json');
  } catch (err) {
    console.error('Error saving modules.json:', err.message);
  }
}

// Load from disk on server start
loadUsersFromFile();
loadModulesFromFile();

// ========== Helper middleware ==========
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ message: 'No token' });

  const token = authHeader.split(' ')[1];
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(401).json({ message: 'Invalid token' });
    req.user = decoded;
    next();
  });
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admins only' });
  }
  next();
}

// ========== Auth Routes ==========

// Register
app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Missing fields' });
  }

  const existing = users.find(u => u.email === email);
  if (existing) {
    return res.status(400).json({ message: 'Email already registered' });
  }

  // Password policy
  const passRegex = /^(?=.*[A-Z])(?=.*\d).{8,}$/;
  if (!passRegex.test(password)) {
    return res.status(400).json({
      message: 'Password must have 1 uppercase, 1 digit, and be 8+ chars'
    });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const newUser = {
    id: users.length ? Math.max(...users.map(u => u.id)) + 1 : 1,
    name,
    email,
    passwordHash,
    role: 'user',
    level: 1,
    score: 0,
    lastModuleId: 1
  };

  users.push(newUser);
  saveUsersToFile();

  res.json({ message: 'Registered successfully' });
});

// Login
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;

  const user = users.find(u => u.email === email);
  if (!user) return res.status(400).json({ message: 'Invalid credentials' });

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) return res.status(400).json({ message: 'Invalid credentials' });

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      level: user.level,
      score: user.score,
      lastModuleId: user.lastModuleId || 1
    }
  });
});

// ========== User Routes ==========

// Get modules accessible to this user (current level + 1)
app.get('/api/modules', authMiddleware, (req, res) => {
  const user = users.find(u => u.id === req.user.id);
  const allowedLevel = user.level + 1;
  const availableModules = modules.filter(m => m.level <= allowedLevel);
  res.json(availableModules);
});

// Submit quiz
app.post('/api/modules/:id/quiz', authMiddleware, (req, res) => {
  const moduleId = parseInt(req.params.id, 10);
  const { answers } = req.body;

  const moduleObj = modules.find(m => m.id === moduleId);
  if (!moduleObj) {
    return res.status(404).json({ message: 'Module not found' });
  }

  const user = users.find(u => u.id === req.user.id);
  if (!user) {
    return res.status(401).json({ message: 'User not found' });
  }

  // Check level rule
  if (moduleObj.level > user.level + 1) {
    return res.status(403).json({ message: 'Module locked. Complete previous level.' });
  }

  // ---- Check answers ----
  let correct = 0;
  moduleObj.quiz.forEach((q, i) => {
    if (answers[i] === q.correctIndex) correct++;
  });

  const scorePercent = (correct / moduleObj.quiz.length) * 100;
  let passed = false;

  // Default resume: current module
  let resumeModuleId = moduleObj.id;

  if (scorePercent >= moduleObj.passPercentage) {
    passed = true;

    // Update level & score
    if (moduleObj.level >= user.level) {
      user.level = moduleObj.level;
    }
    user.score += Math.round(scorePercent);

    // 🔑 Find NEXT module (higher level) if exists
    const nextModule = modules
      .filter(m => m.level > moduleObj.level)
      .sort((a, b) => a.level - b.level)[0];

    if (nextModule) {
      // ✅ If passed and there is a higher level → resume from that
      resumeModuleId = nextModule.id;
    } else {
      // ✅ If no higher level → keep on current (last completed)
      resumeModuleId = moduleObj.id;
    }
  } else {
    // ❌ Not passed: stay on same module to retry
    resumeModuleId = moduleObj.id;
  }

  user.lastModuleId = resumeModuleId;
  saveUsersToFile();

  res.json({
    correct,
    total: moduleObj.quiz.length,
    scorePercent,
    passed,
    newLevel: user.level,
    newScore: user.score,
    lastModuleId: resumeModuleId
  });
});


// Leaderboard
app.get('/api/leaderboard', authMiddleware, (req, res) => {
  const sorted = [...users]
    .filter(u => u.role === 'user')
    .sort((a, b) => {
      if (b.level !== a.level) return b.level - a.level;
      return b.score - a.score;
    })
    .map(u => ({
      name: u.name,
      level: u.level,
      score: u.score
    }));

  res.json(sorted);
});

// ========== AI Chatbot ==========
app.post('/api/chat', authMiddleware, async (req, res) => {
  const { message } = req.body;

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: [
        { role: 'system', content: 'You are a friendly cyber security trainer.' },
        { role: 'user', content: message }
      ]
    });

    const reply = response.choices[0].message.content;
    res.json({ reply });
  } catch (err) {
    console.error('OpenAI error:', err.message);
    res.status(500).json({
      reply: 'Sorry, the AI trainer is currently unavailable. Please try again later.'
    });
  }
});

// ========== Admin Routes ==========

// Get all modules
app.get('/api/admin/modules', authMiddleware, adminOnly, (req, res) => {
  res.json(modules);
});

// Create module
app.post('/api/admin/modules', authMiddleware, adminOnly, (req, res) => {
  try {
    const { title, level, description, videoUrl, banner, quiz, passPercentage } = req.body;

    if (!title || !level || !videoUrl) {
      return res.status(400).json({ message: 'Title, level and video URL are required' });
    }

    const newModule = {
      id: modules.length ? Math.max(...modules.map(m => m.id)) + 1 : 1,
      title,
      level: Number(level),
      description: description || '',
      videoUrl,
      banner: banner || '',
      quiz: Array.isArray(quiz) ? quiz : [],
      passPercentage: passPercentage ? Number(passPercentage) : 70
    };

    modules.push(newModule);
    saveModulesToFile();
    res.json({ message: 'Module created', module: newModule });
  } catch (err) {
    console.error('Create module error:', err);
    res.status(500).json({ message: 'Internal server error while creating module' });
  }
});

// Update module
app.put('/api/admin/modules/:id', authMiddleware, adminOnly, (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const index = modules.findIndex(m => m.id === id);
    if (index === -1) {
      return res.status(404).json({ message: 'Module not found' });
    }

    const existing = modules[index];
    const { title, level, description, videoUrl, banner, quiz, passPercentage } = req.body;

    const levelNum = level !== undefined && !isNaN(Number(level))
      ? Number(level)
      : existing.level;

    const passPct = passPercentage !== undefined && !isNaN(Number(passPercentage))
      ? Number(passPercentage)
      : existing.passPercentage;

    modules[index] = {
      ...existing,
      title: title !== undefined ? title : existing.title,
      level: levelNum,
      description: description !== undefined ? description : existing.description,
      videoUrl: videoUrl !== undefined ? videoUrl : existing.videoUrl,
      banner: banner !== undefined ? banner : existing.banner,
      quiz: Array.isArray(quiz) ? quiz : existing.quiz,
      passPercentage: passPct
    };

    saveModulesToFile();
    res.json({ message: 'Module updated', module: modules[index] });
  } catch (err) {
    console.error('Update module error:', err);
    res.status(500).json({ message: 'Internal server error while updating module' });
  }
});

// Delete module
app.delete('/api/admin/modules/:id', authMiddleware, adminOnly, (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const index = modules.findIndex(m => m.id === id);
    if (index === -1) {
      return res.status(404).json({ message: 'Module not found' });
    }

    modules.splice(index, 1);
    saveModulesToFile();
    res.json({ message: 'Module deleted' });
  } catch (err) {
    console.error('Delete module error:', err);
    res.status(500).json({ message: 'Internal server error while deleting module' });
  }
});

// ========== Serve HTML pages ==========
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/quiz', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'quiz.html'));
});

// ========== Start server ==========
app.listen(PORT, () => {
  console.log(`LMS server running on http://localhost:${PORT}`);
});
