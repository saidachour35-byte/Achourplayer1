package com.achourplayer.app;

import android.content.Context;
import android.media.MediaFormat;
import android.os.Build;
import android.os.Handler;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.media3.common.ColorInfo;
import androidx.media3.common.Format;
import androidx.media3.common.MimeTypes;
import androidx.media3.exoplayer.DecoderReuseEvaluation;
import androidx.media3.exoplayer.Renderer;
import androidx.media3.exoplayer.audio.AudioCapabilities;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.mediacodec.MediaCodecAdapter;
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo;
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector;
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil;
import androidx.media3.exoplayer.video.MediaCodecVideoRenderer;
import androidx.media3.exoplayer.video.VideoRendererEventListener;

import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.FfmpegLibrary;
import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.NextRenderersFactory;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Custom Media3 + NextLib RenderersFactory for AchourPlayer with independent
 * video and audio fallback stages tuned for Fire TV Stick 4K 1st Gen (AFTMM / Fire OS 6 / API 25)
 * as well as modern Android/TV devices.
 *
 * Video stages:
 *   0 (VIDEO_STAGE_HARDWARE_FIRST): Hardware MediaCodec first (OMX.MTK / HW AVC & HEVC) when
 *      CodecCapabilities confirm profile, bit depth, resolution, FPS, and pixel/color compatibility.
 *   1 (VIDEO_STAGE_SOFTWARE_MEDIACODEC): Android software MediaCodec first (OMX.google.*).
 *   2 (VIDEO_STAGE_FFMPEG_PREFER): Prefer NextLib FFmpeg / dav1d video renderers.
 *
 * Audio stages:
 *   0 (AUDIO_STAGE_AUTO): Inspect device MediaCodec support first for MP2/MP1 (audio/mpeg-L2,
 *      audio/mpeg-L1 — never confused with video/mpeg2), use a compatible non-MTK MediaCodec
 *      decoder if present, or fall back to NextLib FfmpegAudioRenderer -> 16-bit PCM AudioSink
 *      after confirming FFmpeg support. Prefer non-MTK decoders ahead of glitchy OMX.MTK.AUDIO.*.
 *   1 (AUDIO_STAGE_FFMPEG_PCM): Route ALL FFmpeg-supported audio formats (MP2, MP1, MP3, AAC,
 *      AC3, E-AC3, DTS, Opus, Vorbis, FLAC) to NextLib FfmpegAudioRenderer and force 16-bit PCM
 *      AudioSink without downgrading HW video!
 *   2 (AUDIO_STAGE_SOFTWARE_MEDIACODEC): Prefer software MediaCodec audio decoders with 16-bit PCM
 *      AudioSink (keeping FFmpeg available as extension fallback).
 */
public class AchourRenderersFactory extends NextRenderersFactory {

    private static final String TAG = "AchourRenderersFactory";
    private static final String DIAG_TAG = "AchourLiveDiag";

    // Legacy combined stage constants (retained for compatibility)
    public static final int FALLBACK_STAGE_HARDWARE_FIRST = 0;
    public static final int FALLBACK_STAGE_SOFTWARE_MEDIACODEC = 1;
    public static final int FALLBACK_STAGE_FFMPEG_PREFER = 2;

    // Independent video fallback stages
    public static final int VIDEO_STAGE_HARDWARE_FIRST = 0;
    public static final int VIDEO_STAGE_SOFTWARE_MEDIACODEC = 1;
    public static final int VIDEO_STAGE_FFMPEG_PREFER = 2;

    // Independent audio fallback stages
    public static final int AUDIO_STAGE_AUTO = 0;
    public static final int AUDIO_STAGE_FFMPEG_PCM = 1;
    public static final int AUDIO_STAGE_SOFTWARE_MEDIACODEC = 2;

    private final int safeVideoStage;
    private final int safeAudioStage;
    private final boolean forcePcmAudioOutput;

    public AchourRenderersFactory(Context context, int fallbackStage) {
        this(context, fallbackStage, fallbackStage);
    }

    public AchourRenderersFactory(Context context, int videoFallbackStage, int audioFallbackStage) {
        super(context);

        this.safeVideoStage = Math.max(
                VIDEO_STAGE_HARDWARE_FIRST,
                Math.min(VIDEO_STAGE_FFMPEG_PREFER, videoFallbackStage)
        );
        this.safeAudioStage = Math.max(
                AUDIO_STAGE_AUTO,
                Math.min(AUDIO_STAGE_SOFTWARE_MEDIACODEC, audioFallbackStage)
        );

        final boolean preferSoftwareVideo = this.safeVideoStage >= VIDEO_STAGE_SOFTWARE_MEDIACODEC;
        final boolean preferFfmpegVideo = this.safeVideoStage >= VIDEO_STAGE_FFMPEG_PREFER;
        final boolean forceFfmpegAudio = this.safeAudioStage == AUDIO_STAGE_FFMPEG_PCM;
        final boolean preferSoftwareAudio = this.safeAudioStage >= AUDIO_STAGE_SOFTWARE_MEDIACODEC;
        final boolean legacyFireOs6OrOlder = Build.VERSION.SDK_INT <= 27 || AchourStreamUtils.isFireTvStick4K1stGen();
        final boolean forceLegacyPcmSink = Build.VERSION.SDK_INT <= 25 || AchourStreamUtils.isFireTvStick4K1stGen();

        this.forcePcmAudioOutput = this.safeAudioStage >= AUDIO_STAGE_FFMPEG_PCM || forceLegacyPcmSink;

        setEnableDecoderFallback(true);

        // Disable float PCM & AudioTrack.setPlaybackParams on API <= 25 (Fire OS 6 / Android 7.1)
        // to avoid MTK OMX/AudioTrack resampling glitches and audio clock stalls.
        if (Build.VERSION.SDK_INT <= 25) {
            setEnableAudioFloatOutput(false);
            setEnableAudioTrackPlaybackParams(false);
        }

        // Only elevate extension renderers globally when VIDEO itself escalated to FFmpeg/dav1d.
        // When only AUDIO escalated (AUDIO_STAGE_FFMPEG_PCM), keep EXTENSION_RENDERER_MODE_ON so
        // MediaCodecVideoRenderer stays hardware-accelerated while MediaCodecSelector routes audio to FFmpeg!
        setExtensionRendererMode(
                preferFfmpegVideo
                        ? EXTENSION_RENDERER_MODE_PREFER
                        : EXTENSION_RENDERER_MODE_ON
        );

        final boolean ffmpegReady = FfmpegLibrary.isAvailable();
        if (!ffmpegReady) {
            Log.w(TAG, "NextLib FFmpeg native library unavailable; relying on Android MediaCodec.");
        }

        setMediaCodecSelector(new MediaCodecSelector() {
            @Override
            public List<MediaCodecInfo> getDecoderInfos(
                    String mimeType,
                    boolean requiresSecureDecoder,
                    boolean requiresTunnelingDecoder
            ) throws MediaCodecUtil.DecoderQueryException {
                boolean isAudioMime = mimeType != null && MimeTypes.isAudio(mimeType);
                boolean isVideoMime = mimeType != null && MimeTypes.isVideo(mimeType);

                // 1. MP2 / MP1 audio (strictly audio mime, never video/mpeg2):
                //    NextLib FfmpegAudioRenderer provides reliable software decoding with 16-bit PCM output.
                //    Android MediaCodec decoders for MP2 either output silence or fail on live TS streams.
                if (isAudioMime
                        && !requiresSecureDecoder
                        && (MimeTypes.AUDIO_MPEG_L2.equalsIgnoreCase(mimeType)
                        || MimeTypes.AUDIO_MPEG_L1.equalsIgnoreCase(mimeType))) {
                    boolean pcmSinkReady = forcePcmAudioOutput || Build.VERSION.SDK_INT >= 26;
                    if (ffmpegReady && FfmpegLibrary.supportsFormat(mimeType) && pcmSinkReady) {
                        Log.d(DIAG_TAG, "[MP2_AUDIO_ROUTE] mime=" + mimeType
                                + " -> NextLib FFmpeg(" + mimeType + ") -> PCM AudioSink");
                        return Collections.emptyList();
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

                    Log.w(DIAG_TAG, "[MP2_AUDIO_ROUTE] mime=" + mimeType
                            + " ffmpegReady=" + ffmpegReady
                            + " returning raw deviceDecoders=" + (deviceDecoders != null ? deviceDecoders.size() : 0));
                    return deviceDecoders != null ? deviceDecoders : Collections.emptyList();
                }

                // 1b. On Fire OS 6 / API <= 27 (AFTMM), route AC3/E-AC3/DTS to NextLib FFmpeg when
                //     supported so channels don't go silent on broken HDMI passthrough or OMX.MTK.AUDIO.
                if (legacyFireOs6OrOlder
                        && !requiresSecureDecoder
                        && isAudioMime
                        && ffmpegReady
                        && (MimeTypes.AUDIO_AC3.equalsIgnoreCase(mimeType)
                        || MimeTypes.AUDIO_E_AC3.equalsIgnoreCase(mimeType)
                        || MimeTypes.AUDIO_E_AC3_JOC.equalsIgnoreCase(mimeType)
                        || MimeTypes.AUDIO_DTS.equalsIgnoreCase(mimeType)
                        || MimeTypes.AUDIO_DTS_HD.equalsIgnoreCase(mimeType))
                        && FfmpegLibrary.supportsFormat(mimeType)) {
                    return Collections.emptyList();
                }

                // 2. Audio-only FFmpeg PCM escalation: route supported audio codecs (AAC, AC3, E-AC3, MP3,
                //    MP2, MP1, DTS, Opus, Vorbis, FLAC) to FfmpegAudioRenderer without touching HW video.
                if (forceFfmpegAudio
                        && !requiresSecureDecoder
                        && isAudioMime
                        && ffmpegReady
                        && FfmpegLibrary.supportsFormat(mimeType)) {
                    return Collections.emptyList();
                }

                boolean useSwSelector = (isVideoMime && preferSoftwareVideo)
                        || (isAudioMime && preferSoftwareAudio);

                MediaCodecSelector delegate = useSwSelector
                        ? MediaCodecSelector.PREFER_SOFTWARE
                        : MediaCodecSelector.DEFAULT;

                List<MediaCodecInfo> rawInfos = delegate.getDecoderInfos(
                        mimeType,
                        requiresSecureDecoder,
                        requiresTunnelingDecoder
                );

                if (useSwSelector && (rawInfos == null || rawInfos.isEmpty())) {
                    rawInfos = MediaCodecSelector.DEFAULT.getDecoderInfos(
                            mimeType,
                            requiresSecureDecoder,
                            requiresTunnelingDecoder
                    );
                }

                if (rawInfos == null || rawInfos.size() <= 1) {
                    return rawInfos != null ? rawInfos : Collections.emptyList();
                }

                List<MediaCodecInfo> ordered = new ArrayList<>(rawInfos);

                // On Fire OS 6 / API <= 27 (AFTMM MT8695), prefer non-MTK audio decoders
                // (e.g. OMX.google.aac.decoder / mp3.decoder) ahead of glitchy OMX.MTK.AUDIO.*
                // while keeping OMX.MTK.AUDIO.* in the list as fallback (never dropping all decoders).
                if (legacyFireOs6OrOlder && isAudioMime && !requiresSecureDecoder) {
                    List<MediaCodecInfo> preferred = new ArrayList<>(ordered.size());
                    List<MediaCodecInfo> mtkAudio = new ArrayList<>();
                    for (MediaCodecInfo info : ordered) {
                        String name = info.name != null ? info.name.toLowerCase(Locale.ROOT) : "";
                        if (name.startsWith("omx.mtk.audio")) {
                            mtkAudio.add(info);
                        } else {
                            preferred.add(info);
                        }
                    }
                    if (!preferred.isEmpty() && !mtkAudio.isEmpty()) {
                        preferred.addAll(mtkAudio);
                        ordered = preferred;
                    }
                }

                // For non-secure video playback, ensure non-secure decoders precede .secure variants
                // without removing any hardware decoder (e.g., OMX.MTK.VIDEO.DECODER.AVC/HEVC stays primary).
                if (!requiresSecureDecoder && isVideoMime) {
                    List<MediaCodecInfo> clearDecoders = new ArrayList<>(ordered.size());
                    List<MediaCodecInfo> secureDecoders = new ArrayList<>();
                    for (MediaCodecInfo info : ordered) {
                        String name = info.name != null ? info.name.toLowerCase(Locale.ROOT) : "";
                        if (name.contains(".secure")) {
                            secureDecoders.add(info);
                        } else {
                            clearDecoders.add(info);
                        }
                    }
                    if (!clearDecoders.isEmpty() && !secureDecoders.isEmpty()) {
                        clearDecoders.addAll(secureDecoders);
                        ordered = clearDecoders;
                    }
                }

                return ordered;
            }
        });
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

        for (int i = 0; i < out.size(); i++) {
            Renderer r = out.get(i);
            if (r != null && r.getClass() == MediaCodecVideoRenderer.class) {
                out.set(
                        i,
                        new AchourMediaCodecVideoRenderer(
                                context,
                                getCodecAdapterFactory(),
                                mediaCodecSelector,
                                allowedVideoJoiningTimeMs,
                                enableDecoderFallback,
                                eventHandler,
                                eventListener,
                                MAX_DROPPED_VIDEO_FRAME_COUNT_TO_NOTIFY,
                                safeVideoStage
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
        boolean safeFloat = enableFloatOutput && Build.VERSION.SDK_INT >= 26;
        boolean safePlaybackParams = enableAudioTrackPlaybackParams && Build.VERSION.SDK_INT >= 26;
        if (!forcePcmAudioOutput) {
            return super.buildAudioSink(context, safeFloat, safePlaybackParams);
        }
        return new DefaultAudioSink.Builder(context)
                .setEnableFloatOutput(false)
                .setEnableAudioTrackPlaybackParams(safePlaybackParams)
                .setAudioCapabilities(AudioCapabilities.DEFAULT_AUDIO_CAPABILITIES)
                .build();
    }

    /**
     * Format-aware MediaCodecVideoRenderer subclass that inspects API-25-safe CodecCapabilities
     * (Profile, Level, Bit Depth, Resolution, FPS, Pixel/Color Format) and blocks unsafe
     * MediaTek OMX codec reuse across resolution/color shifts to prevent green/blue/red lines.
     */
    private static final class AchourMediaCodecVideoRenderer extends MediaCodecVideoRenderer {

        private final int videoStage;

        AchourMediaCodecVideoRenderer(
                Context context,
                MediaCodecAdapter.Factory codecAdapterFactory,
                MediaCodecSelector mediaCodecSelector,
                long allowedJoiningTimeMs,
                boolean enableDecoderFallback,
                @Nullable Handler eventHandler,
                @Nullable VideoRendererEventListener eventListener,
                int maxDroppedFramesToNotify,
                int videoStage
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

            if (baseInfos == null || baseInfos.isEmpty() || format == null) {
                return baseInfos != null ? baseInfos : Collections.emptyList();
            }

            List<MediaCodecInfo> compatibleHw = new ArrayList<>();
            List<MediaCodecInfo> compatibleOther = new ArrayList<>();
            List<MediaCodecInfo> incompatible = new ArrayList<>();
            StringBuilder diagSummaries = new StringBuilder();

            for (MediaCodecInfo info : baseInfos) {
                AchourStreamUtils.VideoCodecInspection insp =
                        AchourStreamUtils.inspectVideoDecoder(info, format);
                if (diagSummaries.length() > 0) diagSummaries.append(" | ");
                diagSummaries.append(insp.summary);

                if (insp.compatible) {
                    if (insp.hardwareAccelerated && !insp.softwareOnly) {
                        compatibleHw.add(info);
                    } else {
                        compatibleOther.add(info);
                    }
                } else {
                    incompatible.add(info);
                }
            }

            Log.d(DIAG_TAG, "[VIDEO_CODEC_INSPECT] stage=" + videoStage
                    + " " + AchourStreamUtils.formatVideoDetails(format)
                    + " decoders=[" + diagSummaries + "]");

            // If NO MediaCodec (neither HW nor SW) declares compatibility with this stream's
            // bit depth / profile / level / size (e.g., 10-bit HEVC or 4:2:2 unsupported by device codecs)
            // and FFmpeg supports it, yield to NextLib FfmpegVideoRenderer instead of corrupting output.
            if (compatibleHw.isEmpty()
                    && compatibleOther.isEmpty()
                    && !requiresSecureDecoder
                    && format.sampleMimeType != null
                    && FfmpegLibrary.isAvailable()
                    && FfmpegLibrary.supportsFormat(format.sampleMimeType)) {
                Log.w(DIAG_TAG, "[VIDEO_CODEC_INCOMPATIBLE] No compatible MediaCodec for "
                        + AchourStreamUtils.formatVideoDetails(format)
                        + " -> yielding to NextLib FfmpegVideoRenderer");
                return Collections.emptyList();
            }

            if (videoStage == VIDEO_STAGE_FFMPEG_PREFER
                    && !requiresSecureDecoder
                    && format.sampleMimeType != null
                    && FfmpegLibrary.isAvailable()
                    && FfmpegLibrary.supportsFormat(format.sampleMimeType)) {
                Log.d(DIAG_TAG, "[VIDEO_STAGE2_FFMPEG] yielding " + format.sampleMimeType
                        + " to NextLib FfmpegVideoRenderer");
                return Collections.emptyList();
            }

            List<MediaCodecInfo> ordered = new ArrayList<>(baseInfos.size());
            if (videoStage == VIDEO_STAGE_HARDWARE_FIRST || (AchourStreamUtils.isLegacyFireTvOrApi25() && !compatibleHw.isEmpty())) {
                // Keep compatible HW decoders strictly first (never force SW/FFmpeg blindly on Fire TV).
                ordered.addAll(compatibleHw);
                ordered.addAll(compatibleOther);
                ordered.addAll(incompatible);
            } else {
                ordered.addAll(compatibleOther);
                ordered.addAll(compatibleHw);
                ordered.addAll(incompatible);
            }
            return ordered;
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
                Log.d(DIAG_TAG, "[MTK_DISABLE_CODEC_REUSE] codec=" + codecInfo.name
                        + " resChanged=" + resChanged
                        + " colorChanged=" + colorChanged
                        + " profileChanged=" + profileChanged
                        + " origResult=" + eval.result);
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

        @Override
        protected void onOutputFormatChanged(Format format, @Nullable MediaFormat mediaFormat) {
            super.onOutputFormatChanged(format, mediaFormat);
            if (mediaFormat != null) {
                int colorFmt = mediaFormat.containsKey(MediaFormat.KEY_COLOR_FORMAT)
                        ? mediaFormat.getInteger(MediaFormat.KEY_COLOR_FORMAT) : -1;
                int stride = mediaFormat.containsKey("stride")
                        ? mediaFormat.getInteger("stride") : -1;
                int sliceHeight = mediaFormat.containsKey("slice-height")
                        ? mediaFormat.getInteger("slice-height") : -1;
                int colorStd = mediaFormat.containsKey(MediaFormat.KEY_COLOR_STANDARD)
                        ? mediaFormat.getInteger(MediaFormat.KEY_COLOR_STANDARD) : -1;
                int colorRange = mediaFormat.containsKey(MediaFormat.KEY_COLOR_RANGE)
                        ? mediaFormat.getInteger(MediaFormat.KEY_COLOR_RANGE) : -1;
                int colorTransfer = mediaFormat.containsKey(MediaFormat.KEY_COLOR_TRANSFER)
                        ? mediaFormat.getInteger(MediaFormat.KEY_COLOR_TRANSFER) : -1;
                Log.d(DIAG_TAG, "[VIDEO_MEDIAFORMAT] colorFmt=0x"
                        + (colorFmt >= 0 ? Integer.toHexString(colorFmt) : "none")
                        + " stride=" + stride
                        + " sliceH=" + sliceHeight
                        + " std=" + colorStd
                        + " range=" + colorRange
                        + " xfer=" + colorTransfer
                        + " res=" + format.width + "x" + format.height);
            }
        }
    }
}

