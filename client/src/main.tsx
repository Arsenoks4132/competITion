import React, { useEffect, useState, FormEvent } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

type View =
  | "login"
  | "register"
  | "competitions"
  | "myCompetitions"
  | "myTeams"
  | "competitionDetails"
  | "createCompetition";

type Competition = {
  id: number;
  organizer_id: number;
  title: string;
  description: string | null;
  sport_type: string;
  team_limit: number | null;
  start_date: string | null;
  end_date: string | null;
};

type Team = {
  id: number;
  name: string;
  captain_id: number;
};

type User = {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
};

type Round = {
  id: number;
  competition_id: number;
  round_number: number;
};

type Result = {
  id: number;
  match_id: number;
  team1_score: number | null;
  team2_score: number | null;
  winner_id: number | null;
};

type MatchWithResult = {
  id: number;
  bracket_id: number;
  team1_id: number;
  team2_id: number | null;
  scheduled_at: string | null;
  result: Result | null;
};

const API_BASE = ""; // Traefik разрулит /auth и /api

function App() {
  const [view, setView] = useState<View>("login");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [myCompetitions, setMyCompetitions] = useState<Competition[]>([]);
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [selectedCompetition, setSelectedCompetition] =
    useState<Competition | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [selectedRound, setSelectedRound] = useState<Round | null>(null);
  const [matches, setMatches] = useState<MatchWithResult[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apiFetch = async (path: string, options: RequestInit = {}) => {
    const resp = await fetch(API_BASE + path, {
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    });

    if (resp.status === 401) {
      setIsAuthenticated(false);
      setView("login");
      throw new Error("Unauthorized");
    }

    return resp;
  };

  useEffect(() => {
    const tryAuth = async () => {
      try {
        const resp = await apiFetch("/api/users/me/teams");
        if (!resp.ok) return;
        const data: Team[] = await resp.json();
        setMyTeams(data);
        setIsAuthenticated(true);
        setView("competitions");
      } catch {
        setIsAuthenticated(false);
        setView("login");
      }
    };
    tryAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const email = (form.elements.namedItem("email") as HTMLInputElement).value;
    const password = (form.elements.namedItem(
      "password"
    ) as HTMLInputElement).value;

    try {
      setLoading(true);
      const resp = await fetch(API_BASE + "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });

      if (!resp.ok) {
        throw new Error("Ошибка авторизации");
      }

      const data: { session_id: string; expires_in: number } = await resp.json();

      document.cookie = `auth_session=${data.session_id}; max-age=${data.expires_in}; path=/`;

      setIsAuthenticated(true);
      setView("competitions");
    } catch (err: any) {
      setError(err.message || "Ошибка авторизации");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const email = (form.elements.namedItem("email") as HTMLInputElement).value;
    const full_name = (form.elements.namedItem(
      "full_name"
    ) as HTMLInputElement).value;
    const phone = (form.elements.namedItem("phone") as HTMLInputElement).value;
    const password = (form.elements.namedItem(
      "password"
    ) as HTMLInputElement).value;

    try {
      setLoading(true);
      const resp = await fetch(API_BASE + "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, full_name, phone, password }),
      });

      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(text || "Ошибка регистрации");
      }

      setView("login");
    } catch (err: any) {
      setError(err.message || "Ошибка регистрации");
    } finally {
      setLoading(false);
    }
  };

  const loadCompetitions = async () => {
    try {
      setLoading(true);
      const resp = await apiFetch("/api/competitions");
      if (!resp.ok) throw new Error("Ошибка загрузки соревнований");
      const data: Competition[] = await resp.json();
      setCompetitions(data);
    } catch (err: any) {
      setError(err.message || "Ошибка загрузки соревнований");
    } finally {
      setLoading(false);
    }
  };

  const loadMyCompetitions = async () => {
    try {
      setLoading(true);
      const resp = await apiFetch("/api/users/me/competitions/participating");
      if (!resp.ok) throw new Error("Ошибка загрузки моих соревнований");
      const data: Competition[] = await resp.json();
      setMyCompetitions(data);
    } catch (err: any) {
      setError(err.message || "Ошибка загрузки моих соревнований");
    } finally {
      setLoading(false);
    }
  };

  const loadMyTeams = async () => {
    try {
      setLoading(true);
      const resp = await apiFetch("/api/users/me/teams");
      if (!resp.ok) throw new Error("Ошибка загрузки команд");
      const data: Team[] = await resp.json();
      setMyTeams(data);
    } catch (err: any) {
      setError(err.message || "Ошибка загрузки команд");
    } finally {
      setLoading(false);
    }
  };

  const loadRounds = async (competitionId: number) => {
    try {
      setLoading(true);
      const resp = await apiFetch(
        `/api/competitions/${competitionId}/rounds`
      );
      if (!resp.ok) throw new Error("Ошибка загрузки раундов");
      const data: Round[] = await resp.json();
      setRounds(data);

      if (data.length > 0) {
        const last = data[data.length - 1];
        setSelectedRound(last);
        await loadMatches(last.id);
      } else {
        setSelectedRound(null);
        setMatches([]);
      }
    } catch (err: any) {
      setError(err.message || "Ошибка загрузки раундов");
    } finally {
      setLoading(false);
    }
  };

  const loadMatches = async (roundId: number) => {
    try {
      setLoading(true);
      const resp = await apiFetch(`/api/rounds/${roundId}/matches`);
      if (!resp.ok) throw new Error("Ошибка загрузки матчей раунда");
      const data: MatchWithResult[] = await resp.json();
      setMatches(data);
    } catch (err: any) {
      setError(err.message || "Ошибка загрузки матчей");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNextRound = async () => {
    if (!selectedCompetition) return;
    setError(null);
    const nextNumber = rounds.length + 1;
    try {
      setLoading(true);
      const resp = await apiFetch(
        `/api/competitions/${selectedCompetition.id}/rounds`,
        {
          method: "POST",
          body: JSON.stringify({ round_number: nextNumber }),
        }
      );
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(
          text || "Ошибка создания следующего раунда (проверьте результаты)"
        );
      }
      // После создания раунда перезагружаем список раундов и матчи последнего
      await loadRounds(selectedCompetition.id);
    } catch (err: any) {
      setError(err.message || "Ошибка создания следующего раунда");
    } finally {
      setLoading(false);
    }
  };

  const renderLogin = () => (
    <div className="card">
      <div className="card-header">
        <h2>Вход</h2>
        <small>Авторизация</small>
      </div>
      {error && <p className="text-error">{error}</p>}
      <form className="form" onSubmit={handleLogin}>
        <div className="form-row">
          <label>Email</label>
          <input className="input" name="email" type="email" required />
        </div>
        <div className="form-row">
          <label>Пароль</label>
          <input className="input" name="password" type="password" required />
        </div>
        <button className="btn btn-primary" type="submit" disabled={loading}>
          Войти
        </button>
      </form>
      <p className="text-muted">
        Нет аккаунта?{" "}
        <button
          className="btn btn-secondary btn-small"
          type="button"
          onClick={() => setView("register")}
        >
          Зарегистрироваться
        </button>
      </p>
    </div>
  );

  const renderRegister = () => (
    <div className="card">
      <div className="card-header">
        <h2>Регистрация</h2>
        <small>Создание аккаунта</small>
      </div>
      {error && <p className="text-error">{error}</p>}
      <form className="form" onSubmit={handleRegister}>
        <div className="form-row">
          <label>ФИО</label>
          <input className="input" name="full_name" required />
        </div>
        <div className="form-row">
          <label>Email</label>
          <input className="input" name="email" type="email" required />
        </div>
        <div className="form-row">
          <label>Телефон</label>
          <input className="input" name="phone" />
        </div>
        <div className="form-row">
          <label>Пароль</label>
          <input className="input" name="password" type="password" required />
        </div>
        <button className="btn btn-primary" type="submit" disabled={loading}>
          Зарегистрироваться
        </button>
      </form>
      <p className="text-muted">
        Уже есть аккаунт?{" "}
        <button
          className="btn btn-secondary btn-small"
          type="button"
          onClick={() => setView("login")}
        >
          Войти
        </button>
      </p>
    </div>
  );

  const handleOpenCompetition = async (c: Competition) => {
    setSelectedCompetition(c);
    setView("competitionDetails");
    await loadRounds(c.id);
  };

  const renderCompetitions = () => (
    <div className="card">
      <div className="card-header">
        <h2>Соревнования</h2>
        <small>Все доступные</small>
      </div>
      <p className="card-subtitle">
        Здесь отображаются все опубликованные соревнования, доступные для
        регистрации.
      </p>
      <button className="btn btn-secondary btn-small" onClick={loadCompetitions}>
        Обновить список
      </button>
      {loading && <p className="text-muted">Загрузка...</p>}
      {error && <p className="text-error">{error}</p>}
      <ul className="list">
        {competitions.map((c) => (
          <li
            key={c.id}
            className="list-item"
            onClick={() => void handleOpenCompetition(c)}
          >
            <div className="list-item-title">{c.title}</div>
            <div className="list-item-meta">
              <span className="badge">{c.sport_type}</span>
              {c.start_date && (
                <span>Начало: {new Date(c.start_date).toLocaleDateString()}</span>
              )}
              {c.end_date && (
                <span>
                  Окончание: {new Date(c.end_date).toLocaleDateString()}
                </span>
              )}
            </div>
            {c.description && (
              <div className="text-muted">{c.description.substring(0, 120)}</div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  const renderMyCompetitions = () => (
    <div className="card">
      <div className="card-header">
        <h2>Мои соревнования</h2>
        <small>Как участник</small>
      </div>
      <p className="card-subtitle">
        Список соревнований, в которых вы участвуете в составе одной из команд.
      </p>
      <button
        className="btn btn-secondary btn-small"
        onClick={loadMyCompetitions}
      >
        Обновить
      </button>
      {loading && <p className="text-muted">Загрузка...</p>}
      {error && <p className="text-error">{error}</p>}
      <ul className="list">
        {myCompetitions.map((c) => (
          <li key={c.id} className="list-item">
            <div className="list-item-title">{c.title}</div>
            <div className="list-item-meta">
              <span className="badge">{c.sport_type}</span>
              {c.start_date && (
                <span>Старт: {new Date(c.start_date).toLocaleDateString()}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  const renderMyTeams = () => (
    <div className="card">
      <div className="card-header">
        <h2>Мои команды</h2>
        <small>Участие</small>
      </div>
      <button className="btn btn-secondary btn-small" onClick={loadMyTeams}>
        Обновить
      </button>
      {loading && <p className="text-muted">Загрузка...</p>}
      {error && <p className="text-error">{error}</p>}
      <ul className="list">
        {myTeams.map((t) => (
          <li key={t.id} className="list-item">
            <div className="list-item-title">{t.name}</div>
            <div className="list-item-meta">
              <span>ID команды: {t.id}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  const handleRegisterTeamOnCompetition = async (
    e: FormEvent<HTMLFormElement>,
    competitionId: number
  ) => {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const team_name = (form.elements.namedItem("team_name") as HTMLInputElement)
      .value;
    const participants_raw = (
      form.elements.namedItem("participants") as HTMLTextAreaElement
    ).value;

    const emails = participants_raw
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

    try {
      setLoading(true);

      const memberIds: number[] = [];
      for (const email of emails) {
        try {
          const resp = await apiFetch(
            "/api/users/by-email?email=" + encodeURIComponent(email)
          );
          if (!resp.ok) throw new Error();
          const u: User = await resp.json();
          memberIds.push(u.id);
        } catch {
          console.warn("Не удалось найти пользователя", email);
        }
      }

      const resp = await apiFetch(
        `/api/competitions/${competitionId}/teams/register`,
        {
          method: "POST",
          body: JSON.stringify({
            competition_id: competitionId,
            team_name,
            members: memberIds.map((id) => ({ user_id: id })),
          }),
        }
      );

      if (!resp.ok) {
        throw new Error("Ошибка регистрации команды");
      }

      alert("Команда успешно зарегистрирована");
      form.reset();
    } catch (err: any) {
      setError(err.message || "Ошибка регистрации команды");
    } finally {
      setLoading(false);
    }
  };

  const renderMatchesSection = () => {
    if (!selectedCompetition) return null;

    return (
      <div style={{ marginTop: 16 }}>
        <h3>Раунды и матчи</h3>
        <div className="form-row" style={{ marginBottom: 8 }}>
          <button
            className="btn btn-secondary btn-small"
            type="button"
            onClick={() => void loadRounds(selectedCompetition.id)}
          >
            Обновить раунды
          </button>

          <button
            className="btn btn-primary btn-small"
            type="button"
            style={{ marginLeft: 8 }}
            onClick={() => void handleCreateNextRound()}
          >
            Создать следующий раунд
          </button>
        </div>

        {rounds.length === 0 && (
          <p className="text-muted">
            Пока нет ни одного раунда. Нажмите «Создать следующий раунд», чтобы
            сформировать первый.
          </p>
        )}

        {rounds.length > 0 && (
          <>
            <p className="text-muted">Доступные раунды:</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {rounds.map((r) => (
                <button
                  key={r.id}
                  className={`btn btn-small ${
                    selectedRound && selectedRound.id === r.id
                      ? "btn-primary"
                      : "btn-secondary"
                  }`}
                  type="button"
                  onClick={() => {
                    setSelectedRound(r);
                    void loadMatches(r.id);
                  }}
                >
                  Раунд {r.round_number}
                </button>
              ))}
            </div>
          </>
        )}

        {selectedRound && (
          <div style={{ marginTop: 10 }}>
            <h4>Матчи раунда {selectedRound.round_number}</h4>
            {matches.length === 0 && (
              <p className="text-muted">Для этого раунда ещё нет матчей.</p>
            )}
            <ul className="list">
              {matches.map((m) => (
                <li key={m.id} className="list-item">
                  <div className="list-item-title">
                    Команда {m.team1_id}{" "}
                    {m.team2_id ? `vs команда ${m.team2_id}` : "(бай-проход)"}
                  </div>
                  <div className="list-item-meta">
                    {m.result ? (
                      <>
                        <span>
                          Счёт: {m.result.team1_score} :{" "}
                          {m.result.team2_score}
                        </span>
                        {m.result.winner_id && (
                          <span className="badge">
                            Победитель: команда {m.result.winner_id}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted">
                        Результат ещё не внесён
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  const renderCompetitionDetails = () => {
    if (!selectedCompetition) {
      return (
        <div className="card">
          <div className="card-header">
            <h2>Соревнование не выбрано</h2>
          </div>
          <button
            className="btn btn-secondary"
            onClick={() => setView("competitions")}
          >
            Вернуться к списку
          </button>
        </div>
      );
    }

    return (
      <div className="card">
        <div className="card-header">
          <h2>{selectedCompetition.title}</h2>
          <small>Детали соревнования</small>
        </div>
        <div className="card-subtitle">
          Вид спорта: <b>{selectedCompetition.sport_type}</b>
        </div>
        {selectedCompetition.description && (
          <p className="text-muted">{selectedCompetition.description}</p>
        )}

        <h3>Регистрация команды</h3>
        {error && <p className="text-error">{error}</p>}
        <form
          className="form"
          onSubmit={(e) =>
            handleRegisterTeamOnCompetition(e, selectedCompetition.id)
          }
        >
          <div className="form-row">
            <label>Название команды</label>
            <input className="input" name="team_name" required />
          </div>
          <div className="form-row">
            <label>
              Email участников (до 20), через запятую или с новой строки
            </label>
            <textarea
              className="textarea"
              name="participants"
              rows={5}
              placeholder="user1@user.com&#10;user2@user.com"
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            Зарегистрировать команду
          </button>
        </form>

        {renderMatchesSection()}

        <button
          className="btn btn-secondary btn-small"
          style={{ marginTop: 12 }}
          onClick={() => setView("competitions")}
        >
          Вернуться к списку соревнований
        </button>
      </div>
    );
  };

  const handleCreateCompetition = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const title = (form.elements.namedItem("title") as HTMLInputElement).value;
    const description = (form.elements.namedItem(
      "description"
    ) as HTMLTextAreaElement).value;
    const sport_type = (form.elements.namedItem(
      "sport_type"
    ) as HTMLInputElement).value;
    const team_limit_value = (form.elements.namedItem(
      "team_limit"
    ) as HTMLInputElement).value;
    const start_date = (form.elements.namedItem(
      "start_date"
    ) as HTMLInputElement).value;
    const end_date = (form.elements.namedItem(
      "end_date"
    ) as HTMLInputElement).value;
    const judges_raw = (
      form.elements.namedItem("judges") as HTMLTextAreaElement
    ).value;

    const team_limit = team_limit_value ? parseInt(team_limit_value, 10) : null;
    const judges_emails = judges_raw
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    try {
      setLoading(true);
      const resp = await apiFetch("/api/competitions", {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          sport_type,
          team_limit,
          start_date: start_date || null,
          end_date: end_date || null,
        }),
      });

      if (!resp.ok) {
        throw new Error("Ошибка создания соревнования");
      }

      const comp: Competition = await resp.json();
      console.log("Создано соревнование", comp.id, "Желаемые судьи:", judges_emails);

      alert("Соревнование создано");
      form.reset();
      setView("competitions");
    } catch (err: any) {
      setError(err.message || "Ошибка создания соревнования");
    } finally {
      setLoading(false);
    }
  };

  const renderCreateCompetition = () => (
    <div className="card">
      <div className="card-header">
        <h2>Создание соревнования</h2>
        <small>Организатор</small>
      </div>
      {error && <p className="text-error">{error}</p>}
      <form className="form" onSubmit={handleCreateCompetition}>
        <div className="form-row">
          <label>Название</label>
          <input className="input" name="title" required />
        </div>
        <div className="form-row">
          <label>Описание</label>
          <textarea className="textarea" name="description" rows={3} />
        </div>
        <div className="form-row">
          <label>Вид спорта</label>
          <input className="input" name="sport_type" required />
        </div>
        <div className="form-row">
          <label>Лимит команд</label>
          <input className="input" name="team_limit" type="number" min={1} />
        </div>
        <div className="form-row">
          <label>Дата начала</label>
          <input className="input" name="start_date" type="date" />
        </div>
        <div className="form-row">
          <label>Дата окончания</label>
          <input className="input" name="end_date" type="date" />
        </div>
        <div className="form-row">
          <label>Email судей (до 10), через запятую или с новой строки</label>
          <textarea
            className="textarea"
            name="judges"
            rows={4}
            placeholder="judge1@example.com&#10;judge2@example.com"
          />
        </div>
        <button className="btn btn-primary" type="submit" disabled={loading}>
          Создать соревнование
        </button>
      </form>
    </div>
  );

  const renderNav = () => {
    if (!isAuthenticated) return null;
    return (
      <nav className="app-nav">
        <button
          className={`nav-btn ${view === "competitions" ? "active" : ""}`}
          onClick={() => setView("competitions")}
        >
          Соревнования
        </button>
        <button
          className={`nav-btn ${
            view === "myCompetitions" ? "active" : ""
          }`}
          onClick={() => setView("myCompetitions")}
        >
          Мои соревнования
        </button>
        <button
          className={`nav-btn ${view === "myTeams" ? "active" : ""}`}
          onClick={() => setView("myTeams")}
        >
          Мои команды
        </button>
        <button
          className={`nav-btn ${
            view === "createCompetition" ? "active" : ""
          }`}
          onClick={() => setView("createCompetition")}
        >
          Создать соревнование
        </button>
        <button
          className="nav-btn"
          onClick={() => {
            document.cookie =
              "auth_session=; Max-Age=0; path=/; SameSite=Lax; Secure";
            setIsAuthenticated(false);
            setView("login");
          }}
        >
          Выход
        </button>
      </nav>
    );
  };

  const renderCurrentView = () => {
    if (!isAuthenticated && view !== "register") {
      return <>{renderLogin()}</>;
    }

    switch (view) {
      case "login":
        return renderLogin();
      case "register":
        return renderRegister();
      case "competitions":
        return renderCompetitions();
      case "myCompetitions":
        return renderMyCompetitions();
      case "myTeams":
        return renderMyTeams();
      case "competitionDetails":
        return renderCompetitionDetails();
      case "createCompetition":
        return renderCreateCompetition();
      default:
        return renderLogin();
    }
  };

  return (
    <div className="app-shell">
      <div className="app-root fade-in">
        <header className="app-header">
          <div className="app-title">
            <h1>Система спортивных соревнований</h1>
            <span>организация турниров и управление командами</span>
          </div>
          {renderNav()}
        </header>
        <main className="app-body">
          <div>{renderCurrentView()}</div>
          <div>
            {!isAuthenticated ? (
              view === "register" ? (
                renderLogin()
              ) : (
                renderRegister()
              )
            ) : (
              <div className="card">
                <div className="card-header">
                  <h2>Подсказки</h2>
                  <small>Как пользоваться</small>
                </div>
                <p className="text-muted">
                  • На вкладке «Соревнования» вы можете просматривать все
                  доступные турниры и регистрировать команды.
                </p>
                <p className="text-muted">
                  • На вкладке «Мои соревнования» — список турниров, где вы
                  участвуете.
                </p>
                <p className="text-muted">
                  • «Мои команды» показывает команды, в которых вы числитесь
                  участником.
                </p>
                <p className="text-muted">
                  • Организаторы могут создавать новые соревнования и
                  формировать турнирные раунды с помощью кнопки
                  «Создать следующий раунд».
                </p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

const container = document.getElementById("root");
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}
