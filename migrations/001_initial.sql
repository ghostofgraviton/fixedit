CREATE TABLE IF NOT EXISTS users (
    roll TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK (role IN ('student', 'admin')),
    name TEXT NOT NULL DEFAULT '',
    banned INTEGER NOT NULL DEFAULT 0 CHECK (banned IN (0, 1)),
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    roll TEXT NOT NULL REFERENCES users(roll) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_sessions_roll ON sessions(roll);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS issues (
    uid INTEGER PRIMARY KEY AUTOINCREMENT,
    author TEXT NOT NULL REFERENCES users(roll),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    block TEXT NOT NULL DEFAULT '',
    floor TEXT NOT NULL DEFAULT '',
    room TEXT NOT NULL DEFAULT '',
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'urgent')),
    accepted_comment_no INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_issues_status_uid ON issues(status, uid DESC);
CREATE INDEX IF NOT EXISTS idx_issues_author ON issues(author);

CREATE TABLE IF NOT EXISTS issue_tags (
    issue_uid INTEGER NOT NULL REFERENCES issues(uid) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (issue_uid, tag)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_issue_tags_tag ON issue_tags(tag);

CREATE TABLE IF NOT EXISTS subscriptions (
    issue_uid INTEGER NOT NULL REFERENCES issues(uid) ON DELETE CASCADE,
    roll TEXT NOT NULL REFERENCES users(roll) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (issue_uid, roll)
) STRICT;

CREATE TABLE IF NOT EXISTS comments (
    issue_uid INTEGER NOT NULL REFERENCES issues(uid) ON DELETE CASCADE,
    comment_no INTEGER NOT NULL,
    roll TEXT NOT NULL REFERENCES users(roll),
    body TEXT NOT NULL,
    is_solution INTEGER NOT NULL DEFAULT 0 CHECK (is_solution IN (0, 1)),
    created_at TEXT NOT NULL,
    PRIMARY KEY (issue_uid, comment_no)
) STRICT;

CREATE TABLE IF NOT EXISTS votes (
    issue_uid INTEGER NOT NULL,
    comment_no INTEGER NOT NULL,
    roll TEXT NOT NULL REFERENCES users(roll) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (issue_uid, comment_no, roll),
    FOREIGN KEY (issue_uid, comment_no) REFERENCES comments(issue_uid, comment_no) ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_roll TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
) STRICT;

CREATE VIRTUAL TABLE IF NOT EXISTS issues_fts USING fts5(
    title,
    body,
    tags_text,
    content='issues',
    content_rowid='uid'
);

CREATE TRIGGER IF NOT EXISTS trg_issues_fts_insert AFTER INSERT ON issues BEGIN
    INSERT INTO issues_fts(rowid, title, body, tags_text)
    VALUES (new.uid, new.title, new.body, '');
END;

CREATE TRIGGER IF NOT EXISTS trg_issues_fts_update AFTER UPDATE ON issues BEGIN
    UPDATE issues_fts
    SET title = new.title, body = new.body
    WHERE rowid = new.uid;
END;

CREATE TRIGGER IF NOT EXISTS trg_issues_fts_delete AFTER DELETE ON issues BEGIN
    DELETE FROM issues_fts WHERE rowid = old.uid;
END;
