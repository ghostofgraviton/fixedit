"""Create (or reset) an admin account. Run from the repo root:

    uv run python -m scripts.create_admin --roll warden --name "Hostel Warden"
    uv run python -m scripts.create_admin --roll warden --reset      # set a new password

The password is prompted for (not echoed) unless --password is given.
"""
import argparse
import getpass
import sys

from app.auth import hash_password
from app.db import get_db, init_db
from app.services._common import now_iso


def main() -> int:
    p = argparse.ArgumentParser(description="Create or reset an admin user.")
    p.add_argument("--roll", required=True, help="login id for the admin")
    p.add_argument("--name", default="", help="display name")
    p.add_argument("--password", help="omit to be prompted")
    p.add_argument("--reset", action="store_true", help="reset password if the user already exists")
    args = p.parse_args()

    password = args.password or getpass.getpass("Password: ")
    if len(password) < 8:
        print("Password must be at least 8 characters.", file=sys.stderr)
        return 1
    if not args.password and getpass.getpass("Confirm:  ") != password:
        print("Passwords do not match.", file=sys.stderr)
        return 1

    init_db()
    salt, pw_hash = hash_password(password)
    roll = args.roll.strip()
    with get_db(write=True) as conn:
        row = conn.execute("SELECT role FROM users WHERE roll = ?", (roll,)).fetchone()
        if row is None:
            conn.execute(
                """
                INSERT INTO users (roll, role, name, banned, salt, password_hash, created_at)
                VALUES (?, 'admin', ?, 0, ?, ?, ?)
                """,
                (roll, args.name.strip(), salt, pw_hash, now_iso()),
            )
            print(f"Created admin '{roll}'.")
        elif args.reset:
            conn.execute(
                "UPDATE users SET salt = ?, password_hash = ? WHERE roll = ?", (salt, pw_hash, roll)
            )
            conn.execute("DELETE FROM sessions WHERE roll = ?", (roll,))
            print(f"Password reset for '{roll}'.")
        else:
            print(f"'{roll}' already exists. Use --reset to change the password.", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
