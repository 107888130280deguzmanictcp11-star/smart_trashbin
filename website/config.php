<?php
// Database configuration for XAMPP
$db_host = 'localhost';
$db_name = 'smart_trashbin';
$db_user = 'root';
$db_pass = '';

try {
    $pdo = new PDO("mysql:host=$db_host;dbname=$db_name", $db_user, $db_pass);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
    header('Content-Type: application/json');
    http_response_code(500);
    die(json_encode(['error' => 'Database connection failed. Ensure XAMPP MySQL is running and the smart_trashbin database has been imported.']));
}

// Session management
session_start();

// CORS headers
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Get request method and path
$method = $_SERVER['REQUEST_METHOD'];
$request = explode('/', trim($_SERVER['PATH_INFO'] ?? '/api', '/'));
$endpoint = $request[0] ?? '';

// Helper function to return JSON
function jsonResponse($data, $status = 200) {
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($data);
    exit();
}

// Helper to check authentication
function requireAuth() {
    if (!isset($_SESSION['user_id'])) {
        jsonResponse(['error' => 'Unauthorized'], 401);
    }
    return $_SESSION;
}

// Helper to check role
function requireRole($roles) {
    $user = requireAuth();
    if (!in_array($user['role'], $roles)) {
        jsonResponse(['error' => 'Forbidden - insufficient permissions'], 403);
    }
    return $user;
}

// Get JSON input
function getInput() {
    $input = json_decode(file_get_contents('php://input'), true);
    return $input ?? [];
}
?>
