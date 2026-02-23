<?php
header('Content-Type: application/json');
echo json_encode([
    'REQUEST_URI' => $_SERVER['REQUEST_URI'] ?? 'NOT SET',
    'SCRIPT_NAME' => $_SERVER['SCRIPT_NAME'] ?? 'NOT SET',
    'QUERY_STRING' => $_SERVER['QUERY_STRING'] ?? 'NOT SET',
    'GET' => $_GET
]);
