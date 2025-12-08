import os
import random
from datetime import datetime
from typing import List, Optional

from fastapi import FastAPI, Depends, HTTPException, status, Request
from pydantic import BaseModel, EmailStr
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session

import redis.asyncio as aioredis

from pylib.models import (
    Base,
    User,
    Competition,
    Team,
    TeamMember,
    CompetitionTeamMember,
    Bracket,
    Match,
    Result,
)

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

SESSION_PREFIX = "session:"

# ============================================
# БД (синхронный SQLAlchemy)
# ============================================

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# создаём таблицы (для прототипа)
Base.metadata.create_all(bind=engine)

# ============================================
# Redis (aioredis)
# ============================================

redis_client: aioredis.Redis = aioredis.from_url(
    REDIS_URL,
    decode_responses=True,
)

app = FastAPI(title="Backend Service")


# ============================================
# Утилиты
# ============================================

def get_db() -> Session:
    db = SessionLocal()
    return db


async def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """
    Достаём session_id из cookie (auth_session) или заголовка X-Session-Id,
    проверяем его в Redis и возвращаем пользователя.
    """
    session_id = request.cookies.get("auth_session") or request.headers.get("X-Session-Id")
    if not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Сессия не найдена",
        )

    key = f"{SESSION_PREFIX}{session_id}"
    data = await redis_client.hgetall(key)
    if not data or "user_id" not in data:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Сессия недействительна или истекла",
        )

    user_id = int(data["user_id"])
    user = db.query(User).get(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Пользователь не найден",
        )

    return user


@app.on_event("shutdown")
async def shutdown_event():
    if redis_client:
        await redis_client.close()


# ============================================
# Pydantic-схемы
# ============================================

# 1) Создание соревнования

class CompetitionCreateRequest(BaseModel):
    title: str
    description: Optional[str] = None
    sport_type: str
    team_limit: Optional[int] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None


class CompetitionResponse(BaseModel):
    id: int
    organizer_id: int
    title: str
    description: Optional[str]
    sport_type: str
    team_limit: Optional[int]
    start_date: Optional[datetime]
    end_date: Optional[datetime]

    class Config:
        orm_mode = True


# 3) Получение пользователя по почте

class UserResponse(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    phone: Optional[str]

    class Config:
        orm_mode = True


# 4) Регистрация команды на соревнование

class TeamMemberInput(BaseModel):
    user_id: int


class TeamRegisterRequest(BaseModel):
    competition_id: int
    team_name: str
    members: List[TeamMemberInput]


class TeamResponse(BaseModel):
    id: int
    name: str
    captain_id: int

    class Config:
        orm_mode = True


# 8) Раунды соревнования

class BracketResponse(BaseModel):
    id: int
    competition_id: int
    round_number: int

    class Config:
        orm_mode = True


# 9) Матчи раунда с результатами

class ResultEmbeddedResponse(BaseModel):
    id: Optional[int]
    match_id: int
    team1_score: Optional[int]
    team2_score: Optional[int]
    winner_id: Optional[int]

    class Config:
        orm_mode = True


class MatchWithResultResponse(BaseModel):
    id: int
    bracket_id: int
    team1_id: int
    team2_id: Optional[int]  # <-- теперь optional
    scheduled_at: Optional[datetime]
    result: Optional[ResultEmbeddedResponse]

    class Config:
        orm_mode = True



# 10) Обновление результатов матча

class MatchResultUpdateRequest(BaseModel):
    team1_score: int
    team2_score: int


# 11) Создание раунда

class RoundCreateRequest(BaseModel):
    round_number: int


class RoundWithMatchesResponse(BaseModel):
    round: BracketResponse
    matches: List[MatchWithResultResponse]


# ============================================
# 1) Создание соревнования
# ============================================

@app.post("/api/competitions", response_model=CompetitionResponse, status_code=status.HTTP_201_CREATED)
async def create_competition(
    payload: CompetitionCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    competition = Competition(
        organizer_id=current_user.id,
        title=payload.title,
        description=payload.description,
        sport_type=payload.sport_type,
        team_limit=payload.team_limit,
        start_date=payload.start_date,
        end_date=payload.end_date,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )

    db.add(competition)
    db.commit()
    db.refresh(competition)

    return competition


# ============================================
# 2) Получение всех доступных соревнований
# ============================================

@app.get("/api/competitions", response_model=List[CompetitionResponse])
async def list_competitions(
    db: Session = Depends(get_db),
):
    competitions = db.query(Competition).all()
    return competitions


# ============================================
# 3) Получение пользователя по почте
# ============================================

@app.get("/api/users/by-email", response_model=UserResponse)
async def get_user_by_email(
    email: EmailStr,
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Пользователь не найден",
        )
    return user


# ============================================
# 4) Регистрация командиром списка участников на соревнование
# ============================================

@app.post("/api/competitions/{competition_id}/teams/register", response_model=TeamResponse)
async def register_team_for_competition(
    competition_id: int,
    payload: TeamRegisterRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Проверяем, что соревнование существует
    competition = db.query(Competition).get(competition_id)
    if not competition:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Соревнование не найдено",
        )

    # Создаём команду
    team = Team(
        name=payload.team_name,
        captain_id=current_user.id,
        created_at=datetime.utcnow(),
    )
    db.add(team)
    db.commit()
    db.refresh(team)

    # Добавляем капитана как участника, если его нет в списке
    member_user_ids = {m.user_id for m in payload.members}
    if current_user.id not in member_user_ids:
        member_user_ids.add(current_user.id)

    for uid in member_user_ids:
        # Убедимся, что пользователь существует
        user = db.query(User).get(uid)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Пользователь с id={uid} не найден",
            )
        tm = TeamMember(
            team_id=team.id,
            user_id=uid,
            confirmed=False,
            created_at=datetime.utcnow(),
        )
        db.add(tm)

    # Привязываем команду к соревнованию
    ctm = CompetitionTeamMember(
        competition_id=competition.id,
        team_id=team.id,
        status="pending",
        created_at=datetime.utcnow(),
    )
    db.add(ctm)

    db.commit()

    return team


# ============================================
# 5) Получение всех команд, в которых пользователь является участником
# ============================================

@app.get("/api/users/me/teams", response_model=List[TeamResponse])
async def get_my_teams(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    teams = (
        db.query(Team)
        .join(TeamMember, Team.id == TeamMember.team_id)
        .filter(TeamMember.user_id == current_user.id)
        .all()
    )
    return teams


# ============================================
# 6) Получение всех соревнований, в которых пользователь является организатором
# ============================================

@app.get("/api/users/me/competitions/organized", response_model=List[CompetitionResponse])
async def get_my_organized_competitions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    competitions = (
        db.query(Competition)
        .filter(Competition.organizer_id == current_user.id)
        .all()
    )
    return competitions


# ============================================
# 7) Получение всех соревнований, где пользователь является участником
# ============================================

@app.get("/api/users/me/competitions/participating", response_model=List[CompetitionResponse])
async def get_my_participating_competitions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    competitions = (
        db.query(Competition)
        .join(CompetitionTeamMember, Competition.id == CompetitionTeamMember.competition_id)
        .join(Team, CompetitionTeamMember.team_id == Team.id)
        .join(TeamMember, Team.id == TeamMember.team_id)
        .filter(TeamMember.user_id == current_user.id)
        .all()
    )
    return competitions


# ============================================
# 8) Получение всех Раундов соревнования
# ============================================

@app.get("/api/competitions/{competition_id}/rounds", response_model=List[BracketResponse])
async def get_competition_rounds(
    competition_id: int,
    db: Session = Depends(get_db),
):
    brackets = (
        db.query(Bracket)
        .filter(Bracket.competition_id == competition_id)
        .order_by(Bracket.round_number)
        .all()
    )
    return brackets


# ============================================
# 9) Получение всех Матчей раунда с результатами
# ============================================

@app.get("/api/rounds/{round_id}/matches", response_model=List[MatchWithResultResponse])
async def get_round_matches(
    round_id: int,
    db: Session = Depends(get_db),
):
    matches = (
        db.query(Match)
        .filter(Match.bracket_id == round_id)
        .all()
    )

    result_list: List[MatchWithResultResponse] = []
    for m in matches:
        result = (
            db.query(Result)
            .filter(Result.match_id == m.id)
            .first()
        )
        if result:
            result_embedded = ResultEmbeddedResponse.model_validate(result, from_attributes=True)
        else:
            result_embedded = None

        result_list.append(
            MatchWithResultResponse(
                id=m.id,
                bracket_id=m.bracket_id,
                team1_id=m.team1_id,
                team2_id=m.team2_id,
                scheduled_at=m.scheduled_at,
                result=result_embedded,
            )
        )

    return result_list


# ============================================
# 10) Обновление (добавление) результатов матча
# ============================================

@app.post("/api/matches/{match_id}/result", response_model=ResultEmbeddedResponse)
async def update_match_result(
    match_id: int,
    payload: MatchResultUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    match = db.query(Match).get(match_id)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Матч не найден",
        )

    # Определяем победителя
    if payload.team1_score > payload.team2_score:
        winner_id = match.team1_id
    elif payload.team2_score > payload.team1_score:
        winner_id = match.team2_id
    else:
        winner_id = None  # Ничья, если допустимо

    result = db.query(Result).filter(Result.match_id == match.id).first()
    if result:
        result.team1_score = payload.team1_score
        result.team2_score = payload.team2_score
        result.winner_id = winner_id
        result.created_at = datetime.utcnow()
    else:
        result = Result(
            match_id=match.id,
            team1_score=payload.team1_score,
            team2_score=payload.team2_score,
            winner_id=winner_id if winner_id is not None else match.team1_id,
            created_at=datetime.utcnow(),
        )
        db.add(result)

    db.commit()
    db.refresh(result)

    return ResultEmbeddedResponse.from_orm(result)


# ============================================
# 11) Создание раунда номер N
# ============================================
def highest_power_of_two_leq(n: int) -> int:
    """Наибольшая степень двойки, не превосходящая n."""
    p = 1
    while p * 2 <= n:
        p *= 2
    return p


@app.post("/api/competitions/{competition_id}/rounds", response_model=RoundWithMatchesResponse)
async def create_round(
    competition_id: int,
    payload: RoundCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Проверяем соревнование
    competition = db.query(Competition).get(competition_id)
    if not competition:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Соревнование не найдено",
        )

    # 1. Определяем участников текущего раунда
    participants_team_ids: list[int] = []

    if payload.round_number > 1:
        # Пытаемся найти предыдущий раунд
        prev_round_number = payload.round_number - 1
        prev_bracket = (
            db.query(Bracket)
            .filter(
                Bracket.competition_id == competition_id,
                Bracket.round_number == prev_round_number,
            )
            .first()
        )

        if prev_bracket:
            # Берём победителей из результатов предыдущего раунда
            prev_results = (
                db.query(Result)
                .join(Match, Match.id == Result.match_id)
                .filter(Match.bracket_id == prev_bracket.id)
                .all()
            )

            if not prev_results:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="У предыдущего раунда отсутствуют результаты, невозможно сформировать следующий раунд",
                )

            participants_team_ids = [r.winner_id for r in prev_results if r.winner_id is not None]

            if len(participants_team_ids) < 2:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Недостаточно победителей предыдущего раунда для создания нового",
                )

    # Если предыдущего раунда нет или номер раунда 1 — берём команды соревнования
    if not participants_team_ids:
        ctm_list = (
            db.query(CompetitionTeamMember)
            .filter(CompetitionTeamMember.competition_id == competition_id)
            .all()
        )
        participants_team_ids = list({ctm.team_id for ctm in ctm_list})

        if len(participants_team_ids) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Недостаточно команд для создания раунда",
            )

    # 2. Вычисляем, кто играет, а кто проходит по bye
    total_teams = len(participants_team_ids)
    random.shuffle(participants_team_ids)

    p = highest_power_of_two_leq(total_teams)
    preliminary_count = max(0, 2 * (total_teams - p))  # сколько команд реально играют в этом раунде

    if preliminary_count == 0:
        # Никого специально "выбивать" не нужно, все играют
        preliminary_team_ids = participants_team_ids[:]
        bye_team_ids: list[int] = []
    else:
        preliminary_team_ids = participants_team_ids[:preliminary_count]
        bye_team_ids = participants_team_ids[preliminary_count:]

    # Чтобы сформировать пары, количество играющих должно быть чётным
    if len(preliminary_team_ids) % 2 == 1:
        # Одну команду забираем в bye
        bye_team_ids.append(preliminary_team_ids.pop())

    # 3. Создаём раунд
    bracket = Bracket(
        competition_id=competition_id,
        round_number=payload.round_number,
        created_at=datetime.utcnow(),
    )
    db.add(bracket)
    db.commit()
    db.refresh(bracket)

    matches_created: list[MatchWithResultResponse] = []

    # 4. Создаём матчи для команд, которые реально играют
    random.shuffle(preliminary_team_ids)
    for i in range(0, len(preliminary_team_ids), 2):
        t1 = preliminary_team_ids[i]
        t2 = preliminary_team_ids[i + 1]
        match = Match(
            bracket_id=bracket.id,
            team1_id=t1,
            team2_id=t2,
            scheduled_at=None,
            created_at=datetime.utcnow(),
        )
        db.add(match)
        db.commit()
        db.refresh(match)

        matches_created.append(
            MatchWithResultResponse(
                id=match.id,
                bracket_id=match.bracket_id,
                team1_id=match.team1_id,
                team2_id=match.team2_id,
                scheduled_at=match.scheduled_at,
                result=None,
            )
        )

    # 5. Обрабатываем команды, которые проходят по bye:
    # создаём для них матчи без соперника и сразу записываем результат
    for team_id in bye_team_ids:
        match = Match(
            bracket_id=bracket.id,
            team1_id=team_id,
            team2_id=None,  # нет соперника
            scheduled_at=None,
            created_at=datetime.utcnow(),
        )
        db.add(match)
        db.commit()
        db.refresh(match)

        # Сразу записываем результат: победитель — эта команда
        result = Result(
            match_id=match.id,
            team1_score=0,
            team2_score=0,
            winner_id=team_id,
            created_at=datetime.utcnow(),
        )
        db.add(result)
        db.commit()
        db.refresh(result)

        matches_created.append(
            MatchWithResultResponse(
                id=match.id,
                bracket_id=match.bracket_id,
                team1_id=match.team1_id,
                team2_id=match.team2_id,
                scheduled_at=match.scheduled_at,
                result=ResultEmbeddedResponse.from_orm(result),
            )
        )

    round_response = BracketResponse.from_orm(bracket)

    return RoundWithMatchesResponse(
        round=round_response,
        matches=matches_created,
    )
