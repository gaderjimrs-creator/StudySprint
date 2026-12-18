'use strict';

// StudySprint stores data in this browser only (no account or server).
const STORAGE_KEYS = {
  sessions: 'studySprint.sessions.v1',
  weeklyGoal: 'studySprint.weeklyGoal.v1'};

function readJSON(key, fallback) {
  try {
    const savedValue = localStorage.getItem(key);
    return savedValue === null ? fallback : JSON.parse(savedValue);}
    catch (error) {
    console.warn(`Could not read ${key} from LocalStorage:`, error);
    return fallback;}}

const loadedSessions = readJSON(STORAGE_KEYS.sessions, []);
let sessions = Array.isArray(loadedSessions) ? loadedSessions : [];
let weeklyGoal = Number(localStorage.getItem(STORAGE_KEYS.weeklyGoal)) || 10;
let editingSessionId = null;
let focusTimeLeft = 25 * 60;
let focusTimerInterval = null;

// Cache the HTML elements that JavaScript needs to use.
const navLinks = document.querySelectorAll('.tab-link');
const views = document.querySelectorAll('.view');
const studyForm = document.getElementById('studyForm');
const historyList = document.getElementById('historyList');
const historySearch = document.getElementById('historySearch');
const goalForm = document.getElementById('goalForm');
const weeklyGoalInput = document.getElementById('weeklyGoal');
const formMessage = document.getElementById('formMessage');
const submitButton = document.getElementById('submitButton');
const cancelEditButton = document.getElementById('cancelEditButton');
const focusTimerDisplay = document.getElementById('focusTimerDisplay');
const focusTimerStatus = document.getElementById('focusTimerStatus');
const startFocusButton = document.getElementById('startFocusButton');
const pauseFocusButton = document.getElementById('pauseFocusButton');
const resetFocusButton = document.getElementById('resetFocusButton');
const focusDurationInput = document.getElementById('focusDuration');

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;}

function parseLocalDate(dateString) {
  const parts = String(dateString).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month, day] = parts;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  date.setHours(0, 0, 0, 0);
  return date;}

function formatDate(dateString) {
  const date = parseLocalDate(dateString);
  return date ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : dateString;}

function createId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;}

function saveSessions() {
  localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(sessions));}

function getSortedSessions(list = sessions) {
  return [...list].sort((a, b) => {
    const dateOrder = String(b.studyDate).localeCompare(String(a.studyDate));
    if (dateOrder !== 0) return dateOrder;
    return Number(b.createdAt || 0) - Number(a.createdAt || 0);});}

function showView(viewId) {
  const validIds = ['dashboard', 'add-session', 'history', 'settings', 'focus-timer'];
  const destination = validIds.includes(viewId) ? viewId : 'dashboard';

  views.forEach((view) => {
    view.hidden = view.id !== destination;});

  navLinks.forEach((link) => {
    const isActive = link.dataset.view === destination;
    link.classList.toggle('active', isActive);
    link.setAttribute('aria-selected', String(isActive));});

  if (window.location.hash !== `#${destination}`) {
    history.replaceState(null, '', `#${destination}`);}}

function showFormMessage(message, isSuccess = false) {
  formMessage.textContent = message;
  formMessage.classList.toggle('success', isSuccess);}

function resetStudyForm() {
  studyForm.reset();
  document.getElementById('studyDate').value = getLocalDateString();
  editingSessionId = null;
  document.getElementById('formTitle').textContent = 'Add a study session';
  submitButton.textContent = 'Save study session';
  cancelEditButton.hidden = true;
  showFormMessage('');}

function renderHistory() {
  const searchTerm = historySearch.value.trim().toLowerCase();
  const filteredSessions = getSortedSessions().filter((session) => {
    const searchableText = `${session.subject} ${session.studyDate} ${session.minutes} ${session.confidence}`.toLowerCase();
    return searchableText.includes(searchTerm);});

  historyList.replaceChildren();
  document.getElementById('historyCount').textContent =
    `${filteredSessions.length} ${filteredSessions.length === 1 ? 'study session' : 'study sessions'}`;

  if (filteredSessions.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'empty-state';
    emptyMessage.textContent = sessions.length === 0
  ? 'No study sessions yet. Add your first session to get started.'
  : 'No sessions match your search. Try another subject or date.';
    historyList.appendChild(emptyMessage);
    return;}

  filteredSessions.forEach((session) => {
    const card = document.createElement('article');
    card.className = 'history-card';

    const details = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = session.subject;
    const description = document.createElement('p');
    description.textContent = `${formatDate(session.studyDate)} · ${session.minutes} minutes · Confidence ${session.confidence}/5`;
    details.append(title, description);

    const actions = document.createElement('div');
    actions.className = 'history-actions';

    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'small-button edit';
    editButton.textContent = 'Edit';
    editButton.dataset.action = 'edit';
    editButton.dataset.id = session.id;

    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'small-button delete';
    deleteButton.textContent = 'Delete';
    deleteButton.dataset.action = 'delete';
    deleteButton.dataset.id = session.id;

    actions.append(editButton, deleteButton);
    card.append(details, actions);
    historyList.appendChild(card);});}

function getLastSevenDaySessions() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - 6);

  return sessions.filter((session) => {
    const sessionDate = parseLocalDate(session.studyDate);
    return sessionDate && sessionDate >= firstDay && sessionDate <= today;});}

function renderDashboard() {
  const recentSessions = getLastSevenDaySessions();
  const weeklyMinutes = recentSessions.reduce((sum, session) => sum + Number(session.minutes), 0);
  const totalHours = weeklyMinutes / 60;
  const targetMinutes = weeklyGoal * 60;
  const progressPercent = targetMinutes > 0 ? Math.min(100, (weeklyMinutes / targetMinutes) * 100) : 0;

  document.getElementById('totalHours').textContent = `${totalHours.toFixed(1)}h`;
  document.getElementById('totalMinutesNote').textContent = `${weeklyMinutes} minutes recorded`;
  document.getElementById('weeklySessions').textContent = String(recentSessions.length);
  weeklyGoalInput.value = String(weeklyGoal);
  document.getElementById('goalProgressText').textContent = `${totalHours.toFixed(1)} of ${weeklyGoal} hours`;
  document.getElementById('goalPercent').textContent = `${Math.round(progressPercent)}%`;
  document.getElementById('goalProgressFill').style.width = `${progressPercent}%`;
  document.getElementById('goalProgressBar').setAttribute('aria-valuenow', String(Math.round(progressPercent)));

  const remainingMinutes = Math.max(0, targetMinutes - weeklyMinutes);
  document.getElementById('goalRemaining').textContent = remainingMinutes > 0
    ? `${(remainingMinutes / 60).toFixed(1)} hours remaining to reach your weekly goal.`
    : 'Great work! You have reached your weekly study goal.';

  renderWeakestSubject(sessions);
  renderSubjectChart(sessions);
  renderSmartAlerts(sessions, weeklyMinutes, targetMinutes);}

function renderWeakestSubject(allSessions) {
  const weakestSubjectElement = document.getElementById('weakestSubject');
  const weakestNoteElement = document.getElementById('weakestNote');

  if (allSessions.length === 0) {
    weakestSubjectElement.textContent = 'Not yet available';
    weakestNoteElement.textContent = 'Add a session to see this insight';
    return;}

  const weakestSession = allSessions.reduce((lowest, current) =>
    Number(current.confidence) < Number(lowest.confidence) ? current : lowest
  );
  weakestSubjectElement.textContent = weakestSession.subject;
  weakestNoteElement.textContent = `Lowest recorded confidence: ${weakestSession.confidence}/5`;}

function renderSubjectChart(recentSessions) {
  const chart = document.getElementById('subjectChart');
  chart.replaceChildren();

  const totals = {};
  recentSessions.forEach((session) => {
    const subjectName = session.subject.trim();
    totals[subjectName] = (totals[subjectName] || 0) + Number(session.minutes);});

  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'empty-state';
    emptyMessage.textContent = 'Your subject chart will appear after you add sessions from the last 7 days.';
    chart.appendChild(emptyMessage);
    return;}

  const maxMinutes = Math.max(...entries.map((entry) => entry[1]));
  entries.forEach(([subject, minutes]) => {
    const row = document.createElement('div');
    row.className = 'chart-row';
    const labelRow = document.createElement('div');
    labelRow.className = 'chart-label-row';
    const name = document.createElement('span');
    name.textContent = subject;
    const value = document.createElement('strong');
    value.textContent = `${(minutes / 60).toFixed(1)}h`;
    labelRow.append(name, value);
    const track = document.createElement('div');
    track.className = 'chart-track';
    const fill = document.createElement('div');
    fill.className = 'chart-fill';
    fill.style.width = `${(minutes / maxMinutes) * 100}%`;
    track.appendChild(fill);
    row.append(labelRow, track);
    chart.appendChild(row);});}

function renderSmartAlerts(Sessions, weeklyMinutes, targetMinutes) {
  const alertsContainer = document.getElementById('smartAlerts');
  alertsContainer.replaceChildren();

  const latestBySubject = new Map();
  Sessions.forEach((session) => {
    const date = parseLocalDate(session.studyDate);
    if (!date) return;
    const key = session.subject.trim().toLowerCase();
    const current = latestBySubject.get(key);
    if (!current || date > current.date) {
      latestBySubject.set(key, { subject: session.subject.trim(), date });}});

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const inactiveSubjects = [];
  latestBySubject.forEach((item) => {
    const daysSinceStudy = Math.floor((today - item.date) / 86400000);
    if (daysSinceStudy >= 3) {
      inactiveSubjects.push({ ...item, daysSinceStudy });}});

  if (inactiveSubjects.length > 0) {
    inactiveSubjects.sort((a, b) => b.daysSinceStudy - a.daysSinceStudy);
    inactiveSubjects.forEach((item) => {
      addAlert(alertsContainer, `You haven't studied ${item.subject} for ${item.daysSinceStudy} days. Time to revise it!`, false);});
  } else {
    addAlert(alertsContainer, 'No subject has been inactive for 3 or more days. Keep your revision routine going!', true);}

  const remainingMinutes = Math.max(0, targetMinutes - weeklyMinutes);
  if (remainingMinutes > 0) {
    addAlert(alertsContainer, `You're ${(remainingMinutes / 60).toFixed(1)} hours short of this week's target. Keep going!`, false);
  } else {
    addAlert(alertsContainer, 'You have reached this week’s study-hours target. Great work!', true);}}

function addAlert(container, message, positive) {
  const alert = document.createElement('div');
  alert.className = positive ? 'alert-item goal-achieved' : 'alert-item';
  const symbol = document.createElement('span');
  symbol.className = 'alert-symbol';
  symbol.textContent = positive ? '✓' : '•';
  const text = document.createElement('span');
  text.textContent = message;
  alert.append(symbol, text);
  container.appendChild(alert);}

function updateFocusTimerDisplay() {
  const minutes = Math.floor(focusTimeLeft / 60);
  const seconds = focusTimeLeft % 60;
  focusTimerDisplay.textContent =
    `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;}
  
function startFocusTimer() {
  if (focusTimerInterval !== null) return;
  focusTimerStatus.textContent = 'Stay focused. You can do this!';
  startFocusButton.disabled = true;
  pauseFocusButton.disabled = false;
  focusDurationInput.disabled = true;

  focusTimerInterval = setInterval(() => {
    focusTimeLeft--;
    updateFocusTimerDisplay();
    if (focusTimeLeft <= 0) {
      clearInterval(focusTimerInterval);
      focusTimerInterval = null;
      focusTimerStatus.textContent = 'Focus session complete! Great work!';
      startFocusButton.disabled = false;
      pauseFocusButton.disabled = true;
      focusDurationInput.disabled = false;}}, 1000);}

function pauseFocusTimer() {
  clearInterval(focusTimerInterval);
  focusTimerInterval = null;
  focusTimerStatus.textContent = 'Timer paused.';
  startFocusButton.disabled = false;
  pauseFocusButton.disabled = true;
  focusDurationInput.disabled = false;}

function resetFocusTimer() {
  clearInterval(focusTimerInterval);
  focusTimerInterval = null;
  const duration = Number(focusDurationInput.value);
  if (!Number.isInteger(duration) || duration < 1 || duration > 180) {
    focusDurationInput.value = '25';}
  focusTimeLeft = Number(focusDurationInput.value) * 60;
  updateFocusTimerDisplay();
  focusTimerStatus.textContent = 'Ready to focus?';
  startFocusButton.disabled = false;
  pauseFocusButton.disabled = true;
  focusDurationInput.disabled = false;}

startFocusButton.addEventListener('click', startFocusTimer);
pauseFocusButton.addEventListener('click', pauseFocusTimer);
resetFocusButton.addEventListener('click', resetFocusTimer);

focusDurationInput.addEventListener('change', () => {
  const duration = Number(focusDurationInput.value);
  if (!Number.isInteger(duration) || duration < 1 || duration > 180) {
  focusTimerStatus.textContent = 'Choose a duration between 1 and 180 minutes.';
  focusDurationInput.value = '25';
  focusTimeLeft = 25 * 60;
  updateFocusTimerDisplay();
  return;}
  focusTimeLeft = duration * 60;
  updateFocusTimerDisplay();
  focusTimerStatus.textContent = 'Ready to focus?';});

function renderApp() {
  renderHistory();
  renderDashboard();}

// App navigation: these are in-app tabs, not new browser windows.
navLinks.forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    showView(link.dataset.view);});});

document.querySelectorAll('[data-go]').forEach((button) => {
  button.addEventListener('click', () => showView(button.dataset.go));});

// Add a new session or update an existing one when editing.
studyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  showFormMessage('');

  if (!studyForm.reportValidity()) return;

  const subject = document.getElementById('subject').value.trim();
  const studyDate = document.getElementById('studyDate').value;
  const minutes = Number(document.getElementById('minutes').value);
  const confidence = Number(document.getElementById('confidence').value);
  const parsedDate = parseLocalDate(studyDate);
  const todayString = getLocalDateString();

  if (!subject) {
    showFormMessage('Please enter a subject name.');
    document.getElementById('subject').focus();
    return;}
  if (!parsedDate || studyDate > todayString) {
    showFormMessage('Please choose a valid study date that is not in the future.');
    document.getElementById('studyDate').focus();
    return;}
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    showFormMessage('Minutes studied must be a whole number between 1 and 1440.');
    document.getElementById('minutes').focus();
    return;}
  if (!Number.isInteger(confidence) || confidence < 1 || confidence > 5) {
    showFormMessage('Please select a confidence rating from 1 to 5.');
    document.getElementById('confidence').focus();
    return;}

  const sessionData = { subject, studyDate, minutes, confidence };
  if (editingSessionId) {
    sessions = sessions.map((session) => session.id === editingSessionId
      ? { ...session, ...sessionData }
      : session);
    showFormMessage('Study session updated successfully.', true);}
    else {
    sessions.push({ id: createId(), ...sessionData, createdAt: Date.now() });
    showFormMessage('Study session saved successfully.', true);}

  saveSessions();
  renderApp();
  resetStudyForm();
  showView('history');});

// Search history as the user types.
historySearch.addEventListener('input', renderHistory);

// Edit and delete buttons are handled from the history container.
historyList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const session = sessions.find((item) => item.id === button.dataset.id);
  if (!session) return;

  if (button.dataset.action === 'edit') {
    editingSessionId = session.id;
    document.getElementById('studyDate').value = session.studyDate;
    document.getElementById('subject').value = session.subject;
    document.getElementById('minutes').value = String(session.minutes);
    document.getElementById('confidence').value = String(session.confidence);
    document.getElementById('formTitle').textContent = 'Edit study session';
    submitButton.textContent = 'Update study session';
    cancelEditButton.hidden = false;
    showFormMessage('You are editing an existing session.');
    showView('add-session');}

  if (button.dataset.action === 'delete') {
    const shouldDelete = window.confirm(`Delete the ${session.subject} study session?`);
    if (!shouldDelete) return;
    sessions = sessions.filter((item) => item.id !== session.id);
    saveSessions();
    renderApp();}});

cancelEditButton.addEventListener('click', () => {
  resetStudyForm();
  showView('history');});

goalForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!goalForm.reportValidity()) return;
  const newGoal = Number(weeklyGoalInput.value);
  if (!Number.isFinite(newGoal) || newGoal < 1 || newGoal > 168) return;
  weeklyGoal = newGoal;
  localStorage.setItem(STORAGE_KEYS.weeklyGoal, String(weeklyGoal));
  renderDashboard();});

document.getElementById('clearDataButton').addEventListener('click', () => {
  const shouldClear = window.confirm('This will permanently remove all StudySprint sessions and your weekly goal from this browser. Continue?');
  if (!shouldClear) return;
  sessions = [];
  weeklyGoal = 10;
  localStorage.removeItem(STORAGE_KEYS.sessions);
  localStorage.removeItem(STORAGE_KEYS.weeklyGoal);
  resetStudyForm();
  renderApp();
  showView('dashboard');});

// Initial page setup.
document.getElementById('studyDate').max = getLocalDateString();
document.getElementById('studyDate').value = getLocalDateString();
updateFocusTimerDisplay();
resetStudyForm();
renderApp();
const requestedView = window.location.hash.replace('#', '');
showView(requestedView || 'dashboard');
