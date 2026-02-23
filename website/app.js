// Smart Trashbin - Frontend JavaScript for PHP Backend

// Derive the directory that contains this script (and api.php) from the current
// page URL, so this works no matter what subdirectory XAMPP uses.
const API_BASE = window.location.pathname.replace(/\/[^/]*$/, '');

// Build a direct URL to api.php using ?path= so Apache mod_rewrite is NOT required.
// Handles paths that may already include a query string, e.g. /api/logs?limit=5
function buildUrl(apiPath) {
  const qMark = apiPath.indexOf('?');
  if (qMark === -1) {
    return API_BASE + '/api.php?path=' + apiPath;
  }
  const path  = apiPath.slice(0, qMark);
  const query = apiPath.slice(qMark + 1);
  return API_BASE + '/api.php?path=' + path + '&' + query;
}

let currentUser = null;
let classesData = [];
let locationsData = [];

// Check if user is logged in
function checkAuth() {
  const savedUser = localStorage.getItem('smartTrashbinUser');
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    showMainApp();
  } else {
    showLoginPage();
  }
}

function showLoginPage() {
  document.getElementById('loginPage').style.display = 'flex';
  document.getElementById('mainApp').style.display = 'none';
}

function showMainApp() {
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('mainApp').style.display = 'flex';
  
  // Update user info
  document.getElementById('userName').textContent = currentUser.name;
  document.getElementById('userRole').textContent = currentUser.role.toUpperCase();
  
  // Show/hide based on role
  const role = currentUser.role;
  
  // Admin/Teacher only pages
  document.querySelectorAll('.nav-admin, .nav-teacher').forEach(el => {
    el.style.display = (role === 'admin' || role === 'teacher') ? 'flex' : 'none';
  });
  
  // Admin only pages
  document.querySelectorAll('.nav-admin').forEach(el => {
    el.style.display = (role === 'admin') ? 'flex' : 'none';
  });
  
  // Load initial data
  loadInitialData();
  loadDashboard();
}

async function handleLogin(e) {
  e.preventDefault();
  
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  const errorEl = document.getElementById('loginError');
  
  try {
    const response = await fetch(buildUrl('/api/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      errorEl.textContent = 'Server error: unexpected response. Check XAMPP is running and the database is imported.';
      console.error('Non-JSON response from server:', text);
      return;
    }

    if (!response.ok) {
      errorEl.textContent = data.error || 'Login failed';
      return;
    }

    currentUser = data.user;
    localStorage.setItem('smartTrashbinUser', JSON.stringify(data.user));
    errorEl.textContent = '';
    showMainApp();
  } catch (error) {
    errorEl.textContent = 'Connection error: could not reach the server. Check XAMPP Apache is running.';
    console.error('Fetch error:', error);
  }
}

function handleLogout() {
  fetch(buildUrl('/api/logout'), { method: 'POST' }).then(() => {
    currentUser = null;
    localStorage.removeItem('smartTrashbinUser');
    showLoginPage();
  });
}

// ==================== Navigation ====================

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    const page = item.dataset.page;
    showPage(page);
  });
});

function showPage(pageId) {
  // Update nav
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.remove('active');
    if (item.dataset.page === pageId) {
      item.classList.add('active');
    }
  });

  // Show page
  document.querySelectorAll('.page').forEach(page => {
    page.classList.remove('active');
  });
  document.getElementById(pageId).classList.add('active');

  // Load page data
  switch (pageId) {
    case 'dashboard': loadDashboard(); break;
    case 'logs': loadLogs(); break;
    case 'cards': loadCards(); break;
    case 'classes': loadClasses(); break;
    case 'locations': loadLocations(); break;
    case 'users': loadUsers(); break;
    case 'settings': loadSettings(); break;
  }
}

// ==================== API Helper ====================

async function fetchApi(url, options = {}) {
  const token = localStorage.getItem('smartTrashbinUser') ? JSON.parse(localStorage.getItem('smartTrashbinUser')).token : null;

  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = token;

  const response = await fetch(buildUrl(url), { ...options, headers });

  // Parse defensively — any non-JSON response (PHP error, Apache 404) is surfaced clearly
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    console.error('Non-JSON response from server:', text);
    throw new Error('Server error: unexpected response. Check XAMPP is running and the database is imported.');
  }

  if (!response.ok) {
    if (response.status === 401) {
      handleLogout();
      throw new Error('Session expired');
    }
    throw new Error(data.error || 'Request failed');
  }

  return data;
}

// ==================== Dashboard ====================

async function loadDashboard() {
  try {
    const stats = await fetchApi('/api/stats');
    
    document.getElementById('totalCards').textContent = stats.totalCards;
    document.getElementById('activeCards').textContent = stats.activeCards;
    document.getElementById('inactiveCards').textContent = stats.inactiveCards;
    document.getElementById('grantedAccess').textContent = stats.grantedAccess;
    document.getElementById('deniedAccess').textContent = stats.deniedAccess;
    document.getElementById('todayAccess').textContent = stats.todayAccess;

    const recentLogs = await fetchApi('/api/logs?limit=5');
    renderRecentActivity(recentLogs.logs);
  } catch (error) {
    console.error('Error loading dashboard:', error);
  }
}

function renderRecentActivity(logs) {
  const container = document.getElementById('recentActivity');
  
  if (!logs || logs.length === 0) {
    container.innerHTML = '<div class="activity-item"><div class="activity-icon">📭</div><div class="activity-info"><p>No recent activity</p></div></div>';
    return;
  }

  container.innerHTML = logs.map(log => `
    <div class="activity-item">
      <div class="activity-icon ${log.status.toLowerCase()}">${log.status === 'GRANTED' ? '🔓' : '🚫'}</div>
      <div class="activity-info">
        <p>${log.status === 'GRANTED' ? 'Access Granted' : 'Access Denied'}</p>
        <span>${log.owner_name || log.uid} • ${log.location_name || 'Unknown'} • ${formatTime(log.timestamp)}</span>
      </div>
      <span class="activity-status ${log.status.toLowerCase()}">${log.status}</span>
    </div>
  `).join('');
}

// ==================== Logs ====================

let currentLogPage = 1;
const LOGS_PER_PAGE = 15;

async function loadLogs() {
  const status = document.getElementById('logFilter').value;
  const offset = (currentLogPage - 1) * LOGS_PER_PAGE;
  
  try {
    const url = `/api/logs?limit=${LOGS_PER_PAGE}&offset=${offset}${status ? '&status=' + status : ''}`;
    const data = await fetchApi(url);
    
    renderLogsTable(data.logs);
    renderPagination(data.total, currentLogPage, LOGS_PER_PAGE);
  } catch (error) {
    console.error('Error loading logs:', error);
  }
}

function renderLogsTable(logs) {
  const tbody = document.getElementById('logsTableBody');
  
  if (!logs || logs.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="loading-cell">No logs found</td></tr>';
    return;
  }

  tbody.innerHTML = logs.map(log => `
    <tr>
      <td>${log.id}</td>
      <td><code style="background: #f3f4f6; padding: 4px 8px; border-radius: 4px;">${log.uid}</code></td>
      <td>${log.owner_name || '-'}</td>
      <td>${log.class_name || '-'}</td>
      <td>${log.location_name || '-'}</td>
      <td>${log.action}</td>
      <td><span class="status-badge ${log.status.toLowerCase()}">${log.status}</span></td>
      <td>${formatDateTime(log.timestamp)}</td>
    </tr>
  `).join('');
}

function renderPagination(total, currentPage, perPage) {
  const totalPages = Math.ceil(total / perPage);
  const container = document.getElementById('pagination');
  
  if (totalPages <= 1) {
    container.innerHTML = '';
    return;
  }

  let html = '';
  if (currentPage > 1) html += `<button onclick="currentLogPage=${currentPage - 1};loadLogs()">← Prev</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="${i === currentPage ? 'active' : ''}" onclick="currentLogPage=${i};loadLogs()">${i}</button>`;
  }
  if (currentPage < totalPages) html += `<button onclick="currentLogPage=${currentPage + 1};loadLogs()">Next →</button>`;
  
  container.innerHTML = html;
}

function refreshLogs() { loadLogs(); showToast('Logs refreshed', 'success'); }

// ==================== Cards ====================

async function loadCards() {
  try {
    const cards = await fetchApi('/api/cards');
    renderCardsTable(cards);
  } catch (error) {
    console.error('Error loading cards:', error);
  }
}

function renderCardsTable(cards) {
  const tbody = document.getElementById('cardsTableBody');
  
  if (!cards || cards.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="loading-cell">No registered cards</td></tr>';
    return;
  }

  tbody.innerHTML = cards.map(card => `
    <tr>
      <td>${card.id}</td>
      <td><code>${card.uid}</code></td>
      <td>${card.owner_name}</td>
      <td>${card.class_name || '-'}</td>
      <td>${card.location_name || '-'}</td>
      <td><span class="status-badge ${card.active ? 'granted' : 'denied'}">${card.active ? 'Active' : 'Inactive'}</span></td>
      <td>${formatDateTime(card.created_at)}</td>
      <td>
        <button class="btn btn-secondary" onclick="showEditCardModal('${card.uid}')" style="padding:6px 12px;font-size:12px">Edit</button>
        <button class="btn ${card.active ? 'btn-danger' : 'btn-primary'}" onclick="toggleCard('${card.uid}',${!card.active})" style="padding:6px 12px;font-size:12px">${card.active?'Deactivate':'Activate'}</button>
        <button class="btn btn-danger" onclick="deleteCard('${card.uid}')" style="padding:6px 12px;font-size:12px">Delete</button>
      </td>
    </tr>
  `).join('');
}

function showAddCardModal() {
  document.getElementById('addCardModal').classList.add('show');
  document.getElementById('newCardUid').value = '';
  document.getElementById('newCardOwner').value = '';
  document.getElementById('newCardEmail').value = '';
  populateCardDropdowns('new');
}

function populateCardDropdowns(prefix) {
  const classSelect = document.getElementById(`${prefix}CardClass`);
  const locationSelect = document.getElementById(`${prefix}CardLocation`);
  
  classSelect.innerHTML = '<option value="">Select Class</option>';
  locationSelect.innerHTML = '<option value="">Select Location</option>';
  
  classesData.forEach(cls => classSelect.innerHTML += `<option value="${cls.id}">${cls.name}</option>`);
  locationsData.forEach(loc => locationSelect.innerHTML += `<option value="${loc.id}">${loc.name}</option>`);
}

async function registerCard() {
  const uid = document.getElementById('newCardUid').value.trim();
  const owner_name = document.getElementById('newCardOwner').value.trim();
  const email = document.getElementById('newCardEmail').value.trim();
  const class_id = document.getElementById('newCardClass').value ? parseInt(document.getElementById('newCardClass').value) : null;
  const location_id = document.getElementById('newCardLocation').value ? parseInt(document.getElementById('newCardLocation').value) : null;
  const active = document.getElementById('newCardActive').checked;
  
  if (!uid || !owner_name) { showToast('UID and Owner Name are required', 'error'); return; }

  try {
    await fetchApi('/api/cards', {
      method: 'POST',
      body: JSON.stringify({ uid, owner_name, email, class_id, location_id, active })
    });
    showToast('Card registered successfully', 'success');
    closeModal();
    loadCards();
    loadDashboard();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function showEditCardModal(uid) {
  const cards = await fetchApi('/api/cards');
  const card = cards.find(c => c.uid === uid);
  if (!card) { showToast('Card not found', 'error'); return; }
  
  document.getElementById('editCardModal').classList.add('show');
  document.getElementById('editCardUid').value = card.uid;
  document.getElementById('editCardOwner').value = card.owner_name;
  document.getElementById('editCardEmail').value = card.email || '';
  populateCardDropdowns('edit');
  if (card.class_id) document.getElementById('editCardClass').value = card.class_id;
  if (card.location_id) document.getElementById('editCardLocation').value = card.location_id;
}

async function updateCard() {
  const uid = document.getElementById('editCardUid').value;
  const owner_name = document.getElementById('editCardOwner').value.trim();
  const email = document.getElementById('editCardEmail').value.trim();
  const class_id = document.getElementById('editCardClass').value ? parseInt(document.getElementById('editCardClass').value) : null;
  const location_id = document.getElementById('editCardLocation').value ? parseInt(document.getElementById('editCardLocation').value) : null;
  
  try {
    await fetchApi('/api/cards/' + uid, {
      method: 'PUT',
      body: JSON.stringify({ owner_name, email, class_id, location_id })
    });
    showToast('Card updated', 'success');
    closeModal();
    loadCards();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function toggleCard(uid, activate) {
  try {
    await fetchApi('/api/cards/' + uid, {
      method: 'PUT',
      body: JSON.stringify({ active: activate })
    });
    showToast(activate ? 'Card activated' : 'Card deactivated', 'success');
    loadCards();
    loadDashboard();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function deleteCard(uid) {
  if (!confirm(`Delete card ${uid}?`)) return;
  try {
    await fetchApi('/api/cards/' + uid, { method: 'DELETE' });
    showToast('Card deleted', 'success');
    loadCards();
    loadDashboard();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// ==================== Classes ====================

async function loadClasses() {
  try {
    classesData = await fetchApi('/api/classes');
    renderClassesTable(classesData);
  } catch (error) {
    console.error('Error loading classes:', error);
  }
}

function renderClassesTable(classes) {
  const tbody = document.getElementById('classesTableBody');
  if (!classes || classes.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="loading-cell">No classes found</td></tr>';
    return;
  }
  tbody.innerHTML = classes.map(cls => `
    <tr><td>${cls.id}</td><td>${cls.name}</td><td><button class="btn btn-danger" onclick="deleteClass(${cls.id})" style="padding:6px 12px;font-size:12px">Delete</button></td></tr>
  `).join('');
}

function showAddClassModal() {
  document.getElementById('addClassModal').classList.add('show');
  document.getElementById('newClassName').value = '';
}

async function addClass() {
  const name = document.getElementById('newClassName').value.trim();
  if (!name) { showToast('Class name required', 'error'); return; }
  try {
    await fetchApi('/api/classes', { method: 'POST', body: JSON.stringify({ name }) });
    showToast('Class added', 'success');
    closeModal();
    loadClasses();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function deleteClass(id) {
  if (!confirm('Delete this class?')) return;
  try {
    await fetchApi('/api/classes/' + id, { method: 'DELETE' });
    showToast('Class deleted', 'success');
    loadClasses();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// ==================== Locations ====================

async function loadLocations() {
  try {
    locationsData = await fetchApi('/api/locations');
    renderLocationsTable(locationsData);
  } catch (error) {
    console.error('Error loading locations:', error);
  }
}

function renderLocationsTable(locations) {
  const tbody = document.getElementById('locationsTableBody');
  if (!locations || locations.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="loading-cell">No locations found</td></tr>';
    return;
  }
  tbody.innerHTML = locations.map(loc => `
    <tr><td>${loc.id}</td><td>${loc.name}</td><td><button class="btn btn-danger" onclick="deleteLocation(${loc.id})" style="padding:6px 12px;font-size:12px">Delete</button></td></tr>
  `).join('');
}

function showAddLocationModal() {
  document.getElementById('addLocationModal').classList.add('show');
  document.getElementById('newLocationName').value = '';
}

async function addLocation() {
  const name = document.getElementById('newLocationName').value.trim();
  if (!name) { showToast('Location name required', 'error'); return; }
  try {
    await fetchApi('/api/locations', { method: 'POST', body: JSON.stringify({ name }) });
    showToast('Location added', 'success');
    closeModal();
    loadLocations();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function deleteLocation(id) {
  if (!confirm('Delete this location?')) return;
  try {
    await fetchApi('/api/locations/' + id, { method: 'DELETE' });
    showToast('Location deleted', 'success');
    loadLocations();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// ==================== Users ====================

async function loadUsers() {
  try {
    const users = await fetchApi('/api/users');
    renderUsersTable(users);
  } catch (error) {
    console.error('Error loading users:', error);
  }
}

function renderUsersTable(users) {
  const tbody = document.getElementById('usersTableBody');
  if (!users || users.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="loading-cell">No users found</td></tr>';
    return;
  }
  tbody.innerHTML = users.map(u => `
    <tr>
      <td>${u.id}</td>
      <td>${u.username}</td>
      <td>${u.name}</td>
      <td><span class="status-badge ${u.role === 'admin' ? 'granted' : u.role === 'teacher' ? 'denied' : ''}">${u.role}</span></td>
      <td>${u.role !== 'admin' ? `<button class="btn btn-danger" onclick="deleteUser(${u.id})" style="padding:6px 12px;font-size:12px">Delete</button>` : '-'}</td>
    </tr>
  `).join('');
}

function showAddUserModal() {
  document.getElementById('addUserModal').classList.add('show');
}

async function addUser() {
  const name = document.getElementById('newUserName').value.trim();
  const username = document.getElementById('newUserUsername').value.trim();
  const password = document.getElementById('newUserPassword').value;
  const role = document.getElementById('newUserRole').value;
  
  if (!name || !username || !password) { showToast('All fields required', 'error'); return; }
  
  try {
    await fetchApi('/api/users', { method: 'POST', body: JSON.stringify({ name, username, password, role }) });
    showToast('User added', 'success');
    closeModal();
    loadUsers();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function deleteUser(id) {
  if (!confirm('Delete this user?')) return;
  try {
    await fetchApi('/api/users/' + id, { method: 'DELETE' });
    showToast('User deleted', 'success');
    loadUsers();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

// ==================== Settings ====================

async function loadSettings() {
  try {
    const settings = await fetchApi('/api/settings');
    document.getElementById('emailEnabled').checked = settings.email_enabled === 'true';
    document.getElementById('notificationEmail').value = settings.notification_email || '';
    document.getElementById('gmailUser').value = settings.gmail_user || '';
    document.getElementById('gmailPassword').value = '';
  } catch (error) {
    console.error('Error loading settings:', error);
  }
}

async function updateEmailEnabled() {
  const enabled = document.getElementById('emailEnabled').checked;
  await fetchApi('/api/settings', { method: 'POST', body: JSON.stringify({ email_enabled: enabled }) });
}

async function saveEmailSettings() {
  const notification_email = document.getElementById('notificationEmail').value.trim();
  await fetchApi('/api/settings', { method: 'POST', body: JSON.stringify({ notification_email }) });
  showToast('Email settings saved', 'success');
}

async function saveGmailSettings() {
  const gmail_user = document.getElementById('gmailUser').value.trim();
  const gmail_app_password = document.getElementById('gmailPassword').value;
  if (!gmail_user || !gmail_app_password) { showToast('Enter both Gmail and App Password', 'error'); return; }
  await fetchApi('/api/settings', { method: 'POST', body: JSON.stringify({ gmail_user, gmail_app_password }) });
  showToast('Gmail settings saved', 'success');
}

// ==================== Utilities ====================

function formatTime(timestamp) {
  const date = new Date(timestamp);
  const diff = Date.now() - date;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' min ago';
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' hours ago';
  return date.toLocaleDateString();
}

function formatDateTime(timestamp) {
  return new Date(timestamp).toLocaleString();
}

function showToast(message, type = 'info') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function closeModal() {
  document.querySelectorAll('.modal').forEach(m => m.classList.remove('show'));
}

document.querySelectorAll('.modal').forEach(modal => {
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
});

async function loadInitialData() {
  try {
    classesData = await fetchApi('/api/classes');
    locationsData = await fetchApi('/api/locations');
  } catch (error) {
    console.error('Error loading initial data:', error);
  }
}

// Initialize
document.addEventListener('DOMContentLoaded', checkAuth);
