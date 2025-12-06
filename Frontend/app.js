// URL base del backend FastAPI
const API_BASE_URL = "http://127.0.0.1:8000";

// Referencias a elementos del DOM
const sessionForm = document.getElementById("sessionForm");
const formMessage = document.getElementById("formMessage");
const statsContainer = document.getElementById("statsContainer");
const refreshStatsBtn = document.getElementById("refreshStatsBtn");

const sessionsContainer = document.getElementById("sessionsContainer");
const refreshSessionsBtn = document.getElementById("refreshSessionsBtn");

// Helper: setear fecha de hoy por defecto (con toISOString como dijiste)
function setTodayDate() {
  const dateInput = document.getElementById("date");
  const today = new Date().toISOString().split("T")[0];
  dateInput.value = today;
}

// Validaciones de negocio en frontend
function validateFormFields({ date, subject, hours, activityType, focusLevel }) {
  if (!date || !subject || !hours || !activityType || !focusLevel) {
    return "Por favor, completa todos los campos.";
  }

  const trimmedSubject = subject.trim();
  if (trimmedSubject.length < 3) {
    return "La materia debe tener al menos 3 caracteres.";
  }

  if (isNaN(hours) || hours <= 0) {
    return "Las horas deben ser mayores que 0.";
  }

  if (hours > 12) {
    return "No puedes registrar más de 12 horas de estudio en una sesión.";
  }

  // Validar fecha no futura
  const selectedDate = new Date(date);
  const today = new Date();
  selectedDate.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  if (selectedDate > today) {
    return "La fecha de estudio no puede ser futura.";
  }

  if (isNaN(focusLevel) || focusLevel < 1 || focusLevel > 5) {
    return "El nivel de concentración debe estar entre 1 y 5.";
  }

  return null; // Sin errores
}

// Enviar sesión de estudio al backend
sessionForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  formMessage.textContent = "";
  formMessage.className = "message";

  const date = document.getElementById("date").value;
  const subject = document.getElementById("subject").value.trim();
  const hours = parseFloat(document.getElementById("hours").value);
  const activityType = document.getElementById("activityType").value;
  const focusLevel = parseInt(document.getElementById("focusLevel").value);

  // Validación de negocio en frontend
  const validationError = validateFormFields({
    date,
    subject,
    hours,
    activityType,
    focusLevel,
  });

  if (validationError) {
    formMessage.textContent = validationError;
    formMessage.classList.add("error");
    return;
  }

  const payload = {
    date,
    subject,
    hours,
    activity_type: activityType,
    focus_level: focusLevel,
  };

  try {
    const response = await fetch(`${API_BASE_URL}/sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || "Error al guardar la sesión");
    }

    const data = await response.json();
    formMessage.textContent =
      data.message || "Sesión guardada correctamente.";
    formMessage.classList.add("success");

    // Limpiar formulario (pero dejamos la fecha en hoy)
    sessionForm.reset();
    setTodayDate();

    // Refrescar estadísticas y sesiones
    loadStats();
    loadSessions();
  } catch (error) {
    console.error(error);
    formMessage.textContent =
      error.message || "Ocurrió un error al guardar.";
    formMessage.classList.add("error");
  }
});

// Función para obtener estadísticas desde el backend
async function loadStats() {
  statsContainer.innerHTML = "<p>Cargando estadísticas...</p>";

  try {
    const response = await fetch(`${API_BASE_URL}/stats`);
    if (!response.ok) {
      throw new Error("No se pudieron obtener las estadísticas");
    }

    const stats = await response.json();

    // Lectura de las nuevas métricas del backend
    const avgFocus = stats.avg_focus_level ?? 0;
    const bestFocusSubject = stats.best_focus_subject;
    const mostProductiveDay = stats.most_productive_day;
    const mostProductiveDayHours = stats.most_productive_day_hours ?? 0;
    const hoursLast7Days = stats.hours_last_7_days ?? 0;
    const focusBySubject = stats.focus_level_by_subject || {};
    const hoursBySubject = stats.hours_by_subject || {};

    // === Tarjetas resumen (KPI principales) ===
    let html = `
      <div class="kpi-cards">
        <div class="kpi-card">
          <div class="kpi-icon">⏱️</div>
          <div class="kpi-label">Total de horas</div>
          <div class="kpi-value">${stats.total_hours.toFixed(2)}</div>
          <div class="kpi-sub">horas acumuladas</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon">📆</div>
          <div class="kpi-label">Promedio por día</div>
          <div class="kpi-value">${stats.avg_hours_per_day.toFixed(2)}</div>
          <div class="kpi-sub">horas/día con estudio</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon">📝</div>
          <div class="kpi-label">Sesiones</div>
          <div class="kpi-value">${stats.total_sessions}</div>
          <div class="kpi-sub">registros totales</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon">📚</div>
          <div class="kpi-label">Materia top</div>
          <div class="kpi-value">
            ${stats.top_subject ? stats.top_subject : "Sin datos"}
          </div>
          <div class="kpi-sub">mayor carga horaria</div>
        </div>
      </div>
    `;

    // === Bloque de métricas analíticas adicionales ===
    html += `
      <div class="stats-extra">
        <p><strong>Nivel de concentración promedio:</strong> ${avgFocus.toFixed(
          2
        )} / 5</p>
        <p><strong>Materia con mejor concentración:</strong> ${
          bestFocusSubject ? bestFocusSubject : "Sin datos"
        }</p>
        <p><strong>Día más productivo:</strong> ${
          mostProductiveDay
            ? `${mostProductiveDay} (${mostProductiveDayHours.toFixed(
                2
              )} h)`
            : "Sin datos"
        }</p>
        <p><strong>Horas de estudio en los últimos 7 días:</strong> ${hoursLast7Days.toFixed(
          2
        )} horas</p>
      </div>
    `;

    // === Tabla: horas por materia ===
    if (Object.keys(hoursBySubject).length > 0) {
      html += `
        <h3>Horas por materia</h3>
        <table>
          <thead>
            <tr>
              <th>Materia</th>
              <th>Horas</th>
            </tr>
          </thead>
          <tbody>
      `;

      for (const subject in hoursBySubject) {
        html += `
          <tr>
            <td>${subject}</td>
            <td>${hoursBySubject[subject].toFixed(2)}</td>
          </tr>
        `;
      }

      html += `
          </tbody>
        </table>
      `;
    } else {
      html += `<p>No hay datos suficientes para mostrar horas por materia.</p>`;
    }

    // === Tabla: concentración promedio por materia ===
    if (Object.keys(focusBySubject).length > 0) {
      html += `
        <h3>Nivel de concentración promedio por materia</h3>
        <table>
          <thead>
            <tr>
              <th>Materia</th>
              <th>Concentración promedio (1-5)</th>
            </tr>
          </thead>
          <tbody>
      `;

      for (const subject in focusBySubject) {
        html += `
          <tr>
            <td>${subject}</td>
            <td>${focusBySubject[subject].toFixed(2)}</td>
          </tr>
        `;
      }

      html += `
          </tbody>
        </table>
      `;
    }

    statsContainer.innerHTML = html;
  } catch (error) {
    console.error(error);
    statsContainer.innerHTML = `<p style="color:#c62828;">${error.message}</p>`;
  }
}

// Listar sesiones en tabla
async function loadSessions() {
  sessionsContainer.innerHTML = "<p>Cargando sesiones...</p>";

  try {
    const response = await fetch(`${API_BASE_URL}/sessions`);
    if (!response.ok) {
      throw new Error("No se pudieron obtener las sesiones");
    }

    const sessions = await response.json();

    if (!sessions || sessions.length === 0) {
      sessionsContainer.innerHTML =
        "<p>No hay sesiones registradas aún.</p>";
      return;
    }

    let html = `
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Materia</th>
            <th>Horas</th>
            <th>Actividad</th>
            <th>Concentración</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
    `;

    sessions.forEach((session) => {
      html += `
        <tr>
          <td>${session.date}</td>
          <td>${session.subject}</td>
          <td>${session.hours}</td>
          <td>${session.activity_type}</td>
          <td>${session.focus_level}</td>
          <td>
            <button type="button" class="btn-delete" onclick="deleteSession(${session.id})">
              Eliminar
            </button>
          </td>
        </tr>
      `;
    });

    html += `
        </tbody>
      </table>
    `;

    sessionsContainer.innerHTML = html;
  } catch (error) {
    console.error(error);
    sessionsContainer.innerHTML = `<p style="color:#c62828;">${error.message}</p>`;
  }
}

// Eliminar sesión
async function deleteSession(id) {
  const confirmDelete = window.confirm(
    "¿Seguro que deseas eliminar esta sesión?"
  );
  if (!confirmDelete) return;

  try {
    const response = await fetch(`${API_BASE_URL}/sessions/${id}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || "Error al eliminar la sesión");
    }

    // Refrescar tabla y estadísticas
    await loadSessions();
    await loadStats();
  } catch (error) {
    console.error(error);
    alert(error.message || "Ocurrió un error al eliminar.");
  }
}

// Exponer deleteSession en el scope global para usarlo en onclick
window.deleteSession = deleteSession;

// Eventos de botones
refreshStatsBtn.addEventListener("click", loadStats);
refreshSessionsBtn.addEventListener("click", loadSessions);

// Inicialización al cargar la página
window.addEventListener("DOMContentLoaded", () => {
  setTodayDate();
  loadStats();
  loadSessions();
});
