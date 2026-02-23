<?php
// Test email sending
$host = 'ssl://smtp.gmail.com';
$port = 465;
$timeout = 15;

$gmailUser = 'bozzki177@gmail.com';
$appPassword = 'jbnsehtrcoeebuje';
$to = '107888130280.deguzman.ictcp11@gmail.com';

$fp = @fsockopen($host, $port, $errno, $errstr, $timeout);
if (!$fp) {
    echo "Connect failed: $errstr ($errno)";
    exit;
}

echo "Connected! Reading greeting...\n";
$greeting = fgets($fp, 512);
echo "Greeting: $greeting\n";

fwrite($fp, "EHLO localhost\r\n");
$response = fgets($fp, 512);
echo "EHLO: $response\n";

fwrite($fp, "AUTH LOGIN\r\n");
$response = fgets($fp, 512);
echo "AUTH LOGIN: $response\n";

fwrite($fp, base64_encode($gmailUser) . "\r\n");
$response = fgets($fp, 512);
echo "Username: $response\n";

fwrite($fp, base64_encode($appPassword) . "\r\n");
$response = fgets($fp, 512);
echo "Password: $response\n";

fclose($fp);
