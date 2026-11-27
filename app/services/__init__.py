"""Service layer: business rules on top of an open sqlite connection.

Conventions
- Functions take an open connection as their first argument. Routers open it with
  ``get_db(write=True)`` for mutations (one atomic transaction, audit rows included)
  and ``get_db()`` for reads.
- Identity always comes from ``CurrentUser`` (the session), never from client input.
- Failures raise ``fastapi.HTTPException``; successes return plain dicts that match
  the response models in ``app.schemas``.
"""
