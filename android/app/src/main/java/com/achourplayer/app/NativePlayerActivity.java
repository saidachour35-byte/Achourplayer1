package com.achourplayer.app;

import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.LayoutInflater;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DecoderReuseEvaluation;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.hls.DefaultHlsExtractorFactory;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.LoadEventInfo;
import androidx.media3.exoplayer.source.MediaLoadData;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.exoplayer.upstream.DefaultBandwidthMeter;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory;
import androidx.media3.ui.PlayerView;

import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.FfmpegLibrary;

import org.json.JSONObject;

import java.io.IOException;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import okhttp3.ConnectionPool;
import okhttp3.OkHttpClient;

public class NativePlayerActivity extends AppCompatActivity {

    private static final String TAG = "NativePlayerActivity";
    private static final String DIAG_TAG = "AchourLiveDiag";
    private static final int TS_SEARCH_BYTES = 1024 * 188;
    private static final int LIVE_TS_SEARCH_BYTES = 256 * 188;

    public static final String EXTRA_URL = "achour.extra.URL";
    public static final String EXTRA_OPTIONS = "achour.extra.OPTIONS";

    private static final int MAX_RETRIES = 6;
    private static final long RETRY_DELAY_MS = 800L;
    private static final long MAX_RETRY_DELAY_MS = 5000L;

    private ExoPlayer player;
    private String currentEngine = "exoplayer";
    private PlayerView playerView;
    private OkHttpDataSource.Factory httpFactory;
    private DefaultMediaSourceFactory mediaSourceFactory;
    private HlsMediaSource.Factory hlsMediaSourceFactory;
    private DefaultBandwidthMeter bandwidthMeter;
    private final AchourStreamUtils.StreamProbeTracker streamProbeTracker =
            new AchourStreamUtils.StreamProbeTracker();

    private String currentUrl = "";
    private String currentTitle = "Achour TV";
    private boolean isLiveStream = false;
    private long startPositionMs = 0L;
    private int retryCount = 0;
    private boolean retryScheduled = false;
    private boolean needsDecoderRebuildOnRetry = false;
    private int videoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST;
    private int builtVideoFallbackStage = AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST;
    private int audioFallbackStage = AchourRenderersFactory.AUDIO_STAGE_AUTO;
    private boolean audioRecoveryScheduled = false;
    private boolean videoRecoveryScheduled = false;
    private boolean secondarySilentAudioCheckScheduled = false;
    private boolean proactiveLowResSwSwitchScheduled = false;
    private boolean hasReachedReadyForCurrentMedia = false;
    private boolean playerViewUsingTexture = false;
    private SurfaceHolder attachedSurfaceHolder;
    private String cachedVideoMime = "";
    private String cachedVideoCodec = "";
    private String cachedVideoResolution = "";
    private String cachedVideoDecoderName = "";
    private String cachedAudioCodec = "";
    private String cachedAudioDecoderName = "";
    private String forcedStreamKind = AchourStreamUtils.KIND_AUTO;
    private String activeStreamKind = AchourStreamUtils.KIND_PROGRESSIVE;
    private boolean triedContainerSwitch = false;
    private boolean triedAlternateUrl = false;
    private long liveBufferingStartedAtMs = 0L;
    private long streamStartMs = 0L;
    private long audioFirstStartMs = 0L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private final Runnable retryRunnable = new Runnable() {
        @Override
        public void run() {
            retryScheduled = false;
            audioRecoveryScheduled = false;
            videoRecoveryScheduled = false;

            if (isFinishing() || isDestroyed()) {
                return;
            }

            if (needsDecoderRebuildOnRetry) {
                needsDecoderRebuildOnRetry = false;
                buildPlayer();
                loadStream(currentUrl, true);
                return;
            }

            if (player == null) {
                return;
            }

            Log.w(TAG, "Retrying playback, attempt " + retryCount
                    + " vStage=" + videoFallbackStage
                    + " aStage=" + audioFallbackStage);
            if (isLiveStream) {
                try {
                    player.seekToDefaultPosition();
                } catch (Exception ignored) {
                }
            }
            player.prepare();
            player.play();
        }
    };

    private final Runnable silentAudioCheckRunnable = new Runnable() {
        @Override
        public void run() {
            if (isFinishing() || isDestroyed() || player == null || audioRecoveryScheduled) {
                return;
            }
            if (!hasReachedReadyForCurrentMedia || currentUrl == null || currentUrl.isEmpty()) {
                return;
            }
            if (audioFallbackStage >= AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) {
                return;
            }
            try {
                List<Tracks.Group> groups = player.getCurrentTracks().getGroups();
                int audioGroupCount = 0;
                boolean anySelected = false;
                boolean anySupported = false;
                for (int i = 0; i < groups.size(); i++) {
                    Tracks.Group g = groups.get(i);
                    if (g.getType() != C.TRACK_TYPE_AUDIO) continue;
                    audioGroupCount++;
                    if (g.isSelected()) anySelected = true;
                    if (g.isSupported()) anySupported = true;
                }
                if (audioGroupCount == 0) {
                    if (!secondarySilentAudioCheckScheduled) {
                        secondarySilentAudioCheckScheduled = true;
                        mainHandler.postDelayed(this, 1500L);
                    }
                    return;
                }
                Format activeAudioFmt = null;
                try {
                    activeAudioFmt = player.getAudioFormat();
                } catch (Exception ignored) {
                }
                boolean selectedButNoActiveFormat = anySelected && activeAudioFmt == null;
                boolean noDecoderForActiveCodec = anySelected
                        && cachedAudioCodec != null
                        && !cachedAudioCodec.isEmpty()
                        && (cachedAudioDecoderName == null || cachedAudioDecoderName.isEmpty());
                if (!anySelected || !anySupported || selectedButNoActiveFormat || noDecoderForActiveCodec) {
                    triggerAudioFallbackRecovery(
                            "SILENT_OR_UNSUPPORTED_AUDIO_TRACK(groups=" + audioGroupCount
                                    + ",selected=" + anySelected
                                    + ",supported=" + anySupported
                                    + ",activeFmt=" + (activeAudioFmt != null)
                                    + ",codec=" + cachedAudioCodec
                                    + ",aDec=" + cachedAudioDecoderName + ")"
                    );
                }
            } catch (Exception ignored) {
            }
        }
    };

    private void scheduleSilentAudioCheckIfNeeded() {
        if (player == null || audioRecoveryScheduled) return;
        if (audioFallbackStage >= AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) return;
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        mainHandler.postDelayed(silentAudioCheckRunnable, 450L);
    }

    private void triggerAudioFallbackRecovery(String reason) {
        if (audioRecoveryScheduled || player == null || isFinishing() || isDestroyed()) return;
        if (currentUrl == null || currentUrl.isEmpty()) return;
        if (audioFallbackStage >= AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) {
            Log.w(DIAG_TAG, "[ACTIVITY_AUDIO_RECOVERY_EXHAUSTED] reason=" + reason);
            return;
        }
        audioRecoveryScheduled = true;
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        if (!isLiveStream) {
            long pos = Math.max(0L, player.getCurrentPosition());
            if (pos > 2000L) startPositionMs = pos;
        }
        audioFallbackStage++;
        AchourStreamUtils.rememberAudioStage(currentUrl, audioFallbackStage);
        needsDecoderRebuildOnRetry = true;
        retryCount++;
        retryScheduled = true;
        Log.w(DIAG_TAG, "[ACTIVITY_AUDIO_FALLBACK] reason=" + reason + " nextAudioStage=" + audioFallbackStage);
        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.postDelayed(retryRunnable, 150L);
    }

    private int getNextVideoFallbackStage(int currentStage) {
        if (currentStage >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
            return AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
        }
        if (currentStage == AchourRenderersFactory.VIDEO_STAGE_HARDWARE_FIRST) {
            String videoMime = cachedVideoMime != null && !cachedVideoMime.isEmpty()
                    ? cachedVideoMime
                    : MimeTypes.VIDEO_H264;
            if (!AchourStreamUtils.hasSoftwareVideoDecoder(videoMime) && FfmpegLibrary.isAvailable()) {
                return AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
            }
        }
        return currentStage + 1;
    }

    private void triggerVideoFallbackRecovery(String reason) {
        if (videoRecoveryScheduled || player == null || isFinishing() || isDestroyed()) return;
        if (currentUrl == null || currentUrl.isEmpty()) return;
        if (videoFallbackStage >= AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
            return;
        }
        videoRecoveryScheduled = true;
        if (!isLiveStream) {
            long pos = Math.max(0L, player.getCurrentPosition());
            if (pos > 2000L) startPositionMs = pos;
        }
        videoFallbackStage = getNextVideoFallbackStage(videoFallbackStage);
        AchourStreamUtils.rememberVideoStage(currentUrl, videoFallbackStage);
        needsDecoderRebuildOnRetry = true;
        retryCount++;
        retryScheduled = true;
        Log.w(DIAG_TAG, "[ACTIVITY_VIDEO_FALLBACK] reason=" + reason + " nextVideoStage=" + videoFallbackStage);
        mainHandler.removeCallbacks(retryRunnable);
        mainHandler.postDelayed(retryRunnable, 150L);
    }

    /**
     * Uses OkHttp's standard TLS certificate and hostname verification.
     * Do not install a trust-all TrustManager or hostname verifier here.
     */
    private OkHttpClient createOkHttpClient() {
        ConnectionPool connectionPool =
                new ConnectionPool(5, 45, TimeUnit.SECONDS);

        return new OkHttpClient.Builder()
                .connectionPool(connectionPool)
                .addInterceptor(streamProbeTracker)
                .followRedirects(true)
                .followSslRedirects(true)
                .retryOnConnectionFailure(true)
                .connectTimeout(6, TimeUnit.SECONDS)
                .readTimeout(15, TimeUnit.SECONDS)
                .build();
    }

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        String url = getIntent().getStringExtra(EXTRA_URL);
        String optionsJson = getIntent().getStringExtra(EXTRA_OPTIONS);

        if (url == null || url.trim().isEmpty()) {
            Log.e(TAG, "Stream URL is missing");
            finish();
            return;
        }

        currentUrl = url.trim();

        Map<String, String> rawHeaders = new HashMap<>();
        rawHeaders.put("User-Agent", "VLC/3.0.18 LibVLC/3.0.18");
        rawHeaders.put("Accept", "*/*");
        rawHeaders.put("Connection", "keep-alive");

        try {
            JSONObject options =
                    new JSONObject(optionsJson == null ? "{}" : optionsJson);

            currentTitle = options.optString("title", currentTitle);
            isLiveStream = options.optBoolean("isLive", false);
            startPositionMs = Math.max(0L, options.optLong("startPositionMs", 0L));

            JSONObject headerObject = options.optJSONObject("headers");
            if (headerObject != null) {
                Iterator<String> keys = headerObject.keys();

                while (keys.hasNext()) {
                    String key = keys.next();
                    String value = headerObject.optString(key, "");

                    if (!value.isEmpty()) {
                        rawHeaders.put(key, value);
                    }
                }
            }
            String engine = options.optString("engine", "exoplayer");
            currentEngine = engine;
        } catch (Exception exception) {
            Log.w(TAG, "Could not parse playback options", exception);
        }

        AchourStreamUtils.NormalizedHeaders normalizedHeaders =
                AchourStreamUtils.normalizeHeaders(rawHeaders, "VLC/3.0.18 LibVLC/3.0.18");

        videoFallbackStage = AchourStreamUtils.getRememberedVideoStage(currentUrl);
        audioFallbackStage = AchourStreamUtils.getRememberedAudioStage(currentUrl);

        ensureActivityPlayerViewSurface(shouldUseTextureViewForCurrentState(), true);

        bandwidthMeter = new DefaultBandwidthMeter.Builder(getApplicationContext()).build();

        httpFactory =
                new OkHttpDataSource.Factory(createOkHttpClient())
                        .setTransferListener(bandwidthMeter);
        httpFactory.setUserAgent(normalizedHeaders.userAgent);
        httpFactory.setDefaultRequestProperties(normalizedHeaders.propertiesWithoutUserAgent);

        int tsPayloadFlags = AchourStreamUtils.isLegacyFireTvOrApi25()
                ? 0
                : DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES;

        DefaultExtractorsFactory extractorsFactory =
                new DefaultExtractorsFactory()
                        .setConstantBitrateSeekingEnabled(!isLiveStream)
                        .setTsExtractorTimestampSearchBytes(isLiveStream ? LIVE_TS_SEARCH_BYTES : TS_SEARCH_BYTES)
                        .setTsExtractorFlags(tsPayloadFlags);

        DefaultHlsExtractorFactory hlsExtractorFactory =
                new DefaultHlsExtractorFactory(tsPayloadFlags, true);

        DefaultLoadErrorHandlingPolicy errorPolicy = new DefaultLoadErrorHandlingPolicy(6);

        mediaSourceFactory =
                new DefaultMediaSourceFactory(httpFactory, extractorsFactory)
                        .setLoadErrorHandlingPolicy(errorPolicy);

        hlsMediaSourceFactory =
                new HlsMediaSource.Factory(httpFactory)
                        .setExtractorFactory(hlsExtractorFactory)
                        .setAllowChunklessPreparation(true)
                        .setTimestampAdjusterInitializationTimeoutMs(isLiveStream ? 2500L : 8000L)
                        .setLoadErrorHandlingPolicy(errorPolicy);

        buildPlayer();
        loadStream(currentUrl, false);
    }

    private final SurfaceHolder.Callback surfaceDiagCallback = new SurfaceHolder.Callback() {
        @Override
        public void surfaceCreated(SurfaceHolder holder) {
            Log.d(DIAG_TAG, "[ACTIVITY_SURFACE_CREATED] isValid=" + (holder != null && holder.getSurface() != null && holder.getSurface().isValid()));
        }

        @Override
        public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
            Log.d(DIAG_TAG, "[ACTIVITY_SURFACE_CHANGED] fmt=" + format + " size=" + width + "x" + height);
        }

        @Override
        public void surfaceDestroyed(SurfaceHolder holder) {
            Log.d(DIAG_TAG, "[ACTIVITY_SURFACE_DESTROYED]");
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
        // Keep SurfaceView fixed across Fire TV Live, 4K, HEVC, and phones (matching view_achour_player.xml)
        return false;
    }

    private void ensureActivityPlayerViewSurface(boolean useTextureView, boolean forceRecreate) {
        if (playerView != null && !forceRecreate && playerViewUsingTexture == useTextureView) {
            return;
        }
        ExoPlayer existingPlayer = this.player;
        if (playerView != null) {
            detachSurfaceDiagnostics();
            try {
                playerView.setPlayer(null);
            } catch (Exception ignored) {
            }
            Log.d(DIAG_TAG, "[ACTIVITY_SURFACE_RECREATE] useTexture=" + useTextureView + " force=" + forceRecreate);
        }
        int layoutId = useTextureView
                ? R.layout.view_achour_player_texture
                : R.layout.view_achour_player;
        playerView = (PlayerView) LayoutInflater.from(this).inflate(layoutId, null, false);
        playerViewUsingTexture = useTextureView;
        playerView.setUseController(true);
        playerView.setControllerAutoShow(true);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        setContentView(playerView);
        attachSurfaceDiagnostics(playerView);
        Log.d(DIAG_TAG, "[ACTIVITY_SURFACE_INIT] type=" + (useTextureView ? "TextureView" : "SurfaceView"));
        if (existingPlayer != null) {
            playerView.setPlayer(existingPlayer);
            playerView.requestFocus();
        }
    }

    private void buildPlayer() {
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        audioRecoveryScheduled = false;
        videoRecoveryScheduled = false;
        boolean leavingFfmpegVideo = builtVideoFallbackStage == AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER
                && videoFallbackStage != AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER;
        builtVideoFallbackStage = videoFallbackStage;

        if (playerView != null) {
            playerView.setPlayer(null);
        }
        if (player != null) {
            try {
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }

        ensureActivityPlayerViewSurface(shouldUseTextureViewForCurrentState(), leavingFfmpegVideo);

        DefaultLoadControl loadControl = isLiveStream
                ? new DefaultLoadControl.Builder()
                        .setBufferDurationsMs(3000, 15000, 1500, 1000)
                        .setTargetBufferBytes(12 * 1024 * 1024)
                        .setPrioritizeTimeOverSizeThresholds(true)
                        .setBackBuffer(2000, false)
                        .build()
                : new DefaultLoadControl.Builder()
                        .setBufferDurationsMs(10000, 30000, 1200, 2500)
                        .setTargetBufferBytes(24 * 1024 * 1024)
                        .setPrioritizeTimeOverSizeThresholds(true)
                        .setBackBuffer(5000, false)
                        .build();

        DefaultRenderersFactory renderersFactory =
                new AchourRenderersFactory(this, videoFallbackStage, audioFallbackStage)
                        .setAllowedVideoJoiningTimeMs(isLiveStream ? 2000L : 5000L);

        DefaultTrackSelector trackSelector = new DefaultTrackSelector(this);
        trackSelector.setParameters(
                trackSelector.getParameters()
                        .buildUpon()
                        .setTunnelingEnabled(false)
                        .build()
        );

        AudioAttributes audioAttributes =
                new AudioAttributes.Builder()
                        .setUsage(C.USAGE_MEDIA)
                        .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                        .build();

        player = new ExoPlayer.Builder(this, renderersFactory)
                .setTrackSelector(trackSelector)
                .setLoadControl(loadControl)
                .setMediaSourceFactory(mediaSourceFactory)
                .setBandwidthMeter(bandwidthMeter)
                .setReleaseTimeoutMs(2000L)
                .setDetachSurfaceTimeoutMs(1500L)
                .build();

        player.setAudioAttributes(audioAttributes, true);
        playerView.setPlayer(player);
        playerView.requestFocus();
        Log.d(DIAG_TAG, "[ACTIVITY_SURFACE_REATTACHED] useTexture=" + playerViewUsingTexture + " vStage=" + builtVideoFallbackStage);

        player.addAnalyticsListener(new AnalyticsListener() {
            @Override
            public void onPlaybackStateChanged(EventTime eventTime, int state) {
                if (player == null) return;
                long aheadMs = Math.max(0L, player.getBufferedPosition() - player.getCurrentPosition());
                long totalBufMs = Math.max(0L, player.getTotalBufferedDuration());
                if (state == Player.STATE_BUFFERING) {
                    if (liveBufferingStartedAtMs == 0L) {
                        liveBufferingStartedAtMs = System.currentTimeMillis();
                    }
                    Log.d(DIAG_TAG, "[ACTIVITY_STATE_BUFFERING] aheadMs=" + aheadMs + " totalBufMs=" + totalBufMs);
                } else if (state == Player.STATE_READY) {
                    long stallMs = liveBufferingStartedAtMs > 0L ? (System.currentTimeMillis() - liveBufferingStartedAtMs) : 0L;
                    liveBufferingStartedAtMs = 0L;
                    Log.d(DIAG_TAG, "[ACTIVITY_STATE_READY] stallMs=" + stallMs + " aheadMs=" + aheadMs + " totalBufMs=" + totalBufMs);
                }
            }

            @Override
            public void onVideoDecoderInitialized(EventTime eventTime, String decoderName, long initializedTimestampMs, long initializationDurationMs) {
                cachedVideoDecoderName = decoderName != null ? decoderName : "";
                Log.d(DIAG_TAG, "[ACTIVITY_VIDEO_DECODER] name=" + cachedVideoDecoderName + " initMs=" + initializationDurationMs);
            }

            @Override
            public void onAudioDecoderInitialized(EventTime eventTime, String decoderName, long initializedTimestampMs, long initializationDurationMs) {
                cachedAudioDecoderName = decoderName != null ? decoderName : "";
                Log.d(DIAG_TAG, "[ACTIVITY_AUDIO_DECODER] name=" + cachedAudioDecoderName + " initMs=" + initializationDurationMs);
            }

            @Override
            public void onVideoInputFormatChanged(EventTime eventTime, Format format, @Nullable DecoderReuseEvaluation decoderReuseEvaluation) {
                if (format != null) {
                    cachedVideoMime = format.sampleMimeType != null ? format.sampleMimeType : "";
                    cachedVideoCodec = cachedVideoMime;
                    if (format.width > 0 && format.height > 0) {
                        cachedVideoResolution = format.width + "x" + format.height;
                    }
                    Log.d(DIAG_TAG, "[ACTIVITY_VIDEO_FORMAT] " + AchourStreamUtils.formatVideoDetails(format));
                    int lowResTargetStage = FfmpegLibrary.isAvailable()
                            ? AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER
                            : AchourRenderersFactory.VIDEO_STAGE_SOFTWARE_MEDIACODEC;
                    if (isLiveStream
                            && !proactiveLowResSwSwitchScheduled
                            && AchourStreamUtils.isFireTvStick4K1stGen()
                            && builtVideoFallbackStage < lowResTargetStage
                            && MimeTypes.VIDEO_H264.equalsIgnoreCase(format.sampleMimeType)
                            && format.height > 0
                            && format.height <= 360) {
                        proactiveLowResSwSwitchScheduled = true;
                        AchourStreamUtils.rememberVideoStage(currentUrl, lowResTargetStage);
                        videoFallbackStage = lowResTargetStage;
                        needsDecoderRebuildOnRetry = true;
                        retryScheduled = true;
                        Log.w(DIAG_TAG, "[ACTIVITY_FIRETV_LOWRES_H264_FFMPEG] stage=" + lowResTargetStage + " " + format.width + "x" + format.height);
                        mainHandler.removeCallbacks(retryRunnable);
                        mainHandler.post(retryRunnable);
                    }
                }
            }

            @Override
            public void onAudioInputFormatChanged(EventTime eventTime, Format format, @Nullable DecoderReuseEvaluation decoderReuseEvaluation) {
                if (format != null) {
                    cachedAudioCodec = format.sampleMimeType != null ? format.sampleMimeType : "";
                    Log.d(DIAG_TAG, "[ACTIVITY_AUDIO_FORMAT] mime=" + cachedAudioCodec + " sr=" + format.sampleRate + " ch=" + format.channelCount + " br=" + format.bitrate);
                }
            }

            @Override
            public void onAudioTrackInitialized(EventTime eventTime, AudioSink.AudioTrackConfig audioTrackConfig) {
                if (audioTrackConfig != null) {
                    Log.d(DIAG_TAG, "[ACTIVITY_AUDIO_TRACK_INIT] enc=" + audioTrackConfig.encoding
                            + " sr=" + audioTrackConfig.sampleRate
                            + " chCfg=" + audioTrackConfig.channelConfig
                            + " buf=" + audioTrackConfig.bufferSize
                            + " aDec=" + cachedAudioDecoderName);
                }
            }

            @Override
            public void onAudioPositionAdvancing(EventTime eventTime, long playoutStartSystemTimeMs) {
                if (audioFirstStartMs == 0L) {
                    audioFirstStartMs = System.currentTimeMillis();
                    long delta = streamStartMs > 0L ? (audioFirstStartMs - streamStartMs) : -1L;
                    Log.d(DIAG_TAG, "[ACTIVITY_AUDIO_STARTED] deltaMs=" + delta + " aCodec=" + cachedAudioCodec + " aDec=" + cachedAudioDecoderName);
                }
            }

            @Override
            public void onSurfaceSizeChanged(EventTime eventTime, int width, int height) {
                Log.d(DIAG_TAG, "[ACTIVITY_SURFACE_SIZE] " + width + "x" + height);
            }

            @Override
            public void onRenderedFirstFrame(EventTime eventTime, Object output, long renderTimeMs) {
                long now = System.currentTimeMillis();
                long switchToFrame = streamStartMs > 0L ? (now - streamStartMs) : -1L;
                long audioToFrame = audioFirstStartMs > 0L ? (now - audioFirstStartMs) : -1L;
                Log.d(DIAG_TAG, "[ACTIVITY_FIRST_FRAME_RENDERED] vDec=" + cachedVideoDecoderName
                        + " vCodec=" + cachedVideoCodec
                        + " res=" + cachedVideoResolution
                        + " switchToFrameMs=" + switchToFrame
                        + " audioToFrameMs=" + audioToFrame);
            }

            @Override
            public void onVideoCodecError(EventTime eventTime, Exception videoCodecError) {
                String chain = AchourStreamUtils.buildThrowableChain(videoCodecError);
                Log.e(DIAG_TAG, "[ACTIVITY_VIDEO_CODEC_ERROR] " + chain);
                triggerVideoFallbackRecovery("VIDEO_CODEC_ERROR: " + chain);
            }

            @Override
            public void onAudioCodecError(EventTime eventTime, Exception audioCodecError) {
                String chain = AchourStreamUtils.buildThrowableChain(audioCodecError);
                Log.e(DIAG_TAG, "[ACTIVITY_AUDIO_CODEC_ERROR] " + chain);
                triggerAudioFallbackRecovery("AUDIO_CODEC_ERROR: " + chain);
            }

            @Override
            public void onAudioSinkError(EventTime eventTime, Exception audioSinkError) {
                String chain = AchourStreamUtils.buildThrowableChain(audioSinkError);
                Log.e(DIAG_TAG, "[ACTIVITY_AUDIO_SINK_ERROR] " + chain);
                triggerAudioFallbackRecovery("AUDIO_SINK_ERROR: " + chain);
            }

            @Override
            public void onLoadCompleted(EventTime eventTime, LoadEventInfo loadEventInfo, MediaLoadData mediaLoadData) {
                if (loadEventInfo.loadDurationMs >= 1500L) {
                    Log.d(DIAG_TAG, "[ACTIVITY_SLOW_LOAD] durMs=" + loadEventInfo.loadDurationMs + " bytes=" + loadEventInfo.bytesLoaded);
                }
            }

            @Override
            public void onLoadError(EventTime eventTime, LoadEventInfo loadEventInfo, MediaLoadData mediaLoadData, IOException error, boolean wasCanceled) {
                Log.w(DIAG_TAG, "[ACTIVITY_LOAD_ERROR] canceled=" + wasCanceled
                        + " http=" + streamProbeTracker.lastHttpStatus
                        + " ct=" + streamProbeTracker.lastContentType
                        + " cause=" + AchourStreamUtils.buildThrowableChain(error));
            }
        });

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_READY) {
                    retryCount = 0;
                    hasReachedReadyForCurrentMedia = true;
                    scheduleSilentAudioCheckIfNeeded();
                } else if (playbackState == Player.STATE_ENDED) {
                    mainHandler.removeCallbacks(silentAudioCheckRunnable);
                }
            }

            @Override
            public void onTracksChanged(Tracks tracks) {
                Log.d(DIAG_TAG, "[ACTIVITY_TRACKS_CHANGED] groups=" + (tracks != null ? tracks.getGroups().size() : 0));
                if (hasReachedReadyForCurrentMedia) {
                    scheduleSilentAudioCheckIfNeeded();
                }
            }

            @Override
            public void onVideoSizeChanged(VideoSize videoSize) {
                if (videoSize != null && videoSize.width > 0) {
                    Log.d(DIAG_TAG, "[ACTIVITY_VIDEO_SIZE] " + videoSize.width + "x" + videoSize.height);
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                if (player == null || isFinishing() || isDestroyed()) {
                    return;
                }

                AchourStreamUtils.ErrorDiagnostics diag =
                        AchourStreamUtils.inspectPlaybackException(error);

                Log.e(DIAG_TAG, "[ACTIVITY_PLAYER_ERROR] code=" + diag.errorCodeName
                        + " renderer=" + diag.failedRenderer
                        + " http=" + (diag.httpStatus > 0 ? diag.httpStatus : streamProbeTracker.lastHttpStatus)
                        + " ct=" + streamProbeTracker.lastContentType
                        + " cause=" + diag.causeChain, error);

                if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                    if (retryCount < MAX_RETRIES) {
                        retryCount++;
                        player.seekToDefaultPosition();
                        player.prepare();
                        player.play();
                    }
                    return;
                }

                String probedKind = streamProbeTracker.lastDetectedKind;
                boolean probeDisagrees = (AchourStreamUtils.KIND_HLS.equals(probedKind)
                        || AchourStreamUtils.KIND_PROGRESSIVE.equals(probedKind))
                        && !probedKind.equals(activeStreamKind);

                if (!triedContainerSwitch
                        && (probeDisagrees || AchourStreamUtils.isContainerOrManifestErrorCode(error.errorCode))) {
                    triedContainerSwitch = true;
                    forcedStreamKind = probeDisagrees
                            ? probedKind
                            : (AchourStreamUtils.KIND_HLS.equals(activeStreamKind)
                            ? AchourStreamUtils.KIND_PROGRESSIVE
                            : AchourStreamUtils.KIND_HLS);
                    String targetUrl = currentUrl;
                    String probedUrl = streamProbeTracker.lastFinalUrl;
                    if (probedUrl != null
                            && (probedUrl.startsWith("http://") || probedUrl.startsWith("https://"))
                            && !probedUrl.equals(currentUrl)) {
                        targetUrl = probedUrl;
                    }
                    loadStream(targetUrl, true);
                    return;
                }

                if (AchourStreamUtils.isDecoderErrorCode(error.errorCode)) {
                    boolean audioErr = AchourStreamUtils.isAudioError(error);
                    boolean videoErr = AchourStreamUtils.isVideoError(error);
                    boolean escalated = false;
                    boolean alreadyScheduled = false;

                    if (audioErr && !videoErr) {
                        if (audioRecoveryScheduled) {
                            alreadyScheduled = true;
                        } else if (audioFallbackStage < AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) {
                            audioFallbackStage++;
                            escalated = true;
                        }
                    } else if (videoErr && !audioErr) {
                        if (videoRecoveryScheduled) {
                            alreadyScheduled = true;
                        } else if (videoFallbackStage < AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
                            videoFallbackStage = getNextVideoFallbackStage(videoFallbackStage);
                            escalated = true;
                        }
                    } else {
                        if (!videoRecoveryScheduled
                                && videoFallbackStage < AchourRenderersFactory.VIDEO_STAGE_FFMPEG_PREFER) {
                            videoFallbackStage = getNextVideoFallbackStage(videoFallbackStage);
                            escalated = true;
                        } else if (videoRecoveryScheduled) {
                            alreadyScheduled = true;
                        }
                        if (!audioRecoveryScheduled
                                && audioFallbackStage < AchourRenderersFactory.AUDIO_STAGE_SOFTWARE_MEDIACODEC) {
                            audioFallbackStage++;
                            escalated = true;
                        } else if (audioRecoveryScheduled) {
                            alreadyScheduled = true;
                        }
                    }

                    if (escalated || alreadyScheduled) {
                        if (escalated) {
                            AchourStreamUtils.rememberVideoStage(currentUrl, videoFallbackStage);
                            AchourStreamUtils.rememberAudioStage(currentUrl, audioFallbackStage);
                        }
                        if (!isLiveStream) {
                            long pos = Math.max(0L, player.getCurrentPosition());
                            if (pos > 2000L) startPositionMs = pos;
                        }
                        needsDecoderRebuildOnRetry = true;
                        if (escalated) {
                            retryCount++;
                        }
                        retryScheduled = true;
                        mainHandler.removeCallbacks(retryRunnable);
                        mainHandler.postDelayed(retryRunnable, 150L);
                        return;
                    }
                }

                if (isLiveStream && !triedAlternateUrl) {
                    String altUrl = AchourStreamUtils.buildAlternateStreamUrl(currentUrl);
                    if (altUrl != null) {
                        triedAlternateUrl = true;
                        forcedStreamKind = AchourStreamUtils.KIND_AUTO;
                        loadStream(altUrl, true);
                        return;
                    }
                }

                if (retryCount >= MAX_RETRIES) {
                    Log.e(TAG, "Maximum playback retries reached");
                    return;
                }

                if (retryScheduled) {
                    return;
                }

                retryCount++;

                long delay = Math.min(
                        RETRY_DELAY_MS * retryCount,
                        MAX_RETRY_DELAY_MS
                );

                retryScheduled = true;
                mainHandler.postDelayed(retryRunnable, delay);
            }
        });
    }

    private void loadStream(String streamUrl, boolean isFallbackAttempt) {
        if (player == null || streamUrl == null || streamUrl.trim().isEmpty()) {
            Log.e(TAG, "Cannot load an empty stream URL");
            return;
        }

        cancelScheduledRetry();
        mainHandler.removeCallbacks(silentAudioCheckRunnable);
        audioRecoveryScheduled = false;
        videoRecoveryScheduled = false;
        secondarySilentAudioCheckScheduled = false;
        proactiveLowResSwSwitchScheduled = false;
        hasReachedReadyForCurrentMedia = false;
        streamStartMs = System.currentTimeMillis();
        audioFirstStartMs = 0L;
        cachedVideoMime = "";
        cachedVideoCodec = "";
        cachedVideoResolution = "";
        cachedVideoDecoderName = "";
        cachedAudioCodec = "";
        cachedAudioDecoderName = "";
        streamProbeTracker.reset();
        currentUrl = streamUrl.trim();
        if (!isFallbackAttempt) {
            retryCount = 0;
            needsDecoderRebuildOnRetry = false;
            videoFallbackStage = AchourStreamUtils.getRememberedVideoStage(currentUrl);
            audioFallbackStage = AchourStreamUtils.getRememberedAudioStage(currentUrl);
            forcedStreamKind = AchourStreamUtils.KIND_AUTO;
            triedContainerSwitch = false;
            triedAlternateUrl = false;
        }
        liveBufferingStartedAtMs = 0L;

        if (isFallbackAttempt || !isLiveStream) {
            try {
                if (player.getPlaybackState() != Player.STATE_IDLE) {
                    player.setPlayWhenReady(false);
                    player.stop();
                    player.clearMediaItems();
                }
            } catch (Exception ignored) {
            }
        }

        MediaItem.Builder mediaItem =
                new MediaItem.Builder().setUri(currentUrl);

        String urlKind = AchourStreamUtils.detectStreamTypeFromUrl(currentUrl);
        String resolvedKind;
        if (!AchourStreamUtils.KIND_AUTO.equals(forcedStreamKind)) {
            resolvedKind = forcedStreamKind;
        } else if (AchourStreamUtils.KIND_AMBIGUOUS.equals(urlKind)) {
            resolvedKind = AchourStreamUtils.KIND_PROGRESSIVE;
        } else {
            resolvedKind = urlKind;
        }
        activeStreamKind = resolvedKind;

        boolean isHlsStream = AchourStreamUtils.KIND_HLS.equals(resolvedKind);
        if (isHlsStream) {
            mediaItem.setMimeType(MimeTypes.APPLICATION_M3U8);
        } else if (AchourStreamUtils.KIND_DASH.equals(resolvedKind)) {
            mediaItem.setMimeType(MimeTypes.APPLICATION_MPD);
        } else if (AchourStreamUtils.KIND_SS.equals(resolvedKind)) {
            mediaItem.setMimeType(MimeTypes.APPLICATION_SS);
        }

        if (isLiveStream && isHlsStream) {
            mediaItem.setLiveConfiguration(
                    new MediaItem.LiveConfiguration.Builder()
                            .setMinPlaybackSpeed(1.0f)
                            .setMaxPlaybackSpeed(1.0f)
                            .build()
            );
        }

        MediaMetadata metadata =
                new MediaMetadata.Builder()
                        .setTitle(currentTitle)
                        .build();

        MediaItem item = mediaItem.setMediaMetadata(metadata).build();

        if (isHlsStream && hlsMediaSourceFactory != null) {
            if (!isLiveStream && startPositionMs > 0L) {
                player.setMediaSource(
                        hlsMediaSourceFactory.createMediaSource(item),
                        startPositionMs
                );
            } else {
                player.setMediaSource(
                        hlsMediaSourceFactory.createMediaSource(item),
                        true
                );
            }
        } else {
            if (!isLiveStream && startPositionMs > 0L) {
                player.setMediaSource(
                        mediaSourceFactory.createMediaSource(item),
                        startPositionMs
                );
            } else {
                player.setMediaSource(
                        mediaSourceFactory.createMediaSource(item),
                        true
                );
            }
        }
        player.prepare();
        player.play();
    }

    private void cancelScheduledRetry() {
        mainHandler.removeCallbacks(retryRunnable);
        retryScheduled = false;
    }

    @Override
    protected void onDestroy() {
        cancelScheduledRetry();
        mainHandler.removeCallbacksAndMessages(null);

        detachSurfaceDiagnostics();
        if (playerView != null) {
            playerView.setPlayer(null);
        }

        if (player != null) {
            player.release();
            player = null;
        }

        super.onDestroy();
    }

    private void hideSystemUi() {
        Window window = getWindow();

        if (android.os.Build.VERSION.SDK_INT
                >= android.os.Build.VERSION_CODES.R) {
            android.view.WindowInsetsController controller =
                    window.getInsetsController();

            if (controller != null) {
                controller.hide(
                        android.view.WindowInsets.Type.statusBars()
                                | android.view.WindowInsets.Type.navigationBars()
                );
                controller.setSystemBarsBehavior(
                        android.view.WindowInsetsController
                                .BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            );
        }
    }
}
