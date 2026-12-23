package org.ecclesiaregister.app

import android.app.ActivityManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.util.Log
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/** Offline Kokoro playback. All model/audio operations are serialized on one worker. */
class BibleKokoroTtsBridge(
    context: Context,
    private val webViewProvider: () -> WebView?
) {
    private val appContext = context.applicationContext
    private val modelDir = File(File(appContext.filesDir, "bible-kokoro"), BibleKokoroModelCatalog.MODEL_DIR)
    private val executor = Executors.newSingleThreadExecutor()
    private val cancelled = AtomicBoolean(false)
    private val requestId = AtomicLong(0L)
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
        if (change <= AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) stop()
    }
    @Volatile private var engine: OfflineTts? = null
    @Volatile private var activeTrack: AudioTrack? = null
    @Volatile private var closed = false

    private fun getEngine(): OfflineTts {
        engine?.let { return it }
        // The Kokoro ONNX model is over 250 MB before native inference buffers.
        // A small Java heap check alone is insufficient: native allocations can
        // terminate the whole Android process rather than throw a recoverable error.
        val runtime = Runtime.getRuntime()
        val heapHeadroom = runtime.maxMemory() - (runtime.totalMemory() - runtime.freeMemory())
        val activityManager = appContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memoryInfo = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memoryInfo)
        val minimumHeapHeadroom = 320L * 1024L * 1024L
        val minimumSystemMemory = 768L * 1024L * 1024L
        check(heapHeadroom >= minimumHeapHeadroom && memoryInfo.availMem >= minimumSystemMemory) {
            "This phone does not currently have enough free memory to start the large offline AI voice safely. Close other apps and try again, or select Device Voice."
        }
        Log.i("EcclesiaKokoroTTS", "Starting Kokoro with heapHeadroom=$heapHeadroom availableSystemMemory=${memoryInfo.availMem}")
        synchronized(this) {
            engine?.let { return it }
            val required = listOf("model.onnx", "voices.bin", "tokens.txt", "lexicon-us-en.txt", "lexicon-zh.txt")
            check(required.all { File(modelDir, it).isFile } && File(modelDir, "espeak-ng-data").isDirectory) {
                "The Kokoro voice pack is incomplete. Remove it and download it again."
            }
            val kokoro = OfflineTtsKokoroModelConfig(
                model = File(modelDir, "model.onnx").absolutePath,
                voices = File(modelDir, "voices.bin").absolutePath,
                tokens = File(modelDir, "tokens.txt").absolutePath,
                dataDir = File(modelDir, "espeak-ng-data").absolutePath,
                lexicon = "${File(modelDir, "lexicon-us-en.txt").absolutePath},${File(modelDir, "lexicon-zh.txt").absolutePath}"
            )
            val config = OfflineTtsConfig(
                model = OfflineTtsModelConfig(kokoro = kokoro, numThreads = 1, debug = false, provider = "cpu"),
                maxNumSentences = 1
            )
            return OfflineTts(config = config).also { engine = it }
        }
    }

    /** Load and initialize the selected offline model before the user's first Listen tap. */
    @JavascriptInterface
    fun warmup() {
        if (closed || engine != null) return
        try {
            executor.execute {
                if (closed || engine != null) return@execute
                try {
                    getEngine()
                    notify("ready", "0", null)
                } catch (error: Throwable) {
                    val message = error.message ?: "The selected AI narrator could not be initialized."
                    notify("error", "0", message)
                }
            }
        } catch (error: Throwable) {
            notify("error", "0", error.message ?: "The selected AI narrator could not be queued for initialization.")
        }
    }

    @JavascriptInterface
    fun speak(text: String, utteranceId: String, rate: Float, voiceId: String) {
        if (closed || text.isBlank() || text.length > 4000 || !utteranceId.matches(Regex("[0-9]{1,6}")) ||
            BibleKokoroModelCatalog.voices.none { it.id == voiceId }) {
            notify("error", utteranceId, "Kokoro narrator is unavailable or the playback request is invalid.")
            return
        }
        val thisRequest = requestId.incrementAndGet()
        cancelled.set(true)
        try { activeTrack?.pause(); activeTrack?.flush() } catch (_: Exception) { }
        cancelled.set(false)
        try {
            executor.execute {
                var track: AudioTrack? = null
                try {
                    if (closed || thisRequest != requestId.get() || cancelled.get()) return@execute
                    val focus = audioManager.requestAudioFocus(
                        focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
                    )
                    check(focus == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { "Audio focus is unavailable. Check another app using audio." }
                    val tts = getEngine()
                    check(thisRequest == requestId.get() && !cancelled.get()) { "Playback was cancelled." }
                    val voice = BibleKokoroModelCatalog.voices.first { it.id == voiceId }
                    val sampleRate = tts.sampleRate()
                    val minBuffer = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
                    check(minBuffer > 0) { "This Android device does not support the Kokoro audio format." }
                    val playbackTrack = AudioTrack.Builder()
                        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                        .setAudioFormat(AudioFormat.Builder().setSampleRate(sampleRate)
                            .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                        .setBufferSizeInBytes((minBuffer * 2).coerceAtLeast(sampleRate * 2))
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .build()
                    check(playbackTrack.state == AudioTrack.STATE_INITIALIZED) { "Android could not initialize audio output for the selected narrator." }
                    track = playbackTrack
                    activeTrack = playbackTrack
                    playbackTrack.play()
                    notify("started", utteranceId, null)
                    val generated = tts.generateWithCallback(text, voice.speakerId, rate.coerceIn(0.75f, 1.35f)) { samples ->
                        if (closed || cancelled.get() || thisRequest != requestId.get()) 0 else {
                            var offset = 0
                            while (offset < samples.size && !cancelled.get() && thisRequest == requestId.get()) {
                                val written = playbackTrack.write(samples, offset, samples.size - offset, AudioTrack.WRITE_BLOCKING)
                                if (written <= 0) throw IllegalStateException("Android audio output stopped unexpectedly ($written).")
                                offset += written
                            }
                            if (cancelled.get() || thisRequest != requestId.get()) 0 else 1
                        }
                    }
                    if (generated.samples.isEmpty() && !cancelled.get() && thisRequest == requestId.get()) {
                        throw IllegalStateException("The selected Kokoro voice returned no audio. Try another voice or use Device Voice.")
                    }
                    if (!cancelled.get() && thisRequest == requestId.get()) {
                        playbackTrack.stop()
                        notify("done", utteranceId, null)
                    } else notify("stopped", utteranceId, null)
                } catch (error: Throwable) {
                    val message = when (error) {
                        is OutOfMemoryError -> "The phone ran out of memory while loading this AI voice. Close other apps or use Device Voice."
                        else -> error.message ?: "Kokoro narration failed. Use Device Voice and try again."
                    }
                    notify(if (cancelled.get() || thisRequest != requestId.get()) "stopped" else "error", utteranceId,
                        if (cancelled.get() || thisRequest != requestId.get()) null else message)
                } finally {
                    try { track?.pause(); track?.flush(); track?.release() } catch (_: Throwable) { }
                    if (activeTrack === track) activeTrack = null
                    try { audioManager.abandonAudioFocus(focusListener) } catch (_: Throwable) { }
                }
            }
        } catch (error: Throwable) {
            notify("error", utteranceId, error.message ?: "Could not queue narrator playback. Restart the Bible reader and try again.")
        }
    }

    @JavascriptInterface
    fun stop() {
        requestId.incrementAndGet()
        cancelled.set(true)
        try { activeTrack?.pause(); activeTrack?.flush() } catch (_: Throwable) { }
    }

    private fun notify(state: String, utteranceId: String, message: String?) {
        val detail = JSONObject().put("state", state).put("utteranceId", utteranceId)
        if (message != null) detail.put("message", message)
        val script = "window.dispatchEvent(new CustomEvent('ecclesia-kokoro-tts-state',{detail:$detail}));"
        try { webViewProvider()?.post { webViewProvider()?.evaluateJavascript(script, null) } } catch (_: Throwable) { }
    }

    fun shutdown() {
        if (closed) return
        closed = true
        stop()
        try {
            executor.execute {
                try { activeTrack?.release() } catch (_: Throwable) { }
                activeTrack = null
                try { engine?.release() } catch (_: Throwable) { }
                engine = null
                try { audioManager.abandonAudioFocus(focusListener) } catch (_: Throwable) { }
            }
            executor.shutdown()
        } catch (_: Throwable) {
            try { activeTrack?.release() } catch (_: Throwable) { }
            try { engine?.release() } catch (_: Throwable) { }
            activeTrack = null
            engine = null
        }
    }
}