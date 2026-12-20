package org.ecclesiaregister.app

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Native offline Kokoro playback using the Sherpa-ONNX runtime already shipped by Ecclesia. */
class BibleKokoroTtsBridge(
    context: Context,
    private val webViewProvider: () -> WebView?
) {
    private val appContext = context.applicationContext
    private val modelDir = File(File(appContext.filesDir, "bible-kokoro"), BibleKokoroModelCatalog.MODEL_DIR)
    private val executor = Executors.newSingleThreadExecutor()
    private val cancelled = AtomicBoolean(false)
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
        if (change <= AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) stop()
    }
    @Volatile private var engine: OfflineTts? = null
    @Volatile private var activeTrack: AudioTrack? = null

    private fun getEngine(voiceId: String): OfflineTts {
        engine?.let { return it }
        synchronized(this) {
            engine?.let { return it }
            check(File(modelDir, "model.onnx").isFile && File(modelDir, "voices.bin").isFile &&
                File(modelDir, "tokens.txt").isFile && File(modelDir, "lexicon-us-en.txt").isFile &&
                File(modelDir, "lexicon-gb-en.txt").isFile && File(modelDir, "espeak-ng-data").isDirectory) { "Download the Kokoro AI voice model first." }
            val kokoro = OfflineTtsKokoroModelConfig(
                model = File(modelDir, "model.onnx").absolutePath,
                voices = File(modelDir, "voices.bin").absolutePath,
                tokens = File(modelDir, "tokens.txt").absolutePath,
                dataDir = File(modelDir, "espeak-ng-data").absolutePath,
                lexicon = File(modelDir, if (voiceId == "bf_emma") "lexicon-gb-en.txt" else "lexicon-us-en.txt").absolutePath,
                lang = "eng"
            )
            val config = OfflineTtsConfig(
                model = OfflineTtsModelConfig(kokoro = kokoro, numThreads = 2, debug = false, provider = "cpu"),
                maxNumSentences = 1
            )
            return OfflineTts(config = config).also { engine = it }
        }
    }

    @JavascriptInterface
    fun speak(text: String, utteranceId: String, rate: Float, voiceId: String) {
        if (text.isBlank() || text.length > 4000 || !utteranceId.matches(Regex("[0-9]{1,6}")) ||
            BibleKokoroModelCatalog.voices.none { it.id == voiceId }) {
            notify("error", utteranceId, "Invalid Kokoro narration request.")
            return
        }
        executor.execute {
            cancelled.set(false)
            var track: AudioTrack? = null
            try {
                val focus = audioManager.requestAudioFocus(
                    focusListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
                )
                check(focus == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { "Audio focus is unavailable." }
                val tts = getEngine(voiceId)
                val voice = BibleKokoroModelCatalog.voices.first { it.id == voiceId }
                val sampleRate = tts.sampleRate()
                val minBuffer = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
                check(minBuffer > 0) { "This device does not support Kokoro audio playback." }
                val playbackTrack = AudioTrack.Builder()
                    .setAudioAttributes(AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build())
                    .setAudioFormat(AudioFormat.Builder()
                        .setSampleRate(sampleRate)
                        .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build())
                    .setBufferSizeInBytes(minBuffer * 2)
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .build()
                track = playbackTrack
                activeTrack = playbackTrack
                playbackTrack.play()
                notify("started", utteranceId, null)
                val generated = tts.generateWithCallback(text, voice.speakerId, rate.coerceIn(0.75f, 1.35f)) { samples ->
                    if (cancelled.get()) 0 else {
                        var offset = 0
                        while (offset < samples.size && !cancelled.get()) {
                            val written = playbackTrack.write(samples, offset, samples.size - offset, AudioTrack.WRITE_BLOCKING)
                            if (written <= 0) throw IllegalStateException("Kokoro audio output stopped unexpectedly ($written).")
                            offset += written
                        }
                        if (cancelled.get()) 0 else 1
                    }
                }
                if (generated.samples.isEmpty() && !cancelled.get()) throw IllegalStateException("Kokoro did not generate audio.")
                if (!cancelled.get()) {
                    playbackTrack.stop()
                    notify("done", utteranceId, null)
                } else notify("stopped", utteranceId, null)
            } catch (error: Exception) {
                notify(if (cancelled.get()) "stopped" else "error", utteranceId,
                    if (cancelled.get()) null else (error.message ?: "Kokoro narration failed."))
            } finally {
                try { track?.release() } catch (_: Exception) { }
                if (activeTrack === track) activeTrack = null
                audioManager.abandonAudioFocus(focusListener)
            }
        }
    }

    @JavascriptInterface
    fun stop() {
        cancelled.set(true)
        try { activeTrack?.pause(); activeTrack?.flush(); activeTrack?.stop() } catch (_: Exception) { }
    }

    private fun notify(state: String, utteranceId: String, message: String?) {
        val detail = JSONObject().put("state", state).put("utteranceId", utteranceId)
        if (message != null) detail.put("message", message)
        val script = "window.dispatchEvent(new CustomEvent('ecclesia-kokoro-tts-state',{detail:$detail}));"
        webViewProvider()?.post { webViewProvider()?.evaluateJavascript(script, null) }
    }

    fun shutdown() {
        stop()
        executor.shutdownNow()
        engine?.release()
        engine = null
    }
}
