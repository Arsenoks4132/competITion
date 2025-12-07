from datetime import datetime

from sqlalchemy import (
    Column,
    BigInteger,
    Integer,
    String,
    Boolean,
    DateTime,
    Text,
    ForeignKey,
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


class User(Base):
    __tablename__ = "User"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    email = Column(String, unique=True, nullable=False, index=True)
    phone = Column(String, nullable=True)
    password_hash = Column(String, nullable=False)
    full_name = Column(String, nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    last_login_at = Column(DateTime, nullable=True)

    # связи для удобства, можно не использовать в auth-сервисе напрямую
    competitions = relationship("Competition", back_populates="organizer")
    teams_captain = relationship("Team", back_populates="captain")
    team_memberships = relationship("TeamMember", back_populates="user")
    competition_judjes = relationship("CompetitionJudjes", back_populates="user")


class Competition(Base):
    __tablename__ = "Competition"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    organizer_id = Column(BigInteger, ForeignKey("User.id"), nullable=False)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    sport_type = Column(String, nullable=False)
    team_limit = Column(Integer, nullable=True)
    start_date = Column(DateTime, nullable=True)
    end_date = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    organizer = relationship("User", back_populates="competitions")
    brackets = relationship("Bracket", back_populates="competition")
    competition_team_members = relationship(
        "CompetitionTeamMember", back_populates="competition"
    )
    competition_judjes = relationship(
        "CompetitionJudjes", back_populates="competition"
    )


class Team(Base):
    __tablename__ = "Team"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    name = Column(String, nullable=False)
    captain_id = Column(BigInteger, ForeignKey("User.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    captain = relationship("User", back_populates="teams_captain")
    members = relationship("TeamMember", back_populates="team")
    competition_team_members = relationship(
        "CompetitionTeamMember", back_populates="team"
    )
    matches_team1 = relationship(
        "Match", foreign_keys="[Match.team1_id]", back_populates="team1"
    )
    matches_team2 = relationship(
        "Match", foreign_keys="[Match.team2_id]", back_populates="team2"
    )
    results_winner = relationship("Result", back_populates="winner")


class TeamMember(Base):
    __tablename__ = "TeamMember"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    team_id = Column(BigInteger, ForeignKey("Team.id"), nullable=False)
    user_id = Column(BigInteger, ForeignKey("User.id"), nullable=False)
    confirmed = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    team = relationship("Team", back_populates="members")
    user = relationship("User", back_populates="team_memberships")


class CompetitionTeamMember(Base):
    __tablename__ = "CompetitionTeamMember"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    competition_id = Column(BigInteger, ForeignKey("Competition.id"), nullable=False)
    team_id = Column(BigInteger, ForeignKey("Team.id"), nullable=False)
    status = Column(String, nullable=False, default="pending")
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    competition = relationship("Competition", back_populates="competition_team_members")
    team = relationship("Team", back_populates="competition_team_members")


class CompetitionJudjes(Base):
    __tablename__ = "CompetitionJudjes"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    competition_id = Column(BigInteger, ForeignKey("Competition.id"), nullable=False)
    user_id = Column(BigInteger, ForeignKey("User.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    competition = relationship("Competition", back_populates="competition_judjes")
    user = relationship("User", back_populates="competition_judjes")


class Bracket(Base):
    __tablename__ = "Bracket"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    competition_id = Column(BigInteger, ForeignKey("Competition.id"), nullable=False)
    round_number = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    competition = relationship("Competition", back_populates="brackets")
    matches = relationship("Match", back_populates="bracket")


class Match(Base):
    __tablename__ = "Match"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    bracket_id = Column(BigInteger, ForeignKey("Bracket.id"), nullable=False)
    team1_id = Column(BigInteger, ForeignKey("Team.id"), nullable=False)
    team2_id = Column(BigInteger, ForeignKey("Team.id"), nullable=True)  # <-- стало nullable
    scheduled_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    bracket = relationship("Bracket", back_populates="matches")
    team1 = relationship("Team", foreign_keys=[team1_id], back_populates="matches_team1")
    team2 = relationship("Team", foreign_keys=[team2_id], back_populates="matches_team2")
    result = relationship("Result", back_populates="match", uselist=False)



class Result(Base):
    __tablename__ = "Result"

    id = Column(BigInteger, primary_key=True, index=True, autoincrement=True)
    match_id = Column(BigInteger, ForeignKey("Match.id"), nullable=False)
    team1_score = Column(Integer, nullable=False)
    team2_score = Column(Integer, nullable=False)
    winner_id = Column(BigInteger, ForeignKey("Team.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    match = relationship("Match", back_populates="result")
    winner = relationship("Team", back_populates="results_winner")
