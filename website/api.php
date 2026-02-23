<?php
require_once 'config.php';

// Router for API endpoints
$method = $_SERVER['REQUEST_METHOD'];

// Prefer explicit ?path= query param (works without mod_rewrite).
// Fall back to parsing REQUEST_URI for environments where mod_rewrite IS active.
if (isset($_GET['path'])) {
    $path = '/' . ltrim($_GET['path'], '/');
} else {
    $script_dir = rtrim(dirname($_SERVER['SCRIPT_NAME']), '/');
    $path = strtok(substr($_SERVER['REQUEST_URI'], strlen($script_dir)), '?') ?: '/';
}

// Health check
if ($path === '/api/health' || $path === 'api/health') {
    jsonResponse(['status' => 'ok', 'timestamp' => date('c')]);
}

// Login
if (($path === '/api/login' || $path === 'api/login') && $method === 'POST') {
    $input = getInput();
    $username = $input['username'] ?? '';
    $password = $input['password'] ?? '';

    $stmt = $pdo->prepare("SELECT * FROM users WHERE username = ?");
    $stmt->execute([$username]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || !password_verify($password, $user['password'])) {
        jsonResponse(['error' => 'Invalid credentials'], 401);
    }
    
    $_SESSION['user_id'] = $user['id'];
    $_SESSION['username'] = $user['username'];
    $_SESSION['role'] = $user['role'];
    $_SESSION['name'] = $user['name'];
    
    jsonResponse([
        'success' => true,
        'user' => [
            'id' => $user['id'],
            'username' => $user['username'],
            'role' => $user['role'],
            'name' => $user['name']
        ]
    ]);
}

// Logout
if (($path === '/api/logout' || $path === 'api/logout') && $method === 'POST') {
    session_destroy();
    jsonResponse(['success' => true]);
}

// Get current user
if (($path === '/api/me' || $path === 'api/me') && $method === 'GET') {
    $user = requireAuth();
    jsonResponse(['user' => $user]);
}

// Scan RFID card (no auth needed for device)
if (($path === '/api/scan' || $path === 'api/scan') && $method === 'POST') {
    $input = getInput();
    $uid = strtoupper($input['uid'] ?? '');
    $action = $input['action'] ?? 'UNKNOWN';
    
    if (!$uid) {
        jsonResponse(['error' => 'UID is required'], 400);
    }
    
    // Check if card is registered and active
    $stmt = $pdo->prepare("SELECT * FROM registered_cards WHERE uid = ? AND active = 1");
    $stmt->execute([$uid]);
    $card = $stmt->fetch(PDO::FETCH_ASSOC);
    
    $status = $card ? 'GRANTED' : 'DENIED';
    $timestamp = date('Y-m-d H:i:s');
    
    // Log the access
    $stmt = $pdo->prepare("INSERT INTO access_logs (uid, action, status, timestamp, owner_name, class_id, location_id) VALUES (?, ?, ?, ?, ?, ?, ?)");
    $stmt->execute([
        $uid,
        $action,
        $status,
        $timestamp,
        $card ? $card['owner_name'] : null,
        $card ? $card['class_id'] : null,
        $card ? $card['location_id'] : null
    ]);

    // Resolve class and location names for the email body
    $ownerName    = $card ? $card['owner_name'] : 'Unknown';
    $className    = 'Unknown';
    $locationName = 'Unknown';
    if ($card) {
        if (!empty($card['class_id'])) {
            $r = $pdo->prepare("SELECT name FROM classes WHERE id = ?");
            $r->execute([$card['class_id']]);
            $className = $r->fetchColumn() ?: 'Unknown';
        }
        if (!empty($card['location_id'])) {
            $r = $pdo->prepare("SELECT name FROM locations WHERE id = ?");
            $r->execute([$card['location_id']]);
            $locationName = $r->fetchColumn() ?: 'Unknown';
        }
    }

    // Send email notification (async-style: errors are logged, not fatal)
    sendEmailNotification($pdo, $uid, $action, $status, $ownerName, $className, $locationName, $timestamp);

    jsonResponse([
        'success' => true,
        'status'  => $status,
        'message' => $card ? "Access granted for {$card['owner_name']}" : 'Access denied',
        'unlock'  => (bool)$card
    ]);
}

// Get classes
if (($path === '/api/classes' || $path === 'api/classes')) {
    if ($method === 'GET') {
        $stmt = $pdo->query("SELECT * FROM classes ORDER BY id");
        jsonResponse($stmt->fetchAll(PDO::FETCH_ASSOC));
    }
    
    if ($method === 'POST') {
        requireRole(['admin', 'teacher']);
        $input = getInput();
        $name = $input['name'] ?? '';
        
        if (!$name) {
            jsonResponse(['error' => 'Class name is required'], 400);
        }
        
        $stmt = $pdo->prepare("INSERT INTO classes (name) VALUES (?)");
        $stmt->execute([$name]);
        
        jsonResponse(['success' => true, 'class' => ['id' => $pdo->lastInsertId(), 'name' => $name]]);
    }
}

// Delete class
if (preg_match('#^/api/classes/(\d+)$#', $path, $matches) && $method === 'DELETE') {
    requireRole(['admin', 'teacher']);
    $id = $matches[1];
    
    $stmt = $pdo->prepare("DELETE FROM classes WHERE id = ?");
    $stmt->execute([$id]);
    
    jsonResponse(['success' => true]);
}

// Get locations
if (($path === '/api/locations' || $path === 'api/locations')) {
    if ($method === 'GET') {
        $stmt = $pdo->query("SELECT * FROM locations ORDER BY id");
        jsonResponse($stmt->fetchAll(PDO::FETCH_ASSOC));
    }
    
    if ($method === 'POST') {
        requireRole(['admin', 'teacher']);
        $input = getInput();
        $name = $input['name'] ?? '';
        
        if (!$name) {
            jsonResponse(['error' => 'Location name is required'], 400);
        }
        
        $stmt = $pdo->prepare("INSERT INTO locations (name) VALUES (?)");
        $stmt->execute([$name]);
        
        jsonResponse(['success' => true, 'location' => ['id' => $pdo->lastInsertId(), 'name' => $name]]);
    }
}

// Delete location
if (preg_match('#^/api/locations/(\d+)$#', $path, $matches) && $method === 'DELETE') {
    requireRole(['admin', 'teacher']);
    $id = $matches[1];
    
    $stmt = $pdo->prepare("DELETE FROM locations WHERE id = ?");
    $stmt->execute([$id]);
    
    jsonResponse(['success' => true]);
}

// Get cards
if (($path === '/api/cards' || $path === 'api/cards')) {
    requireRole(['admin', 'teacher']);
    
    if ($method === 'GET') {
        $stmt = $pdo->query("
            SELECT c.*, cl.name as class_name, l.name as location_name 
            FROM registered_cards c 
            LEFT JOIN classes cl ON c.class_id = cl.id 
            LEFT JOIN locations l ON c.location_id = l.id 
            ORDER BY c.id DESC
        ");
        jsonResponse($stmt->fetchAll(PDO::FETCH_ASSOC));
    }
    
    if ($method === 'POST') {
        $input = getInput();
        $uid = strtoupper($input['uid'] ?? '');
        $owner_name = $input['owner_name'] ?? '';
        $email = $input['email'] ?? null;
        $class_id = $input['class_id'] ?? null;
        $location_id = $input['location_id'] ?? null;
        $active = $input['active'] ?? true;
        
        if (!$uid || !$owner_name) {
            jsonResponse(['error' => 'UID and owner_name are required'], 400);
        }
        
        // Check if exists
        $stmt = $pdo->prepare("SELECT id FROM registered_cards WHERE uid = ?");
        $stmt->execute([$uid]);
        if ($stmt->fetch()) {
            jsonResponse(['error' => 'Card already registered'], 400);
        }
        
        $stmt = $pdo->prepare("INSERT INTO registered_cards (uid, owner_name, email, class_id, location_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([$uid, $owner_name, $email, $class_id, $location_id, $active ? 1 : 0]);
        
        jsonResponse(['success' => true, 'id' => $pdo->lastInsertId()]);
    }
}

// Update/Delete card
if (preg_match('#^/api/cards/(.+)$#', $path, $matches) && $method !== 'GET') {
    requireRole(['admin', 'teacher']);
    $uid = strtoupper($matches[1]);
    
    if ($method === 'PUT') {
        $input = getInput();
        
        $fields = [];
        $params = [];
        
        if (isset($input['owner_name'])) { $fields[] = 'owner_name = ?'; $params[] = $input['owner_name']; }
        if (isset($input['email'])) { $fields[] = 'email = ?'; $params[] = $input['email']; }
        if (isset($input['class_id'])) { $fields[] = 'class_id = ?'; $params[] = $input['class_id']; }
        if (isset($input['location_id'])) { $fields[] = 'location_id = ?'; $params[] = $input['location_id']; }
        if (isset($input['active'])) { $fields[] = 'active = ?'; $params[] = $input['active'] ? 1 : 0; }
        
        if (empty($fields)) {
            jsonResponse(['error' => 'No fields to update'], 400);
        }
        
        $params[] = $uid;
        $sql = "UPDATE registered_cards SET " . implode(', ', $fields) . " WHERE uid = ?";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        
        jsonResponse(['success' => true]);
    }
    
    if ($method === 'DELETE') {
        $stmt = $pdo->prepare("DELETE FROM registered_cards WHERE uid = ?");
        $stmt->execute([$uid]);
        
        jsonResponse(['success' => true]);
    }
}

// Get logs
if (($path === '/api/logs' || $path === 'api/logs')) {
    requireAuth();
    
    $limit = intval($_GET['limit'] ?? 50);
    $offset = intval($_GET['offset'] ?? 0);
    $status = $_GET['status'] ?? '';
    
    $where = '';
    $params = [];
    if ($status) {
        $where = 'WHERE status = ?';
        $params[] = $status;
    }
    
    $countStmt = $pdo->prepare("SELECT COUNT(*) as total FROM access_logs $where");
    $countStmt->execute($params);
    $total = $countStmt->fetch()['total'];
    
    $params[] = $limit;
    $params[] = $offset;
    $stmt = $pdo->prepare("
        SELECT l.*, c.name as class_name, loc.name as location_name 
        FROM access_logs l 
        LEFT JOIN classes c ON l.class_id = c.id 
        LEFT JOIN locations loc ON l.location_id = loc.id 
        $where 
        ORDER BY l.timestamp DESC 
        LIMIT ? OFFSET ?
    ");
    $stmt->execute($params);
    $logs = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    jsonResponse([
        'logs' => $logs,
        'total' => (int)$total,
        'limit' => (int)$limit,
        'offset' => (int)$offset
    ]);
}

// Get stats
if (($path === '/api/stats' || $path === 'api/stats')) {
    requireAuth();
    
    $stats = [
        'totalCards' => $pdo->query("SELECT COUNT(*) FROM registered_cards")->fetchColumn(),
        'activeCards' => $pdo->query("SELECT COUNT(*) FROM registered_cards WHERE active = 1")->fetchColumn(),
        'inactiveCards' => $pdo->query("SELECT COUNT(*) FROM registered_cards WHERE active = 0")->fetchColumn(),
        'totalAccess' => $pdo->query("SELECT COUNT(*) FROM access_logs")->fetchColumn(),
        'grantedAccess' => $pdo->query("SELECT COUNT(*) FROM access_logs WHERE status = 'GRANTED'")->fetchColumn(),
        'deniedAccess' => $pdo->query("SELECT COUNT(*) FROM access_logs WHERE status = 'DENIED'")->fetchColumn(),
        'todayAccess' => $pdo->query("SELECT COUNT(*) FROM access_logs WHERE DATE(timestamp) = CURDATE()")->fetchColumn()
    ];
    
    jsonResponse($stats);
}

// Get users (admin only)
if (($path === '/api/users' || $path === 'api/users')) {
    requireRole(['admin']);
    
    if ($method === 'GET') {
        $stmt = $pdo->query("SELECT id, username, name, role FROM users ORDER BY id");
        jsonResponse($stmt->fetchAll(PDO::FETCH_ASSOC));
    }
    
    if ($method === 'POST') {
        $input = getInput();
        $username = $input['username'] ?? '';
        $password = $input['password'] ?? '';
        $role = $input['role'] ?? 'student';
        $name = $input['name'] ?? '';
        
        if (!$username || !$password || !$role || !$name) {
            jsonResponse(['error' => 'All fields required'], 400);
        }
        
        $stmt = $pdo->prepare("INSERT INTO users (username, password, role, name) VALUES (?, ?, ?, ?)");
        $stmt->execute([$username, password_hash($password, PASSWORD_DEFAULT), $role, $name]);
        
        jsonResponse(['success' => true, 'user' => [
            'id' => $pdo->lastInsertId(),
            'username' => $username,
            'role' => $role,
            'name' => $name
        ]]);
    }
}

// Delete user
if (preg_match('#^/api/users/(\d+)$#', $path, $matches) && $method === 'DELETE') {
    requireRole(['admin']);
    $id = $matches[1];
    
    // Don't delete admin
    $stmt = $pdo->prepare("SELECT role FROM users WHERE id = ?");
    $stmt->execute([$id]);
    $user = $stmt->fetch();
    
    if ($user && $user['role'] === 'admin') {
        jsonResponse(['error' => 'Cannot delete admin user'], 400);
    }
    
    $stmt = $pdo->prepare("DELETE FROM users WHERE id = ?");
    $stmt->execute([$id]);
    
    jsonResponse(['success' => true]);
}

// Get settings
if (($path === '/api/settings' || $path === 'api/settings')) {
    requireRole(['admin', 'teacher']);
    
    if ($method === 'GET') {
        $stmt = $pdo->query("SELECT * FROM settings");
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $settings = [];
        foreach ($rows as $row) {
            $settings[$row['key']] = $row['value'];
        }
        jsonResponse($settings);
    }
    
    if ($method === 'POST') {
        $input = getInput();
        
        foreach (['email_enabled', 'notification_email', 'gmail_user', 'gmail_app_password'] as $key) {
            if (isset($input[$key])) {
                $stmt = $pdo->prepare("INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)");
                $stmt->execute([$key, $input[$key]]);
            }
        }
        
        jsonResponse(['success' => true]);
    }
}

// Default response
jsonResponse(['error' => 'Endpoint not found'], 404);

// ═══════════════════════════════════════════════════════════════════════════════
// Email notification helpers
// Uses Gmail SMTP over SSL (port 465) with an App Password.
// To create an App Password: Google Account → Security → 2-Step Verification →
//   App Passwords → generate a 16-character password for "Mail / Other".
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Loads email settings and sends a notification for an RFID scan event.
 * Errors are written to the PHP error log but do NOT affect the API response.
 */
function sendEmailNotification($pdo, $uid, $action, $status, $ownerName, $className, $locationName, $timestamp) {
    // Load settings from DB
    $rows = $pdo->query("SELECT `key`, value FROM settings")->fetchAll(PDO::FETCH_ASSOC);
    $cfg  = [];
    foreach ($rows as $row) {
        $cfg[$row['key']] = $row['value'];
    }

    if (($cfg['email_enabled'] ?? 'false') !== 'true') return;
    if (empty($cfg['notification_email']))              return;
    if (empty($cfg['gmail_user']) || empty($cfg['gmail_app_password'])) return;

    $actionLabel = match ($action) {
        'UNLOCK' => 'Bin Opened',
        'LOCKED' => 'Bin Locked',
        'LOCK'   => 'Bin Locked (manual)',
        default  => $action,
    };

    $statusColor = $status === 'GRANTED' ? '#28a745' : '#dc3545';

    $subject = "Smart Trashbin: {$actionLabel} — "
             . ($status === 'GRANTED' ? 'Access Granted' : 'Access Denied')
             . " ({$locationName})";

    $html = <<<HTML
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
  <h2 style="color:{$statusColor};">Smart Trashbin Notification</h2>
  <table style="border-collapse:collapse;width:100%;">
    <tr style="background:#f8f9fa;"><td style="padding:8px;"><b>Event</b></td><td style="padding:8px;">{$actionLabel}</td></tr>
    <tr><td style="padding:8px;"><b>Status</b></td><td style="padding:8px;color:{$statusColor};"><b>{$status}</b></td></tr>
    <tr style="background:#f8f9fa;"><td style="padding:8px;"><b>Card UID</b></td><td style="padding:8px;font-family:monospace;">{$uid}</td></tr>
    <tr><td style="padding:8px;"><b>Owner</b></td><td style="padding:8px;">{$ownerName}</td></tr>
    <tr style="background:#f8f9fa;"><td style="padding:8px;"><b>Class</b></td><td style="padding:8px;">{$className}</td></tr>
    <tr><td style="padding:8px;"><b>Location</b></td><td style="padding:8px;">{$locationName}</td></tr>
    <tr style="background:#f8f9fa;"><td style="padding:8px;"><b>Time</b></td><td style="padding:8px;">{$timestamp}</td></tr>
  </table>
</div>
HTML;

    // Send to all recipients (split by comma)
    $recipients = array_map('trim', explode(',', $cfg['notification_email']));
    $emailResults = [];
    foreach ($recipients as $recipient) {
        if (!empty($recipient)) {
            $result = smtpGmailSend(
                $cfg['gmail_user'],
                $cfg['gmail_app_password'],
                $recipient,
                $subject,
                $html
            );
            $emailResults[$recipient] = $result ? 'sent' : 'failed';
        }
    }
    error_log("Email results: " . json_encode($emailResults));
}

/**
 * Sends an HTML email via Gmail SMTP (SSL port 465) using an App Password.
 * No external library required.
 *
 * @param string $gmailUser     Sender Gmail address
 * @param string $appPassword   Gmail App Password (16 chars, no spaces)
 * @param string $to            Recipient email address
 * @param string $subject       Email subject
 * @param string $htmlBody      HTML email body
 */
function smtpGmailSend($gmailUser, $appPassword, $to, $subject, $htmlBody) {
    $host = 'ssl://smtp.gmail.com';
    $port = 465;
    $timeout = 30;

    // Log attempt
    error_log("SMTP: Attempting to send to $to from $gmailUser");

    // Open SSL-wrapped TCP socket
    $fp = @fsockopen($host, $port, $errno, $errstr, $timeout);
    if (!$fp) {
        error_log("SMTP: connect failed → {$errstr} (#{$errno})");
        return false;
    }

    // Read a response line (handles multi-line SMTP replies)
    $recv = function () use ($fp) {
        $buf = '';
        while (!feof($fp)) {
            $line = fgets($fp, 512);
            $buf .= $line;
            if (isset($line[3]) && $line[3] === ' ') break; // final line of reply
        }
        return $buf;
    };

    $send = function (string $cmd) use ($fp) {
        fwrite($fp, $cmd . "\r\n");
    };

    $recv(); // greeting
    $send("EHLO localhost");
    $recv();
    $send("AUTH LOGIN");
    $recv();
    $send(base64_encode($gmailUser));
    $recv();
    $send(base64_encode($appPassword));
    $authReply = $recv();

    if (strpos($authReply, '235') === false) {
        error_log("SMTP: authentication failed → {$authReply}");
        fclose($fp);
        return false;
    }

    $send("MAIL FROM: <{$gmailUser}>");
    $recv();
    $send("RCPT TO: <{$to}>");
    $recv();
    $send("DATA");
    $recv();

    // Build RFC 2822 message
    $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $message = implode("\r\n", [
        "From: Smart Trashbin <{$gmailUser}>",
        "To: {$to}",
        "Subject: {$encodedSubject}",
        "MIME-Version: 1.0",
        "Content-Type: text/html; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        chunk_split(base64_encode($htmlBody)),
        ".",
    ]);
    $send($message);
    $recv();

    $send("QUIT");
    fclose($fp);
    error_log("SMTP: Email sent successfully to $to");
    return true;
}
