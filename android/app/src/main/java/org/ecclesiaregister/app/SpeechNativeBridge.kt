package org.ecclesiaregister.app

import android.app.Activity
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

class SpeechNativeBridge(
    private val activity: Activity,
    private val webViewProvider: () -> WebView?
) {
    private val client = OkHttpClient.Builder().callTimeout(30, TimeUnit.MINUTES).build()
    private val modelDir get() = File(activity.filesDir, "speech-models").apply { mkdirs() }
    private val models = mapOf(
        "whisper-tiny" to "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
        "whisper-base" to "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
        "whisper-small" to "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin"
    )
    private val nativeReady = try { System.loadLibrary("whisper_jni"); true } catch (_: UnsatisfiedLinkError) { false }

    @JavascriptInterface
    fun getModelStatus(): String = JSONObject().apply {
        models.forEach { (id, _) -> put(id, File(modelDir, "$id.bin").exists()) }
        put("engineReady", nativeReady)
    }.toString()

    @JavascriptInterface
    fun downloadModel(modelId: String) {
        val url = models[modelId] ?: return
        Thread {
            val target = File(modelDir, "$modelId.bin")
            val temp = File(modelDir, "$modelId.download")
            try {
                val request = Request.Builder().url(url).build()
                client.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) throw IllegalStateException("Model download failed: HTTP ${response.code}")
                    val body = response.body ?: throw IllegalStateException("Empty model response")
                    body.byteStream().use { input -> temp.outputStream().use { output -> input.copyTo(output) } }
                }
                if (!temp.renameTo(target)) throw IllegalStateException("Could not save downloaded model")
                notifyJs("window.__ecclesiaSpeechModelResult", JSONObject().put("modelId", modelId).put("ok", true))
            } catch (error: Exception) {
                temp.delete()
                notifyJs("window.__ecclesiaSpeechModelResult", JSONObject().put("modelId", modelId).put("ok", false).put("error", error.message ?: "Download failed"))
            }
        }.start()
    }

    @JavascriptInterface
    fun transcribeWav(audioBase64: String, modelId: String, language: String, requestId: String) {
        Thread {
            try {
                if (!models.containsKey(modelId)) throw IllegalArgumentException("Unknown speech model.")
                if (audioBase64.length > 100_000_000) throw IllegalArgumentException("Recording is too long. Please dictate a shorter section.")
                if (!nativeReady) throw IllegalStateException("Offline Whisper engine failed to load on this device.")
                val model = File(modelDir, "$modelId.bin")
                if (!model.exists()) throw IllegalStateException("Download the selected speech model first.")
                val wav = File(activity.cacheDir, "speech-$requestId.wav")
                wav.writeBytes(Base64.decode(audioBase64, Base64.DEFAULT))
                val transcript = nativeTranscribe(model.absolutePath, wav.absolutePath, language, 2)
                wav.delete()
                if (transcript.startsWith("ERROR:")) throw IllegalStateException(transcript.removePrefix("ERROR:").trim())
                notifyJs("window.__ecclesiaSpeechResult", JSONObject().put("requestId", requestId).put("ok", true).put("transcript", transcript))
            } catch (error: Exception) {
                notifyJs("window.__ecclesiaSpeechResult", JSONObject().put("requestId", requestId).put("ok", false).put("error", error.message ?: "Transcription failed"))
            }
        }.start()
    }

    private fun notifyJs(function: String, payload: JSONObject) {
        val safe = JSONObject.quote(payload.toString())
        activity.runOnUiThread { webViewProvider()?.evaluateJavascript("$function && $function($safe)", null) }
    }

    private external fun nativeTranscribe(modelPath: String, wavPath: String, language: String, threads: Int): String
}
