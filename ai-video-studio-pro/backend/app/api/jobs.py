from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import services
from app.api.deps import current_user
from app.db import get_db
from app.models import Job, Project, Role, User

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def _job(db: Session, user: User, job_id: str) -> Job:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Taak niet gevonden")
    if user.role != Role.admin and job.user_id != user.id:
        if not job.project_id or db.get(Project, job.project_id).owner_id != user.id:
            raise HTTPException(404, "Taak niet gevonden")
    return job


@router.get("")
def list_jobs(status: str | None = None, project_id: str | None = None, limit: int = 100,
              user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(Job).order_by(Job.created_at.desc()).limit(min(limit, 500))
    if user.role != Role.admin:
        q = q.outerjoin(Project, Project.id == Job.project_id).where(
            (Project.owner_id == user.id) | (Job.user_id == user.id))
    if status:
        q = q.where(Job.status == status)
    if project_id:
        q = q.where(Job.project_id == project_id)
    return [services.job_dict(j) for j in db.scalars(q)]


@router.get("/{job_id}")
def get_job(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return services.job_live(db, _job(db, user, job_id))


@router.get("/{job_id}/logs")
def logs(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    _job(db, user, job_id)
    return [{"ts": entry.ts, "level": entry.level, "message": entry.message} for entry in services.job_logs(db, job_id, 500)]


@router.post("/{job_id}/cancel")
def cancel(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return services.job_dict(services.cancel_job(db, _job(db, user, job_id)))


@router.post("/{job_id}/resume")
def resume(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return services.job_dict(services.resume_job(db, _job(db, user, job_id)))
