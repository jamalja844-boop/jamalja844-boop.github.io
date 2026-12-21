# AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
"""Veilige documentopslag: versleuteld op schijf, metadata in de database, controle op type en grootte."""
import mimetypes

from fastapi import HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from .crypto import delete_bytes, load_bytes, sha256, store_bytes
from .models import StoredFile

ALLOWED = {"image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf", "text/csv",
           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
MAX_BYTES = 20 * 1024 * 1024


def sniff(data: bytes, declared: str | None, filename: str) -> str:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"%PDF":
        return "application/pdf"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1"):
        return "image/heic"
    if data[:2] == b"PK" and filename.lower().endswith(".xlsx"):
        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    guess = declared or mimetypes.guess_type(filename)[0] or "application/octet-stream"
    if guess == "text/csv":
        return guess
    return "application/octet-stream"


def save_bytes(db: Session, data: bytes, filename: str, owner_type: str, owner_id: int, category: str,
               actor: str, declared: str | None = None, note: str = "", commit: bool = True) -> StoredFile:
    if not data:
        raise HTTPException(400, "Leeg bestand")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Bestand is groter dan 20 MB")
    mime = sniff(data, declared, filename)
    if mime not in ALLOWED:
        raise HTTPException(415, "Alleen foto's (JPG/PNG/WEBP/HEIC), PDF, CSV of XLSX zijn toegestaan")
    f = StoredFile(owner_type=owner_type, owner_id=owner_id, category=category, filename=filename[:255] or "bestand",
                   mime=mime, size=len(data), sha256=sha256(data), path=store_bytes(data), note=note, created_by=actor)
    db.add(f)
    if commit:
        db.commit()
    else:
        db.flush()
    return f


async def save_upload(db: Session, up: UploadFile, owner_type: str, owner_id: int, category: str, actor: str,
                      note: str = "") -> StoredFile:
    data = await up.read()
    return save_bytes(db, data, up.filename or "bestand", owner_type, owner_id, category, actor, up.content_type, note)


def file_response(f: StoredFile, inline: bool = True) -> Response:
    disp = "inline" if inline else "attachment"
    return Response(load_bytes(f.path), media_type=f.mime,
                    headers={"Content-Disposition": f'{disp}; filename="{f.filename}"', "Cache-Control": "private, no-store"})


def remove_file(db: Session, f: StoredFile, commit: bool = True):
    delete_bytes(f.path)
    db.delete(f)
    if commit:
        db.commit()
