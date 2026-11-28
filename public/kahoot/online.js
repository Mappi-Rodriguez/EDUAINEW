const ONLINE = {
  client: null,
  user: null,
  game: null,
  gameId: null,
  timer: null,
  busy: false,
  loading: true,
  error: '',
  quizError: '',
  quizBusy: false,
  refreshBusy: false
};
const EDUNIX_EXAMPLES = STATE.kahoots.slice();

async function onlineLoadQuizzes() {
  const userId = ONLINE.user?.id;
  if (!ONLINE.client || !userId) return;
  try {
    const { data, error } = await ONLINE.client.from('edunix_quizzes')
      .select('id,title,category,questions').eq('owner_id', userId).order('created_at', { ascending: false });
    if (error) throw error;
    if (ONLINE.user?.id !== userId) return;
    ONLINE.quizError = '';
    STATE.kahoots = [...data.map(row => ({
      ...row, owned: true, author: 'Edunix', plays: '', coverGrad: 'from-[#2563eb] to-[#0891b2]'
    })), ...EDUNIX_EXAMPLES];
  } catch (error) {
    if (ONLINE.user?.id !== userId) return;
    console.error('No se pudieron cargar los cuestionarios:', error);
    ONLINE.quizError = error.code === 'PGRST205' || error.code === '42P01'
      ? edunixText('Falta activar los cuestionarios: ejecuta edunix_quizzes.sql en Supabase.', 'Enable quizzes by running edunix_quizzes.sql in Supabase.')
      : edunixText('No se pudieron cargar los cuestionarios: ', 'Could not load quizzes: ') + (error.message || String(error));
  }
  const inputs = ['online-pin', 'online-nickname'].map(id => [id, document.getElementById(id)?.value]);
  render();
  inputs.forEach(([id, value]) => {
    const input = document.getElementById(id);
    if (input && value !== undefined) input.value = value;
  });
}

async function saveCreatedOnline(andPlay) {
  if (!ONLINE.client || !ONLINE.user) {
    showToast(edunixText('Inicia sesión en EDUAI para guardar.', 'Sign in to EDUAI to save.'), 'error');
    return;
  }
  if (ONLINE.quizBusy) return;
  const cr = STATE.creator;
  const title = cr.title.trim();
  if (!title || title.length > 150) {
    showToast(edunixText('Escribe un título de hasta 150 caracteres.', 'Enter a title of up to 150 characters.'), 'warning');
    return;
  }
  if (cr.slides.length < 1 || cr.slides.length > 50 || cr.slides.some(q =>
    typeof q.text !== 'string' || !q.text.trim() || q.text.trim().length > 500
    || !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4
    || q.options.some(option => typeof option !== 'string' || !option.trim() || option.trim().length > 250)
    || !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length
    || !Number.isInteger(q.timeLimit) || q.timeLimit < 5 || q.timeLimit > 300
    || !Number.isInteger(q.points) || q.points < 0 || q.points > 5000
  )) {
    showToast(edunixText('Revisa las preguntas, opciones, respuesta correcta y tiempo antes de guardar.', 'Check the questions, options, correct answer and time before saving.'), 'warning');
    return;
  }
  const userId = ONLINE.user.id;
  const existing = STATE.kahoots.find(quiz => quiz.id === cr.editingId && quiz.owned);
  const values = { title, category: cr.category, questions: JSON.parse(JSON.stringify(cr.slides)) };
  ONLINE.quizBusy = true;
  try {
    const query = existing
      ? ONLINE.client.from('edunix_quizzes').update(values).eq('id', existing.id).eq('owner_id', userId)
      : ONLINE.client.from('edunix_quizzes').insert({ ...values, owner_id: userId });
    const { data, error } = await query.select('id').single();
    if (error) throw error;
    if (ONLINE.user?.id !== userId) return;
    await onlineLoadQuizzes();
    if (ONLINE.user?.id !== userId) return;
    if (ONLINE.quizError) {
      showToast(ONLINE.quizError, 'error');
      return;
    }
    showToast(edunixText('Cuestionario guardado.', 'Quiz saved.'), 'success');
    setView('library');
    if (andPlay) await onlineCreateGame(data.id);
  } catch (error) {
    console.error('No se pudo guardar el cuestionario:', error);
    showToast(error.code === 'PGRST205' || error.code === '42P01'
      ? edunixText('Ejecuta edunix_quizzes.sql en Supabase para guardar.', 'Run edunix_quizzes.sql in Supabase to save.')
      : edunixText('No se pudo guardar: ', 'Could not save: ') + (error.message || String(error)), 'error');
  } finally {
    ONLINE.quizBusy = false;
  }
}

async function deleteOnlineQuiz(id) {
  const quiz = STATE.kahoots.find(item => item.id === id && item.owned);
  if (!quiz || !ONLINE.user || ONLINE.quizBusy) return;
  if (!confirm(edunixText('¿Eliminar este cuestionario?', 'Delete this quiz?'))) return;
  ONLINE.quizBusy = true;
  try {
    const { error } = await ONLINE.client.from('edunix_quizzes').delete()
      .eq('id', id).eq('owner_id', ONLINE.user.id).select('id').single();
    if (error) throw error;
    await onlineLoadQuizzes();
    if (ONLINE.quizError) showToast(ONLINE.quizError, 'error');
    else showToast(edunixText('Cuestionario eliminado.', 'Quiz deleted.'), 'success');
  } catch (error) {
    console.error('No se pudo eliminar el cuestionario:', error);
    showToast(edunixText('No se pudo eliminar: ', 'Could not delete: ') + (error.message || String(error)), 'error');
  } finally {
    ONLINE.quizBusy = false;
  }
}

function onlineError(error) {
  console.error('Multijugador:', error);
  showToast(error.code === 'PGRST202' || error.code === '42883'
    ? 'Falta configurar el multijugador: ejecuta kahoot_eduai.sql en Supabase.'
    : error.message || 'No se pudo completar la operación. Inténtalo de nuevo.', 'error');
}

async function onlineInit() {
  if (!window.supabase) {
    ONLINE.loading = false;
    ONLINE.error = 'No se pudo cargar Supabase. Comprueba tu conexión a Internet.';
    render();
    return;
  }
  if (window.parent === window) {
    ONLINE.loading = false;
    ONLINE.error = 'Abre el juego desde EDUAI para usar tu sesión escolar.';
    render();
    return;
  }
  window.addEventListener('message', async function receiveConfig(event) {
    if (event.origin !== window.location.origin || event.source !== window.parent || event.data?.type !== 'eduai-kahoot-config') return;
    window.removeEventListener('message', receiveConfig);
    if (!event.data.url || !event.data.key) {
      ONLINE.loading = false;
      ONLINE.error = 'El multijugador necesita Supabase configurado en EDUAI.';
      render();
      return;
    }
    try {
      ONLINE.client = window.supabase.createClient(event.data.url, event.data.key);
      await onlineStartSession();
    } catch (error) {
      ONLINE.loading = false;
      ONLINE.error = 'No se pudo conectar con EDUAI: ' + (error.message || 'error desconocido');
      render();
    }
  });
}

async function onlineStartSession() {
  const { data, error } = await ONLINE.client.auth.getSession();
  if (error) {
    ONLINE.error = error.message;
    console.error('No se pudo recuperar la sesión:', error);
  }
  ONLINE.user = data.session?.user || null;
  ONLINE.loading = false;
  ONLINE.client.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => {
      const nextUser = session?.user || null;
      const changed = ONLINE.user?.id !== nextUser?.id;
      if (changed) {
        onlineDisconnect();
        STATE.kahoots = EDUNIX_EXAMPLES.slice();
        ONLINE.quizError = '';
      }
      ONLINE.user = nextUser;
      render();
      if (changed && nextUser) void onlineLoadQuizzes();
    }, 0);
  });
  render();
  if (ONLINE.user) await onlineLoadQuizzes();
  const savedGame = sessionStorage.getItem('kahoot-online-game');
  if (ONLINE.user && savedGame) {
    try {
      const saved = JSON.parse(savedGame);
      if (saved.userId === ONLINE.user.id && saved.gameId) await onlineConnect(saved.gameId);
      else sessionStorage.removeItem('kahoot-online-game');
    } catch (error) {
      sessionStorage.removeItem('kahoot-online-game');
      console.error('No se pudo recuperar la partida:', error);
    }
  }
}

function onlineDisconnect() {
  if (ONLINE.timer) clearInterval(ONLINE.timer);
  ONLINE.timer = null;
  ONLINE.gameId = null;
  ONLINE.game = null;
  sessionStorage.removeItem('kahoot-online-game');
}

async function onlineConnect(gameId) {
  onlineDisconnect();
  ONLINE.gameId = gameId;
  sessionStorage.setItem('kahoot-online-game', JSON.stringify({ gameId, userId: ONLINE.user.id }));
  await onlineRefresh();
  ONLINE.timer = setInterval(onlineRefresh, 2000);
}

async function onlineRefresh() {
  if (!ONLINE.gameId || ONLINE.refreshBusy) return;
  const gameId = ONLINE.gameId;
  ONLINE.refreshBusy = true;
  try {
    const { data, error } = await ONLINE.client.rpc('eduai_quiz_state', { p_game_id: gameId });
    if (error) throw error;
    if (ONLINE.gameId !== gameId) return;
    ONLINE.game = data;
    ONLINE.error = '';
    if (STATE.view === 'online') render();
  } catch (error) {
    if (ONLINE.gameId === gameId) {
      ONLINE.error = 'No se pudo actualizar la partida: ' + error.message;
      console.error(ONLINE.error);
      if (STATE.view === 'online') render();
    }
  } finally {
    ONLINE.refreshBusy = false;
  }
}

async function onlineCreateGame(quizId) {
  if (ONLINE.busy) return;
  if (!ONLINE.user) {
    showToast(edunixText('Inicia sesión en EDUAI para jugar.', 'Sign in to EDUAI to play.'), 'error');
    return;
  }
  if (ONLINE.gameId) {
    showToast(edunixText('Sal de la partida actual antes de crear otra.', 'Leave the current game before creating another.'), 'warning');
    return;
  }
  const quiz = STATE.kahoots.find(k => k.id === (quizId || document.getElementById('online-quiz')?.value));
  if (!quiz) {
    showToast('Selecciona un cuestionario.', 'warning');
    return;
  }
  ONLINE.busy = true;
  try {
    const { data, error } = await ONLINE.client.rpc('eduai_quiz_create', {
      p_title: quiz.title, p_questions: quiz.questions.map(({ text, options, correctIndex, timeLimit, points }) =>
        ({ text, options, correctIndex, timeLimit, points }))
    });
    if (error) throw error;
    setView('online');
    await onlineConnect(data.id);
  } catch (error) {
    onlineError(error);
  } finally {
    ONLINE.busy = false;
  }
}

async function onlineJoinGame() {
  if (ONLINE.busy || !ONLINE.user) return;
  const pin = document.getElementById('online-pin').value.trim();
  const nickname = document.getElementById('online-nickname').value.trim();
  if (!/^\d{6}$/.test(pin.replace(/\s/g, '')) || !nickname) {
    showToast('Introduce el PIN de seis dígitos y tu nombre.', 'warning');
    return;
  }
  ONLINE.busy = true;
  try {
    const { data, error } = await ONLINE.client.rpc('eduai_quiz_join', {
      p_pin: pin, p_nickname: nickname
    });
    if (error) throw error;
    await onlineConnect(data);
  } catch (error) {
    onlineError(error);
  } finally {
    ONLINE.busy = false;
  }
}

async function onlineAction(name, extra = {}) {
  if (ONLINE.busy || !ONLINE.gameId) return;
  ONLINE.busy = true;
  try {
    const { error } = await ONLINE.client.rpc(name, { p_game_id: ONLINE.gameId, ...extra });
    if (error) throw error;
    await onlineRefresh();
  } catch (error) {
    onlineError(error);
    await onlineRefresh();
  } finally {
    ONLINE.busy = false;
  }
}

async function onlineRemovePlayer(playerId) {
  if (!confirm('¿Retirar a este jugador de la partida? No podrá volver a entrar en esta sala.')) return;
  await onlineAction('eduai_quiz_remove', { p_player_id: playerId });
}

async function onlineLeave() {
  if (ONLINE.game?.host && ONLINE.game.stage !== 'closed' && ONLINE.game.stage !== 'podium') {
    if (!confirm('Al salir se cerrará la partida para todos. ¿Continuar?')) return;
    try {
      const { error } = await ONLINE.client.rpc('eduai_quiz_close', { p_game_id: ONLINE.gameId });
      if (error) throw error;
    } catch (error) {
      onlineError(error);
      return;
    }
  }
  onlineDisconnect();
  render();
}

function renderOnlineView() {
  const input = 'w-full px-4 py-3 rounded-xl border border-slate-300 text-slate-900';
  const button = 'k-btn-primary px-5 py-3 rounded-xl bg-[#1d4ed8] text-white font-kahoot text-sm';
  if (ONLINE.loading) return `<div class="p-8 text-center">${edunixText('Conectando con Supabase...', 'Connecting to Supabase...')}</div>`;
  if (!ONLINE.client) return `<div class="p-8 text-red-700">${escapeHTML(ONLINE.error)}</div>`;
  if (!ONLINE.user) return `<div class="max-w-md mx-auto p-6 space-y-3">
    <h1 class="font-kahoot text-2xl">${edunixText('Multijugador en línea', 'Online multiplayer')}</h1>
    <p class="text-sm text-red-700">${escapeHTML(ONLINE.error || edunixText('Inicia sesión en EDUAI para jugar.', 'Sign in to EDUAI to play.'))}</p>
    </div>`;
  if (!ONLINE.game) return `
    <div class="max-w-3xl w-full mx-auto p-6 space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div><h1 class="font-kahoot text-2xl">${edunixText('Multijugador en línea', 'Online multiplayer')}</h1>
          <p class="text-sm text-slate-600">${edunixText('Conectado con tu cuenta de EDUAI.', 'Connected with your EDUAI account.')}</p></div>
      </div>
      ${ONLINE.error ? `<p class="text-sm text-red-700">${escapeHTML(ONLINE.error)}</p>` : ''}
      <div class="grid md:grid-cols-2 gap-5">
        <section class="bg-white rounded-2xl border p-5 space-y-3">
          <h2 class="font-kahoot text-lg">${edunixText('Crear una sala', 'Create a room')}</h2>
          <label for="online-quiz" class="text-sm">${edunixText('Elige un cuestionario', 'Choose a quiz')}</label>
          <select id="online-quiz" class="${input}">
            ${STATE.kahoots.map(k => `<option value="${escapeHTML(k.id)}">${escapeHTML(k.title)}</option>`).join('')}
          </select>
          <button type="button" class="${button}" onclick="onlineCreateGame()">${edunixText('Crear partida', 'Create game')}</button>
        </section>
        <section class="bg-white rounded-2xl border p-5 space-y-3">
          <h2 class="font-kahoot text-lg">${edunixText('Unirse a una sala', 'Join a room')}</h2>
          <label for="online-pin" class="text-sm">${edunixText('PIN del anfitrión', 'Host PIN')}</label>
          <input id="online-pin" inputmode="numeric" maxlength="7" placeholder="${edunixText('PIN de 6 dígitos', '6-digit PIN')}" class="${input}" />
          <label for="online-nickname" class="text-sm">${edunixText('Tu nombre', 'Your name')}</label>
          <input id="online-nickname" maxlength="20" placeholder="${edunixText('Nombre respetuoso', 'Respectful name')}" class="${input}" />
          <button type="button" class="${button}" onclick="onlineJoinGame()">${edunixText('Unirme', 'Join')}</button>
        </section>
      </div>
      ${ONLINE.quizError ? `<p role="alert" class="rounded-xl bg-red-50 p-3 text-sm text-red-700">${escapeHTML(ONLINE.quizError)}</p>` : ''}
    </div>`;
  const g = ONLINE.game;
  if (g.stage === 'removed') return `<div class="max-w-md mx-auto p-6 space-y-4">
    <p role="alert" class="font-bold text-red-700">${edunixText('El anfitrión te retiró de esta partida.', 'The host removed you from this game.')}</p>
    <button type="button" class="${button}" onclick="onlineLeave()">${edunixText('Volver', 'Back')}</button></div>`;
  const question = g.question;
  const remaining = g.deadline ? Math.max(0, Math.ceil((Date.parse(g.deadline) - Date.parse(g.serverTime)) / 1000)) : 0;
  return `
    <div class="max-w-3xl w-full mx-auto p-6 space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div><h1 class="font-kahoot text-2xl">${escapeHTML(g.title)}</h1>
          <p class="font-bold text-[#1d4ed8]">PIN: ${escapeHTML(g.pin)}</p></div>
        <button type="button" class="text-sm underline" onclick="onlineLeave()">${edunixText('Salir de la partida', 'Leave game')}</button>
      </div>
      ${ONLINE.error ? `<p class="text-sm text-red-700">${escapeHTML(ONLINE.error)}</p>` : ''}
      ${g.stage === 'closed' ? `<p class="font-bold">${edunixText('El anfitrión cerró la partida.', 'The host closed the game.')}</p>` : ''}
      ${g.stage === 'lobby' ? `
        <div class="bg-white rounded-2xl border p-5 space-y-3">
          <h2 class="font-kahoot text-lg">${edunixText('Sala de espera', 'Waiting room')}</h2>
          <p class="text-sm">${g.host ? edunixText('Comparte el PIN con los jugadores de EDUAI. Retira los nombres inapropiados.', 'Share the PIN with EDUAI players. Remove inappropriate names.') : edunixText('Espera a que el anfitrión comience.', 'Wait for the host to start.')}</p>
          <p class="font-bold">${edunixText('Jugadores', 'Players')}: ${g.players.length}</p>
          <ul class="space-y-2 text-sm">${g.players.map(p => `<li class="flex items-center justify-between gap-3"><span>${escapeHTML(p.nickname)}</span>${g.host ? `<button type="button" class="text-red-700 underline" aria-label="${edunixText('Retirar a', 'Remove')} ${escapeHTML(p.nickname)}" onclick="onlineRemovePlayer('${escapeHTML(p.id)}')">${edunixText('Retirar', 'Remove')}</button>` : ''}</li>`).join('')}</ul>
          ${g.host ? `<button type="button" class="${button}" onclick="onlineAction('eduai_quiz_advance')">${edunixText('Empezar', 'Start')}</button>` : ''}
        </div>` : ''}
      ${g.stage === 'question' && question ? `
        <div class="bg-white rounded-2xl border p-5 space-y-4">
          <p class="text-sm font-bold">${edunixText('Pregunta', 'Question')} ${g.questionIndex + 1} ${edunixText('de', 'of')} ${g.questionCount} · ${remaining} s · ${g.answeredCount}/${g.players.length} ${edunixText('respuestas', 'answers')}</p>
          <h2 class="font-kahoot text-xl">${escapeHTML(question.text)}</h2>
          ${g.host ? `<p class="text-sm">${edunixText('Esperando las respuestas de los jugadores...', 'Waiting for players’ answers...')}</p><button type="button" class="${button}" onclick="onlineAction('eduai_quiz_advance')">${edunixText('Mostrar resultado', 'Show result')}</button>` : g.answer
            ? `<p class="font-bold text-[#26890C]">${edunixText('Respuesta enviada. Espera el resultado.', 'Answer submitted. Wait for the result.')}</p>`
            : `<div class="grid sm:grid-cols-2 gap-3">${question.options.map((option, i) => `
              <button type="button" onclick="onlineAction('eduai_quiz_answer', { p_index: ${i} })" class="${['k-btn-red', 'k-btn-blue', 'k-btn-amber', 'k-btn-green'][i]} rounded-xl p-4 text-white font-bold text-left">${escapeHTML(option)}</button>`).join('')}</div>`}
        </div>` : ''}
      ${g.stage === 'result' && question ? `
        <div class="bg-white rounded-2xl border p-5 space-y-3">
          <h2 class="font-kahoot text-lg">${edunixText('Resultado', 'Result')}: ${escapeHTML(question.text)}</h2>
          <p class="font-bold text-[#26890C]">${edunixText('Respuesta correcta', 'Correct answer')}: ${escapeHTML(question.options[question.correctIndex])}</p>
          ${!g.host ? `<p>${g.answer ? edunixText(`Ganaste ${g.answer.points} puntos.`, `You earned ${g.answer.points} points.`) : edunixText('No respondiste a tiempo.', 'You did not answer in time.')}</p>` : ''}
          <ul class="text-sm">${question.options.map((o, i) => `<li>${escapeHTML(o)}: ${g.counts[i]} ${edunixText('respuestas', 'answers')}</li>`).join('')}</ul>
          ${g.host ? `<button type="button" class="${button}" onclick="onlineAction('eduai_quiz_advance')">${g.questionIndex + 1 < g.questionCount ? edunixText('Siguiente pregunta', 'Next question') : edunixText('Ver podio', 'View podium')}</button>` : `<p class="text-sm">${edunixText('Esperando al anfitrión...', 'Waiting for the host...')}</p>`}
        </div>` : ''}
      ${g.stage === 'podium' ? `<h2 class="font-kahoot text-xl">${edunixText('¡Partida terminada!', 'Game over!')}</h2>` : ''}
      ${['result', 'podium'].includes(g.stage) ? `<div class="bg-white rounded-2xl border p-5">
        <h2 class="font-kahoot text-lg">${edunixText('Marcador', 'Scoreboard')}</h2>
        <ol class="list-decimal pl-6">${g.players.map(p => `<li>${escapeHTML(p.nickname)}: ${p.score} ${edunixText('puntos', 'points')}</li>`).join('')}</ol>
      </div>` : ''}
    </div>`;
}
