from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import pandas as pd
import os
from datetime import date, timedelta  # <--- NUEVO para el cálculo de últimos 7 días

app = FastAPI()

# Habilitar CORS para desarrollo
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # En producción convendría restringir
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SESSIONS_FILE = "sessions.csv"


class StudySession(BaseModel):
    date: str          # YYYY-MM-DD
    subject: str       # Materia
    hours: float       # Horas de estudio
    activity_type: str # Tipo de actividad
    focus_level: int   # 1-5


def _load_sessions_df():
    if not os.path.exists(SESSIONS_FILE):
        return pd.DataFrame()
    df = pd.read_csv(SESSIONS_FILE)
    # Si por alguna razón no tiene columna id (archivo viejo), la creamos en memoria
    if "id" not in df.columns and not df.empty:
        df.insert(0, "id", range(1, len(df) + 1))
    return df


def _save_sessions_df(df: pd.DataFrame):
    df.to_csv(SESSIONS_FILE, index=False)


@app.post("/sessions")
def add_session(session: StudySession):
    """
    Guarda una nueva sesión de estudio en el archivo CSV.
    """

    # Validaciones básicas de negocio en backend (defensa extra)
    if session.hours <= 0:
        raise HTTPException(status_code=400, detail="Las horas deben ser mayores que 0")
    if session.hours > 12:
        raise HTTPException(status_code=400, detail="Las horas no pueden ser mayores a 12")
    if not (1 <= session.focus_level <= 5):
        raise HTTPException(status_code=400, detail="El nivel de concentración debe estar entre 1 y 5")

    df = _load_sessions_df()

    # Calcular siguiente id autoincremental
    if not df.empty and "id" in df.columns:
        next_id = int(df["id"].max()) + 1
    else:
        next_id = 1

    new_row = {
        "id": next_id,
        "date": session.date,
        "subject": session.subject,
        "hours": session.hours,
        "activity_type": session.activity_type,
        "focus_level": session.focus_level,
    }

    if df.empty:
        df = pd.DataFrame([new_row])
    else:
        df = pd.concat([df, pd.DataFrame([new_row])], ignore_index=True)

    _save_sessions_df(df)

    return {"message": "Sesión registrada correctamente", "id": next_id}


@app.get("/sessions")
def list_sessions():
    """
    Devuelve todas las sesiones registradas.
    """
    df = _load_sessions_df()

    if df.empty:
        return []

    # Orden: más recientes primero (por fecha, y luego por id)
    df_sorted = df.sort_values(by=["date", "id"], ascending=[False, False])

    return df_sorted.to_dict(orient="records")


@app.delete("/sessions/{session_id}")
def delete_session(session_id: int):
    """
    Elimina una sesión por id.
    """
    if not os.path.exists(SESSIONS_FILE):
        raise HTTPException(status_code=404, detail="No hay sesiones registradas")

    df = _load_sessions_df()

    if "id" not in df.columns:
        # Caso muy raro si vienes de un CSV antiguo sin id
        raise HTTPException(
            status_code=400,
            detail="El archivo de sesiones no soporta eliminación (falta columna 'id'). Borra el CSV y registra de nuevo."
        )

    before_count = len(df)
    df = df[df["id"] != session_id]

    if len(df) == before_count:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    _save_sessions_df(df)

    return {"message": "Sesión eliminada correctamente"}


@app.get("/stats")
def get_stats():
    """
    Calcula estadísticas básicas + métricas de concentración y productividad.
    """
    df = _load_sessions_df()

    if df.empty:
        return {
            "total_hours": 0,
            "avg_hours_per_day": 0,
            "top_subject": None,
            "hours_by_subject": {},
            "total_sessions": 0,
            # Nuevas métricas:
            "avg_focus_level": 0,
            "focus_level_by_subject": {},
            "best_focus_subject": None,
            "most_productive_day": None,
            "most_productive_day_hours": 0,
            "hours_last_7_days": 0,
        }

    # ============================
    # 1) Horas totales y promedio por día
    # ============================
    total_hours = float(df["hours"].sum())

    hours_per_day = df.groupby("date")["hours"].sum()
    avg_hours_per_day = float(hours_per_day.mean())

    # ============================
    # 2) Horas por materia
    # ============================
    hours_by_subject_series = df.groupby("subject")["hours"].sum()
    hours_by_subject = {k: float(v) for k, v in hours_by_subject_series.to_dict().items()}
    top_subject = hours_by_subject_series.idxmax()

    # ============================
    # 3) Estadísticas de concentración
    # ============================
    avg_focus_level = float(df["focus_level"].mean())

    # Promedio de concentración por materia
    focus_by_subject_series = df.groupby("subject")["focus_level"].mean()
    focus_level_by_subject = {k: float(v) for k, v in focus_by_subject_series.to_dict().items()}

    # Materia donde te concentras más (mayor promedio de focus_level)
    best_focus_subject = focus_by_subject_series.idxmax() if not focus_by_subject_series.empty else None

    # ============================
    # 4) Día más productivo (más horas de estudio)
    # ============================
    most_productive_day = hours_per_day.idxmax()
    most_productive_day_hours = float(hours_per_day.max())

    # ============================
    # 5) Horas de los últimos 7 días
    # ============================
    today = date.today()
    cutoff = today - timedelta(days=6)  # hoy + 6 días hacia atrás (ventana de 7 días)
    cutoff_str = cutoff.isoformat()

    # Como 'date' en el CSV está en formato YYYY-MM-DD, comparar strings funciona bien
    df_last_7 = df[df["date"] >= cutoff_str]
    hours_last_7_days = float(df_last_7["hours"].sum()) if not df_last_7.empty else 0.0

    total_sessions = int(len(df))

    return {
        "total_hours": total_hours,
        "avg_hours_per_day": avg_hours_per_day,
        "top_subject": top_subject,
        "hours_by_subject": hours_by_subject,
        "total_sessions": total_sessions,
        # Nuevas métricas:
        "avg_focus_level": avg_focus_level,
        "focus_level_by_subject": focus_level_by_subject,
        "best_focus_subject": best_focus_subject,
        "most_productive_day": most_productive_day,
        "most_productive_day_hours": most_productive_day_hours,
        "hours_last_7_days": hours_last_7_days,
    }
