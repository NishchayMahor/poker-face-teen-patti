'use strict';
// Live signals from the Presage SmartSpectra Node/Electron SDK.
// Frames are captured in this renderer, processed on-device by the SDK
// runtime in the main process, and only decoded metrics come back here.

const {
  SmartSpectraSDK, ProcessingStatus, ValidationCode, SmartSpectraLogLevel,
  breathingMetrics, cardioMetrics, faceMetrics,
} = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');

const EXPR_NAMES = { 1: 'angry', 2: 'contempt', 3: 'disgust', 4: 'fear', 5: 'happy', 6: 'neutral', 7: 'sad', 8: 'surprise' };
const STATUS = Object.fromEntries(Object.entries(ProcessingStatus).map(([k, v]) => [v, k.replace(/^k/, '')]));
const VALIDATION = Object.fromEntries(Object.entries(ValidationCode).map(([k, v]) => [v, k.replace(/^k/, '')]));

const last = (arr) => (Array.isArray(arr) && arr.length ? arr[arr.length - 1] : null);

function exprFrom(expression) {
  const e = last(expression);
  if (!e || !Array.isArray(e.scores) || !e.scores.length) return undefined;
  const out = {};
  for (const s of e.scores) {
    const name = typeof s.type === 'string' ? s.type.toLowerCase() : EXPR_NAMES[s.type];
    if (name) out[name] = (s.confidence ?? 0) / 100;
  }
  return out;
}

// Pull one flat sample out of a decoded Metrics payload.
function sampleFrom(m, t) {
  const s = { t };
  const pulse = last(m.cardio?.pulseRate);
  if (pulse && pulse.value > 30) s.pulse = pulse.value;
  const br = last(m.breathing?.rate);
  if (br && br.value > 2) s.breathing = br.value;
  const hrv = last(m.cardio?.hrv);
  if (hrv && hrv.rmssd) s.hrv = hrv.rmssd;
  if (Array.isArray(m.face?.blinking) && m.face.blinking.length) s.blink = m.face.blinking.some((b) => b.detected);
  const expr = exprFrom(m.face?.expression);
  if (expr) s.expr = expr;
  return s;
}

function createLiveSource({ apiKey, onSample, onStatus, onStream, onError, onFrame, basic = false, debug = false }) {
  const sdk = new SmartSpectraSDK({
    apiKey,
    // basic = pulse + breathing only (no extra face model to load).
    requestedMetrics: basic ? [...breathingMetrics, ...cardioMetrics] : [...breathingMetrics, ...cardioMetrics, ...faceMetrics],
    enableTelemetry: false, // see Consent and Data Handling in README
    ...(debug ? { logLevel: SmartSpectraLogLevel.kDebug } : {}),
    enableAccumulatedOutput: false,
  });
  sdk.on('streamAvailable', (stream) => onStream && onStream(stream));
  sdk.on('processingStatus', (code) => onStatus && onStatus({ kind: 'processing', name: STATUS[code] || String(code) }));
  sdk.on('validationStatus', (code, _ts, hint) => onStatus && onStatus({
    kind: 'validation', ok: code === ValidationCode.kOk, name: VALIDATION[code] || String(code), hint,
  }));
  sdk.on('metrics', (buf) => {
    try {
      const m = decodeMetrics(buf);
      if (!m || (typeof Buffer !== 'undefined' && Buffer.isBuffer && Buffer.isBuffer(m))) return;
      onSample(sampleFrom(m, performance.now()));
    } catch (e) {
      console.error('[teen-patti] decode failed', e);
    }
  });
  sdk.on('frameSentThrough', (sent) => onFrame && onFrame(sent));
  sdk.on('error', (code, message, retryable) => onError && onError({ code, message, retryable }));
  return {
    kind: 'live',
    start: () => sdk.start(),
    stop: async () => { try { await sdk.stop(); } catch { /* ignore */ } try { sdk.destroy(); } catch { /* ignore */ } },
  };
}

module.exports = { createLiveSource, sampleFrom, exprFrom };
