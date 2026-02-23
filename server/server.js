/**
 * Smart Trashbin Backend Server
 * Handles RFID authentication, logging, email notifications, and user authentication
 * Uses JSON file-based storage
 */

const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Database file path
const DB_FILE = path.join(__dirname, 'database.json');

// Load or initialize database
let database = {
  users: [
    { id: 1, username: 'admin', password: 'admin123', role: 'admin', name: 'Administrator' },
    { id: 2, username: 'teacher', password: 'teacher123', role: 'teacher', name: 'Teacher' },
    { id: 3, username: 'student', password: 'student123', role: 'student', name: 'Student' }
  ],
  classes: [
    { id: 1, name: 'Class 1A' },
    { id: 2, name: 'Class 1B' },
    { id: 3, name: 'Class 2A' },
    { id: 4, name: 'Class 2B' },
    { id: 5, name: 'Class 3A' },
    { id: 6, name: 'Class 3B' }
  ],
  locations: [
    { id: 1, name: 'Main Building - Floor 1' },
    { id: 2, name: 'Main Building - Floor 2' },
    { id: 3, name: 'Cafeteria' },
    { id: 4, name: 'Library' },
    { id: 5, name: 'Gymnasium' },
    { id: 6, name: 'Outdoor - North' },
    { id: 7, name: 'Outdoor - South' }
  ],
  registered_cards: [],
  access_logs: [],
  settings: {
    email_enabled: 'true',
    notification_email: '',
    gmail_user: '',
    gmail_app_password: ''
  }
};

// Load database from file
function loadDatabase() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      const loaded = JSON.parse(data);
      
      database = {
        users: loaded.users || database.users,
        classes: loaded.classes || database.classes,
        locations: loaded.locations || database.locations,
        registered_cards: loaded.registered_cards || [],
        access_logs: loaded.access_logs || [],
        settings: loaded.settings || database.settings
      };
    }
  } catch (error) {
    console.log('Initializing new database...');
    saveDatabase();
  }
}

// Save database to file
function saveDatabase() {
  fs.writeFileSync(DB_FILE, JSON.stringify(database, null, 2));
}

// Initialize database
loadDatabase();

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, '../website')));

// Simple session storage (in production, use proper session management)
let sessions = {};

// Auth middleware
function authenticate(req, res, next) {
  const token = req.headers.authorization;
  
  if (!token || !sessions[token]) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  req.user = sessions[token];
  next();
}

// Role check middleware
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden - insufficient permissions' });
    }
    next();
  };
}

// Email Configuration
let transporter = null;

function initializeEmail() {
  const { gmail_user, gmail_app_password } = database.settings;
  
  if (!gmail_user || !gmail_app_password) {
    console.log('Email not configured, skipping');
    return;
  }
  
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: gmail_user,
      pass: gmail_app_password
    }
  });
  
  console.log('Email service initialized');
}

// Send email notification
async function sendEmailNotification(logEntry) {
  if (!transporter) return;
  
  const { email_enabled, notification_email } = database.settings;
  
  if (email_enabled !== 'true' || !notification_email) return;
  
  const card = database.registered_cards.find(c => c.uid === logEntry.uid);
  const ownerName = card ? card.owner_name : 'Unknown';
  const location = card ? (database.locations.find(l => l.id === card.location_id)?.name || 'Unknown') : 'Unknown';
  const className = card ? (database.classes.find(cl => cl.id === card.class_id)?.name || 'Unknown') : 'Unknown';
  
  const mailOptions = {
    from: database.settings.gmail_user,
    to: notification_email,
    subject: `Smart Trashbin: ${logEntry.status === 'GRANTED' ? 'Access Granted' : 'Access Denied'} - ${location}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: ${logEntry.status === 'GRANTED' ? '#28a745' : '#dc3545'};">
          Smart Trashbin ${logEntry.status === 'GRANTED' ? 'Access Granted' : 'Access Denied'}
        </h2>
        <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <p><strong>Card UID:</strong> ${logEntry.uid}</p>
          <p><strong>Owner:</strong> ${ownerName}</p>
          <p><strong>Class:</strong> ${className}</p>
          <p><strong>Location:</strong> ${location}</p>
          <p><strong>Action:</strong> ${logEntry.action}</p>
          <p><strong>Time:</strong> ${logEntry.timestamp}</p>
          <p><strong>Status:</strong> ${logEntry.status}</p>
        </div>
      </div>
    `
  };
  
  try {
    await transporter.sendMail(mailOptions);
    console.log('Email notification sent');
  } catch (error) {
    console.error('Error sending email:', error.message);
  }
}

// ==================== AUTH ROUTES ====================

// Login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  
  const user = database.users.find(u => u.username === username && u.password === password);
  
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  
  // Generate simple token
  const token = Buffer.from(`${user.id}-${Date.now()}`).toString('base64');
  sessions[token] = { id: user.id, username: user.username, role: user.role, name: user.name };
  
  res.json({
    success: true,
    token,
    user: { id: user.id, username: user.username, role: user.role, name: user.name }
  });
});

// Logout
app.post('/api/logout', authenticate, (req, res) => {
  delete sessions[req.headers.authorization];
  res.json({ success: true });
});

// Get current user
app.get('/api/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

// ==================== API ROUTES ====================

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Scan RFID card - main endpoint (no auth needed for device)
app.post('/api/scan', async (req, res) => {
  const { uid, action } = req.body;
  
  if (!uid) {
    return res.status(400).json({ error: 'UID is required' });
  }
  
  const card = database.registered_cards.find(c => c.uid === uid.toUpperCase() && c.active === true);
  
  const status = card ? 'GRANTED' : 'DENIED';
  const timestamp = new Date().toISOString();
  
  const logEntry = {
    id: database.access_logs.length + 1,
    uid: uid.toUpperCase(),
    action: action || 'UNKNOWN',
    status: status,
    timestamp: timestamp
  };
  
  if (card) {
    logEntry.owner_name = card.owner_name;
    logEntry.class_id = card.class_id;
    logEntry.class_name = database.classes.find(cl => cl.id === card.class_id)?.name;
    logEntry.location_id = card.location_id;
    logEntry.location_name = database.locations.find(l => l.id === card.location_id)?.name;
  }
  
  database.access_logs.unshift(logEntry);
  if (database.access_logs.length > 1000) {
    database.access_logs = database.access_logs.slice(0, 1000);
  }
  
  saveDatabase();
  sendEmailNotification(logEntry);
  
  res.json({
    success: true,
    status: status,
    message: card ? `Access granted for ${card.owner_name}` : 'Access denied',
    unlock: card ? true : false
  });
});

// Get all classes (public for login page)
app.get('/api/classes', (req, res) => {
  res.json(database.classes);
});

// Add new class (admin/teacher only)
app.post('/api/classes', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Class name is required' });
  
  const newClass = { id: database.classes.length + 1, name };
  database.classes.push(newClass);
  saveDatabase();
  res.json({ success: true, class: newClass });
});

// Delete class (admin/teacher only)
app.delete('/api/classes/:id', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { id } = req.params;
  const index = database.classes.findIndex(c => c.id === parseInt(id));
  if (index > -1) {
    database.classes.splice(index, 1);
    saveDatabase();
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Class not found' });
  }
});

// Get all locations (public for login page)
app.get('/api/locations', (req, res) => {
  res.json(database.locations);
});

// Add new location (admin/teacher only)
app.post('/api/locations', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Location name is required' });
  
  const newLocation = { id: database.locations.length + 1, name };
  database.locations.push(newLocation);
  saveDatabase();
  res.json({ success: true, location: newLocation });
});

// Delete location (admin/teacher only)
app.delete('/api/locations/:id', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { id } = req.params;
  const index = database.locations.findIndex(l => l.id === parseInt(id));
  if (index > -1) {
    database.locations.splice(index, 1);
    saveDatabase();
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Location not found' });
  }
});

// Get all registered cards (admin/teacher only)
app.get('/api/cards', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const cards = database.registered_cards.map(card => ({
    ...card,
    class_name: database.classes.find(cl => cl.id === card.class_id)?.name,
    location_name: database.locations.find(l => l.id === card.location_id)?.name
  }));
  res.json(cards);
});

// Register a new card (admin/teacher only)
app.post('/api/cards', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { uid, owner_name, email, class_id, location_id, active } = req.body;
  
  if (!uid || !owner_name) {
    return res.status(400).json({ error: 'UID and owner_name are required' });
  }
  
  if (database.registered_cards.find(c => c.uid === uid.toUpperCase())) {
    return res.status(400).json({ error: 'Card already registered' });
  }
  
  const newCard = {
    id: database.registered_cards.length + 1,
    uid: uid.toUpperCase(),
    owner_name,
    email: email || null,
    class_id: class_id || null,
    location_id: location_id || null,
    active: active !== false,
    created_at: new Date().toISOString()
  };
  
  database.registered_cards.push(newCard);
  saveDatabase();
  res.json({ success: true, message: 'Card registered', id: newCard.id });
});

// Update card (admin/teacher only)
app.put('/api/cards/:uid', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { uid } = req.params;
  const { owner_name, email, class_id, location_id, active } = req.body;
  
  const cardIndex = database.registered_cards.findIndex(c => c.uid === uid.toUpperCase());
  
  if (cardIndex === -1) {
    return res.status(404).json({ error: 'Card not found' });
  }
  
  if (owner_name !== undefined) database.registered_cards[cardIndex].owner_name = owner_name;
  if (email !== undefined) database.registered_cards[cardIndex].email = email;
  if (class_id !== undefined) database.registered_cards[cardIndex].class_id = class_id;
  if (location_id !== undefined) database.registered_cards[cardIndex].location_id = location_id;
  if (active !== undefined) database.registered_cards[cardIndex].active = active;
  
  saveDatabase();
  res.json({ success: true });
});

// Delete card (admin/teacher only)
app.delete('/api/cards/:uid', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { uid } = req.params;
  const index = database.registered_cards.findIndex(c => c.uid === uid.toUpperCase());
  
  if (index > -1) {
    database.registered_cards.splice(index, 1);
    saveDatabase();
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Card not found' });
  }
});

// Get all logs (all authenticated users)
app.get('/api/logs', authenticate, (req, res) => {
  const { limit = 50, offset = 0, status } = req.query;
  
  let logs = [...database.access_logs];
  
  if (status) {
    logs = logs.filter(l => l.status === status);
  }
  
  const total = logs.length;
  logs = logs.slice(parseInt(offset), parseInt(offset) + parseInt(limit));
  
  res.json({ logs, total, limit: parseInt(limit), offset: parseInt(offset) });
});

// Get statistics (all authenticated users)
app.get('/api/stats', authenticate, (req, res) => {
  const totalCards = database.registered_cards.length;
  const activeCards = database.registered_cards.filter(c => c.active).length;
  const inactiveCards = database.registered_cards.filter(c => !c.active).length;
  const totalAccess = database.access_logs.length;
  const grantedAccess = database.access_logs.filter(l => l.status === 'GRANTED').length;
  const deniedAccess = database.access_logs.filter(l => l.status === 'DENIED').length;
  
  const today = new Date().toISOString().split('T')[0];
  const todayAccess = database.access_logs.filter(l => l.timestamp.startsWith(today)).length;
  
  res.json({
    totalCards, activeCards, inactiveCards,
    totalAccess, grantedAccess, deniedAccess, todayAccess
  });
});

// User management (admin only)
app.get('/api/users', authenticate, requireRole('admin'), (req, res) => {
  res.json(database.users.map(u => ({ id: u.id, username: u.username, role: u.role, name: u.name })));
});

app.post('/api/users', authenticate, requireRole('admin'), (req, res) => {
  const { username, password, role, name } = req.body;
  if (!username || !password || !role || !name) {
    return res.status(400).json({ error: 'All fields required' });
  }
  
  if (database.users.find(u => u.username === username)) {
    return res.status(400).json({ error: 'Username already exists' });
  }
  
  const newUser = { id: database.users.length + 1, username, password, role, name };
  database.users.push(newUser);
  saveDatabase();
  res.json({ success: true, user: { id: newUser.id, username: newUser.username, role: newUser.role, name: newUser.name } });
});

app.delete('/api/users/:id', authenticate, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const index = database.users.findIndex(u => u.id === parseInt(id));
  
  if (index > -1 && database.users[index].role !== 'admin') {
    database.users.splice(index, 1);
    saveDatabase();
    res.json({ success: true });
  } else {
    res.status(400).json({ error: 'Cannot delete admin user' });
  }
});

// Settings (admin/teacher only)
app.get('/api/settings', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  res.json(database.settings);
});

app.post('/api/settings', authenticate, requireRole('admin', 'teacher'), (req, res) => {
  const { email_enabled, notification_email, gmail_user, gmail_app_password } = req.body;
  
  if (email_enabled !== undefined) database.settings.email_enabled = email_enabled.toString();
  if (notification_email !== undefined) database.settings.notification_email = notification_email;
  if (gmail_user !== undefined) database.settings.gmail_user = gmail_user;
  if (gmail_app_password !== undefined) database.settings.gmail_app_password = gmail_app_password;
  
  saveDatabase();
  
  if (gmail_user || gmail_app_password) {
    initializeEmail();
  }
  
  res.json({ success: true });
});

// Serve the main website
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../website/index.html'));
});

// Start server
app.listen(PORT, () => {
  console.log(`\nSmart Trashbin Server running on http://localhost:${PORT}`);
  console.log(`Default login: admin/admin123`);
  initializeEmail();
});
