package com.achourplayer.app;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.app.UiModeManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Date;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Independent, bounded, persistent diagnostic store for AchourPlayer.
 * Captures:
 *  - Early Android Native / Capacitor / HTML / React Splash Screen & boot stages across launches
 *  - Channel playback attempts (focusing on Public M3U), HTTP responses, redirects, Media3 lifecycle & errors
 * Never stores passwords, access tokens, Xtream credentials, cookies, or auth headers.
 */
public final class AchourDiagnosticStore {

    private static final String TAG = "AchourDiagStore";
    private static final String PREFS_NAME = "achour_diag_store_v1";
    private static final String KEY_SPLASH_SESSIONS = "splash_sessions_json";
    private static final String KEY_CHANNEL_ATTEMPTS = "channel_attempts_json";
    private static final String KEY_CHANNEL_EVENTS = "channel_events_json";
    private static final String KEY_LAUNCH_SEQ = "launch_seq";

    private static final int MAX_SPLASH_SESSIONS = 4;
    private static final int MAX_SPLASH_EVENTS_PER_SESSION = 90;
    private static final int MAX_CHANNEL_ATTEMPTS = 24;
    private static final int MAX_EVENTS_PER_ATTEMPT = 36;
    private static final int MAX_CHANNEL_EVENTS = 220;
    private static final int MAX_DETAIL_LEN = 480;

    private static final Pattern SENSITIVE_KV_PATTERN = Pattern.compile(
            "(?i)(password|passwd|pwd|pass|username|user|token|access_token|auth|authorization|apikey|api_key|secret|signature|sig|cookie|set-cookie|jwt|session|mac|device_key)\\s*([=:])\\s*([^&;\\s,\"']+)"
    );
    private static final Pattern XTREAM_CRED_PATH_PATTERN = Pattern.compile(
            "(?i)(/(?:live|movie|series)/)([^/]+)/([^/]+)(/.*)?"
    );

    private static volatile AchourDiagnosticStore instance;
    private static volatile boolean crashHandlerInstalled = false;

    private final Context appContext;
    private final SharedPreferences prefs;
    private final ExecutorService diskExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "AchourDiagDisk");
        t.setDaemon(true);
        return t;
    });
    private final Object lock = new Object();

    private final Deque<JSONObject> splashSessions = new ArrayDeque<>();
    private JSONObject activeSplashSession;
    private int activeLaunchSeq = 0;
    private long activeLaunchStartMonoMs = 0L;
    private long activeLastSplashEventMonoMs = 0L;
    private final Map<String, Integer> activeStageCounts = new HashMap<>();

    private final Deque<JSONObject> channelAttempts = new ArrayDeque<>();
    private final Deque<JSONObject> channelEvents = new ArrayDeque<>();
    private final Map<String, Integer> channelAttemptSeqByKey = new HashMap<>();
    private long globalAttemptIdSeq = 0L;
    private volatile int activeGenerationAttemptId = -1;
    private volatile int activeGeneration = -1;
    private volatile long activeAttemptStartMonoMs = 0L;
    private volatile String activeChannelKey = "";

    private volatile boolean saveScheduled = false;

    public static AchourDiagnosticStore getInstance(Context context) {
        if (instance == null) {
            synchronized (AchourDiagnosticStore.class) {
                if (instance == null) {
                    instance = new AchourDiagnosticStore(context.getApplicationContext());
                }
            }
        }
        return instance;
    }

    @androidx.annotation.Nullable
    public static AchourDiagnosticStore peekInstance() {
        return instance;
    }

    private AchourDiagnosticStore(Context appContext) {
        this.appContext = appContext;
        this.prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        loadFromPrefs();
        installCrashHook();
    }

    private void loadFromPrefs() {
        synchronized (lock) {
            activeLaunchSeq = prefs.getInt(KEY_LAUNCH_SEQ, 0);
            try {
                String sJson = prefs.getString(KEY_SPLASH_SESSIONS, "[]");
                JSONArray arr = new JSONArray(sJson);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj != null) splashSessions.addLast(obj);
                }
            } catch (Exception ignored) {
            }
            try {
                String aJson = prefs.getString(KEY_CHANNEL_ATTEMPTS, "[]");
                JSONArray arr = new JSONArray(aJson);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj != null) {
                        channelAttempts.addLast(obj);
                        long id = obj.optLong("attemptId", 0L);
                        if (id > globalAttemptIdSeq) globalAttemptIdSeq = id;
                        String ck = obj.optString("channelKey", "");
                        int num = obj.optInt("attemptNumber", 0);
                        if (!ck.isEmpty()) {
                            Integer prev = channelAttemptSeqByKey.get(ck);
                            if (prev == null || num > prev) {
                                channelAttemptSeqByKey.put(ck, num);
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            try {
                String eJson = prefs.getString(KEY_CHANNEL_EVENTS, "[]");
                JSONArray arr = new JSONArray(eJson);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj != null) channelEvents.addLast(obj);
                }
            } catch (Exception ignored) {
            }
            trimLocked();
        }
    }

    private void trimLocked() {
        while (splashSessions.size() > MAX_SPLASH_SESSIONS) {
            splashSessions.removeFirst();
        }
        while (channelAttempts.size() > MAX_CHANNEL_ATTEMPTS) {
            channelAttempts.removeFirst();
        }
        while (channelEvents.size() > MAX_CHANNEL_EVENTS) {
            channelEvents.removeFirst();
        }
    }

    private void schedulePersist() {
        if (saveScheduled) return;
        saveScheduled = true;
        diskExecutor.execute(() -> {
            try {
                Thread.sleep(250L);
            } catch (InterruptedException ignored) {
            }
            saveScheduled = false;
            persistNow(false);
        });
    }

    public void persistNow(boolean synchronous) {
        String sJson;
        String aJson;
        String eJson;
        int seq;
        synchronized (lock) {
            trimLocked();
            seq = activeLaunchSeq;
            JSONArray sArr = new JSONArray();
            for (JSONObject o : splashSessions) sArr.put(o);
            sJson = sArr.toString();

            JSONArray aArr = new JSONArray();
            for (JSONObject o : channelAttempts) aArr.put(o);
            aJson = aArr.toString();

            JSONArray eArr = new JSONArray();
            for (JSONObject o : channelEvents) eArr.put(o);
            eJson = eArr.toString();
        }
        try {
            SharedPreferences.Editor ed = prefs.edit()
                    .putInt(KEY_LAUNCH_SEQ, seq)
                    .putString(KEY_SPLASH_SESSIONS, sJson)
                    .putString(KEY_CHANNEL_ATTEMPTS, aJson)
                    .putString(KEY_CHANNEL_EVENTS, eJson);
            if (synchronous) {
                ed.commit();
            } else {
                ed.apply();
            }
        } catch (Exception e) {
            Log.w(TAG, "persist failed: " + e.getMessage());
        }
    }

    private void installCrashHook() {
        if (crashHandlerInstalled) return;
        crashHandlerInstalled = true;
        try {
            final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
            Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
                try {
                    String msg = (thread != null ? thread.getName() + ": " : "")
                            + (throwable != null ? throwable.getClass().getSimpleName() + ": " + throwable.getMessage() : "unknown");
                    recordSplashEvent("android_native", "NATIVE_UNCAUGHT_EXCEPTION", "", msg, System.currentTimeMillis(), true);
                } catch (Exception ignored) {
                }
                if (prev != null) {
                    prev.uncaughtException(thread, throwable);
                }
            });
        } catch (Exception ignored) {
        }
    }

    public boolean isTvDevice() {
        try {
            UiModeManager uiModeManager = (UiModeManager) appContext.getSystemService(Context.UI_MODE_SERVICE);
            if (uiModeManager != null && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) {
                return true;
            }
            PackageManager pm = appContext.getPackageManager();
            if (pm != null && (pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
                    || pm.hasSystemFeature(PackageManager.FEATURE_TELEVISION))) {
                return true;
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    // =========================================================================
    // Sanitization (Never expose credentials, tokens, cookies, or secrets)
    // =========================================================================

    public static String sanitizeUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return "";
        String trimmed = rawUrl.trim();
        try {
            Uri uri = Uri.parse(trimmed);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) {
                return sanitizeText(trimmed);
            }
            int port = uri.getPort();
            String path = uri.getEncodedPath();
            if (path == null) path = "";

            // Mask Xtream credential path segments: /live/{user}/{pass}/{id}
            Matcher xm = XTREAM_CRED_PATH_PATTERN.matcher(path);
            if (xm.matches()) {
                String tail = xm.group(4) != null ? xm.group(4) : "";
                path = xm.group(1) + "***" + "/***" + tail;
            }

            StringBuilder sb = new StringBuilder();
            sb.append(scheme).append("://").append(host);
            if (port > 0) sb.append(":").append(port);
            sb.append(path);

            String query = uri.getQuery();
            if (query != null && !query.isEmpty()) {
                StringBuilder qOut = new StringBuilder();
                String[] pairs = query.split("&");
                for (String pair : pairs) {
                    if (pair.isEmpty()) continue;
                    int eq = pair.indexOf('=');
                    String k = eq >= 0 ? pair.substring(0, eq) : pair;
                    String v = eq >= 0 ? pair.substring(eq + 1) : "";
                    String lowerK = k.toLowerCase(Locale.ROOT);
                    boolean sensitive = lowerK.contains("pass")
                            || lowerK.contains("pwd")
                            || lowerK.contains("user")
                            || lowerK.contains("token")
                            || lowerK.contains("auth")
                            || lowerK.contains("key")
                            || lowerK.contains("secret")
                            || lowerK.contains("sig")
                            || lowerK.contains("cookie")
                            || lowerK.contains("session")
                            || lowerK.contains("jwt")
                            || lowerK.equals("mac");
                    if (qOut.length() > 0) qOut.append("&");
                    qOut.append(k).append("=").append(sensitive ? "***" : (v.length() > 48 ? v.substring(0, 48) + "..." : v));
                }
                if (qOut.length() > 0) sb.append("?").append(qOut);
            }
            return sb.toString();
        } catch (Exception ignored) {
            return sanitizeText(trimmed);
        }
    }

    public static String sanitizeText(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String cleaned = SENSITIVE_KV_PATTERN.matcher(raw).replaceAll("$1$2***");
        cleaned = XTREAM_CRED_PATH_PATTERN.matcher(cleaned).replaceAll("$1***/***$4");
        if (cleaned.length() > MAX_DETAIL_LEN) {
            cleaned = cleaned.substring(0, MAX_DETAIL_LEN) + "...";
        }
        return cleaned;
    }

    // =========================================================================
    // Splash Screen & App Startup Tracking
    // =========================================================================

    public void startNewAppLaunchSession(String detail) {
        long nowWall = System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        synchronized (lock) {
            activeLaunchSeq++;
            activeLaunchStartMonoMs = nowMono;
            activeLastSplashEventMonoMs = nowMono;
            activeStageCounts.clear();

            JSONObject session = new JSONObject();
            try {
                session.put("launchSeq", activeLaunchSeq);
                session.put("startedAtWallMs", nowWall);
                session.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
                session.put("sdkInt", Build.VERSION.SDK_INT);
                session.put("isTv", isTvDevice());
                session.put("isFireTv", AchourStreamUtils.isAmazonFireTv());
                session.put("events", new JSONArray());
                session.put("duplicates", new JSONArray());
                session.put("hasError", false);
            } catch (Exception ignored) {
            }
            activeSplashSession = session;
            splashSessions.addLast(session);
            trimLocked();
        }
        recordSplashEvent("android_native", "NATIVE_ON_CREATE_START", detail, "", nowWall, true);
    }

    public void recordSplashEvent(
            String source,
            String stage,
            String detail,
            String errorMsg,
            long wallTimeMs,
            boolean flushSync
    ) {
        long nowWall = wallTimeMs > 0L ? wallTimeMs : System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        synchronized (lock) {
            if (activeSplashSession == null) {
                activeLaunchSeq++;
                activeLaunchStartMonoMs = nowMono;
                activeLastSplashEventMonoMs = nowMono;
                activeStageCounts.clear();
                JSONObject session = new JSONObject();
                try {
                    session.put("launchSeq", activeLaunchSeq);
                    session.put("startedAtWallMs", nowWall);
                    session.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
                    session.put("sdkInt", Build.VERSION.SDK_INT);
                    session.put("isTv", isTvDevice());
                    session.put("isFireTv", AchourStreamUtils.isAmazonFireTv());
                    session.put("events", new JSONArray());
                    session.put("duplicates", new JSONArray());
                    session.put("hasError", false);
                } catch (Exception ignored) {
                }
                activeSplashSession = session;
                splashSessions.addLast(session);
                trimLocked();
            }

            long elapsedMs = Math.max(0L, nowMono - activeLaunchStartMonoMs);
            long deltaMs = Math.max(0L, nowMono - activeLastSplashEventMonoMs);
            activeLastSplashEventMonoMs = nowMono;

            String safeStage = stage != null ? stage : "UNKNOWN";
            String safeSource = source != null ? source : "unknown";
            int count = activeStageCounts.getOrDefault(safeStage, 0) + 1;
            activeStageCounts.put(safeStage, count);

            try {
                JSONArray events = activeSplashSession.optJSONArray("events");
                if (events == null) {
                    events = new JSONArray();
                    activeSplashSession.put("events", events);
                }
                if (events.length() < MAX_SPLASH_EVENTS_PER_SESSION) {
                    JSONObject ev = new JSONObject();
                    ev.put("wallMs", nowWall);
                    ev.put("elapsedMs", elapsedMs);
                    ev.put("deltaMs", deltaMs);
                    ev.put("source", safeSource);
                    ev.put("stage", safeStage);
                    ev.put("repeatCount", count);
                    if (detail != null && !detail.isEmpty()) {
                        ev.put("detail", sanitizeText(detail));
                    }
                    if (errorMsg != null && !errorMsg.isEmpty()) {
                        ev.put("error", sanitizeText(errorMsg));
                        activeSplashSession.put("hasError", true);
                    }
                    events.put(ev);
                }

                if (count > 1 && isDuplicateTrackedStage(safeStage)) {
                    JSONArray dups = activeSplashSession.optJSONArray("duplicates");
                    if (dups == null) {
                        dups = new JSONArray();
                        activeSplashSession.put("duplicates", dups);
                    }
                    dups.put(safeStage + " (x" + count + " @ +" + elapsedMs + "ms, source=" + safeSource + ")");
                }
                activeSplashSession.put("lastEventElapsedMs", elapsedMs);
            } catch (Exception ignored) {
            }
        }
        if (flushSync) {
            persistNow(true);
        } else {
            schedulePersist();
        }
    }

    private static boolean isDuplicateTrackedStage(String stage) {
        return "NATIVE_ON_CREATE_START".equals(stage)
                || "NATIVE_WINDOW_BG_LAUNCH_SCREEN".equals(stage)
                || "NATIVE_CLEAR_LAUNCH_BG".equals(stage)
                || "REACT_SPLASH_MOUNT".equals(stage)
                || "REACT_DASHBOARD_MOUNT".equals(stage)
                || "HTML_PRE_SPLASH_SHOWN".equals(stage);
    }

    // =========================================================================
    // Channel Playback Attempt Tracking (Public M3U & general live diagnostics)
    // =========================================================================

    public void startChannelAttempt(
            int generation,
            String requestId,
            String title,
            String originalUrl,
            boolean isPublicM3u,
            boolean isLive,
            boolean isFallbackAttempt,
            String urlDetectedKind,
            String rememberedKindAtStart,
            String resolvedKind,
            boolean compatTsMode
    ) {
        if (!isLive) return;
        long nowWall = System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        String safeOrigUrl = sanitizeUrl(originalUrl);
        String channelKey = safeOrigUrl.toLowerCase(Locale.ROOT);

        synchronized (lock) {
            // If switching away from an unfinished attempt without explicit outcome, mark it cleanly.
            if (!isFallbackAttempt && activeGenerationAttemptId > 0) {
                JSONObject prev = findAttemptByIdLocked(activeGenerationAttemptId);
                if (prev != null && "PENDING".equals(prev.optString("outcome", "PENDING"))) {
                    try {
                        prev.put("outcome", "SWITCHED_AWAY");
                        prev.put("endedAtWallMs", nowWall);
                        prev.put("durationMs", Math.max(0L, nowMono - activeAttemptStartMonoMs));
                    } catch (Exception ignored) {
                    }
                    appendAttemptEventLocked(prev, "player", "ATTEMPT_SWITCHED_AWAY", "newGen=" + generation, nowWall, nowMono);
                }
            }

            if (isFallbackAttempt && activeGenerationAttemptId > 0 && channelKey.equals(activeChannelKey)) {
                // Keep tracking on the same channel attempt while recording the container switch / retry!
                JSONObject cur = findAttemptByIdLocked(activeGenerationAttemptId);
                if (cur != null) {
                    activeGeneration = generation;
                    try {
                        cur.put("playbackGeneration", generation);
                        cur.put("retried", true);
                        cur.put("retryCount", cur.optInt("retryCount", 0) + 1);
                        cur.put("resolvedKind", resolvedKind != null ? resolvedKind : "");
                        cur.put("compatTsMode", compatTsMode);
                    } catch (Exception ignored) {
                    }
                    appendAttemptEventLocked(
                            cur,
                            "player",
                            "FALLBACK_PREPARE",
                            "gen=" + generation + " resolvedKind=" + resolvedKind + " compatTs=" + compatTsMode,
                            nowWall,
                            nowMono
                    );
                    appendChannelEventLocked(safeOrigUrl, generation, "player", "FALLBACK_PREPARE", "resolvedKind=" + resolvedKind + " compatTs=" + compatTsMode, nowWall);
                    schedulePersist();
                    return;
                }
            }

            globalAttemptIdSeq++;
            int attemptNum = channelAttemptSeqByKey.getOrDefault(channelKey, 0) + 1;
            channelAttemptSeqByKey.put(channelKey, attemptNum);

            JSONObject attempt = new JSONObject();
            try {
                attempt.put("attemptId", globalAttemptIdSeq);
                attempt.put("attemptNumber", attemptNum);
                attempt.put("channelKey", channelKey);
                attempt.put("title", title != null ? sanitizeText(title) : "");
                attempt.put("isPublicM3u", isPublicM3u);
                attempt.put("playbackGeneration", generation);
                attempt.put("requestId", requestId != null ? requestId : "");
                attempt.put("originalUrl", safeOrigUrl);
                attempt.put("finalUrl", "");
                attempt.put("startedAtWallMs", nowWall);
                attempt.put("durationMs", -1L);
                attempt.put("durationToReadyMs", -1L);
                attempt.put("urlDetectedKind", urlDetectedKind != null ? urlDetectedKind : "");
                attempt.put("rememberedKindAtStart", rememberedKindAtStart != null ? rememberedKindAtStart : "");
                attempt.put("resolvedKind", resolvedKind != null ? resolvedKind : "");
                attempt.put("activeStreamKind", resolvedKind != null ? resolvedKind : "");
                attempt.put("compatTsMode", compatTsMode);
                attempt.put("httpStatus", 0);
                attempt.put("httpProtocol", "");
                attempt.put("contentType", "");
                attempt.put("responseConnectionHeader", "");
                attempt.put("redirectCount", 0);
                attempt.put("redirects", new JSONArray());
                attempt.put("canceled", false);
                attempt.put("retried", false);
                attempt.put("retryCount", 0);
                attempt.put("containerSwitched", false);
                attempt.put("outcome", "PENDING");
                attempt.put("errorCodeName", "");
                attempt.put("errorMessage", "");
                attempt.put("errorCauseChain", "");
                attempt.put("events", new JSONArray());
            } catch (Exception ignored) {
            }

            channelAttempts.addLast(attempt);
            activeGenerationAttemptId = (int) globalAttemptIdSeq;
            activeGeneration = generation;
            activeAttemptStartMonoMs = nowMono;
            activeChannelKey = channelKey;

            appendAttemptEventLocked(
                    attempt,
                    "player",
                    "ATTEMPT_START",
                    "#" + attemptNum + " gen=" + generation
                            + " pubM3u=" + isPublicM3u
                            + " urlKind=" + urlDetectedKind
                            + " remembered=" + (rememberedKindAtStart != null && !rememberedKindAtStart.isEmpty() ? rememberedKindAtStart : "none")
                            + " resolved=" + resolvedKind
                            + " compatTs=" + compatTsMode,
                    nowWall,
                    nowMono
            );
            appendChannelEventLocked(safeOrigUrl, generation, "player", "ATTEMPT_START", "#" + attemptNum + " resolved=" + resolvedKind, nowWall);
            trimLocked();
        }
        schedulePersist();
    }

    public void recordHttpResponse(
            int generation,
            String requestUrl,
            String finalUrl,
            int statusCode,
            String contentType,
            String protocol,
            String connectionHeader,
            int redirectCount,
            List<String> redirectChain,
            String detectedKind
    ) {
        if (generation <= 0) return;
        long nowWall = System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        String safeReq = sanitizeUrl(requestUrl);
        String safeFinal = sanitizeUrl(finalUrl);
        String safeCt = contentType != null ? sanitizeText(contentType) : "";
        String safeProto = protocol != null ? protocol : "";
        String safeConn = connectionHeader != null ? connectionHeader : "";

        synchronized (lock) {
            JSONObject attempt = findAttemptByGenLocked(generation);
            if (attempt == null) return;
            try {
                boolean isSegment = AchourStreamUtils.isMediaSegmentUrl(finalUrl);
                if (!isSegment || attempt.optString("finalUrl", "").isEmpty()) {
                    attempt.put("finalUrl", safeFinal);
                    attempt.put("httpStatus", statusCode);
                    attempt.put("contentType", safeCt);
                    attempt.put("httpProtocol", safeProto);
                    attempt.put("responseConnectionHeader", safeConn);
                    if (redirectCount > attempt.optInt("redirectCount", 0)) {
                        attempt.put("redirectCount", redirectCount);
                    }
                    if (redirectChain != null && !redirectChain.isEmpty()) {
                        JSONArray rArr = attempt.optJSONArray("redirects");
                        if (rArr == null) {
                            rArr = new JSONArray();
                            attempt.put("redirects", rArr);
                        }
                        if (rArr.length() < 8) {
                            for (String hop : redirectChain) {
                                if (rArr.length() >= 8) break;
                                rArr.put(sanitizeUrl(hop));
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            String detail = "status=" + statusCode
                    + " proto=" + safeProto
                    + " ct=" + safeCt
                    + (safeConn.isEmpty() ? "" : " respConn=" + safeConn)
                    + (redirectCount > 0 ? " redirects=" + redirectCount : "")
                    + (detectedKind != null && !detectedKind.isEmpty() ? " probedKind=" + detectedKind : "")
                    + (!safeFinal.isEmpty() && !safeFinal.equals(safeReq) ? " final=" + safeFinal : "");
            appendAttemptEventLocked(attempt, "okhttp", "HTTP_RESPONSE", detail, nowWall, nowMono);
            appendChannelEventLocked(attempt.optString("originalUrl", ""), generation, "okhttp", "HTTP_RESPONSE", detail, nowWall);
        }
        schedulePersist();
    }

    public void recordChannelLifecycleEvent(int generation, String source, String event, String detail) {
        if (generation <= 0) return;
        long nowWall = System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        String safeDetail = sanitizeText(detail);

        synchronized (lock) {
            JSONObject attempt = findAttemptByGenLocked(generation);
            if (attempt == null) return;
            try {
                if ("CONTAINER_SWITCH".equals(event) || "PUBLIC_M3U_FAST_PROBE_SWITCH".equals(event)) {
                    attempt.put("containerSwitched", true);
                } else if ("CALL_CANCELED".equals(event)) {
                    attempt.put("canceled", true);
                } else if ("STARTUP_RECONNECT".equals(event) || "DEFERRED_STARTUP_RETRY".equals(event) || "AUTO_RETRY".equals(event)) {
                    attempt.put("retried", true);
                    attempt.put("retryCount", attempt.optInt("retryCount", 0) + 1);
                }
            } catch (Exception ignored) {
            }
            appendAttemptEventLocked(attempt, source != null ? source : "media3", event, safeDetail, nowWall, nowMono);
            appendChannelEventLocked(attempt.optString("originalUrl", ""), generation, source != null ? source : "media3", event, safeDetail, nowWall);
        }
        schedulePersist();
    }

    public void markAttemptReady(int generation, String activeKind) {
        long nowWall = System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        synchronized (lock) {
            JSONObject attempt = findAttemptByGenLocked(generation);
            if (attempt == null) return;
            try {
                long toReady = Math.max(0L, nowMono - activeAttemptStartMonoMs);
                if (attempt.optLong("durationToReadyMs", -1L) < 0L) {
                    attempt.put("durationToReadyMs", toReady);
                }
                attempt.put("durationMs", toReady);
                attempt.put("outcome", "READY");
                if (activeKind != null && !activeKind.isEmpty()) {
                    attempt.put("activeStreamKind", activeKind);
                }
            } catch (Exception ignored) {
            }
            appendAttemptEventLocked(attempt, "media3", "STATE_READY", "activeKind=" + activeKind, nowWall, nowMono);
            appendChannelEventLocked(attempt.optString("originalUrl", ""), generation, "media3", "STATE_READY", "activeKind=" + activeKind, nowWall);
        }
        schedulePersist();
    }

    public void markAttemptError(
            int generation,
            String errorCodeName,
            String errorMessage,
            String causeChain,
            boolean isTerminal
    ) {
        long nowWall = System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        String safeCode = sanitizeText(errorCodeName);
        String safeMsg = sanitizeText(errorMessage);
        String safeChain = sanitizeText(causeChain);
        synchronized (lock) {
            JSONObject attempt = findAttemptByGenLocked(generation);
            if (attempt == null) return;
            try {
                attempt.put("errorCodeName", safeCode);
                attempt.put("errorMessage", safeMsg);
                attempt.put("errorCauseChain", safeChain);
                if (isTerminal) {
                    attempt.put("outcome", "FAILED");
                    attempt.put("endedAtWallMs", nowWall);
                    attempt.put("durationMs", Math.max(0L, nowMono - activeAttemptStartMonoMs));
                }
            } catch (Exception ignored) {
            }
            String evName = isTerminal ? "TERMINAL_FAILURE" : "PLAYER_ERROR";
            String detail = safeCode + (safeMsg.isEmpty() ? "" : ": " + safeMsg) + (safeChain.isEmpty() ? "" : " | " + safeChain);
            appendAttemptEventLocked(attempt, "media3", evName, detail, nowWall, nowMono);
            appendChannelEventLocked(attempt.optString("originalUrl", ""), generation, "media3", evName, detail, nowWall);
        }
        if (isTerminal) {
            persistNow(false);
        } else {
            schedulePersist();
        }
    }

    public void markAttemptCanceled(int generation, String reason) {
        long nowWall = System.currentTimeMillis();
        long nowMono = SystemClock.elapsedRealtime();
        synchronized (lock) {
            JSONObject attempt = findAttemptByGenLocked(generation);
            if (attempt == null) return;
            try {
                attempt.put("canceled", true);
                if ("PENDING".equals(attempt.optString("outcome", "PENDING"))) {
                    attempt.put("outcome", "CANCELED");
                    attempt.put("endedAtWallMs", nowWall);
                    attempt.put("durationMs", Math.max(0L, nowMono - activeAttemptStartMonoMs));
                }
            } catch (Exception ignored) {
            }
            appendAttemptEventLocked(attempt, "okhttp", "CALL_CANCELED", sanitizeText(reason), nowWall, nowMono);
            appendChannelEventLocked(attempt.optString("originalUrl", ""), generation, "okhttp", "CALL_CANCELED", sanitizeText(reason), nowWall);
        }
        schedulePersist();
    }

    private JSONObject findAttemptByIdLocked(long id) {
        for (JSONObject o : channelAttempts) {
            if (o.optLong("attemptId", -1L) == id) return o;
        }
        return null;
    }

    private JSONObject findAttemptByGenLocked(int gen) {
        if (gen == activeGeneration && activeGenerationAttemptId > 0) {
            JSONObject exact = findAttemptByIdLocked(activeGenerationAttemptId);
            if (exact != null) return exact;
        }
        JSONObject found = null;
        for (JSONObject o : channelAttempts) {
            if (o.optInt("playbackGeneration", -1) == gen) {
                found = o;
            }
        }
        return found;
    }

    private void appendAttemptEventLocked(JSONObject attempt, String source, String event, String detail, long nowWall, long nowMono) {
        try {
            JSONArray evs = attempt.optJSONArray("events");
            if (evs == null) {
                evs = new JSONArray();
                attempt.put("events", evs);
            }
            if (evs.length() >= MAX_EVENTS_PER_ATTEMPT) return;
            JSONObject ev = new JSONObject();
            ev.put("wallMs", nowWall);
            ev.put("tMs", Math.max(0L, nowMono - activeAttemptStartMonoMs));
            ev.put("source", source);
            ev.put("event", event);
            if (detail != null && !detail.isEmpty()) ev.put("detail", sanitizeText(detail));
            evs.put(ev);
        } catch (Exception ignored) {
        }
    }

    private void appendChannelEventLocked(String url, int gen, String source, String event, String detail, long nowWall) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("wallMs", nowWall);
            ev.put("gen", gen);
            ev.put("url", url);
            ev.put("source", source);
            ev.put("event", event);
            if (detail != null && !detail.isEmpty()) ev.put("detail", sanitizeText(detail));
            channelEvents.addLast(ev);
            trimLocked();
        } catch (Exception ignored) {
        }
    }

    // =========================================================================
    // Export & Clear API
    // =========================================================================

    public String exportSnapshotJson() {
        try {
            JSONObject root = new JSONObject();
            JSONObject device = new JSONObject();
            device.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
            device.put("model", Build.MODEL != null ? Build.MODEL : "");
            device.put("androidVersion", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "");
            device.put("sdkInt", Build.VERSION.SDK_INT);
            device.put("isTv", isTvDevice());
            device.put("isFireTv", AchourStreamUtils.isAmazonFireTv());
            device.put("exportedAtWallMs", System.currentTimeMillis());
            root.put("device", device);

            synchronized (lock) {
                JSONArray sArr = new JSONArray();
                for (JSONObject o : splashSessions) sArr.put(o);
                root.put("splashSessions", sArr);

                JSONArray aArr = new JSONArray();
                for (JSONObject o : channelAttempts) aArr.put(o);
                root.put("channelAttempts", aArr);

                JSONArray eArr = new JSONArray();
                for (JSONObject o : channelEvents) eArr.put(o);
                root.put("channelEvents", eArr);
            }
            return root.toString();
        } catch (Exception e) {
            return "{\"error\":\"" + sanitizeText(e.getMessage()) + "\"}";
        }
    }

    public void clear(String scope) {
        String s = scope != null ? scope.toLowerCase(Locale.ROOT) : "all";
        synchronized (lock) {
            if ("channels".equals(s) || "all".equals(s)) {
                channelAttempts.clear();
                channelEvents.clear();
                channelAttemptSeqByKey.clear();
                activeGenerationAttemptId = -1;
                activeGeneration = -1;
                activeChannelKey = "";
            }
            if ("splash".equals(s) || "all".equals(s)) {
                splashSessions.clear();
                activeSplashSession = null;
                activeStageCounts.clear();
            }
        }
        persistNow(true);
    }

    public String exportTextFile(String requestedName, String content) {
        JSONObject res = new JSONObject();
        try {
            String safeName = requestedName != null && !requestedName.trim().isEmpty()
                    ? requestedName.trim().replaceAll("[^a-zA-Z0-9._-]", "_")
                    : ("achour_diag_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".txt");
            if (!safeName.toLowerCase(Locale.ROOT).endsWith(".txt")) {
                safeName += ".txt";
            }
            byte[] data = (content != null ? content : "").getBytes(StandardCharsets.UTF_8);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = appContext.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream os = appContext.getContentResolver().openOutputStream(uri)) {
                        if (os != null) {
                            os.write(data);
                            os.flush();
                            res.put("ok", true);
                            res.put("path", "Downloads/" + safeName);
                            return res.toString();
                        }
                    }
                }
            }

            File dir = appContext.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) {
                dir = new File(appContext.getFilesDir(), "diagnostics");
            }
            if (!dir.exists()) {
                dir.mkdirs();
            }
            File outFile = new File(dir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(data);
                fos.flush();
            }
            res.put("ok", true);
            res.put("path", outFile.getAbsolutePath());
            return res.toString();
        } catch (Exception e) {
            try {
                res.put("ok", false);
                res.put("error", sanitizeText(e.getMessage()));
            } catch (Exception ignored) {
            }
            return res.toString();
        }
    }
}
