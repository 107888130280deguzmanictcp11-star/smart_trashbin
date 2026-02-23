/**
 * Smart Trashbin - ESP8266 Firmware
 * Uses MFRC522 RFID Reader, SG90 Servo, and 16x2 I2C LCD
 *
 * Required Libraries (install via Arduino Library Manager):
 *   - MFRC522 by GithubCommunity
 *   - LiquidCrystal I2C by Frank de Brabander
 *
 * Hardware Connections:
 * ─── MFRC522 RFID ────────────────────────
 *   D1 (GPIO5)  ──► RST
 *   D2 (GPIO4)  ──► SDA/SS
 *   D5 (GPIO14) ──► SCK
 *   D6 (GPIO12) ──► MISO
 *   D7 (GPIO13) ──► MOSI
 *   3.3V        ──► VCC
 *   GND         ──► GND
 *
 * ─── SG90 Servo ──────────────────────────
 *   D8 (GPIO15) ──► Signal (Orange)
 *   5V          ──► VCC (Red)
 *   GND         ──► GND (Brown)
 *
 * ─── 16x2 I2C LCD ────────────────────────
 *   D3 (GPIO0)  ──► SDA
 *   D4 (GPIO2)  ──► SCL
 *   5V (or 3.3V)──► VCC
 *   GND         ──► GND
 *   I2C address: 0x27 (change to 0x3F if screen stays blank)
 */

#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// ─── WiFi Configuration ───────────────────────────────────────────────────────
const char* ssid     = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// ─── Server Configuration ─────────────────────────────────────────────────────
// For XAMPP PHP backend (recommended):
const char* serverUrl = "http://YOUR_SERVER_IP/smart-trashbin/website/api.php?path=";
// For Node.js backend (alternative, port 3000):
// const char* serverUrl = "http://YOUR_SERVER_IP:3000";

// ─── Pin Definitions ─────────────────────────────────────────────────────────
#define RST_PIN    5   // D1 – MFRC522 RST
#define SS_PIN     4   // D2 – MFRC522 SS/CS
#define SERVO_PIN  15  // D8 – 360° Continuous Rotation Servo Signal
#define LCD_SDA    0   // D3 – I2C LCD Data

// ─── 360° Servo Configuration ────────────────────────────────────────────────
// A 360° continuous rotation servo ignores positional angles.
// write(90)  → STOP (neutral dead-band)
// write(180) → rotate clockwise at full speed
// write(0)   → rotate counter-clockwise at full speed
//
#define SERVO_STOP        90   // neutral (servo stops)
#define SERVO_CW_SPEED   180   // clockwise  → UNLOCK direction (swap with CCW if reversed)
#define SERVO_CCW_SPEED    0   // counter-CW → LOCK  direction
#define SERVO_TURN_MS    500   // 0.5 s rotation burst for both lock and unlock
#define LCD_SCL    2   // D4 – I2C LCD Clock

// ─── LCD Configuration ────────────────────────────────────────────────────────
// If the screen stays completely blank, try address 0x3F instead of 0x27
#define LCD_I2C_ADDR 0x27
LiquidCrystal_I2C lcd(LCD_I2C_ADDR, 16, 2);

// ─── Hardware Instances ───────────────────────────────────────────────────────
MFRC522 rfid(SS_PIN, RST_PIN);
Servo   lockServo;

// ─── State ────────────────────────────────────────────────────────────────────
bool    isLocked       = true;
unsigned long lastScanTime = 0;
const unsigned long SCAN_COOLDOWN = 2000; // ms between scans
String  lastServerStatus = ""; // "GRANTED" or "DENIED" from last scan
String  lastScanUID      = ""; // UID of the last granted card (used for auto-lock log)

// ─── Forward Declarations ─────────────────────────────────────────────────────
void  connectWiFi();
void  handleRFID();
bool  sendScanToServer(String uid, String action);
void  lockBin();
void  unlockBin();
void  blinkLED(int times, int delayMs);
void  showLCD(String line1, String line2);
void  showLCDScrolling(String uid);

// ─────────────────────────────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  Serial.println("\n=== Smart Trashbin System Starting ===");

  // ── LCD ──────────────────────────────────────────────────────────────────
  Wire.begin(LCD_SDA, LCD_SCL);
  lcd.init();
  lcd.backlight();
  showLCD("Smart Trashbin", "Initializing...");
  delay(1000);

  // ── RFID ─────────────────────────────────────────────────────────────────
  SPI.begin();
  rfid.PCD_Init();
  Serial.print("RFID Reader Version: ");
  rfid.PCD_DumpVersionToSerial();

  // ── Servo (360° continuous rotation) ─────────────────────────────────────
  lockServo.attach(SERVO_PIN);
  // Stop the servo immediately in case it powers up spinning
  lockServo.write(SERVO_STOP);
  delay(200);
  // Drive the bolt to the locked position on startup
  lockServo.write(SERVO_CCW_SPEED);
  delay(SERVO_TURN_MS);
  lockServo.write(SERVO_STOP);
  Serial.println("Servo initialised → LOCKED");

  // ── WiFi ──────────────────────────────────────────────────────────────────
  connectWiFi();

  // ── Done ──────────────────────────────────────────────────────────────────
  showLCD("Ready", "Scan your card");
  Serial.println("=== System Ready ===");
  Serial.println("Waiting for RFID scans...");
}

// ─────────────────────────────────────────────────────────────────────────────
void loop() {
  // Reconnect if WiFi dropped
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected! Reconnecting...");
    showLCD("WiFi Lost!", "Reconnecting...");
    connectWiFi();
    showLCD("Ready", "Scan your card");
  }

  handleRFID();
  delay(100);
}

// ─── WiFi ─────────────────────────────────────────────────────────────────────
void connectWiFi() {
  Serial.print("Connecting to WiFi: ");
  Serial.println(ssid);
  showLCD("Connecting WiFi", String(ssid).substring(0, 16));

  WiFi.begin(ssid, password);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    // Animate dots on line 2
    String dots = "";
    for (int d = 0; d <= (attempts % 8); d++) dots += ".";
    lcd.setCursor(0, 1);
    lcd.print("                "); // clear line
    lcd.setCursor(0, 1);
    lcd.print(dots);
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    String ip = WiFi.localIP().toString();
    Serial.println("\nWiFi Connected!");
    Serial.print("IP Address: ");
    Serial.println(ip);
    showLCD("WiFi Connected!", ip);
    delay(2000);
  } else {
    Serial.println("\nFailed to connect to WiFi!");
    showLCD("WiFi Failed!", "Check SSID/Pass");
    delay(3000);
  }
}

// ─── RFID Handling ────────────────────────────────────────────────────────────
void handleRFID() {
  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial())   return;

  // Cooldown check
  unsigned long now = millis();
  if (now - lastScanTime < SCAN_COOLDOWN) {
    Serial.println("Scan ignored – cooldown");
    rfid.PICC_HaltA();
    return;
  }
  lastScanTime = now;

  // Build UID string
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();

  Serial.print("Card detected! UID: ");
  Serial.println(uid);

  // Show UID immediately on LCD
  showLCDScrolling(uid);

  String action  = isLocked ? "UNLOCK" : "LOCK";
  bool   success = sendScanToServer(uid, action);

  if (success) {
    // Show server response on LCD
    if (lastServerStatus == "GRANTED") {
      showLCD("UID:" + uid, "ACCESS GRANTED");
      delay(2000); // Show longer for granted
    } else {
      // Show UID prominently for unregistered cards
      showLCD("UNKNOWN UID:", uid);
      delay(3000); // Show longer so user can see the UID
      showLCD("ACCESS DENIED ", "Unauthorized ");
      delay(2000);
    }

    if (isLocked) {
      // Save UID so we can reference it after the 5-second auto-lock fires
      lastScanUID = uid;

      // Open the bin; unlockBin() calls lockBin() internally after the delay
      unlockBin();

      // ── Auto-lock just completed ─────────────────────────────────────────
      // Send a LOCKED event so the server logs it and sends the email.
      showLCD("Sending log...", "Lock notify");
      bool lockLogged = sendScanToServer(lastScanUID, "LOCKED");
      if (lockLogged) {
        Serial.println("Lock event logged and email sent.");
      } else {
        Serial.println("Warning: lock notification failed.");
      }
      showLCD("Status: LOCKED", "Scan your card");

    } else {
      // Manual lock: the LOCK action was already sent to the server above,
      // so logging + email are already handled by that request.
      lockBin();
    }
  } else {
    Serial.println("Server communication failed!");
    showLCD("Server Error!", "Check WiFi/DB");
    blinkLED(3, 200);
    delay(2000);
    showLCD("Ready", "Scan your card");
  }

  rfid.PICC_HaltA();
}

// ─── Server Communication ─────────────────────────────────────────────────────
bool sendScanToServer(String uid, String action) {
  WiFiClient  client;
  HTTPClient  http;

  // Build URL: for PHP backend, path param is appended after the base URL
  // Example: http://192.168.1.X/smart-trashbin/website/api.php?path=/api/scan
  String url = String(serverUrl) + "/api/scan";

  Serial.print("Sending to: ");
  Serial.println(url);

  http.begin(client, url);
  http.addHeader("Content-Type", "application/json");

  String payload = "{\"uid\":\"" + uid + "\",\"action\":\"" + action + "\"}";
  int code = http.POST(payload);

  if (code > 0) {
    String response = http.getString();
    Serial.print("HTTP ");
    Serial.print(code);
    Serial.print(" – ");
    Serial.println(response);

    // Parse GRANTED / DENIED from response JSON
    if (response.indexOf("\"GRANTED\"") >= 0) {
      lastServerStatus = "GRANTED";
    } else if (response.indexOf("\"DENIED\"") >= 0) {
      lastServerStatus = "DENIED";
    } else {
      lastServerStatus = "";
    }

    http.end();
    return code == 200;
  } else {
    Serial.print("HTTP Error: ");
    Serial.println(code);
    http.end();
    return false;
  }
}

// ─── Bin Control (360° continuous rotation servo) ─────────────────────────────
//
// Unlock: spin CW for SERVO_TURN_MS ms → stop
// Lock:   spin CCW for SERVO_TURN_MS ms → stop
//
// If the direction is wrong (lock turns when it should unlock), swap
// SERVO_CW_SPEED and SERVO_CCW_SPEED in the #define section above.
// If it spins too far / not far enough, adjust SERVO_TURN_MS.

void unlockBin() {
  Serial.println("Unlocking trashbin...");
  showLCD("Unlocking...", "Please wait");

  // Rotate CW to open the bolt
  lockServo.write(SERVO_CW_SPEED);
  delay(SERVO_TURN_MS);
  lockServo.write(SERVO_STOP); // stop when done

  isLocked = false;
  blinkLED(2, 300);
  Serial.println("Trashbin UNLOCKED");
  showLCD("Status: UNLOCKED", "Opened 5 sec...");

  delay(5000); // bin stays open for 5 seconds

  lockBin(); // auto-lock
}

void lockBin() {
  Serial.println("Locking trashbin...");
  showLCD("Locking...", "Please wait");

  // Rotate CCW to close the bolt
  lockServo.write(SERVO_CCW_SPEED);
  delay(SERVO_TURN_MS);
  lockServo.write(SERVO_STOP); // stop when done

  isLocked = true;
  blinkLED(1, 500);
  Serial.println("Trashbin LOCKED");
  showLCD("Status: LOCKED", "Scan your card");
}

// ─── LCD Helpers ──────────────────────────────────────────────────────────────

// Print two lines, padding/truncating to exactly 16 chars each
void showLCD(String line1, String line2) {
  // Pad to 16 chars so previous content is fully overwritten
  while (line1.length() < 16) line1 += " ";
  while (line2.length() < 16) line2 += " ";
  lcd.setCursor(0, 0);
  lcd.print(line1.substring(0, 16));
  lcd.setCursor(0, 1);
  lcd.print(line2.substring(0, 16));
}

// Show "Card scanned:" on line 1 and scroll UID on line 2 for long UIDs
void showLCDScrolling(String uid) {
  showLCD("Card scanned:", uid);
  // If UID is longer than 16 chars, scroll it slowly
  if (uid.length() > 16) {
    delay(800);
    for (int i = 1; i <= (int)uid.length() - 16; i++) {
      lcd.setCursor(0, 1);
      lcd.print(uid.substring(i, i + 16));
      delay(300);
    }
  }
}

// ─── LED Blink ────────────────────────────────────────────────────────────────
void blinkLED(int times, int delayMs) {
  for (int i = 0; i < times; i++) {
    digitalWrite(LED_BUILTIN, LOW);  // on  (active-low)
    delay(delayMs);
    digitalWrite(LED_BUILTIN, HIGH); // off
    if (i < times - 1) delay(delayMs);
  }
}
