CREATE TABLE IF NOT EXISTS faqs (
  id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '',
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
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  provider TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'resolved')),
  priority TEXT NOT NULL DEFAULT 'normal',
  category TEXT,
  assigned_agent_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS tickets_status_created_idx ON tickets(status, created_at);

INSERT OR IGNORE INTO faqs (id, question, answer, keywords) VALUES
  ('shipping', 'How long does shipping take?', 'Standard delivery usually takes 3-5 business days. Express delivery usually takes 1-2 business days.', 'shipping,delivery,tracking,order,arrive'),
  ('returns', 'What is your return policy?', 'You can request a return within 30 days of delivery. The item should be unused and in its original packaging.', 'return,refund,exchange,money,unused'),
  ('payment', 'What payment methods do you accept?', 'We accept major credit cards, debit cards, UPI, and approved digital wallets.', 'payment,card,credit,debit,upi,wallet'),
  ('account', 'How do I reset my password?', 'Open the sign-in page, choose Forgot Password, enter your email, and follow the reset link sent to you.', 'password,login,account,sign in,reset');
