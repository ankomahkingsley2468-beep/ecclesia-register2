package org.ecclesiaregister.app

import android.content.Context
import android.net.StatFs
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors

/** Downloads one pinned archive, verifies SHA-256, and safely extracts the offline Kokoro bundle. */
class BibleKokoroModelBridge(
    context: Context,
    private val webViewProvider: () -> WebView?
) {
    private val appContext = context.applicationContext
    private val manager = BibleNeuralModelManager(appContext)
    private val executor = Executors.newSingleThreadExecutor()
    private val modelRoot = File(appContext.filesDir, "bible-kokoro")
    private val modelDir = File(modelRoot, BibleKokoroModelCatalog.MODEL_DIR)
    @Volatile private var pauseRequested = false

    @JavascriptInterface
    fun status(): String = JSONObject()
        .put("modelId", BibleKokoroModelCatalog.MODEL_ID)
        .put("installed", isInstalled())
        .put("bytes", BibleKokoroModelCatalog.ARCHIVE_BYTES)
        .put("voices", JSONArray(BibleKokoroModelCatalog.voices.map { it.id }))
        .put("language", "en-US")
        .toString()

    private fun isInstalled(): Boolean =
        File(modelDir, "model.onnx").let { it.isFile && it.length() > 250_000_000L } &&
            File(modelDir, "voices.bin").let { it.isFile && it.length() > 1_000_000L } &&
            File(modelDir, "tokens.txt").isFile &&
            File(modelDir, "lexicon-us-en.txt").isFile &&
            File(modelDir, "lexicon-gb-en.txt").isFile &&
            File(modelDir, "espeak-ng-data").isDirectory

    @JavascriptInterface
    fun install(allowMobileData: Boolean) {
        executor.execute {
            pauseRequested = false
            notify("installing", 0L, BibleKokoroModelCatalog.ARCHIVE_BYTES, null)
            try {
                val freeBeforeDownload = StatFs(appContext.filesDir.absolutePath).availableBytes
                val requiredBeforeDownload = BibleKokoroModelCatalog.ARCHIVE_BYTES + 780L * 1024L * 1024L
                if (freeBeforeDownload < requiredBeforeDownload) {
                    throw IllegalStateException("At least 1.1 GB of free storage is required for the download and safe model installation.")
                }
                manager.install(BibleKokoroModelCatalog.spec, allowMobileData) { downloaded, total ->
                    notify("progress", downloaded, total, null)
                }
                extractVerifiedArchive()
                manager.deleteModel(BibleKokoroModelCatalog.spec)
                notify("installed", BibleKokoroModelCatalog.ARCHIVE_BYTES, BibleKokoroModelCatalog.ARCHIVE_BYTES, null)
            } catch (error: Exception) {
                notify(if (pauseRequested) "paused" else "error", 0L,
                    BibleKokoroModelCatalog.ARCHIVE_BYTES,
                    if (pauseRequested) null else (error.message ?: "Kokoro installation failed."))
            }
        }
    }

    private fun extractVerifiedArchive() {
        val archive = manager.installedModel(BibleKokoroModelCatalog.spec)
            ?: throw IllegalStateException("The Kokoro archive failed its SHA-256 verification.")
        val available = StatFs(appContext.filesDir.absolutePath).availableBytes
        if (available < 780L * 1024L * 1024L) {
            throw IllegalStateException("At least 780 MB of free storage is required to unpack the Kokoro voice model safely.")
        }
        if (!modelRoot.exists() && !modelRoot.mkdirs()) throw IllegalStateException("Could not create the private Kokoro model folder.")
        val staging = File(modelRoot, "kokoro-installing")
        if (staging.exists()) staging.deleteRecursively()
        if (!staging.mkdirs()) throw IllegalStateException("Could not create a temporary model folder.")
        val rootCanonical = staging.canonicalFile
        var expanded = 0L
        try {
            TarArchiveInputStream(BZip2CompressorInputStream(BufferedInputStream(archive.inputStream()))).use { tar ->
                while (true) {
                    val entry = tar.nextTarEntry ?: break
                    val name = entry.name.replace('\\', '/')
                    if (name.startsWith("/") || name.split('/').any { it == ".." } || entry.isSymbolicLink || entry.isLink) {
                        throw IllegalStateException("The Kokoro archive contains an unsafe path.")
                    }
                    val prefix = BibleKokoroModelCatalog.MODEL_DIR + "/"
                    if (!name.startsWith(prefix)) continue
                    val relative = name.removePrefix(prefix)
                    if (relative.isBlank()) continue
                    val target = File(staging, relative)
                    if (!target.canonicalPath.startsWith(rootCanonical.canonicalPath + File.separator)) {
                        throw IllegalStateException("The Kokoro archive attempted to write outside its model folder.")
                    }
                    if (entry.isDirectory) {
                        if (!target.exists() && !target.mkdirs()) throw IllegalStateException("Could not create a model directory.")
                    } else if (entry.isFile) {
                        target.parentFile?.let { if (!it.exists() && !it.mkdirs()) throw IllegalStateException("Could not create a model directory.") }
                        FileOutputStream(target).use { output ->
                            val buffer = ByteArray(64 * 1024)
                            while (true) {
                                if (pauseRequested) throw java.io.InterruptedIOException("Kokoro extraction paused.")
                                val count = tar.read(buffer)
                                if (count < 0) break
                                expanded += count
                                if (expanded > 800L * 1024L * 1024L) throw IllegalStateException("The extracted model exceeded its safe size limit.")
                                output.write(buffer, 0, count)
                            }
                            output.fd.sync()
                        }
                    }
                }
            }
            if (pauseRequested) throw java.io.InterruptedIOException("Kokoro extraction paused.")
            val required = listOf("model.onnx", "voices.bin", "tokens.txt", "lexicon-us-en.txt", "lexicon-gb-en.txt", "espeak-ng-data")
            required.forEach { if (!File(staging, it).exists()) throw IllegalStateException("Kokoro package is missing $it.") }
            if (modelDir.exists() && !modelDir.deleteRecursively()) throw IllegalStateException("Could not replace the previous Kokoro model.")
            if (!staging.renameTo(modelDir)) throw IllegalStateException("Could not activate the verified Kokoro model.")
        } catch (error: Exception) {
            staging.deleteRecursively()
            throw error
        }
    }

    @JavascriptInterface
    fun pause() {
        pauseRequested = true
        manager.pause()
    }

    @JavascriptInterface
    fun delete() {
        executor.execute {
            val archiveDeleted = manager.deleteModel(BibleKokoroModelCatalog.spec)
            val extractedDeleted = !modelDir.exists() || modelDir.deleteRecursively()
            notify(if (archiveDeleted && extractedDeleted) "deleted" else "error", 0L,
                BibleKokoroModelCatalog.ARCHIVE_BYTES,
                if (archiveDeleted && extractedDeleted) null else "Kokoro model files could not be deleted.")
        }
    }

    private fun notify(state: String, downloaded: Long, total: Long, message: String?) {
        val detail = JSONObject().put("state", state).put("downloadedBytes", downloaded)
            .put("totalBytes", total).put("modelId", BibleKokoroModelCatalog.MODEL_ID)
        if (message != null) detail.put("message", message)
        val script = "window.dispatchEvent(new CustomEvent('ecclesia-kokoro-model-state',{detail:$detail}));"
        webViewProvider()?.post { webViewProvider()?.evaluateJavascript(script, null) }
    }

    fun shutdown() {
        pauseRequested = true
        manager.pause()
        executor.shutdownNow()
    }
}
