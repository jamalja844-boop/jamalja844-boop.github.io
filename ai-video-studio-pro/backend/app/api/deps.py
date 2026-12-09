from __future__ import annotations

from collections.abc import Callable

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app import services
from app.core.security import TOKEN_PREFIX, decode_access_token
from app.db import get_db
from app.models import Role, User


def current_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Niet ingelogd", headers={"WWW-Authenticate": "Bearer"})
    token = authorization[7:].strip()
    if token.startswith(TOKEN_PREFIX):
        user = services.user_from_api_token(db, token)
    else:
        try:
            payload = decode_access_token(token)
        except jwt.PyJWTError:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessie verlopen of ongeldig") from None
        user = db.get(User, payload.get("sub"))
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account niet actief")
    return user


def require_role(*roles: Role) -> Callable[[User], User]:
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Onvoldoende rechten")
        return user

    return dep


admin_only = require_role(Role.admin)
editor_or_admin = require_role(Role.admin, Role.editor)
