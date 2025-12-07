import React, { useEffect, useState, FormEvent } from "react";
import { createRoot } from "react-dom/client";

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

type User = {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
};

const API_BASE = ""; // тот же домен, Traefik разруливает /auth и /api

function App() {
  const [view, setView] = useState<View>("login");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [myCompetitions, setMyCompetitions] = useState<Competition[]>([]);
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [selectedCompetition, setSelectedCompetition] =
    useState<Competition | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // простой хелпер для fetch с обработкой 401
  const apiFetch = async (
    path: string,
    options: RequestInit = {}
  ): Promise<Response> => {
    const resp = await fetch(API_BASE + path, {
      credentials: "include", // отправляем куку auth_session
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    });

    if (resp.status === 401) {
      setIsAuthenticated(false);
      setView("login");
      return Promise.reject(new Error("Unauthorized"));
    }

    return resp;
  };

  // пробуем проверить сессию при старте: просто дергаем "мои команды"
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

      // кладем id сессии в cookie, чтобы backend мог её прочитать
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

      // после успешной регистрации просто возвращаемся на форму логина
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

  const loadCurrentUserByEmail = async (email: string) => {
    try {
      const resp = await apiFetch(
        "/api/users/by-email?email=" + encodeURIComponent(email)
      );
      if (!resp.ok) throw new Error("Пользователь не найден");
      const u: User = await resp.json();
      setUser(u);
    } catch (err) {
      // игнорируем, если что
    }
  };

  // =======================
  // Рендер отдельных «страниц»
  // =======================

  const renderLogin = () => (
    <div>
      <h2>Вход</h2>
      {error && <p style={{ color: "red" }}>{error}</p>}
      <form onSubmit={handleLogin}>
        <div>
          <label>Email: </label>
          <input name="email" type="email" required />
        </div>
        <div>
          <label>Пароль: </label>
          <input name="password" type="password" required />
        </div>
        <button type="submit" disabled={loading}>
          Войти
        </button>
      </form>
      <button onClick={() => setView("register")}>Регистрация</button>
    </div>
  );

  const renderRegister = () => (
    <div>
      <h2>Регистрация</h2>
      {error && <p style={{ color: "red" }}>{error}</p>}
      <form onSubmit={handleRegister}>
        <div>
          <label>ФИО: </label>
          <input name="full_name" required />
        </div>
        <div>
          <label>Email: </label>
          <input name="email" type="email" required />
        </div>
        <div>
          <label>Телефон: </label>
          <input name="phone" />
        </div>
        <div>
          <label>Пароль: </label>
          <input name="password" type="password" required />
        </div>
        <button type="submit" disabled={loading}>
          Зарегистрироваться
        </button>
      </form>
      <button onClick={() => setView("login")}>У меня уже есть аккаунт</button>
    </div>
  );

  const renderCompetitions = () => (
    <div>
      <h2>Все соревнования</h2>
      <button onClick={loadCompetitions}>Обновить список</button>
      {loading && <p>Загрузка...</p>}
      {error && <p style={{ color: "red" }}>{error}</p>}
      <ul>
        {competitions.map((c) => (
          <li key={c.id}>
            <button
              onClick={() => {
                setSelectedCompetition(c);
                setView("competitionDetails");
              }}
            >
              {c.title} ({c.sport_type})
            </button>
            {c.description && <div>{c.description}</div>}
          </li>
        ))}
      </ul>
    </div>
  );

  const renderMyCompetitions = () => (
    <div>
      <h2>Мои соревнования (как участник)</h2>
      <button onClick={loadMyCompetitions}>Обновить</button>
      {loading && <p>Загрузка...</p>}
      {error && <p style={{ color: "red" }}>{error}</p>}
      <ul>
        {myCompetitions.map((c) => (
          <li key={c.id}>
            {c.title} ({c.sport_type})
          </li>
        ))}
      </ul>
    </div>
  );

  const renderMyTeams = () => (
    <div>
      <h2>Мои команды</h2>
      <button onClick={loadMyTeams}>Обновить</button>
      {loading && <p>Загрузка...</p>}
      {error && <p style={{ color: "red" }}>{error}</p>}
      <ul>
        {myTeams.map((t) => (
          <li key={t.id}>{t.name}</li>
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

    // emails через запятую/перенос строки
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
          if (!resp.ok) {
            throw new Error();
          }
          const u: User = await resp.json();
          memberIds.push(u.id);
        } catch {
          // если пользователя с таким email нет — просто пропускаем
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

  const renderCompetitionDetails = () => {
    if (!selectedCompetition) {
      return (
        <div>
          <p>Соревнование не выбрано.</p>
          <button onClick={() => setView("competitions")}>
            Вернуться к списку
          </button>
        </div>
      );
    }

    return (
      <div>
        <h2>Соревнование: {selectedCompetition.title}</h2>
        <p>Вид спорта: {selectedCompetition.sport_type}</p>
        {selectedCompetition.description && (
          <p>Описание: {selectedCompetition.description}</p>
        )}
        <h3>Регистрация команды</h3>
        {error && <p style={{ color: "red" }}>{error}</p>}
        <form
          onSubmit={(e) =>
            handleRegisterTeamOnCompetition(e, selectedCompetition.id)
          }
        >
          <div>
            <label>Название команды: </label>
            <input name="team_name" required />
          </div>
          <div>
            <label>
              Email участников (до 20), через запятую или с новой строки:
            </label>
            <br />
            <textarea name="participants" rows={5} />
          </div>
          <button type="submit" disabled={loading}>
            Зарегистрировать команду
          </button>
        </form>
        <button onClick={() => setView("competitions")}>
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

      // тут можно было бы вызвать отдельный endpoint для назначения судей,
      // если он будет реализован на backend
      console.log("Желаемые судьи (по email):", judges_emails);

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
    <div>
      <h2>Создание соревнования</h2>
      {error && <p style={{ color: "red" }}>{error}</p>}
      <form onSubmit={handleCreateCompetition}>
        <div>
          <label>Название: </label>
          <input name="title" required />
        </div>
        <div>
          <label>Описание: </label>
          <br />
          <textarea name="description" rows={3} />
        </div>
        <div>
          <label>Вид спорта: </label>
          <input name="sport_type" required />
        </div>
        <div>
          <label>Лимит команд: </label>
          <input name="team_limit" type="number" min={1} />
        </div>
        <div>
          <label>Дата начала: </label>
          <input name="start_date" type="date" />
        </div>
        <div>
          <label>Дата окончания: </label>
          <input name="end_date" type="date" />
        </div>
        <div>
          <label>
            Email судей (до 10), через запятую или с новой строки:
          </label>
          <br />
          <textarea name="judges" rows={4} />
        </div>
        <button type="submit" disabled={loading}>
          Создать соревнование
        </button>
      </form>
    </div>
  );

  const renderNav = () => {
    if (!isAuthenticated) return null;
    return (
      <nav style={{ marginBottom: "16px" }}>
        <button onClick={() => setView("competitions")}>Соревнования</button>
        <button onClick={() => setView("myCompetitions")}>
          Мои соревнования
        </button>
        <button onClick={() => setView("myTeams")}>Мои команды</button>
        <button onClick={() => setView("createCompetition")}>
          Создать соревнование
        </button>
        <button
          onClick={() => {
            // "выход": просто очищаем куку и состояние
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
      return renderLogin();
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
    <div style={{ padding: "16px", fontFamily: "sans-serif" }}>
      <h1>Система управления спортивными соревнованиями</h1>
      {renderNav()}
      {renderCurrentView()}
    </div>
  );
}

const container = document.getElementById("root");
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}
