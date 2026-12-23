package org.ecclesiaregister.app

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.util.Locale
import java.util.concurrent.ConcurrentLinkedQueue

/**
 * Device-provided speech fallback for Bible reading.
 * This is not the optional neural AI narrator; voice quality and offline availability
 * depend on the Android TTS engine and installed voice packages.
 */
class BibleTtsNativeBridge(
    context: Context,
    private val webViewProvider: () -> WebView?
) {
    private data class PendingSpeech(val text: String, val utteranceId: String, val rate: Float)

    private val appContext = context.applicationContext
    private val pending = ConcurrentLinkedQueue<PendingSpeech>()
    @Volatile private var ready = false
    @Volatile private var available = false
    private lateinit var engine: TextToSpeech

    init {
        engine = TextToSpeech(appContext) { status ->
        available = status == TextToSpeech.SUCCESS
        if (available) {
            val languageResult = engineLanguageSetup()
            available = languageResult
        }
        ready = true
        if (available) {
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {
                    notifyWeb("started", utteranceId.orEmpty(), null)
                }
                override fun onDone(utteranceId: String?) {
                    notifyWeb("done", utteranceId.orEmpty(), null)
                }
                @Deprecated("Deprecated by Android")
                override fun onError(utteranceId: String?) {
                    notifyWeb("error", utteranceId.orEmpty(), "Device speech engine failed.")
                }
                override fun onError(utteranceId: String?, errorCode: Int) {
                    notifyWeb("error", utteranceId.orEmpty(), "Device speech engine error ($errorCode).")
                }
            })
            while (true) {
                val item = pending.poll() ?: break
                speakNow(item)
            }
        } else {
            pending.clear()
            notifyWeb("error", "", "No usable device speech voice is available. Install an offline voice in Android settings or try again later.")
        }
        }
    }

    private fun engineLanguageSetup(): Boolean {
        val result = engine.setLanguage(Locale.US)
        return result != TextToSpeech.LANG_MISSING_DATA &&
            result != TextToSpeech.LANG_NOT_SUPPORTED
    }

    @JavascriptInterface
    fun speak(text: String, utteranceId: String, rate: Float) {
        if (text.isBlank() || text.length > 4000 || !utteranceId.matches(Regex("[0-9]{1,6}"))) {
            notifyWeb("error", utteranceId, "Invalid Bible reading segment.")
            return
        }
        val item = PendingSpeech(text, utteranceId, rate.coerceIn(0.7f, 1.3f))
        if (!ready) {
            pending.add(item)
            return
        }
        if (!available) {
            notifyWeb("error", utteranceId, "No usable device speech voice is available.")
            return
        }
        speakNow(item)
    }

    @JavascriptInterface
    fun stop() {
        pending.clear()
        try {
            if (ready && available) engine.stop()
        } catch (error: Throwable) {
            notifyWeb("error", "", error.message ?: "Device speech could not be stopped cleanly.")
        }
        notifyWeb("stopped", "", null)
    }

    private fun speakNow(item: PendingSpeech) {
        try {
            if (!ready || !available) {
                notifyWeb("error", item.utteranceId, "The device speech engine is not ready.")
                return
            }
            engine.setSpeechRate(item.rate)
            val result = engine.speak(item.text, TextToSpeech.QUEUE_ADD, null, item.utteranceId)
            if (result == TextToSpeech.ERROR) {
                notifyWeb("error", item.utteranceId, "Could not start device speech.")
            }
        } catch (error: Throwable) {
            notifyWeb("error", item.utteranceId, error.message ?: "Device speech playback failed.")
        }
    }

    private fun notifyWeb(state: String, utteranceId: String, message: String?) {
        val detail = JSONObject().put("state", state).put("utteranceId", utteranceId)
        if (message != null) detail.put("message", message)
        val script = "window.dispatchEvent(new CustomEvent('ecclesia-tts-state',{detail:${detail}}));"
        webViewProvider()?.post { webViewProvider()?.evaluateJavascript(script, null) }
    }

    fun shutdown() {
        pending.clear()
        if (ready && available) engine.stop()
        try { engine.shutdown() } catch (_: Throwable) { }
    }
}
