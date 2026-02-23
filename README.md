# 🚮 Smart Trashbin - Waste Tracking Management System

A complete IoT solution for smart waste management using ESP8266, MFRC522 RFID reader, and SG90 servo motor. Features a web-based management dashboard with authentication, role-based access, real-time logging, and email notifications.

## 📋 Features

- **RFID Authentication**: Register authorized cards for bin access
- **Smart Locking**: Servo-controlled locking mechanism (SG90)
- **Real-time Logging**: All access attempts logged to database
- **Email Notifications**: Gmail alerts for every access attempt
- **Role-based Access Control**:
  - **Admin**: Full access to all features
  - **Teacher**: Manage cards, classes, locations, and settings
  - **Student**: View dashboard and logs only
- **Class Management**: Organize cards by class section
- **Location Management**: Assign cards to specific trashbin locations

## 🛠️ Hardware Requirements

| Component | Quantity | Notes |
|-----------|----------|-------|
| ESP8266 (NodeMCU) | 1 | WiFi-enabled microcontroller |
| MFRC522 | 1 | RFID Reader Module |
| SG90 Servo | 1 | For locking mechanism |
| RFID Cards/Tags | Multiple | For registration |

## 🔌 Wiring Diagram

```
ESP8266 (NodeMCU)    MFRC522
─────────────────    ─────────
D1 (GPIO5)    ────   RST
D2 (GPIO4)    ────   SDA/SS
D4 (GPIO2)    ────   MOSI
D7 (GPIO13)   ────   MISO
D5 (GPIO14)   ────   SCK
3.3V          ────   3.3V
GND           ────   GND

ESP8266            SG90 Servo
────────           ──────────
D5 (GPIO14)  ────  Signal (Orange)
5V            ────  VCC (Red)
GND           ────  GND (Brown)
```

## 📁 Project Structure

```
smart-trashbin/
├── firmware/
│   └── smart_trashbin.ino    # ESP8266 Arduino sketch
├── website/
│   ├── index.html            # Main dashboard
│   ├── styles.css            # Styling
│   ├── app.js                # Frontend JavaScript
│   ├── config.php            # Database configuration
│   ├── api.php               # API endpoints
│   ├── .htaccess            # URL routing
│   └── database.sql          # MySQL database setup
└── README.md
```

## 🚀 Installation (Using XAMPP)

### 1. Setup XAMPP

1. Install XAMPP from https://www.apachefriends.org/
2. Start Apache and MySQL services in XAMPP Control Panel
3. Open phpMyAdmin at http://localhost/phpmyadmin

### 2. Import Database

1. Open phpMyAdmin
2. Create a new database named `smart_trashbin`
3. Click "Import" and select `database.sql`
4. Click "Go" to import

### 3. Configure Web Files

1. Copy the `website` folder to your XAMPP htdocs:
   ```
   C:\xampp\htdocs\smart-trashbin\
   ```
2. Update `config.php` if needed (default: root/empty password)

### 4. Access the Dashboard

Open http://localhost/smart-trashbin/

### 5. Default Login Accounts

| Username | Password | Role |
|----------|----------|------|
| admin | admin123 | Admin (full access) |
| teacher | teacher123 | Teacher |
| student | student123 | Student (view only) |

## 📡 API Endpoints

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | /api/login | User login | Public |
| POST | /api/logout | User logout | Required |
| POST | /api/scan | Submit RFID scan | Public |
| GET | /api/logs | Get access logs | Required |
| GET | /api/cards | Get registered cards | Teacher/Admin |
| POST | /api/cards | Register new card | Teacher/Admin |
| PUT | /api/cards/:uid | Update card | Teacher/Admin |
| DELETE | /api/cards/:uid | Delete card | Teacher/Admin |
| GET | /api/classes | Get classes | Public |
| POST | /api/classes | Add class | Teacher/Admin |
| GET | /api/locations | Get locations | Public |
| POST | /api/locations | Add location | Teacher/Admin |
| GET | /api/users | Get users | Admin |
| POST | /api/users | Add user | Admin |
| GET | /api/settings | Get settings | Teacher/Admin |
| POST | /api/settings | Update settings | Teacher/Admin |

## 🔧 ESP8266 Configuration

Update these in [`smart_trashbin.ino`](firmware/smart_trashbin.ino):

```cpp
// WiFi Configuration
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// Server Configuration (use your computer's IP)
const char* serverUrl = "http://192.168.1.X/smart-trashbin";
```

## ⚠️ Important Notes

- The bin auto-locks after 5 seconds of unlocking
- Use a registered RFID card to unlock
- Unregistered cards show "Access Denied"
- All access attempts are logged with timestamps
- Students can only view Dashboard and Logs pages

## 📄 License

MIT License - Feel free to use and modify!
