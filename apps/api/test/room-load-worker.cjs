'use strict';

/* eslint-disable @typescript-eslint/no-require-imports */
/* global process, require, setTimeout, clearTimeout, console */

/**
 * Local WebSocket load generator worker process for room-load.integration.test.ts.
 *
 * Each worker manages up to 500 independent authenticated Socket.IO WebSocket sessions
 * against the isolated local NestJS test app. Tokens are held strictly in memory and
 * never printed or written to disk.
 */

const fs = require('node:fs');
const { performance } = require('node:perf_hooks');
const { io } = require('socket.io-client');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function countOpenFds() {
  try {
    return fs.readdirSync('/proc/self/fd').length;
  } catch {
    return -1;
  }
}

function getMemoryMb() {
  const m = process.memoryUsage();
  return {
    rssMb: Number((m.rss / (1024 * 1024)).toFixed(1)),
    heapUsedMb: Number((m.heapUsed / (1024 * 1024)).toFixed(1)),
  };
}

function sanitizeText(input) {
  let text = String(input ?? 'unknown');
  text = text.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]');
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
  return text.slice(0, 160);
}

function bumpMap(map, key) {
  const safeKey = sanitizeText(key);
  map[safeKey] = (map[safeKey] || 0) + 1;
}

const state = {
  workerId: -1,
  url: '',
  origin: 'http://localhost:3000',
  eventId: '',
  tokens: [],
  connectTimeoutMs: 15000,
  joinTimeoutMs: 15000,
  closing: false,

  sockets: [],
  attempted: 0,
  connectedActive: 0,
  joinedActive: 0,
  peakConnected: 0,
  peakJoined: 0,
  connectErrors: 0,
  joinErrors: 0,
  authFailures: 0,
  unexpectedDisconnects: 0,
  errorReasons: {},
  disconnectReasons: {},

  allConnectLatencies: [],
  allJoinLatencies: [],
  windowConnectLatencies: [],
  windowJoinLatencies: [],

  stage: {
    startAttempted: 0,
    startConnectErrors: 0,
    startJoinErrors: 0,
    startDisconnects: 0,
    peakConnected: 0,
    peakJoined: 0,
    connectLatencies: [],
    joinLatencies: [],
  },

  broadcast: null,
};

function updatePeaks() {
  if (state.connectedActive > state.peakConnected) state.peakConnected = state.connectedActive;
  if (state.joinedActive > state.peakJoined) state.peakJoined = state.joinedActive;
  if (state.connectedActive > state.stage.peakConnected) {
    state.stage.peakConnected = state.connectedActive;
  }
  if (state.joinedActive > state.stage.peakJoined) {
    state.stage.peakJoined = state.joinedActive;
  }
}

function handleBroadcastEvent(sessionIndex, eventName, payload) {
  const probe = state.broadcast;
  if (!probe) return;
  if (eventName !== probe.eventName && eventName !== 'inventory:updated') return;

  const nowMs = Date.now();
  const validShape =
    payload &&
    typeof payload === 'object' &&
    payload.eventId === probe.expectedEventId &&
    Array.isArray(payload.seatIds) &&
    payload.seatIds.includes(probe.expectedSeatId) &&
    payload.revision === probe.expectedRevision;

  const serialized = JSON.stringify(payload ?? null);
  probe.serializedSamples.push(serialized);

  if (!validShape) {
    probe.mismatchedPayloads += 1;
    return;
  }

  if (eventName === probe.eventName) {
    probe.totalPrimaryEvents += 1;
    if (!probe.receivedPrimary.has(sessionIndex)) {
      probe.receivedPrimary.add(sessionIndex);
      probe.primaryReceivedAtMs.push(nowMs);
    }
  } else if (eventName === 'inventory:updated') {
    probe.totalInventoryEvents += 1;
    if (!probe.receivedInventory.has(sessionIndex)) {
      probe.receivedInventory.add(sessionIndex);
    }
  }

  if (probe.waiter) {
    probe.waiter();
  }
}

function launchSession(sessionIndex) {
  const token = state.tokens[sessionIndex];
  state.attempted += 1;

  const session = {
    index: sessionIndex,
    connected: false,
    joined: false,
    socket: null,
  };

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    const connectStart = performance.now();
    const socket = io(state.url, {
      transports: ['websocket'],
      auth: { token },
      extraHeaders: { Origin: state.origin },
      forceNew: true,
      reconnection: false,
      timeout: state.connectTimeoutMs,
    });

    session.socket = socket;
    state.sockets.push(session);

    const connectGuard = setTimeout(() => {
      if (!session.connected && !settled) {
        state.connectErrors += 1;
        bumpMap(state.errorReasons, 'connect:local_timeout');
        socket.disconnect();
        finish();
      }
    }, state.connectTimeoutMs + 1000);

    socket.on('seat:held', (payload) => handleBroadcastEvent(sessionIndex, 'seat:held', payload));
    socket.on('seat:released', (payload) =>
      handleBroadcastEvent(sessionIndex, 'seat:released', payload),
    );
    socket.on('inventory:updated', (payload) =>
      handleBroadcastEvent(sessionIndex, 'inventory:updated', payload),
    );

    socket.once('connect', () => {
      clearTimeout(connectGuard);
      const connectMs = Number((performance.now() - connectStart).toFixed(2));
      state.allConnectLatencies.push(connectMs);
      state.windowConnectLatencies.push(connectMs);
      state.stage.connectLatencies.push(connectMs);

      session.connected = true;
      state.connectedActive += 1;
      updatePeaks();

      const joinStart = performance.now();
      socket
        .timeout(state.joinTimeoutMs)
        .emit('event:join', { eventId: state.eventId }, (error, ack) => {
          const joinMs = Number((performance.now() - joinStart).toFixed(2));
          state.allJoinLatencies.push(joinMs);
          state.windowJoinLatencies.push(joinMs);
          state.stage.joinLatencies.push(joinMs);

          if (!error && ack && ack.ok === true && ack.eventId === state.eventId) {
            if (session.connected && !state.closing) {
              session.joined = true;
              state.joinedActive += 1;
              updatePeaks();
            }
          } else {
            state.joinErrors += 1;
            const reason = error
              ? `join:${error.message || 'timeout'}`
              : `join_ack:${ack && ack.message ? ack.message : 'rejected'}`;
            bumpMap(state.errorReasons, reason);
            if (!state.closing) {
              socket.disconnect();
            }
          }
          finish();
        });
    });

    socket.once('connect_error', (err) => {
      clearTimeout(connectGuard);
      state.connectErrors += 1;
      const code = err && err.data && err.data.code ? String(err.data.code) : '';
      const msg = err && err.message ? String(err.message) : 'connect_error';
      if (code === 'UNAUTHENTICATED' || msg.toLowerCase().includes('unauth')) {
        state.authFailures += 1;
      }
      bumpMap(state.errorReasons, `connect:${code || msg}`);
      finish();
    });

    socket.on('disconnect', (reason) => {
      clearTimeout(connectGuard);
      const wasConnected = session.connected;
      if (session.connected) {
        session.connected = false;
        state.connectedActive = Math.max(0, state.connectedActive - 1);
      }
      if (session.joined) {
        session.joined = false;
        state.joinedActive = Math.max(0, state.joinedActive - 1);
      }
      if (!state.closing && wasConnected) {
        state.unexpectedDisconnects += 1;
        bumpMap(state.disconnectReasons, `disconnect:${reason || 'unknown'}`);
      }
      finish();
    });
  });
}

async function handleRamp(msg) {
  const target = Math.min(msg.targetCount, state.tokens.length);
  const startIdx = state.attempted;
  const count = Math.max(0, target - startIdx);
  const ratePerSec = Number(msg.ratePerSec);
  const intervalMs = 1000 / ratePerSec;
  const rampStart = performance.now();
  const pending = [];

  for (let i = 0; i < count; i += 1) {
    if (state.closing) break;
    const dueMs = rampStart + i * intervalMs;
    const waitMs = dueMs - performance.now();
    if (waitMs > 1) {
      await sleep(waitMs);
    }
    pending.push(launchSession(startIdx + i));
  }

  await Promise.all(pending);

  process.send({
    type: 'ramp_done',
    requestId: msg.requestId,
    workerId: state.workerId,
    attempted: state.attempted,
    connectedActive: state.connectedActive,
    joinedActive: state.joinedActive,
  });
}

function handleStageStart(msg) {
  state.stage = {
    startAttempted: state.attempted,
    startConnectErrors: state.connectErrors,
    startJoinErrors: state.joinErrors,
    startDisconnects: state.unexpectedDisconnects,
    peakConnected: state.connectedActive,
    peakJoined: state.joinedActive,
    connectLatencies: [],
    joinLatencies: [],
  };
  process.send({
    type: 'stage_started',
    requestId: msg.requestId,
    workerId: state.workerId,
  });
}

function handleStageEnd(msg) {
  const data = {
    newAttempted: state.attempted - state.stage.startAttempted,
    peakConnected: state.stage.peakConnected,
    peakJoined: state.stage.peakJoined,
    endConnected: state.connectedActive,
    endJoined: state.joinedActive,
    stageConnectErrors: state.connectErrors - state.stage.startConnectErrors,
    stageJoinErrors: state.joinErrors - state.stage.startJoinErrors,
    stageUnexpectedDisconnects: state.unexpectedDisconnects - state.stage.startDisconnects,
    connectLatencies: state.stage.connectLatencies,
    joinLatencies: state.stage.joinLatencies,
  };
  state.stage.connectLatencies = [];
  state.stage.joinLatencies = [];
  process.send({
    type: 'stage_ended',
    requestId: msg.requestId,
    workerId: state.workerId,
    data,
  });
}

function handleSnapshot(msg) {
  const drainWindow = msg.drainWindow !== false;
  const windowConnectLatencies = drainWindow
    ? state.windowConnectLatencies
    : [...state.windowConnectLatencies];
  const windowJoinLatencies = drainWindow
    ? state.windowJoinLatencies
    : [...state.windowJoinLatencies];
  if (drainWindow) {
    state.windowConnectLatencies = [];
    state.windowJoinLatencies = [];
  }
  const mem = getMemoryMb();

  process.send({
    type: 'snapshot',
    requestId: msg.requestId,
    workerId: state.workerId,
    data: {
      attempted: state.attempted,
      connectedActive: state.connectedActive,
      joinedActive: state.joinedActive,
      peakConnected: state.peakConnected,
      peakJoined: state.peakJoined,
      connectErrors: state.connectErrors,
      joinErrors: state.joinErrors,
      authFailures: state.authFailures,
      unexpectedDisconnects: state.unexpectedDisconnects,
      windowConnectLatencies,
      windowJoinLatencies,
      errorReasons: { ...state.errorReasons },
      disconnectReasons: { ...state.disconnectReasons },
      rssMb: mem.rssMb,
      heapUsedMb: mem.heapUsedMb,
      openFds: countOpenFds(),
    },
  });
}

function handleArmBroadcast(msg) {
  state.broadcast = {
    eventName: msg.eventName,
    expectedEventId: msg.expectedEventId,
    expectedSeatId: msg.expectedSeatId,
    expectedRevision: msg.expectedRevision,
    receivedPrimary: new Set(),
    receivedInventory: new Set(),
    totalPrimaryEvents: 0,
    totalInventoryEvents: 0,
    mismatchedPayloads: 0,
    primaryReceivedAtMs: [],
    serializedSamples: [],
    waiter: null,
  };
  process.send({
    type: 'broadcast_armed',
    requestId: msg.requestId,
    workerId: state.workerId,
  });
}

async function handleCollectBroadcast(msg) {
  const probe = state.broadcast;
  if (!probe) {
    process.send({
      type: 'broadcast_result',
      requestId: msg.requestId,
      workerId: state.workerId,
      data: {
        expectedMembers: 0,
        primaryMembers: 0,
        inventoryMembers: 0,
        totalPrimaryEvents: 0,
        totalInventoryEvents: 0,
        mismatchedPayloads: 0,
        leakedForbidden: false,
        primaryReceivedAtMs: [],
      },
    });
    return;
  }

  const expected = typeof msg.expectedCount === 'number' ? msg.expectedCount : state.joinedActive;
  const timeoutMs = msg.timeoutMs || 15000;

  if (probe.receivedPrimary.size < expected || probe.receivedInventory.size < expected) {
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        probe.waiter = null;
        resolve();
      }, timeoutMs);
      probe.waiter = () => {
        if (probe.receivedPrimary.size >= expected && probe.receivedInventory.size >= expected) {
          clearTimeout(timer);
          probe.waiter = null;
          resolve();
        }
      };
    });
  }

  const forbidden = Array.isArray(msg.forbiddenStrings)
    ? msg.forbiddenStrings.filter((s) => typeof s === 'string' && s.length > 0)
    : [];
  let leakedForbidden = false;
  for (const sample of probe.serializedSamples) {
    if (
      /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(sample) ||
      /@booking\.local/i.test(sample)
    ) {
      leakedForbidden = true;
      break;
    }
    for (const needle of forbidden) {
      if (sample.includes(needle)) {
        leakedForbidden = true;
        break;
      }
    }
    if (leakedForbidden) break;
  }

  const data = {
    expectedMembers: expected,
    primaryMembers: probe.receivedPrimary.size,
    inventoryMembers: probe.receivedInventory.size,
    totalPrimaryEvents: probe.totalPrimaryEvents,
    totalInventoryEvents: probe.totalInventoryEvents,
    mismatchedPayloads: probe.mismatchedPayloads,
    leakedForbidden,
    primaryReceivedAtMs: probe.primaryReceivedAtMs,
  };
  state.broadcast = null;

  process.send({
    type: 'broadcast_result',
    requestId: msg.requestId,
    workerId: state.workerId,
    data,
  });
}

async function handleTeardown(msg) {
  state.closing = true;
  const batchSize = 100;
  for (let i = 0; i < state.sockets.length; i += batchSize) {
    const slice = state.sockets.slice(i, i + batchSize);
    for (const s of slice) {
      if (s.socket) {
        s.socket.removeAllListeners();
        s.socket.disconnect();
      }
      s.connected = false;
      s.joined = false;
    }
    await sleep(20);
  }
  state.connectedActive = 0;
  state.joinedActive = 0;
  state.tokens = [];
  state.sockets = [];

  await sleep(100);

  process.send({
    type: 'teardown_done',
    requestId: msg.requestId,
    workerId: state.workerId,
    data: {
      remainingConnected: state.connectedActive,
      remainingJoined: state.joinedActive,
      openFds: countOpenFds(),
      attempted: state.attempted,
      peakConnected: state.peakConnected,
      peakJoined: state.peakJoined,
      connectErrors: state.connectErrors,
      joinErrors: state.joinErrors,
      authFailures: state.authFailures,
      unexpectedDisconnects: state.unexpectedDisconnects,
      allConnectLatencies: state.allConnectLatencies,
      allJoinLatencies: state.allJoinLatencies,
      errorReasons: { ...state.errorReasons },
      disconnectReasons: { ...state.disconnectReasons },
    },
  });
}

process.on('message', (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'init') {
    state.workerId = msg.workerId;
    state.url = msg.url;
    state.origin = msg.origin || 'http://localhost:3000';
    state.eventId = msg.eventId;
    state.tokens = Array.isArray(msg.tokens) ? msg.tokens : [];
    state.connectTimeoutMs = msg.connectTimeoutMs || 15000;
    state.joinTimeoutMs = msg.joinTimeoutMs || 15000;
    process.send({ type: 'ready', workerId: state.workerId, pid: process.pid });
  } else if (msg.type === 'ramp') {
    void handleRamp(msg);
  } else if (msg.type === 'stage_start') {
    handleStageStart(msg);
  } else if (msg.type === 'stage_end') {
    handleStageEnd(msg);
  } else if (msg.type === 'snapshot') {
    handleSnapshot(msg);
  } else if (msg.type === 'arm_broadcast') {
    handleArmBroadcast(msg);
  } else if (msg.type === 'collect_broadcast') {
    void handleCollectBroadcast(msg);
  } else if (msg.type === 'teardown') {
    void handleTeardown(msg);
  }
});

process.on('uncaughtException', (err) => {
  console.error(`[room-load-worker ${state.workerId}] uncaughtException: ${sanitizeText(err?.message)}`);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error(`[room-load-worker ${state.workerId}] unhandledRejection: ${sanitizeText(reason)}`);
  process.exit(1);
});
