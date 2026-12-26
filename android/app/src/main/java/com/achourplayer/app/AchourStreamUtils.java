package com.achourplayer.app;

import android.media.MediaCodecInfo.CodecCapabilities;
import android.media.MediaCodecInfo.CodecProfileLevel;
import android.media.MediaCodecInfo.VideoCapabilities;
import android.media.MediaCodecList;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import android.util.Pair;

import androidx.media3.common.ColorInfo;
import androidx.media3.common.Format;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.exoplayer.ExoPlaybackException;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo;
import androidx.media3.exoplayer.mediacodec.MediaCodecRenderer;
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector;
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import okhttp3.HttpUrl;
import okhttp3.Interceptor;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * Shared stream detection, HTTP header normalization, redirect/Content-Type inspection,
 * API-25-safe MediaCodec capability checks, and deep exception diagnostics for native Android IPTV playback.
 */
public final class AchourStreamUtils {

    private static final String TAG = "AchourStreamUtils";
    private static final int HEVC_PROFILE_MAIN10_HDR10_PLUS = 0x2000;

    public static final String KIND_AUTO = "auto";
    public static final String KIND_HLS = "hls";
    public static final String KIND_PROGRESSIVE = "progressive";
    public static final String KIND_DASH = "dash";
    public static final String KIND_SS = "ss";
    public static final String KIND_RTSP = "rtsp";
    public static final String KIND_RTMP = "rtmp";
    public static final String KIND_AMBIGUOUS = "ambiguous";

    public static boolean isFireTvStick4K1stGen() {
        String model = Build.MODEL != null ? Build.MODEL.toUpperCase(Locale.ROOT) : "";
        String device = Build.DEVICE != null ? Build.DEVICE.toLowerCase(Locale.ROOT) : "";
        String hardware = Build.HARDWARE != null ? Build.HARDWARE.toLowerCase(Locale.ROOT) : "";
        return "AFTMM".equals(model) || device.contains("mantis") || hardware.contains("mt8695");
    }

    public static boolean isAmazonFireTv() {
        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.toLowerCase(Locale.ROOT) : "";
        String model = Build.MODEL != null ? Build.MODEL.toUpperCase(Locale.ROOT) : "";
        String device = Build.DEVICE != null ? Build.DEVICE.toLowerCase(Locale.ROOT) : "";
        String hardware = Build.HARDWARE != null ? Build.HARDWARE.toLowerCase(Locale.ROOT) : "";
        return manufacturer.contains("amazon")
                || model.startsWith("AFT")
                || device.contains("mantis")
                || device.contains("sheldon")
                || device.contains("raven")
                || hardware.contains("mt8695")
                || hardware.contains("amlogic");
    }

    public static boolean isLegacyFireTvOrApi25() {
        return isAmazonFireTv() || isFireTvStick4K1stGen() || Build.VERSION.SDK_INT <= 25;
    }

    public static String redactUrlForLog(String url) {
        if (url == null || url.trim().isEmpty()) return "<empty>";
        try {
            Uri uri = Uri.parse(url.trim());
            String scheme = uri.getScheme() != null ? uri.getScheme() : "";
            String host = uri.getHost() != null ? uri.getHost() : "";
            String path = uri.getLastPathSegment();
            String ext = "";
            if (path != null) {
                int dot = path.lastIndexOf('.');
                if (dot >= 0 && dot < path.length() - 1) {
                    ext = path.substring(dot).toLowerCase(Locale.ROOT);
                    if (ext.length() > 8) ext = "";
                }
            }
            if (host.isEmpty()) {
                return scheme.isEmpty() ? "<redacted>" : (scheme + "://<redacted>" + ext);
            }
            return (scheme.isEmpty() ? "" : scheme + "://") + host + "/..." + ext;
        } catch (Exception ignored) {
            return "<redacted>";
        }
    }

    private static final int MAX_REMEMBERED_STREAM_STAGES = 64;
    private static final long REMEMBERED_STAGE_TTL_MS = 6L * 60L * 60L * 1000L;

    private static final class StageEntry {
        final int stage;
        final long savedAtMs;

        StageEntry(int stage, long savedAtMs) {
            this.stage = stage;
            this.savedAtMs = savedAtMs;
        }

        boolean isValid(long nowMs) {
            return stage > 0 && nowMs - savedAtMs <= REMEMBERED_STAGE_TTL_MS;
        }
    }

    private static final Map<String, StageEntry> rememberedVideoStageByUrl =
            new LinkedHashMap<String, StageEntry>(MAX_REMEMBERED_STREAM_STAGES, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, StageEntry> eldest) {
                    return size() > MAX_REMEMBERED_STREAM_STAGES;
                }
            };
    private static final Map<String, StageEntry> rememberedAudioStageByUrl =
            new LinkedHashMap<String, StageEntry>(MAX_REMEMBERED_STREAM_STAGES, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, StageEntry> eldest) {
                    return size() > MAX_REMEMBERED_STREAM_STAGES;
                }
            };

    public static int getRememberedVideoStage(String url) {
        if (url == null || isLegacyFireTvOrApi25()) return 0;
        String key = url.trim();
        if (key.isEmpty()) return 0;
        long now = System.currentTimeMillis();
        synchronized (rememberedVideoStageByUrl) {
            StageEntry entry = rememberedVideoStageByUrl.get(key);
            if (entry == null) return 0;
            if (!entry.isValid(now)) {
                rememberedVideoStageByUrl.remove(key);
                return 0;
            }
            return entry.stage;
        }
    }

    public static void rememberVideoStage(String url, int stage) {
        if (url == null || stage <= 0) return;
        String key = url.trim();
        if (key.isEmpty()) return;
        long now = System.currentTimeMillis();
        synchronized (rememberedVideoStageByUrl) {
            StageEntry existing = rememberedVideoStageByUrl.get(key);
            if (existing == null || !existing.isValid(now) || stage >= existing.stage) {
                rememberedVideoStageByUrl.put(key, new StageEntry(stage, now));
            }
        }
    }

    public static int getRememberedAudioStage(String url) {
        if (url == null) return 0;
        String key = url.trim();
        if (key.isEmpty()) return 0;
        long now = System.currentTimeMillis();
        synchronized (rememberedAudioStageByUrl) {
            StageEntry entry = rememberedAudioStageByUrl.get(key);
            if (entry == null) return 0;
            if (!entry.isValid(now)) {
                rememberedAudioStageByUrl.remove(key);
                return 0;
            }
            return entry.stage;
        }
    }

    public static void rememberAudioStage(String url, int stage) {
        if (url == null || stage <= 0) return;
        String key = url.trim();
        if (key.isEmpty()) return;
        long now = System.currentTimeMillis();
        synchronized (rememberedAudioStageByUrl) {
            StageEntry existing = rememberedAudioStageByUrl.get(key);
            if (existing == null || !existing.isValid(now) || stage >= existing.stage) {
                rememberedAudioStageByUrl.put(key, new StageEntry(stage, now));
            }
        }
    }

    private AchourStreamUtils() {}

    public static final class NormalizedHeaders {
        public final String userAgent;
        public final Map<String, String> propertiesWithoutUserAgent;

        public NormalizedHeaders(String userAgent, Map<String, String> propertiesWithoutUserAgent) {
            this.userAgent = userAgent;
            this.propertiesWithoutUserAgent = propertiesWithoutUserAgent;
        }
    }

    public static NormalizedHeaders normalizeHeaders(Map<String, String> rawHeaders, String defaultUserAgent) {
        Map<String, String> caseInsensitive = new LinkedHashMap<>();
        Map<String, String> canonicalKeys = new LinkedHashMap<>();

        if (rawHeaders != null) {
            for (Map.Entry<String, String> entry : rawHeaders.entrySet()) {
                if (entry.getKey() == null || entry.getValue() == null) continue;
                String key = entry.getKey().trim();
                String val = entry.getValue().trim();
                if (key.isEmpty() || val.isEmpty()) continue;
                String lower = key.toLowerCase(Locale.ROOT);
                canonicalKeys.put(lower, key);
                caseInsensitive.put(lower, val);
            }
        }

        String effectiveUa = caseInsensitive.get("user-agent");
        if (effectiveUa == null || effectiveUa.isEmpty()) {
            effectiveUa = defaultUserAgent != null && !defaultUserAgent.trim().isEmpty()
                    ? defaultUserAgent.trim()
                    : "VLC/3.0.18 LibVLC/3.0.18";
        }

        Map<String, String> extraProps = new LinkedHashMap<>();
        for (Map.Entry<String, String> entry : caseInsensitive.entrySet()) {
            String lower = entry.getKey();
            if ("user-agent".equals(lower)) {
                continue;
            }
            String outKey = canonicalKeys.getOrDefault(lower, lower);
            extraProps.put(outKey, entry.getValue());
        }
        return new NormalizedHeaders(effectiveUa, extraProps);
    }

    public static String detectStreamTypeFromUrl(String url) {
        if (url == null || url.trim().isEmpty()) return KIND_AMBIGUOUS;
        String lowerUrl = url.trim().toLowerCase(Locale.ROOT);

        if (lowerUrl.startsWith("rtsp://") || lowerUrl.startsWith("rtsps://")) {
            return KIND_RTSP;
        }
        if (lowerUrl.startsWith("rtmp://") || lowerUrl.startsWith("rtmps://")) {
            return KIND_RTMP;
        }

        int queryIdx = lowerUrl.indexOf('?');
        String pathOnly = queryIdx >= 0 ? lowerUrl.substring(0, queryIdx) : lowerUrl;
        String queryOnly = queryIdx >= 0 ? lowerUrl.substring(queryIdx + 1) : "";

        if (pathOnly.endsWith(".m3u8")
                || lowerUrl.contains(".m3u8")
                || lowerUrl.contains("smil:")
                || queryOnly.contains("output=hls")
                || queryOnly.contains("output=m3u8")
                || queryOnly.contains("type=m3u8")
                || queryOnly.contains("type=hls")
                || queryOnly.contains("format=hls")
                || queryOnly.contains("format=m3u8")
                || queryOnly.contains("protocol=hls")
                || queryOnly.contains("ext=m3u8")) {
            return KIND_HLS;
        }

        if (pathOnly.endsWith(".mpd") || lowerUrl.contains(".mpd")) {
            return KIND_DASH;
        }
        if (pathOnly.endsWith(".ism") || pathOnly.endsWith(".isml") || pathOnly.endsWith(".ism/manifest")) {
            return KIND_SS;
        }
        if (pathOnly.endsWith(".mp4")
                || pathOnly.endsWith(".mkv")
                || pathOnly.endsWith(".avi")
                || pathOnly.endsWith(".mov")
                || pathOnly.endsWith(".webm")
                || pathOnly.endsWith(".flv")
                || pathOnly.endsWith(".m4v")
                || pathOnly.endsWith(".wmv")) {
            return KIND_PROGRESSIVE;
        }

        // Raw .ts or extensionless IPTV endpoint may actually serve TS OR redirect/respond as HLS M3U8.
        return KIND_AMBIGUOUS;
    }

    public static String detectStreamTypeFromHttp(String finalUrl, String contentType, String bodyPrefix) {
        String ct = contentType != null ? contentType.toLowerCase(Locale.ROOT) : "";
        if (ct.contains("mpegurl") || ct.contains("vnd.apple.mpegurl") || ct.contains("x-mpegurl")) {
            return KIND_HLS;
        }
        if (ct.contains("dash+xml")) {
            return KIND_DASH;
        }
        if (ct.contains("ms-sstr") || ct.contains("vnd.ms-sstr")) {
            return KIND_SS;
        }

        if (bodyPrefix != null && !bodyPrefix.isEmpty()) {
            String trimmed = bodyPrefix.trim();
            if (trimmed.startsWith("#EXTM3U") || trimmed.contains("#EXT-X-")) {
                return KIND_HLS;
            }
            if (trimmed.startsWith("<?xml") && trimmed.contains("<MPD")) {
                return KIND_DASH;
            }
        }

        String urlKind = detectStreamTypeFromUrl(finalUrl);
        if (!KIND_AMBIGUOUS.equals(urlKind)) {
            return urlKind;
        }

        if (ct.contains("mp2t") || ct.contains("video/mpeg")) {
            return KIND_PROGRESSIVE;
        }
        if (bodyPrefix != null && !bodyPrefix.isEmpty() && bodyPrefix.charAt(0) == 0x47) {
            return KIND_PROGRESSIVE;
        }

        return KIND_AMBIGUOUS;
    }

    public static boolean isMediaSegmentUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(url);
            String path = uri.getPath();
            if (path == null) return false;
            String lower = path.toLowerCase(Locale.ROOT);
            return lower.endsWith(".ts")
                    || lower.endsWith(".m4s")
                    || lower.endsWith(".mp4")
                    || lower.endsWith(".m4a")
                    || lower.endsWith(".aac")
                    || lower.endsWith(".key")
                    || lower.endsWith(".vtt")
                    || lower.endsWith(".webvtt")
                    || lower.endsWith(".sub");
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isDifferentHlsSubPlaylistUrl(String failedUrl, String mainPlaylistUrl) {
        if (failedUrl == null || mainPlaylistUrl == null) return false;
        String fTrim = failedUrl.trim();
        String mTrim = mainPlaylistUrl.trim();
        if (fTrim.isEmpty() || mTrim.isEmpty()) return false;
        try {
            Uri f = Uri.parse(fTrim);
            Uri m = Uri.parse(mTrim);
            String fp = f.getPath() != null ? f.getPath().toLowerCase(Locale.ROOT) : "";
            String mp = m.getPath() != null ? m.getPath().toLowerCase(Locale.ROOT) : "";
            if (!fp.endsWith(".m3u8")) return false;
            String fh = f.getHost() != null ? f.getHost().toLowerCase(Locale.ROOT) : "";
            String mh = m.getHost() != null ? m.getHost().toLowerCase(Locale.ROOT) : "";
            return !fp.equals(mp) || (!fh.isEmpty() && !mh.isEmpty() && !fh.equals(mh));
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isLikelyXtreamUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(url);
            String path = uri.getPath();
            if (path == null) return false;
            String lower = path.toLowerCase(Locale.ROOT);
            if (lower.contains("/live/") || lower.contains("/movie/") || lower.contains("/series/")) {
                String[] segments = path.split("/");
                if (segments.length >= 4) {
                    return true;
                }
            }
            String query = uri.getQuery();
            if (query != null) {
                String lowerQuery = query.toLowerCase(Locale.ROOT);
                if (lowerQuery.contains("username=") && lowerQuery.contains("password=")) {
                    return true;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    public static String buildAlternateStreamUrl(String url) {
        if (url == null || url.trim().isEmpty()) return null;
        if (!isLikelyXtreamUrl(url)) return null;
        try {
            Uri uri = Uri.parse(url);
            String path = uri.getPath();
            if (path == null) return null;

            String lowerPath = path.toLowerCase(Locale.ROOT);
            String newPath;
            if (lowerPath.endsWith(".ts")) {
                newPath = path.substring(0, path.length() - 3) + ".m3u8";
            } else if (lowerPath.endsWith(".m3u8")) {
                newPath = path.substring(0, path.length() - 5) + ".ts";
            } else {
                return null;
            }

            return uri.buildUpon()
                    .encodedPath(Uri.encode(newPath, "/"))
                    .build()
                    .toString();
        } catch (Exception ignored) {
            return null;
        }
    }

    /**
     * Thread-safe passive HTTP inspector attached via OkHttpClient.newBuilder().addInterceptor(...)
     * so connection pools stay shared while zero extra connections are opened (safe for max_connections=1).
     */
    public static final class StreamProbeTracker implements Interceptor {
        public interface OnKindProbedListener {
            void onKindProbed(int generation, String detectedKind, String finalUrl, String contentType);
        }

        public interface OnHttpResponseListener {
            void onHttpResponse(
                    int generation,
                    String requestUrl,
                    String finalUrl,
                    int statusCode,
                    String contentType,
                    String protocol,
                    String connectionHeader,
                    int redirectCount,
                    java.util.List<String> redirectChain,
                    String detectedKind
            );
        }

        private static final class QueryRetryMarker {
            static final QueryRetryMarker INSTANCE = new QueryRetryMarker();
        }

        private final Object stateLock = new Object();
        public volatile int activeGeneration = 0;
        public volatile boolean allowBodyPeek = false;
        public volatile boolean allowHlsSameOriginQueryFallback = false;
        public volatile int lastHttpStatus = 0;
        public volatile long lastHttp2xxAtMs = 0L;
        public volatile int http2xxCount = 0;
        public volatile String lastFinalUrl = "";
        public volatile String lastContentType = "";
        public volatile String lastDetectedKind = KIND_AMBIGUOUS;
        private volatile String manifestScheme = "";
        private volatile String manifestHost = "";
        private volatile int manifestPort = -1;
        private volatile String manifestQueryString = "";
        private volatile String manifestUrlNoQuery = "";
        private volatile OnKindProbedListener onKindProbedListener = null;
        private volatile OnHttpResponseListener onHttpResponseListener = null;

        public void setOnKindProbedListener(OnKindProbedListener listener) {
            this.onKindProbedListener = listener;
        }

        public void setOnHttpResponseListener(OnHttpResponseListener listener) {
            this.onHttpResponseListener = listener;
        }

        public void reset() {
            reset(activeGeneration, false, false);
        }

        public void reset(int generation) {
            reset(generation, false, false);
        }

        public void reset(int generation, boolean allowBodyPeek) {
            reset(generation, allowBodyPeek, false);
        }

        public void reset(int generation, boolean allowBodyPeek, boolean allowHlsSameOriginQueryFallback) {
            synchronized (stateLock) {
                this.activeGeneration = generation;
                this.allowBodyPeek = allowBodyPeek;
                this.allowHlsSameOriginQueryFallback = allowHlsSameOriginQueryFallback;
                this.lastHttpStatus = 0;
                this.lastHttp2xxAtMs = 0L;
                this.http2xxCount = 0;
                this.lastFinalUrl = "";
                this.lastContentType = "";
                this.lastDetectedKind = KIND_AMBIGUOUS;
                this.manifestScheme = "";
                this.manifestHost = "";
                this.manifestPort = -1;
                this.manifestQueryString = "";
                this.manifestUrlNoQuery = "";
            }
        }

        @Override
        public Response intercept(Chain chain) throws IOException {
            Request request = chain.request();
            Integer reqGen = request.tag(Integer.class);
            Response response = chain.proceed(request);
            try {
                if (reqGen != null && (reqGen <= 0 || reqGen != activeGeneration)) {
                    return response;
                }

                // Scoped HLS same-origin query-token fallback:
                // Only triggers if an HLS sub-playlist or media segment without query params fails with 401/403/404,
                // matches the exact scheme/host/port of a 2xx manifest in this same generation, and has not retried yet.
                int initialCode = response.code();
                if (allowHlsSameOriginQueryFallback
                        && (initialCode == 401 || initialCode == 403 || initialCode == 404)
                        && request.tag(QueryRetryMarker.class) == null) {
                    HttpUrl reqHttpUrl = request.url();
                    String existingQuery = reqHttpUrl.encodedQuery();
                    String savedScheme;
                    String savedHost;
                    int savedPort;
                    String savedQuery;
                    String savedManifestBase;
                    synchronized (stateLock) {
                        savedScheme = manifestScheme;
                        savedHost = manifestHost;
                        savedPort = manifestPort;
                        savedQuery = manifestQueryString;
                        savedManifestBase = manifestUrlNoQuery;
                    }
                    String reqNoQuery = reqHttpUrl.newBuilder().query(null).build().toString();
                    boolean isEmptyQuery = existingQuery == null || existingQuery.isEmpty();
                    boolean isSameOrigin = !savedHost.isEmpty()
                            && savedScheme.equalsIgnoreCase(reqHttpUrl.scheme())
                            && savedHost.equalsIgnoreCase(reqHttpUrl.host())
                            && savedPort == reqHttpUrl.port();
                    String reqPathLower = reqHttpUrl.encodedPath().toLowerCase(Locale.ROOT);
                    boolean isHlsSubResource = isMediaSegmentUrl(reqHttpUrl.toString())
                            || reqPathLower.endsWith(".m3u8")
                            || (!savedManifestBase.isEmpty() && !savedManifestBase.equals(reqNoQuery));
                    if (isEmptyQuery && isSameOrigin && !savedQuery.isEmpty() && isHlsSubResource) {
                        HttpUrl retryUrl = reqHttpUrl.newBuilder()
                                .encodedQuery(savedQuery)
                                .build();
                        Request retryRequest = request.newBuilder()
                                .url(retryUrl)
                                .tag(QueryRetryMarker.class, QueryRetryMarker.INSTANCE)
                                .build();
                        Log.d(TAG, "[HLS_QUERY_RETRY] status=" + initialCode
                                + " url=" + redactUrlForLog(reqHttpUrl.toString()));
                        response.close();
                        response = chain.proceed(retryRequest);
                        if (reqGen != null && (reqGen <= 0 || reqGen != activeGeneration)) {
                            return response;
                        }
                    }
                }

                String finalUrl = response.request().url().toString();
                String contentType = response.header("Content-Type", "");
                String safeContentType = contentType != null ? contentType : "";
                int code = response.code();
                boolean isSegment = isMediaSegmentUrl(finalUrl);
                String lowerCtForManifest = safeContentType.toLowerCase(Locale.ROOT);
                boolean isManifestResponse = code >= 200 && code < 300
                        && !isSegment
                        && (lowerCtForManifest.contains("mpegurl")
                        || response.request().url().encodedPath().toLowerCase(Locale.ROOT).endsWith(".m3u8"));

                boolean shouldInspectKind;
                boolean canPeekBody;
                synchronized (stateLock) {
                    if (reqGen != null && (reqGen <= 0 || reqGen != activeGeneration)) {
                        return response;
                    }
                    boolean isSubPlaylistFail = code >= 400
                            && !isSegment
                            && !lastFinalUrl.isEmpty()
                            && isDifferentHlsSubPlaylistUrl(finalUrl, lastFinalUrl);
                    if (!isSubPlaylistFail) {
                        lastHttpStatus = code;
                        if (code >= 200 && code < 400) {
                            lastHttp2xxAtMs = System.currentTimeMillis();
                            http2xxCount++;
                        }
                        if (!isSegment || lastFinalUrl.isEmpty()) {
                            lastFinalUrl = finalUrl;
                            lastContentType = safeContentType;
                        }
                    }
                    if (allowHlsSameOriginQueryFallback && isManifestResponse) {
                        HttpUrl finalHttpUrl = response.request().url();
                        String encQuery = finalHttpUrl.encodedQuery();
                        if (encQuery != null && !encQuery.isEmpty() && encQuery.length() <= 512) {
                            manifestScheme = finalHttpUrl.scheme();
                            manifestHost = finalHttpUrl.host();
                            manifestPort = finalHttpUrl.port();
                            manifestQueryString = encQuery;
                            manifestUrlNoQuery = finalHttpUrl.newBuilder().query(null).build().toString();
                        }
                    }
                    shouldInspectKind = !isSubPlaylistFail && KIND_AMBIGUOUS.equals(lastDetectedKind);
                    canPeekBody = allowBodyPeek && shouldInspectKind;
                }

                OnHttpResponseListener httpListener = this.onHttpResponseListener;
                if (httpListener != null) {
                    try {
                        java.util.List<String> hops = new java.util.ArrayList<>();
                        int redirectCount = 0;
                        Response prior = response.priorResponse();
                        while (prior != null && redirectCount < 8) {
                            redirectCount++;
                            String hopUrl = prior.request().url().toString();
                            String loc = prior.header("Location", "");
                            hops.add(prior.code() + " " + hopUrl + (loc != null && !loc.isEmpty() ? " -> " + loc : ""));
                            prior = prior.priorResponse();
                        }
                        java.util.Collections.reverse(hops);
                        String proto = response.protocol() != null ? response.protocol().toString() : "";
                        String respConn = response.header("Connection", "");
                        int evGen = reqGen != null ? reqGen : activeGeneration;
                        httpListener.onHttpResponse(
                                evGen,
                                request.url().toString(),
                                finalUrl,
                                code,
                                safeContentType,
                                proto,
                                respConn != null ? respConn : "",
                                redirectCount,
                                hops,
                                lastDetectedKind
                        );
                    } catch (Exception ignored) {
                    }
                }

                if (!shouldInspectKind) {
                    return response;
                }

                String prefix = "";
                String lowerFinal = finalUrl.toLowerCase(Locale.ROOT);
                String lowerCt = safeContentType.toLowerCase(Locale.ROOT);
                boolean alreadyKnownBinaryMedia = isSegment
                        || lowerFinal.endsWith(".mkv")
                        || lowerCt.contains("video/mp4")
                        || lowerCt.contains("video/x-matroska")
                        || lowerCt.contains("audio/");

                // Restrict synchronous 96-byte body peeking strictly to ambiguous public M3U streams
                // so Xtream, Stalker, VOD, and explicit HLS URLs never incur extra response buffering latency.
                boolean needPeek = canPeekBody
                        && response.isSuccessful()
                        && !alreadyKnownBinaryMedia
                        && (!lowerCt.contains("mpegurl") && !lowerCt.contains("mp2t"));

                if (needPeek) {
                    ResponseBody body = response.body();
                    if (body != null) {
                        try {
                            ResponseBody peeked = response.peekBody(96);
                            byte[] bytes = peeked.bytes();
                            if (bytes.length > 0) {
                                StringBuilder sb = new StringBuilder(bytes.length);
                                for (byte b : bytes) {
                                    sb.append((char) (b & 0xFF));
                                }
                                prefix = sb.toString();
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }

                String resolvedNow = null;
                String notifyUrl = finalUrl;
                String notifyCt = safeContentType;
                int notifyGen = 0;

                synchronized (stateLock) {
                    if (reqGen != null && (reqGen <= 0 || reqGen != activeGeneration)) {
                        return response;
                    }
                    if (KIND_AMBIGUOUS.equals(lastDetectedKind)) {
                        String detected = detectStreamTypeFromHttp(finalUrl, safeContentType, prefix);
                        if (!KIND_AMBIGUOUS.equals(detected)) {
                            if (isSegment && KIND_PROGRESSIVE.equals(detected)
                                    && (lowerFinal.contains(".m3u8")
                                    || lastFinalUrl.toLowerCase(Locale.ROOT).contains(".m3u8")
                                    || (!lastFinalUrl.isEmpty() && !lastFinalUrl.equals(finalUrl)))) {
                                // TS/media segment within an active playlist; do not misclassify HLS as progressive
                            } else {
                                lastDetectedKind = detected;
                                resolvedNow = detected;
                                notifyUrl = lastFinalUrl;
                                notifyCt = lastContentType;
                                notifyGen = reqGen != null ? reqGen : activeGeneration;
                            }
                        }
                    }
                }

                OnKindProbedListener listener = this.onKindProbedListener;
                if (resolvedNow != null && listener != null && notifyGen > 0) {
                    listener.onKindProbed(notifyGen, resolvedNow, notifyUrl, notifyCt);
                }
            } catch (Exception e) {
                Log.w(TAG, "StreamProbeTracker inspect error: " + e.getMessage());
            }
            return response;
        }
    }

    public static final class ErrorDiagnostics {
        public final String errorCodeName;
        public final String errorMessage;
        public final String causeChain;
        public final String failedRenderer;
        public final int httpStatus;

        public ErrorDiagnostics(
                String errorCodeName,
                String errorMessage,
                String causeChain,
                String failedRenderer,
                int httpStatus
        ) {
            this.errorCodeName = errorCodeName;
            this.errorMessage = errorMessage;
            this.causeChain = causeChain;
            this.failedRenderer = failedRenderer;
            this.httpStatus = httpStatus;
        }
    }

    public static ErrorDiagnostics inspectPlaybackException(PlaybackException error) {
        if (error == null) {
            return new ErrorDiagnostics("", "", "", "", 0);
        }

        String codeName = error.getErrorCodeName();
        String msg = error.getMessage() != null ? error.getMessage() : "";
        String failedRenderer = "";
        int httpStatus = 0;

        if (error instanceof ExoPlaybackException) {
            ExoPlaybackException exoErr = (ExoPlaybackException) error;
            String rType = exoErr.type == ExoPlaybackException.TYPE_RENDERER
                    ? "RENDERER"
                    : (exoErr.type == ExoPlaybackException.TYPE_SOURCE
                    ? "SOURCE"
                    : (exoErr.type == ExoPlaybackException.TYPE_UNEXPECTED ? "UNEXPECTED" : "REMOTE"));
            String rName = exoErr.rendererName != null ? exoErr.rendererName : "";
            Format rFmt = exoErr.rendererFormat;
            String fmtDesc = rFmt != null
                    ? ((rFmt.sampleMimeType != null ? rFmt.sampleMimeType : "")
                    + (rFmt.codecs != null ? "/" + rFmt.codecs : ""))
                    : "";
            if (!rName.isEmpty() || !fmtDesc.isEmpty()) {
                failedRenderer = rType + ":" + rName + "#" + exoErr.rendererIndex
                        + (fmtDesc.isEmpty() ? "" : "(" + fmtDesc + ")");
            } else {
                failedRenderer = rType;
            }
        }

        StringBuilder chain = new StringBuilder();
        Throwable cur = error;
        int depth = 0;
        while (cur != null && depth < 8) {
            if (depth > 0) chain.append(" -> ");
            chain.append(cur.getClass().getSimpleName());

            if (cur instanceof HttpDataSource.InvalidResponseCodeException) {
                HttpDataSource.InvalidResponseCodeException httpEx =
                        (HttpDataSource.InvalidResponseCodeException) cur;
                httpStatus = httpEx.responseCode;
                chain.append("[HTTP ").append(httpStatus).append("]");
            } else if (cur instanceof MediaCodecRenderer.DecoderInitializationException) {
                MediaCodecRenderer.DecoderInitializationException decEx =
                        (MediaCodecRenderer.DecoderInitializationException) cur;
                chain.append("[mime=").append(decEx.mimeType)
                        .append(",codec=").append(decEx.codecInfo != null ? decEx.codecInfo.name : "null")
                        .append(",diag=").append(decEx.diagnosticInfo).append("]");
            } else if (cur instanceof AudioSink.InitializationException) {
                AudioSink.InitializationException sinkEx = (AudioSink.InitializationException) cur;
                chain.append("[audioSinkState=").append(sinkEx.audioTrackState)
                        .append(",recoverable=").append(sinkEx.isRecoverable).append("]");
            } else if (cur instanceof AudioSink.WriteException) {
                AudioSink.WriteException writeEx = (AudioSink.WriteException) cur;
                chain.append("[audioWriteErr=").append(writeEx.errorCode)
                        .append(",recoverable=").append(writeEx.isRecoverable).append("]");
            }

            String m = cur.getMessage();
            if (m != null && !m.isEmpty()) {
                chain.append(": ").append(m);
            }

            Throwable next = cur.getCause();
            if (next == cur) break;
            cur = next;
            depth++;
        }

        return new ErrorDiagnostics(codeName, msg, chain.toString(), failedRenderer, httpStatus);
    }

    public static String buildThrowableChain(Throwable throwable) {
        if (throwable == null) return "";
        StringBuilder sb = new StringBuilder();
        Throwable cur = throwable;
        int depth = 0;
        while (cur != null && depth < 6) {
            if (depth > 0) sb.append(" -> ");
            sb.append(cur.getClass().getSimpleName());
            if (cur instanceof HttpDataSource.InvalidResponseCodeException) {
                sb.append("[HTTP ").append(((HttpDataSource.InvalidResponseCodeException) cur).responseCode).append("]");
            }
            if (cur.getMessage() != null && !cur.getMessage().isEmpty()) {
                sb.append(": ").append(cur.getMessage());
            }
            Throwable next = cur.getCause();
            if (next == cur) break;
            cur = next;
            depth++;
        }
        return sb.toString();
    }

    public static boolean isDecoderErrorCode(int errorCode) {
        return errorCode == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED
                || errorCode == PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED
                || errorCode == PlaybackException.ERROR_CODE_DECODING_FAILED
                || errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES
                || errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED
                || errorCode == PlaybackException.ERROR_CODE_DECODING_RESOURCES_RECLAIMED
                || errorCode == PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED
                || errorCode == PlaybackException.ERROR_CODE_AUDIO_TRACK_WRITE_FAILED;
    }

    public static boolean isAudioError(PlaybackException error) {
        if (error == null) return false;
        if (error.errorCode == PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED
                || error.errorCode == PlaybackException.ERROR_CODE_AUDIO_TRACK_WRITE_FAILED) {
            return true;
        }
        if (error instanceof ExoPlaybackException) {
            ExoPlaybackException exoErr = (ExoPlaybackException) error;
            if (exoErr.rendererFormat != null && MimeTypes.isAudio(exoErr.rendererFormat.sampleMimeType)) {
                return true;
            }
            if (exoErr.rendererName != null
                    && exoErr.rendererName.toLowerCase(Locale.ROOT).contains("audio")) {
                return true;
            }
        }
        Throwable cur = error;
        int depth = 0;
        while (cur != null && depth < 8) {
            if (cur instanceof AudioSink.InitializationException
                    || cur instanceof AudioSink.WriteException
                    || cur instanceof AudioSink.ConfigurationException) {
                return true;
            }
            if (cur instanceof MediaCodecRenderer.DecoderInitializationException) {
                String mime = ((MediaCodecRenderer.DecoderInitializationException) cur).mimeType;
                if (mime != null && MimeTypes.isAudio(mime)) {
                    return true;
                }
            }
            Throwable next = cur.getCause();
            if (next == cur) break;
            cur = next;
            depth++;
        }
        return false;
    }

    public static boolean isVideoError(PlaybackException error) {
        if (error == null) return false;
        if (error instanceof ExoPlaybackException) {
            ExoPlaybackException exoErr = (ExoPlaybackException) error;
            if (exoErr.rendererFormat != null && MimeTypes.isVideo(exoErr.rendererFormat.sampleMimeType)) {
                return true;
            }
            if (exoErr.rendererName != null
                    && exoErr.rendererName.toLowerCase(Locale.ROOT).contains("video")) {
                return true;
            }
        }
        Throwable cur = error;
        int depth = 0;
        while (cur != null && depth < 8) {
            if (cur instanceof MediaCodecRenderer.DecoderInitializationException) {
                String mime = ((MediaCodecRenderer.DecoderInitializationException) cur).mimeType;
                if (mime != null && MimeTypes.isVideo(mime)) {
                    return true;
                }
            }
            Throwable next = cur.getCause();
            if (next == cur) break;
            cur = next;
            depth++;
        }
        return false;
    }

    public static String extractInvalidHttpStatusUrl(PlaybackException error) {
        if (error == null) return "";
        Throwable cur = error;
        int depth = 0;
        while (cur != null && depth < 8) {
            if (cur instanceof HttpDataSource.InvalidResponseCodeException) {
                HttpDataSource.InvalidResponseCodeException httpEx =
                        (HttpDataSource.InvalidResponseCodeException) cur;
                if (httpEx.dataSpec != null && httpEx.dataSpec.uri != null) {
                    return httpEx.dataSpec.uri.toString();
                }
                return "";
            }
            Throwable next = cur.getCause();
            if (next == cur) break;
            cur = next;
            depth++;
        }
        return "";
    }

    public static String extractDecoderErrorMimeType(PlaybackException error) {
        if (error == null) return "";
        Throwable cur = error;
        int depth = 0;
        while (cur != null && depth < 8) {
            if (cur instanceof MediaCodecRenderer.DecoderInitializationException) {
                String mime = ((MediaCodecRenderer.DecoderInitializationException) cur).mimeType;
                if (mime != null && !mime.isEmpty()) {
                    return mime;
                }
            }
            Throwable next = cur.getCause();
            if (next == cur) break;
            cur = next;
            depth++;
        }
        if (error instanceof ExoPlaybackException) {
            ExoPlaybackException exoErr = (ExoPlaybackException) error;
            if (exoErr.rendererFormat != null
                    && exoErr.rendererFormat.sampleMimeType != null
                    && !exoErr.rendererFormat.sampleMimeType.isEmpty()) {
                return exoErr.rendererFormat.sampleMimeType;
            }
        }
        return "";
    }

    public static boolean isContainerOrManifestErrorCode(int errorCode) {
        return errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED
                || errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED
                || errorCode == PlaybackException.ERROR_CODE_PARSING_MANIFEST_UNSUPPORTED
                || errorCode == PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED
                || errorCode == PlaybackException.ERROR_CODE_IO_INVALID_HTTP_CONTENT_TYPE;
    }

    public static final class VideoCodecInspection {
        public final boolean hardwareAccelerated;
        public final boolean softwareOnly;
        public final boolean profileSupported;
        public final boolean sizeAndRateSupported;
        public final boolean colorFormatSupported;
        public final boolean compatible;
        public final String reason;
        public final String summary;

        public VideoCodecInspection(
                boolean hardwareAccelerated,
                boolean softwareOnly,
                boolean profileSupported,
                boolean sizeAndRateSupported,
                boolean colorFormatSupported,
                boolean compatible,
                String reason,
                String summary
        ) {
            this.hardwareAccelerated = hardwareAccelerated;
            this.softwareOnly = softwareOnly;
            this.profileSupported = profileSupported;
            this.sizeAndRateSupported = sizeAndRateSupported;
            this.colorFormatSupported = colorFormatSupported;
            this.compatible = compatible;
            this.reason = reason;
            this.summary = summary;
        }
    }

    public static boolean isTenBitVideoFormat(Format format) {
        if (format == null) return false;
        ColorInfo ci = format.colorInfo;
        if (ci != null && (ci.lumaBitdepth > 8 || ci.chromaBitdepth > 8)) {
            return true;
        }
        Pair<Integer, Integer> pl = MediaCodecUtil.getCodecProfileAndLevel(format);
        if (pl != null && pl.first != null) {
            int p = pl.first;
            if (MimeTypes.VIDEO_H265.equalsIgnoreCase(format.sampleMimeType)) {
                if (p == CodecProfileLevel.HEVCProfileMain10
                        || p == CodecProfileLevel.HEVCProfileMain10HDR10
                        || p == HEVC_PROFILE_MAIN10_HDR10_PLUS) {
                    return true;
                }
            } else if (MimeTypes.VIDEO_H264.equalsIgnoreCase(format.sampleMimeType)) {
                if (p == CodecProfileLevel.AVCProfileHigh10
                        || p == CodecProfileLevel.AVCProfileHigh422
                        || p == CodecProfileLevel.AVCProfileHigh444) {
                    return true;
                }
            }
        }
        if (format.codecs != null) {
            String c = format.codecs.toLowerCase(Locale.ROOT);
            return c.startsWith("hev1.2.") || c.startsWith("hvc1.2.") || c.startsWith("avc1.6e");
        }
        return false;
    }

    public static String formatVideoDetails(Format format) {
        if (format == null) return "null";
        String mime = format.sampleMimeType != null ? format.sampleMimeType : "?";
        String codecs = (format.codecs != null && !format.codecs.isEmpty()) ? format.codecs : "-";
        Pair<Integer, Integer> pl = MediaCodecUtil.getCodecProfileAndLevel(format);
        String profileStr = pl != null && pl.first != null ? ("0x" + Integer.toHexString(pl.first)) : "-";
        String levelStr = pl != null && pl.second != null ? ("0x" + Integer.toHexString(pl.second)) : "-";
        int bitDepth = isTenBitVideoFormat(format) ? 10 : 8;
        ColorInfo ci = format.colorInfo;
        String colorStr = ci != null
                ? ("cs=" + ci.colorSpace + ",cr=" + ci.colorRange + ",ct=" + ci.colorTransfer
                + ",luma=" + ci.lumaBitdepth + ",chroma=" + ci.chromaBitdepth
                + ",hdr=" + (ci.hdrStaticInfo != null && ci.hdrStaticInfo.length > 0))
                : "none";
        return "mime=" + mime
                + " codecs=" + codecs
                + " profile=" + profileStr
                + " level=" + levelStr
                + " bitDepth=" + bitDepth
                + " res=" + format.width + "x" + format.height
                + " fps=" + format.frameRate
                + " bitrate=" + format.bitrate
                + " color=(" + colorStr + ")";
    }

    public static boolean hasSoftwareVideoDecoder(String mimeType) {
        if (mimeType == null || mimeType.isEmpty()) return false;
        try {
            List<MediaCodecInfo> sw = MediaCodecSelector.PREFER_SOFTWARE.getDecoderInfos(mimeType, false, false);
            if (sw != null) {
                for (MediaCodecInfo info : sw) {
                    if (info == null || info.name == null) continue;
                    String lower = info.name.toLowerCase(Locale.ROOT);
                    if (info.softwareOnly
                            || lower.startsWith("omx.google.")
                            || lower.startsWith("c2.android.")
                            || lower.contains(".sw.")) {
                        return true;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private static android.media.MediaCodecInfo findSystemCodecInfo(String codecName) {
        if (codecName == null || codecName.isEmpty()) return null;
        try {
            MediaCodecList list = new MediaCodecList(MediaCodecList.ALL_CODECS);
            android.media.MediaCodecInfo[] infos = list.getCodecInfos();
            if (infos != null) {
                for (android.media.MediaCodecInfo info : infos) {
                    if (info != null && !info.isEncoder() && codecName.equalsIgnoreCase(info.getName())) {
                        return info;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static boolean isDecoderHardwareAcceleratedApi25Safe(
            MediaCodecInfo media3Info,
            android.media.MediaCodecInfo sysInfo,
            CodecCapabilities caps
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && sysInfo != null) {
            return sysInfo.isHardwareAccelerated();
        }
        if (media3Info != null && media3Info.hardwareAccelerated) {
            return true;
        }
        if (caps != null && caps.colorFormats != null) {
            boolean hasSurface = false;
            boolean hasVendorColor = false;
            for (int cf : caps.colorFormats) {
                if (cf == CodecCapabilities.COLOR_FormatSurface) {
                    hasSurface = true;
                } else if (cf >= 0x7F000000 && cf != CodecCapabilities.COLOR_FormatYUV420Flexible) {
                    hasVendorColor = true;
                }
            }
            String lowerName = media3Info != null && media3Info.name != null
                    ? media3Info.name.toLowerCase(Locale.ROOT)
                    : "";
            if ((hasSurface || hasVendorColor)
                    && !lowerName.startsWith("omx.google.")
                    && !lowerName.startsWith("c2.android.")) {
                return true;
            }
        }
        return false;
    }

    private static boolean isDecoderSoftwareOnlyApi25Safe(
            MediaCodecInfo media3Info,
            android.media.MediaCodecInfo sysInfo,
            boolean hwAccelerated
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && sysInfo != null) {
            return sysInfo.isSoftwareOnly();
        }
        if (media3Info != null && media3Info.softwareOnly) {
            return true;
        }
        if (!hwAccelerated && media3Info != null && media3Info.name != null) {
            String lower = media3Info.name.toLowerCase(Locale.ROOT);
            return lower.startsWith("omx.google.") || lower.startsWith("c2.android.") || lower.contains(".sw.");
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    public static VideoCodecInspection inspectVideoDecoder(MediaCodecInfo media3Info, Format format) {
        if (media3Info == null) {
            return new VideoCodecInspection(false, false, false, false, false, false, "null_codec", "null");
        }
        String mimeType = format != null && format.sampleMimeType != null
                ? format.sampleMimeType
                : media3Info.mimeType;

        android.media.MediaCodecInfo sysInfo = findSystemCodecInfo(media3Info.name);
        CodecCapabilities caps = media3Info.capabilities;
        if (caps == null && sysInfo != null && mimeType != null) {
            try {
                caps = sysInfo.getCapabilitiesForType(mimeType);
            } catch (Exception ignored) {
            }
        }

        boolean hw = isDecoderHardwareAcceleratedApi25Safe(media3Info, sysInfo, caps);
        boolean sw = isDecoderSoftwareOnlyApi25Safe(media3Info, sysInfo, hw);

        boolean profileSupported = true;
        boolean sizeAndRateSupported = true;
        boolean colorFormatSupported = true;
        StringBuilder reasons = new StringBuilder();
        StringBuilder colorFmtHex = new StringBuilder();
        String maxResSummary = "?";

        if (caps != null) {
            if (caps.colorFormats != null && caps.colorFormats.length > 0) {
                boolean foundSupportedColor = false;
                int limit = Math.min(caps.colorFormats.length, 6);
                for (int i = 0; i < caps.colorFormats.length; i++) {
                    int cf = caps.colorFormats[i];
                    if (i < limit) {
                        if (i > 0) colorFmtHex.append(",");
                        colorFmtHex.append("0x").append(Integer.toHexString(cf));
                    }
                    if (cf == CodecCapabilities.COLOR_FormatSurface
                            || cf == CodecCapabilities.COLOR_FormatYUV420Flexible
                            || cf == CodecCapabilities.COLOR_FormatYUV420Planar
                            || cf == CodecCapabilities.COLOR_FormatYUV420SemiPlanar
                            || cf >= 0x7F000000) {
                        foundSupportedColor = true;
                    }
                }
                colorFormatSupported = foundSupportedColor;
                if (!colorFormatSupported) {
                    reasons.append("no_yuv_or_surface_color;");
                }
            }

            VideoCapabilities vc = caps.getVideoCapabilities();
            if (vc != null) {
                maxResSummary = vc.getSupportedWidths().getUpper() + "x" + vc.getSupportedHeights().getUpper();
                if (format != null && format.width > 0 && format.height > 0) {
                    if (format.frameRate > 0f && format.frameRate <= 240f) {
                        sizeAndRateSupported = vc.areSizeAndRateSupported(format.width, format.height, format.frameRate);
                    } else {
                        sizeAndRateSupported = vc.isSizeSupported(format.width, format.height);
                    }
                    if (!sizeAndRateSupported) {
                        reasons.append("size_rate_unsupported(").append(format.width).append("x").append(format.height)
                                .append("@").append(format.frameRate).append(",max=").append(maxResSummary).append(");");
                    }
                }
            }

            if (format != null && caps.profileLevels != null && caps.profileLevels.length > 0) {
                Pair<Integer, Integer> targetPl = MediaCodecUtil.getCodecProfileAndLevel(format);
                boolean needsTenBit = isTenBitVideoFormat(format);
                boolean isHevc = MimeTypes.VIDEO_H265.equalsIgnoreCase(mimeType);
                boolean isAvc = MimeTypes.VIDEO_H264.equalsIgnoreCase(mimeType);

                if (needsTenBit && (isHevc || isAvc)) {
                    boolean supportsTenBit = false;
                    for (CodecProfileLevel pl : caps.profileLevels) {
                        if (isHevc && (pl.profile == CodecProfileLevel.HEVCProfileMain10
                                || pl.profile == CodecProfileLevel.HEVCProfileMain10HDR10
                                || pl.profile == HEVC_PROFILE_MAIN10_HDR10_PLUS)) {
                            supportsTenBit = true;
                            break;
                        } else if (isAvc && pl.profile == CodecProfileLevel.AVCProfileHigh10) {
                            supportsTenBit = true;
                            break;
                        }
                    }
                    if (!supportsTenBit) {
                        profileSupported = false;
                        reasons.append("10bit_profile_unsupported;");
                    }
                }

                if (profileSupported && targetPl != null && targetPl.first != null) {
                    int reqProfile = targetPl.first;
                    int reqLevel = targetPl.second != null ? targetPl.second : 0;
                    boolean matchedProfile = false;
                    boolean matchedLevel = false;
                    for (CodecProfileLevel pl : caps.profileLevels) {
                        if (pl.profile == reqProfile) {
                            matchedProfile = true;
                            if (reqLevel <= 0 || pl.level >= reqLevel) {
                                matchedLevel = true;
                                break;
                            }
                        }
                    }
                    if (!matchedProfile) {
                        profileSupported = false;
                        reasons.append("profile_unsupported(0x").append(Integer.toHexString(reqProfile)).append(");");
                    } else if (!matchedLevel) {
                        profileSupported = false;
                        reasons.append("level_unsupported(0x").append(Integer.toHexString(reqLevel)).append(");");
                    }
                }
            } else if (format != null && isTenBitVideoFormat(format) && sw) {
                // Google SW decoders on API 25 without declared 10-bit profileLevels only handle 8-bit
                profileSupported = false;
                reasons.append("sw_no_10bit_profile;");
            }
        }

        boolean compatible = profileSupported && sizeAndRateSupported && colorFormatSupported;
        String reasonStr = reasons.length() == 0 ? "ok" : reasons.toString();
        String summary = "name=" + media3Info.name
                + " hw=" + hw
                + " sw=" + sw
                + " max=" + maxResSummary
                + " colors=[" + colorFmtHex + "]"
                + " compat=" + compatible
                + " reason=" + reasonStr;
        return new VideoCodecInspection(
                hw,
                sw,
                profileSupported,
                sizeAndRateSupported,
                colorFormatSupported,
                compatible,
                reasonStr,
                summary
        );
    }

    public static boolean isCompatibleAudioMediaCodec(MediaCodecInfo media3Info, String mimeType, boolean legacyFireOs6OrOlder) {
        if (media3Info == null || media3Info.name == null) return false;
        String lower = media3Info.name.toLowerCase(Locale.ROOT);
        if (legacyFireOs6OrOlder && lower.startsWith("omx.mtk.audio")) {
            return false;
        }
        android.media.MediaCodecInfo sysInfo = findSystemCodecInfo(media3Info.name);
        CodecCapabilities caps = media3Info.capabilities;
        if (caps == null && sysInfo != null && mimeType != null) {
            try {
                caps = sysInfo.getCapabilitiesForType(mimeType);
            } catch (Exception ignored) {
            }
        }
        boolean isMp2OrMp1 = MimeTypes.AUDIO_MPEG_L2.equalsIgnoreCase(mimeType)
                || MimeTypes.AUDIO_MPEG_L1.equalsIgnoreCase(mimeType);
        if (isMp2OrMp1) {
            // Generic MP3 decoders (e.g. c2.android.mp3.decoder or OMX.google.mp3.decoder)
            // cannot decode MP2/MP1 audio (they produce silence or fail to sync).
            if (lower.contains("mp3")) {
                return false;
            }
            return caps != null;
        }
        return caps != null || media3Info.softwareOnly || lower.startsWith("omx.google.");
    }
}

