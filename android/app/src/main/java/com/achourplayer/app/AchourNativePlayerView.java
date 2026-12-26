package com.achourplayer.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.util.TypedValue;
import android.media.MediaFormat;
import android.view.LayoutInflater;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.widget.FrameLayout;

import androidx.annotation.Nullable;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ColorInfo;
import androidx.media3.common.DataReader;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.ParserException;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.StreamKey;
import androidx.media3.common.Timeline;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.ParsableByteArray;
import androidx.media3.common.util.Util;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.TransferListener;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DecoderReuseEvaluation;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.Renderer;
import androidx.media3.exoplayer.RendererCapabilities;
import androidx.media3.exoplayer.SeekParameters;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.audio.AudioCapabilities;
import androidx.media3.exoplayer.audio.AudioRendererEventListener;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.hls.DefaultHlsExtractorFactory;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.hls.playlist.DefaultHlsPlaylistParserFactory;
import androidx.media3.exoplayer.hls.playlist.HlsMediaPlaylist;
import androidx.media3.exoplayer.hls.playlist.HlsMultivariantPlaylist;
import androidx.media3.exoplayer.hls.playlist.HlsPlaylist;
import androidx.media3.exoplayer.hls.playlist.HlsPlaylistParserFactory;
import androidx.media3.exoplayer.mediacodec.MediaCodecAdapter;
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo;
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector;
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.LoadEventInfo;
import androidx.media3.exoplayer.source.MediaLoadData;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.exoplayer.upstream.DefaultBandwidthMeter;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy;
import androidx.media3.exoplayer.upstream.ParsingLoadable;
import androidx.media3.exoplayer.video.MediaCodecVideoRenderer;
import androidx.media3.exoplayer.video.VideoFrameMetadataListener;
import androidx.media3.exoplayer.video.VideoRendererEventListener;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.Extractor;
import androidx.media3.extractor.ExtractorInput;
import androidx.media3.extractor.ExtractorOutput;
import androidx.media3.extractor.ExtractorsFactory;
import androidx.media3.extractor.PositionHolder;
import androidx.media3.extractor.SeekMap;
import androidx.media3.extractor.TrackOutput;
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory;
import androidx.media3.extractor.ts.TsExtractor;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.CaptionStyleCompat;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;

import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.FfmpegLibrary;
import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.NextRenderersFactory;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletionService;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

import okhttp3.Call;
import okhttp3.ConnectionPool;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

public class AchourNativePlayerView extends FrameLayout {

    private static final String DIAG_TAG = "AchourLiveDiag";
    private static final int MAX_DIAG_EVENTS = 60;
    private static final int TS_SEARCH_BYTES = 1024 * 188;
    private static final int LIVE_TS_SEARCH_BYTES = 256 * 188;
    private static final long MIN_LIVE_NO_SIGNAL_MS = 19500L;
    private static final long LIVE_STARTUP_STAGE1_MS = 12000L;
    private static final long LIVE_STARTUP_STAGE2_MS = 8500L;
    private static final long LIVE_STARTUP_PROGRESS_EXTEND_MS = 3500L;
    private static final long LIVE_STARTUP_PROGRESS_STALL_MS = 10000L;
    private static final long LIVE_STARTUP_MAX_CEILING_MS = 38000L;
    private static final int MAX_STARTUP_AUTO_RECOVERIES = 1;
    private static final long[] BACKGROUND_RETRY_DELAYS_MS = {4000L, 8000L, 15000L, 25000L};

    private static final class TrackedCall {
        final int generation;
        final okhttp3.Call call;

        TrackedCall(int generation, okhttp3.Call call) {
            this.generation = generation;
            this.call = call;
        }
    }

    private ExoPlayer player;
    private String currentEngine = "exoplayer";
    private PlayerView playerView;
    private AspectRatioFrameLayout contentFrame;
    private boolean playerViewUsingTexture = false;
    private SurfaceHolder attachedSurfaceHolder;
    private volatile long channelSwitchStartMs = 0L;
    private volatile long audioFirstStartMs = 0L;
    private volatile long firstVideoFrameMs = 0L;
    private volatile String cachedVideoMime = "";

    private final AchourStreamUtils.StreamProbeTracker streamProbeTracker =
            new AchourStreamUtils.StreamProbeTracker();

    private OkHttpClient trackedBaseOkHttpClient;
    private final List<TrackedCall> activeHttpCalls = new ArrayList<>();
    private OkHttpDataSource.Factory persistentHttpFactory;
    private DefaultMediaSourceFactory persistentMediaSourceFactory;
    private HlsMediaSource.Factory persistentHlsFactory;
    private DefaultMediaSourceFactory liveMediaSourceFactory;
    private HlsMediaSource.Factory liveHlsFactory;
    private DefaultMediaSourceFactory liveCompatMediaSourceFactory;
    private HlsMediaSource.Factory liveCompatHlsFactory;
    private DefaultBandwidthMeter sharedBandwidthMeter;
    private static volatile OkHttpClient sharedOkHttpClient;
    private static volatile OkHttpClient multiSlotOkHttpClient;
    // Disabled to isolate whether the extra pre-flight HTTP request breaks first-attempt Public M3U playback.
    private static final boolean ENABLE_PUBLIC_M3U_PRE_PROBE = false;
    private static final ExecutorService publicM3uProbeExecutor =
            Executors.newFixedThreadPool(2, runnable -> {
                Thread thread = new Thread(runnable, "AchourPublicM3uProbe");
                thread.setDaemon(true);
                return thread;
            });
    private static final int MAX_REMEMBERED_ALT_URLS = 64;
    private static final Map<String, String> rememberedAlternateUrlByOriginal =
            new LinkedHashMap<String, String>(MAX_REMEMBERED_ALT_URLS, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
                    return size() > MAX_REMEMBERED_ALT_URLS;
                }
            };
    private static final Map<String, Boolean> rememberedCompatTsByUrl =
            new LinkedHashMap<String, Boolean>(MAX_REMEMBERED_ALT_URLS, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Boolean> eldest) {
                    return size() > MAX_REMEMBERED_ALT_URLS;
                }
            };
    private static final Map<String, String> rememberedPublicKindByUrl =
            new LinkedHashMap<String, String>(128, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
                    return size() > 128;
                }
            };
    private static final Map<String, String> rememberedUaByHost =
            new LinkedHashMap<String, String>(MAX_REMEMBERED_ALT_URLS, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
                    return size() > MAX_REMEMBERED_ALT_URLS;
                }
            };
    private static final String PLAYER_PREFS_NAME = "achour_player_prefs";
    private static final String PREF_GLOBAL_QUALITY_MODE = "global_quality_mode";
    private static final String PREF_GLOBAL_QUALITY_HEIGHT = "global_quality_height";
    private static final String PREF_GLOBAL_QUALITY_BITRATE = "global_quality_bitrate";
    private static final String PREF_GLOBAL_QUALITY_LABEL = "global_quality_label";
    private static final String PREF_FFMPEG_HOST_SIGS = "ffmpeg_host_sigs_json";
    private static final String PREF_MEDIACODEC_HEALTHY_HOST_MIMES = "mediacodec_healthy_host_mimes_json";

    private static final long CHANNEL_PROFILE_TTL_MS = 6L * 60L * 60L * 1000L;
    private static final long FFMPEG_HOST_HINT_TTL_MS = 12L * 60L * 60L * 1000L;
    private static final long DEAD_VARIANT_HTTP_404_TTL_MS = 10L * 60L * 1000L;
    private static final long DEAD_VARIANT_TEMP_TTL_MS = 3L * 60L * 1000L;
    private static final long MASTER_VARIANT_CACHE_TTL_MS = 90L * 1000L;
    private static final int MAX_DEAD_HLS_VARIANTS = 256;
    private static final int MAX_CHANNEL_PROFILES = 128;
    private static final int MAX_FFMPEG_HOST_HINTS = 96;
    private static final int MAX_HEALTHY_HOST_MIMES = 64;
    private static final int DEVICE_HINT_MIN_DISTINCT_HOSTS = 2;
    private static final int MAX_MASTER_VARIANT_CACHE = 64;
    private static final int MAX_PARALLEL_VARIANT_PROBES = 5;
    private static final long VARIANT_PROBE_PLAYLIST_TIMEOUT_MS = 1600L;
    private static final long VARIANT_PROBE_SEGMENT_TIMEOUT_MS = 1400L;
    private static final long VARIANT_PROBE_POST_VALID_GRACE_MS = 120L;
    private static final long VARIANT_PROBE_MAX_BUDGET_MS = 6500L;
    private static final int VARIANT_PROBE_SEGMENT_MAX_BYTES = 376; // 2 MPEG-TS packets

    private static volatile boolean playerPrefsLoaded = false;
    private static volatile String globalQualityMode = "auto"; // "auto" or "manual"
    private static volatile int globalQualityHeight = 0;
    private static volatile int globalQualityBitrate = 0;
    private static volatile String globalQualityLabel = "";
    private static volatile long lastPostReadyLoadActivityAtMs = 0L;

    private static final class FfmpegHostHint {
        final String key;
        final String host;
        final String mime;
        final String resTier;
        final String fpsBucket;
        final int stage;
        final long savedAtMs;

        FfmpegHostHint(String key, String host, String mime, String resTier, String fpsBucket, int stage, long savedAtMs) {
            this.key = key;
            this.host = host;
            this.mime = mime;
            this.resTier = resTier;
            this.fpsBucket = fpsBucket;
            this.stage = stage;
            this.savedAtMs = savedAtMs;
        }

        boolean isValid(long nowMs) {
            return stage >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER
                    && (nowMs - savedAtMs) <= FFMPEG_HOST_HINT_TTL_MS;
        }
    }

    private static final class CachedMasterVariants {
        final List<String> aliveUrls;
        final long savedAtMs;

        CachedMasterVariants(List<String> aliveUrls, long savedAtMs) {
            this.aliveUrls = aliveUrls;
            this.savedAtMs = savedAtMs;
        }

        boolean isValid(long nowMs) {
            return aliveUrls != null && !aliveUrls.isEmpty() && (nowMs - savedAtMs) <= MASTER_VARIANT_CACHE_TTL_MS;
        }
    }

    private static final Map<String, FfmpegHostHint> ffmpegHostHintBySignature =
            new LinkedHashMap<String, FfmpegHostHint>(MAX_FFMPEG_HOST_HINTS, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, FfmpegHostHint> eldest) {
                    return size() > MAX_FFMPEG_HOST_HINTS;
                }
            };
    private static final Map<String, Long> mediaCodecHealthyHostMimes =
            new LinkedHashMap<String, Long>(MAX_HEALTHY_HOST_MIMES, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
                    return size() > MAX_HEALTHY_HOST_MIMES;
                }
            };
    private static final Map<String, Set<String>> deviceCodecFailureHosts = new HashMap<>();
    private static final Map<String, CachedMasterVariants> masterVariantCacheByUrl =
            new LinkedHashMap<String, CachedMasterVariants>(MAX_MASTER_VARIANT_CACHE, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, CachedMasterVariants> eldest) {
                    return size() > MAX_MASTER_VARIANT_CACHE;
                }
            };

    private static final ExecutorService hlsVariantProbeExecutor =
            Executors.newFixedThreadPool(MAX_PARALLEL_VARIANT_PROBES, runnable -> {
                Thread thread = new Thread(runnable, "AchourHlsVariantProbe");
                thread.setDaemon(true);
                return thread;
            });

    private static final class TimedIntEntry {
        final int value;
        final long savedAtMs;

        TimedIntEntry(int value, long savedAtMs) {
            this.value = value;
            this.savedAtMs = savedAtMs;
        }

        boolean isValid(long nowMs) {
            return value > 0 && (nowMs - savedAtMs) <= CHANNEL_PROFILE_TTL_MS;
        }
    }

    private static final class ChannelPlaybackProfile {
        final String streamKind;
        final String videoMime;
        final String audioMime;
        final String lastResolution;
        final String lastSuccessfulVariantUrl;
        final int videoStage;
        final int audioStage;
        final boolean compatTs;
        final long savedAtMs;

        ChannelPlaybackProfile(
                String streamKind,
                String videoMime,
                String audioMime,
                String lastResolution,
                String lastSuccessfulVariantUrl,
                int videoStage,
                int audioStage,
                boolean compatTs,
                long savedAtMs
        ) {
            this.streamKind = streamKind != null ? streamKind : "";
            this.videoMime = videoMime != null ? videoMime : "";
            this.audioMime = audioMime != null ? audioMime : "";
            this.lastResolution = lastResolution != null ? lastResolution : "";
            this.lastSuccessfulVariantUrl = lastSuccessfulVariantUrl != null ? lastSuccessfulVariantUrl : "";
            this.videoStage = videoStage;
            this.audioStage = audioStage;
            this.compatTs = compatTs;
            this.savedAtMs = savedAtMs;
        }

        boolean isValid(long nowMs) {
            return (nowMs - savedAtMs) <= CHANNEL_PROFILE_TTL_MS;
        }
    }

    private static final class HlsVariantInfo {
        final String url;
        final int width;
        final int height;
        final int bitrate;
        final String codecs;

        HlsVariantInfo(String url, int width, int height, int bitrate, String codecs) {
            this.url = url != null ? url : "";
            this.width = width;
            this.height = height;
            this.bitrate = bitrate;
            this.codecs = codecs != null ? codecs : "";
        }

        String buildLabel(int fallbackIndex) {
            if (height > 0) {
                return height + "p";
            }
            if (bitrate >= 1_000_000) {
                return String.format(Locale.ROOT, "%.1f Mbps", bitrate / 1_000_000.0);
            }
            if (bitrate > 0) {
                return (bitrate / 1000) + " kbps";
            }
            return "Quality " + (fallbackIndex + 1);
        }
    }

    private static final Map<String, TimedIntEntry> sessionVideoStageByUrl =
            new LinkedHashMap<String, TimedIntEntry>(128, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, TimedIntEntry> eldest) {
                    return size() > 128;
                }
            };
    private static final Map<String, Long> deadHlsVariantExpiryByUrl =
            new LinkedHashMap<String, Long>(MAX_DEAD_HLS_VARIANTS, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
                    return size() > MAX_DEAD_HLS_VARIANTS;
                }
            };
    private static final Map<String, ChannelPlaybackProfile> channelProfilesByUrl =
            new LinkedHashMap<String, ChannelPlaybackProfile>(MAX_CHANNEL_PROFILES, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, ChannelPlaybackProfile> eldest) {
                    return size() > MAX_CHANNEL_PROFILES;
                }
            };
    private static final String[] LIVE_FALLBACK_USER_AGENTS = new String[]{
            "TiviMate/4.7.0 (Linux; Android 11; SHIELD Android TV)",
            "IPTVSmartersPro/3.1.5 (Linux; Android 12)"
    };
    private static final String DEFAULT_ACCEPT_LANGUAGE = "en-US,en;q=0.9,ar;q=0.8";

    private AudioAttributes audioAttributes;

    private int retryCount = 0;
    private static final int MAX_RETRIES = 6;
    private volatile int playbackGeneration = 0;
    private volatile int activeHttpSessionGeneration = 0;
    private int retryTargetGeneration = -1;
    private int watchdogTargetGeneration = -1;
    private int freezeWatchdogTargetGeneration = -1;
    private int pendingFreezeRecoveryGeneration = -1;
    private int startupRecoveryCount = 0;
    private int videoFreezeRecoveryCount = 0;
    private static final int MAX_VIDEO_FREEZE_RECOVERIES = 3;
    private static final int MAX_AUDIO_FALLBACK_ATTEMPTS = 2;
    private int audioFallbackAttemptsForCurrentChannel = 0;
    private int lastEscalatedAudioStageForSession = -1;
    private static final int MAX_VIDEO_FALLBACK_ATTEMPTS = 2;
    private int videoFallbackAttemptsForCurrentChannel = 0;
    private int lastEscalatedVideoStageForSession = -1;
    private boolean needsDecoderRebuildOnRetry = false;
    private boolean deferredErrorRetryNeedsRebuild = false;
    private int videoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST;
    private int builtVideoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST;
    private boolean builtSessionMtkPreferFfmpegAvc = false;
    private boolean builtSessionMtkPreferFfmpegHevc = false;
    private int audioFallbackStage = AchourRenderersFactory.AUDIO_STAGE_AUTO;
    private int builtAudioFallbackStage = AchourRenderersFactory.AUDIO_STAGE_AUTO;
    private volatile boolean builtFfmpegAudioVerifiedForMp2 = false;
    private volatile boolean builtFfmpegAudioVerifiedForMp1 = false;
    private volatile boolean builtFfmpegVideoVerifiedForHevc = false;
    private volatile boolean builtFfmpegVideoVerifiedForH264 = false;
    private volatile boolean builtAudioSinkPcmVerified = false;

    private volatile String currentRequestId = "";
    private volatile String originalRequestedUrl = "";
    private volatile String currentUrl = "";
    private String currentOptionsJson = "{}";
    private String forcedStreamKind = AchourStreamUtils.KIND_AUTO;
    private String activeStreamKind = AchourStreamUtils.KIND_PROGRESSIVE;
    private boolean triedContainerSwitch = false;
    private boolean triedFallbackFormat = false;
    private boolean retriedOriginalFromRememberedAlt = false;
    private boolean usedRememberedAlternateUrl = false;
    private int httpUaFallbackIndex = 0;
    private boolean currentChannelHasExplicitUa = false;
    private boolean currentChannelUsesStalkerUa = false;
    private String currentActiveUserAgent = "VLC/3.0.18 LibVLC/3.0.18";
    private volatile String currentHlsProbeUserAgent = "VLC/3.0.18 LibVLC/3.0.18";
    private volatile Map<String, String> currentHlsProbeHeaders = Collections.emptyMap();
    private static final int MAX_EXCLUDED_HLS_VARIANTS = 32;
    private final Set<String> excludedHlsVariantUrls = Collections.synchronizedSet(new HashSet<>());
    private final AtomicInteger lastMasterVariantCount = new AtomicInteger(0);
    private final AtomicBoolean hlsVariantRepreparePosted = new AtomicBoolean(false);
    private volatile List<HlsVariantInfo> activeMasterVariants = Collections.emptyList();
    private volatile String lastSelectedVideoQualityUrl = "";
    private volatile int selectedVideoQualityIndex = -1;
    private volatile String cachedVideoQualitiesJson = "[]";
    private volatile String lastObservedHlsVariantUrl = "";
    private volatile boolean currentChannelProfileHit = false;
    private volatile boolean channelProfileSavedForCurrentMedia = false;
    private volatile boolean currentChannelEscalatedFromMediaCodecFailure = false;
    private volatile boolean currentChannelUsedHostFfmpegHint = false;
    private volatile String currentMatchedFfmpegHintKey = "";
    private volatile String currentRememberedHintLabel = "";
    private volatile int lastAppliedGlobalQualityGen = -1;
    private volatile long attemptStartMonoMs = 0L;
    private volatile long stageMasterPlaylistMs = -1L;
    private volatile long stageSubPlaylistMs = -1L;
    private volatile long stageVariantSelectedMs = -1L;
    private volatile long stageFirstSegmentMs = -1L;
    private volatile long stageTracksDetectedMs = -1L;
    private volatile long stageVideoDecoderMs = -1L;
    private volatile long stageAudioDecoderMs = -1L;
    private volatile long stageFirstFrameMs = -1L;
    private volatile long stageReadyMs = -1L;
    private volatile int lastVariantProbeAliveCount = 0;
    private volatile int lastVariantProbeDeadCount = 0;
    private volatile long lastVariantProbeElapsedMs = -1L;
    private boolean compatTsMode = false;
    private volatile boolean currentChannelUsesMp2Audio = false;
    private long pendingResumePositionMs = 0L;

    private final boolean isMultiSlot;
    private boolean configuredForLive = false;
    private boolean audioFocusEnabled = true;
    private float currentVolume = 1.0f;
    private String resizeMode = "fit";
    private float sourceAspectRatio = 0.0f;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private volatile boolean currentIsLive = false;
    private volatile boolean currentIsPublicM3u = false;
    private volatile boolean hasReachedReadyForCurrentMedia = false;
    private volatile long readyEpochMs = 0L;
    private volatile long startupAttemptStartedAtMs = 0L;
    private volatile long lastStartupProgressAtMs = 0L;
    private volatile long lastStartupByteAtMs = 0L;
    private volatile long startupBytesLoaded = 0L;
    private volatile boolean startupTracksDetected = false;
    private volatile long cachedTotalBufferedMs = 0L;
    private volatile boolean pausedByUser = false;
    private volatile boolean isStartupRecovering = false;
    private volatile boolean deferredErrorRetryDone = false;
    private int deferredFailureTargetGeneration = -1;
    private String deferredFailureReason = "";
    private volatile boolean backgroundAutoRetryActive = false;
    private volatile int autoRetryAttemptCount = 0;
    private int autoRetryGeneration = -1;
    private long liveBufferingStartedAtMs = 0L;
    private long lastBandwidthEstimateBps = -1L;
    private final Deque<String> liveDiagEvents = new ArrayDeque<>(MAX_DIAG_EVENTS);

    private static final long MULTI_SLOT_WATCHDOG_INTERVAL_MS = 2000L;
    private static final int MULTI_SLOT_MAX_VIDEO_WIDTH = 640;
    private static final int MULTI_SLOT_MAX_VIDEO_HEIGHT = 360;
    private static final int MULTI_SLOT_MAX_VIDEO_BITRATE = 1_000_000;
    private long watchdogLastPositionMs = -1L;
    private int watchdogFreezeTicks = 0;
    private int multiSlotRecoveryCount = 0;

    // Video frame rendering & freeze detection watchdog
    private volatile long lastVideoFrameRenderedTimeMs = 0L;
    private volatile long totalRenderedVideoFrames = 0L;
    private volatile int consecutiveDroppedVideoFrames = 0;
    private volatile long fpsWindowStartMs = 0L;
    private volatile long fpsWindowStartFrames = 0L;
    private volatile int consecutiveAudioUnderruns = 0;
    private volatile long lastAudioUnderrunAtMs = 0L;
    private volatile boolean secondarySilentAudioCheckScheduled = false;
    private volatile boolean silentAudioCheckPending = false;
    private volatile boolean audioTrackInitializedForMedia = false;
    private volatile boolean proactiveLowResSwSwitchScheduled = false;
    private volatile boolean videoFreezeRecoveryInProgress = false;
    private volatile boolean audioRecoveryScheduled = false;
    private int silentAudioCheckGeneration = -1;

    private static final long VIDEO_FREEZE_CHECK_INTERVAL_MS = 1000L;
    private static final long LOW_FPS_WINDOW_MS = 3000L;
    private static final int LOW_FPS_MIN_FRAMES_IN_WINDOW = 12;
    private static final int MAX_CONSECUTIVE_DROPPED_FRAMES = 35;

    private long getVideoFreezeTimeoutMs() {
        // إعطاء شريحة MediaTek في Fire TV 2018 وقتاً كافياً لاستقبال أول إطار مفتاحي Keyframe دون قطع البث
        return AchourStreamUtils.isFireTvStick4K1stGen() ? 5500L : 3500L;
    }

    private long getNoVideoFrameTimeoutMs() {
        if (currentChannelUsesMp2Audio) {
            return 2500L;
        }
        return getVideoFreezeTimeoutMs();
    }


    private void recordDiag(String eventType, String detail, boolean alwaysLog) {
        if (!currentIsLive && !alwaysLog) return;
        String entry = System.currentTimeMillis() + "|" + eventType + "|" + detail;
        Log.d(DIAG_TAG, "[" + eventType + "] " + detail);
        synchronized (liveDiagEvents) {
            if (liveDiagEvents.size() >= MAX_DIAG_EVENTS) {
                liveDiagEvents.removeFirst();
            }
            liveDiagEvents.addLast(entry);
        }
        if (currentIsLive && !isMultiSlot && playbackGeneration > 0) {
            try {
                AchourDiagnosticStore diag = AchourDiagnosticStore.peekInstance();
                if (diag != null && shouldForwardDiagEvent(eventType)) {
                    diag.recordChannelLifecycleEvent(playbackGeneration, "media3", eventType, detail);
                }
            } catch (Exception ignored) {
            }
        }
    }

    private static boolean shouldForwardDiagEvent(String eventType) {
        if (eventType == null) return false;
        return !"SURFACE_INIT".equals(eventType)
                && !"SURFACE_CREATED".equals(eventType)
                && !"SURFACE_CHANGED".equals(eventType)
                && !"SURFACE_DESTROYED".equals(eventType)
                && !"SURFACE_SIZE".equals(eventType)
                && !"DROPPED_FRAMES".equals(eventType)
                && !"AUDIO_UNDERRUN".equals(eventType)
                && !"DIAG_TICK".equals(eventType);
    }

    private void recordLiveDiag(String eventType, String detail) {
        recordDiag(eventType, detail, false);
    }

    public String getLiveDiagnosticsJson() {
        JSONArray arr = new JSONArray();
        synchronized (liveDiagEvents) {
            for (String item : liveDiagEvents) {
                arr.put(item);
            }
        }
        return arr.toString();
    }

    private final Runnable liveStartupWatchdog = new Runnable() {
        @Override
        public void run() {
            if (!currentIsLive || isMultiSlot || player == null || hasReachedReadyForCurrentMedia) {
                return;
            }
            if (watchdogTargetGeneration != playbackGeneration) {
                return;
            }
            if (player.isPlaying() || !player.getPlayWhenReady()) {
                return;
            }
            // Protect active sessions that already rendered frames and are still advancing
            if (firstVideoFrameMs > 0L && (System.currentTimeMillis() - lastVideoFrameRenderedTimeMs) < 3500L) {
                mainHandler.postDelayed(this, 1000L);
                return;
            }
            if (currentUrl == null || currentUrl.isEmpty()) return;

            int state = player.getPlaybackState();
            if (state != Player.STATE_BUFFERING && state != Player.STATE_IDLE) {
                return;
            }

            refreshStartupProgressSnapshot();
            long now = System.currentTimeMillis();
            boolean hasAnyProgress = cachedTotalBufferedMs > 0L
                    || startupBytesLoaded > 0L
                    || startupTracksDetected
                    || streamProbeTracker.http2xxCount > 0;
            long refProgressMs = Math.max(
                    Math.max(lastStartupProgressAtMs, lastStartupByteAtMs),
                    streamProbeTracker.lastHttp2xxAtMs
            );
            long sinceProgressMs = refProgressMs > 0L
                    ? Math.max(0L, now - refProgressMs)
                    : (startupAttemptStartedAtMs > 0L ? Math.max(0L, now - startupAttemptStartedAtMs) : 0L);
            long totalElapsedMs = startupAttemptStartedAtMs > 0L ? Math.max(0L, now - startupAttemptStartedAtMs) : 0L;

            String probedKind = streamProbeTracker.lastDetectedKind;
            String probedUrl = streamProbeTracker.lastFinalUrl;
            recordDiag(
                    "STARTUP_STALL",
                    "state=" + state
                            + " activeKind=" + activeStreamKind
                            + " probedKind=" + probedKind
                            + " recovery=" + startupRecoveryCount
                            + " bgRetry=" + autoRetryAttemptCount
                            + " http=" + streamProbeTracker.lastHttpStatus
                            + " bytes=" + startupBytesLoaded
                            + " bufMs=" + cachedTotalBufferedMs
                            + " tracks=" + startupTracksDetected
                            + " sinceProgMs=" + sinceProgressMs
                            + " elapsedMs=" + totalElapsedMs
                            + " ct=" + streamProbeTracker.lastContentType,
                    true
            );

            // 0. For open/public M3U streams, if HTTP probe already identified HLS vs Progressive mismatch,
            // switch container immediately instead of extending the wrong container for 38s.
            if (currentIsPublicM3u
                    && !triedContainerSwitch
                    && (AchourStreamUtils.KIND_HLS.equals(probedKind)
                    || AchourStreamUtils.KIND_DASH.equals(probedKind)
                    || AchourStreamUtils.KIND_SS.equals(probedKind)
                    || AchourStreamUtils.KIND_PROGRESSIVE.equals(probedKind))
                    && !probedKind.equals(activeStreamKind)) {
                triedContainerSwitch = true;
                startupRecoveryCount++;
                forcedStreamKind = probedKind;
                forgetPublicKind(originalRequestedUrl);
                String targetUrl = (probedUrl != null
                        && (probedUrl.startsWith("http://") || probedUrl.startsWith("https://"))
                        && !AchourStreamUtils.isMediaSegmentUrl(probedUrl))
                        ? probedUrl
                        : currentUrl;
                recordDiag("PUBLIC_M3U_PROBE_SWITCH", "from=" + activeStreamKind + " to=" + forcedStreamKind, true);
                setMediaInternal(targetUrl, currentOptionsJson, true);
                return;
            }

            // 1. Slow working channel protection: if HTTP/bytes/buffer/tracks arrived recently, let it prepare without interrupting
            if (hasAnyProgress && sinceProgressMs < LIVE_STARTUP_PROGRESS_STALL_MS && totalElapsedMs < LIVE_STARTUP_MAX_CEILING_MS) {
                mainHandler.postDelayed(this, LIVE_STARTUP_PROGRESS_EXTEND_MS);
                return;
            }

            // 2. If progress was once seen but has now genuinely stalled or hit slow-stream ceiling without READY/playing
            if (hasAnyProgress && (totalElapsedMs >= LIVE_STARTUP_MAX_CEILING_MS
                    || (sinceProgressMs >= LIVE_STARTUP_PROGRESS_STALL_MS && startupRecoveryCount >= 1))) {
                if (totalElapsedMs < MIN_LIVE_NO_SIGNAL_MS) {
                    mainHandler.postDelayed(this, Math.max(500L, MIN_LIVE_NO_SIGNAL_MS - totalElapsedMs));
                    return;
                }
                declareTerminalPlaybackFailure("STARTUP_PROGRESS_STALLED");
                return;
            }

            // 3. No progress at all: check terminal HTTP first, or fail cleanly after recovery attempt + 19.5s floor
            if (!hasAnyProgress) {
                int observedHttp = cachedLastHttpStatus > 0 ? cachedLastHttpStatus : streamProbeTracker.lastHttpStatus;
                if (isTerminalStartupHttpStatus(observedHttp) && (triedFallbackFormat || observedHttp != 404)) {
                    if (totalElapsedMs < MIN_LIVE_NO_SIGNAL_MS) {
                        mainHandler.postDelayed(this, Math.max(500L, MIN_LIVE_NO_SIGNAL_MS - totalElapsedMs));
                        return;
                    }
                    declareTerminalPlaybackFailure("STARTUP_HTTP_" + observedHttp);
                    return;
                }
                if (startupRecoveryCount >= MAX_STARTUP_AUTO_RECOVERIES) {
                    if (totalElapsedMs < MIN_LIVE_NO_SIGNAL_MS) {
                        mainHandler.postDelayed(this, Math.max(500L, MIN_LIVE_NO_SIGNAL_MS - totalElapsedMs));
                        return;
                    }
                    declareTerminalPlaybackFailure("STARTUP_NO_PROGRESS");
                    return;
                }
            }

            if (startupRecoveryCount >= MAX_STARTUP_AUTO_RECOVERIES) {
                if (totalElapsedMs < MIN_LIVE_NO_SIGNAL_MS) {
                    mainHandler.postDelayed(this, Math.max(500L, MIN_LIVE_NO_SIGNAL_MS - totalElapsedMs));
                    return;
                }
                declareTerminalPlaybackFailure("STARTUP_WATCHDOG_EXHAUSTED");
                return;
            }

            if (!triedContainerSwitch
                    && (AchourStreamUtils.KIND_HLS.equals(probedKind)
                    || AchourStreamUtils.KIND_DASH.equals(probedKind)
                    || AchourStreamUtils.KIND_SS.equals(probedKind)
                    || AchourStreamUtils.KIND_PROGRESSIVE.equals(probedKind))
                    && !probedKind.equals(activeStreamKind)) {
                triedContainerSwitch = true;
                startupRecoveryCount++;
                forcedStreamKind = probedKind;
                String targetUrl = (probedUrl != null
                        && (probedUrl.startsWith("http://") || probedUrl.startsWith("https://"))
                        && !AchourStreamUtils.isMediaSegmentUrl(probedUrl))
                        ? probedUrl
                        : currentUrl;
                setMediaInternal(targetUrl, currentOptionsJson, true);
                return;
            }

            // Never interrupt a live channel that already received HTTP 2xx/bytes/tracks; keep waiting calmly
            if (hasAnyProgress) {
                mainHandler.postDelayed(this, LIVE_STARTUP_PROGRESS_EXTEND_MS);
                return;
            }

            startupRecoveryCount++;
            if (!triedFallbackFormat
                    && (streamProbeTracker.lastHttpStatus == 0 || streamProbeTracker.lastHttpStatus >= 400)) {
                String altUrl = AchourStreamUtils.buildAlternateStreamUrl(currentUrl);
                if (altUrl != null) {
                    triedFallbackFormat = true;
                    forcedStreamKind = AchourStreamUtils.KIND_AUTO;
                    recordDiag("STARTUP_ALT_FORMAT_FAST", "altTarget=" + AchourStreamUtils.redactUrlForLog(altUrl), true);
                    setMediaInternal(altUrl, currentOptionsJson, true);
                    return;
                }
            }
            if (!compatTsMode
                    && streamProbeTracker.lastHttpStatus >= 200
                    && streamProbeTracker.lastHttpStatus < 400) {
                compatTsMode = true;
                rememberCompatTsForCurrentChannel();
                recordDiag("STARTUP_COMPAT_TS", "attempt=" + startupRecoveryCount + " mode=" + activeStreamKind, true);
                setMediaInternal(currentUrl, currentOptionsJson, true);
                return;
            }
            recordDiag(
                    "STARTUP_RECONNECT",
                    "attempt=" + startupRecoveryCount + " mode=" + activeStreamKind,
                    true
            );
            setMediaInternal(currentUrl, currentOptionsJson, true);
        }
    };

    private final Runnable deferredErrorRetryRunnable = new Runnable() {
        @Override
        public void run() {
            if (!currentIsLive || isMultiSlot || pausedByUser || hasReachedReadyForCurrentMedia) {
                return;
            }
            if (deferredFailureTargetGeneration != playbackGeneration) {
                return;
            }
            if (currentUrl == null || currentUrl.isEmpty()) {
                return;
            }
            if (deferredErrorRetryNeedsRebuild) {
                deferredErrorRetryNeedsRebuild = false;
                float savedVolume = currentVolume;
                boolean savedAudioFocus = audioFocusEnabled;
                buildExoPlayer(getContext(), currentIsLive);
                audioFocusEnabled = savedAudioFocus;
                currentVolume = savedVolume;
                if (player != null && audioAttributes != null) {
                    try {
                        player.setAudioAttributes(audioAttributes, audioFocusEnabled);
                        player.setVolume(currentVolume);
                    } catch (Exception ignored) {
                    }
                }
            }
            setMediaInternal(currentUrl, currentOptionsJson, true);
        }
    };

    private final Runnable deferredStartupFailureRunnable = new Runnable() {
        @Override
        public void run() {
            if (!currentIsLive || isMultiSlot || pausedByUser || hasReachedReadyForCurrentMedia) {
                return;
            }
            if (deferredFailureTargetGeneration != playbackGeneration) {
                return;
            }
            long now = System.currentTimeMillis();
            long elapsedMs = startupAttemptStartedAtMs > 0L
                    ? Math.max(0L, now - startupAttemptStartedAtMs)
                    : MIN_LIVE_NO_SIGNAL_MS;
            if (elapsedMs < MIN_LIVE_NO_SIGNAL_MS) {
                mainHandler.postDelayed(this, Math.max(250L, MIN_LIVE_NO_SIGNAL_MS - elapsedMs));
                return;
            }
            declareTerminalPlaybackFailure(
                    deferredFailureReason != null && !deferredFailureReason.isEmpty()
                            ? deferredFailureReason
                            : "STARTUP_DEFERRED_FAILURE"
            );
        }
    };

    private void handleLiveStartupErrorOrDefer(String failureReason, boolean isHardHttpRejection) {
        if (!currentIsLive || isMultiSlot || hasReachedReadyForCurrentMedia || backgroundAutoRetryActive) {
            declareTerminalPlaybackFailure(failureReason);
            return;
        }
        long now = System.currentTimeMillis();
        long elapsedMs = startupAttemptStartedAtMs > 0L
                ? Math.max(0L, now - startupAttemptStartedAtMs)
                : MIN_LIVE_NO_SIGNAL_MS;
        if (elapsedMs >= MIN_LIVE_NO_SIGNAL_MS) {
            declareTerminalPlaybackFailure(failureReason);
            return;
        }

        long remainingToFloorMs = Math.max(500L, MIN_LIVE_NO_SIGNAL_MS - elapsedMs);
        isStartupRecovering = true;
        cachedHasError = false;
        cachedIsPlaying = false;
        cachedPlaybackState = "BUFFERING";

        if (player != null) {
            try {
                player.setPlayWhenReady(false);
                if (player.getPlaybackState() != Player.STATE_IDLE) {
                    player.stop();
                }
            } catch (Exception ignored) {
            }
        }

        mainHandler.removeCallbacks(deferredErrorRetryRunnable);
        mainHandler.removeCallbacks(deferredStartupFailureRunnable);
        deferredFailureTargetGeneration = playbackGeneration;
        deferredFailureReason = failureReason != null ? failureReason : "";

        boolean isHlsDecoderExhausted = "HLS_VIDEO_DECODER_EXHAUSTED".equals(deferredFailureReason);
        long minRemainingForRetryMs = isHlsDecoderExhausted ? 500L : 4500L;
        if (!isHardHttpRejection
                && !deferredErrorRetryDone
                && remainingToFloorMs >= minRemainingForRetryMs
                && currentUrl != null
                && !currentUrl.isEmpty()) {
            deferredErrorRetryDone = true;
            long retryDelayMs = isHlsDecoderExhausted ? 100L : 3500L;
            if (isHlsDecoderExhausted) {
                deferredErrorRetryNeedsRebuild = true;
                if (videoFallbackStage < AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER
                        && FfmpegLibrary.isAvailable()) {
                    videoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
                    rememberVideoStageForCurrentChannel(videoFallbackStage);
                }
            }
            recordDiag(
                    "DEFERRED_STARTUP_RETRY",
                    "reason=" + deferredFailureReason
                            + " delayMs=" + retryDelayMs
                            + " elapsedMs=" + elapsedMs
                            + (isHlsDecoderExhausted ? " immediateFfmpeg=true vStage=" + videoFallbackStage : ""),
                    true
            );
            mainHandler.postDelayed(deferredErrorRetryRunnable, retryDelayMs);
            return;
        }

        recordDiag(
                "DEFERRED_STARTUP_FAILURE",
                "reason=" + deferredFailureReason + " waitMs=" + remainingToFloorMs + " elapsedMs=" + elapsedMs,
                true
        );
        mainHandler.postDelayed(deferredStartupFailureRunnable, remainingToFloorMs);
    }

    private static boolean isTerminalStartupHttpStatus(int status) {
        return status == 400
                || status == 401
                || status == 403
                || status == 404
                || status == 410
                || status == 451;
    }

    private final Runnable liveAutoRetryRunnable = new Runnable() {
        @Override
        public void run() {
            if (!currentIsLive || isMultiSlot || pausedByUser || hasReachedReadyForCurrentMedia) {
                return;
            }
            if (autoRetryGeneration != playbackGeneration) {
                return;
            }
            String retryTarget = (originalRequestedUrl != null && !originalRequestedUrl.isEmpty())
                    ? originalRequestedUrl
                    : currentUrl;
            if (retryTarget == null || retryTarget.isEmpty()) {
                return;
            }
            autoRetryAttemptCount++;
            startupRecoveryCount = 0;
            triedContainerSwitch = false;
            triedFallbackFormat = false;
            forcedStreamKind = AchourStreamUtils.KIND_AUTO;
            recordDiag(
                    "BG_RETRY_EXEC",
                    "attempt=" + autoRetryAttemptCount + " target=" + AchourStreamUtils.redactUrlForLog(retryTarget),
                    true
            );
            setMediaInternal(retryTarget, currentOptionsJson, true);
        }
    };

    private void scheduleBackgroundAutoRetryIfNeeded() {
        if (!currentIsLive || isMultiSlot || pausedByUser || hasReachedReadyForCurrentMedia) {
            return;
        }
        if (currentUrl == null || currentUrl.isEmpty()) {
            return;
        }
        int idx = Math.min(autoRetryAttemptCount, BACKGROUND_RETRY_DELAYS_MS.length - 1);
        long delayMs = BACKGROUND_RETRY_DELAYS_MS[idx];
        backgroundAutoRetryActive = true;
        autoRetryGeneration = playbackGeneration;
        mainHandler.removeCallbacks(liveAutoRetryRunnable);
        recordDiag(
                "BG_RETRY_SCHEDULED",
                "attempt=" + (autoRetryAttemptCount + 1) + " delayMs=" + delayMs + " gen=" + playbackGeneration,
                true
        );
        mainHandler.postDelayed(liveAutoRetryRunnable, delayMs);
    }

    private void declareTerminalPlaybackFailure(String reason) {
        if (currentIsLive && !isMultiSlot && playbackGeneration > 0) {
            try {
                AchourDiagnosticStore diag = AchourDiagnosticStore.peekInstance();
                if (diag != null) {
                    diag.markAttemptError(
                            playbackGeneration,
                            cachedLastErrorCodeName != null && !cachedLastErrorCodeName.isEmpty() ? cachedLastErrorCodeName : (reason != null ? reason : "UNKNOWN"),
                            cachedLastErrorMessage != null && !cachedLastErrorMessage.isEmpty() ? cachedLastErrorMessage : (reason != null ? reason : ""),
                            cachedLastErrorCauseChain != null ? cachedLastErrorCauseChain : "",
                            true
                    );
                }
            } catch (Exception ignored) {
            }
        }
        recordDiag("TERMINAL_FAILURE", reason != null ? reason : "UNKNOWN", true);
        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.removeCallbacks(liveStartupWatchdog);
        mainHandler.removeCallbacks(deferredErrorRetryRunnable);
        mainHandler.removeCallbacks(deferredStartupFailureRunnable);
        deferredFailureTargetGeneration = -1;
        deferredFailureReason = "";
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
        mainHandler.removeCallbacks(pendingFreezeReprepareRunnable);
        mainHandler.removeCallbacks(liveAutoRetryRunnable);
        stopLiveDiagTicker();
        stopPositionTicker();
        stopLiveVideoFreezeWatchdog();
        videoFreezeRecoveryInProgress = false;
        audioRecoveryScheduled = false;
        isStartupRecovering = false;
        hasReachedReadyForCurrentMedia = false;
        cachedPlaybackState = "ERROR";
        cachedHasError = true;
        cachedIsPlaying = false;
        if (!isMultiSlot) {
            cancelStaleHttpCallsBefore(playbackGeneration + 1, "TERMINAL_FAILURE:" + (reason != null ? reason : "UNKNOWN"));
        }
        if (player != null) {
            try {
                player.setPlayWhenReady(false);
                if (player.getPlaybackState() != Player.STATE_IDLE) {
                    player.stop();
                }
            } catch (Exception ignored) {
            }
        }
        scheduleBackgroundAutoRetryIfNeeded();
    }

    private final Runnable retryRunnable = new Runnable() {
        @Override
        public void run() {
            if (retryTargetGeneration != playbackGeneration) {
                return;
            }
            if (isMultiSlot && currentUrl != null && !currentUrl.isEmpty() && retryCount >= 2) {
                recoverMultiSlotPlayer();
                return;
            }
            if (!isMultiSlot && needsDecoderRebuildOnRetry && currentUrl != null && !currentUrl.isEmpty()) {
                needsDecoderRebuildOnRetry = false;
                videoFreezeRecoveryInProgress = false;
                audioRecoveryScheduled = false;
                float savedVolume = currentVolume;
                boolean savedAudioFocus = audioFocusEnabled;
                buildExoPlayer(getContext(), currentIsLive);
                audioFocusEnabled = savedAudioFocus;
                currentVolume = savedVolume;
                if (player != null && audioAttributes != null) {
                    try {
                        player.setAudioAttributes(audioAttributes, audioFocusEnabled);
                        player.setVolume(currentVolume);
                    } catch (Exception ignored) {
                    }
                }
                setMediaInternal(currentUrl, currentOptionsJson, true);
                return;
            }
            videoFreezeRecoveryInProgress = false;
            audioRecoveryScheduled = false;
            if (!isMultiSlot && currentIsLive && !hasReachedReadyForCurrentMedia
                    && currentUrl != null && !currentUrl.isEmpty()) {
                setMediaInternal(currentUrl, currentOptionsJson, true);
                return;
            }
            if (player != null && currentUrl != null && !currentUrl.isEmpty()) {
                try {
                    if (currentIsLive) {
                        player.seekToDefaultPosition();
                    }
                    player.prepare();
                    player.play();
                } catch (Exception ignored) {
                }
            }
        }
    };

    private final Runnable silentAudioCheckRunnable = new Runnable() {
        @Override
        public void run() {
            silentAudioCheckPending = false;
            if (isMultiSlot || player == null || audioRecoveryScheduled) {
                return;
            }
            if (silentAudioCheckGeneration != playbackGeneration || !hasReachedReadyForCurrentMedia) {
                return;
            }
            if (currentVolume <= 0f || currentUrl == null || currentUrl.isEmpty()) {
                return;
            }
            // Silent audio watchdog is strictly confined to MP2/MP1 audio where hardware OMX may fail silently
            if (!currentChannelUsesMp2Audio) {
                return;
            }
            if (audioFallbackStage >= AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) {
                return;
            }
            if (audioFirstStartMs > 0L) {
                return;
            }
            try {
                List<Tracks.Group> audioGroups = getGroupsForType(C.TRACK_TYPE_AUDIO);
                if (audioGroups.isEmpty()) {
                    // لا يُعد غياب Audio Track وحده دليلاً على فشل الصوت؛ نتحقق مرة إضافية واحدة فقط ثم نتوقف
                    if (!secondarySilentAudioCheckScheduled) {
                        secondarySilentAudioCheckScheduled = true;
                        silentAudioCheckPending = true;
                        mainHandler.postDelayed(this, 1500L);
                    }
                    return;
                }
                boolean anySelected = false;
                boolean anySupported = false;
                StringBuilder codecsDesc = new StringBuilder();
                for (int i = 0; i < audioGroups.size(); i++) {
                    Tracks.Group g = audioGroups.get(i);
                    if (g.isSelected()) {
                        anySelected = true;
                    }
                    if (g.isSupported()) {
                        anySupported = true;
                    }
                    if (g.length > 0) {
                        Format fmt = g.getTrackFormat(0);
                        if (i > 0) codecsDesc.append(",");
                        codecsDesc.append(fmt.sampleMimeType != null ? fmt.sampleMimeType : "?");
                    }
                }
                if (!anySelected || !anySupported) {
                    if (!secondarySilentAudioCheckScheduled) {
                        secondarySilentAudioCheckScheduled = true;
                        silentAudioCheckPending = true;
                        mainHandler.postDelayed(this, 1500L);
                    } else {
                        triggerAudioFallbackRecovery(
                                "UNSUPPORTED_MP2_AUDIO_TRACK(groups=" + audioGroups.size()
                                        + ",selected=" + anySelected
                                        + ",supported=" + anySupported
                                        + ",mimes=" + codecsDesc + ")"
                        );
                    }
                    return;
                }
                Format activeAudioFormat = null;
                try {
                    activeAudioFormat = player.getAudioFormat();
                } catch (Exception ignored) {
                }
                if (activeAudioFormat == null) {
                    // Still decoding first audio chunk, schedule secondary check before escalating
                    if (!secondarySilentAudioCheckScheduled) {
                        secondarySilentAudioCheckScheduled = true;
                        silentAudioCheckPending = true;
                        mainHandler.postDelayed(this, 1500L);
                    }
                    return;
                }
                if (anySelected
                        && audioFirstStartMs == 0L
                        && player.getPlayWhenReady()) {
                    if (!secondarySilentAudioCheckScheduled) {
                        secondarySilentAudioCheckScheduled = true;
                        silentAudioCheckPending = true;
                        mainHandler.postDelayed(this, 1500L);
                    } else if (player.isPlaying() || audioTrackInitializedForMedia || hasReachedReadyForCurrentMedia) {
                        triggerAudioFallbackRecovery(
                                "AUDIO_STALLED_NO_PLAYOUT_ADVANCE(codec=" + cachedAudioCodec
                                        + ",aDec=" + cachedAudioDecoderName
                                        + ",sinkInit=" + audioTrackInitializedForMedia + ")"
                        );
                    }
                }
            } catch (Exception ignored) {
            }
        }
    };

    private void scheduleSilentAudioCheckIfNeeded() {
        if (isMultiSlot || player == null || audioRecoveryScheduled) {
            return;
        }
        // Confine audio watchdog to MP2/MP1 audio only; AAC and AC3 work natively without watchdog
        if (!currentChannelUsesMp2Audio) {
            return;
        }
        if (currentVolume <= 0f || audioFallbackStage >= AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) {
            return;
        }
        if (audioFirstStartMs > 0L || audioFallbackAttemptsForCurrentChannel >= MAX_AUDIO_FALLBACK_ATTEMPTS) {
            return;
        }
        if (silentAudioCheckPending && silentAudioCheckGeneration == playbackGeneration) {
            return;
        }
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        silentAudioCheckGeneration = playbackGeneration;
        silentAudioCheckPending = true;
        mainHandler.postDelayed(silentAudioCheckRunnable, 2500L);
    }

    private int getNextAudioFallbackStage(int currentStage) {
        if (currentStage >= AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) {
            return currentStage;
        }
        if (currentStage == AchourRenderersFactory.AUDIO_STAGE_AUTO) {
            // Strictly confine FFmpeg escalation to verified MP2/MP1 audio; never escalate AAC or AC3 to FFmpeg
            if (currentChannelUsesMp2Audio
                    && (builtFfmpegAudioVerifiedForMp2 || builtFfmpegAudioVerifiedForMp1)
                    && builtAudioSinkPcmVerified) {
                return AchourRenderersFactory.AUDIO_STAGE_FFMPEG_PCM;
            }
            return AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC;
        }
        return AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC;
    }

    private void triggerAudioFallbackRecovery(String reason) {
        if (isMultiSlot || audioRecoveryScheduled || player == null) return;
        if (currentUrl == null || currentUrl.isEmpty()) return;
        int nextAudioStage = getNextAudioFallbackStage(audioFallbackStage);
        if (nextAudioStage <= audioFallbackStage
                || audioFallbackAttemptsForCurrentChannel >= MAX_AUDIO_FALLBACK_ATTEMPTS
                || retryCount >= MAX_RETRIES
                || lastEscalatedAudioStageForSession == audioFallbackStage) {
            audioRecoveryScheduled = true;
            silentAudioCheckPending = false;
            mainHandler.removeCallbacks(silentAudioCheckRunnable);
            recordDiag(
                    "AUDIO_FALLBACK_EXHAUSTED",
                    "reason=" + reason
                            + " audioStage=" + audioFallbackStage
                            + " videoStage=" + videoFallbackStage
                            + " ffmpegMp2=" + builtFfmpegAudioVerifiedForMp2
                            + " pcmSink=" + builtAudioSinkPcmVerified
                            + " aDec=" + cachedAudioDecoderName,
                    true
            );
            return;
        }
        audioRecoveryScheduled = true;
        silentAudioCheckPending = false;
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        lastEscalatedAudioStageForSession = audioFallbackStage;
        audioFallbackAttemptsForCurrentChannel++;

        if (!currentIsLive) {
            long pos = Math.max(0L, player.getCurrentPosition());
            if (pos > 2000L) {
                pendingResumePositionMs = pos;
            }
        }

        audioFallbackStage = nextAudioStage;
        rememberAudioStageForCurrentChannel(audioFallbackStage);
        needsDecoderRebuildOnRetry = true;
        retryCount++;
        retryTargetGeneration = playbackGeneration;

        recordDiag(
                "AUDIO_FALLBACK_ESCALATE",
                "reason=" + reason
                        + " nextAudioStage=" + audioFallbackStage
                        + " videoStage=" + videoFallbackStage
                        + " ffmpegMp2=" + builtFfmpegAudioVerifiedForMp2
                        + " pcmSink=" + builtAudioSinkPcmVerified
                        + " aDec=" + cachedAudioDecoderName,
                true
        );

        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.postDelayed(retryRunnable, 150L);
    }

    private final Runnable pendingFreezeCompatSwitchRunnable = new Runnable() {
        @Override
        public void run() {
            if (pendingFreezeRecoveryGeneration != playbackGeneration) {
                return;
            }
            videoFreezeRecoveryInProgress = false;
            if (player != null && currentUrl != null && !currentUrl.isEmpty()) {
                setMediaInternal(currentUrl, currentOptionsJson, true);
            }
        }
    };

    private final Runnable pendingFreezeReprepareRunnable = new Runnable() {
        @Override
        public void run() {
            if (pendingFreezeRecoveryGeneration != playbackGeneration) {
                return;
            }
            videoFreezeRecoveryInProgress = false;
            if (player != null && currentUrl != null && !currentUrl.isEmpty()) {
                try {
                    player.seekToDefaultPosition();
                    player.prepare();
                    player.play();
                } catch (Exception ignored) {
                }
                startLiveVideoFreezeWatchdog();
            }
        }
    };

    private final Runnable liveVideoFreezeTicker = new Runnable() {
        @Override
        public void run() {
            if (!currentIsLive || isMultiSlot || player == null || videoFreezeRecoveryInProgress
                    || freezeWatchdogTargetGeneration != playbackGeneration) {
                return;
            }

            try {
                boolean isPlaying = player.isPlaying();
                int state = player.getPlaybackState();
                long now = System.currentTimeMillis();
                long bufferedAheadMs = Math.max(0L, player.getBufferedPosition() - player.getCurrentPosition());

                boolean hasActiveVideoTrack = false;
                boolean hasVideoGroupInTracks = false;
                try {
                    hasActiveVideoTrack = player.getVideoFormat() != null;
                    hasVideoGroupInTracks = !getGroupsForType(C.TRACK_TYPE_VIDEO).isEmpty();
                } catch (Exception ignored) {
                }
                boolean expectsVideo = hasActiveVideoTrack || hasVideoGroupInTracks;

                if (isPlaying && state == Player.STATE_READY && hasReachedReadyForCurrentMedia) {
                    long timeSinceLastFrameMs = (lastVideoFrameRenderedTimeMs > 0L)
                            ? (now - lastVideoFrameRenderedTimeMs)
                            : -1L;
                    long timeoutMs = getVideoFreezeTimeoutMs();

                    boolean initialFramesRenderedThenFrozen =
                            expectsVideo
                                    && totalRenderedVideoFrames > 0L
                                    && timeSinceLastFrameMs >= timeoutMs;

                    boolean heavyFrameDropsWhileStalled =
                            expectsVideo
                                    && consecutiveDroppedVideoFrames >= MAX_CONSECUTIVE_DROPPED_FRAMES
                                    && (timeSinceLastFrameMs >= 1000L || totalRenderedVideoFrames == 0L);

                    boolean lowFpsSlowMotion = false;
                    if (expectsVideo && totalRenderedVideoFrames > 0L) {
                        if (fpsWindowStartMs == 0L) {
                            fpsWindowStartMs = now;
                            fpsWindowStartFrames = totalRenderedVideoFrames;
                        } else if ((now - fpsWindowStartMs) >= LOW_FPS_WINDOW_MS) {
                            long framesInWindow = totalRenderedVideoFrames - fpsWindowStartFrames;
                            fpsWindowStartMs = now;
                            fpsWindowStartFrames = totalRenderedVideoFrames;
                            if (framesInWindow < 10 && bufferedAheadMs >= 250L) {
                                if (!AchourStreamUtils.isLegacyFireTvOrApi25() || videoFallbackStage > AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST) {
                                    lowFpsSlowMotion = true;
                                }
                            }
                        }
                    }

                    long noVideoFreezeTimeoutMs = getNoVideoFrameTimeoutMs();
                    boolean audioPlayingLongWithoutVideo =
                            expectsVideo
                                    && totalRenderedVideoFrames == 0L
                                    && readyEpochMs > 0L
                                    && (now - readyEpochMs) >= noVideoFreezeTimeoutMs;

                    if (initialFramesRenderedThenFrozen
                            || heavyFrameDropsWhileStalled
                            || lowFpsSlowMotion
                            || audioPlayingLongWithoutVideo) {
                        String reason = initialFramesRenderedThenFrozen
                                ? "FROZEN_AFTER_INITIAL_FRAMES (rendered=" + totalRenderedVideoFrames + " stallMs=" + timeSinceLastFrameMs + ")"
                                : (heavyFrameDropsWhileStalled
                                ? "MASSIVE_DROPPED_FRAMES (dropped=" + consecutiveDroppedVideoFrames + " stallMs=" + timeSinceLastFrameMs + ")"
                                : (lowFpsSlowMotion
                                ? "LOW_FPS_SLOW_MOTION (aheadMs=" + bufferedAheadMs + " vDec=" + cachedVideoDecoderName + ")"
                                : "AUDIO_PLAYING_WITHOUT_VIDEO (readyElapsedMs=" + (now - readyEpochMs) + ", activeFmt=" + hasActiveVideoTrack + ")"));
                        triggerVideoFreezeRecovery(reason);
                        return;
                    }
                } else if (hasReachedReadyForCurrentMedia
                        && player.getPlayWhenReady()
                        && state == Player.STATE_BUFFERING) {
                    if (liveBufferingStartedAtMs == 0L) {
                        liveBufferingStartedAtMs = now;
                    }
                    long bufferingElapsedMs = now - liveBufferingStartedAtMs;
                    if (bufferingElapsedMs >= 3500L && bufferedAheadMs >= 1200L) {
                        triggerVideoFreezeRecovery(
                                "POST_READY_BUFFERING_DECODER_DEADLOCK (bufMs=" + bufferingElapsedMs
                                        + ", aheadMs=" + bufferedAheadMs + ")"
                        );
                        return;
                    } else {
                        boolean loadRecentlyActive = lastPostReadyLoadActivityAtMs > 0L
                                && (now - lastPostReadyLoadActivityAtMs) < 10000L;
                        long resyncThresholdMs = loadRecentlyActive ? 14000L : 10000L;
                        if (bufferingElapsedMs >= resyncThresholdMs) {
                            liveBufferingStartedAtMs = now;
                            recordLiveDiag(
                                    "POST_READY_LIVE_RESYNC",
                                    "stallMs=" + bufferingElapsedMs
                                            + " aheadMs=" + bufferedAheadMs
                                            + " loadRecent=" + loadRecentlyActive
                            );
                            try {
                                player.seekToDefaultPosition();
                                player.prepare();
                                player.play();
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            if (currentIsLive && !isMultiSlot && player != null
                    && !videoFreezeRecoveryInProgress
                    && freezeWatchdogTargetGeneration == playbackGeneration) {
                mainHandler.postDelayed(this, VIDEO_FREEZE_CHECK_INTERVAL_MS);
            }
        }
    };

    private int getNextVideoFallbackStage(int currentStage) {
        if (currentStage >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
            return currentStage;
        }
        String videoMime = cachedVideoMime != null && !cachedVideoMime.isEmpty()
                ? cachedVideoMime
                : MimeTypes.VIDEO_H264;
        boolean isHevc = MimeTypes.VIDEO_H265.equalsIgnoreCase(videoMime);
        boolean hasSwVideo = AchourStreamUtils.hasSoftwareVideoDecoder(videoMime);
        boolean hasFfmpegVideo = isHevc
                ? builtFfmpegVideoVerifiedForHevc
                : (FfmpegLibrary.isAvailable() && FfmpegLibrary.supportsFormat(videoMime));

        if (currentStage == AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST) {
            // For H.264 on Fire TV, hardware decoder (OMX.MTK.VIDEO.DECODER.AVC) is strictly required.
            // Downgrading 1080p/1080i to CPU software MediaCodec results in severe CPU saturation (8-12 fps slow motion).
            if (AchourStreamUtils.isLegacyFireTvOrApi25() && !isHevc) {
                return currentStage;
            }
            if (hasSwVideo) {
                return AchourRenderersFactory.VIDEO_STAGE_SOFTWARE_MEDIACODEC;
            }
            if (hasFfmpegVideo) {
                return AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
            }
            return currentStage;
        }
        if (hasFfmpegVideo) {
            return AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
        }
        return currentStage;
    }

    private void triggerVideoFreezeRecovery(String reason) {
        if (videoFreezeRecoveryInProgress || !currentIsLive || isMultiSlot) return;
        if (audioRecoveryScheduled) {
            // Audio recovery is already queued to rebuild the player cleanly; do not hijack it.
            return;
        }
        // Do not tear down an active session on a transient codec warning while frames are actively rendering
        if (reason != null
                && reason.startsWith("VIDEO_CODEC_ERROR")
                && firstVideoFrameMs > 0L
                && lastVideoFrameRenderedTimeMs > 0L
                && (System.currentTimeMillis() - lastVideoFrameRenderedTimeMs) < 2000L) {
            recordDiag("TRANSIENT_VIDEO_CODEC_ERROR_IGNORED", reason, true);
            return;
        }
        videoFreezeRecoveryInProgress = true;
        stopLiveVideoFreezeWatchdog();

        recordDiag(
                "VIDEO_FREEZE_RECOVERY",
                "reason=" + reason
                        + " compatTs=" + compatTsMode
                        + " mp2=" + currentChannelUsesMp2Audio
                        + " vMime=" + cachedVideoMime
                        + " videoStage=" + videoFallbackStage
                        + " audioStage=" + audioFallbackStage
                        + " ffmpegHevc=" + builtFfmpegVideoVerifiedForHevc
                        + " vDec=" + cachedVideoDecoderName
                        + " aDec=" + cachedAudioDecoderName
                        + " renderedFrames=" + totalRenderedVideoFrames
                        + " droppedFrames=" + consecutiveDroppedVideoFrames,
                true
        );

        final int genAtSchedule = playbackGeneration;
        if (videoFreezeRecoveryCount < MAX_VIDEO_FREEZE_RECOVERIES) {
            videoFreezeRecoveryCount++;
            boolean isVideoCodecFailure = reason != null && reason.startsWith("VIDEO_CODEC_ERROR");
            boolean isH265Video = MimeTypes.VIDEO_H265.equalsIgnoreCase(cachedVideoMime);
            boolean isH264OrUnknownVideo = !isH265Video
                    && (cachedVideoMime == null
                    || cachedVideoMime.isEmpty()
                    || MimeTypes.VIDEO_H264.equalsIgnoreCase(cachedVideoMime));

            // Preserve existing H.264 (+ MP2) recovery path unchanged
            if (isH264OrUnknownVideo) {
                if (!compatTsMode && (currentChannelUsesMp2Audio || isH264OrUnknownVideo)) {
                    compatTsMode = true;
                    rememberCompatTsForCurrentChannel();
                    if (isVideoCodecFailure) {
                        int nextV = getNextVideoFallbackStage(videoFallbackStage);
                        if (nextV > videoFallbackStage) {
                            videoFallbackStage = nextV;
                            rememberVideoStageForCurrentChannel(videoFallbackStage);
                            needsDecoderRebuildOnRetry = true;
                        }
                    }
                    retryTargetGeneration = playbackGeneration;
                    mainHandler.removeCallbacks(retryRunnable);
                    if (needsDecoderRebuildOnRetry) {
                        mainHandler.postDelayed(retryRunnable, 150L);
                    } else {
                        pendingFreezeRecoveryGeneration = genAtSchedule;
                        mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
                        mainHandler.postDelayed(pendingFreezeCompatSwitchRunnable, 150L);
                    }
                    return;
                }

                int nextV = getNextVideoFallbackStage(videoFallbackStage);
                if (nextV > videoFallbackStage) {
                    videoFallbackStage = nextV;
                    rememberVideoStageForCurrentChannel(videoFallbackStage);
                    needsDecoderRebuildOnRetry = true;
                    retryTargetGeneration = playbackGeneration;
                    mainHandler.removeCallbacks(retryRunnable);
                    mainHandler.postDelayed(retryRunnable, 150L);
                    return;
                }
            }

            // معالجة استرداد مستقلة لقنوات HEVC / H.265 دون لمس مسار H.264 ودون خلط فشل الصوت بالفيديو
            if (isH265Video) {
                if (!compatTsMode && !isVideoCodecFailure) {
                    compatTsMode = true;
                    rememberCompatTsForCurrentChannel();
                    pendingFreezeRecoveryGeneration = genAtSchedule;
                    mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
                    mainHandler.postDelayed(pendingFreezeCompatSwitchRunnable, 150L);
                    return;
                }
                int nextV = getNextVideoFallbackStage(videoFallbackStage);
                if (nextV > videoFallbackStage) {
                    videoFallbackStage = nextV;
                    rememberVideoStageForCurrentChannel(videoFallbackStage);
                    needsDecoderRebuildOnRetry = true;
                    retryTargetGeneration = playbackGeneration;
                    mainHandler.removeCallbacks(retryRunnable);
                    mainHandler.postDelayed(retryRunnable, 150L);
                    return;
                }
                if (isVideoCodecFailure) {
                    handleLiveStartupErrorOrDefer("HEVC_VIDEO_CODEC_FAILURE", false);
                    return;
                }
            }

            pendingFreezeRecoveryGeneration = genAtSchedule;
            mainHandler.removeCallbacks(pendingFreezeReprepareRunnable);
            mainHandler.postDelayed(pendingFreezeReprepareRunnable, 250L);
        } else {
            boolean isVideoCodecFailure = reason != null && reason.startsWith("VIDEO_CODEC_ERROR");
            if (isVideoCodecFailure || totalRenderedVideoFrames == 0L) {
                handleLiveStartupErrorOrDefer("VIDEO_FREEZE_EXHAUSTED: " + reason, false);
            } else {
                videoFreezeRecoveryInProgress = false;
            }
        }
    }

    private void startLiveVideoFreezeWatchdog() {
        mainHandler.removeCallbacks(liveVideoFreezeTicker);
        if (player != null && currentIsLive && !isMultiSlot) {
            freezeWatchdogTargetGeneration = playbackGeneration;
            mainHandler.postDelayed(liveVideoFreezeTicker, VIDEO_FREEZE_CHECK_INTERVAL_MS);
        }
    }

    private void stopLiveVideoFreezeWatchdog() {
        mainHandler.removeCallbacks(liveVideoFreezeTicker);
        mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
        mainHandler.removeCallbacks(pendingFreezeReprepareRunnable);
        freezeWatchdogTargetGeneration = -1;
        pendingFreezeRecoveryGeneration = -1;
        videoFreezeRecoveryInProgress = false;
    }

    private final Runnable multiSlotWatchdogTicker = new Runnable() {
        @Override
        public void run() {
            if (!isMultiSlot || !currentIsLive || player == null || currentUrl == null || currentUrl.isEmpty()) {
                return;
            }

            try {
                int state = player.getPlaybackState();
                boolean wantsPlay = player.getPlayWhenReady();

                if (wantsPlay && state != Player.STATE_IDLE && state != Player.STATE_ENDED) {
                    long curPos = player.getCurrentPosition();

                    if (state == Player.STATE_READY && player.isPlaying()) {
                        if (watchdogLastPositionMs >= 0L && Math.abs(curPos - watchdogLastPositionMs) < 50L) {
                            watchdogFreezeTicks++;
                        } else {
                            watchdogFreezeTicks = 0;
                            multiSlotRecoveryCount = 0;
                            retryCount = 0;
                        }
                        watchdogLastPositionMs = curPos;
                    } else if (state == Player.STATE_BUFFERING || state == Player.STATE_READY) {
                        watchdogFreezeTicks++;
                        watchdogLastPositionMs = curPos;
                    }

                    if (watchdogFreezeTicks == 4) {
                        try {
                            player.seekToDefaultPosition();
                            player.prepare();
                            player.play();
                        } catch (Exception ignored) {
                        }
                    } else if (watchdogFreezeTicks >= 8) {
                        watchdogFreezeTicks = 0;
                        if (multiSlotRecoveryCount < MAX_RETRIES) {
                            multiSlotRecoveryCount++;
                            recoverMultiSlotPlayer();
                            return;
                        } else {
                            cachedHasError = true;
                            cachedIsPlaying = false;
                            cachedPlaybackState = "ERROR";
                        }
                    }
                } else {
                    watchdogFreezeTicks = 0;
                    watchdogLastPositionMs = -1L;
                }
            } catch (Exception ignored) {
            }

            mainHandler.postDelayed(this, MULTI_SLOT_WATCHDOG_INTERVAL_MS);
        }
    };

    private void startMultiSlotWatchdog() {
        mainHandler.removeCallbacks(multiSlotWatchdogTicker);
        watchdogFreezeTicks = 0;
        watchdogLastPositionMs = -1L;
        if (isMultiSlot && currentIsLive && player != null) {
            mainHandler.postDelayed(multiSlotWatchdogTicker, MULTI_SLOT_WATCHDOG_INTERVAL_MS);
        }
    }

    private void stopMultiSlotWatchdog() {
        mainHandler.removeCallbacks(multiSlotWatchdogTicker);
        watchdogFreezeTicks = 0;
        watchdogLastPositionMs = -1L;
    }

    private void recoverMultiSlotPlayer() {
        if (!isMultiSlot || currentUrl == null || currentUrl.isEmpty()) return;
        float savedVolume = currentVolume;
        boolean savedAudioFocus = audioFocusEnabled;
        buildExoPlayer(getContext(), true);
        audioFocusEnabled = savedAudioFocus;
        currentVolume = savedVolume;
        if (player != null && audioAttributes != null) {
            try {
                player.setAudioAttributes(audioAttributes, audioFocusEnabled);
                player.setVolume(currentVolume);
            } catch (Exception ignored) {
            }
        }
        setMediaInternal(currentUrl, currentOptionsJson, true);
    }

    private volatile long cachedPositionMs = 0L;
    private volatile long cachedDurationMs = 0L;
    private volatile boolean cachedIsPlaying = false;
    private volatile boolean cachedIsEnded = false;
    private volatile boolean cachedHasError = false;
    private volatile String cachedVideoResolution = "";
    private volatile String cachedAudioTracksJson = "[]";
    private volatile String cachedSubtitleTracksJson = "[]";

    // Extended diagnostic fields exposed via getPlaybackSnapshotJson()
    private volatile String cachedPlaybackState = "IDLE";
    private volatile String cachedVideoCodec = "";
    private volatile String cachedAudioCodec = "";
    private volatile String cachedVideoDecoderName = "";
    private volatile String cachedAudioDecoderName = "";
    private volatile float cachedVideoFps = 0f;
    private volatile int cachedVideoBitrate = 0;
    private volatile int cachedAudioSampleRate = 0;
    private volatile int cachedAudioChannels = 0;
    private volatile int cachedAudioBitrate = 0;
    private volatile String cachedLastErrorCodeName = "";
    private volatile String cachedLastErrorMessage = "";
    private volatile String cachedLastErrorCauseChain = "";
    private volatile String cachedFailedRenderer = "";
    private volatile int cachedLastHttpStatus = 0;

    private final Runnable positionTicker = new Runnable() {
        @Override
        public void run() {
            if (player != null && !currentIsLive && player.isPlaying()) {
                refreshPositionSnapshot();
                mainHandler.postDelayed(this, 250);
            }
        }
    };

    private final Runnable liveDiagTicker = new Runnable() {
        @Override
        public void run() {
            if (player != null && currentIsLive && !isMultiSlot) {
                long bufferedAheadMs = Math.max(0L, player.getBufferedPosition() - player.getCurrentPosition());
                long totalBufMs = Math.max(0L, player.getTotalBufferedDuration());
                long liveOffsetMs = player.getCurrentLiveOffset();
                float speed = player.getPlaybackParameters() != null ? player.getPlaybackParameters().speed : 1.0f;
                long bwKbps = sharedBandwidthMeter != null ? (sharedBandwidthMeter.getBitrateEstimate() / 1000L) : -1L;
                recordLiveDiag(
                        "HEARTBEAT",
                        "state=" + cachedPlaybackState
                                + " playing=" + player.isPlaying()
                                + " mode=" + activeStreamKind
                                + " vDec=" + cachedVideoDecoderName
                                + " aDec=" + cachedAudioDecoderName
                                + " res=" + cachedVideoResolution
                                + " aheadMs=" + bufferedAheadMs
                                + " totalBufMs=" + totalBufMs
                                + " liveOffsetMs=" + (liveOffsetMs == C.TIME_UNSET ? -1L : liveOffsetMs)
                                + " speed=" + speed
                                + " bwKbps=" + bwKbps
                );
                mainHandler.postDelayed(this, 5000);
            }
        }
    };

    private void startLiveDiagTicker() {
        mainHandler.removeCallbacks(liveDiagTicker);
        if (player != null && currentIsLive && !isMultiSlot) {
            mainHandler.postDelayed(liveDiagTicker, 5000);
        }
    }

    private void stopLiveDiagTicker() {
        mainHandler.removeCallbacks(liveDiagTicker);
    }

    private void startPositionTicker() {
        mainHandler.removeCallbacks(positionTicker);
        if (player != null && !currentIsLive && player.isPlaying()) {
            mainHandler.postDelayed(positionTicker, 250);
        }
    }

    private void stopPositionTicker() {
        mainHandler.removeCallbacks(positionTicker);
    }

    public AchourNativePlayerView(Context context) {
        this(context, false, false);
    }

    public AchourNativePlayerView(Context context, boolean isMultiSlot) {
        this(context, isMultiSlot, isMultiSlot);
    }

    public AchourNativePlayerView(Context context, boolean isMultiSlot, boolean initialForLive) {
        super(context);
        this.isMultiSlot = isMultiSlot;
        this.resizeMode = isMultiSlot ? "fill" : "fit";
        initialize(context, initialForLive || isMultiSlot);
    }

    private static OkHttpClient getSharedOkHttpClient() {
        OkHttpClient existing = sharedOkHttpClient;
        if (existing != null) {
            return existing;
        }
        synchronized (AchourNativePlayerView.class) {
            if (sharedOkHttpClient == null) {
                sharedOkHttpClient = createUnsafeOkHttpClient(18, 12, 12, 64, 16);
            }
            return sharedOkHttpClient;
        }
    }

    private static OkHttpClient getMultiSlotOkHttpClient() {
        OkHttpClient existing = multiSlotOkHttpClient;
        if (existing != null) {
            return existing;
        }
        synchronized (AchourNativePlayerView.class) {
            if (multiSlotOkHttpClient == null) {
                multiSlotOkHttpClient = createUnsafeOkHttpClient(12, 6, 16, 48, 12);
            }
            return multiSlotOkHttpClient;
        }
    }

    public static void cancelSinglePlayerActiveCalls() {
        OkHttpClient client = sharedOkHttpClient;
        if (client == null) return;
        try {
            client.dispatcher().cancelAll();
        } catch (Exception ignored) {
        }
    }

    public static void evictSinglePlayerIdleConnections() {
        OkHttpClient client = sharedOkHttpClient;
        if (client == null) return;
        try {
            client.connectionPool().evictAll();
        } catch (Exception ignored) {
        }
    }

    public static void evictSinglePlayerNetworkConnections() {
        OkHttpClient client = sharedOkHttpClient;
        if (client == null) return;
        try {
            client.dispatcher().cancelAll();
        } catch (Exception ignored) {
        }
        try {
            client.connectionPool().evictAll();
        } catch (Exception ignored) {
        }
    }

    public static void evictIdleNetworkConnections() {
        evictSinglePlayerNetworkConnections();
        evictMultiSlotNetworkConnections();
    }

    public static void evictMultiSlotNetworkConnections() {
        OkHttpClient client = multiSlotOkHttpClient;
        if (client == null) return;
        try {
            client.dispatcher().cancelAll();
        } catch (Exception ignored) {
        }
        try {
            client.connectionPool().evictAll();
        } catch (Exception ignored) {
        }
    }

    private static OkHttpClient createUnsafeOkHttpClient(
            int readTimeoutSeconds,
            int connectTimeoutSeconds,
            int maxIdleConnections,
            int maxRequests,
            int maxRequestsPerHost
    ) {
        ConnectionPool connectionPool =
                new ConnectionPool(maxIdleConnections, 60, TimeUnit.SECONDS);
        okhttp3.Dispatcher dispatcher = new okhttp3.Dispatcher();
        dispatcher.setMaxRequests(maxRequests);
        dispatcher.setMaxRequestsPerHost(maxRequestsPerHost);

        try {
            final X509TrustManager trustManager = new X509TrustManager() {
                @Override
                public void checkClientTrusted(
                        X509Certificate[] chain,
                        String authType
                ) {
                }

                @Override
                public void checkServerTrusted(
                        X509Certificate[] chain,
                        String authType
                ) {
                }

                @Override
                public X509Certificate[] getAcceptedIssuers() {
                    return new X509Certificate[]{};
                }
            };

            final SSLContext sslContext = SSLContext.getInstance("TLS");
            sslContext.init(
                    null,
                    new TrustManager[]{trustManager},
                    new SecureRandom()
            );

            final SSLSocketFactory sslSocketFactory =
                    sslContext.getSocketFactory();

            return new OkHttpClient.Builder()
                    .sslSocketFactory(sslSocketFactory, trustManager)
                    .hostnameVerifier((hostname, session) -> true)
                    .dispatcher(dispatcher)
                    .connectionPool(connectionPool)
                    .followRedirects(true)
                    .followSslRedirects(true)
                    .retryOnConnectionFailure(true)
                    .connectTimeout(connectTimeoutSeconds, TimeUnit.SECONDS)
                    .readTimeout(readTimeoutSeconds, TimeUnit.SECONDS)
                    .writeTimeout(10, TimeUnit.SECONDS)
                    .build();

        } catch (Exception e) {
            return new OkHttpClient.Builder()
                    .dispatcher(dispatcher)
                    .connectionPool(connectionPool)
                    .followRedirects(true)
                    .followSslRedirects(true)
                    .retryOnConnectionFailure(true)
                    .connectTimeout(connectTimeoutSeconds, TimeUnit.SECONDS)
                    .readTimeout(readTimeoutSeconds, TimeUnit.SECONDS)
                    .writeTimeout(8, TimeUnit.SECONDS)
                    .build();
        }
    }

    private void cancelStaleHttpCallsBefore(int currentGeneration) {
        cancelStaleHttpCallsBefore(currentGeneration, "STALE_GENERATION");
    }

    private void cancelStaleHttpCallsBefore(int currentGeneration, String reason) {
        List<okhttp3.Call> toCancel = new ArrayList<>();
        int lastCanceledGen = -1;
        synchronized (activeHttpCalls) {
            Iterator<TrackedCall> it = activeHttpCalls.iterator();
            while (it.hasNext()) {
                TrackedCall tc = it.next();
                if (tc.generation < currentGeneration) {
                    toCancel.add(tc.call);
                    if (tc.generation > lastCanceledGen) {
                        lastCanceledGen = tc.generation;
                    }
                    it.remove();
                } else if (tc.call.isCanceled()) {
                    it.remove();
                }
            }
        }
        for (okhttp3.Call c : toCancel) {
            try {
                c.cancel();
            } catch (Exception ignored) {
            }
        }
        if (!toCancel.isEmpty() && lastCanceledGen > 0 && !isMultiSlot && currentIsLive) {
            String safeReason = (reason != null && !reason.isEmpty()) ? reason : "UNKNOWN";
            recordDiag(
                    "HTTP_CALLS_CANCELED",
                    "gen=" + lastCanceledGen
                            + " curGen=" + playbackGeneration
                            + " count=" + toCancel.size()
                            + " hadFirstFrame=" + (firstVideoFrameMs > 0L)
                            + " hadReady=" + hasReachedReadyForCurrentMedia
                            + " reason=" + safeReason,
                    true
            );
            try {
                AchourDiagnosticStore diag = AchourDiagnosticStore.peekInstance();
                if (diag != null) {
                    diag.markAttemptCanceled(
                            lastCanceledGen,
                            "canceled_calls=" + toCancel.size() + " reason=" + safeReason
                    );
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void cancelAllTrackedHttpCalls() {
        cancelStaleHttpCallsBefore(Integer.MAX_VALUE, "RESET_ALL");
    }

    private void cancelAllTrackedHttpCalls(String reason) {
        cancelStaleHttpCallsBefore(Integer.MAX_VALUE, reason);
    }

    private final SurfaceHolder.Callback surfaceDiagCallback = new SurfaceHolder.Callback() {
        @Override
        public void surfaceCreated(SurfaceHolder holder) {
            recordLiveDiag("SURFACE_CREATED", "type=SurfaceView isValid=" + (holder != null && holder.getSurface() != null && holder.getSurface().isValid()));
        }

        @Override
        public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
            recordLiveDiag("SURFACE_CHANGED", "fmt=" + format + " size=" + width + "x" + height);
        }

        @Override
        public void surfaceDestroyed(SurfaceHolder holder) {
            recordLiveDiag("SURFACE_DESTROYED", "type=SurfaceView");
        }
    };

    private void detachSurfaceDiagnostics() {
        if (attachedSurfaceHolder != null) {
            try {
                attachedSurfaceHolder.removeCallback(surfaceDiagCallback);
            } catch (Exception ignored) {
            }
            attachedSurfaceHolder = null;
        }
    }

    private void attachSurfaceDiagnostics(@Nullable PlayerView pv) {
        detachSurfaceDiagnostics();
        if (pv == null) return;
        View videoSurface = pv.getVideoSurfaceView();
        if (videoSurface instanceof SurfaceView) {
            SurfaceHolder holder = ((SurfaceView) videoSurface).getHolder();
            if (holder != null) {
                holder.addCallback(surfaceDiagCallback);
                attachedSurfaceHolder = holder;
            }
        }
    }

    private boolean shouldUseTextureViewForCurrentState() {
        // Keep SurfaceView fixed across Fire TV Live, 4K, HEVC, and phone playback (matching legacy layout
        // view_achour_player.xml) so channel zaps never swap TextureView <-> SurfaceView or recreate PlayerView.
        // TextureView on Fire OS 6 (API 25 / MT8695 + IMG GE8300) stalls hardware video frames while audio plays.
        return false;
    }

    private void ensurePlayerViewSurface(Context context, boolean useTextureView, boolean forceRecreate) {
        if (playerView != null && !forceRecreate && playerViewUsingTexture == useTextureView) {
            return;
        }
        ExoPlayer existingPlayer = this.player;
        if (playerView != null) {
            detachSurfaceDiagnostics();
            try {
                playerView.setKeepScreenOn(false);
                playerView.setPlayer(null);
            } catch (Exception ignored) {
            }
            removeView(playerView);
            recordDiag("SURFACE_VIEW_RECREATE", "useTexture=" + useTextureView + " force=" + forceRecreate, true);
        }

        int layoutId = useTextureView
                ? R.layout.view_achour_player_texture
                : R.layout.view_achour_player;
        playerView = (PlayerView) LayoutInflater.from(context).inflate(layoutId, this, false);
        playerViewUsingTexture = useTextureView;

        int contentFrameId = getResources().getIdentifier(
                "exo_content_frame",
                "id",
                context.getPackageName()
        );
        View contentFrameView = contentFrameId == 0
                ? null
                : playerView.findViewById(contentFrameId);
        contentFrame = (contentFrameView instanceof AspectRatioFrameLayout)
                ? (AspectRatioFrameLayout) contentFrameView
                : null;

        playerView.setUseController(false);
        applyResizeMode();
        playerView.setShutterBackgroundColor(Color.TRANSPARENT);
        if (isMultiSlot) {
            setBackgroundColor(Color.TRANSPARENT);
            playerView.setBackgroundColor(Color.TRANSPARENT);
            if (contentFrame != null) {
                contentFrame.setBackgroundColor(Color.TRANSPARENT);
            }
        }
        playerView.setFocusable(false);
        playerView.setFocusableInTouchMode(false);
        playerView.setKeepScreenOn(true);

        addView(
                playerView,
                new FrameLayout.LayoutParams(
                        LayoutParams.MATCH_PARENT,
                        LayoutParams.MATCH_PARENT
                )
        );
        attachSurfaceDiagnostics(playerView);
        recordDiag("SURFACE_INIT", "type=" + (useTextureView ? "TextureView" : "SurfaceView"), true);

        if (existingPlayer != null) {
            playerView.setPlayer(existingPlayer);
            applyResizeMode();
        }
    }

    private void initialize(Context context, boolean initialForLive) {
        ensurePlayerPrefsLoaded(context);
        setFocusable(false);
        setFocusableInTouchMode(false);
        setDescendantFocusability(FOCUS_BLOCK_DESCENDANTS);
        setClipChildren(true);
        setClipToPadding(true);

        ensurePlayerViewSurface(context, shouldUseTextureViewForCurrentState(), true);

        sharedBandwidthMeter = new DefaultBandwidthMeter.Builder(context.getApplicationContext())
                .build();

        OkHttpClient baseClient = isMultiSlot
                ? getMultiSlotOkHttpClient()
                : getSharedOkHttpClient();

        // Share ConnectionPool & Dispatcher while isolating per-player HTTP inspection
        trackedBaseOkHttpClient = baseClient.newBuilder()
                .addInterceptor(streamProbeTracker)
                .build();

        streamProbeTracker.setOnHttpResponseListener((evGen, reqUrl, finalUrl, statusCode, contentType, protocol, connectionHeader, redirectCount, redirectChain, detectedKind) -> {
            if (isMultiSlot || !currentIsLive || evGen <= 0) {
                return;
            }
            try {
                AchourDiagnosticStore diag = AchourDiagnosticStore.getInstance(getContext().getApplicationContext());
                diag.recordHttpResponse(
                        evGen,
                        reqUrl,
                        finalUrl,
                        statusCode,
                        contentType,
                        protocol,
                        connectionHeader,
                        redirectCount,
                        redirectChain,
                        detectedKind
                );
            } catch (Exception ignored) {
            }
        });

        streamProbeTracker.setOnKindProbedListener((probedGen, probedKind, probedUrl, probedCt) -> {
            if (isMultiSlot || !currentIsPublicM3u || !currentIsLive) {
                return;
            }
            if (probedGen <= 0 || probedGen != playbackGeneration) {
                return;
            }
            if (hasReachedReadyForCurrentMedia || triedContainerSwitch) {
                return;
            }
            if (!AchourStreamUtils.KIND_HLS.equals(probedKind)
                    && !AchourStreamUtils.KIND_DASH.equals(probedKind)
                    && !AchourStreamUtils.KIND_SS.equals(probedKind)
                    && !AchourStreamUtils.KIND_PROGRESSIVE.equals(probedKind)) {
                return;
            }
            mainHandler.post(() -> {
                if (isMultiSlot || !currentIsPublicM3u || !currentIsLive || pausedByUser) {
                    return;
                }
                if (probedGen != playbackGeneration) {
                    return;
                }
                if (hasReachedReadyForCurrentMedia || triedContainerSwitch || player == null) {
                    return;
                }
                if (probedKind.equals(activeStreamKind)) {
                    return;
                }
                if (AchourStreamUtils.KIND_HLS.equals(activeStreamKind)
                        && AchourStreamUtils.KIND_PROGRESSIVE.equals(probedKind)
                        && AchourStreamUtils.isMediaSegmentUrl(probedUrl)) {
                    return;
                }
                triedContainerSwitch = true;
                forcedStreamKind = probedKind;
                if (originalRequestedUrl != null
                        && !originalRequestedUrl.isEmpty()
                        && AchourStreamUtils.KIND_AMBIGUOUS.equals(
                                AchourStreamUtils.detectStreamTypeFromUrl(originalRequestedUrl))) {
                    rememberPublicKind(originalRequestedUrl, probedKind);
                }
                String targetUrl = (probedUrl != null
                        && (probedUrl.startsWith("http://") || probedUrl.startsWith("https://"))
                        && !AchourStreamUtils.isMediaSegmentUrl(probedUrl))
                        ? probedUrl
                        : currentUrl;
                recordDiag(
                        "PUBLIC_M3U_FAST_PROBE_SWITCH",
                        "gen=" + probedGen + " from=" + activeStreamKind + " to=" + forcedStreamKind,
                        true
                );
                setMediaInternal(targetUrl, currentOptionsJson, true);
            });
        });

        okhttp3.Call.Factory trackedCallFactory = new okhttp3.Call.Factory() {
            @Override
            public okhttp3.Call newCall(okhttp3.Request request) {
                final int sessionGen = activeHttpSessionGeneration;
                final int callGeneration = sessionGen > 0 ? sessionGen : -1;
                okhttp3.Request taggedRequest = request.newBuilder()
                        .tag(Integer.class, callGeneration)
                        .build();
                final okhttp3.Call call = trackedBaseOkHttpClient.newCall(taggedRequest);
                if (callGeneration <= 0) {
                    try {
                        call.cancel();
                    } catch (Exception ignored) {
                    }
                    return call;
                }
                synchronized (activeHttpCalls) {
                    if (activeHttpCalls.size() > 32) {
                        Iterator<TrackedCall> it = activeHttpCalls.iterator();
                        while (it.hasNext() && activeHttpCalls.size() > 24) {
                            TrackedCall oldest = it.next();
                            if (oldest.generation < playbackGeneration || oldest.call.isCanceled()) {
                                it.remove();
                            } else {
                                break;
                            }
                        }
                    }
                    activeHttpCalls.add(new TrackedCall(callGeneration, call));
                }
                return call;
            }
        };

        TransferListener startupAwareTransferListener = new TransferListener() {
            @Override
            public void onTransferInitializing(DataSource source, DataSpec dataSpec, boolean isNetwork) {
                if (sharedBandwidthMeter != null) {
                    sharedBandwidthMeter.onTransferInitializing(source, dataSpec, isNetwork);
                }
            }

            @Override
            public void onTransferStart(DataSource source, DataSpec dataSpec, boolean isNetwork) {
                if (sharedBandwidthMeter != null) {
                    sharedBandwidthMeter.onTransferStart(source, dataSpec, isNetwork);
                }
                if (currentIsLive && !isMultiSlot && isNetwork
                        && activeHttpSessionGeneration == playbackGeneration && playbackGeneration > 0) {
                    lastStartupProgressAtMs = System.currentTimeMillis();
                }
            }

            @Override
            public void onBytesTransferred(DataSource source, DataSpec dataSpec, boolean isNetwork, int bytesTransferred) {
                if (sharedBandwidthMeter != null) {
                    sharedBandwidthMeter.onBytesTransferred(source, dataSpec, isNetwork, bytesTransferred);
                }
                if (currentIsLive && !isMultiSlot && isNetwork && bytesTransferred > 0
                        && activeHttpSessionGeneration == playbackGeneration && playbackGeneration > 0) {
                    startupBytesLoaded += bytesTransferred;
                    long nowMs = System.currentTimeMillis();
                    lastStartupByteAtMs = nowMs;
                    lastStartupProgressAtMs = nowMs;
                }
            }

            @Override
            public void onTransferEnd(DataSource source, DataSpec dataSpec, boolean isNetwork) {
                if (sharedBandwidthMeter != null) {
                    sharedBandwidthMeter.onTransferEnd(source, dataSpec, isNetwork);
                }
            }
        };

        persistentHttpFactory = new OkHttpDataSource.Factory(trackedCallFactory)
                .setUserAgent("VLC/3.0.18 LibVLC/3.0.18")
                .setTransferListener(startupAwareTransferListener);

        // On Fire TV / API <= 25, use 0 flags to avoid MediaTek hardware decoder NAL parsing artifacts.
        // On standard devices (phones/tablets), use FLAG_ALLOW_NON_IDR_KEYFRAMES for fast Open-GOP zapping.
        // Do NOT set FLAG_DETECT_ACCESS_UNITS: live IPTV TS streams rarely transmit AUD NAL units,
        // which starves the decoder of frames for 5-6s and corrupts macroblocks into green/red lines.
        int tsPayloadFlags = AchourStreamUtils.isLegacyFireTvOrApi25()
                ? 0
                : DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES;

        DefaultExtractorsFactory extractorsFactory =
                new DefaultExtractorsFactory()
                        .setConstantBitrateSeekingEnabled(true)
                        .setTsExtractorTimestampSearchBytes(TS_SEARCH_BYTES)
                        .setTsExtractorFlags(tsPayloadFlags);

        DefaultHlsExtractorFactory hlsExtractorFactory =
                new DefaultHlsExtractorFactory(tsPayloadFlags, true);

        persistentMediaSourceFactory =
                new DefaultMediaSourceFactory(
                        persistentHttpFactory,
                        extractorsFactory
                );

        persistentHlsFactory =
                new HlsMediaSource.Factory(persistentHttpFactory)
                        .setExtractorFactory(hlsExtractorFactory)
                        .setAllowChunklessPreparation(false)
                        .setTimestampAdjusterInitializationTimeoutMs(8000L);

        DefaultExtractorsFactory liveExtractorsFactory =
                new DefaultExtractorsFactory()
                        .setConstantBitrateSeekingEnabled(false)
                        .setTsExtractorTimestampSearchBytes(LIVE_TS_SEARCH_BYTES)
                        .setTsExtractorFlags(tsPayloadFlags);

        DefaultLoadErrorHandlingPolicy liveErrorPolicy =
                new DefaultLoadErrorHandlingPolicy(isMultiSlot ? 3 : 4) {
                    @Override
                    public long getRetryDelayMsFor(LoadErrorHandlingPolicy.LoadErrorInfo loadErrorInfo) {
                        if (currentIsLive && !isMultiSlot && !hasReachedReadyForCurrentMedia) {
                            IOException ex = loadErrorInfo.exception;
                            if (currentIsPublicM3u && ex instanceof ParserException) {
                                // Do not waste retries re-fetching an #EXTM3U playlist under a TS extractor; let onPlayerError run CONTAINER_SWITCH immediately.
                                return C.TIME_UNSET;
                            }
                            if (ex instanceof HttpDataSource.InvalidResponseCodeException) {
                                int code = ((HttpDataSource.InvalidResponseCodeException) ex).responseCode;
                                if (isTerminalStartupHttpStatus(code)) {
                                    return C.TIME_UNSET;
                                }
                            }
                            if (loadErrorInfo.errorCount > 2) {
                                return C.TIME_UNSET;
                            }
                            return loadErrorInfo.errorCount == 1 ? 700L : 1400L;
                        }
                        if (currentIsLive && !isMultiSlot && hasReachedReadyForCurrentMedia) {
                            IOException ex = loadErrorInfo.exception;
                            // Keep HTTP status error handling (403/404/503/etc.) strictly untouched.
                            if (!(ex instanceof HttpDataSource.InvalidResponseCodeException)) {
                                if (loadErrorInfo.errorCount == 1) return 500L;
                                if (loadErrorInfo.errorCount == 2) return 1200L;
                            }
                        }
                        return super.getRetryDelayMsFor(loadErrorInfo);
                    }

                    @Nullable
                    @Override
                    public FallbackSelection getFallbackSelectionFor(
                            FallbackOptions fallbackOptions,
                            LoadErrorHandlingPolicy.LoadErrorInfo loadErrorInfo
                    ) {
                        if (currentIsLive
                                && !isMultiSlot
                                && !currentChannelUsesStalkerUa
                                && !AchourStreamUtils.isLikelyXtreamUrl(currentUrl)
                                && loadErrorInfo.exception instanceof HttpDataSource.InvalidResponseCodeException) {
                            int code = ((HttpDataSource.InvalidResponseCodeException) loadErrorInfo.exception).responseCode;
                            if (code == 404 || code == 410) {
                                String failedUri = (loadErrorInfo.loadEventInfo != null && loadErrorInfo.loadEventInfo.uri != null)
                                        ? normalizeVariantUrl(loadErrorInfo.loadEventInfo.uri.toString())
                                        : "";
                                boolean isSubPlaylist = !failedUri.isEmpty()
                                        && AchourStreamUtils.isDifferentHlsSubPlaylistUrl(failedUri, currentUrl);
                                if (isSubPlaylist) {
                                    recordDeadHlsVariant(failedUri, DEAD_VARIANT_HTTP_404_TTL_MS);
                                    excludedHlsVariantUrls.add(failedUri);
                                    if (!lastSelectedVideoQualityUrl.isEmpty()
                                            && lastSelectedVideoQualityUrl.equals(failedUri)) {
                                        lastSelectedVideoQualityUrl = "";
                                        selectedVideoQualityIndex = -1;
                                    }
                                    int variantCount = lastMasterVariantCount.get();
                                    int maxSkips = variantCount > 1
                                            ? Math.min(MAX_EXCLUDED_HLS_VARIANTS, variantCount - 1)
                                            : 0;
                                    if (!hasReachedReadyForCurrentMedia
                                            && maxSkips > 0
                                            && excludedHlsVariantUrls.size() <= maxSkips
                                            && hlsVariantRepreparePosted.compareAndSet(false, true)) {
                                        final int targetGen = playbackGeneration;
                                        final String targetUrl = currentUrl;
                                        final String targetOpts = currentOptionsJson;
                                        recordDiag(
                                                "HLS_VARIANT_FALLBACK",
                                                "code=" + code
                                                        + " action=REPREPARE_FILTERED"
                                                        + " uri=" + AchourStreamUtils.redactUrlForLog(failedUri)
                                                        + " excluded=" + excludedHlsVariantUrls.size() + "/" + maxSkips,
                                                true
                                        );
                                        mainHandler.post(() -> {
                                            if (playbackGeneration != targetGen || targetUrl == null || targetUrl.isEmpty()) {
                                                return;
                                            }
                                            setMediaInternal(targetUrl, targetOpts, true);
                                        });
                                        return null;
                                    }
                                }
                                if (fallbackOptions.isFallbackAvailable(FALLBACK_TYPE_TRACK)) {
                                    recordDiag(
                                            "HLS_VARIANT_FALLBACK",
                                            "code=" + code
                                                    + " action=EXCLUDE_TRACK"
                                                    + (failedUri.isEmpty() ? "" : " uri=" + AchourStreamUtils.redactUrlForLog(failedUri))
                                                    + " durationMs=" + DEFAULT_TRACK_EXCLUSION_MS,
                                            true
                                    );
                                    return new FallbackSelection(FALLBACK_TYPE_TRACK, DEFAULT_TRACK_EXCLUSION_MS);
                                }
                            }
                        }
                        return super.getFallbackSelectionFor(fallbackOptions, loadErrorInfo);
                    }

                    @Override
                    public int getMinimumLoadableRetryCount(int dataType) {
                        if (currentIsLive && !isMultiSlot && !hasReachedReadyForCurrentMedia) {
                            return 2;
                        }
                        return super.getMinimumLoadableRetryCount(dataType);
                    }
                };

        liveMediaSourceFactory =
                new DefaultMediaSourceFactory(
                        persistentHttpFactory,
                        new LiveTsSyncExtractorsFactory(liveExtractorsFactory)
                ).setLoadErrorHandlingPolicy(liveErrorPolicy);

        VariantFilteringHlsPlaylistParserFactory.ProbeBridge hlsProbeBridge =
                new VariantFilteringHlsPlaylistParserFactory.ProbeBridge() {
                    @Override
                    public boolean isProbeEnabled() {
                        return currentIsLive
                                && !isMultiSlot
                                && !currentChannelUsesStalkerUa
                                && !AchourStreamUtils.isLikelyXtreamUrl(currentUrl);
                    }

                    @Override
                    public int getGeneration() {
                        return playbackGeneration;
                    }

                    @Override
                    public String getPreferredVariantUrl() {
                        ChannelPlaybackProfile profile = getValidChannelProfile(
                                (originalRequestedUrl != null && !originalRequestedUrl.isEmpty())
                                        ? originalRequestedUrl
                                        : currentUrl
                        );
                        if (profile != null
                                && !profile.lastSuccessfulVariantUrl.isEmpty()
                                && !isDeadHlsVariant(profile.lastSuccessfulVariantUrl)) {
                            return profile.lastSuccessfulVariantUrl;
                        }
                        return "";
                    }

                    @Override
                    public OkHttpClient getOkHttpClient() {
                        return trackedBaseOkHttpClient;
                    }

                    @Override
                    public String getUserAgent() {
                        return currentHlsProbeUserAgent;
                    }

                    @Override
                    public Map<String, String> getHeaders() {
                        return currentHlsProbeHeaders;
                    }

                    @Override
                    public void onVariantsResolved(int generation, List<HlsVariantInfo> variants) {
                        if (generation != playbackGeneration) return;
                        activeMasterVariants = variants != null
                                ? Collections.unmodifiableList(new ArrayList<>(variants))
                                : Collections.emptyList();
                        mainHandler.post(() -> {
                            if (playbackGeneration != generation) return;
                            cachedVideoQualitiesJson = buildVideoQualitiesJson();
                        });
                    }

                    @Override
                    public void onDeadVariant(String variantUrl, long ttlMs, String reason) {
                        recordDeadHlsVariant(variantUrl, ttlMs);
                        recordDiag(
                                "HLS_PREPROBE_DEAD",
                                "reason=" + reason + " uri=" + AchourStreamUtils.redactUrlForLog(variantUrl),
                                true
                        );
                    }

                    @Override
                    public void onProbeSummary(String summary) {
                        recordDiag("HLS_PREPROBE_SUMMARY", summary, true);
                    }

                    @Override
                    public void onVariantSelectionComplete(
                            int generation,
                            boolean usedCache,
                            int total,
                            int kept,
                            int aliveCount,
                            int deadCount,
                            long probeElapsedMs
                    ) {
                        if (generation != playbackGeneration) return;
                        lastVariantProbeAliveCount = aliveCount;
                        lastVariantProbeDeadCount = deadCount;
                        lastVariantProbeElapsedMs = probeElapsedMs;
                        if (stageVariantSelectedMs < 0L) {
                            stageVariantSelectedMs = elapsedSinceAttemptStartMs();
                        }
                        recordDiag(
                                "STAGE_VARIANT_SELECTED",
                                "cached=" + usedCache
                                        + " total=" + total
                                        + " kept=" + kept
                                        + " alive=" + aliveCount
                                        + " dead=" + deadCount
                                        + " stageMs=" + stageVariantSelectedMs
                                        + " probeMs=" + probeElapsedMs,
                                true
                        );
                    }
                };

        VariantFilteringHlsPlaylistParserFactory liveHlsPlaylistParserFactory =
                new VariantFilteringHlsPlaylistParserFactory(
                        excludedHlsVariantUrls,
                        lastMasterVariantCount,
                        hlsProbeBridge
                );

        liveHlsFactory =
                new HlsMediaSource.Factory(persistentHttpFactory)
                        .setExtractorFactory(hlsExtractorFactory)
                        .setPlaylistParserFactory(liveHlsPlaylistParserFactory)
                        .setAllowChunklessPreparation(false)
                        .setTimestampAdjusterInitializationTimeoutMs(2500L)
                        .setLoadErrorHandlingPolicy(liveErrorPolicy);

        // Separate compatibility factories used ONLY when a channel stalls/freezes on standard
        // non-IDR TS handling (e.g., Open-GOP H.264 + MP2 broadcast channels).
        int compatTsPayloadFlags = AchourStreamUtils.isLegacyFireTvOrApi25()
                ? 0
                : DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES;

        DefaultExtractorsFactory liveCompatExtractorsFactory =
                new DefaultExtractorsFactory()
                        .setConstantBitrateSeekingEnabled(false)
                        .setTsExtractorTimestampSearchBytes(LIVE_TS_SEARCH_BYTES)
                        .setTsExtractorFlags(compatTsPayloadFlags);

        DefaultHlsExtractorFactory compatHlsExtractorFactory =
                new DefaultHlsExtractorFactory(compatTsPayloadFlags, true);

        liveCompatMediaSourceFactory =
                new DefaultMediaSourceFactory(
                        persistentHttpFactory,
                        liveCompatExtractorsFactory
                ).setLoadErrorHandlingPolicy(liveErrorPolicy);

        liveCompatHlsFactory =
                new HlsMediaSource.Factory(persistentHttpFactory)
                        .setExtractorFactory(compatHlsExtractorFactory)
                        .setPlaylistParserFactory(liveHlsPlaylistParserFactory)
                        .setAllowChunklessPreparation(false)
                        .setTimestampAdjusterInitializationTimeoutMs(8000L)
                        .setLoadErrorHandlingPolicy(liveErrorPolicy);

        buildExoPlayer(context, initialForLive || isMultiSlot);
    }

    private DefaultLoadControl createLoadControl(boolean forLive) {

        if (isMultiSlot) {
            return new DefaultLoadControl.Builder()
                    .setBufferDurationsMs(
                            3000,
                            15000,
                            1000,
                            1500
                    )
                    .setTargetBufferBytes(10 * 1024 * 1024)
                    .setPrioritizeTimeOverSizeThresholds(true)
                    .setBackBuffer(1000, false)
                    .build();
        }

        if (forLive) {
            return new DefaultLoadControl.Builder()
                    .setBufferDurationsMs(
                            6000,   // minBufferMs: keep steady-state live buffer ahead of slow segments
                            20000,  // maxBufferMs: bounded live headroom without bloated memory
                            1500,   // bufferForPlaybackMs: UNCHANGED so startup stays fast
                            2500    // bufferForPlaybackAfterRebufferMs: prevent rapid stall-resume loops
                    )
                    .setTargetBufferBytes(16 * 1024 * 1024)
                    .setPrioritizeTimeOverSizeThresholds(true)
                    .setBackBuffer(2000, false)
                    .build();
        }

        return new DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                        10000,
                        30000,
                        1200,
                        2500
                )
                .setTargetBufferBytes(24 * 1024 * 1024)
                .setPrioritizeTimeOverSizeThresholds(true)
                .setBackBuffer(5000, false)
                .build();
    }

    private String stateToName(int state) {
        switch (state) {
            case Player.STATE_BUFFERING:
                return "BUFFERING";
            case Player.STATE_READY:
                return "READY";
            case Player.STATE_ENDED:
                return "ENDED";
            case Player.STATE_IDLE:
            default:
                return "IDLE";
        }
    }

    private void buildExoPlayer(Context context, boolean forLive) {
        buildExoPlayer(context, forLive, true);
    }

    private void buildExoPlayer(Context context, boolean forLive, boolean advanceGeneration) {
        if (advanceGeneration) {
            playbackGeneration++;
        }
        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.removeCallbacks(liveStartupWatchdog);
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
        mainHandler.removeCallbacks(pendingFreezeReprepareRunnable);
        audioRecoveryScheduled = false;
        silentAudioCheckPending = false;
        audioTrackInitializedForMedia = false;
        videoFreezeRecoveryInProgress = false;
        lastEscalatedAudioStageForSession = -1;
        stopPositionTicker();
        stopLiveDiagTicker();
        stopMultiSlotWatchdog();
        stopLiveVideoFreezeWatchdog();

        boolean targetUseTexture = shouldUseTextureViewForCurrentState();

        if (playerView != null) {
            playerView.setPlayer(null);
        }

        if (player != null) {
            try {
                player.setPlayWhenReady(false);
                player.stop();
                player.clearMediaItems();
            } catch (Exception ignored) {
            }
            try {
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }

        // Keep PlayerView fixed during Live channel switches without tearing down SurfaceView.
        // Recreate only when transitioning from Live TV to VOD on the single player so the old Live SurfaceView buffer never leaks into VOD.
        boolean forceRecreateForLiveToVod = !isMultiSlot && playerView != null && configuredForLive && !forLive;
        ensurePlayerViewSurface(context, targetUseTexture, forceRecreateForLiveToVod);

        configuredForLive = forLive;
        videoFallbackStage = Math.max(
                AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST,
                Math.min(AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER, videoFallbackStage)
        );
        audioFallbackStage = Math.max(
                AchourRenderersFactory.AUDIO_STAGE_AUTO,
                Math.min(AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC, audioFallbackStage)
        );
        builtVideoFallbackStage = videoFallbackStage;
        builtAudioFallbackStage = audioFallbackStage;

        DefaultLoadControl loadControl = createLoadControl(forLive);

        boolean nextLibAvailable = FfmpegLibrary.isAvailable();
        recordDiag(
                "NEXTLIB_INIT",
                "ffmpegAvailable=" + nextLibAvailable
                        + " forLive=" + forLive
                        + " vStage=" + builtVideoFallbackStage
                        + " aStage=" + builtAudioFallbackStage
                        + " h264Supports=" + (nextLibAvailable && FfmpegLibrary.supportsFormat(MimeTypes.VIDEO_H264))
                        + " hevcSupports=" + (nextLibAvailable && FfmpegLibrary.supportsFormat(MimeTypes.VIDEO_H265)),
                true
        );

        // Never apply global MediaTek FFmpeg overrides across all channels; keep FFmpeg escalation strictly per-channel.
        final boolean applySessionMtkAvc = false;
        final boolean applySessionMtkHevc = false;
        builtSessionMtkPreferFfmpegAvc = false;
        builtSessionMtkPreferFfmpegHevc = false;

        DefaultRenderersFactory renderersFactory = isMultiSlot
                ? new NextRenderersFactory(context)
                        .setEnableDecoderFallback(true)
                        .setExtensionRendererMode(
                                DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
                        )
                        .setAllowedVideoJoiningTimeMs(forLive ? 2000L : 5000L)
                : new CompatNextRenderersFactory(
                        context,
                        builtVideoFallbackStage,
                        builtAudioFallbackStage,
                        applySessionMtkAvc,
                        applySessionMtkHevc
                ).setAllowedVideoJoiningTimeMs(forLive ? 2000L : 5000L);
        if (Build.VERSION.SDK_INT <= 25) {
            renderersFactory
                    .setEnableAudioFloatOutput(false)
                    .setEnableAudioTrackPlaybackParams(false);
        }

        audioAttributes = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build();

        DefaultMediaSourceFactory baseSourceFactory = forLive && liveMediaSourceFactory != null
                ? liveMediaSourceFactory
                : persistentMediaSourceFactory;

        DefaultTrackSelector trackSelector = new DefaultTrackSelector(context);
        trackSelector.setParameters(
                trackSelector.getParameters()
                        .buildUpon()
                        .setTunnelingEnabled(false)
                        .build()
        );

        ExoPlayer.Builder builder = new ExoPlayer.Builder(context, renderersFactory)
                .setTrackSelector(trackSelector)
                .setLoadControl(loadControl)
                .setMediaSourceFactory(baseSourceFactory)
                .setReleaseTimeoutMs(2000L)
                .setDetachSurfaceTimeoutMs(1500L);

        if (sharedBandwidthMeter != null) {
            builder.setBandwidthMeter(sharedBandwidthMeter);
        }

        player = builder.build();
        if (renderersFactory instanceof CompatNextRenderersFactory) {
            CompatNextRenderersFactory compatRf = (CompatNextRenderersFactory) renderersFactory;
            builtFfmpegAudioVerifiedForMp2 = compatRf.isFfmpegAudioVerifiedForMp2();
            builtFfmpegAudioVerifiedForMp1 = compatRf.isFfmpegAudioVerifiedForMp1();
            builtFfmpegVideoVerifiedForHevc = compatRf.isFfmpegVideoVerifiedForHevc();
            builtFfmpegVideoVerifiedForH264 = compatRf.isFfmpegVideoVerifiedForH264();
            builtAudioSinkPcmVerified = compatRf.isAudioSinkVerifiedForPcm();
        } else {
            builtFfmpegAudioVerifiedForMp2 = false;
            builtFfmpegAudioVerifiedForMp1 = false;
            builtFfmpegVideoVerifiedForHevc = false;
            builtFfmpegVideoVerifiedForH264 = false;
            builtAudioSinkPcmVerified = false;
        }

        player.setAudioAttributes(audioAttributes, audioFocusEnabled);
        if (isMultiSlot) {
            player.setVolume(currentVolume);
            player.setTrackSelectionParameters(
                    player.getTrackSelectionParameters()
                            .buildUpon()
                            .setMaxVideoSize(MULTI_SLOT_MAX_VIDEO_WIDTH, MULTI_SLOT_MAX_VIDEO_HEIGHT)
                            .setMaxVideoBitrate(MULTI_SLOT_MAX_VIDEO_BITRATE)
                            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                            .build()
            );
        }
        player.setVideoScalingMode(
                isMultiSlot
                        ? C.VIDEO_SCALING_MODE_SCALE_TO_FIT_WITH_CROPPING
                        : C.VIDEO_SCALING_MODE_SCALE_TO_FIT
        );
        player.setSeekParameters(SeekParameters.CLOSEST_SYNC);

        player.setVideoFrameMetadataListener(new VideoFrameMetadataListener() {
            @Override
            public void onVideoFrameAboutToBeRendered(
                    long presentationTimeUs,
                    long releaseTimeNs,
                    Format format,
                    @Nullable MediaFormat mediaFormat
            ) {
                lastVideoFrameRenderedTimeMs = System.currentTimeMillis();
                totalRenderedVideoFrames++;
                consecutiveDroppedVideoFrames = 0;
            }
        });

        player.addAnalyticsListener(new AnalyticsListener() {
            @Override
            public void onPlaybackStateChanged(EventTime eventTime, int state) {
                cachedPlaybackState = stateToName(state);
                if (player == null) return;

                if (state == Player.STATE_READY) {
                    hasReachedReadyForCurrentMedia = true;
                    if (readyEpochMs == 0L) {
                        readyEpochMs = System.currentTimeMillis();
                    }
                    mainHandler.removeCallbacks(liveStartupWatchdog);
                    scheduleSilentAudioCheckIfNeeded();
                }

                if (!currentIsLive || isMultiSlot) return;

                long bufferedAheadMs = Math.max(0L, player.getBufferedPosition() - player.getCurrentPosition());
                long totalBufMs = Math.max(0L, player.getTotalBufferedDuration());
                long liveOffsetMs = player.getCurrentLiveOffset();
                float speed = player.getPlaybackParameters() != null ? player.getPlaybackParameters().speed : 1.0f;

                if (state == Player.STATE_BUFFERING) {
                    if (liveBufferingStartedAtMs == 0L) {
                        liveBufferingStartedAtMs = System.currentTimeMillis();
                    }
                    recordLiveDiag(
                            "STATE_BUFFERING",
                            "aheadMs=" + bufferedAheadMs
                                    + " totalBufMs=" + totalBufMs
                                    + " liveOffsetMs=" + (liveOffsetMs == C.TIME_UNSET ? -1L : liveOffsetMs)
                                    + " speed=" + speed
                                    + " bwKbps=" + (lastBandwidthEstimateBps > 0 ? lastBandwidthEstimateBps / 1000L : -1L)
                    );
                } else if (state == Player.STATE_READY) {
                    long stallMs = liveBufferingStartedAtMs > 0L
                            ? (System.currentTimeMillis() - liveBufferingStartedAtMs)
                            : 0L;
                    liveBufferingStartedAtMs = 0L;
                    boolean ffmpegUsed = cachedVideoDecoderName != null
                            && cachedVideoDecoderName.toLowerCase(Locale.ROOT).contains("ffmpeg");
                    recordLiveDiag(
                            "STATE_READY",
                            "stallMs=" + stallMs
                                    + " mode=" + activeStreamKind
                                    + " vStage=" + builtVideoFallbackStage
                                    + " compatTs=" + compatTsMode
                                    + " ffmpegUsed=" + ffmpegUsed
                                    + " retry=" + retryCount
                                    + " vCodec=" + cachedVideoCodec
                                    + " vDec=" + cachedVideoDecoderName
                                    + " res=" + cachedVideoResolution
                                    + " aCodec=" + cachedAudioCodec
                                    + " aDec=" + cachedAudioDecoderName
                                    + " sr=" + cachedAudioSampleRate
                                    + " ch=" + cachedAudioChannels
                                    + " aheadMs=" + bufferedAheadMs
                    );
                }
            }

            @Override
            public void onVideoDecoderInitialized(
                    EventTime eventTime,
                    String decoderName,
                    long initializedTimestampMs,
                    long initializationDurationMs
            ) {
                if (!isEventFromCurrentGeneration(eventTime)) return;
                cachedVideoDecoderName = decoderName != null ? decoderName : "";
                boolean isFfmpegVideo = cachedVideoDecoderName.toLowerCase(Locale.ROOT).contains("ffmpeg");
                if (stageVideoDecoderMs < 0L) {
                    stageVideoDecoderMs = elapsedSinceAttemptStartMs();
                }
                recordDiag(
                        "VIDEO_DECODER",
                        "name=" + cachedVideoDecoderName
                                + " isFfmpeg=" + isFfmpegVideo
                                + " initMs=" + initializationDurationMs
                                + " stageMs=" + stageVideoDecoderMs
                                + " vStage=" + builtVideoFallbackStage
                                + " remembered=" + (currentRememberedHintLabel.isEmpty() ? "none" : currentRememberedHintLabel)
                                + " mode=" + activeStreamKind
                                + " compatTs=" + compatTsMode,
                        true
                );
            }

            @Override
            public void onAudioDecoderInitialized(
                    EventTime eventTime,
                    String decoderName,
                    long initializedTimestampMs,
                    long initializationDurationMs
            ) {
                if (!isEventFromCurrentGeneration(eventTime)) return;
                cachedAudioDecoderName = decoderName != null ? decoderName : "";
                if (stageAudioDecoderMs < 0L) {
                    stageAudioDecoderMs = elapsedSinceAttemptStartMs();
                }
                refreshTrackSnapshots();
                recordDiag(
                        "AUDIO_DECODER",
                        "name=" + cachedAudioDecoderName
                                + " initMs=" + initializationDurationMs
                                + " stageMs=" + stageAudioDecoderMs
                                + " aStage=" + builtAudioFallbackStage,
                        true
                );
            }

            @Override
            public void onVideoInputFormatChanged(
                    EventTime eventTime,
                    Format format,
                    @Nullable DecoderReuseEvaluation decoderReuseEvaluation
            ) {
                if (format == null) return;
                cachedVideoMime = format.sampleMimeType != null ? format.sampleMimeType : "";
                cachedVideoCodec = cachedVideoMime
                        + (format.codecs != null && !format.codecs.isEmpty() ? " (" + format.codecs + ")" : "");
                if (format.width > 0 && format.height > 0) {
                    cachedVideoResolution = format.width + "x" + format.height;
                }
                if (format.frameRate > 0f) {
                    cachedVideoFps = format.frameRate;
                }
                if (format.bitrate > 0) {
                    cachedVideoBitrate = format.bitrate;
                }
                // Early smart host+MIME+res+FPS FFmpeg jump before MediaCodec wastes time failing
                if (currentIsLive
                        && !isMultiSlot
                        && !hasReachedReadyForCurrentMedia
                        && !currentChannelUsedHostFfmpegHint
                        && videoFallbackStage < AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER
                        && FfmpegLibrary.isAvailable()
                        && FfmpegLibrary.supportsFormat(cachedVideoMime)) {
                    FfmpegHostHint matched = lookupHostFfmpegHint(
                            currentUrl,
                            cachedVideoMime,
                            format.height,
                            format.frameRate
                    );
                    if (matched != null) {
                        currentChannelUsedHostFfmpegHint = true;
                        currentMatchedFfmpegHintKey = matched.key;
                        currentRememberedHintLabel = matched.key.startsWith("dev|")
                                ? "ffmpeg_device_sig(" + matched.key + ")"
                                : "ffmpeg_host_sig(" + matched.key + ")";
                        videoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
                        if (!compatTsMode) {
                            compatTsMode = true;
                        }
                        needsDecoderRebuildOnRetry = true;
                        retryTargetGeneration = playbackGeneration;
                        recordDiag(
                                "FFMPEG_HOST_HINT_APPLY",
                                "sig=" + matched.key
                                        + " mime=" + cachedVideoMime
                                        + " res=" + format.width + "x" + format.height
                                        + " fps=" + format.frameRate
                                        + " delayMs=0",
                                true
                        );
                        mainHandler.removeCallbacks(retryRunnable);
                        mainHandler.post(retryRunnable);
                        return;
                    }
                }
                recordDiag(
                        "VIDEO_FORMAT",
                        AchourStreamUtils.formatVideoDetails(format)
                                + (decoderReuseEvaluation != null ? " reuse=" + decoderReuseEvaluation.result : ""),
                        false
                );
            }

            @Override
            public void onAudioInputFormatChanged(
                    EventTime eventTime,
                    Format format,
                    @Nullable DecoderReuseEvaluation decoderReuseEvaluation
            ) {
                if (format == null) return;
                String audioMime = format.sampleMimeType != null ? format.sampleMimeType.toLowerCase(Locale.ROOT) : "";
                String audioCodecs = format.codecs != null ? format.codecs.toLowerCase(Locale.ROOT) : "";
                if (audioMime.contains("mpeg-l2") || audioMime.contains("mpeg-l1") || audioMime.equals("audio/mp2") || audioMime.equals("audio/x-mp2") || audioCodecs.contains("mp2") || audioCodecs.contains("mp1")) {
                    currentChannelUsesMp2Audio = true;
                }
                cachedAudioCodec = (format.sampleMimeType != null ? format.sampleMimeType : "")
                        + (format.codecs != null && !format.codecs.isEmpty() ? " (" + format.codecs + ")" : "");
                cachedAudioSampleRate = Math.max(0, format.sampleRate);
                cachedAudioChannels = Math.max(0, format.channelCount);
                cachedAudioBitrate = Math.max(0, format.bitrate);
                refreshTrackSnapshots();
                recordDiag(
                        "AUDIO_FORMAT",
                        "codec=" + cachedAudioCodec
                                + " sr=" + cachedAudioSampleRate
                                + " ch=" + cachedAudioChannels
                                + " bitrate=" + cachedAudioBitrate,
                        false
                );
            }

            @Override
            public void onAudioTrackInitialized(EventTime eventTime, AudioSink.AudioTrackConfig audioTrackConfig) {
                audioTrackInitializedForMedia = true;
                if (!currentIsLive || isMultiSlot || audioTrackConfig == null) return;
                recordLiveDiag(
                        "AUDIO_TRACK_INIT",
                        "enc=" + audioTrackConfig.encoding
                                + " sr=" + audioTrackConfig.sampleRate
                                + " chCfg=" + audioTrackConfig.channelConfig
                                + " buf=" + audioTrackConfig.bufferSize
                                + " aDec=" + cachedAudioDecoderName
                );
            }

            @Override
            public void onAudioPositionAdvancing(EventTime eventTime, long playoutStartSystemTimeMs) {
                if (!currentIsLive || isMultiSlot || audioFirstStartMs > 0L) return;
                audioFirstStartMs = System.currentTimeMillis();
                long audioStartDeltaMs = channelSwitchStartMs > 0L
                        ? (audioFirstStartMs - channelSwitchStartMs)
                        : -1L;
                recordLiveDiag(
                        "AUDIO_STARTED",
                        "deltaMs=" + audioStartDeltaMs
                                + " aCodec=" + cachedAudioCodec
                                + " aDec=" + cachedAudioDecoderName
                );
            }

            @Override
            public void onSurfaceSizeChanged(EventTime eventTime, int width, int height) {
                recordLiveDiag("SURFACE_SIZE", width + "x" + height);
            }

            @Override
            public void onRenderedFirstFrame(EventTime eventTime, Object output, long renderTimeMs) {
                if (!isEventFromCurrentGeneration(eventTime)) return;
                long now = System.currentTimeMillis();
                lastVideoFrameRenderedTimeMs = now;
                lastStartupProgressAtMs = now;
                if (firstVideoFrameMs == 0L) {
                    firstVideoFrameMs = now;
                }
                if (stageFirstFrameMs < 0L) {
                    stageFirstFrameMs = elapsedSinceAttemptStartMs();
                }
                totalRenderedVideoFrames++;
                consecutiveDroppedVideoFrames = 0;
                long firstFrameDeltaMs = channelSwitchStartMs > 0L ? (now - channelSwitchStartMs) : -1L;
                long avDeltaMs = audioFirstStartMs > 0L ? (now - audioFirstStartMs) : -1L;
                recordLiveDiag(
                        "FIRST_FRAME_RENDERED",
                        "vDec=" + cachedVideoDecoderName
                                + " vCodec=" + cachedVideoCodec
                                + " res=" + cachedVideoResolution
                                + " vStage=" + builtVideoFallbackStage
                                + " stageMs=" + stageFirstFrameMs
                                + " switchToFrameMs=" + firstFrameDeltaMs
                                + " audioToFrameMs=" + avDeltaMs
                                + " stableReady=" + hasReachedReadyForCurrentMedia
                );
                if (hasReachedReadyForCurrentMedia) {
                    saveVerifiedChannelProfileIfReady();
                    recordVerifiedHostFfmpegHintIfNeeded();
                }
            }

            @Override
            public void onVideoCodecError(EventTime eventTime, Exception videoCodecError) {
                String chain = AchourStreamUtils.buildThrowableChain(videoCodecError);
                cachedLastErrorCauseChain = chain;
                recordDiag("VIDEO_CODEC_ERROR", chain, true);
                triggerVideoFreezeRecovery("VIDEO_CODEC_ERROR: " + chain);
            }

            @Override
            public void onAudioCodecError(EventTime eventTime, Exception audioCodecError) {
                String chain = AchourStreamUtils.buildThrowableChain(audioCodecError);
                cachedLastErrorCauseChain = chain;
                recordDiag("AUDIO_CODEC_ERROR", chain, true);
                triggerAudioFallbackRecovery("AUDIO_CODEC_ERROR: " + chain);
            }

            @Override
            public void onAudioSinkError(EventTime eventTime, Exception audioSinkError) {
                String chain = AchourStreamUtils.buildThrowableChain(audioSinkError);
                cachedLastErrorCauseChain = chain;
                recordDiag("AUDIO_SINK_ERROR", chain, true);
                triggerAudioFallbackRecovery("AUDIO_SINK_ERROR: " + chain);
            }

            @Override
            public void onLoadCompleted(EventTime eventTime, LoadEventInfo loadEventInfo, MediaLoadData mediaLoadData) {
                if (!currentIsLive || isMultiSlot || !isEventFromCurrentGeneration(eventTime)) return;
                if (loadEventInfo.bytesLoaded > 0L) {
                    long loadNow = System.currentTimeMillis();
                    startupBytesLoaded += loadEventInfo.bytesLoaded;
                    lastStartupProgressAtMs = loadNow;
                    if (hasReachedReadyForCurrentMedia) {
                        lastPostReadyLoadActivityAtMs = loadNow;
                    }
                }
                long elapsedMs = elapsedSinceAttemptStartMs();
                if (mediaLoadData != null && mediaLoadData.dataType == C.DATA_TYPE_MANIFEST && loadEventInfo.uri != null) {
                    String loadedUri = normalizeVariantUrl(loadEventInfo.uri.toString());
                    if (AchourStreamUtils.KIND_HLS.equals(activeStreamKind)) {
                        boolean isSub = AchourStreamUtils.isDifferentHlsSubPlaylistUrl(loadedUri, currentUrl);
                        if (!isSub) {
                            if (stageMasterPlaylistMs < 0L) {
                                stageMasterPlaylistMs = elapsedMs;
                                recordDiag(
                                        "STAGE_MASTER_PLAYLIST",
                                        "stageMs=" + stageMasterPlaylistMs
                                                + " durMs=" + loadEventInfo.loadDurationMs
                                                + " bytes=" + loadEventInfo.bytesLoaded,
                                        true
                                );
                            }
                        } else {
                            if (!loadedUri.isEmpty() && !isDeadHlsVariant(loadedUri)) {
                                lastObservedHlsVariantUrl = loadedUri;
                            }
                            if (stageSubPlaylistMs < 0L) {
                                stageSubPlaylistMs = elapsedMs;
                                recordDiag(
                                        "STAGE_SUB_PLAYLIST",
                                        "stageMs=" + stageSubPlaylistMs
                                                + " durMs=" + loadEventInfo.loadDurationMs
                                                + " bytes=" + loadEventInfo.bytesLoaded
                                                + " uri=" + AchourStreamUtils.redactUrlForLog(loadedUri),
                                        true
                                );
                            }
                        }
                    }
                } else if (mediaLoadData != null
                        && mediaLoadData.dataType == C.DATA_TYPE_MEDIA
                        && stageFirstSegmentMs < 0L
                        && loadEventInfo.bytesLoaded > 0L) {
                    stageFirstSegmentMs = elapsedMs;
                    recordDiag(
                            "STAGE_FIRST_SEGMENT",
                            "stageMs=" + stageFirstSegmentMs
                                    + " durMs=" + loadEventInfo.loadDurationMs
                                    + " bytes=" + loadEventInfo.bytesLoaded,
                            true
                    );
                }
                refreshStartupProgressSnapshot();
                if (loadEventInfo.loadDurationMs >= 1500L) {
                    long kbps = loadEventInfo.loadDurationMs > 0
                            ? (loadEventInfo.bytesLoaded * 8L) / loadEventInfo.loadDurationMs
                            : 0L;
                    recordLiveDiag(
                            "SLOW_LOAD",
                            "type=" + mediaLoadData.dataType
                                    + " durMs=" + loadEventInfo.loadDurationMs
                                    + " bytes=" + loadEventInfo.bytesLoaded
                                    + " kbps=" + kbps
                                    + " postReady=" + hasReachedReadyForCurrentMedia
                                    + " bufMs=" + cachedTotalBufferedMs
                    );
                }
            }

            @Override
            public void onLoadError(
                    EventTime eventTime,
                    LoadEventInfo loadEventInfo,
                    MediaLoadData mediaLoadData,
                    IOException error,
                    boolean wasCanceled
            ) {
                if (!isEventFromCurrentGeneration(eventTime)) {
                    return;
                }
                boolean isCallCanceled = wasCanceled || isCancellationException(error);
                String chain = AchourStreamUtils.buildThrowableChain(error);
                if (!isCallCanceled) {
                    cachedLastErrorCauseChain = chain;
                    if (streamProbeTracker.lastHttpStatus > 0) {
                        cachedLastHttpStatus = streamProbeTracker.lastHttpStatus;
                    }
                }
                recordDiag(
                        "LOAD_ERROR",
                        "type=" + mediaLoadData.dataType
                                 + " target=" + (loadEventInfo.uri != null ? AchourStreamUtils.redactUrlForLog(loadEventInfo.uri.toString()) : "")
                                 + " durMs=" + loadEventInfo.loadDurationMs
                                 + " canceled=" + isCallCanceled
                                 + " http=" + streamProbeTracker.lastHttpStatus
                                 + " ct=" + streamProbeTracker.lastContentType
                                 + " cause=" + chain,
                        !isCallCanceled
                );
            }

            @Override
            public void onDroppedVideoFrames(EventTime eventTime, int droppedFrames, long elapsedMs) {
                if (!currentIsLive || isMultiSlot) return;
                consecutiveDroppedVideoFrames += droppedFrames;
                if (droppedFrames >= 5) {
                    recordLiveDiag(
                            "DROPPED_FRAMES",
                            "count=" + droppedFrames
                                    + " totalConsecutive=" + consecutiveDroppedVideoFrames
                                    + " elapsedMs=" + elapsedMs
                    );
                }
            }

            @Override
            public void onAudioUnderrun(
                    EventTime eventTime,
                    int bufferSize,
                    long bufferSizeMs,
                    long elapsedSinceLastFeedMs
            ) {
                if (!currentIsLive || isMultiSlot) return;
                long now = System.currentTimeMillis();
                if (lastAudioUnderrunAtMs > 0L && (now - lastAudioUnderrunAtMs) <= 5000L) {
                    consecutiveAudioUnderruns++;
                } else {
                    consecutiveAudioUnderruns = 1;
                }
                lastAudioUnderrunAtMs = now;

                recordLiveDiag(
                        "AUDIO_UNDERRUN",
                        "bufMs=" + bufferSizeMs
                                + " gapMs=" + elapsedSinceLastFeedMs
                                + " count=" + consecutiveAudioUnderruns
                );

                if (!audioRecoveryScheduled
                        && audioFallbackStage < AchourRenderersFactory.AUDIO_STAGE_FFMPEG_PCM
                        && consecutiveAudioUnderruns >= 4
                        && player != null) {
                    long aheadMs = Math.max(0L, player.getBufferedPosition() - player.getCurrentPosition());
                    if (aheadMs >= 1000L) {
                        triggerAudioFallbackRecovery(
                                "REPEATED_AUDIO_UNDERRUN(count=" + consecutiveAudioUnderruns
                                        + ", aheadMs=" + aheadMs + ")"
                        );
                    }
                }
            }

            @Override
            public void onBandwidthEstimate(
                    EventTime eventTime,
                    int totalLoadTimeMs,
                    long totalBytesLoaded,
                    long bitrateEstimate
            ) {
                if (!isEventFromCurrentGeneration(eventTime)) {
                    return;
                }
                lastBandwidthEstimateBps = bitrateEstimate;
                if (currentIsLive && !isMultiSlot && totalBytesLoaded > 0L) {
                    startupBytesLoaded = Math.max(startupBytesLoaded, totalBytesLoaded);
                    lastStartupProgressAtMs = System.currentTimeMillis();
                    refreshStartupProgressSnapshot();
                }
            }
        });

        player.addListener(new Player.Listener() {

            @Override
            public void onPlayerError(PlaybackException error) {
                if (player == null) return;
                MediaItem curItem = player.getCurrentMediaItem();
                if (curItem != null && curItem.mediaId != null && curItem.mediaId.startsWith("gen_")
                        && !("gen_" + playbackGeneration).equals(curItem.mediaId)) {
                    return;
                }
                if (isCancellationException(error)) {
                    return;
                }

                mainHandler.removeCallbacks(retryRunnable);
                mainHandler.removeCallbacks(liveStartupWatchdog);

                AchourStreamUtils.ErrorDiagnostics diag =
                        AchourStreamUtils.inspectPlaybackException(error);

                cachedLastErrorCodeName = diag.errorCodeName;
                cachedLastErrorMessage = diag.errorMessage;
                cachedLastErrorCauseChain = diag.causeChain;
                cachedFailedRenderer = diag.failedRenderer;
                cachedLastHttpStatus = diag.httpStatus > 0
                        ? diag.httpStatus
                        : streamProbeTracker.lastHttpStatus;

                recordDiag(
                        "PLAYER_ERROR",
                        "code=" + diag.errorCodeName
                                + " retry=" + retryCount
                                + " vStage=" + videoFallbackStage
                                + " aStage=" + audioFallbackStage
                                + " mode=" + activeStreamKind
                                + " renderer=" + diag.failedRenderer
                                + " vDec=" + cachedVideoDecoderName
                                + " aDec=" + cachedAudioDecoderName
                                + " http=" + cachedLastHttpStatus
                                + " ct=" + streamProbeTracker.lastContentType
                                + " probedKind=" + streamProbeTracker.lastDetectedKind
                                + " cause=" + diag.causeChain,
                        true
                );
                if (currentIsLive && !isMultiSlot && playbackGeneration > 0) {
                    try {
                        AchourDiagnosticStore store = AchourDiagnosticStore.peekInstance();
                        if (store != null) {
                            store.markAttemptError(playbackGeneration, diag.errorCodeName, diag.errorMessage, diag.causeChain, false);
                        }
                    } catch (Exception ignored) {
                    }
                }

                if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                    if (retryCount < MAX_RETRIES) {
                        retryCount++;
                        try {
                            player.seekToDefaultPosition();
                            player.prepare();
                            player.play();
                        } catch (Exception ignored) {
                        }
                    } else {
                        declareTerminalPlaybackFailure("BEHIND_LIVE_WINDOW_EXHAUSTED");
                    }
                    return;
                }

                boolean isDecoderErr = AchourStreamUtils.isDecoderErrorCode(error.errorCode);
                boolean isAudioErr = isDecoderErr && AchourStreamUtils.isAudioError(error);
                boolean isVideoErr = isDecoderErr && AchourStreamUtils.isVideoError(error);
                boolean isVideoDecoderErr = isDecoderErr && isVideoErr && !isAudioErr;
                boolean isHlsLive = currentIsLive && AchourStreamUtils.KIND_HLS.equals(activeStreamKind);

                String failedHttpUrl = AchourStreamUtils.extractInvalidHttpStatusUrl(error);
                boolean isDeadVariantStatus = diag.httpStatus == 404 || diag.httpStatus == 410;
                boolean isSubPlaylist404 = isHlsLive
                        && !isMultiSlot
                        && !currentChannelUsesStalkerUa
                        && !AchourStreamUtils.isLikelyXtreamUrl(currentUrl)
                        && isDeadVariantStatus
                        && !failedHttpUrl.isEmpty()
                        && AchourStreamUtils.isDifferentHlsSubPlaylistUrl(failedHttpUrl, currentUrl);
                if (isSubPlaylist404) {
                    String normalizedFailedUrl = normalizeVariantUrl(failedHttpUrl);
                    recordDeadHlsVariant(normalizedFailedUrl, DEAD_VARIANT_HTTP_404_TTL_MS);
                    if (!lastSelectedVideoQualityUrl.isEmpty()
                            && lastSelectedVideoQualityUrl.equals(normalizedFailedUrl)) {
                        lastSelectedVideoQualityUrl = "";
                        selectedVideoQualityIndex = -1;
                    }
                    int variantCount = lastMasterVariantCount.get();
                    int maxSkipsAllowed = variantCount > 1
                            ? Math.min(MAX_EXCLUDED_HLS_VARIANTS, variantCount - 1)
                            : 0;
                    if (maxSkipsAllowed > 0
                            && excludedHlsVariantUrls.size() < maxSkipsAllowed
                            && (excludedHlsVariantUrls.add(normalizedFailedUrl)
                                || hlsVariantRepreparePosted.compareAndSet(false, true))) {
                        recordDiag(
                                "HLS_SKIP_DEAD_VARIANT",
                                "skipped=" + AchourStreamUtils.redactUrlForLog(normalizedFailedUrl)
                                        + " status=" + diag.httpStatus
                                        + " excluded=" + excludedHlsVariantUrls.size() + "/" + maxSkipsAllowed,
                                true
                        );
                        setMediaInternal(currentUrl, currentOptionsJson, true);
                        return;
                    }
                }
                boolean isSubResource404 = (diag.httpStatus == 404
                        || error.errorCode == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS)
                        && !failedHttpUrl.isEmpty()
                        && (AchourStreamUtils.isMediaSegmentUrl(failedHttpUrl) || isSubPlaylist404);
                if (isSubResource404 && diag.httpStatus == 404) {
                    recordDiag(
                            "HTTP_404_SUBRESOURCE",
                            "mode=" + activeStreamKind
                                    + " seg=" + AchourStreamUtils.redactUrlForLog(failedHttpUrl)
                                    + " action=KEEP_MAIN_URL",
                            true
                    );
                }

                // 1. Dynamic HLS <-> Progressive TS recovery (handles redirects, Content-Type mismatches, #EXTM3U inside .ts or extensionless URLs)
                //    Never switch HLS -> Progressive prematurely due to a video decoder failure.
                String probedKind = streamProbeTracker.lastDetectedKind;
                boolean probeDisagrees = (AchourStreamUtils.KIND_HLS.equals(probedKind)
                        || AchourStreamUtils.KIND_DASH.equals(probedKind)
                        || AchourStreamUtils.KIND_SS.equals(probedKind)
                        || AchourStreamUtils.KIND_PROGRESSIVE.equals(probedKind))
                        && !probedKind.equals(activeStreamKind);
                boolean isContainerManifestErr = AchourStreamUtils.isContainerOrManifestErrorCode(error.errorCode);

                if (!isVideoDecoderErr
                        && !triedContainerSwitch
                        && (probeDisagrees || isContainerManifestErr)
                        && currentUrl != null
                        && !currentUrl.isEmpty()) {
                    triedContainerSwitch = true;
                    if (currentIsPublicM3u) {
                        forgetPublicKind(originalRequestedUrl);
                        forgetPublicKind(currentUrl);
                    }
                    if (probeDisagrees) {
                        forcedStreamKind = probedKind;
                    } else {
                        forcedStreamKind = AchourStreamUtils.KIND_HLS.equals(activeStreamKind)
                                ? AchourStreamUtils.KIND_PROGRESSIVE
                                : AchourStreamUtils.KIND_HLS;
                    }
                    String targetUrl = currentUrl;
                    String probedUrl = streamProbeTracker.lastFinalUrl;
                    if (probedUrl != null
                            && (probedUrl.startsWith("http://") || probedUrl.startsWith("https://"))
                            && !AchourStreamUtils.isMediaSegmentUrl(probedUrl)
                            && !probedUrl.equals(currentUrl)) {
                        targetUrl = probedUrl;
                    }
                    recordDiag(
                            "CONTAINER_SWITCH",
                            "from=" + activeStreamKind + " to=" + forcedStreamKind
                                    + " reason=" + (probeDisagrees ? "probeDisagrees(" + probedKind + ")" : diag.errorCodeName)
                                    + " target=" + AchourStreamUtils.redactUrlForLog(targetUrl),
                            true
                    );
                    setMediaInternal(targetUrl, currentOptionsJson, true);
                    return;
                }

                // 1b. HTTP 404 on a remembered alternate URL (main resource only, never HLS segment 404 or video decoder error):
                //     revert ONCE to the original playlist URL requested by the user.
                boolean isMainHttp404 = !isSubResource404
                        && (diag.httpStatus == 404
                        || (error.errorCode == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS
                        && cachedLastHttpStatus == 404));
                if (!isVideoDecoderErr
                        && isMainHttp404
                        && usedRememberedAlternateUrl
                        && !retriedOriginalFromRememberedAlt
                        && originalRequestedUrl != null
                        && !originalRequestedUrl.isEmpty()
                        && currentUrl != null
                        && !originalRequestedUrl.equals(currentUrl)) {
                    retriedOriginalFromRememberedAlt = true;
                    usedRememberedAlternateUrl = false;
                    forgetAlternateUrl(originalRequestedUrl);
                    forgetPublicKind(originalRequestedUrl);
                    forcedStreamKind = AchourStreamUtils.KIND_AUTO;
                    triedContainerSwitch = false;
                    triedFallbackFormat = false;
                    recordDiag(
                            "HTTP_404_REVERT_ORIG",
                            "fromAlt=" + AchourStreamUtils.redactUrlForLog(currentUrl)
                                    + " toOrig=" + AchourStreamUtils.redactUrlForLog(originalRequestedUrl)
                                    + " httpUrl=" + AchourStreamUtils.redactUrlForLog(failedHttpUrl),
                            true
                    );
                    setMediaInternal(originalRequestedUrl, currentOptionsJson, true);
                    return;
                }

                // For open/public M3U streams, if a cached redirected URL expired or failed, revert to original playlist URL cleanly
                if (!isVideoDecoderErr
                        && !isSubResource404
                        && currentIsPublicM3u
                        && !retriedOriginalFromRememberedAlt
                        && originalRequestedUrl != null
                        && !originalRequestedUrl.isEmpty()
                        && currentUrl != null
                        && !originalRequestedUrl.equals(currentUrl)) {
                    retriedOriginalFromRememberedAlt = true;
                    usedRememberedAlternateUrl = false;
                    forgetAlternateUrl(originalRequestedUrl);
                    forgetPublicKind(originalRequestedUrl);
                    forcedStreamKind = AchourStreamUtils.KIND_AUTO;
                    triedContainerSwitch = false;
                    triedFallbackFormat = false;
                    recordDiag("PUBLIC_M3U_REVERT_ORIG", "fromAlt=" + AchourStreamUtils.redactUrlForLog(currentUrl), true);
                    setMediaInternal(originalRequestedUrl, currentOptionsJson, true);
                    return;
                }

                // 2. Per-channel compatibility fallback when a decoder fails on THIS channel (strictly independent Audio vs Video)
                if (!isMultiSlot && isDecoderErr && currentUrl != null) {
                    boolean escalated = false;

                    if (isAudioErr && !isVideoErr) {
                        int nextAudio = getNextAudioFallbackStage(audioFallbackStage);
                        if (nextAudio > audioFallbackStage
                                && audioFallbackAttemptsForCurrentChannel < MAX_AUDIO_FALLBACK_ATTEMPTS
                                && lastEscalatedAudioStageForSession != audioFallbackStage) {
                            lastEscalatedAudioStageForSession = audioFallbackStage;
                            audioFallbackAttemptsForCurrentChannel++;
                            audioFallbackStage = nextAudio;
                            rememberAudioStageForCurrentChannel(audioFallbackStage);
                            escalated = true;
                        }
                    } else if (isVideoErr && !isAudioErr) {
                        if (isHlsLive && error.errorCode == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED) {
                            // Stay strictly on HLS and escalate video decoder to FFmpeg (+ compatTsMode) when supported
                            forcedStreamKind = AchourStreamUtils.KIND_HLS;
                            String errMime = AchourStreamUtils.extractDecoderErrorMimeType(error);
                            String videoMime = !errMime.isEmpty()
                                    ? errMime
                                    : (cachedVideoMime != null && !cachedVideoMime.isEmpty() ? cachedVideoMime : MimeTypes.VIDEO_H264);
                            boolean isH264 = MimeTypes.VIDEO_H264.equalsIgnoreCase(videoMime);
                            boolean isHevc = MimeTypes.VIDEO_H265.equalsIgnoreCase(videoMime);
                            boolean isAvcOrHevc = isH264 || isHevc;
                            boolean isMtkContext = isMtkDecoderContext(diag);
                            boolean isC2AndroidFailure = isC2AndroidDecoderFailure(diag);
                            boolean ffmpegAvailable = FfmpegLibrary.isAvailable();
                            boolean ffmpegSupportsMime = ffmpegAvailable && FfmpegLibrary.supportsFormat(videoMime);
                            boolean ffmpegVerified = isH264
                                    ? (builtFfmpegVideoVerifiedForH264 && ffmpegSupportsMime)
                                    : (isHevc ? (builtFfmpegVideoVerifiedForHevc && ffmpegSupportsMime) : ffmpegSupportsMime);

                            // Scope MediaTek/c2.android FFmpeg fallback strictly to the failing channel
                            // so healthy H.264/HEVC channels keep fast hardware MediaCodec decoding.
                            int prevStage = videoFallbackStage;
                            boolean canTryVideoRecovery = videoFallbackAttemptsForCurrentChannel < MAX_VIDEO_FALLBACK_ATTEMPTS
                                    && lastEscalatedVideoStageForSession != videoFallbackStage;
                            int targetStage = prevStage;
                            if (canTryVideoRecovery) {
                                if ((ffmpegVerified || ((isMtkContext || isC2AndroidFailure) && isAvcOrHevc && ffmpegSupportsMime))
                                        && prevStage < AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
                                    targetStage = AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
                                } else {
                                    targetStage = getNextVideoFallbackStage(prevStage);
                                }
                            }
                            boolean enabledCompatTs = false;
                            if (canTryVideoRecovery && !compatTsMode) {
                                compatTsMode = true;
                                rememberCompatTsForCurrentChannel();
                                enabledCompatTs = true;
                            }

                            if (canTryVideoRecovery && (targetStage > prevStage || enabledCompatTs)) {
                                lastEscalatedVideoStageForSession = prevStage;
                                videoFallbackAttemptsForCurrentChannel++;
                                if (targetStage > prevStage) {
                                    videoFallbackStage = targetStage;
                                    rememberVideoStageForCurrentChannel(videoFallbackStage);
                                    if (targetStage >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
                                        currentChannelEscalatedFromMediaCodecFailure = true;
                                    }
                                }
                                recordDiag(
                                        "HLS_VIDEO_DECODER_RECOVERY",
                                        "reason=" + diag.errorCodeName
                                                + " mime=" + videoMime
                                                + " fromMode=" + activeStreamKind
                                                + " toMode=" + forcedStreamKind
                                                + " vStage=" + prevStage + "->" + videoFallbackStage
                                                + " mtk=" + isMtkContext
                                                + " c2Android=" + isC2AndroidFailure
                                                + " channelScoped=true"
                                                + " remembered=" + (currentRememberedHintLabel.isEmpty() ? "none" : currentRememberedHintLabel)
                                                + " ffmpegAvail=" + ffmpegAvailable
                                                + " ffmpegSupports=" + ffmpegSupportsMime
                                                + " ffmpegVerified=" + ffmpegVerified
                                                + " ffmpegSelected=" + (videoFallbackStage >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER && ffmpegSupportsMime)
                                                + " compatTs=" + compatTsMode
                                                + " attempt=" + videoFallbackAttemptsForCurrentChannel + "/" + MAX_VIDEO_FALLBACK_ATTEMPTS
                                                + " delayMs=100",
                                        true
                                );
                                needsDecoderRebuildOnRetry = true;
                                retryCount++;
                                retryTargetGeneration = playbackGeneration;
                                mainHandler.postDelayed(retryRunnable, 100L);
                                return;
                            }

                            if (currentChannelUsedHostFfmpegHint && !currentMatchedFfmpegHintKey.isEmpty()) {
                                invalidateHostFfmpegHint(getContext(), currentMatchedFfmpegHintKey);
                                currentChannelUsedHostFfmpegHint = false;
                                currentMatchedFfmpegHintKey = "";
                            }

                            if (ffmpegSupportsMime) {
                                rememberSessionVideoStageForCurrentChannel(AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER);
                            }
                            recordDiag(
                                    "HLS_VIDEO_DECODER_EXHAUSTED",
                                    "reason=" + diag.errorCodeName
                                            + " mime=" + videoMime
                                            + " mode=" + activeStreamKind
                                            + " vStage=" + videoFallbackStage
                                            + " mtk=" + isMtkContext
                                            + " c2Android=" + isC2AndroidFailure
                                            + " channelScoped=true"
                                            + " ffmpegVerified=" + ffmpegVerified
                                            + " compatTs=" + compatTsMode
                                            + " attempts=" + videoFallbackAttemptsForCurrentChannel,
                                    true
                            );
                            if (!hasReachedReadyForCurrentMedia) {
                                handleLiveStartupErrorOrDefer("HLS_VIDEO_DECODER_EXHAUSTED", false);
                            } else {
                                declareTerminalPlaybackFailure("HLS_VIDEO_DECODER_EXHAUSTED");
                            }
                            return;
                        }

                        int nextVideo = getNextVideoFallbackStage(videoFallbackStage);
                        if (nextVideo > videoFallbackStage) {
                            videoFallbackStage = nextVideo;
                            rememberVideoStageForCurrentChannel(videoFallbackStage);
                            escalated = true;
                        }
                    }

                    if (escalated) {
                        if (!currentIsLive) {
                            long pos = Math.max(0L, player.getCurrentPosition());
                            if (pos > 2000L) {
                                pendingResumePositionMs = pos;
                            }
                        }
                        needsDecoderRebuildOnRetry = true;
                        retryCount++;
                        retryTargetGeneration = playbackGeneration;
                        mainHandler.postDelayed(retryRunnable, 150L);
                        return;
                    }
                }
                if (isMultiSlot && error.errorCode >= PlaybackException.ERROR_CODE_DECODER_INIT_FAILED) {
                    if (retryCount < 2) {
                        retryCount = 2;
                    }
                }

                // Bounded HTTP User-Agent + Accept-Language fallback (matching Web Preview proxy UA list)
                // Only runs on Live non-Xtream non-Stalker requests rejected by 401/403/406/429.
                int effectiveHttpStatus = diag.httpStatus > 0 ? diag.httpStatus : cachedLastHttpStatus;
                boolean isUaRetryableHttp = effectiveHttpStatus == 401
                        || effectiveHttpStatus == 403
                        || effectiveHttpStatus == 406
                        || effectiveHttpStatus == 429;
                if (!isMultiSlot
                        && currentIsLive
                        && !isVideoDecoderErr
                        && !isSubResource404
                        && !currentChannelUsesStalkerUa
                        && currentUrl != null
                        && !AchourStreamUtils.isLikelyXtreamUrl(currentUrl)
                        && (!currentChannelHasExplicitUa || currentActiveUserAgent.startsWith("VLC/"))
                        && isUaRetryableHttp
                        && httpUaFallbackIndex < LIVE_FALLBACK_USER_AGENTS.length) {
                    String prevUa = currentActiveUserAgent;
                    httpUaFallbackIndex++;
                    String nextUa = LIVE_FALLBACK_USER_AGENTS[httpUaFallbackIndex - 1];
                    recordDiag(
                            "HTTP_UA_FALLBACK",
                            "http=" + effectiveHttpStatus
                                    + " host=" + extractHostSafe(currentUrl)
                                    + " oldUa=" + prevUa
                                    + " newUa=" + nextUa
                                    + " attempt=" + httpUaFallbackIndex + "/" + LIVE_FALLBACK_USER_AGENTS.length
                                    + " delayMs=120",
                            true
                    );
                    needsDecoderRebuildOnRetry = false;
                    retryCount++;
                    retryTargetGeneration = playbackGeneration;
                    mainHandler.postDelayed(retryRunnable, 120L);
                    return;
                }

                // For explicit HTTP auth/policy errors (400/401/403/410/451) before READY, defer NO SIGNAL until >= 19.5s on Live without retry spam
                if (!hasReachedReadyForCurrentMedia
                        && isTerminalStartupHttpStatus(cachedLastHttpStatus)
                        && cachedLastHttpStatus != 404) {
                    handleLiveStartupErrorOrDefer("STARTUP_HTTP_" + cachedLastHttpStatus, true);
                    return;
                }

                // 3. Alternate .ts <-> .m3u8 URL fallback for live streams
                //    Never trigger alternate URL switch for an HLS sub-resource 404 or an HLS video decoder failure.
                if (currentIsLive && !triedFallbackFormat && !isSubResource404 && !(isHlsLive && isVideoDecoderErr) && currentUrl != null) {
                    String altUrl = AchourStreamUtils.buildAlternateStreamUrl(currentUrl);
                    if (altUrl != null) {
                        triedFallbackFormat = true;
                        forcedStreamKind = AchourStreamUtils.KIND_AUTO;
                        setMediaInternal(altUrl, currentOptionsJson, true);
                        return;
                    }
                }

                if (!hasReachedReadyForCurrentMedia) {
                    boolean hardHttp = isTerminalStartupHttpStatus(cachedLastHttpStatus);
                    String reason = hardHttp
                            ? ("STARTUP_HTTP_" + cachedLastHttpStatus)
                            : ("STARTUP_PLAYER_ERROR_" + diag.errorCodeName);
                    handleLiveStartupErrorOrDefer(reason, hardHttp);
                    return;
                }

                if (retryCount < MAX_RETRIES) {
                    retryCount++;
                    long delay = Math.min(3000L, 400L * retryCount);
                    retryTargetGeneration = playbackGeneration;
                    mainHandler.postDelayed(retryRunnable, delay);
                } else {
                    declareTerminalPlaybackFailure("PLAYER_ERROR_" + diag.errorCodeName);
                }
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if ((playbackState == Player.STATE_IDLE || backgroundAutoRetryActive) && cachedHasError && playbackState != Player.STATE_READY) {
                    cachedPlaybackState = "ERROR";
                    cachedIsPlaying = false;
                } else if (isStartupRecovering && !hasReachedReadyForCurrentMedia && playbackState == Player.STATE_IDLE && !cachedHasError) {
                    cachedPlaybackState = "BUFFERING";
                } else {
                    cachedPlaybackState = stateToName(playbackState);
                }

                if (playbackState == Player.STATE_BUFFERING && currentIsLive && !isMultiSlot && playbackGeneration > 0) {
                    try {
                        AchourDiagnosticStore store = AchourDiagnosticStore.peekInstance();
                        if (store != null) {
                            store.recordChannelLifecycleEvent(playbackGeneration, "media3", "STATE_BUFFERING", "mode=" + activeStreamKind);
                        }
                    } catch (Exception ignored) {
                    }
                } else if (playbackState == Player.STATE_READY) {
                    if (currentIsLive && !isMultiSlot && playbackGeneration > 0) {
                        try {
                            AchourDiagnosticStore store = AchourDiagnosticStore.peekInstance();
                            if (store != null) {
                                store.markAttemptReady(playbackGeneration, activeStreamKind);
                            }
                        } catch (Exception ignored) {
                        }
                    }
                    hasReachedReadyForCurrentMedia = true;
                    isStartupRecovering = false;
                    deferredErrorRetryDone = false;
                    deferredErrorRetryNeedsRebuild = false;
                    deferredFailureTargetGeneration = -1;
                    deferredFailureReason = "";
                    backgroundAutoRetryActive = false;
                    autoRetryAttemptCount = 0;
                    autoRetryGeneration = -1;
                    mainHandler.removeCallbacks(deferredErrorRetryRunnable);
                    mainHandler.removeCallbacks(deferredStartupFailureRunnable);
                    mainHandler.removeCallbacks(liveAutoRetryRunnable);
                    if (readyEpochMs == 0L) {
                        readyEpochMs = System.currentTimeMillis();
                    }
                    if (!currentIsPublicM3u
                            && originalRequestedUrl != null && !originalRequestedUrl.isEmpty()
                            && currentUrl != null && !currentUrl.isEmpty()
                            && !originalRequestedUrl.equals(currentUrl)) {
                        rememberAlternateUrl(originalRequestedUrl, currentUrl);
                    }
                    if (currentIsPublicM3u
                            && originalRequestedUrl != null && !originalRequestedUrl.isEmpty()
                            && AchourStreamUtils.KIND_AMBIGUOUS.equals(AchourStreamUtils.detectStreamTypeFromUrl(originalRequestedUrl))
                            && (AchourStreamUtils.KIND_HLS.equals(activeStreamKind)
                            || AchourStreamUtils.KIND_PROGRESSIVE.equals(activeStreamKind))) {
                        rememberPublicKind(originalRequestedUrl, activeStreamKind);
                    }
                    if (currentIsPublicM3u
                            && httpUaFallbackIndex > 0
                            && currentUrl != null && !currentUrl.isEmpty()
                            && currentActiveUserAgent != null && !currentActiveUserAgent.isEmpty()) {
                        rememberUaForHost(currentUrl, currentActiveUserAgent);
                    }
                    mainHandler.removeCallbacks(liveStartupWatchdog);
                    cachedIsEnded = false;
                    cachedHasError = false;
                    cachedPlaybackState = "READY";
                    retryCount = 0;
                    watchdogFreezeTicks = 0;

                    refreshPositionSnapshot();
                    applyGlobalVideoQualityIfNeeded();
                    refreshTrackSnapshots();
                    refreshVideoResolution();
                    if (stageReadyMs < 0L) {
                        stageReadyMs = elapsedSinceAttemptStartMs();
                        recordDiag(
                                "STARTUP_TIMING_SUMMARY",
                                "masterMs=" + stageMasterPlaylistMs
                                        + " subMs=" + stageSubPlaylistMs
                                        + " variantMs=" + stageVariantSelectedMs
                                        + " firstSegMs=" + stageFirstSegmentMs
                                        + " tracksMs=" + stageTracksDetectedMs
                                        + " vDecMs=" + stageVideoDecoderMs
                                        + " aDecMs=" + stageAudioDecoderMs
                                        + " firstFrameMs=" + stageFirstFrameMs
                                        + " readyMs=" + stageReadyMs
                                        + " probeMs=" + lastVariantProbeElapsedMs
                                        + " alive=" + lastVariantProbeAliveCount
                                        + " dead=" + lastVariantProbeDeadCount
                                        + " bufMs=" + cachedTotalBufferedMs
                                        + " vDec=" + cachedVideoDecoderName
                                        + " remembered=" + (currentRememberedHintLabel.isEmpty() ? "none" : currentRememberedHintLabel)
                                        + " " + formatEffectiveQualityModeForDiag(),
                                true
                        );
                    }
                    saveVerifiedChannelProfileIfReady();
                    recordVerifiedHostFfmpegHintIfNeeded();
                    recordMediaCodecHealthyHostMimeIfNeeded();
                    scheduleSilentAudioCheckIfNeeded();

                } else if (playbackState == Player.STATE_ENDED) {
                    mainHandler.removeCallbacks(liveStartupWatchdog);
                    mainHandler.removeCallbacks(silentAudioCheckRunnable);
                    cachedIsEnded = true;
                    cachedIsPlaying = false;

                    stopPositionTicker();
                    refreshPositionSnapshot();

                    if (currentIsLive && !isMultiSlot && !hasReachedReadyForCurrentMedia) {
                        handleLiveStartupErrorOrDefer("STARTUP_ENDED_EMPTY", false);
                    }
                }
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                if (isPlaying) {
                    hasReachedReadyForCurrentMedia = true;
                    isStartupRecovering = false;
                    deferredErrorRetryDone = false;
                    deferredFailureTargetGeneration = -1;
                    deferredFailureReason = "";
                    backgroundAutoRetryActive = false;
                    autoRetryAttemptCount = 0;
                    autoRetryGeneration = -1;
                    mainHandler.removeCallbacks(deferredErrorRetryRunnable);
                    mainHandler.removeCallbacks(deferredStartupFailureRunnable);
                    mainHandler.removeCallbacks(liveAutoRetryRunnable);
                    cachedHasError = false;
                    cachedPlaybackState = "READY";
                    if (readyEpochMs == 0L) {
                        readyEpochMs = System.currentTimeMillis();
                    }
                    mainHandler.removeCallbacks(liveStartupWatchdog);
                }
                cachedIsPlaying = isPlaying;
                refreshPositionSnapshot();

                if (isPlaying && !currentIsLive) {
                    startPositionTicker();
                } else {
                    stopPositionTicker();
                }
            }

            @Override
            public void onTracksChanged(Tracks tracks) {
                if (tracks != null) {
                    if (!tracks.getGroups().isEmpty()) {
                        startupTracksDetected = true;
                        lastStartupProgressAtMs = System.currentTimeMillis();
                        if (stageTracksDetectedMs < 0L) {
                            stageTracksDetectedMs = elapsedSinceAttemptStartMs();
                            recordDiag(
                                    "STAGE_TRACKS_DETECTED",
                                    "stageMs=" + stageTracksDetectedMs
                                            + " groups=" + tracks.getGroups().size(),
                                    true
                            );
                        }
                    }
                    for (Tracks.Group g : tracks.getGroups()) {
                        if (g.length <= 0) continue;
                        Format f = g.getTrackFormat(0);
                        String trackMime = f.sampleMimeType != null ? f.sampleMimeType.toLowerCase(Locale.ROOT) : "";
                        String trackCodecs = f.codecs != null ? f.codecs.toLowerCase(Locale.ROOT) : "";
                        boolean isMp2OrMp1 = trackMime.contains("mpeg-l2")
                                || trackMime.contains("mpeg-l1")
                                || trackMime.equals("audio/mp2")
                                || trackMime.equals("audio/x-mp2")
                                || trackCodecs.contains("mp2")
                                || trackCodecs.contains("mp1");
                        if (g.getType() == C.TRACK_TYPE_AUDIO && isMp2OrMp1) {
                            currentChannelUsesMp2Audio = true;
                            if (!compatTsMode) {
                                compatTsMode = true;
                                rememberCompatTsForCurrentChannel();
                            }
                        } else if (g.getType() == C.TRACK_TYPE_VIDEO
                                && (cachedVideoMime == null || cachedVideoMime.isEmpty())) {
                            cachedVideoMime = f.sampleMimeType;
                        }
                    }
                }
                applyGlobalVideoQualityIfNeeded();
                refreshTrackSnapshots();
                refreshStartupProgressSnapshot();
                if (hasReachedReadyForCurrentMedia) {
                    scheduleSilentAudioCheckIfNeeded();
                }
            }

            @Override
            public void onVideoSizeChanged(VideoSize videoSize) {
                if (videoSize != null
                        && videoSize.width > 0
                        && videoSize.height > 0) {

                    cachedVideoResolution =
                            videoSize.width + "x" + videoSize.height;
                    sourceAspectRatio = videoSize.width
                            * videoSize.pixelWidthHeightRatio
                            / (float) videoSize.height;
                    if (videoSize.unappliedRotationDegrees == 90
                            || videoSize.unappliedRotationDegrees == 270) {
                        sourceAspectRatio = 1.0f / sourceAspectRatio;
                    }
                    mainHandler.post(AchourNativePlayerView.this::applyResizeMode);

                } else {
                    refreshVideoResolution();
                }
            }

            @Override
            public void onPositionDiscontinuity(
                    Player.PositionInfo oldPosition,
                    Player.PositionInfo newPosition,
                    int reason
            ) {
                refreshPositionSnapshot();
            }
        });

        if (playerView != null) {
            playerView.setPlayer(player);
            applyResizeMode();
            recordLiveDiag("SURFACE_REATTACHED", "useTexture=" + playerViewUsingTexture + " vStage=" + builtVideoFallbackStage);
        }
    }

    private void refreshPositionSnapshot() {
        if (player == null) return;

        cachedPositionMs = Math.max(
                0L,
                player.getCurrentPosition()
        );

        long dur = player.getDuration();

        cachedDurationMs =
                (dur == C.TIME_UNSET || dur < 0L) ? 0L : dur;

        cachedIsPlaying = player.isPlaying();
        refreshStartupProgressSnapshot();
    }

    private void refreshStartupProgressSnapshot() {
        if (player == null) return;
        try {
            long bufMs = Math.max(0L, player.getTotalBufferedDuration());
            if (bufMs > cachedTotalBufferedMs) {
                lastStartupProgressAtMs = System.currentTimeMillis();
            }
            cachedTotalBufferedMs = bufMs;
        } catch (Exception ignored) {
        }
    }

    private void refreshVideoResolution() {
        if (player == null) {
            cachedVideoResolution = "";
            return;
        }

        try {
            VideoSize size = player.getVideoSize();

            if (size != null
                    && size.width > 0
                    && size.height > 0) {

                cachedVideoResolution =
                        size.width + "x" + size.height;
                return;
            }

            Format format = player.getVideoFormat();

            if (format != null
                    && format.width > 0
                    && format.height > 0) {

                cachedVideoResolution =
                        format.width + "x" + format.height;
                return;
            }

        } catch (Exception ignored) {
        }

        cachedVideoResolution = "";
    }

    private void refreshTrackSnapshots() {
        // Update tracks for BOTH Live TV channels and VOD movies/series
        cachedAudioTracksJson = buildAudioTracksJson();
        cachedSubtitleTracksJson = buildSubtitleTracksJson();
        cachedVideoQualitiesJson = buildVideoQualitiesJson();
    }

    private static void rememberAlternateUrl(String originalUrl, String alternateUrl) {
        if (originalUrl == null || alternateUrl == null) return;
        String origKey = originalUrl.trim();
        String altVal = alternateUrl.trim();
        if (origKey.isEmpty() || altVal.isEmpty() || origKey.equals(altVal)) return;
        synchronized (rememberedAlternateUrlByOriginal) {
            rememberedAlternateUrlByOriginal.put(origKey, altVal);
        }
    }

    private static String getRememberedAlternateUrl(String originalUrl) {
        if (originalUrl == null) return null;
        String origKey = originalUrl.trim();
        if (origKey.isEmpty()) return null;
        synchronized (rememberedAlternateUrlByOriginal) {
            return rememberedAlternateUrlByOriginal.get(origKey);
        }
    }

    private static void forgetAlternateUrl(String originalUrl) {
        if (originalUrl == null) return;
        String origKey = originalUrl.trim();
        if (origKey.isEmpty()) return;
        synchronized (rememberedAlternateUrlByOriginal) {
            rememberedAlternateUrlByOriginal.remove(origKey);
        }
    }

    private static void rememberPublicKind(String url, String kind) {
        if (url == null || kind == null) return;
        String key = url.trim();
        if (key.isEmpty()) return;
        synchronized (rememberedPublicKindByUrl) {
            rememberedPublicKindByUrl.put(key, kind);
        }
    }

    private static String getRememberedPublicKind(String url) {
        if (url == null) return null;
        String key = url.trim();
        if (key.isEmpty()) return null;
        synchronized (rememberedPublicKindByUrl) {
            return rememberedPublicKindByUrl.get(key);
        }
    }

    private static void forgetPublicKind(String url) {
        if (url == null) return;
        String key = url.trim();
        if (key.isEmpty()) return;
        synchronized (rememberedPublicKindByUrl) {
            rememberedPublicKindByUrl.remove(key);
        }
    }

    private static String extractHostSafe(String url) {
        if (url == null || url.trim().isEmpty()) return "";
        try {
            Uri uri = Uri.parse(url.trim());
            String host = uri.getHost();
            return host != null ? host.toLowerCase(Locale.ROOT) : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    private static void rememberUaForHost(String url, String userAgent) {
        String host = extractHostSafe(url);
        if (host.isEmpty() || userAgent == null || userAgent.trim().isEmpty()) return;
        synchronized (rememberedUaByHost) {
            rememberedUaByHost.put(host, userAgent.trim());
        }
    }

    private static String getRememberedUaForHost(String url) {
        String host = extractHostSafe(url);
        if (host.isEmpty()) return null;
        synchronized (rememberedUaByHost) {
            return rememberedUaByHost.get(host);
        }
    }

    private static void rememberCompatTs(String url) {
        if (url == null) return;
        String key = url.trim();
        if (key.isEmpty()) return;
        synchronized (rememberedCompatTsByUrl) {
            rememberedCompatTsByUrl.put(key, Boolean.TRUE);
        }
    }

    private static boolean isRememberedCompatTs(String url) {
        if (url == null) return false;
        String key = url.trim();
        if (key.isEmpty()) return false;
        synchronized (rememberedCompatTsByUrl) {
            return Boolean.TRUE.equals(rememberedCompatTsByUrl.get(key));
        }
    }

    private static boolean matchesMediaTekToken(String value) {
        if (value == null || value.isEmpty()) return false;
        String lower = value.toLowerCase(Locale.ROOT);
        return lower.contains("mediatek")
                || lower.contains("mtk")
                || lower.contains("mt86")
                || lower.contains("mt81")
                || lower.contains("mt67")
                || lower.contains("mt68")
                || lower.contains("mt87")
                || lower.contains("mt96")
                || lower.contains("mt99")
                || lower.contains("mt58")
                || lower.contains("mt55")
                || lower.contains("mantis")
                || lower.contains("sheldon");
    }

    private static boolean isMediaTekDevice() {
        String soc = Build.VERSION.SDK_INT >= 31 && Build.SOC_MODEL != null ? Build.SOC_MODEL : "";
        return matchesMediaTekToken(Build.HARDWARE)
                || matchesMediaTekToken(Build.BOARD)
                || matchesMediaTekToken(Build.DEVICE)
                || matchesMediaTekToken(Build.MANUFACTURER)
                || matchesMediaTekToken(soc);
    }

    private boolean isMtkDecoderContext(@Nullable AchourStreamUtils.ErrorDiagnostics diag) {
        if (isMediaTekDevice()) {
            return true;
        }
        String vDec = cachedVideoDecoderName != null ? cachedVideoDecoderName.toLowerCase(Locale.ROOT) : "";
        String cause = diag != null && diag.causeChain != null ? diag.causeChain.toLowerCase(Locale.ROOT) : "";
        String msg = diag != null && diag.errorMessage != null ? diag.errorMessage.toLowerCase(Locale.ROOT) : "";
        return vDec.contains("c2.mtk") || vDec.contains("omx.mtk")
                || cause.contains("c2.mtk") || cause.contains("omx.mtk")
                || msg.contains("c2.mtk") || msg.contains("omx.mtk");
    }

    private boolean isC2AndroidDecoderFailure(@Nullable AchourStreamUtils.ErrorDiagnostics diag) {
        String vDec = cachedVideoDecoderName != null ? cachedVideoDecoderName.toLowerCase(Locale.ROOT) : "";
        String cause = diag != null && diag.causeChain != null ? diag.causeChain.toLowerCase(Locale.ROOT) : "";
        String msg = diag != null && diag.errorMessage != null ? diag.errorMessage.toLowerCase(Locale.ROOT) : "";
        return vDec.contains("c2.android")
                || cause.contains("c2.android")
                || msg.contains("c2.android");
    }

    private static String normalizeVariantUrl(String url) {
        if (url == null) return "";
        String trimmed = url.trim();
        int hashIdx = trimmed.indexOf('#');
        if (hashIdx >= 0) {
            trimmed = trimmed.substring(0, hashIdx);
        }
        return trimmed;
    }

    private static void recordDeadHlsVariant(String url, long ttlMs) {
        String key = normalizeVariantUrl(url);
        if (key.isEmpty()) return;
        long expiry = System.currentTimeMillis() + Math.max(10_000L, ttlMs);
        synchronized (deadHlsVariantExpiryByUrl) {
            deadHlsVariantExpiryByUrl.put(key, expiry);
        }
    }

    private static boolean isDeadHlsVariant(String url) {
        String key = normalizeVariantUrl(url);
        if (key.isEmpty()) return false;
        long now = System.currentTimeMillis();
        synchronized (deadHlsVariantExpiryByUrl) {
            Long expiry = deadHlsVariantExpiryByUrl.get(key);
            if (expiry == null) return false;
            if (now >= expiry) {
                deadHlsVariantExpiryByUrl.remove(key);
                return false;
            }
            return true;
        }
    }

    private static void clearDeadHlsVariants(Collection<String> urls) {
        if (urls == null || urls.isEmpty()) return;
        synchronized (deadHlsVariantExpiryByUrl) {
            for (String u : urls) {
                deadHlsVariantExpiryByUrl.remove(normalizeVariantUrl(u));
            }
        }
    }

    private static ChannelPlaybackProfile getValidChannelProfile(String url) {
        if (url == null) return null;
        String key = url.trim();
        if (key.isEmpty()) return null;
        long now = System.currentTimeMillis();
        synchronized (channelProfilesByUrl) {
            ChannelPlaybackProfile p = channelProfilesByUrl.get(key);
            if (p == null) return null;
            if (!p.isValid(now)) {
                channelProfilesByUrl.remove(key);
                return null;
            }
            return p;
        }
    }

    private static void saveChannelProfile(String url, ChannelPlaybackProfile profile) {
        if (url == null || profile == null) return;
        String key = url.trim();
        if (key.isEmpty()) return;
        synchronized (channelProfilesByUrl) {
            channelProfilesByUrl.put(key, profile);
        }
    }

    private void saveVerifiedChannelProfileIfReady() {
        if (isMultiSlot || channelProfileSavedForCurrentMedia || !hasReachedReadyForCurrentMedia) {
            return;
        }
        String key = (originalRequestedUrl != null && !originalRequestedUrl.isEmpty())
                ? originalRequestedUrl
                : currentUrl;
        if (key == null || key.isEmpty()) return;
        boolean hasVideoTrack = !getGroupsForType(C.TRACK_TYPE_VIDEO).isEmpty();
        boolean videoVerified = totalRenderedVideoFrames > 0;
        boolean audioOnlyVerified = !hasVideoTrack && audioFirstStartMs > 0L;
        if (!videoVerified && !audioOnlyVerified) {
            return;
        }
        String goodVariant = "";
        if (AchourStreamUtils.KIND_HLS.equals(activeStreamKind)
                && lastObservedHlsVariantUrl != null
                && !lastObservedHlsVariantUrl.isEmpty()
                && !isDeadHlsVariant(lastObservedHlsVariantUrl)) {
            goodVariant = lastObservedHlsVariantUrl;
        }
        ChannelPlaybackProfile profile = new ChannelPlaybackProfile(
                activeStreamKind,
                cachedVideoMime,
                cachedAudioCodec,
                cachedVideoResolution,
                goodVariant,
                videoFallbackStage,
                audioFallbackStage,
                compatTsMode,
                System.currentTimeMillis()
        );
        saveChannelProfile(key, profile);
        channelProfileSavedForCurrentMedia = true;
    }

    private long elapsedSinceAttemptStartMs() {
        long start = attemptStartMonoMs;
        if (start <= 0L) return -1L;
        return Math.max(0L, SystemClock.elapsedRealtime() - start);
    }

    private void resetStageTimings() {
        attemptStartMonoMs = SystemClock.elapsedRealtime();
        stageMasterPlaylistMs = -1L;
        stageSubPlaylistMs = -1L;
        stageVariantSelectedMs = -1L;
        stageFirstSegmentMs = -1L;
        stageTracksDetectedMs = -1L;
        stageVideoDecoderMs = -1L;
        stageAudioDecoderMs = -1L;
        stageFirstFrameMs = -1L;
        stageReadyMs = -1L;
        lastVariantProbeAliveCount = 0;
        lastVariantProbeDeadCount = 0;
        lastVariantProbeElapsedMs = -1L;
    }

    private static void ensurePlayerPrefsLoaded(@Nullable Context context) {
        if (playerPrefsLoaded || context == null) return;
        synchronized (AchourNativePlayerView.class) {
            if (playerPrefsLoaded) return;
            try {
                SharedPreferences sp = context.getApplicationContext()
                        .getSharedPreferences(PLAYER_PREFS_NAME, Context.MODE_PRIVATE);
                String mode = sp.getString(PREF_GLOBAL_QUALITY_MODE, "auto");
                globalQualityMode = "manual".equalsIgnoreCase(mode) ? "manual" : "auto";
                globalQualityHeight = Math.max(0, sp.getInt(PREF_GLOBAL_QUALITY_HEIGHT, 0));
                globalQualityBitrate = Math.max(0, sp.getInt(PREF_GLOBAL_QUALITY_BITRATE, 0));
                String lbl = sp.getString(PREF_GLOBAL_QUALITY_LABEL, "");
                globalQualityLabel = lbl != null ? lbl : "";

                String rawHints = sp.getString(PREF_FFMPEG_HOST_SIGS, "[]");
                long now = System.currentTimeMillis();
                JSONArray arr = new JSONArray(rawHints);
                synchronized (ffmpegHostHintBySignature) {
                    ffmpegHostHintBySignature.clear();
                    deviceCodecFailureHosts.clear();
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject o = arr.optJSONObject(i);
                        if (o == null) continue;
                        String key = o.optString("key", "");
                        int stage = o.optInt("stage", 0);
                        long savedAt = o.optLong("savedAtMs", 0L);
                        if (key.isEmpty() || stage < AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) continue;
                        FfmpegHostHint hint = new FfmpegHostHint(
                                key,
                                o.optString("host", ""),
                                o.optString("mime", ""),
                                o.optString("resTier", "unk"),
                                o.optString("fpsBucket", "unk"),
                                stage,
                                savedAt
                        );
                        if (hint.isValid(now)) {
                            ffmpegHostHintBySignature.put(key, hint);
                            if (!hint.host.isEmpty()
                                    && !"device".equals(hint.host)
                                    && !hint.mime.isEmpty()
                                    && !"unk".equals(hint.resTier)
                                    && !"any".equals(hint.resTier)) {
                                String devBucket = buildDeviceFingerprint() + "|" + hint.mime + "|" + hint.resTier;
                                Set<String> hosts = deviceCodecFailureHosts.get(devBucket);
                                if (hosts == null) {
                                    hosts = new HashSet<>();
                                    deviceCodecFailureHosts.put(devBucket, hosts);
                                }
                                hosts.add(hint.host);
                            }
                        }
                    }
                }
                String rawHealthy = sp.getString(PREF_MEDIACODEC_HEALTHY_HOST_MIMES, "[]");
                JSONArray healthyArr = new JSONArray(rawHealthy);
                synchronized (mediaCodecHealthyHostMimes) {
                    mediaCodecHealthyHostMimes.clear();
                    for (int i = 0; i < healthyArr.length(); i++) {
                        JSONObject ho = healthyArr.optJSONObject(i);
                        if (ho == null) continue;
                        String hk = ho.optString("key", "");
                        long savedAt = ho.optLong("savedAtMs", 0L);
                        if (!hk.isEmpty() && (now - savedAt) <= FFMPEG_HOST_HINT_TTL_MS) {
                            mediaCodecHealthyHostMimes.put(hk, savedAt);
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            playerPrefsLoaded = true;
        }
    }

    public static void saveGlobalQualityPreference(
            @Nullable Context context,
            String mode,
            int height,
            int bitrate,
            String label
    ) {
        String safeMode = "manual".equalsIgnoreCase(mode) ? "manual" : "auto";
        int safeH = "manual".equals(safeMode) ? Math.max(0, height) : 0;
        int safeBr = "manual".equals(safeMode) ? Math.max(0, bitrate) : 0;
        String safeLabel = ("manual".equals(safeMode) && label != null) ? label.trim() : "";
        globalQualityMode = safeMode;
        globalQualityHeight = safeH;
        globalQualityBitrate = safeBr;
        globalQualityLabel = safeLabel;
        if (context == null) return;
        try {
            context.getApplicationContext()
                    .getSharedPreferences(PLAYER_PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(PREF_GLOBAL_QUALITY_MODE, safeMode)
                    .putInt(PREF_GLOBAL_QUALITY_HEIGHT, safeH)
                    .putInt(PREF_GLOBAL_QUALITY_BITRATE, safeBr)
                    .putString(PREF_GLOBAL_QUALITY_LABEL, safeLabel)
                    .apply();
        } catch (Exception ignored) {
        }
    }

    public static String loadGlobalQualityPreferenceJson(@Nullable Context context) {
        ensurePlayerPrefsLoaded(context);
        try {
            JSONObject obj = new JSONObject();
            obj.put("mode", globalQualityMode);
            obj.put("height", globalQualityHeight);
            obj.put("bitrate", globalQualityBitrate);
            obj.put("label", globalQualityLabel);
            return obj.toString();
        } catch (Exception ignored) {
            return "{\"mode\":\"auto\",\"height\":0,\"bitrate\":0,\"label\":\"\"}";
        }
    }

    public String getGlobalVideoQualityJson() {
        return loadGlobalQualityPreferenceJson(getContext());
    }

    public void setGlobalVideoQuality(String mode, int height, int bitrate, String label) {
        saveGlobalQualityPreference(getContext(), mode, height, bitrate, label);
        lastAppliedGlobalQualityGen = -1;
        applyGlobalVideoQualityIfNeeded();
        refreshTrackSnapshots();
    }

    private static String computeResTier(int height) {
        if (height <= 0) return "unk";
        if (height >= 1440) return "uhd";
        if (height >= 1000) return "fhd";
        if (height >= 650) return "hd";
        return "sd";
    }

    private static String computeFpsBucket(float fps) {
        if (fps <= 0f) return "unk";
        if (fps >= 55f) return "60";
        if (fps >= 45f) return "50";
        if (fps >= 26f) return "30";
        if (fps >= 20f) return "25";
        return "low";
    }

    private static int parseHeightFromResolution(String res) {
        if (res == null || res.isEmpty()) return 0;
        int xIdx = res.indexOf('x');
        if (xIdx < 0 || xIdx + 1 >= res.length()) return 0;
        try {
            return Integer.parseInt(res.substring(xIdx + 1).trim());
        } catch (Exception ignored) {
            return 0;
        }
    }

    private static String normalizeMimeToken(String mime) {
        if (mime == null) return "";
        String lower = mime.trim().toLowerCase(Locale.ROOT);
        int sp = lower.indexOf(' ');
        if (sp > 0) lower = lower.substring(0, sp);
        return lower;
    }

    private static String buildDeviceFingerprint() {
        String mfg = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim().toLowerCase(Locale.ROOT) : "unk";
        String model = Build.MODEL != null ? Build.MODEL.trim().toLowerCase(Locale.ROOT) : "unk";
        String hw = Build.HARDWARE != null ? Build.HARDWARE.trim().toLowerCase(Locale.ROOT) : "unk";
        return mfg + "_" + model + "_" + hw;
    }

    private static boolean isMediaCodecHealthyHostMime(String host, String normMime, long nowMs) {
        if (host == null || host.isEmpty() || normMime == null || normMime.isEmpty()) return false;
        String key = host + "|" + normMime;
        synchronized (mediaCodecHealthyHostMimes) {
            Long ts = mediaCodecHealthyHostMimes.get(key);
            if (ts == null) return false;
            if ((nowMs - ts) <= FFMPEG_HOST_HINT_TTL_MS) return true;
            mediaCodecHealthyHostMimes.remove(key);
            return false;
        }
    }

    private static boolean hasAnyHealthyMediaCodecForHost(String host, long nowMs) {
        if (host == null || host.isEmpty()) return false;
        String prefix = host + "|";
        synchronized (mediaCodecHealthyHostMimes) {
            Iterator<Map.Entry<String, Long>> it = mediaCodecHealthyHostMimes.entrySet().iterator();
            while (it.hasNext()) {
                Map.Entry<String, Long> e = it.next();
                if ((nowMs - e.getValue()) > FFMPEG_HOST_HINT_TTL_MS) {
                    it.remove();
                    continue;
                }
                if (e.getKey().startsWith(prefix)) {
                    return true;
                }
            }
        }
        return false;
    }

    private static FfmpegHostHint lookupPrestartHostFfmpegHint(String url) {
        String host = extractHostSafe(url);
        if (host.isEmpty()) return null;
        long now = System.currentTimeMillis();
        // Do not pre-jump blindly on hosts that have verified hardware-MediaCodec-healthy streams.
        if (hasAnyHealthyMediaCodecForHost(host, now)) {
            return null;
        }
        String prefix = host + "|";
        FfmpegHostHint best = null;
        synchronized (ffmpegHostHintBySignature) {
            Iterator<Map.Entry<String, FfmpegHostHint>> it = ffmpegHostHintBySignature.entrySet().iterator();
            while (it.hasNext()) {
                Map.Entry<String, FfmpegHostHint> e = it.next();
                FfmpegHostHint h = e.getValue();
                if (h == null || !h.isValid(now)) {
                    it.remove();
                    continue;
                }
                if (!host.equals(h.host)) continue;
                if (isMediaCodecHealthyHostMime(host, h.mime, now)) continue;
                // Prefer verified host|mime shared fallback entry
                if (e.getKey().equals(prefix + h.mime)) {
                    return h;
                }
                if (best == null || h.savedAtMs > best.savedAtMs) {
                    best = h;
                }
            }
        }
        return best;
    }

    private static FfmpegHostHint lookupHostFfmpegHint(String url, String mime, int height, float fps) {
        String host = extractHostSafe(url);
        String normMime = normalizeMimeToken(mime);
        if (host.isEmpty() || normMime.isEmpty()) return null;
        String resTier = computeResTier(height);
        String fpsBucket = computeFpsBucket(fps);
        long now = System.currentTimeMillis();
        String exactKey = host + "|" + normMime + "|" + resTier + "|" + fpsBucket;
        String hostMimeFpsKey = host + "|" + normMime + "|" + fpsBucket;
        String hostMimeKey = host + "|" + normMime;
        String deviceKey = "dev|" + buildDeviceFingerprint() + "|" + normMime + "|" + resTier;
        boolean hostMimeHealthy = isMediaCodecHealthyHostMime(host, normMime, now);

        synchronized (ffmpegHostHintBySignature) {
            // 1. Exact stream signature on the same host
            FfmpegHostHint exact = ffmpegHostHintBySignature.get(exactKey);
            if (exact != null) {
                if (exact.isValid(now)) return exact;
                ffmpegHostHintBySignature.remove(exactKey);
            }
            // 2. Host + codec + FPS bucket
            if (!"unk".equals(fpsBucket)) {
                FfmpegHostHint byFps = ffmpegHostHintBySignature.get(hostMimeFpsKey);
                if (byFps != null) {
                    if (byFps.isValid(now)) return byFps;
                    ffmpegHostHintBySignature.remove(hostMimeFpsKey);
                }
            }
            // 3. Shared host + codec fallback (skipped if this host+codec is proven healthy on MediaCodec)
            if (!hostMimeHealthy) {
                FfmpegHostHint byHostMime = ffmpegHostHintBySignature.get(hostMimeKey);
                if (byHostMime != null) {
                    if (byHostMime.isValid(now)) return byHostMime;
                    ffmpegHostHintBySignature.remove(hostMimeKey);
                }
            }
            // 4. Shared device + codec + resTier fallback (requires >=2 distinct failing hosts on same device)
            if (!hostMimeHealthy && !"unk".equals(resTier)) {
                FfmpegHostHint byDevice = ffmpegHostHintBySignature.get(deviceKey);
                if (byDevice != null) {
                    if (byDevice.isValid(now)) return byDevice;
                    ffmpegHostHintBySignature.remove(deviceKey);
                }
            }
        }
        return null;
    }

    private static void persistHostFfmpegHints(@Nullable Context context) {
        if (context == null) return;
        JSONArray arr = new JSONArray();
        long now = System.currentTimeMillis();
        synchronized (ffmpegHostHintBySignature) {
            for (FfmpegHostHint h : ffmpegHostHintBySignature.values()) {
                if (h == null || !h.isValid(now)) continue;
                try {
                    JSONObject o = new JSONObject();
                    o.put("key", h.key);
                    o.put("host", h.host);
                    o.put("mime", h.mime);
                    o.put("resTier", h.resTier);
                    o.put("fpsBucket", h.fpsBucket);
                    o.put("stage", h.stage);
                    o.put("savedAtMs", h.savedAtMs);
                    arr.put(o);
                } catch (Exception ignored) {
                }
            }
        }
        JSONArray healthyArr = new JSONArray();
        synchronized (mediaCodecHealthyHostMimes) {
            for (Map.Entry<String, Long> e : mediaCodecHealthyHostMimes.entrySet()) {
                if (e.getValue() == null || (now - e.getValue()) > FFMPEG_HOST_HINT_TTL_MS) continue;
                try {
                    JSONObject ho = new JSONObject();
                    ho.put("key", e.getKey());
                    ho.put("savedAtMs", e.getValue());
                    healthyArr.put(ho);
                } catch (Exception ignored) {
                }
            }
        }
        try {
            context.getApplicationContext()
                    .getSharedPreferences(PLAYER_PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(PREF_FFMPEG_HOST_SIGS, arr.toString())
                    .putString(PREF_MEDIACODEC_HEALTHY_HOST_MIMES, healthyArr.toString())
                    .apply();
        } catch (Exception ignored) {
        }
    }

    private static void invalidateHostFfmpegHint(@Nullable Context context, String key) {
        if (key == null || key.isEmpty()) return;
        boolean changed;
        synchronized (ffmpegHostHintBySignature) {
            changed = ffmpegHostHintBySignature.remove(key) != null;
        }
        if (changed) {
            persistHostFfmpegHints(context);
        }
    }

    private void recordMediaCodecHealthyHostMimeIfNeeded() {
        if (isMultiSlot || !hasReachedReadyForCurrentMedia || totalRenderedVideoFrames <= 0L) {
            return;
        }
        if (currentChannelEscalatedFromMediaCodecFailure) return;
        String decLower = cachedVideoDecoderName != null ? cachedVideoDecoderName.toLowerCase(Locale.ROOT) : "";
        if (decLower.isEmpty() || decLower.contains("ffmpeg")) return;
        String host = extractHostSafe(currentUrl);
        String mime = normalizeMimeToken(cachedVideoMime);
        if (host.isEmpty() || mime.isEmpty()) return;
        String key = host + "|" + mime;
        long now = System.currentTimeMillis();
        boolean updated;
        synchronized (mediaCodecHealthyHostMimes) {
            Long prev = mediaCodecHealthyHostMimes.get(key);
            updated = (prev == null) || (now - prev) > 10L * 60L * 1000L;
            if (updated) {
                mediaCodecHealthyHostMimes.put(key, now);
            }
        }
        if (updated) {
            persistHostFfmpegHints(getContext());
        }
    }

    private void recordVerifiedHostFfmpegHintIfNeeded() {
        if (isMultiSlot || !currentChannelEscalatedFromMediaCodecFailure || !hasReachedReadyForCurrentMedia) {
            return;
        }
        if (totalRenderedVideoFrames <= 0L) return;
        String decLower = cachedVideoDecoderName != null ? cachedVideoDecoderName.toLowerCase(Locale.ROOT) : "";
        if (!decLower.contains("ffmpeg")) return;
        String host = extractHostSafe(currentUrl);
        String mime = normalizeMimeToken(cachedVideoMime);
        if (host.isEmpty() || mime.isEmpty()) return;
        int height = parseHeightFromResolution(cachedVideoResolution);
        String resTier = computeResTier(height);
        String fpsBucket = computeFpsBucket(cachedVideoFps);
        long now = System.currentTimeMillis();
        String exactKey = host + "|" + mime + "|" + resTier + "|" + fpsBucket;
        String hostMimeFpsKey = host + "|" + mime + "|" + fpsBucket;
        String hostMimeKey = host + "|" + mime;
        String deviceFp = buildDeviceFingerprint();
        String deviceKey = "dev|" + deviceFp + "|" + mime + "|" + resTier;
        boolean savedDeviceHint = false;

        synchronized (mediaCodecHealthyHostMimes) {
            mediaCodecHealthyHostMimes.remove(hostMimeKey);
        }
        synchronized (ffmpegHostHintBySignature) {
            ffmpegHostHintBySignature.put(
                    exactKey,
                    new FfmpegHostHint(exactKey, host, mime, resTier, fpsBucket, AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER, now)
            );
            if (!"unk".equals(fpsBucket)) {
                ffmpegHostHintBySignature.put(
                        hostMimeFpsKey,
                        new FfmpegHostHint(hostMimeFpsKey, host, mime, "any", fpsBucket, AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER, now)
                );
            }
            ffmpegHostHintBySignature.put(
                    hostMimeKey,
                    new FfmpegHostHint(hostMimeKey, host, mime, "any", "any", AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER, now)
            );
            if (!"unk".equals(resTier)) {
                String devBucket = deviceFp + "|" + mime + "|" + resTier;
                Set<String> hosts = deviceCodecFailureHosts.get(devBucket);
                if (hosts == null) {
                    hosts = new HashSet<>();
                    deviceCodecFailureHosts.put(devBucket, hosts);
                }
                hosts.add(host);
                if (hosts.size() >= DEVICE_HINT_MIN_DISTINCT_HOSTS) {
                    ffmpegHostHintBySignature.put(
                            deviceKey,
                            new FfmpegHostHint(deviceKey, "device", mime, resTier, "any", AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER, now)
                    );
                    savedDeviceHint = true;
                }
            }
        }
        persistHostFfmpegHints(getContext());
        currentChannelEscalatedFromMediaCodecFailure = false;
        recordDiag(
                "FFMPEG_HOST_HINT_SAVED",
                "exact=" + exactKey
                        + " hostMime=" + hostMimeKey
                        + " hostFps=" + hostMimeFpsKey
                        + (savedDeviceHint ? " deviceSig=" + deviceKey : ""),
                true
        );
    }

    private String formatEffectiveQualityModeForDiag() {
        int selIdx = selectedVideoQualityIndex;
        String actualMode = "auto";
        int actualHeight = 0;
        List<HlsVariantInfo> masterVariants = activeMasterVariants;
        if (selIdx >= 0 && masterVariants != null && selIdx < masterVariants.size()) {
            HlsVariantInfo v = masterVariants.get(selIdx);
            if (v != null) {
                actualHeight = Math.max(0, v.height);
                actualMode = "manual(" + (actualHeight > 0 ? actualHeight + "p" : v.buildLabel(selIdx)) + ")";
            }
        } else if (selIdx >= 0) {
            actualHeight = parseHeightFromResolution(cachedVideoResolution);
            actualMode = actualHeight > 0 ? "manual(" + actualHeight + "p)" : "manual(idx=" + selIdx + ")";
        }
        String prefPart = "";
        if ("manual".equals(globalQualityMode)) {
            int prefH = globalQualityHeight;
            if (selIdx < 0 || (prefH > 0 && actualHeight > 0 && prefH != actualHeight)) {
                prefPart = " qPref=manual(" + (prefH > 0 ? prefH + "p" : globalQualityLabel) + ")";
            }
        }
        return "qMode=" + actualMode + prefPart;
    }

    private static CachedMasterVariants getCachedMasterVariants(String masterUrl) {
        String key = normalizeVariantUrl(masterUrl);
        if (key.isEmpty()) return null;
        long now = System.currentTimeMillis();
        synchronized (masterVariantCacheByUrl) {
            CachedMasterVariants entry = masterVariantCacheByUrl.get(key);
            if (entry == null) return null;
            if (!entry.isValid(now)) {
                masterVariantCacheByUrl.remove(key);
                return null;
            }
            return entry;
        }
    }

    private static void saveCachedMasterVariants(String masterUrl, List<String> aliveUrls) {
        String key = normalizeVariantUrl(masterUrl);
        if (key.isEmpty() || aliveUrls == null || aliveUrls.isEmpty()) return;
        synchronized (masterVariantCacheByUrl) {
            masterVariantCacheByUrl.put(key, new CachedMasterVariants(new ArrayList<>(aliveUrls), System.currentTimeMillis()));
        }
    }

    public boolean isSameActiveLivePlayback(@Nullable String url) {
        if (url == null || url.trim().isEmpty() || !currentIsLive || isMultiSlot || player == null) {
            return false;
        }
        String trimmed = url.trim();
        boolean sameUrl = trimmed.equals(originalRequestedUrl) || trimmed.equals(currentUrl);
        if (!sameUrl) return false;
        int state = player.getPlaybackState();
        if (state == Player.STATE_IDLE || state == Player.STATE_ENDED || cachedHasError) {
            return false;
        }
        return cachedIsPlaying || hasReachedReadyForCurrentMedia || firstVideoFrameMs > 0L || state == Player.STATE_BUFFERING;
    }

    private int findBestMatchingVariantIndex(List<HlsVariantInfo> variants) {
        if (variants == null || variants.isEmpty() || !"manual".equals(globalQualityMode)) {
            return -1;
        }
        int targetH = globalQualityHeight;
        int targetBr = globalQualityBitrate;
        int exactIdx = -1;
        int exactBrDiff = Integer.MAX_VALUE;
        int lowerIdx = -1;
        int lowerHeight = -1;
        int higherIdx = -1;
        int higherHeight = Integer.MAX_VALUE;
        int closestBrIdx = -1;
        int closestBrDiff = Integer.MAX_VALUE;

        for (int i = 0; i < variants.size(); i++) {
            HlsVariantInfo v = variants.get(i);
            if (v == null || isDeadHlsVariant(v.url)) continue;
            if (targetBr > 0 && v.bitrate > 0) {
                int bd = Math.abs(v.bitrate - targetBr);
                if (bd < closestBrDiff) {
                    closestBrDiff = bd;
                    closestBrIdx = i;
                }
            }
            if (targetH > 0 && v.height > 0) {
                if (v.height == targetH) {
                    int bd = (targetBr > 0 && v.bitrate > 0) ? Math.abs(v.bitrate - targetBr) : 0;
                    if (bd < exactBrDiff) {
                        exactBrDiff = bd;
                        exactIdx = i;
                    }
                } else if (v.height < targetH && v.height > lowerHeight) {
                    lowerHeight = v.height;
                    lowerIdx = i;
                } else if (v.height > targetH && v.height < higherHeight) {
                    higherHeight = v.height;
                    higherIdx = i;
                }
            }
        }
        if (exactIdx >= 0) return exactIdx;
        if (lowerIdx >= 0) return lowerIdx;
        if (higherIdx >= 0) return higherIdx;
        if (targetBr > 0 && closestBrIdx >= 0) return closestBrIdx;
        return -1;
    }

    private void applyGlobalVideoQualityIfNeeded() {
        if (player == null || isMultiSlot) return;
        if (!"manual".equals(globalQualityMode)) {
            if (selectedVideoQualityIndex != -1) {
                applyVideoQualitySelectionInternal(-1, false);
            }
            return;
        }
        if (lastAppliedGlobalQualityGen == playbackGeneration && selectedVideoQualityIndex >= 0) {
            return;
        }
        List<Tracks.Group> videoGroups = getGroupsForType(C.TRACK_TYPE_VIDEO);
        if (videoGroups.isEmpty()) return;

        List<HlsVariantInfo> masterVariants = activeMasterVariants;
        if (!masterVariants.isEmpty()) {
            int matchIdx = findBestMatchingVariantIndex(masterVariants);
            if (matchIdx >= 0) {
                lastAppliedGlobalQualityGen = playbackGeneration;
                applyVideoQualitySelectionInternal(matchIdx, false);
            }
            return;
        }

        // Direct tracks fallback (DASH / VOD)
        int targetH = globalQualityHeight;
        int targetBr = globalQualityBitrate;
        int cursor = 0;
        int exactIdx = -1;
        int lowerIdx = -1;
        int lowerH = -1;
        int higherIdx = -1;
        int higherH = Integer.MAX_VALUE;
        int brIdx = -1;
        int brDiff = Integer.MAX_VALUE;
        for (Tracks.Group g : videoGroups) {
            for (int ti = 0; ti < g.length; ti++) {
                Format f = g.getTrackFormat(ti);
                int id = cursor++;
                if (f == null || !g.isTrackSupported(ti)) continue;
                int br = f.peakBitrate > 0 ? f.peakBitrate : Math.max(0, f.bitrate);
                if (targetBr > 0 && br > 0) {
                    int d = Math.abs(br - targetBr);
                    if (d < brDiff) {
                        brDiff = d;
                        brIdx = id;
                    }
                }
                if (targetH > 0 && f.height > 0) {
                    if (f.height == targetH) exactIdx = id;
                    else if (f.height < targetH && f.height > lowerH) {
                        lowerH = f.height;
                        lowerIdx = id;
                    } else if (f.height > targetH && f.height < higherH) {
                        higherH = f.height;
                        higherIdx = id;
                    }
                }
            }
        }
        int chosen = exactIdx >= 0 ? exactIdx : (lowerIdx >= 0 ? lowerIdx : (higherIdx >= 0 ? higherIdx : brIdx));
        if (chosen >= 0) {
            lastAppliedGlobalQualityGen = playbackGeneration;
            applyVideoQualitySelectionInternal(chosen, false);
        }
    }

    private static void rememberSessionVideoStage(String url, int stage) {
        if (url == null || stage <= 0) return;
        String key = url.trim();
        if (key.isEmpty()) return;
        long now = System.currentTimeMillis();
        synchronized (sessionVideoStageByUrl) {
            TimedIntEntry existing = sessionVideoStageByUrl.get(key);
            if (existing == null || !existing.isValid(now) || stage >= existing.value) {
                sessionVideoStageByUrl.put(key, new TimedIntEntry(stage, now));
            }
        }
    }

    private static int getSessionVideoStage(String url) {
        if (url == null) return 0;
        String key = url.trim();
        if (key.isEmpty()) return 0;
        long now = System.currentTimeMillis();
        synchronized (sessionVideoStageByUrl) {
            TimedIntEntry entry = sessionVideoStageByUrl.get(key);
            if (entry == null) return 0;
            if (!entry.isValid(now)) {
                sessionVideoStageByUrl.remove(key);
                return 0;
            }
            return entry.value;
        }
    }

    private void rememberSessionVideoStageForCurrentChannel(int stage) {
        if (currentUrl != null && !currentUrl.isEmpty()) {
            rememberSessionVideoStage(currentUrl, stage);
        }
        if (originalRequestedUrl != null && !originalRequestedUrl.isEmpty()) {
            rememberSessionVideoStage(originalRequestedUrl, stage);
        }
    }

    private void rememberVideoStageForCurrentChannel(int stage) {
        rememberSessionVideoStageForCurrentChannel(stage);
        if (currentUrl != null && !currentUrl.isEmpty()) {
            AchourStreamUtils.rememberVideoStage(currentUrl, stage);
        }
        if (originalRequestedUrl != null && !originalRequestedUrl.isEmpty()) {
            AchourStreamUtils.rememberVideoStage(originalRequestedUrl, stage);
        }
    }

    private void rememberAudioStageForCurrentChannel(int stage) {
        if (currentUrl != null && !currentUrl.isEmpty()) {
            AchourStreamUtils.rememberAudioStage(currentUrl, stage);
        }
        if (originalRequestedUrl != null && !originalRequestedUrl.isEmpty()) {
            AchourStreamUtils.rememberAudioStage(originalRequestedUrl, stage);
        }
    }

    private void rememberCompatTsForCurrentChannel() {
        if (currentUrl != null && !currentUrl.isEmpty()) {
            rememberCompatTs(currentUrl);
        }
        if (originalRequestedUrl != null && !originalRequestedUrl.isEmpty()) {
            rememberCompatTs(originalRequestedUrl);
        }
    }

    private static String extractRequestIdFromOptions(String optionsJson) {
        if (optionsJson == null || optionsJson.isEmpty()) return "";
        try {
            return new JSONObject(optionsJson).optString("requestId", "");
        } catch (Exception ignored) {
            return "";
        }
    }

    private static boolean extractIsPublicM3uFromOptions(String optionsJson, String url) {
        if (url == null || url.trim().isEmpty() || AchourStreamUtils.isLikelyXtreamUrl(url)) {
            return false;
        }
        if (optionsJson == null || optionsJson.isEmpty()) return false;
        try {
            JSONObject obj = new JSONObject(optionsJson);
            return obj.optBoolean("isLive", false) && obj.optBoolean("isPublicM3u", false);
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isEventFromCurrentGeneration(@Nullable AnalyticsListener.EventTime eventTime) {
        if (eventTime == null || eventTime.timeline == null || eventTime.timeline.isEmpty()) {
            return true;
        }
        if (eventTime.windowIndex < 0 || eventTime.windowIndex >= eventTime.timeline.getWindowCount()) {
            return false;
        }
        try {
            Timeline.Window w = new Timeline.Window();
            eventTime.timeline.getWindow(eventTime.windowIndex, w);
            String mediaId = w.mediaItem != null ? w.mediaItem.mediaId : null;
            if (mediaId != null && mediaId.startsWith("gen_")) {
                return ("gen_" + playbackGeneration).equals(mediaId);
            }
        } catch (Exception ignored) {
        }
        return true;
    }

    private static boolean isCancellationException(@Nullable Throwable throwable) {
        Throwable cur = throwable;
        int depth = 0;
        while (cur != null && depth < 6) {
            if (cur instanceof CancellationException) {
                return true;
            }
            String msg = cur.getMessage();
            if (msg != null) {
                String trimmed = msg.trim().toLowerCase(Locale.ROOT);
                if ("canceled".equals(trimmed)
                        || "cancelled".equals(trimmed)
                        || trimmed.startsWith("stream was reset: cancel")) {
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

    public void setMedia(String url, String optionsJson) {
        currentRequestId = extractRequestIdFromOptions(optionsJson);
        pausedByUser = false;
        isStartupRecovering = false;
        deferredErrorRetryDone = false;
        deferredErrorRetryNeedsRebuild = false;
        deferredFailureTargetGeneration = -1;
        deferredFailureReason = "";
        backgroundAutoRetryActive = false;
        autoRetryAttemptCount = 0;
        autoRetryGeneration = -1;
        excludedHlsVariantUrls.clear();
        hlsVariantRepreparePosted.set(false);
        activeMasterVariants = Collections.emptyList();
        lastSelectedVideoQualityUrl = "";
        selectedVideoQualityIndex = -1;
        cachedVideoQualitiesJson = "[]";
        lastObservedHlsVariantUrl = "";
        channelProfileSavedForCurrentMedia = false;
        currentChannelProfileHit = false;
        currentChannelEscalatedFromMediaCodecFailure = false;
        currentChannelUsedHostFfmpegHint = false;
        currentMatchedFfmpegHintKey = "";
        currentRememberedHintLabel = "";
        lastAppliedGlobalQualityGen = -1;
        resetStageTimings();
        lastMasterVariantCount.set(0);
        mainHandler.removeCallbacks(deferredErrorRetryRunnable);
        mainHandler.removeCallbacks(deferredStartupFailureRunnable);
        mainHandler.removeCallbacks(liveAutoRetryRunnable);
        if (url == null || url.trim().isEmpty()) {
            originalRequestedUrl = "";
            currentUrl = "";
            declareTerminalPlaybackFailure("EMPTY_MEDIA_URL");
            return;
        }
        triedFallbackFormat = false;
        triedContainerSwitch = false;
        retriedOriginalFromRememberedAlt = false;
        usedRememberedAlternateUrl = false;
        forcedStreamKind = AchourStreamUtils.KIND_AUTO;
        originalRequestedUrl = url.trim();
        boolean incomingIsPublicM3u = extractIsPublicM3uFromOptions(optionsJson, originalRequestedUrl);
        String targetUrl = originalRequestedUrl;
        if (!incomingIsPublicM3u) {
            String rememberedAlt = getRememberedAlternateUrl(url);
            if (rememberedAlt != null) {
                targetUrl = rememberedAlt;
                triedFallbackFormat = true;
                usedRememberedAlternateUrl = true;
            }
        }
        if (!isMultiSlot) {
            ChannelPlaybackProfile profile = getValidChannelProfile(originalRequestedUrl);
            if (profile == null && !targetUrl.equals(originalRequestedUrl)) {
                profile = getValidChannelProfile(targetUrl);
            }
            if (profile != null) {
                currentChannelProfileHit = true;
                currentRememberedHintLabel = "profile(" + profile.streamKind + ")";
                if (incomingIsPublicM3u
                        && AchourStreamUtils.KIND_AMBIGUOUS.equals(AchourStreamUtils.detectStreamTypeFromUrl(targetUrl))
                        && (AchourStreamUtils.KIND_HLS.equals(profile.streamKind)
                        || AchourStreamUtils.KIND_PROGRESSIVE.equals(profile.streamKind))) {
                    forcedStreamKind = profile.streamKind;
                }
            }
            int profileVideoStage = profile != null ? profile.videoStage : 0;
            int profileAudioStage = profile != null ? profile.audioStage : 0;
            int rVideo = Math.max(
                    profileVideoStage,
                    Math.max(
                            Math.max(
                                    AchourStreamUtils.getRememberedVideoStage(originalRequestedUrl),
                                    AchourStreamUtils.getRememberedVideoStage(targetUrl)
                            ),
                            Math.max(
                                    getSessionVideoStage(originalRequestedUrl),
                                    getSessionVideoStage(targetUrl)
                            )
                    )
            );
            // Consult smart host+MIME(+res+FPS) / device+MIME+resTier FFmpeg cache for both known and brand-new channels
            if (rVideo < AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
                FfmpegHostHint hostHint = (profile != null && !profile.videoMime.isEmpty())
                        ? lookupHostFfmpegHint(
                                targetUrl,
                                profile.videoMime,
                                parseHeightFromResolution(profile.lastResolution),
                                0f
                        )
                        : lookupPrestartHostFfmpegHint(targetUrl);
                if (hostHint != null) {
                    rVideo = AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
                    currentChannelUsedHostFfmpegHint = true;
                    currentMatchedFfmpegHintKey = hostHint.key;
                    currentRememberedHintLabel = hostHint.key.startsWith("dev|")
                            ? "ffmpeg_device_sig(" + hostHint.key + ")"
                            : (profile != null
                                    ? "ffmpeg_host_sig(" + hostHint.key + ")"
                                    : "ffmpeg_host_codec(" + hostHint.key + ")");
                }
            } else if (rVideo >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
                currentRememberedHintLabel = "channel_ffmpeg(vStage=" + rVideo + ")";
            }
            int rAudio = Math.max(
                    profileAudioStage,
                    Math.max(
                            AchourStreamUtils.getRememberedAudioStage(originalRequestedUrl),
                            AchourStreamUtils.getRememberedAudioStage(targetUrl)
                    )
            );
            videoFallbackStage = rVideo;
            audioFallbackStage = rAudio;
            compatTsMode = (profile != null && profile.compatTs)
                    || isRememberedCompatTs(originalRequestedUrl)
                    || isRememberedCompatTs(targetUrl);
        } else {
            videoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST;
            audioFallbackStage = AchourRenderersFactory.AUDIO_STAGE_AUTO;
            compatTsMode = false;
        }
        currentChannelUsesMp2Audio = false;
        videoFreezeRecoveryCount = 0;
        pendingResumePositionMs = 0L;
        startupRecoveryCount = 0;
        audioFallbackAttemptsForCurrentChannel = 0;
        lastEscalatedAudioStageForSession = -1;
        videoFallbackAttemptsForCurrentChannel = 0;
        lastEscalatedVideoStageForSession = -1;
        httpUaFallbackIndex = 0;
        currentChannelHasExplicitUa = false;
        currentChannelUsesStalkerUa = false;
        setMediaInternal(targetUrl, optionsJson, false);
    }

    private void setMediaInternal(
            String url,
            String optionsJson,
            boolean isFallbackAttempt
    ) {
        if (url == null || url.trim().isEmpty()) return;

        final String trimmedUrl = url.trim();
        final String effectiveOptionsJson = optionsJson == null ? "{}" : optionsJson;
        final boolean previousWasPublicM3u = this.currentIsPublicM3u;
        final boolean previousWasReady = hasReachedReadyForCurrentMedia;
        final boolean hadPreviousError = cachedHasError || (player != null && player.getPlayerError() != null);

        String title = "Achour Player";
        boolean isLiveStream = false;
        boolean isPublicM3u = false;
        boolean autoPlay = true;
        boolean initialMuted = false;
        float initialVolume = 1f;
        long startPositionMs = 0L;

        Map<String, String> rawHeaders = new HashMap<>();
        rawHeaders.put("User-Agent", "VLC/3.0.18 LibVLC/3.0.18");
        rawHeaders.put("Accept", "*/*");
        boolean hasExplicitConnectionHeader = false;
        JSONObject parsedOptions = null;

        try {
            parsedOptions = new JSONObject(effectiveOptionsJson);

            title = parsedOptions.optString("title", title);
            isLiveStream = parsedOptions.optBoolean("isLive", false);
            isPublicM3u = isLiveStream
                    && !isMultiSlot
                    && parsedOptions.optBoolean("isPublicM3u", false)
                    && !AchourStreamUtils.isLikelyXtreamUrl(trimmedUrl);
            autoPlay = parsedOptions.optBoolean("autoPlay", true);
            initialMuted = parsedOptions.optBoolean("muted", false);

            double volOpt = parsedOptions.optDouble(
                    "volume",
                    initialMuted ? 0.0 : 1.0
            );

            initialVolume = initialMuted
                    ? 0f
                    : (float) Math.max(
                            0.0,
                            Math.min(1.0, volOpt)
                    );

            startPositionMs = Math.max(
                    0L,
                    parsedOptions.optLong("startPositionMs", 0L)
            );

            JSONObject headerObject =
                    parsedOptions.optJSONObject("headers");

            boolean hasExplicitUaInOpts = false;
            boolean usesStalkerUaInOpts = false;
            if (headerObject != null) {
                Iterator<String> keys = headerObject.keys();

                while (keys.hasNext()) {
                    String key = keys.next();
                    String value = headerObject.optString(key, "");

                    if (!value.isEmpty()) {
                        String trimmedKey = key.trim();
                        if ("connection".equalsIgnoreCase(trimmedKey)) {
                            hasExplicitConnectionHeader = true;
                        } else if ("user-agent".equalsIgnoreCase(trimmedKey)) {
                            hasExplicitUaInOpts = true;
                            if (value.contains("MAG200")) {
                                usesStalkerUaInOpts = true;
                            }
                        } else if ("x-user-agent".equalsIgnoreCase(trimmedKey)) {
                            usesStalkerUaInOpts = true;
                        }
                        rawHeaders.put(key, value);
                    }
                }
            }
            if (!isFallbackAttempt) {
                httpUaFallbackIndex = 0;
            }
            currentChannelHasExplicitUa = hasExplicitUaInOpts;
            currentChannelUsesStalkerUa = usesStalkerUaInOpts;

            currentEngine = parsedOptions.optString("engine", "exoplayer");
        } catch (Exception ignored) {
        }

        final boolean isPublicM3uSwitch = !isMultiSlot && (isPublicM3u || previousWasPublicM3u);

        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.removeCallbacks(liveStartupWatchdog);
        mainHandler.removeCallbacks(deferredErrorRetryRunnable);
        mainHandler.removeCallbacks(deferredStartupFailureRunnable);
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
        mainHandler.removeCallbacks(pendingFreezeReprepareRunnable);
        if (!isFallbackAttempt || !backgroundAutoRetryActive) {
            mainHandler.removeCallbacks(liveAutoRetryRunnable);
        }
        stopPositionTicker();
        stopLiveDiagTicker();
        stopLiveVideoFreezeWatchdog();

        // Lock out stale tracked HTTP calls and tear down previous playback BEFORE advancing generation and resetting probe state.
        if (!isMultiSlot) {
            boolean shouldStopBeforeSwitch = isFallbackAttempt
                    || !isLiveStream
                    || hadPreviousError
                    || isPublicM3uSwitch;
            if (shouldStopBeforeSwitch) {
                activeHttpSessionGeneration = -1;
            }
            if (player != null && shouldStopBeforeSwitch) {
                try {
                    player.setPlayWhenReady(false);
                    if (player.getPlaybackState() != Player.STATE_IDLE) {
                        player.stop();
                    }
                    player.clearMediaItems();
                } catch (Exception ignored) {
                }
            }
            cancelAllTrackedHttpCalls(isFallbackAttempt ? "INTERNAL_FALLBACK" : "USER_CHANNEL_SWITCH");
        }

        playbackGeneration++;
        deferredFailureTargetGeneration = -1;
        deferredFailureReason = "";
        if (!isFallbackAttempt) {
            currentRequestId = extractRequestIdFromOptions(effectiveOptionsJson);
            pausedByUser = false;
            isStartupRecovering = false;
            deferredErrorRetryDone = false;
            retriedOriginalFromRememberedAlt = false;
            backgroundAutoRetryActive = false;
            autoRetryAttemptCount = 0;
            autoRetryGeneration = -1;
            mainHandler.removeCallbacks(liveAutoRetryRunnable);
            startupAttemptStartedAtMs = System.currentTimeMillis();
            lastStartupProgressAtMs = 0L;
            lastStartupByteAtMs = 0L;
        } else {
            isStartupRecovering = true;
            if (backgroundAutoRetryActive) {
                deferredErrorRetryDone = false;
                startupAttemptStartedAtMs = System.currentTimeMillis();
                lastStartupProgressAtMs = 0L;
                lastStartupByteAtMs = 0L;
            }
        }
        channelSwitchStartMs = System.currentTimeMillis();
        audioFirstStartMs = 0L;
        firstVideoFrameMs = 0L;
        this.currentUrl = trimmedUrl;
        this.currentOptionsJson = effectiveOptionsJson;

        if (getVisibility() != VISIBLE) {
            setVisibility(VISIBLE);
        }

        if (playerView != null) {
            playerView.setKeepScreenOn(true);
        }

        lastVideoFrameRenderedTimeMs = 0L;
        totalRenderedVideoFrames = 0L;
        consecutiveDroppedVideoFrames = 0;
        fpsWindowStartMs = 0L;
        fpsWindowStartFrames = 0L;
        consecutiveAudioUnderruns = 0;
        lastAudioUnderrunAtMs = 0L;
        secondarySilentAudioCheckScheduled = false;
        silentAudioCheckPending = false;
        audioTrackInitializedForMedia = false;
        proactiveLowResSwSwitchScheduled = false;
        videoFreezeRecoveryInProgress = false;
        audioRecoveryScheduled = false;
        silentAudioCheckGeneration = -1;
        startupBytesLoaded = 0L;
        startupTracksDetected = false;
        cachedTotalBufferedMs = 0L;

        if (!isFallbackAttempt) {
            retryCount = 0;
            needsDecoderRebuildOnRetry = false;
            if (!isMultiSlot) {
                videoFallbackStage = Math.max(
                        Math.max(
                                AchourStreamUtils.getRememberedVideoStage(originalRequestedUrl),
                                AchourStreamUtils.getRememberedVideoStage(this.currentUrl)
                        ),
                        Math.max(
                                getSessionVideoStage(originalRequestedUrl),
                                getSessionVideoStage(this.currentUrl)
                        )
                );
                audioFallbackStage = Math.max(
                        AchourStreamUtils.getRememberedAudioStage(originalRequestedUrl),
                        AchourStreamUtils.getRememberedAudioStage(this.currentUrl)
                );
                compatTsMode = isRememberedCompatTs(originalRequestedUrl)
                        || isRememberedCompatTs(this.currentUrl);
            } else {
                videoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST;
                audioFallbackStage = AchourRenderersFactory.AUDIO_STAGE_AUTO;
                compatTsMode = false;
            }
            currentChannelUsesMp2Audio = false;
            videoFreezeRecoveryCount = 0;
            pendingResumePositionMs = 0L;
            audioFallbackAttemptsForCurrentChannel = 0;
            lastEscalatedAudioStageForSession = -1;
            videoFallbackAttemptsForCurrentChannel = 0;
            lastEscalatedVideoStageForSession = -1;
            forcedStreamKind = AchourStreamUtils.KIND_AUTO;
            triedContainerSwitch = false;
        }

        hasReachedReadyForCurrentMedia = false;
        readyEpochMs = 0L;
        liveBufferingStartedAtMs = 0L;
        cachedPositionMs = 0L;
        cachedDurationMs = 0L;
        cachedIsPlaying = false;
        cachedIsEnded = false;
        if (!backgroundAutoRetryActive) {
            cachedHasError = false;
            cachedPlaybackState = "IDLE";
        } else {
            cachedHasError = true;
            cachedPlaybackState = "ERROR";
        }
        cachedVideoResolution = "";
        cachedAudioTracksJson = "[]";
        cachedSubtitleTracksJson = "[]";
        cachedVideoQualitiesJson = "[]";
        cachedVideoMime = "";
        cachedVideoCodec = "";
        cachedAudioCodec = "";
        cachedVideoDecoderName = "";
        cachedAudioDecoderName = "";
        cachedVideoFps = 0f;
        cachedVideoBitrate = 0;
        cachedAudioSampleRate = 0;
        cachedAudioChannels = 0;
        cachedAudioBitrate = 0;
        cachedLastErrorCodeName = "";
        cachedLastErrorMessage = "";
        cachedLastErrorCauseChain = "";
        cachedFailedRenderer = "";
        cachedLastHttpStatus = 0;

        currentIsLive = isLiveStream;
        currentIsPublicM3u = isPublicM3u;

        if (playerView != null) {
            if (playerView.getVisibility() != View.VISIBLE) {
                playerView.setVisibility(View.VISIBLE);
            }
            playerView.setKeepScreenOn(true);
            if (!isMultiSlot) {
                playerView.setShutterBackgroundColor(isPublicM3u ? Color.BLACK : Color.TRANSPARENT);
            }
        }

        boolean needsTextureSwap = shouldUseTextureViewForCurrentState() != playerViewUsingTexture;
        if (player == null
                || configuredForLive != isLiveStream
                || builtVideoFallbackStage != videoFallbackStage
                || builtAudioFallbackStage != audioFallbackStage
                || needsTextureSwap) {
            // Keep the single generation ID already incremented by setMediaInternal() to prevent ID conflicts
            buildExoPlayer(getContext(), isLiveStream, false);
        }

        if (player == null) {
            declareTerminalPlaybackFailure("PLAYER_UNAVAILABLE");
            return;
        }

        final String urlDetectedKind = AchourStreamUtils.detectStreamTypeFromUrl(trimmedUrl);
        if (isPublicM3u && !isFallbackAttempt
                && AchourStreamUtils.KIND_AUTO.equals(forcedStreamKind)
                && AchourStreamUtils.KIND_AMBIGUOUS.equals(urlDetectedKind)) {
            String rememberedKind = getRememberedPublicKind(trimmedUrl);
            if (rememberedKind != null) {
                forcedStreamKind = rememberedKind;
            }
        }

        boolean shouldPreProbePublicKind = ENABLE_PUBLIC_M3U_PRE_PROBE
                && !isMultiSlot
                && isLiveStream
                && isPublicM3u
                && !isFallbackAttempt
                && AchourStreamUtils.KIND_AUTO.equals(forcedStreamKind)
                && AchourStreamUtils.KIND_AMBIGUOUS.equals(urlDetectedKind)
                && (trimmedUrl.startsWith("http://") || trimmedUrl.startsWith("https://"));

        if (shouldPreProbePublicKind) {
            final int probeGeneration = playbackGeneration;
            final String probeTitle = title;
            final JSONObject probeParsedOptions = parsedOptions;
            final boolean probeAutoPlay = autoPlay;
            final float probeInitialVolume = initialVolume;
            final long probeStartPositionMs = startPositionMs;
            final Map<String, String> probeRawHeaders = new HashMap<>(rawHeaders);
            final boolean probeHasExplicitConnectionHeader = hasExplicitConnectionHeader;

            final AchourStreamUtils.NormalizedHeaders probeNormalizedHeaders =
                    AchourStreamUtils.normalizeHeaders(probeRawHeaders, "VLC/3.0.18 LibVLC/3.0.18");

            // Keep watchdog active while pre-flight probe resolves the real stream MIME type before ExoPlayer picks MediaSource.
            if (autoPlay) {
                watchdogTargetGeneration = probeGeneration;
                long watchdogDelayMs = startupRecoveryCount == 0
                        ? LIVE_STARTUP_STAGE1_MS
                        : LIVE_STARTUP_STAGE2_MS;
                mainHandler.postDelayed(liveStartupWatchdog, watchdogDelayMs);
            }

            recordLiveDiag(
                    "PUBLIC_M3U_PREPROBE_START",
                    "gen=" + probeGeneration + " url=" + AchourStreamUtils.redactUrlForLog(trimmedUrl)
            );

            publicM3uProbeExecutor.execute(() -> {
                final String detectedKind = executePublicM3uPreProbe(
                        probeGeneration,
                        trimmedUrl,
                        probeNormalizedHeaders
                );
                mainHandler.post(() -> {
                    if (probeGeneration != playbackGeneration
                            || isMultiSlot
                            || !currentIsPublicM3u
                            || !currentIsLive
                            || pausedByUser
                            || player == null) {
                        return;
                    }
                    if (!AchourStreamUtils.KIND_AMBIGUOUS.equals(detectedKind)) {
                        forcedStreamKind = detectedKind;
                        recordDiag(
                                "PUBLIC_M3U_PREPROBE_HIT",
                                "gen=" + probeGeneration + " kind=" + detectedKind,
                                true
                        );
                    } else {
                        recordDiag(
                                "PUBLIC_M3U_PREPROBE_FALLBACK",
                                "gen=" + probeGeneration + " kind=progressive",
                                true
                        );
                    }
                    prepareResolvedPlayback(
                            trimmedUrl,
                            urlDetectedKind,
                            probeTitle,
                            probeParsedOptions,
                            true,
                            true,
                            probeAutoPlay,
                            probeInitialVolume,
                            probeStartPositionMs,
                            probeRawHeaders,
                            probeHasExplicitConnectionHeader,
                            false,
                            previousWasReady,
                            hadPreviousError,
                            isPublicM3uSwitch
                    );
                });
            });
            return;
        }

        prepareResolvedPlayback(
                trimmedUrl,
                urlDetectedKind,
                title,
                parsedOptions,
                isLiveStream,
                isPublicM3u,
                autoPlay,
                initialVolume,
                startPositionMs,
                rawHeaders,
                hasExplicitConnectionHeader,
                isFallbackAttempt,
                previousWasReady,
                hadPreviousError,
                isPublicM3uSwitch
        );
    }

    private String executePublicM3uPreProbe(
            int expectedGen,
            String targetUrl,
            AchourStreamUtils.NormalizedHeaders normalizedHeaders
    ) {
        if (expectedGen <= 0 || expectedGen != playbackGeneration) {
            return AchourStreamUtils.KIND_AMBIGUOUS;
        }
        OkHttpClient probeClient = getSharedOkHttpClient()
                .newBuilder()
                .connectTimeout(3500, TimeUnit.MILLISECONDS)
                .readTimeout(3500, TimeUnit.MILLISECONDS)
                .build();

        okhttp3.Request.Builder reqBuilder = new okhttp3.Request.Builder()
                .url(targetUrl)
                .header("User-Agent", normalizedHeaders.userAgent);
        for (Map.Entry<String, String> entry : normalizedHeaders.propertiesWithoutUserAgent.entrySet()) {
            String key = entry.getKey();
            String val = entry.getValue();
            if (key == null || val == null || "connection".equalsIgnoreCase(key.trim())) {
                continue;
            }
            reqBuilder.header(key, val);
        }
        reqBuilder.header("Connection", "keep-alive");
        reqBuilder.tag(Integer.class, expectedGen);

        okhttp3.Call call = probeClient.newCall(reqBuilder.build());
        final TrackedCall trackedCall = new TrackedCall(expectedGen, call);
        synchronized (activeHttpCalls) {
            if (expectedGen != playbackGeneration) {
                try {
                    call.cancel();
                } catch (Exception ignored) {
                }
                return AchourStreamUtils.KIND_AMBIGUOUS;
            }
            activeHttpCalls.add(trackedCall);
        }

        try (okhttp3.Response response = call.execute()) {
            if (expectedGen != playbackGeneration) {
                return AchourStreamUtils.KIND_AMBIGUOUS;
            }

            String finalUrl = response.request().url().toString();
            String contentType = response.header("Content-Type", "");
            String safeContentType = contentType != null ? contentType : "";

            String headerKind = AchourStreamUtils.detectStreamTypeFromHttp(finalUrl, safeContentType, "");
            if (!AchourStreamUtils.KIND_AMBIGUOUS.equals(headerKind)) {
                return headerKind;
            }

            String lowerFinal = finalUrl.toLowerCase(Locale.ROOT);
            String lowerCt = safeContentType.toLowerCase(Locale.ROOT);
            boolean alreadyKnownBinaryMedia = AchourStreamUtils.isMediaSegmentUrl(finalUrl)
                    || lowerFinal.endsWith(".mkv")
                    || lowerCt.contains("video/mp4")
                    || lowerCt.contains("video/x-matroska")
                    || lowerCt.contains("audio/");

            if (response.isSuccessful() && !alreadyKnownBinaryMedia) {
                String prefix = "";
                try {
                    okhttp3.ResponseBody peeked = response.peekBody(256);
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
                if (expectedGen != playbackGeneration) {
                    return AchourStreamUtils.KIND_AMBIGUOUS;
                }
                return AchourStreamUtils.detectStreamTypeFromHttp(finalUrl, safeContentType, prefix);
            }
        } catch (Exception ignored) {
        } finally {
            synchronized (activeHttpCalls) {
                activeHttpCalls.remove(trackedCall);
            }
        }
        return AchourStreamUtils.KIND_AMBIGUOUS;
    }

    private void prepareResolvedPlayback(
            String trimmedUrl,
            String urlDetectedKind,
            String title,
            @Nullable JSONObject parsedOptions,
            boolean isLiveStream,
            boolean isPublicM3u,
            boolean autoPlay,
            float initialVolume,
            long startPositionMs,
            Map<String, String> rawHeaders,
            boolean hasExplicitConnectionHeader,
            boolean isFallbackAttempt,
            boolean previousWasReady,
            boolean hadPreviousError,
            boolean isPublicM3uSwitch
    ) {
        if (player == null) {
            declareTerminalPlaybackFailure("PLAYER_UNAVAILABLE");
            return;
        }

        MediaItem.Builder item =
                new MediaItem.Builder()
                        .setMediaId("gen_" + playbackGeneration)
                        .setUri(trimmedUrl);

        String resolvedKind;
        if (!AchourStreamUtils.KIND_AUTO.equals(forcedStreamKind)) {
            resolvedKind = forcedStreamKind;
        } else if (AchourStreamUtils.KIND_AMBIGUOUS.equals(urlDetectedKind)) {
            resolvedKind = AchourStreamUtils.KIND_PROGRESSIVE;
        } else {
            resolvedKind = urlDetectedKind;
        }
        activeStreamKind = resolvedKind;

        boolean isHlsStream = AchourStreamUtils.KIND_HLS.equals(resolvedKind);

        if (!hasExplicitConnectionHeader) {
            // Live progressive MPEG-TS streams (including progressive public M3U) hold open chunked HTTP sockets;
            // closing prevents stale/single-connection sockets from stalling consecutive zaps while HLS keeps keep-alive.
            rawHeaders.put("Connection", (isLiveStream && !isHlsStream) ? "close" : "keep-alive");
        }

        if (isLiveStream && !isMultiSlot && !currentChannelUsesStalkerUa && !AchourStreamUtils.isLikelyXtreamUrl(trimmedUrl)) {
            boolean hasAcceptLang = false;
            for (String hk : rawHeaders.keySet()) {
                if ("accept-language".equalsIgnoreCase(hk)) {
                    hasAcceptLang = true;
                    break;
                }
            }
            if (httpUaFallbackIndex >= 1 && httpUaFallbackIndex <= LIVE_FALLBACK_USER_AGENTS.length) {
                rawHeaders.put("User-Agent", LIVE_FALLBACK_USER_AGENTS[httpUaFallbackIndex - 1]);
                if (!hasAcceptLang) {
                    rawHeaders.put("Accept-Language", DEFAULT_ACCEPT_LANGUAGE);
                }
            } else if (!currentChannelHasExplicitUa && isPublicM3u) {
                String rememberedUa = getRememberedUaForHost(trimmedUrl);
                if (rememberedUa != null && !rememberedUa.isEmpty()) {
                    rawHeaders.put("User-Agent", rememberedUa);
                    if (!hasAcceptLang) {
                        rawHeaders.put("Accept-Language", DEFAULT_ACCEPT_LANGUAGE);
                    }
                }
            }
        }

        AchourStreamUtils.NormalizedHeaders normalizedHeaders =
                AchourStreamUtils.normalizeHeaders(rawHeaders, "VLC/3.0.18 LibVLC/3.0.18");
        currentActiveUserAgent = normalizedHeaders.userAgent;
        currentHlsProbeUserAgent = normalizedHeaders.userAgent;
        currentHlsProbeHeaders = normalizedHeaders.propertiesWithoutUserAgent != null
                ? Collections.unmodifiableMap(new HashMap<>(normalizedHeaders.propertiesWithoutUserAgent))
                : Collections.emptyMap();

        if (persistentHttpFactory != null) {
            persistentHttpFactory.setUserAgent(normalizedHeaders.userAgent);
            persistentHttpFactory.setDefaultRequestProperties(normalizedHeaders.propertiesWithoutUserAgent);
        }

        if (isHlsStream) {
            item.setMimeType(MimeTypes.APPLICATION_M3U8);
        } else if (AchourStreamUtils.KIND_DASH.equals(resolvedKind)) {
            item.setMimeType(MimeTypes.APPLICATION_MPD);
        } else if (AchourStreamUtils.KIND_SS.equals(resolvedKind)) {
            item.setMimeType(MimeTypes.APPLICATION_SS);
        }

        if (isLiveStream && isHlsStream) {
            item.setLiveConfiguration(
                    new MediaItem.LiveConfiguration.Builder()
                            .setMinPlaybackSpeed(1.0f)
                            .setMaxPlaybackSpeed(1.0f)
                            .build()
            );
        }

        item.setMediaMetadata(
                new MediaMetadata.Builder()
                        .setTitle(title)
                        .build()
        );

        try {
            if (parsedOptions != null && !isLiveStream) {
                JSONArray subsArray = parsedOptions.optJSONArray("subtitles");
                if (subsArray != null && subsArray.length() > 0) {
                    List<MediaItem.SubtitleConfiguration> subConfigs = new ArrayList<>();
                    for (int i = 0; i < subsArray.length(); i++) {
                        JSONObject subObj = subsArray.optJSONObject(i);
                        if (subObj == null) continue;
                        String subUrl = subObj.optString("url", "").trim();
                        if (subUrl.isEmpty()) continue;
                        String subLang = subObj.optString("lang", "").trim();
                        String subLabel = subObj.optString("label", "").trim();
                        String subMime = subObj.optString("mimeType", "").trim();

                        if (subMime.isEmpty()) {
                            String lowerSub = subUrl.toLowerCase(Locale.ROOT);
                            if (lowerSub.contains(".vtt")) {
                                subMime = MimeTypes.TEXT_VTT;
                            } else if (lowerSub.contains(".ass") || lowerSub.contains(".ssa")) {
                                subMime = MimeTypes.TEXT_SSA;
                            } else {
                                subMime = MimeTypes.APPLICATION_SUBRIP;
                            }
                        }

                        MediaItem.SubtitleConfiguration.Builder subBuilder =
                                new MediaItem.SubtitleConfiguration.Builder(Uri.parse(subUrl))
                                        .setMimeType(subMime);
                        if (!subLang.isEmpty()) subBuilder.setLanguage(subLang);
                        if (!subLabel.isEmpty()) subBuilder.setLabel(subLabel);
                        subConfigs.add(subBuilder.build());
                    }

                    if (!subConfigs.isEmpty()) {
                        item.setSubtitleConfigurations(subConfigs);
                    }
                }
            }
        } catch (Exception ignored) {
        }

        TrackSelectionParameters currentTrackParams = player.getTrackSelectionParameters();
        boolean needsTrackReset = !isLiveStream
                || isMultiSlot
                || !currentTrackParams.overrides.isEmpty()
                || currentTrackParams.disabledTrackTypes.contains(C.TRACK_TYPE_AUDIO)
                || !currentTrackParams.disabledTrackTypes.contains(C.TRACK_TYPE_TEXT);

        if (needsTrackReset) {
            TrackSelectionParameters.Builder resetParamsBuilder =
                    currentTrackParams
                            .buildUpon()
                            .clearOverridesOfType(C.TRACK_TYPE_VIDEO)
                            .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                            .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                            .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
                            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);

            if (isMultiSlot) {
                resetParamsBuilder
                        .setMaxVideoSize(MULTI_SLOT_MAX_VIDEO_WIDTH, MULTI_SLOT_MAX_VIDEO_HEIGHT)
                        .setMaxVideoBitrate(MULTI_SLOT_MAX_VIDEO_BITRATE);
            } else {
                resetParamsBuilder
                        .clearVideoSizeConstraints()
                        .setMaxVideoBitrate(Integer.MAX_VALUE);
            }

            player.setTrackSelectionParameters(resetParamsBuilder.build());
        }

        // Sync streamProbeTracker AFTER buildExoPlayer (which may advance playbackGeneration) and BEFORE prepare().
        boolean allowProbePeek = isLiveStream
                && !isMultiSlot
                && isPublicM3u
                && !triedContainerSwitch
                && AchourStreamUtils.KIND_AMBIGUOUS.equals(urlDetectedKind);
        boolean allowHlsSameOriginQueryFallback = isLiveStream
                && !isMultiSlot
                && isHlsStream
                && !currentChannelUsesStalkerUa
                && !AchourStreamUtils.isLikelyXtreamUrl(trimmedUrl);
        streamProbeTracker.reset(playbackGeneration, allowProbePeek, allowHlsSameOriginQueryFallback);

        if (!isMultiSlot) {
            cancelStaleHttpCallsBefore(playbackGeneration, isFallbackAttempt ? "INTERNAL_FALLBACK" : "USER_CHANNEL_SWITCH");
            // Keep OkHttp TLS/HTTP2 keep-alive pool warm across normal switches; only evict idle connections after real errors
            boolean shouldEvictIdleConnections = isFallbackAttempt && hadPreviousError;
            if (shouldEvictIdleConnections) {
                evictSinglePlayerIdleConnections();
            }
        }

        if (isLiveStream) {
            PlaybackParameters currentPlaybackParams = player.getPlaybackParameters();
            if (currentPlaybackParams == null || currentPlaybackParams.speed != 1.0f || currentPlaybackParams.pitch != 1.0f) {
                player.setPlaybackParameters(PlaybackParameters.DEFAULT);
            }
            recordLiveDiag(
                    "START",
                    "title=" + title
                            + " mode=" + resolvedKind
                            + " isHls=" + isHlsStream
                            + " fallback=" + isFallbackAttempt
                            + " recovery=" + startupRecoveryCount
                            + " vStage=" + videoFallbackStage
                            + " aStage=" + audioFallbackStage
                            + " ua=" + normalizedHeaders.userAgent
            );
            startLiveDiagTicker();
            startLiveVideoFreezeWatchdog();
            if (isMultiSlot) {
                startMultiSlotWatchdog();
            } else if (autoPlay) {
                mainHandler.removeCallbacks(liveStartupWatchdog);
                watchdogTargetGeneration = playbackGeneration;
                long baseWatchdogMs = startupRecoveryCount == 0
                        ? LIVE_STARTUP_STAGE1_MS
                        : LIVE_STARTUP_STAGE2_MS;
                long spentMs = startupAttemptStartedAtMs > 0L
                        ? Math.max(0L, System.currentTimeMillis() - startupAttemptStartedAtMs)
                        : 0L;
                long watchdogDelayMs = Math.max(2500L, baseWatchdogMs - spentMs);
                mainHandler.postDelayed(liveStartupWatchdog, watchdogDelayMs);
            }
        }

        MediaItem builtItem = item.build();

        long effectiveStartMs = (!isLiveStream && isFallbackAttempt && pendingResumePositionMs > 0L)
                ? pendingResumePositionMs
                : startPositionMs;
        if (isFallbackAttempt) {
            pendingResumePositionMs = 0L;
        }
        long initialPosMs =
                (!isLiveStream && effectiveStartMs > 0L)
                        ? effectiveStartMs
                        : C.TIME_UNSET;

        // Public M3U progressive streams use standard DefaultExtractorsFactory (no LiveTsSync audio gate) on Attempt 1.
        boolean useLiveCompatMediaFactory = isLiveStream && !isMultiSlot && (compatTsMode || isPublicM3u);

        HlsMediaSource.Factory activeHlsFactory =
                (isLiveStream && compatTsMode && liveCompatHlsFactory != null)
                        ? liveCompatHlsFactory
                        : ((isLiveStream && liveHlsFactory != null)
                        ? liveHlsFactory
                        : persistentHlsFactory);

        DefaultMediaSourceFactory activeMediaFactory =
                (isLiveStream && useLiveCompatMediaFactory && liveCompatMediaSourceFactory != null)
                        ? liveCompatMediaSourceFactory
                        : ((isLiveStream && liveMediaSourceFactory != null)
                        ? liveMediaSourceFactory
                        : persistentMediaSourceFactory);

        try {
            activeHttpSessionGeneration = playbackGeneration;
            if (isHlsStream && activeHlsFactory != null) {
                if (initialPosMs != C.TIME_UNSET) {
                    player.setMediaSource(
                            activeHlsFactory.createMediaSource(builtItem),
                            initialPosMs
                    );
                } else {
                    player.setMediaSource(
                            activeHlsFactory.createMediaSource(builtItem),
                            true
                    );
                }
            } else if (activeMediaFactory != null) {
                if (initialPosMs != C.TIME_UNSET) {
                    player.setMediaSource(
                            activeMediaFactory.createMediaSource(builtItem),
                            initialPosMs
                    );
                } else {
                    player.setMediaSource(
                            activeMediaFactory.createMediaSource(builtItem),
                            true
                    );
                }
            } else {
                if (initialPosMs != C.TIME_UNSET) {
                    player.setMediaItem(builtItem, initialPosMs);
                } else {
                    player.setMediaItem(builtItem, true);
                }
            }

            if (initialPosMs != C.TIME_UNSET) {
                cachedPositionMs = initialPosMs;
            }

            float effectiveVolume = (isMultiSlot && isFallbackAttempt) ? currentVolume : initialVolume;
            currentVolume = effectiveVolume;
            if (isLiveStream && !isMultiSlot) {
                try {
                    String remKind = !currentRememberedHintLabel.isEmpty()
                            ? currentRememberedHintLabel
                            : (isPublicM3u && AchourStreamUtils.KIND_AMBIGUOUS.equals(urlDetectedKind)
                                ? getRememberedPublicKind(trimmedUrl)
                                : null);
                    AchourDiagnosticStore.getInstance(getContext().getApplicationContext()).startChannelAttempt(
                            playbackGeneration,
                            currentRequestId,
                            title,
                            originalRequestedUrl != null && !originalRequestedUrl.isEmpty() ? originalRequestedUrl : trimmedUrl,
                            isPublicM3u,
                            true,
                            isFallbackAttempt,
                            urlDetectedKind,
                            remKind != null ? remKind : "",
                            resolvedKind,
                            compatTsMode
                    );
                } catch (Exception ignored) {
                }
            }
            player.setVolume(effectiveVolume);
            player.setPlayWhenReady(autoPlay);
            if (isLiveStream && !isMultiSlot) {
                try {
                    AchourDiagnosticStore store = AchourDiagnosticStore.peekInstance();
                    if (store != null) {
                        store.recordChannelLifecycleEvent(
                                playbackGeneration,
                                "media3",
                                "PREPARE_CALLED",
                                "mode=" + resolvedKind + " reqConn=" + rawHeaders.get("Connection")
                        );
                    }
                } catch (Exception ignored) {
                }
            }
            player.prepare();
        } catch (Exception prepareEx) {
            cachedLastErrorCodeName = "PREPARE_EXCEPTION";
            cachedLastErrorMessage = prepareEx.getMessage() != null ? prepareEx.getMessage() : "";
            cachedLastErrorCauseChain = AchourStreamUtils.buildThrowableChain(prepareEx);
            declareTerminalPlaybackFailure("PREPARE_EXCEPTION: " + prepareEx.getClass().getSimpleName());
        }
    }

    public void setResizeMode(String mode) {
        if (mode == null || mode.equals(resizeMode)) return;
        resizeMode = mode;
        applyResizeMode();
    }

    private void applyResizeMode() {
        if (playerView == null) return;

        switch (resizeMode) {
            case "16:9":
                playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
                if (contentFrame != null) contentFrame.setAspectRatio(16.0f / 9.0f);
                break;
            case "4:3":
                playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
                if (contentFrame != null) contentFrame.setAspectRatio(4.0f / 3.0f);
                break;
            case "fill":
            case "full":
            case "fullscreen":
                playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FILL);
                if (contentFrame != null) contentFrame.setAspectRatio(0.0f);
                break;
            case "zoom":
            case "cover":
                playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
                if (contentFrame != null) {
                    contentFrame.setAspectRatio(sourceAspectRatio);
                }
                break;
            case "fit":
            case "original":
            default:
                playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
                if (contentFrame != null) {
                    contentFrame.setAspectRatio(sourceAspectRatio);
                }
                break;
        }

        if (isMultiSlot && player != null) {
            boolean preserveOriginal = "fit".equals(resizeMode)
                    || "original".equals(resizeMode);
            player.setVideoScalingMode(
                    preserveOriginal
                            ? C.VIDEO_SCALING_MODE_SCALE_TO_FIT
                            : C.VIDEO_SCALING_MODE_SCALE_TO_FIT_WITH_CROPPING
            );
        }
    }

    public void play() {
        pausedByUser = false;
        if (player != null) {
            player.play();
            cachedIsPlaying = player.isPlaying();
            startPositionTicker();
        }
    }

    public void pause() {
        pausedByUser = true;
        backgroundAutoRetryActive = false;
        autoRetryGeneration = -1;
        mainHandler.removeCallbacks(liveAutoRetryRunnable);
        if (player != null) {
            player.pause();
            cachedIsPlaying = false;
            stopPositionTicker();
        }
    }

    public void seekTo(long position) {
        if (player == null) return;

        try {
            boolean wasPlaying = player.getPlayWhenReady();

            long targetPos = Math.max(0, position);
            long dur = player.getDuration();

            if (dur != C.TIME_UNSET && dur > 0) {
                targetPos = Math.min(dur, targetPos);
            }

            cachedPositionMs = targetPos;

            player.seekTo(targetPos);

            if (player.getPlaybackState() == Player.STATE_IDLE) {
                player.prepare();
            }

            if (wasPlaying) {
                player.setPlayWhenReady(true);
            }

        } catch (Exception ignored) {
        }
    }

    public void setVolume(float volume) {
        float clamped = Math.max(0f, Math.min(1f, volume));
        if (isMultiSlot && Math.abs(this.currentVolume - clamped) < 0.001f) {
            return;
        }
        this.currentVolume = clamped;
        if (player != null) {
            player.setVolume(clamped);
        }
    }

    public void setAudioFocusEnabled(boolean enabled) {
        if (this.audioFocusEnabled == enabled) {
            return;
        }
        audioFocusEnabled = enabled;

        if (player != null && audioAttributes != null) {
            try {
                player.setAudioAttributes(
                        audioAttributes,
                        audioFocusEnabled
                );
            } catch (Exception ignored) {
            }
        }
    }

    public void setPlaybackSpeed(float speed) {
        if (speed <= 0f) return;
        if (player != null) {
            player.setPlaybackParameters(
                    new PlaybackParameters(speed)
            );
        }
    }

    private int findFirstSupportedTrackIndex(Tracks.Group group) {
        if (group == null || group.length == 0) return -1;

        for (int t = 0; t < group.length; t++) {
            if (group.isTrackSupported(t)) {
                return t;
            }
        }

        return 0;
    }

    public void setAudioTrack(int trackIndex) {
        if (player == null) return;

        try {
            TrackSelectionParameters.Builder builder =
                    player.getTrackSelectionParameters()
                            .buildUpon()
                            .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
                            .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false);

            if (trackIndex >= 0) {
                List<Tracks.Group> audioGroups =
                        getGroupsForType(C.TRACK_TYPE_AUDIO);

                if (trackIndex < audioGroups.size()) {
                    Tracks.Group group = audioGroups.get(trackIndex);
                    int supportedIdx = findFirstSupportedTrackIndex(group);
                    if (supportedIdx >= 0) {
                        builder.addOverride(
                                new TrackSelectionOverride(
                                        group.getMediaTrackGroup(),
                                        supportedIdx
                                )
                        );
                    }
                }
            }

            player.setTrackSelectionParameters(builder.build());
            refreshTrackSnapshots();

        } catch (Exception ignored) {
        }
    }

    public void setVideoQuality(int qualityIndex) {
        applyVideoQualitySelectionInternal(qualityIndex, true);
    }

    private void applyVideoQualitySelectionInternal(int qualityIndex, boolean persistGlobally) {
        if (player == null || isMultiSlot) return;

        try {
            TrackSelectionParameters.Builder builder =
                    player.getTrackSelectionParameters()
                            .buildUpon()
                            .clearOverridesOfType(C.TRACK_TYPE_VIDEO)
                            .clearVideoSizeConstraints()
                            .setMaxVideoBitrate(Integer.MAX_VALUE);

            if (qualityIndex < 0) {
                selectedVideoQualityIndex = -1;
                lastSelectedVideoQualityUrl = "";
                if (persistGlobally) {
                    saveGlobalQualityPreference(getContext(), "auto", 0, 0, "");
                }
                player.setTrackSelectionParameters(builder.build());
                refreshTrackSnapshots();
                recordDiag("VIDEO_QUALITY_SELECT", "mode=AUTO persist=" + persistGlobally, true);
                return;
            }

            List<Tracks.Group> videoGroups = getGroupsForType(C.TRACK_TYPE_VIDEO);
            List<HlsVariantInfo> masterVariants = activeMasterVariants;
            if (!masterVariants.isEmpty() && qualityIndex < masterVariants.size()) {
                HlsVariantInfo target = masterVariants.get(qualityIndex);
                if (isDeadHlsVariant(target.url)) {
                    selectedVideoQualityIndex = -1;
                    lastSelectedVideoQualityUrl = "";
                    player.setTrackSelectionParameters(builder.build());
                    refreshTrackSnapshots();
                    return;
                }
                if (persistGlobally) {
                    saveGlobalQualityPreference(
                            getContext(),
                            "manual",
                            target.height,
                            target.bitrate,
                            target.buildLabel(qualityIndex)
                    );
                }
                int matchedGroup = -1;
                int matchedTrack = -1;
                int bestBitrateDiff = Integer.MAX_VALUE;
                for (int gi = 0; gi < videoGroups.size(); gi++) {
                    Tracks.Group group = videoGroups.get(gi);
                    for (int ti = 0; ti < group.length; ti++) {
                        Format fmt = group.getTrackFormat(ti);
                        if (fmt == null) continue;
                        boolean resMatch = target.height <= 0
                                || fmt.height <= 0
                                || fmt.height == target.height;
                        int fmtBitrate = fmt.peakBitrate > 0 ? fmt.peakBitrate : fmt.bitrate;
                        int diff = (target.bitrate > 0 && fmtBitrate > 0)
                                ? Math.abs(fmtBitrate - target.bitrate)
                                : 0;
                        if (resMatch && diff < bestBitrateDiff) {
                            bestBitrateDiff = diff;
                            matchedGroup = gi;
                            matchedTrack = ti;
                        }
                    }
                }
                if (matchedGroup >= 0 && matchedTrack >= 0) {
                    Tracks.Group group = videoGroups.get(matchedGroup);
                    builder.addOverride(
                            new TrackSelectionOverride(
                                    group.getMediaTrackGroup(),
                                    matchedTrack
                            )
                    );
                    selectedVideoQualityIndex = qualityIndex;
                    lastSelectedVideoQualityUrl = target.url;
                    player.setTrackSelectionParameters(builder.build());
                    refreshTrackSnapshots();
                    recordDiag(
                            "VIDEO_QUALITY_SELECT",
                            "mode=MANUAL idx=" + qualityIndex
                                    + " label=" + target.buildLabel(qualityIndex)
                                    + " res=" + target.width + "x" + target.height
                                    + " bitrate=" + target.bitrate
                                    + " persist=" + persistGlobally
                                    + ("manual".equals(globalQualityMode) ? " qPref=manual(" + globalQualityHeight + "p)" : ""),
                            true
                    );
                }
                return;
            }

            // Direct track selection fallback (DASH / multi-track VOD / non-HLS)
            int cursor = 0;
            for (Tracks.Group group : videoGroups) {
                for (int ti = 0; ti < group.length; ti++) {
                    if (cursor == qualityIndex) {
                        Format fmt = group.getTrackFormat(ti);
                        if (persistGlobally && fmt != null) {
                            int h = Math.max(0, fmt.height);
                            int br = fmt.peakBitrate > 0 ? fmt.peakBitrate : Math.max(0, fmt.bitrate);
                            String lbl = h > 0 ? (h + "p") : (br > 0 ? (br / 1000) + " kbps" : "");
                            saveGlobalQualityPreference(getContext(), "manual", h, br, lbl);
                        }
                        builder.addOverride(
                                new TrackSelectionOverride(
                                        group.getMediaTrackGroup(),
                                        ti
                                )
                        );
                        selectedVideoQualityIndex = qualityIndex;
                        lastSelectedVideoQualityUrl = "";
                        player.setTrackSelectionParameters(builder.build());
                        refreshTrackSnapshots();
                        return;
                    }
                    cursor++;
                }
            }
        } catch (Exception ignored) {
        }
    }

    public void setSubtitleTrack(int trackIndex) {
        if (player == null) return;

        try {
            TrackSelectionParameters.Builder builder =
                    player.getTrackSelectionParameters()
                            .buildUpon()
                            .clearOverridesOfType(C.TRACK_TYPE_TEXT);

            if (trackIndex < 0) {
                builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
            } else {
                builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
                List<Tracks.Group> textGroups = getGroupsForType(C.TRACK_TYPE_TEXT);
                if (trackIndex < textGroups.size()) {
                    Tracks.Group group = textGroups.get(trackIndex);
                    int supportedIdx = findFirstSupportedTrackIndex(group);
                    if (supportedIdx >= 0) {
                        builder.addOverride(
                                new TrackSelectionOverride(
                                        group.getMediaTrackGroup(),
                                        supportedIdx
                                )
                        );
                    }
                }
            }

            player.setTrackSelectionParameters(builder.build());
            refreshTrackSnapshots();

        } catch (Exception ignored) {
        }
    }

    public void setSubtitleStyle(
            float fontSizeSp,
            String textColorHex,
            String bgMode
    ) {
        if (playerView == null) return;

        SubtitleView subView = playerView.getSubtitleView();
        if (subView == null) return;

        try {
            int fgColor = Color.WHITE;
            if (textColorHex != null && !textColorHex.trim().isEmpty()) {
                try {
                    fgColor = Color.parseColor(textColorHex.trim());
                } catch (IllegalArgumentException ignored) {
                    fgColor = Color.WHITE;
                }
            }

            int bgColor = Color.argb(165, 0, 0, 0);
            if ("none".equalsIgnoreCase(bgMode)) {
                bgColor = Color.TRANSPARENT;
            } else if ("black".equalsIgnoreCase(bgMode)) {
                bgColor = Color.argb(242, 0, 0, 0);
            }

            CaptionStyleCompat style =
                    new CaptionStyleCompat(
                            fgColor,
                            bgColor,
                            Color.TRANSPARENT,
                            CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW,
                            Color.BLACK,
                            null
                    );

            subView.setApplyEmbeddedStyles(false);
            subView.setStyle(style);

            if (fontSizeSp > 0f) {
                subView.setFixedTextSize(
                        TypedValue.COMPLEX_UNIT_SP,
                        fontSizeSp
                );
            }

        } catch (Exception ignored) {
        }
    }

    private List<Tracks.Group> getGroupsForType(int trackType) {
        List<Tracks.Group> matching = new ArrayList<>();
        if (player == null) return matching;

        Tracks currentTracks = player.getCurrentTracks();
        for (Tracks.Group group : currentTracks.getGroups()) {
            if (group.getType() == trackType) {
                matching.add(group);
            }
        }
        return matching;
    }

    public long getCurrentPosition() {
        return player == null ? 0 : Math.max(0, player.getCurrentPosition());
    }

    public long getCachedCurrentPosition() {
        return cachedPositionMs;
    }

    public long captureCurrentPositionMs() {
        if (player != null) {
            try {
                long pos = Math.max(0L, player.getCurrentPosition());
                cachedPositionMs = pos;
                return pos;
            } catch (Exception ignored) {
            }
        }
        return cachedPositionMs;
    }

    public String getCurrentUrl() {
        return currentUrl != null ? currentUrl : "";
    }

    public String getCurrentOptionsJson() {
        return currentOptionsJson != null ? currentOptionsJson : "{}";
    }

    public String getCurrentResizeMode() {
        return resizeMode != null ? resizeMode : "fit";
    }

    public boolean isCurrentlyLive() {
        return currentIsLive;
    }

    public float getCurrentVolume() {
        return currentVolume;
    }

    public boolean getPlayWhenReadyState() {
        if (player != null) {
            try {
                return player.getPlayWhenReady();
            } catch (Exception ignored) {
            }
        }
        return cachedIsPlaying;
    }

    public long getDuration() {
        if (player == null) return 0;
        long dur = player.getDuration();
        return dur == C.TIME_UNSET || dur < 0 ? 0 : dur;
    }

    public long getCachedDuration() {
        return cachedDurationMs;
    }

    public boolean isPlaying() {
        return player != null && player.isPlaying();
    }

    public boolean getCachedIsPlaying() {
        return cachedIsPlaying;
    }

    public boolean getCachedIsEnded() {
        return cachedIsEnded;
    }

    public boolean getCachedHasError() {
        return cachedHasError;
    }

    private String buildAudioTracksJson() {
        JSONArray result = new JSONArray();
        if (player == null) return "[]";

        try {
            List<Tracks.Group> groups = getGroupsForType(C.TRACK_TYPE_AUDIO);
            for (int i = 0; i < groups.size(); i++) {
                Tracks.Group group = groups.get(i);
                if (group.length == 0) continue;

                int fmtIdx = findFirstSupportedTrackIndex(group);
                Format fmt = group.getTrackFormat(Math.max(0, fmtIdx));

                JSONObject obj = new JSONObject();
                obj.put("id", i);
                obj.put("lang", fmt.language != null ? fmt.language : "");
                obj.put("label", fmt.label != null ? fmt.label : "");

                int ch = fmt.channelCount;
                obj.put("channels", ch);

                String chLabel = "";
                if (ch >= 8) {
                    chLabel = "7.1";
                } else if (ch >= 6) {
                    chLabel = "5.1";
                } else if (ch == 2) {
                    chLabel = "Stereo";
                } else if (ch == 1) {
                    chLabel = "Mono";
                }

                obj.put("channelLabel", chLabel);
                obj.put("bitrate", fmt.bitrate);
                obj.put("sampleRate", fmt.sampleRate);
                obj.put("codec", fmt.sampleMimeType != null ? fmt.sampleMimeType : "");
                obj.put("supported", group.isSupported());
                boolean isSel = group.isSelected();
                obj.put("selected", isSel);
                if (isSel && cachedAudioDecoderName != null && !cachedAudioDecoderName.isEmpty()) {
                    obj.put("decoderName", cachedAudioDecoderName);
                }

                result.put(obj);
            }
        } catch (Exception ignored) {
        }

        return result.toString();
    }

    public String getAudioTracks() {
        return buildAudioTracksJson();
    }

    public String getCachedAudioTracks() {
        return cachedAudioTracksJson;
    }

    private String buildSubtitleTracksJson() {
        JSONArray result = new JSONArray();
        if (player == null) return "[]";

        try {
            List<Tracks.Group> groups = getGroupsForType(C.TRACK_TYPE_TEXT);
            for (int i = 0; i < groups.size(); i++) {
                Tracks.Group group = groups.get(i);
                if (group.length == 0) continue;

                int fmtIdx = findFirstSupportedTrackIndex(group);
                Format fmt = group.getTrackFormat(Math.max(0, fmtIdx));

                JSONObject obj = new JSONObject();
                obj.put("id", i);
                obj.put("lang", fmt.language != null ? fmt.language : "");
                obj.put("label", fmt.label != null ? fmt.label : "");
                obj.put("mimeType", fmt.sampleMimeType != null ? fmt.sampleMimeType : "");
                obj.put("selected", group.isSelected());

                result.put(obj);
            }
        } catch (Exception ignored) {
        }

        return result.toString();
    }

    public String getSubtitleTracks() {
        return buildSubtitleTracksJson();
    }

    public String getCachedSubtitleTracks() {
        return cachedSubtitleTracksJson;
    }

    private String buildVideoQualitiesJson() {
        JSONArray result = new JSONArray();
        try {
            List<HlsVariantInfo> masterVariants = activeMasterVariants;
            if (!masterVariants.isEmpty()) {
                List<Integer> order = new ArrayList<>(masterVariants.size());
                for (int i = 0; i < masterVariants.size(); i++) {
                    if (!isDeadHlsVariant(masterVariants.get(i).url)) {
                        order.add(i);
                    }
                }
                order.sort((a, b) -> {
                    HlsVariantInfo va = masterVariants.get(a);
                    HlsVariantInfo vb = masterVariants.get(b);
                    int hCmp = Integer.compare(vb.height, va.height);
                    if (hCmp != 0) return hCmp;
                    return Integer.compare(vb.bitrate, va.bitrate);
                });
                Set<String> seenKeys = new HashSet<>();
                for (int idx : order) {
                    HlsVariantInfo v = masterVariants.get(idx);
                    String dedupeKey = v.height + "x" + v.bitrate;
                    if (!seenKeys.add(dedupeKey) && idx != selectedVideoQualityIndex) {
                        continue;
                    }
                    JSONObject obj = new JSONObject();
                    obj.put("id", idx);
                    obj.put("width", v.width);
                    obj.put("height", v.height);
                    obj.put("bitrate", v.bitrate);
                    obj.put("label", v.buildLabel(idx));
                    obj.put("selected", idx == selectedVideoQualityIndex);
                    result.put(obj);
                }
                return result.toString();
            }

            if (player == null) return "[]";
            List<Tracks.Group> videoGroups = getGroupsForType(C.TRACK_TYPE_VIDEO);
            int cursor = 0;
            Set<String> seenKeys = new HashSet<>();
            for (Tracks.Group group : videoGroups) {
                for (int ti = 0; ti < group.length; ti++) {
                    Format fmt = group.getTrackFormat(ti);
                    int id = cursor++;
                    if (fmt == null || !group.isTrackSupported(ti)) continue;
                    int h = Math.max(0, fmt.height);
                    int w = Math.max(0, fmt.width);
                    int br = fmt.peakBitrate > 0 ? fmt.peakBitrate : Math.max(0, fmt.bitrate);
                    String dedupeKey = h + "x" + br;
                    if (!seenKeys.add(dedupeKey) && id != selectedVideoQualityIndex) continue;
                    String label = h > 0
                            ? (h + "p")
                            : (br >= 1_000_000
                                ? String.format(Locale.ROOT, "%.1f Mbps", br / 1_000_000.0)
                                : (br > 0 ? (br / 1000) + " kbps" : ("Quality " + (id + 1))));
                    JSONObject obj = new JSONObject();
                    obj.put("id", id);
                    obj.put("width", w);
                    obj.put("height", h);
                    obj.put("bitrate", br);
                    obj.put("label", label);
                    obj.put("selected", id == selectedVideoQualityIndex);
                    result.put(obj);
                }
            }
        } catch (Exception ignored) {
        }
        return result.toString();
    }

    public String getVideoQualities() {
        return buildVideoQualitiesJson();
    }

    public String getCachedVideoQualities() {
        return cachedVideoQualitiesJson;
    }

    public String getVideoResolution() {
        if (player == null) return "";

        try {
            VideoSize size = player.getVideoSize();
            if (size != null && size.width > 0 && size.height > 0) {
                return size.width + "x" + size.height;
            }

            Format format = player.getVideoFormat();
            if (format != null && format.width > 0 && format.height > 0) {
                return format.width + "x" + format.height;
            }
        } catch (Exception ignored) {
        }

        return "";
    }

    public String getCachedVideoResolution() {
        return cachedVideoResolution;
    }

    public String getPlaybackSnapshotJson() {
        try {
            JSONObject obj = new JSONObject();
            obj.put("positionMs", cachedPositionMs);
            obj.put("durationMs", cachedDurationMs);
            obj.put("playing", cachedIsPlaying);
            obj.put("ended", cachedIsEnded);
            obj.put("hasError", cachedHasError);
            obj.put("resolution", cachedVideoResolution != null ? cachedVideoResolution : "");
            obj.put("playbackState", cachedPlaybackState != null ? cachedPlaybackState : "IDLE");
            obj.put("streamMode", activeStreamKind != null ? activeStreamKind : "");
            obj.put("videoCodec", cachedVideoCodec != null ? cachedVideoCodec : "");
            obj.put("audioCodec", cachedAudioCodec != null ? cachedAudioCodec : "");
            obj.put("videoDecoderName", cachedVideoDecoderName != null ? cachedVideoDecoderName : "");
            obj.put("audioDecoderName", cachedAudioDecoderName != null ? cachedAudioDecoderName : "");
            obj.put("videoFps", cachedVideoFps);
            obj.put("videoBitrate", cachedVideoBitrate);
            obj.put("audioSampleRate", cachedAudioSampleRate);
            obj.put("audioChannels", cachedAudioChannels);
            obj.put("audioBitrate", cachedAudioBitrate);
            obj.put("decoderFallbackStage", Math.max(videoFallbackStage, audioFallbackStage));
            obj.put("videoFallbackStage", videoFallbackStage);
            obj.put("audioFallbackStage", audioFallbackStage);
            int httpCode = cachedLastHttpStatus > 0 ? cachedLastHttpStatus : streamProbeTracker.lastHttpStatus;
            obj.put("httpStatus", httpCode);
            obj.put("contentType", streamProbeTracker.lastContentType != null ? streamProbeTracker.lastContentType : "");
            obj.put("errorCodeName", cachedLastErrorCodeName != null ? cachedLastErrorCodeName : "");
            obj.put("errorMessage", cachedLastErrorMessage != null ? cachedLastErrorMessage : "");
            obj.put("errorCauseChain", cachedLastErrorCauseChain != null ? cachedLastErrorCauseChain : "");
            obj.put("renderedVideoFrames", totalRenderedVideoFrames);
            obj.put("consecutiveDroppedVideoFrames", consecutiveDroppedVideoFrames);
            obj.put("failedRenderer", cachedFailedRenderer != null ? cachedFailedRenderer : "");
            obj.put("url", (originalRequestedUrl != null && !originalRequestedUrl.isEmpty())
                    ? originalRequestedUrl
                    : (currentUrl != null ? currentUrl : ""));
            obj.put("currentUrl", currentUrl != null ? currentUrl : "");
            obj.put("requestId", currentRequestId != null ? currentRequestId : "");
            obj.put("playbackGeneration", playbackGeneration);
            obj.put("hasReachedReady", hasReachedReadyForCurrentMedia);
            obj.put("isRecovering", isStartupRecovering || backgroundAutoRetryActive);
            obj.put("autoRetryAttempt", autoRetryAttemptCount);
            obj.put("bufferedMs", cachedTotalBufferedMs);
            obj.put("bytesLoaded", startupBytesLoaded);
            obj.put("tracksDetected", startupTracksDetected);
            long refProg = Math.max(
                    Math.max(lastStartupProgressAtMs, lastStartupByteAtMs),
                    streamProbeTracker.lastHttp2xxAtMs
            );
            long startupElapsed = startupAttemptStartedAtMs > 0L
                    ? Math.max(0L, System.currentTimeMillis() - startupAttemptStartedAtMs)
                    : 0L;
            obj.put("startupElapsedMs", startupElapsed);
            obj.put("lastProgressAgeMs", refProg > 0L ? Math.max(0L, System.currentTimeMillis() - refProg) : -1L);
            obj.put("deadVariantCount", excludedHlsVariantUrls.size());
            obj.put("activeQualityCount", activeMasterVariants.size());
            obj.put("selectedQuality", selectedVideoQualityIndex);
            obj.put("globalQualityMode", globalQualityMode);
            obj.put("globalQualityHeight", globalQualityHeight);
            obj.put("channelProfileHit", currentChannelProfileHit);
            obj.put("firstFrameRendered", firstVideoFrameMs > 0L);
            obj.put("stageMasterMs", stageMasterPlaylistMs);
            obj.put("stageSubMs", stageSubPlaylistMs);
            obj.put("stageVariantMs", stageVariantSelectedMs);
            obj.put("stageFirstSegMs", stageFirstSegmentMs);
            obj.put("stageTracksMs", stageTracksDetectedMs);
            obj.put("stageVideoDecMs", stageVideoDecoderMs);
            obj.put("stageFirstFrameMs", stageFirstFrameMs);
            obj.put("stageReadyMs", stageReadyMs);
            return obj.toString();
        } catch (Exception ignored) {
            return "{}";
        }
    }

    public void stopAndHide() {
        activeHttpSessionGeneration = -1;
        playbackGeneration++;
        currentIsPublicM3u = false;
        currentIsLive = false;
        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.removeCallbacks(liveStartupWatchdog);
        mainHandler.removeCallbacks(deferredErrorRetryRunnable);
        mainHandler.removeCallbacks(deferredStartupFailureRunnable);
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
        mainHandler.removeCallbacks(pendingFreezeReprepareRunnable);
        mainHandler.removeCallbacks(liveAutoRetryRunnable);
        stopPositionTicker();
        stopLiveDiagTicker();
        stopMultiSlotWatchdog();
        stopLiveVideoFreezeWatchdog();
        needsDecoderRebuildOnRetry = false;
        audioRecoveryScheduled = false;
        silentAudioCheckPending = false;
        audioTrackInitializedForMedia = false;
        silentAudioCheckGeneration = -1;
        startupRecoveryCount = 0;
        videoFreezeRecoveryCount = 0;
        audioFallbackAttemptsForCurrentChannel = 0;
        lastEscalatedAudioStageForSession = -1;
        pendingResumePositionMs = 0L;
        readyEpochMs = 0L;
        startupAttemptStartedAtMs = 0L;
        lastStartupProgressAtMs = 0L;
        lastStartupByteAtMs = 0L;
        startupBytesLoaded = 0L;
        startupTracksDetected = false;
        cachedTotalBufferedMs = 0L;
        pausedByUser = false;
        isStartupRecovering = false;
        deferredErrorRetryDone = false;
        deferredErrorRetryNeedsRebuild = false;
        deferredFailureTargetGeneration = -1;
        deferredFailureReason = "";
        backgroundAutoRetryActive = false;
        autoRetryAttemptCount = 0;
        autoRetryGeneration = -1;
        excludedHlsVariantUrls.clear();
        hlsVariantRepreparePosted.set(false);
        activeMasterVariants = Collections.emptyList();
        lastSelectedVideoQualityUrl = "";
        selectedVideoQualityIndex = -1;
        lastObservedHlsVariantUrl = "";
        channelProfileSavedForCurrentMedia = false;
        currentChannelProfileHit = false;
        lastMasterVariantCount.set(0);
        watchdogTargetGeneration = -1;
        videoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST;
        audioFallbackStage = AchourRenderersFactory.AUDIO_STAGE_AUTO;
        compatTsMode = false;
        currentChannelUsesMp2Audio = false;
        forcedStreamKind = AchourStreamUtils.KIND_AUTO;
        triedContainerSwitch = false;
        usedRememberedAlternateUrl = false;
        videoFallbackAttemptsForCurrentChannel = 0;
        lastEscalatedVideoStageForSession = -1;
        httpUaFallbackIndex = 0;
        currentChannelHasExplicitUa = false;
        currentChannelUsesStalkerUa = false;
        currentRequestId = "";
        originalRequestedUrl = "";
        currentUrl = "";
        streamProbeTracker.reset(playbackGeneration, false);
        audioFocusEnabled = !isMultiSlot;
        sourceAspectRatio = 0.0f;

        if (!isMultiSlot) {
            cancelAllTrackedHttpCalls("STOP_AND_HIDE");
            evictSinglePlayerNetworkConnections();
        }

        hasReachedReadyForCurrentMedia = false;
        liveBufferingStartedAtMs = 0L;
        cachedIsPlaying = false;
        cachedIsEnded = false;
        cachedHasError = false;
        cachedPlaybackState = "IDLE";
        cachedPositionMs = 0L;
        cachedDurationMs = 0L;
        cachedVideoResolution = "";
        cachedAudioTracksJson = "[]";
        cachedSubtitleTracksJson = "[]";
        cachedVideoQualitiesJson = "[]";
        cachedVideoMime = "";
        cachedVideoCodec = "";
        cachedAudioCodec = "";
        cachedVideoDecoderName = "";
        cachedAudioDecoderName = "";
        cachedLastErrorCodeName = "";
        cachedLastErrorMessage = "";
        cachedLastErrorCauseChain = "";
        cachedFailedRenderer = "";
        cachedLastHttpStatus = 0;

        if (playerView != null) {
            playerView.setKeepScreenOn(false);
            playerView.setPlayer(null);
            playerView.setVisibility(View.GONE);
            if (!isMultiSlot) {
                // Destroy the hidden SurfaceView buffer on exit so a stale Live TV frame cannot appear when VOD opens later.
                detachSurfaceDiagnostics();
                removeView(playerView);
                playerView = null;
                contentFrame = null;
            }
        }

        if (player != null) {
            try {
                player.stop();
            } catch (Exception ignored) {
            }
            try {
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }

        setVisibility(GONE);
    }

    public void release() {
        activeHttpSessionGeneration = -1;
        playbackGeneration++;
        currentIsPublicM3u = false;
        currentIsLive = false;
        pausedByUser = false;
        isStartupRecovering = false;
        deferredErrorRetryDone = false;
        deferredErrorRetryNeedsRebuild = false;
        deferredFailureTargetGeneration = -1;
        deferredFailureReason = "";
        backgroundAutoRetryActive = false;
        autoRetryAttemptCount = 0;
        autoRetryGeneration = -1;
        excludedHlsVariantUrls.clear();
        hlsVariantRepreparePosted.set(false);
        activeMasterVariants = Collections.emptyList();
        lastSelectedVideoQualityUrl = "";
        selectedVideoQualityIndex = -1;
        cachedVideoQualitiesJson = "[]";
        lastObservedHlsVariantUrl = "";
        lastMasterVariantCount.set(0);
        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.removeCallbacks(liveStartupWatchdog);
        mainHandler.removeCallbacks(deferredErrorRetryRunnable);
        mainHandler.removeCallbacks(deferredStartupFailureRunnable);
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        mainHandler.removeCallbacks(pendingFreezeCompatSwitchRunnable);
        mainHandler.removeCallbacks(pendingFreezeReprepareRunnable);
        mainHandler.removeCallbacks(liveAutoRetryRunnable);
        stopPositionTicker();
        stopLiveDiagTicker();
        stopMultiSlotWatchdog();
        stopLiveVideoFreezeWatchdog();

        if (!isMultiSlot) {
            cancelAllTrackedHttpCalls("PLAYER_RELEASE");
        }
        audioRecoveryScheduled = false;
        readyEpochMs = 0L;
        liveBufferingStartedAtMs = 0L;
        cachedIsPlaying = false;
        cachedIsEnded = false;
        cachedHasError = false;
        cachedPlaybackState = "IDLE";
        cachedPositionMs = 0L;
        cachedDurationMs = 0L;
        cachedVideoResolution = "";
        cachedAudioTracksJson = "[]";
        cachedSubtitleTracksJson = "[]";

        detachSurfaceDiagnostics();
        if (playerView != null) {
            playerView.setKeepScreenOn(false);
            playerView.setPlayer(null);
        }

        if (player != null) {
            player.release();
            player = null;
        }

    }

    /**
     * Wraps live MPEG-TS TsExtractor instances so pre-keyframe audio packets arriving before the
     * first video IDR keyframe do not queue 3-5 seconds ahead of video and freeze video Frame 1
     * while audio plays ahead.
     */
    private static final class LiveTsSyncExtractorsFactory implements ExtractorsFactory {
        private final DefaultExtractorsFactory delegate;

        LiveTsSyncExtractorsFactory(DefaultExtractorsFactory delegate) {
            this.delegate = delegate;
        }

        @Override
        public Extractor[] createExtractors() {
            return wrap(delegate.createExtractors());
        }

        @Override
        public Extractor[] createExtractors(Uri uri, Map<String, List<String>> responseHeaders) {
            return wrap(delegate.createExtractors(uri, responseHeaders));
        }

        private Extractor[] wrap(Extractor[] extractors) {
            if (extractors == null) return new Extractor[0];
            Extractor[] wrapped = new Extractor[extractors.length];
            for (int i = 0; i < extractors.length; i++) {
                Extractor ext = extractors[i];
                if (ext instanceof TsExtractor) {
                    wrapped[i] = new LiveTsSyncExtractor(ext);
                } else {
                    wrapped[i] = ext;
                }
            }
            return wrapped;
        }
    }

    private static final class LiveTsSyncExtractor implements Extractor {
        private final Extractor delegate;
        @Nullable
        private LiveSyncExtractorOutput syncOutput;

        LiveTsSyncExtractor(Extractor delegate) {
            this.delegate = delegate;
        }

        @Override
        public boolean sniff(ExtractorInput input) throws IOException {
            return delegate.sniff(input);
        }

        @Override
        public void init(ExtractorOutput output) {
            this.syncOutput = new LiveSyncExtractorOutput(output);
            delegate.init(this.syncOutput);
        }

        @Override
        public int read(ExtractorInput input, PositionHolder seekPosition) throws IOException {
            return delegate.read(input, seekPosition);
        }

        @Override
        public void seek(long position, long timeUs) {
            if (syncOutput != null) {
                syncOutput.resetSyncWindow();
            }
            delegate.seek(position, timeUs);
        }

        @Override
        public void release() {
            delegate.release();
        }

        @Override
        public Extractor getUnderlyingImplementation() {
            return delegate.getUnderlyingImplementation();
        }
    }

    private static final class LiveSyncExtractorOutput implements ExtractorOutput {
        private static final long MAX_AUDIO_PRE_KEYFRAME_DROP_US = 4_500_000L;
        private static final int MAX_DROPPED_AUDIO_SAMPLES = 250;

        private final ExtractorOutput delegate;
        private volatile boolean tracksEnded = false;
        private volatile boolean videoTrackExists = false;
        private volatile boolean seenVideoKeyframe = false;
        private volatile boolean audioSyncReleased = false;
        private long firstDroppedAudioUs = C.TIME_UNSET;
        private int droppedAudioSamples = 0;

        LiveSyncExtractorOutput(ExtractorOutput delegate) {
            this.delegate = delegate;
        }

        void resetSyncWindow() {
            seenVideoKeyframe = false;
            audioSyncReleased = false;
            firstDroppedAudioUs = C.TIME_UNSET;
            droppedAudioSamples = 0;
        }

        boolean shouldDropAudioSample() {
            return tracksEnded && videoTrackExists && !seenVideoKeyframe && !audioSyncReleased;
        }

        @Override
        public TrackOutput track(int id, int type) {
            TrackOutput real = delegate.track(id, type);
            if (type == C.TRACK_TYPE_VIDEO) {
                videoTrackExists = true;
                return new VideoKeyframeObserverTrackOutput(real);
            }
            if (type == C.TRACK_TYPE_AUDIO) {
                return new AudioGateTrackOutput(real);
            }
            return real;
        }

        @Override
        public void endTracks() {
            tracksEnded = true;
            delegate.endTracks();
        }

        @Override
        public void seekMap(SeekMap seekMap) {
            delegate.seekMap(seekMap);
        }

        private final class VideoKeyframeObserverTrackOutput implements TrackOutput {
            private final TrackOutput real;
            private boolean formatSeen = false;

            VideoKeyframeObserverTrackOutput(TrackOutput real) {
                this.real = real;
            }

            @Override
            public void format(Format format) {
                formatSeen = true;
                real.format(format);
            }

            @Override
            public int sampleData(DataReader input, int length, boolean allowEndOfInput) throws IOException {
                return real.sampleData(input, length, allowEndOfInput);
            }

            @Override
            public int sampleData(
                    DataReader input,
                    int length,
                    boolean allowEndOfInput,
                    int sampleDataPart
            ) throws IOException {
                return real.sampleData(input, length, allowEndOfInput, sampleDataPart);
            }

            @Override
            public void sampleData(ParsableByteArray data, int length) {
                real.sampleData(data, length);
            }

            @Override
            public void sampleData(ParsableByteArray data, int length, int sampleDataPart) {
                real.sampleData(data, length, sampleDataPart);
            }

            @Override
            public void sampleMetadata(
                    long timeUs,
                    int flags,
                    int size,
                    int offset,
                    @Nullable CryptoData cryptoData
            ) {
                if (formatSeen && !seenVideoKeyframe && (flags & C.BUFFER_FLAG_KEY_FRAME) != 0 && size > 0) {
                    seenVideoKeyframe = true;
                }
                real.sampleMetadata(timeUs, flags, size, offset, cryptoData);
            }
        }

        private final class AudioGateTrackOutput implements TrackOutput {
            private final TrackOutput real;
            private final byte[] scratch = new byte[4096];
            private boolean inSample = false;
            private boolean droppingCurrentSample = false;

            AudioGateTrackOutput(TrackOutput real) {
                this.real = real;
            }

            @Override
            public void format(Format format) {
                real.format(format);
            }

            @Override
            public int sampleData(DataReader input, int length, boolean allowEndOfInput) throws IOException {
                return sampleData(input, length, allowEndOfInput, SAMPLE_DATA_PART_MAIN);
            }

            @Override
            public int sampleData(
                    DataReader input,
                    int length,
                    boolean allowEndOfInput,
                    int sampleDataPart
            ) throws IOException {
                if (!inSample) {
                    inSample = true;
                    droppingCurrentSample = shouldDropAudioSample();
                }
                if (droppingCurrentSample) {
                    int toRead = Math.min(length, scratch.length);
                    int read = input.read(scratch, 0, toRead);
                    if (read == C.RESULT_END_OF_INPUT) {
                        if (allowEndOfInput) {
                            return C.RESULT_END_OF_INPUT;
                        }
                        throw new EOFException();
                    }
                    return read;
                }
                return real.sampleData(input, length, allowEndOfInput, sampleDataPart);
            }

            @Override
            public void sampleData(ParsableByteArray data, int length) {
                sampleData(data, length, SAMPLE_DATA_PART_MAIN);
            }

            @Override
            public void sampleData(ParsableByteArray data, int length, int sampleDataPart) {
                if (!inSample) {
                    inSample = true;
                    droppingCurrentSample = shouldDropAudioSample();
                }
                if (droppingCurrentSample) {
                    data.skipBytes(length);
                    return;
                }
                real.sampleData(data, length, sampleDataPart);
            }

            @Override
            public void sampleMetadata(
                    long timeUs,
                    int flags,
                    int size,
                    int offset,
                    @Nullable CryptoData cryptoData
            ) {
                boolean drop = droppingCurrentSample;
                inSample = false;
                droppingCurrentSample = false;
                if (drop) {
                    if (firstDroppedAudioUs == C.TIME_UNSET && timeUs != C.TIME_UNSET) {
                        firstDroppedAudioUs = timeUs;
                    }
                    droppedAudioSamples++;
                    if (droppedAudioSamples >= MAX_DROPPED_AUDIO_SAMPLES
                            || (firstDroppedAudioUs != C.TIME_UNSET
                            && timeUs != C.TIME_UNSET
                            && (timeUs - firstDroppedAudioUs) >= MAX_AUDIO_PRE_KEYFRAME_DROP_US)) {
                        audioSyncReleased = true;
                    }
                    return;
                }
                real.sampleMetadata(timeUs, flags, size, offset, cryptoData);
            }
        }
    }

    /**
     * Targeted NextRenderersFactory extension that preserves standard playback for all working
     * channels while adding:
     *   1. Audio-only MP2/MP1 (audio/mpeg-L2, audio/mpeg-L1) compatibility inspection and
     *      NextLib FFmpeg audio fallback without modifying video decoding.
     *   2. On-demand H.264 capability verification & per-channel fallback when an affected
     *      H.264 stream fails or freezes on hardware MediaCodec.
     */
    private static final class CompatNextRenderersFactory extends NextRenderersFactory {

        private final int videoStage;
        private final int audioStage;
        private final boolean sessionPreferFfmpegAvc;
        private final boolean sessionPreferFfmpegHevc;
        private final boolean forcePcmAudioSink;
        private final AtomicBoolean ffmpegAudioVerifiedForMp2 = new AtomicBoolean(false);
        private final AtomicBoolean ffmpegAudioVerifiedForMp1 = new AtomicBoolean(false);
        private final AtomicBoolean ffmpegVideoVerifiedForHevc = new AtomicBoolean(false);
        private final AtomicBoolean ffmpegVideoVerifiedForH264 = new AtomicBoolean(false);
        private final AtomicBoolean audioSinkVerifiedForPcm = new AtomicBoolean(false);

        CompatNextRenderersFactory(
                Context context,
                int videoStage,
                int audioStage,
                boolean sessionPreferFfmpegAvc,
                boolean sessionPreferFfmpegHevc
        ) {
            super(context);
            this.videoStage = videoStage;
            this.audioStage = audioStage;
            this.sessionPreferFfmpegAvc = sessionPreferFfmpegAvc;
            this.sessionPreferFfmpegHevc = sessionPreferFfmpegHevc;

            final boolean preferFfmpegVideo = videoStage >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
            final boolean forceFfmpegAudio = audioStage == AchourRenderersFactory.AUDIO_STAGE_FFMPEG_PCM;
            final boolean preferSoftwareAudio = audioStage >= AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC;
            final boolean legacyFireOs6OrOlder = Build.VERSION.SDK_INT <= 27 || AchourStreamUtils.isFireTvStick4K1stGen();

            this.forcePcmAudioSink = audioStage >= AchourRenderersFactory.AUDIO_STAGE_FFMPEG_PCM;

            setEnableDecoderFallback(true);
            setExtensionRendererMode(
                    preferFfmpegVideo
                            ? EXTENSION_RENDERER_MODE_PREFER
                            : EXTENSION_RENDERER_MODE_ON
            );

            setMediaCodecSelector(new MediaCodecSelector() {
                @Override
                public List<MediaCodecInfo> getDecoderInfos(
                        String mimeType,
                        boolean requiresSecureDecoder,
                        boolean requiresTunnelingDecoder
                ) throws MediaCodecUtil.DecoderQueryException {
                    boolean isAudioMime = mimeType != null && MimeTypes.isAudio(mimeType);

                    // 1. MP2 / MP1 audio only (never video/mpeg2):
                    //    NextLib FfmpegAudioRenderer is the definitive decoder for MP2/MP1 broadcast audio.
                    //    Android MediaCodec decoders for MP2 output silence or fail to decode.
                    if (isAudioMime
                            && !requiresSecureDecoder
                            && (MimeTypes.AUDIO_MPEG_L2.equalsIgnoreCase(mimeType)
                            || MimeTypes.AUDIO_MPEG_L1.equalsIgnoreCase(mimeType))) {
                        boolean verifiedFfmpegMp2OrMp1 = (MimeTypes.AUDIO_MPEG_L2.equalsIgnoreCase(mimeType)
                                ? ffmpegAudioVerifiedForMp2.get()
                                : ffmpegAudioVerifiedForMp1.get())
                                && audioSinkVerifiedForPcm.get();

                        if (verifiedFfmpegMp2OrMp1) {
                            Log.d(DIAG_TAG, "[MP2_AUDIO_ROUTE] mime=" + mimeType
                                    + " -> verified NextLib FfmpegAudioRenderer + PCM AudioSink");
                            return Collections.emptyList();
                        }

                        if (preferSoftwareAudio) {
                            List<MediaCodecInfo> swMp2Infos = MediaCodecSelector.PREFER_SOFTWARE.getDecoderInfos(
                                    mimeType,
                                    requiresSecureDecoder,
                                    requiresTunnelingDecoder
                            );
                            List<MediaCodecInfo> trueSwMp2 = new ArrayList<>();
                            if (swMp2Infos != null) {
                                for (MediaCodecInfo info : swMp2Infos) {
                                    if (info == null || info.name == null) continue;
                                    if (!AchourStreamUtils.isCompatibleAudioMediaCodec(info, mimeType, legacyFireOs6OrOlder)) {
                                        continue;
                                    }
                                    String lower = info.name.toLowerCase(Locale.ROOT);
                                    if (info.softwareOnly
                                            || lower.startsWith("omx.google.")
                                            || lower.startsWith("c2.android.")
                                            || lower.contains(".sw.")) {
                                        trueSwMp2.add(info);
                                    }
                                }
                            }
                            if (!trueSwMp2.isEmpty()) {
                                Log.d(DIAG_TAG, "[MP2_AUDIO_ROUTE] mime=" + mimeType
                                        + " stage=SW_MEDIACODEC using=" + trueSwMp2.get(0).name);
                                return trueSwMp2;
                            }
                        }

                        List<MediaCodecInfo> deviceDecoders = MediaCodecSelector.DEFAULT.getDecoderInfos(
                                mimeType,
                                requiresSecureDecoder,
                                requiresTunnelingDecoder
                        );
                        List<MediaCodecInfo> compatibleDecoders = new ArrayList<>();
                        if (deviceDecoders != null) {
                            for (MediaCodecInfo info : deviceDecoders) {
                                if (AchourStreamUtils.isCompatibleAudioMediaCodec(info, mimeType, legacyFireOs6OrOlder)) {
                                    compatibleDecoders.add(info);
                                }
                            }
                        }

                        if (!compatibleDecoders.isEmpty()) {
                            Log.d(DIAG_TAG, "[MP2_AUDIO_ROUTE] mime=" + mimeType
                                    + " fallback MediaCodec=" + compatibleDecoders.get(0).name
                                    + " candidates=" + compatibleDecoders.size());
                            return compatibleDecoders;
                        }

                        return deviceDecoders != null ? deviceDecoders : Collections.emptyList();
                    }

                    // 2. Non-MP2/MP1 audio (AAC, AC3, E-AC3, etc.): do NOT expand FFmpeg to these codecs;
                    //    only prefer software MediaCodec if escalated, otherwise use DEFAULT unchanged.
                    if (isAudioMime && preferSoftwareAudio) {
                        List<MediaCodecInfo> swInfos = MediaCodecSelector.PREFER_SOFTWARE.getDecoderInfos(
                                mimeType,
                                requiresSecureDecoder,
                                requiresTunnelingDecoder
                        );
                        if (swInfos != null && !swInfos.isEmpty()) {
                            List<MediaCodecInfo> filteredSw = new ArrayList<>();
                            for (MediaCodecInfo info : swInfos) {
                                if (info == null || info.name == null) continue;
                                String lower = info.name.toLowerCase(Locale.ROOT);
                                if (info.softwareOnly
                                        || lower.startsWith("omx.google.")
                                        || lower.startsWith("c2.android.")
                                        || lower.contains(".sw.")) {
                                    filteredSw.add(info);
                                }
                            }
                            if (!filteredSw.isEmpty()) {
                                return filteredSw;
                            }
                        }
                    }

                    // 3. Default MediaCodecSelector for all working channels (H.264, HEVC, AAC, AC3, etc.)
                    return MediaCodecSelector.DEFAULT.getDecoderInfos(
                            mimeType,
                            requiresSecureDecoder,
                            requiresTunnelingDecoder
                    );
                }
            });
        }

        boolean isFfmpegAudioVerifiedForMp2() {
            return ffmpegAudioVerifiedForMp2.get();
        }

        boolean isFfmpegAudioVerifiedForMp1() {
            return ffmpegAudioVerifiedForMp1.get();
        }

        boolean isFfmpegVideoVerifiedForHevc() {
            return ffmpegVideoVerifiedForHevc.get();
        }

        boolean isFfmpegVideoVerifiedForH264() {
            return ffmpegVideoVerifiedForH264.get();
        }

        boolean isAudioSinkVerifiedForPcm() {
            return audioSinkVerifiedForPcm.get();
        }

        private static boolean rendererSupportsMime(Renderer r, String mimeType) {
            if (r == null || mimeType == null) return false;
            try {
                if (!FfmpegLibrary.isAvailable() || !FfmpegLibrary.supportsFormat(mimeType)) {
                    return false;
                }
                Format.Builder fb = new Format.Builder().setSampleMimeType(mimeType);
                if (MimeTypes.isAudio(mimeType)) {
                    fb.setChannelCount(2).setSampleRate(48000);
                } else if (MimeTypes.isVideo(mimeType)) {
                    fb.setWidth(1920).setHeight(1080);
                }
                int support = r.getCapabilities().supportsFormat(fb.build());
                return RendererCapabilities.getFormatSupport(support) == C.FORMAT_HANDLED;
            } catch (Exception ignored) {
                return false;
            }
        }

        @Override
        protected void buildAudioRenderers(
                Context context,
                int extensionRendererMode,
                MediaCodecSelector mediaCodecSelector,
                boolean enableDecoderFallback,
                AudioSink audioSink,
                Handler eventHandler,
                AudioRendererEventListener eventListener,
                ArrayList<Renderer> out
        ) {
            super.buildAudioRenderers(
                    context,
                    extensionRendererMode,
                    mediaCodecSelector,
                    enableDecoderFallback,
                    audioSink,
                    eventHandler,
                    eventListener,
                    out
            );

            boolean pcmSinkOk = false;
            try {
                pcmSinkOk = audioSink != null
                        && audioSink.supportsFormat(Util.getPcmFormat(C.ENCODING_PCM_16BIT, 2, 48000));
            } catch (Exception ignored) {
            }
            audioSinkVerifiedForPcm.set(pcmSinkOk);

            boolean mp2Verified = false;
            boolean mp1Verified = false;
            if (out != null && pcmSinkOk) {
                for (int i = 0; i < out.size(); i++) {
                    Renderer r = out.get(i);
                    if (r == null) continue;
                    String rName = (r.getName() + " " + r.getClass().getName()).toLowerCase(Locale.ROOT);
                    if (rName.contains("ffmpeg")) {
                        if (rendererSupportsMime(r, MimeTypes.AUDIO_MPEG_L2)) {
                            mp2Verified = true;
                        }
                        if (rendererSupportsMime(r, MimeTypes.AUDIO_MPEG_L1)) {
                            mp1Verified = true;
                        }
                    }
                }
            }
            ffmpegAudioVerifiedForMp2.set(mp2Verified);
            ffmpegAudioVerifiedForMp1.set(mp1Verified);
            Log.d(DIAG_TAG, "[MP2_RENDERER_CHECK] pcmSink=" + pcmSinkOk
                    + " ffmpegAudioMp2=" + mp2Verified
                    + " mp1=" + mp1Verified + " audioStage=" + audioStage);
        }

        @Override
        protected void buildVideoRenderers(
                Context context,
                int extensionRendererMode,
                MediaCodecSelector mediaCodecSelector,
                boolean enableDecoderFallback,
                Handler eventHandler,
                VideoRendererEventListener eventListener,
                long allowedVideoJoiningTimeMs,
                ArrayList<Renderer> out
        ) {
            super.buildVideoRenderers(
                    context,
                    extensionRendererMode,
                    mediaCodecSelector,
                    enableDecoderFallback,
                    eventHandler,
                    eventListener,
                    allowedVideoJoiningTimeMs,
                    out
            );

            boolean hevcFfmpegVerified = false;
            boolean h264FfmpegVerified = false;
            if (out != null) {
                for (int i = 0; i < out.size(); i++) {
                    Renderer r = out.get(i);
                    if (r == null) continue;
                    String rName = (r.getName() + " " + r.getClass().getName()).toLowerCase(Locale.ROOT);
                    if (rName.contains("ffmpeg")) {
                        if (!hevcFfmpegVerified && rendererSupportsMime(r, MimeTypes.VIDEO_H265)) {
                            hevcFfmpegVerified = true;
                        }
                        if (!h264FfmpegVerified && rendererSupportsMime(r, MimeTypes.VIDEO_H264)) {
                            h264FfmpegVerified = true;
                        }
                    }
                }
            }
            ffmpegVideoVerifiedForHevc.set(hevcFfmpegVerified);
            ffmpegVideoVerifiedForH264.set(h264FfmpegVerified);

            for (int i = 0; i < out.size(); i++) {
                Renderer r = out.get(i);
                if (r != null && r.getClass() == MediaCodecVideoRenderer.class) {
                    out.set(
                            i,
                            new CompatMediaCodecVideoRenderer(
                                    context,
                                    getCodecAdapterFactory(),
                                    mediaCodecSelector,
                                    allowedVideoJoiningTimeMs,
                                    enableDecoderFallback,
                                    eventHandler,
                                    eventListener,
                                    MAX_DROPPED_VIDEO_FRAME_COUNT_TO_NOTIFY,
                                    videoStage,
                                    sessionPreferFfmpegAvc,
                                    sessionPreferFfmpegHevc,
                                    ffmpegVideoVerifiedForHevc,
                                    ffmpegVideoVerifiedForH264
                            )
                    );
                    break;
                }
            }
        }

        @Nullable
        @Override
        @SuppressWarnings("deprecation")
        protected AudioSink buildAudioSink(
                Context context,
                boolean enableFloatOutput,
                boolean enableAudioTrackPlaybackParams
        ) {
            boolean safeFloat = enableFloatOutput && Build.VERSION.SDK_INT >= 26 && !forcePcmAudioSink;
            boolean safePlaybackParams = enableAudioTrackPlaybackParams && Build.VERSION.SDK_INT >= 26;
            if (!forcePcmAudioSink && Build.VERSION.SDK_INT > 25) {
                return super.buildAudioSink(context, safeFloat, safePlaybackParams);
            }
            return new DefaultAudioSink.Builder(context)
                    .setEnableFloatOutput(false)
                    .setEnableAudioTrackPlaybackParams(safePlaybackParams)
                    .setAudioCapabilities(AudioCapabilities.DEFAULT_AUDIO_CAPABILITIES)
                    .build();
        }
    }

    private static final class CompatMediaCodecVideoRenderer extends MediaCodecVideoRenderer {

        private final int videoStage;
        private final boolean sessionPreferFfmpegAvc;
        private final boolean sessionPreferFfmpegHevc;
        private final AtomicBoolean ffmpegVideoVerifiedForHevc;
        private final AtomicBoolean ffmpegVideoVerifiedForH264;

        CompatMediaCodecVideoRenderer(
                Context context,
                MediaCodecAdapter.Factory codecAdapterFactory,
                MediaCodecSelector mediaCodecSelector,
                long allowedJoiningTimeMs,
                boolean enableDecoderFallback,
                @Nullable Handler eventHandler,
                @Nullable VideoRendererEventListener eventListener,
                int maxDroppedFramesToNotify,
                int videoStage,
                boolean sessionPreferFfmpegAvc,
                boolean sessionPreferFfmpegHevc,
                AtomicBoolean ffmpegVideoVerifiedForHevc,
                AtomicBoolean ffmpegVideoVerifiedForH264
        ) {
            super(
                    context,
                    codecAdapterFactory,
                    mediaCodecSelector,
                    allowedJoiningTimeMs,
                    enableDecoderFallback,
                    eventHandler,
                    eventListener,
                    maxDroppedFramesToNotify
            );
            this.videoStage = videoStage;
            this.sessionPreferFfmpegAvc = sessionPreferFfmpegAvc;
            this.sessionPreferFfmpegHevc = sessionPreferFfmpegHevc;
            this.ffmpegVideoVerifiedForHevc = ffmpegVideoVerifiedForHevc;
            this.ffmpegVideoVerifiedForH264 = ffmpegVideoVerifiedForH264;
        }

        @Override
        protected List<MediaCodecInfo> getDecoderInfos(
                MediaCodecSelector mediaCodecSelector,
                Format format,
                boolean requiresSecureDecoder
        ) throws MediaCodecUtil.DecoderQueryException {
            List<MediaCodecInfo> baseInfos = super.getDecoderInfos(
                    mediaCodecSelector,
                    format,
                    requiresSecureDecoder
            );

            if (format == null) {
                return baseInfos != null ? baseInfos : Collections.emptyList();
            }

            // Route HEVC BEFORE checking baseInfos.isEmpty() so verified FFmpeg/fallback handling still runs
            if (MimeTypes.VIDEO_H265.equalsIgnoreCase(format.sampleMimeType)) {
                return getHevcDecoderInfos(format, requiresSecureDecoder, baseInfos);
            }

            if (MimeTypes.VIDEO_H264.equalsIgnoreCase(format.sampleMimeType)
                    && sessionPreferFfmpegAvc
                    && !requiresSecureDecoder
                    && isH264FfmpegReady()) {
                Log.d(DIAG_TAG, "[H264_SESSION_MTK_FFMPEG] yielding H.264 to verified FfmpegVideoRenderer");
                return Collections.emptyList();
            }

            if (baseInfos == null || baseInfos.isEmpty()) {
                return baseInfos != null ? baseInfos : Collections.emptyList();
            }

            if (!MimeTypes.VIDEO_H264.equalsIgnoreCase(format.sampleMimeType)) {
                return baseInfos;
            }

            // Fast path for normal 8-bit H.264 channels: zero extra Binder/MediaCodecList calls
            // when a non-software decoder is already primary and format is standard 8-bit AVC.
            if (videoStage == AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST
                    && !AchourStreamUtils.isTenBitVideoFormat(format)) {
                String primaryName = baseInfos.get(0).name != null
                        ? baseInfos.get(0).name.toLowerCase(Locale.ROOT)
                        : "";
                if (!baseInfos.get(0).softwareOnly
                        && !primaryName.startsWith("omx.google.")
                        && !primaryName.startsWith("c2.android.")) {
                    return baseInfos;
                }
            }

            List<MediaCodecInfo> compatibleHw = new ArrayList<>();
            List<MediaCodecInfo> compatibleSw = new ArrayList<>();
            List<MediaCodecInfo> incompatible = new ArrayList<>();

            for (MediaCodecInfo info : baseInfos) {
                AchourStreamUtils.VideoCodecInspection insp =
                        AchourStreamUtils.inspectVideoDecoder(info, format);
                boolean compat = videoStage == AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST
                        ? (insp.profileSupported && insp.colorFormatSupported)
                        : (insp.profileSupported && insp.colorFormatSupported
                        && (insp.sizeAndRateSupported || format.frameRate <= 0f || format.frameRate > 60f));
                if (compat) {
                    if (insp.hardwareAccelerated && !insp.softwareOnly) {
                        compatibleHw.add(info);
                    } else {
                        compatibleSw.add(info);
                    }
                } else {
                    incompatible.add(info);
                }
            }

            // Default stage for working H.264 channels: keep baseInfos completely untouched when
            // at least one hardware H.264 decoder is compatible. Only fall back if NO HW decoder
            // supports this H.264 stream (e.g. High10 / High4:2:2 / unsupported profile).
            if (videoStage == AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST) {
                if (!compatibleHw.isEmpty()) {
                    return baseInfos;
                }
                if (!compatibleSw.isEmpty()) {
                    Log.w(DIAG_TAG, "[H264_COMPAT_FALLBACK] No compatible HW AVC decoder for "
                            + AchourStreamUtils.formatVideoDetails(format)
                            + " -> using SW MediaCodec=" + compatibleSw.get(0).name);
                    List<MediaCodecInfo> ordered = new ArrayList<>(baseInfos.size());
                    ordered.addAll(compatibleSw);
                    ordered.addAll(incompatible);
                    return ordered;
                }
                if (!requiresSecureDecoder
                        && FfmpegLibrary.isAvailable()
                        && FfmpegLibrary.supportsFormat(MimeTypes.VIDEO_H264)) {
                    Log.w(DIAG_TAG, "[H264_COMPAT_FALLBACK] No compatible MediaCodec for "
                            + AchourStreamUtils.formatVideoDetails(format)
                            + " -> yielding to NextLib FfmpegVideoRenderer");
                    return Collections.emptyList();
                }
                return baseInfos;
            }

            // Per-channel H.264 fallback stage (only after HW failure/freeze on this specific channel)
            if (videoStage == AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER
                    && !requiresSecureDecoder
                    && isH264FfmpegReady()) {
                Log.d(DIAG_TAG, "[H264_STAGE2_FFMPEG] yielding H.264 to verified FfmpegVideoRenderer");
                return Collections.emptyList();
            }
            if (compatibleSw.isEmpty()
                    && !requiresSecureDecoder
                    && FfmpegLibrary.isAvailable()
                    && FfmpegLibrary.supportsFormat(MimeTypes.VIDEO_H264)) {
                return Collections.emptyList();
            }
            List<MediaCodecInfo> ordered = new ArrayList<>(baseInfos.size());
            if (AchourStreamUtils.isLegacyFireTvOrApi25() && !compatibleHw.isEmpty()) {
                ordered.addAll(compatibleHw);
                ordered.addAll(compatibleSw);
            } else {
                ordered.addAll(compatibleSw);
                ordered.addAll(compatibleHw);
            }
            ordered.addAll(incompatible);
            return ordered;
        }

        private boolean isH264FfmpegReady() {
            return ffmpegVideoVerifiedForH264.get()
                    && FfmpegLibrary.isAvailable()
                    && FfmpegLibrary.supportsFormat(MimeTypes.VIDEO_H264);
        }

        private boolean isHevcFfmpegReady() {
            return ffmpegVideoVerifiedForHevc.get()
                    && FfmpegLibrary.isAvailable()
                    && FfmpegLibrary.supportsFormat(MimeTypes.VIDEO_H265);
        }

        private List<MediaCodecInfo> getHevcDecoderInfos(
                Format format,
                boolean requiresSecureDecoder,
                @Nullable List<MediaCodecInfo> initialInfos
        ) {
            if (sessionPreferFfmpegHevc && !requiresSecureDecoder && isHevcFfmpegReady()) {
                Log.d(DIAG_TAG, "[HEVC_SESSION_MTK_FFMPEG] yielding HEVC to verified FfmpegVideoRenderer");
                return Collections.emptyList();
            }
            List<MediaCodecInfo> candidates = initialInfos;
            if (candidates == null || candidates.isEmpty()) {
                try {
                    candidates = MediaCodecUtil.getDecoderInfos(
                            MimeTypes.VIDEO_H265,
                            requiresSecureDecoder,
                            false
                    );
                } catch (Exception ignored) {
                    candidates = Collections.emptyList();
                }
            }

            if (candidates == null || candidates.isEmpty()) {
                if (!requiresSecureDecoder && isHevcFfmpegReady()) {
                    Log.d(DIAG_TAG, "[HEVC_NO_MEDIACODEC] yielding HEVC to verified FfmpegVideoRenderer");
                } else {
                    Log.w(DIAG_TAG, "[HEVC_NO_DECODER] no MediaCodec and no verified FFmpeg HEVC for "
                            + AchourStreamUtils.formatVideoDetails(format));
                }
                return Collections.emptyList();
            }

            List<MediaCodecInfo> compatibleHwBest = new ArrayList<>();
            List<MediaCodecInfo> compatibleHwFallback = new ArrayList<>();
            List<MediaCodecInfo> compatibleSwBest = new ArrayList<>();
            List<MediaCodecInfo> compatibleSwFallback = new ArrayList<>();

            for (MediaCodecInfo info : candidates) {
                if (info == null) continue;
                AchourStreamUtils.VideoCodecInspection insp =
                        AchourStreamUtils.inspectVideoDecoder(info, format);
                boolean coreCompat = insp.profileSupported && insp.colorFormatSupported;
                if (!coreCompat) {
                    continue;
                }
                if (insp.hardwareAccelerated && !insp.softwareOnly) {
                    if (insp.sizeAndRateSupported) {
                        compatibleHwBest.add(info);
                    } else {
                        compatibleHwFallback.add(info);
                    }
                } else {
                    if (insp.sizeAndRateSupported) {
                        compatibleSwBest.add(info);
                    } else {
                        compatibleSwFallback.add(info);
                    }
                }
            }

            List<MediaCodecInfo> compatibleHw = new ArrayList<>(compatibleHwBest.size() + compatibleHwFallback.size());
            compatibleHw.addAll(compatibleHwBest);
            compatibleHw.addAll(compatibleHwFallback);

            List<MediaCodecInfo> compatibleSw = new ArrayList<>(compatibleSwBest.size() + compatibleSwFallback.size());
            compatibleSw.addAll(compatibleSwBest);
            compatibleSw.addAll(compatibleSwFallback);

            if (videoStage == AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
                if (!requiresSecureDecoder && isHevcFfmpegReady()) {
                    Log.d(DIAG_TAG, "[HEVC_STAGE2_FFMPEG] yielding HEVC to verified FfmpegVideoRenderer");
                    return Collections.emptyList();
                }
                if (!compatibleSw.isEmpty()) {
                    return compatibleSw;
                }
                if (!compatibleHw.isEmpty()) {
                    return compatibleHw;
                }
                return Collections.emptyList();
            }

            if (videoStage == AchourRenderersFactory.VIDEO_STAGE_SOFTWARE_MEDIACODEC) {
                if (!compatibleSw.isEmpty()) {
                    Log.d(DIAG_TAG, "[HEVC_STAGE1_SW] forcing SW HEVC=" + compatibleSw.get(0).name);
                    return compatibleSw;
                }
                if (!requiresSecureDecoder && isHevcFfmpegReady()) {
                    Log.d(DIAG_TAG, "[HEVC_STAGE1_NO_SW] yielding HEVC to verified FfmpegVideoRenderer");
                    return Collections.emptyList();
                }
                if (!compatibleHw.isEmpty()) {
                    return compatibleHw;
                }
                return Collections.emptyList();
            }

            // VIDEO_STAGE_HARDWARE_FIRST (stage 0): full compatibility inspection, never skip uninspected HW
            if (!compatibleHw.isEmpty()) {
                List<MediaCodecInfo> ordered = new ArrayList<>(compatibleHw.size() + compatibleSw.size());
                ordered.addAll(compatibleHw);
                ordered.addAll(compatibleSw);
                return ordered;
            }
            if (!compatibleSw.isEmpty()) {
                Log.w(DIAG_TAG, "[HEVC_COMPAT_FALLBACK] No compatible HW HEVC decoder -> SW="
                        + compatibleSw.get(0).name);
                return compatibleSw;
            }
            if (!requiresSecureDecoder && isHevcFfmpegReady()) {
                Log.w(DIAG_TAG, "[HEVC_COMPAT_FALLBACK] No compatible HEVC MediaCodec -> verified FfmpegVideoRenderer");
                return Collections.emptyList();
            }
            Log.w(DIAG_TAG, "[HEVC_UNSUPPORTED] Rejecting incompatible HEVC decoders for "
                    + AchourStreamUtils.formatVideoDetails(format));
            return Collections.emptyList();
        }

        @Override
        protected DecoderReuseEvaluation canReuseCodec(
                MediaCodecInfo codecInfo,
                Format oldFormat,
                Format newFormat
        ) {
            DecoderReuseEvaluation eval = super.canReuseCodec(codecInfo, oldFormat, newFormat);
            if (!AchourStreamUtils.isLegacyFireTvOrApi25() || codecInfo == null || newFormat == null) {
                return eval;
            }
            boolean isAvcOrHevc = MimeTypes.VIDEO_H264.equalsIgnoreCase(newFormat.sampleMimeType)
                    || MimeTypes.VIDEO_H265.equalsIgnoreCase(newFormat.sampleMimeType);
            if (!isAvcOrHevc) {
                return eval;
            }
            String lowerName = codecInfo.name != null ? codecInfo.name.toLowerCase(Locale.ROOT) : "";
            boolean isMtkCodec = lowerName.startsWith("omx.mtk.");
            boolean resChanged = oldFormat != null
                    && (oldFormat.width != newFormat.width || oldFormat.height != newFormat.height);
            boolean colorChanged = oldFormat != null
                    && !colorInfoEquals(oldFormat.colorInfo, newFormat.colorInfo);
            boolean profileChanged = oldFormat != null
                    && (!Objects.equals(oldFormat.sampleMimeType, newFormat.sampleMimeType)
                    || !Objects.equals(oldFormat.codecs, newFormat.codecs));

            if (eval.result != DecoderReuseEvaluation.REUSE_RESULT_NO
                    && (resChanged || colorChanged || profileChanged
                    || (isMtkCodec && eval.result != DecoderReuseEvaluation.REUSE_RESULT_YES_WITHOUT_RECONFIGURATION))) {
                return new DecoderReuseEvaluation(
                        codecInfo.name,
                        oldFormat,
                        newFormat,
                        DecoderReuseEvaluation.REUSE_RESULT_NO,
                        DecoderReuseEvaluation.DISCARD_REASON_WORKAROUND
                );
            }
            return eval;
        }

        private static boolean colorInfoEquals(@Nullable ColorInfo a, @Nullable ColorInfo b) {
            if (a == b) return true;
            if (a == null || b == null) return false;
            return a.colorSpace == b.colorSpace
                    && a.colorRange == b.colorRange
                    && a.colorTransfer == b.colorTransfer
                    && a.lumaBitdepth == b.lumaBitdepth
                    && a.chromaBitdepth == b.chromaBitdepth;
        }
    }

    /**
     * Wraps DefaultHlsPlaylistParserFactory to perform fast, bounded parallel pre-probing
     * of HLS multivariant sub-playlists and tiny segment byte ranges before Media3 starts
     * decoding. Dead variants (404/410, empty/HTML playlists, or dead/invalid segments)
     * are excluded immediately on the very first attempt so Media3 never wastes 60s waiting
     * or cycles sequentially through broken variants.
     */
    private static final class VariantFilteringHlsPlaylistParserFactory
            implements HlsPlaylistParserFactory {

        interface ProbeBridge {
            boolean isProbeEnabled();
            int getGeneration();
            String getPreferredVariantUrl();
            OkHttpClient getOkHttpClient();
            String getUserAgent();
            Map<String, String> getHeaders();
            void onVariantsResolved(int generation, List<HlsVariantInfo> variants);
            void onDeadVariant(String variantUrl, long ttlMs, String reason);
            void onProbeSummary(String summary);
            void onVariantSelectionComplete(
                    int generation,
                    boolean usedCache,
                    int total,
                    int kept,
                    int aliveCount,
                    int deadCount,
                    long probeElapsedMs
            );
        }

        private static final int PROBE_ALIVE = 1;
        private static final int PROBE_DEAD_HARD = -1;     // 404/410/invalid playlist/dead segment
        private static final int PROBE_DEAD_TEMP = -2;     // timeout/5xx/network error
        private static final int PROBE_RATE_LIMITED = -3;  // 429/503 — stop probing new variants
        private static final int PROBE_UNKNOWN = 0;

        private static final class VariantProbeResult {
            final int index;
            final String url;
            final int status;
            final String reason;

            VariantProbeResult(int index, String url, int status, String reason) {
                this.index = index;
                this.url = url;
                this.status = status;
                this.reason = reason;
            }
        }

        private final Set<String> excludedUrls;
        private final AtomicInteger lastMasterVariantCount;
        private final ProbeBridge bridge;
        private final HlsPlaylistParserFactory delegate = new DefaultHlsPlaylistParserFactory();

        VariantFilteringHlsPlaylistParserFactory(
                Set<String> excludedUrls,
                AtomicInteger lastMasterVariantCount,
                ProbeBridge bridge
        ) {
            this.excludedUrls = excludedUrls;
            this.lastMasterVariantCount = lastMasterVariantCount;
            this.bridge = bridge;
        }

        @Override
        public ParsingLoadable.Parser<HlsPlaylist> createPlaylistParser() {
            return wrap(delegate.createPlaylistParser());
        }

        @Override
        public ParsingLoadable.Parser<HlsPlaylist> createPlaylistParser(
                HlsMultivariantPlaylist multivariantPlaylist,
                @Nullable HlsMediaPlaylist previousMediaPlaylist
        ) {
            return wrap(delegate.createPlaylistParser(multivariantPlaylist, previousMediaPlaylist));
        }

        private ParsingLoadable.Parser<HlsPlaylist> wrap(ParsingLoadable.Parser<HlsPlaylist> base) {
            return (uri, inputStream) -> {
                HlsPlaylist parsed = base.parse(uri, inputStream);
                if (!(parsed instanceof HlsMultivariantPlaylist)) {
                    return parsed;
                }
                HlsMultivariantPlaylist mv = (HlsMultivariantPlaylist) parsed;
                final int totalVariants = mv.variants.size();
                lastMasterVariantCount.set(totalVariants);

                if (totalVariants <= 1 || !mv.videos.isEmpty()) {
                    if (totalVariants == 1) {
                        HlsMultivariantPlaylist.Variant v = mv.variants.get(0);
                        List<HlsVariantInfo> single = new ArrayList<>(1);
                        single.add(toVariantInfo(v));
                        bridge.onVariantsResolved(bridge.getGeneration(), single);
                    }
                    return mv;
                }

                // Collect normalized URLs & apply existing session exclusions + TTL dead-variant cache
                final String[] variantUrls = new String[totalVariants];
                final List<Integer> candidateIndices = new ArrayList<>(totalVariants);
                final Set<String> preExcluded = new HashSet<>();
                synchronized (excludedUrls) {
                    for (String u : excludedUrls) {
                        preExcluded.add(normalizeVariantUrl(u));
                    }
                }
                final String preferredUrl = normalizeVariantUrl(bridge.getPreferredVariantUrl());
                for (int i = 0; i < totalVariants; i++) {
                    HlsMultivariantPlaylist.Variant v = mv.variants.get(i);
                    String vUrl = (v != null && v.url != null) ? normalizeVariantUrl(v.url.toString()) : "";
                    variantUrls[i] = vUrl;
                    if (!vUrl.isEmpty() && (preExcluded.contains(vUrl) || isDeadHlsVariant(vUrl))) {
                        continue;
                    }
                    candidateIndices.add(i);
                }

                // If every variant was previously marked dead, clear stale cache entries and retry all
                if (candidateIndices.isEmpty()) {
                    List<String> allUrls = new ArrayList<>(totalVariants);
                    Collections.addAll(allUrls, variantUrls);
                    clearDeadHlsVariants(allUrls);
                    synchronized (excludedUrls) {
                        excludedUrls.clear();
                    }
                    for (int i = 0; i < totalVariants; i++) {
                        candidateIndices.add(i);
                    }
                }

                // Prioritize remembered last-working variant first for instant reopen
                if (!preferredUrl.isEmpty() && candidateIndices.size() > 1) {
                    int prefPos = -1;
                    for (int i = 0; i < candidateIndices.size(); i++) {
                        if (preferredUrl.equals(variantUrls[candidateIndices.get(i)])) {
                            prefPos = i;
                            break;
                        }
                    }
                    if (prefPos > 0) {
                        Integer moved = candidateIndices.remove(prefPos);
                        candidateIndices.add(0, moved);
                    }
                }

                final int gen = bridge.getGeneration();
                final String masterKey = uri != null ? normalizeVariantUrl(uri.toString()) : "";
                final CachedMasterVariants cachedMaster = !masterKey.isEmpty() ? getCachedMasterVariants(masterKey) : null;
                boolean usedCachedMaster = false;
                int probeAliveCount = 0;
                int probeDeadCount = 0;
                long probeElapsedMs = -1L;
                final int[] statuses = new int[totalVariants];

                if (cachedMaster != null && !cachedMaster.aliveUrls.isEmpty()) {
                    Set<String> aliveSet = new HashSet<>(cachedMaster.aliveUrls);
                    int matchedAlive = 0;
                    for (int idx : candidateIndices) {
                        if (aliveSet.contains(variantUrls[idx]) && !isDeadHlsVariant(variantUrls[idx])) {
                            statuses[idx] = PROBE_ALIVE;
                            matchedAlive++;
                        } else {
                            statuses[idx] = PROBE_DEAD_TEMP;
                        }
                    }
                    if (matchedAlive > 0) {
                        usedCachedMaster = true;
                        probeAliveCount = matchedAlive;
                        probeDeadCount = Math.max(0, totalVariants - matchedAlive);
                        probeElapsedMs = 0L;
                    }
                }

                // Prioritize global preferred quality (e.g., 360p) first so it's validated immediately!
                if (!usedCachedMaster && "manual".equals(globalQualityMode) && candidateIndices.size() > 1) {
                    int targetH = globalQualityHeight;
                    int bestPrefPos = -1;
                    int bestHeightDiff = Integer.MAX_VALUE;
                    for (int i = 0; i < candidateIndices.size(); i++) {
                        HlsMultivariantPlaylist.Variant v = mv.variants.get(candidateIndices.get(i));
                        if (v != null && v.format != null && v.format.height > 0 && targetH > 0) {
                            int diff = Math.abs(v.format.height - targetH);
                            if (diff < bestHeightDiff) {
                                bestHeightDiff = diff;
                                bestPrefPos = i;
                            }
                        }
                    }
                    if (bestPrefPos > 0) {
                        Integer moved = candidateIndices.remove(bestPrefPos);
                        candidateIndices.add(0, moved);
                    }
                }

                final OkHttpClient baseClient = bridge.getOkHttpClient();
                final boolean doParallelProbe = !usedCachedMaster
                        && bridge.isProbeEnabled()
                        && baseClient != null
                        && candidateIndices.size() > 1;

                if (doParallelProbe) {
                    long[] probeStats = new long[3];
                    runParallelVariantProbe(
                            gen,
                            baseClient,
                            bridge.getUserAgent(),
                            bridge.getHeaders(),
                            variantUrls,
                            candidateIndices,
                            statuses,
                            probeStats
                    );
                    probeAliveCount = (int) probeStats[0];
                    probeDeadCount = (int) probeStats[1];
                    probeElapsedMs = probeStats[2];
                } else if (!usedCachedMaster) {
                    for (int idx : candidateIndices) {
                        statuses[idx] = PROBE_UNKNOWN;
                    }
                }

                List<Integer> aliveIndices = new ArrayList<>(candidateIndices.size());
                List<Integer> nonDeadIndices = new ArrayList<>(candidateIndices.size());
                for (int idx : candidateIndices) {
                    if (statuses[idx] == PROBE_ALIVE) {
                        aliveIndices.add(idx);
                        nonDeadIndices.add(idx);
                    } else if (statuses[idx] == PROBE_UNKNOWN) {
                        nonDeadIndices.add(idx);
                    }
                }

                List<Integer> keptVariantIndices;
                if (!aliveIndices.isEmpty()) {
                    Collections.sort(aliveIndices);
                    keptVariantIndices = aliveIndices;
                    if (!masterKey.isEmpty()) {
                        List<String> aliveUrlList = new ArrayList<>(aliveIndices.size());
                        for (int idx : aliveIndices) {
                            aliveUrlList.add(variantUrls[idx]);
                        }
                        saveCachedMasterVariants(masterKey, aliveUrlList);
                    }
                } else if (!nonDeadIndices.isEmpty()) {
                    Collections.sort(nonDeadIndices);
                    keptVariantIndices = nonDeadIndices;
                } else {
                    bridge.onVariantsResolved(gen, Collections.emptyList());
                    return mv;
                }

                List<HlsVariantInfo> resolvedInfos = new ArrayList<>(keptVariantIndices.size());
                for (int idx : keptVariantIndices) {
                    resolvedInfos.add(toVariantInfo(mv.variants.get(idx)));
                }
                bridge.onVariantsResolved(gen, resolvedInfos);

                bridge.onVariantSelectionComplete(
                        gen,
                        usedCachedMaster,
                        totalVariants,
                        keptVariantIndices.size(),
                        probeAliveCount,
                        probeDeadCount,
                        probeElapsedMs
                );

                if (keptVariantIndices.size() == totalVariants) {
                    return mv;
                }

                List<StreamKey> streamKeys = new ArrayList<>(
                        keptVariantIndices.size() + mv.audios.size() + mv.subtitles.size()
                );
                for (int idx : keptVariantIndices) {
                    streamKeys.add(new StreamKey(HlsMultivariantPlaylist.GROUP_INDEX_VARIANT, idx));
                }
                for (int i = 0; i < mv.audios.size(); i++) {
                    streamKeys.add(new StreamKey(HlsMultivariantPlaylist.GROUP_INDEX_AUDIO, i));
                }
                for (int i = 0; i < mv.subtitles.size(); i++) {
                    streamKeys.add(new StreamKey(HlsMultivariantPlaylist.GROUP_INDEX_SUBTITLE, i));
                }
                return mv.copy(streamKeys);
            };
        }

        private HlsVariantInfo toVariantInfo(HlsMultivariantPlaylist.Variant v) {
            String vUrl = (v != null && v.url != null) ? normalizeVariantUrl(v.url.toString()) : "";
            int w = (v != null && v.format != null) ? Math.max(0, v.format.width) : 0;
            int h = (v != null && v.format != null) ? Math.max(0, v.format.height) : 0;
            int br = 0;
            String codecs = "";
            if (v != null && v.format != null) {
                br = v.format.peakBitrate > 0 ? v.format.peakBitrate : Math.max(0, v.format.bitrate);
                codecs = v.format.codecs != null ? v.format.codecs : "";
            }
            return new HlsVariantInfo(vUrl, w, h, br, codecs);
        }

        private void runParallelVariantProbe(
                int gen,
                OkHttpClient baseClient,
                String userAgent,
                Map<String, String> headers,
                String[] variantUrls,
                List<Integer> candidateIndices,
                int[] statuses,
                long[] outStats
        ) {
            final long startMs = System.currentTimeMillis();
            final long hardDeadlineMs = startMs + VARIANT_PROBE_MAX_BUDGET_MS;
            final AtomicBoolean cancelled = new AtomicBoolean(false);
            final AtomicBoolean rateLimited = new AtomicBoolean(false);
            final List<Call> inFlightCalls = Collections.synchronizedList(new ArrayList<>());

            final OkHttpClient probeClient = baseClient.newBuilder()
                    .connectTimeout(VARIANT_PROBE_PLAYLIST_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .readTimeout(VARIANT_PROBE_PLAYLIST_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .callTimeout(VARIANT_PROBE_PLAYLIST_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .followRedirects(true)
                    .followSslRedirects(true)
                    .build();

            final OkHttpClient segClient = baseClient.newBuilder()
                    .connectTimeout(VARIANT_PROBE_SEGMENT_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .readTimeout(VARIANT_PROBE_SEGMENT_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .callTimeout(VARIANT_PROBE_SEGMENT_TIMEOUT_MS, TimeUnit.MILLISECONDS)
                    .followRedirects(true)
                    .followSslRedirects(true)
                    .build();

            CompletionService<VariantProbeResult> ecs = new ExecutorCompletionService<>(hlsVariantProbeExecutor);
            List<Future<VariantProbeResult>> futures = new ArrayList<>(candidateIndices.size());

            for (int idx : candidateIndices) {
                final String vUrl = variantUrls[idx];
                futures.add(ecs.submit(() -> probeSingleVariant(
                        gen,
                        idx,
                        vUrl,
                        probeClient,
                        segClient,
                        userAgent,
                        headers,
                        cancelled,
                        rateLimited,
                        inFlightCalls
                )));
            }

            int completed = 0;
            int aliveCount = 0;
            int deadCount = 0;
            long firstValidAtMs = 0L;

            try {
                while (completed < futures.size()) {
                    if (bridge.getGeneration() != gen) {
                        cancelled.set(true);
                        break;
                    }
                    long now = System.currentTimeMillis();
                    if (now >= hardDeadlineMs) {
                        break;
                    }
                    if (firstValidAtMs > 0L && (now - firstValidAtMs) >= VARIANT_PROBE_POST_VALID_GRACE_MS) {
                        break;
                    }
                    long waitMs = hardDeadlineMs - now;
                    if (firstValidAtMs > 0L) {
                        waitMs = Math.min(waitMs, Math.max(20L, VARIANT_PROBE_POST_VALID_GRACE_MS - (now - firstValidAtMs)));
                    } else {
                        waitMs = Math.min(waitMs, 300L);
                    }
                    Future<VariantProbeResult> f = ecs.poll(waitMs, TimeUnit.MILLISECONDS);
                    if (f == null) {
                        continue;
                    }
                    completed++;
                    VariantProbeResult res = f.get();
                    if (res == null) continue;
                    statuses[res.index] = res.status;
                    if (res.status == PROBE_ALIVE) {
                        aliveCount++;
                        if (firstValidAtMs == 0L) {
                            firstValidAtMs = System.currentTimeMillis();
                        }
                    } else if (res.status == PROBE_DEAD_HARD) {
                        deadCount++;
                        bridge.onDeadVariant(res.url, DEAD_VARIANT_HTTP_404_TTL_MS, res.reason);
                        excludedUrls.add(res.url);
                    } else if (res.status == PROBE_DEAD_TEMP) {
                        deadCount++;
                        bridge.onDeadVariant(res.url, DEAD_VARIANT_TEMP_TTL_MS, res.reason);
                    } else if (res.status == PROBE_RATE_LIMITED) {
                        rateLimited.set(true);
                        break;
                    }
                }
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
            } catch (Exception ignored) {
            } finally {
                cancelled.set(true);
                for (Future<VariantProbeResult> f : futures) {
                    f.cancel(true);
                }
                synchronized (inFlightCalls) {
                    for (Call c : inFlightCalls) {
                        try {
                            c.cancel();
                        } catch (Exception ignored) {
                        }
                    }
                    inFlightCalls.clear();
                }
            }

            long elapsedMs = System.currentTimeMillis() - startMs;
            if (outStats != null && outStats.length >= 3) {
                outStats[0] = aliveCount;
                outStats[1] = deadCount;
                outStats[2] = elapsedMs;
            }
            bridge.onProbeSummary(
                    "total=" + variantUrls.length
                            + " probed=" + candidateIndices.size()
                            + " completed=" + completed
                            + " alive=" + aliveCount
                            + " dead=" + deadCount
                            + " rateLimited=" + rateLimited.get()
                            + " elapsedMs=" + elapsedMs
            );
        }

        private VariantProbeResult probeSingleVariant(
                int gen,
                int index,
                String variantUrl,
                OkHttpClient playlistClient,
                OkHttpClient segmentClient,
                String userAgent,
                Map<String, String> headers,
                AtomicBoolean cancelled,
                AtomicBoolean rateLimited,
                List<Call> inFlightCalls
        ) {
            if (variantUrl.isEmpty()) {
                return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "empty_url");
            }
            if (cancelled.get() || rateLimited.get() || bridge.getGeneration() != gen) {
                return new VariantProbeResult(index, variantUrl, PROBE_UNKNOWN, "cancelled");
            }

            Call playlistCall = null;
            String playlistBody = null;
            String resolvedPlaylistUrl = variantUrl;
            try {
                Request req = buildProbeRequest(variantUrl, userAgent, headers, false);
                playlistCall = playlistClient.newCall(req);
                inFlightCalls.add(playlistCall);
                try (Response resp = playlistCall.execute()) {
                    int code = resp.code();
                    if (code == 429 || code == 503) {
                        rateLimited.set(true);
                        return new VariantProbeResult(index, variantUrl, PROBE_RATE_LIMITED, "http_" + code);
                    }
                    if (code == 404 || code == 410 || code == 401 || code == 403) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "playlist_http_" + code);
                    }
                    if (!resp.isSuccessful()) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_TEMP, "playlist_http_" + code);
                    }
                    resolvedPlaylistUrl = resp.request().url().toString();
                    ResponseBody body = resp.body();
                    if (body == null) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "playlist_empty_body");
                    }
                    playlistBody = readBoundedText(body.byteStream(), 96 * 1024);
                }
            } catch (IOException ioe) {
                if (cancelled.get() || bridge.getGeneration() != gen) {
                    return new VariantProbeResult(index, variantUrl, PROBE_UNKNOWN, "cancelled");
                }
                return new VariantProbeResult(index, variantUrl, PROBE_DEAD_TEMP, "playlist_io");
            } finally {
                if (playlistCall != null) {
                    inFlightCalls.remove(playlistCall);
                }
            }

            if (playlistBody == null || !playlistBody.contains("#EXTM3U")) {
                return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "playlist_not_m3u");
            }

            boolean encrypted = playlistBody.contains("METHOD=AES-128")
                    || playlistBody.contains("METHOD=SAMPLE-AES");
            String segmentTarget = extractLatestSegmentUrl(playlistBody, resolvedPlaylistUrl);
            if (segmentTarget.isEmpty()) {
                return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "playlist_no_segments");
            }

            if (cancelled.get() || rateLimited.get() || bridge.getGeneration() != gen) {
                return new VariantProbeResult(index, variantUrl, PROBE_UNKNOWN, "cancelled");
            }

            // Tiny Range request (first 376 bytes = 2 MPEG-TS packets) — NEVER downloads full segments!
            Call segCall = null;
            try {
                Request segReq = buildProbeRequest(segmentTarget, userAgent, headers, true);
                segCall = segmentClient.newCall(segReq);
                inFlightCalls.add(segCall);
                try (Response resp = segCall.execute()) {
                    int code = resp.code();
                    if (code == 429 || code == 503) {
                        rateLimited.set(true);
                        return new VariantProbeResult(index, variantUrl, PROBE_RATE_LIMITED, "seg_http_" + code);
                    }
                    if (code == 404 || code == 410 || code == 401 || code == 403) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "seg_http_" + code);
                    }
                    if (code == 405 || code == 416) {
                        // Server rejected Range; mark alive only if playlist itself was valid HLS
                        return new VariantProbeResult(index, variantUrl, PROBE_UNKNOWN, "seg_range_" + code);
                    }
                    if (!resp.isSuccessful()) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_TEMP, "seg_http_" + code);
                    }
                    String ct = resp.header("Content-Type", "");
                    String ctLower = ct != null ? ct.toLowerCase(Locale.ROOT) : "";
                    if (ctLower.contains("text/html") || ctLower.contains("application/json")) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "seg_bad_ct");
                    }
                    ResponseBody body = resp.body();
                    if (body == null) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "seg_empty");
                    }
                    byte[] buf = new byte[VARIANT_PROBE_SEGMENT_MAX_BYTES];
                    int totalRead = readUpTo(body.byteStream(), buf, VARIANT_PROBE_SEGMENT_MAX_BYTES);
                    // Cancel immediately so servers ignoring Range never stream multi-MB segments
                    segCall.cancel();
                    if (totalRead <= 0) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "seg_zero_bytes");
                    }
                    if (looksLikeErrorText(buf, totalRead)) {
                        return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "seg_error_body");
                    }
                    if (encrypted || looksLikeValidMediaHeader(buf, totalRead, ctLower)) {
                        return new VariantProbeResult(index, variantUrl, PROBE_ALIVE, "ok");
                    }
                    return new VariantProbeResult(index, variantUrl, PROBE_DEAD_HARD, "seg_invalid_magic");
                }
            } catch (IOException ioe) {
                if (cancelled.get() || bridge.getGeneration() != gen) {
                    return new VariantProbeResult(index, variantUrl, PROBE_UNKNOWN, "cancelled");
                }
                return new VariantProbeResult(index, variantUrl, PROBE_DEAD_TEMP, "seg_io");
            } finally {
                if (segCall != null) {
                    inFlightCalls.remove(segCall);
                }
            }
        }

        private static Request buildProbeRequest(
                String url,
                String userAgent,
                Map<String, String> headers,
                boolean useTinyRange
        ) {
            Request.Builder rb = new Request.Builder().url(url).get();
            if (userAgent != null && !userAgent.isEmpty()) {
                rb.header("User-Agent", userAgent);
            }
            if (headers != null) {
                for (Map.Entry<String, String> e : headers.entrySet()) {
                    if (e.getKey() != null && e.getValue() != null) {
                        rb.header(e.getKey(), e.getValue());
                    }
                }
            }
            if (useTinyRange) {
                rb.header("Range", "bytes=0-" + (VARIANT_PROBE_SEGMENT_MAX_BYTES - 1));
            }
            return rb.build();
        }

        private static String readBoundedText(InputStream in, int maxBytes) throws IOException {
            byte[] buf = new byte[Math.min(maxBytes, 8192)];
            StringBuilder sb = new StringBuilder();
            int total = 0;
            int n;
            while (total < maxBytes && (n = in.read(buf, 0, Math.min(buf.length, maxBytes - total))) != -1) {
                sb.append(new String(buf, 0, n, StandardCharsets.UTF_8));
                total += n;
            }
            return sb.toString();
        }

        private static int readUpTo(InputStream in, byte[] dst, int maxBytes) throws IOException {
            int total = 0;
            while (total < maxBytes) {
                int n = in.read(dst, total, maxBytes - total);
                if (n <= 0) break;
                total += n;
            }
            return total;
        }

        private static String extractLatestSegmentUrl(String playlistText, String basePlaylistUrl) {
            String lastSegment = "";
            String mapUri = "";
            String[] lines = playlistText.split("\\r?\\n");
            for (String raw : lines) {
                if (raw == null) continue;
                String line = raw.trim();
                if (line.isEmpty()) continue;
                if (line.startsWith("#EXT-X-MAP:")) {
                    int idx = line.indexOf("URI=\"");
                    if (idx >= 0) {
                        int start = idx + 5;
                        int end = line.indexOf('"', start);
                        if (end > start) {
                            mapUri = line.substring(start, end);
                        }
                    }
                    continue;
                }
                if (line.startsWith("#")) continue;
                lastSegment = line;
            }
            String chosen = !lastSegment.isEmpty() ? lastSegment : mapUri;
            if (chosen.isEmpty()) return "";
            try {
                okhttp3.HttpUrl base = okhttp3.HttpUrl.parse(basePlaylistUrl);
                if (base != null) {
                    okhttp3.HttpUrl resolved = base.resolve(chosen);
                    if (resolved != null) {
                        return resolved.toString();
                    }
                }
            } catch (Exception ignored) {
            }
            return chosen;
        }

        private static boolean looksLikeErrorText(byte[] buf, int len) {
            if (len < 5) return false;
            String head = new String(buf, 0, Math.min(len, 64), StandardCharsets.ISO_8859_1)
                    .trim()
                    .toLowerCase(Locale.ROOT);
            return head.startsWith("<html")
                    || head.startsWith("<!doc")
                    || head.startsWith("<?xml")
                    || head.startsWith("{\"err")
                    || head.startsWith("error");
        }

        private static boolean looksLikeValidMediaHeader(byte[] buf, int len, String contentTypeLower) {
            if (len <= 0) return false;
            // MPEG-TS sync byte 0x47 (verify second packet sync if we got >= 189 bytes)
            if ((buf[0] & 0xFF) == 0x47) {
                return len < 189 || (buf[188] & 0xFF) == 0x47;
            }
            // fMP4 box signature at bytes 4..7
            if (len >= 8) {
                String box = new String(buf, 4, 4, StandardCharsets.ISO_8859_1);
                if ("ftyp".equals(box)
                        || "styp".equals(box)
                        || "moof".equals(box)
                        || "sidx".equals(box)
                        || "moov".equals(box)) {
                    return true;
                }
            }
            // ID3 tag (AAC/MP3 live segments)
            if (len >= 3 && buf[0] == 'I' && buf[1] == 'D' && buf[2] == '3') {
                return true;
            }
            // ADTS AAC sync word (0xFFF0)
            if (len >= 2 && (buf[0] & 0xFF) == 0xFF && (buf[1] & 0xF0) == 0xF0) {
                return true;
            }
            // WebVTT or binary media content-type with non-empty payload
            if (len >= 16
                    && (contentTypeLower.contains("video/")
                        || contentTypeLower.contains("audio/")
                        || contentTypeLower.contains("mpegurl")
                        || contentTypeLower.contains("mp2t")
                        || contentTypeLower.contains("octet-stream"))) {
                return true;
            }
            return false;
        }
    }
}
