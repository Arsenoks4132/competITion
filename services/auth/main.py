import os
import uuid
from datetime import datetime

from fastapi import FastAPI, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session

from passlib.context import CryptContext
import redis.asyncio as aioredis


from pylib.models import Base, User

# ============================================
# Настройки окружения
# ============================================

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://app_user:app_password@db:5432/app_db",
)

REDIS_URL = os.getenv(
    "REDIS_URL",
    "redis://redis:6379/0",
)

SESSION_TTL_SECONDS = 600  # 10 минут

# ============================================
# Инициализация БД (синхронный SQLAlchemy)
# ============================================

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# создаём таблицы (для прототипа; в продакшене лучше миграции)
Base.metadata.create_all(bind=engine)

# ============================================
# Инициализация Redis (aioredis)
# ============================================

redis_client: aioredis.Redis = aioredis.from_url(
    REDIS_URL,
    decode_responses=True,
)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

app = FastAPI(title="Auth Service")


# ============================================
# Pydantic-схемы
# ============================================

class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str
    password: str
    phone: str | None = None


class RegisterResponse(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    phone: str | None = None
    is_verified: bool


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class LoginResponse(BaseModel):
    session_id: str
    expires_in: int


# ============================================
# Утилиты
# ============================================

def get_db() -> Session:
    db = SessionLocal()
    return db


def hash_password(password: str) -> str:
    # "медленный" хеш — bcrypt через passlib
    return pwd_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return pwd_context.verify(plain_password, password_hash)


async def create_session(user_id: int) -> str:
    """
    Создаёт сессию с UUID, записывает её в Redis и возвращает session_id.
    Сессия живёт SESSION_TTL_SECONDS (10 минут).
    """
    session_id = str(uuid.uuid4())
    key = f"session:{session_id}"

    # В сессию можно положить доп. данные, если понадобится
    await redis_client.hset(key, mapping={"user_id": str(user_id)})
    await redis_client.expire(key, SESSION_TTL_SECONDS)

    return session_id


# Закрытие Redis при остановке сервиса
@app.on_event("shutdown")
async def shutdown_event():
    if redis_client:
        await redis_client.close()


# ============================================
# Роуты
# ============================================

@app.post(
    "/auth/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Пользователь с таким email уже существует",
        )

    user = User(
        email=payload.email,
        full_name=payload.full_name,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        is_verified=False,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return RegisterResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=user.phone,
        is_verified=user.is_verified,
    )


@app.post("/auth/login", response_model=LoginResponse)
async def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный email или пароль",
        )

    # медленный хеш и проверка
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный email или пароль",
        )

    user.last_login_at = datetime.utcnow()
    user.updated_at = datetime.utcnow()
    db.commit()

    session_id = await create_session(user.id)

    # фронтенду удобно:
    # - взять session_id
    # - положить его в cookie (например, auth_session)
    return LoginResponse(
        session_id=session_id,
        expires_in=SESSION_TTL_SECONDS,
    )
