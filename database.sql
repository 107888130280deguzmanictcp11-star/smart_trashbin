-- Smart Trashbin Database Setup for XAMPP
-- Run this in phpMyAdmin or via MySQL command line

-- Create database
CREATE DATABASE IF NOT EXISTS smart_trashbin;
USE smart_trashbin;

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role ENUM('admin', 'teacher', 'student') DEFAULT 'student',
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default users
-- Passwords are bcrypt hashes (PHP PASSWORD_DEFAULT / cost 10):
--   admin    → admin123
--   teacher  → teacher123
--   student  → student123
INSERT INTO users (username, password, role, name) VALUES
('admin',   '$2y$10$2X.8EURwXb2RBQux5IJDSeaEJQzb5m90pI1sDd7TWBqu5MPu7ageu', 'admin',   'Administrator'),
('teacher', '$2y$10$qQcu3TkHawsYvX9zADpGxuOeE9YYWIqP/6y/M/p9ZvTqOXBhFw9oG', 'teacher', 'Teacher'),
('student', '$2y$10$7MMJExyg7ZNr.7XqcoRB.e3VYkkZWu879XMgg2C3D75vGiVnNI5q.', 'student', 'Student');

-- Settings table (email notifications)
CREATE TABLE IF NOT EXISTS settings (
    `key` VARCHAR(100) PRIMARY KEY,
    value TEXT
);

INSERT INTO settings (`key`, value) VALUES
    ('email_enabled', 'false'),
    ('gmail_user', ''),
    ('gmail_app_password', ''),
    ('notification_email', '')
ON DUPLICATE KEY UPDATE value = VALUES(value);

-- Classes table
CREATE TABLE IF NOT EXISTS classes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL
);

-- Insert default classes
INSERT INTO classes (name) VALUES 
('Class 1A'), ('Class 1B'), ('Class 2A'), ('Class 2B'), 
('Class 3A'), ('Class 3B'), ('Class 4A'), ('Class 4B');

-- Locations table
CREATE TABLE IF NOT EXISTS locations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL
);

-- Insert default locations
INSERT INTO locations (name) VALUES 
('Main Building - Floor 1'),
('Main Building - Floor 2'),
('Main Building - Floor 3'),
('Cafeteria'),
('Library'),
('Gymnasium'),
('Outdoor - North'),
('Outdoor - South');

-- Registered cards table
CREATE TABLE IF NOT EXISTS registered_cards (
    id INT AUTO_INCREMENT PRIMARY KEY,
    uid VARCHAR(50) UNIQUE NOT NULL,
    owner_name VARCHAR(100) NOT NULL,
    email VARCHAR(100),
    class_id INT,
    location_id INT,
    active TINYINT(1) DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL,
    FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE SET NULL
);

-- Access logs table
CREATE TABLE IF NOT EXISTS access_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    uid VARCHAR(50) NOT NULL,
    action VARCHAR(20) NOT NULL,
    status VARCHAR(10) NOT NULL,
    owner_name VARCHAR(100),
    class_id INT,
    location_id INT,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL,
    FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE SET NULL
);

-- Settings table
CREATE TABLE IF NOT EXISTS settings (
    key VARCHAR(50) PRIMARY KEY,
    value VARCHAR(255)
);

-- Insert default settings
INSERT INTO settings (key, value) VALUES 
('email_enabled', 'true'),
('notification_email', ''),
('gmail_user', ''),
('gmail_app_password', '');

-- Create indexes for better performance
CREATE INDEX idx_access_logs_timestamp ON access_logs(timestamp);
CREATE INDEX idx_access_logs_status ON access_logs(status);
CREATE INDEX idx_cards_active ON registered_cards(active);
