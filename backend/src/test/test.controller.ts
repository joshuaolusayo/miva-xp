import { Controller, Get, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '@/common/decorators/public.decorator';

@ApiTags('Test')
@Controller('test')
export class TestController {
  @Public()
  @Get('device-simulator')
  simulator(@Res() res: Response): void {
    res.type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>MIVA Device Simulator</title>
<script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; padding: 24px; max-width: 640px; margin: 0 auto; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  .subtitle { color: #94a3b8; font-size: 13px; margin-bottom: 24px; }
  label { display: block; font-size: 13px; color: #94a3b8; margin-bottom: 4px; margin-top: 16px; }
  input { width: 100%; padding: 10px 12px; background: #1e293b; border: 1px solid #334155; border-radius: 6px; color: #e2e8f0; font-size: 14px; }
  input:focus { outline: none; border-color: #3b82f6; }
  button { margin-top: 20px; padding: 10px 20px; border: none; border-radius: 6px; font-size: 14px; font-weight: 600; cursor: pointer; }
  #connectBtn { background: #22c55e; color: #000; }
  #connectBtn:hover { background: #16a34a; }
  #disconnectBtn { background: #ef4444; color: #fff; display: none; }
  #disconnectBtn:hover { background: #dc2626; }
  #startExamBtn { background: #3b82f6; color: #fff; display: none; margin-top: 12px; margin-right: 8px; }
  #startExamBtn:hover { background: #2563eb; }
  #submitExamBtn { background: #f59e0b; color: #000; display: none; margin-top: 12px; }
  #submitExamBtn:hover { background: #d97706; }
  .status { margin-top: 20px; padding: 12px; border-radius: 6px; font-size: 13px; font-family: monospace; background: #1e293b; border: 1px solid #334155; white-space: pre-wrap; min-height: 80px; }
  .status .ok { color: #22c55e; }
  .status .err { color: #ef4444; }
  .status .info { color: #3b82f6; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; margin-left: 8px; }
  .badge.offline { background: #475569; color: #94a3b8; }
  .badge.online { background: #166534; color: #86efac; }
  .badge.in-exam { background: #7c2d12; color: #fdba74; }
  .divider { border: none; border-top: 1px solid #1e293b; margin: 24px 0; }
  #connState { font-size: 13px; margin-top: 4px; }
</style>
</head>
<body>
<h1>MIVA Device Simulator</h1>
<p class="subtitle">Simulates a CBT kiosk device connecting via Socket.IO</p>

<label for="backendUrl">Backend URL</label>
<input id="backendUrl" value="" placeholder="http://localhost:4001">

<label for="centreId">Centre ID</label>
<input id="centreId" placeholder="e.g. MIV-CBT-ABJ-00001">

<label for="centrePassword">Centre Password</label>
<input id="centrePassword" type="password" placeholder="Centre login password">

<label for="deviceIdentifier">Device Identifier</label>
<input id="deviceIdentifier" placeholder="e.g. kiosk-01">

<button id="connectBtn" onclick="doConnect()">Connect Device</button>
<button id="disconnectBtn" onclick="doDisconnect()">Disconnect</button>

<hr class="divider">

<label for="studentId">Student Identifier (for exam simulation)</label>
<input id="studentId" placeholder="e.g. MIV/2023/001">

<label for="studentPassword">Student Password</label>
<input id="studentPassword" type="password" placeholder="Student password">

<label for="examId">Exam ID (UUID)</label>
<input id="examId" placeholder="Paste exam UUID">

<button id="startExamBtn" onclick="doStartExam()">Start Exam</button>
<button id="submitExamBtn" onclick="doSubmitExam()">Submit Exam</button>

<div id="connState"></div>
<div class="status" id="log">Ready.\n</div>

<script>
const logEl = document.getElementById('log');
const connState = document.getElementById('connState');
let socket = null;
let centreToken = null;
let currentSessionId = null;

document.getElementById('backendUrl').value = window.location.origin;

function log(msg, cls) {
  const span = cls ? '<span class="'+cls+'">' : '';
  const end = cls ? '</span>' : '';
  logEl.innerHTML += span + msg + end + '\\n';
  logEl.scrollTop = logEl.scrollHeight;
}

function setState(text, cls) {
  connState.innerHTML = '<span class="badge ' + cls + '">' + text + '</span>';
}

async function doConnect() {
  const url = document.getElementById('backendUrl').value.replace(/\\/$/, '');
  const centreId = document.getElementById('centreId').value.trim();
  const password = document.getElementById('centrePassword').value.trim();
  const deviceId = document.getElementById('deviceIdentifier').value.trim();

  if (!centreId || !password || !deviceId) { log('Fill in centre ID, password, and device identifier.', 'err'); return; }

  log('Authenticating as centre ' + centreId + '...', 'info');
  try {
    const res = await fetch(url + '/api/v1/auth/centre-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ centreId, password })
    });
    if (!res.ok) { const e = await res.json(); log('Auth failed: ' + (e.error?.message || res.status), 'err'); return; }
    const data = await res.json();
    centreToken = data.accessToken;
    log('Centre authenticated. Token obtained.', 'ok');
  } catch (e) { log('Auth error: ' + e.message, 'err'); return; }

  log('Connecting Socket.IO to ' + url + '...', 'info');
  socket = io(url, {
    auth: { token: centreToken, deviceIdentifier: deviceId },
    transports: ['websocket', 'polling']
  });

  socket.on('connect', () => {
    log('Socket connected: ' + socket.id, 'ok');
    setState('ONLINE', 'online');
    document.getElementById('connectBtn').style.display = 'none';
    document.getElementById('disconnectBtn').style.display = 'inline-block';
    document.getElementById('startExamBtn').style.display = 'inline-block';
  });

  socket.on('disconnect', (reason) => {
    log('Socket disconnected: ' + reason, 'err');
    setState('OFFLINE', 'offline');
    document.getElementById('connectBtn').style.display = 'inline-block';
    document.getElementById('disconnectBtn').style.display = 'none';
    document.getElementById('startExamBtn').style.display = 'none';
    document.getElementById('submitExamBtn').style.display = 'none';
  });

  socket.on('connect_error', (err) => {
    log('Connection error: ' + err.message, 'err');
  });

  socket.on('device:assigned-session', (data) => {
    log('Assigned session: ' + JSON.stringify(data), 'info');
    setState('IN_EXAMINATION', 'in-exam');
    document.getElementById('submitExamBtn').style.display = 'inline-block';
  });

  socket.on('device:released', (data) => {
    log('Released from examination: ' + JSON.stringify(data), 'info');
    setState('ONLINE', 'online');
    document.getElementById('submitExamBtn').style.display = 'none';
  });

  socket.on('device:summary-changed', (data) => {
    log('Device summary changed: ' + JSON.stringify(data), 'info');
  });

  socket.on('monitoring:state-changed', (data) => {
    log('Monitoring state changed: ' + JSON.stringify(data), 'info');
  });
}

function doDisconnect() {
  if (socket) { socket.disconnect(); socket = null; }
}

async function doStartExam() {
  const url = document.getElementById('backendUrl').value.replace(/\\/$/, '');
  const studentId = document.getElementById('studentId').value.trim();
  const studentPassword = document.getElementById('studentPassword').value.trim();
  const examId = document.getElementById('examId').value.trim();

  if (!studentId || !studentPassword || !examId) { log('Fill in student ID, password, and exam ID.', 'err'); return; }

  log('Authenticating as student ' + studentId + '...', 'info');
  let studentToken;
  try {
    const res = await fetch(url + '/api/v1/auth/student-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentIdentifier: studentId, password: studentPassword })
    });
    if (!res.ok) { const e = await res.json(); log('Student auth failed: ' + (e.error?.message || res.status), 'err'); return; }
    const data = await res.json();
    studentToken = data.accessToken;
    log('Student authenticated.', 'ok');
  } catch (e) { log('Student auth error: ' + e.message, 'err'); return; }

  log('Starting exam session...', 'info');
  try {
    const res = await fetch(url + '/api/v1/exam-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + studentToken },
      body: JSON.stringify({ examId })
    });
    if (!res.ok) { const e = await res.json(); log('Start failed: ' + (e.error?.message || res.status), 'err'); return; }
    const data = await res.json();
    currentSessionId = data.id;
    log('Exam started! Session: ' + data.id + ' Status: ' + data.status, 'ok');
    setState('IN_EXAMINATION', 'in-exam');
    document.getElementById('submitExamBtn').style.display = 'inline-block';
  } catch (e) { log('Start error: ' + e.message, 'err'); }
}

async function doSubmitExam() {
  if (!currentSessionId) { log('No active session.', 'err'); return; }
  const url = document.getElementById('backendUrl').value.replace(/\\/$/, '');
  const studentId = document.getElementById('studentId').value.trim();
  const studentPassword = document.getElementById('studentPassword').value.trim();

  let studentToken;
  try {
    const res = await fetch(url + '/api/v1/auth/student-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentIdentifier: studentId, password: studentPassword })
    });
    if (!res.ok) { log('Student auth failed for submit.', 'err'); return; }
    const data = await res.json();
    studentToken = data.accessToken;
  } catch (e) { log('Student auth error: ' + e.message, 'err'); return; }

  log('Submitting exam session ' + currentSessionId + '...', 'info');
  try {
    const res = await fetch(url + '/api/v1/exam-sessions/' + currentSessionId + '/submit', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + studentToken }
    });
    if (!res.ok) { const e = await res.json(); log('Submit failed: ' + (e.error?.message || res.status), 'err'); return; }
    const data = await res.json();
    log('Submitted! Score: ' + data.score + ' Status: ' + data.status, 'ok');
    currentSessionId = null;
    setState('ONLINE', 'online');
    document.getElementById('submitExamBtn').style.display = 'none';
  } catch (e) { log('Submit error: ' + e.message, 'err'); }
}
</script>
</body>
</html>`);
  }
}
