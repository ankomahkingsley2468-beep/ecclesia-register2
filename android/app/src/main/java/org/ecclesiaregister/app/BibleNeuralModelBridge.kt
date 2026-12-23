package org.ecclesiaregister.app

import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * JavaScript-facing controls for the optional, app-private English neural model.
 * Downloads run off the WebView thread and report progress through DOM events.
 */
class BibleNeuralModelBridge(
    context: Context,
    private val webViewProvider: () -> WebView?
) {
    private val appContext = context.applicationContext
    private val manager = BibleNeuralModelManager(appContext)
    private val executor = Executors.newSingleThreadExecutor()
    @Volatile private var pauseRequested = false

    @JavascriptInterface
    fun status(): String {
        val installed = manager.installedModel(BibleNeuralModelCatalog.spec) != null
        return JSONObject()
            .put("modelId", BibleNeuralModelCatalog.MODEL_ID)
            .put("installed", installed)
            .put("bytes", BibleNeuralModelCatalog.MODEL_BYTES)
            .put("voices", org.json.JSONArray(BibleNeuralModelCatalog.voices))
            .put("language", "en-US")
            .put("downloadUrlAvailable", true)
            .toString()
    }

    @JavascriptInterface
    fun install(allowMobileData: Boolean) {
        executor.execute {
            pauseRequested = false
            notify("installing", 0L, BibleNeuralModelCatalog.MODEL_BYTES, null)
            try {
                val result = manager.install(
                    BibleNeuralModelCatalog.spec,
                    allowMobileData
                ) { downloaded, total ->
                    notify("progress", downloaded, total, null)
                }
                notify("installed", result.totalBytes, result.totalBytes, null)
            } catch (error: Exception) {
                if (pauseRequested) {
                    notify("paused", 0L, BibleNeuralModelCatalog.MODEL_BYTES, null)
                } else {
                    notify("error", 0L, BibleNeuralModelCatalog.MODEL_BYTES,
                        error.message ?: "The narrator model could not be installed.")
                }
            }
        }
    }

    @JavascriptInterface
    fun pause() {
        pauseRequested = true
        manager.pause()
        notify("paused", 0L, BibleNeuralModelCatalog.MODEL_BYTES, null)
    }

    @JavascriptInterface
    fun delete() {
        executor.execute {
            val deleted = manager.deleteModel(BibleNeuralModelCatalog.spec)
            notify(
                if (deleted) "deleted" else "error",
                0L,
                BibleNeuralModelCatalog.MODEL_BYTES,
                if (deleted) null else "The model files could not be deleted."
            )
        }
    }

    @JavascriptInterface
    fun startPlayback(title: String, totalVerses: Int) {
        try {
            BibleNarrationMediaService.start(appContext, title, totalVerses)
        } catch (error: Throwable) {
            notifyPlaybackBridgeError(error.message ?: "Background playback controls are unavailable. Audio will continue in the reader.")
        }
    }

    @JavascriptInterface
    fun updatePlayback(verseIndex: Int, playing: Boolean) {
        try { BibleNarrationMediaService.update(appContext, verseIndex, playing) }
        catch (error: Throwable) { notifyPlaybackBridgeError(error.message ?: "Could not update background playback controls.") }
    }

    @JavascriptInterface
    fun stopPlayback() {
        try { BibleNarrationMediaService.stop(appContext) }
        catch (error: Throwable) { notifyPlaybackBridgeError(error.message ?: "Could not stop background playback controls.") }
    }

    private fun notifyPlaybackBridgeError(message: String) {
        val detail = JSONObject().put("state", "media-warning").put("message", message)
        val script = "window.dispatchEvent(new CustomEvent('ecclesia-bible-media-state',{detail:$detail}));"
        try { webViewProvider()?.post { webViewProvider()?.evaluateJavascript(script, null) } } catch (_: Throwable) { }
    }

    private fun notify(state: String, downloaded: Long, total: Long, message: String?) {
        val detail = JSONObject()
            .put("state", state)
            .put("downloadedBytes", downloaded)
            .put("totalBytes", total)
            .put("modelId", BibleNeuralModelCatalog.MODEL_ID)
        if (message != null) detail.put("message", message)
        val script = "window.dispatchEvent(new CustomEvent('ecclesia-neural-model-state',{detail:$detail}));"
        webViewProvider()?.post { webViewProvider()?.evaluateJavascript(script, null) }
    }

    fun shutdown() {
        manager.pause()
        executor.shutdownNow()
    }
}

/**
 * Exposes only the checksum-verified model file to the trusted local WebView
 * origin. The file remains in app-private storage and is never served to
 * arbitrary external origins.
 */
class BibleNeuralModelPathHandler(context: Context) : WebViewAssetLoader.PathHandler {
    private val manager = BibleNeuralModelManager(context.applicationContext)

    override fun handle(path: String): WebResourceResponse? {
        if (path != BibleNeuralModelCatalog.MODEL_FILE) return null
        val file = manager.installedModel(BibleNeuralModelCatalog.spec) ?: return null
        return WebResourceResponse(
            "application/octet-stream",
            "binary",
            file.inputStream()
        )
    }
}
