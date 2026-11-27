-- 002: fix full-text search.
-- 001 declared issues_fts as an external-content table over `issues`, but
-- `tags_text` is not a column of `issues`, and its UPDATE/DELETE triggers used
-- plain UPDATE/DELETE (which corrupts an external-content index).
-- Fix: make issues_fts a normal FTS5 table that stores its own copy of the text,
-- keep it in sync with triggers (including tags), and backfill existing rows.

DROP TRIGGER IF EXISTS trg_issues_fts_insert;
DROP TRIGGER IF EXISTS trg_issues_fts_update;
DROP TRIGGER IF EXISTS trg_issues_fts_delete;
DROP TABLE IF EXISTS issues_fts;

CREATE VIRTUAL TABLE issues_fts USING fts5(
    title,
    body,
    tags_text,
    tokenize = 'porter unicode61'
);

INSERT INTO issues_fts (rowid, title, body, tags_text)
SELECT i.uid, i.title, i.body,
       COALESCE((SELECT group_concat(t.tag, ' ') FROM issue_tags t WHERE t.issue_uid = i.uid), '')
FROM issues i;

CREATE TRIGGER trg_issues_fts_insert AFTER INSERT ON issues BEGIN
    INSERT INTO issues_fts (rowid, title, body, tags_text)
    VALUES (new.uid, new.title, new.body, '');
END;

CREATE TRIGGER trg_issues_fts_update AFTER UPDATE OF title, body ON issues BEGIN
    UPDATE issues_fts SET title = new.title, body = new.body WHERE rowid = new.uid;
END;

CREATE TRIGGER trg_issues_fts_delete AFTER DELETE ON issues BEGIN
    DELETE FROM issues_fts WHERE rowid = old.uid;
END;

CREATE TRIGGER trg_issue_tags_fts_insert AFTER INSERT ON issue_tags BEGIN
    UPDATE issues_fts
    SET tags_text = (SELECT COALESCE(group_concat(tag, ' '), '') FROM issue_tags WHERE issue_uid = new.issue_uid)
    WHERE rowid = new.issue_uid;
END;

CREATE TRIGGER trg_issue_tags_fts_delete AFTER DELETE ON issue_tags BEGIN
    UPDATE issues_fts
    SET tags_text = (SELECT COALESCE(group_concat(tag, ' '), '') FROM issue_tags WHERE issue_uid = old.issue_uid)
    WHERE rowid = old.issue_uid;
END;
