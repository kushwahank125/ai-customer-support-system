import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import bcrypt from "bcryptjs";

const db = new DatabaseSync(process.env.DATABASE_PATH || path.resolve("data/support.db"));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('agent', 'admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS faqs (
    id TEXT PRIMARY KEY,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    keywords TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    provider TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    conversation_id TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'resolved')),
    priority TEXT NOT NULL DEFAULT 'normal',
    category TEXT,
    assigned_agent_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE SET NULL,
    FOREIGN KEY(assigned_agent_id) REFERENCES users(id) ON DELETE SET NULL
  );
`);

const seedFaqs = [
  ["shipping", "How long does shipping take?", "Standard delivery usually takes 3-5 business days. Express delivery usually takes 1-2 business days.", "shipping,delivery,tracking,order,arrive"],
  ["returns", "What is your return policy?", "You can request a return within 30 days of delivery. The item should be unused and in its original packaging.", "return,refund,exchange,money,unused"],
  ["payment", "What payment methods do you accept?", "We accept major credit cards, debit cards, UPI, and approved digital wallets.", "payment,card,credit,debit,upi,wallet"],
  ["account", "How do I reset my password?", "Open the sign-in page, choose Forgot Password, enter your email, and follow the reset link sent to you.", "password,login,account,sign in,reset"]
];

const insertFaq = db.prepare("INSERT OR IGNORE INTO faqs (id, question, answer, keywords) VALUES (?, ?, ?, ?)");
for (const faq of seedFaqs) insertFaq.run(...faq);

const adminEmail = (process.env.ADMIN_EMAIL || "admin@example.com").toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe123!";
const existingAdmin = db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail);
if (!existingAdmin) {
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')")
    .run("Administrator", adminEmail, bcrypt.hashSync(adminPassword, 12));
}

export default db;
