package org.ecclesiaregister.app

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.StatFs
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * App-private, checksum-verified model installer for optional offline Bible narration.
 *
 * Call install() from a background worker/thread. Calling pause() cancels the active
 * HTTP request but deliberately keeps the .part file; calling install() again resumes
 * with an HTTP Range request when the server supports it.
 *
 * No model URL or voice is bundled here. A model may only be installed when its
 * immutable manifest (HTTPS URL, exact byte count and SHA-256) has been reviewed.
 */
class BibleNeuralModelManager(context: Context) {
    data class ModelSpec(
        val id: String,
        val fileName: String,
        val downloadUrl: String,
        val expectedBytes: Long,
        val sha256: String
    )

    data class InstallResult(
        val installedFile: File,
        val resumedFromBytes: Long,
        val totalBytes: Long
    )

    fun interface ProgressListener {
        fun onProgress(downloadedBytes: Long, totalBytes: Long)
    }

    private val appContext = context.applicationContext
    private val modelRoot = File(appContext.filesDir, "bible-neural-models")
    private val http = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .callTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    @Volatile private var activeCall: okhttp3.Call? = null

    @Synchronized
    @Throws(IOException::class, SecurityException::class)
    fun install(
        spec: ModelSpec,
        allowMobileData: Boolean = false,
        progress: ProgressListener? = null
    ): InstallResult {
        validate(spec)
        if (!hasAllowedNetwork(allowMobileData)) {
            throw IOException(
                if (allowMobileData) "A network connection is required."
                else "Model downloads are Wi-Fi only. Enable mobile-data downloads explicitly to continue."
            )
        }

        if (!modelRoot.exists() && !modelRoot.mkdirs()) {
            throw IOException("Could not create the private model folder.")
        }

        val destination = File(modelRoot, spec.fileName)
        val partial = File(modelRoot, "${spec.fileName}.part")
        if (destination.isFile && destination.length() == spec.expectedBytes &&
            sha256(destination).equals(spec.sha256, ignoreCase = true)
        ) {
            return InstallResult(destination, spec.expectedBytes, spec.expectedBytes)
        }

        if (destination.exists() && !destination.delete()) {
            throw IOException("Could not replace the previous model file.")
        }

        var offset = if (partial.isFile) partial.length() else 0L
        if (offset == spec.expectedBytes && partial.isFile) {
            if (sha256(partial).equals(spec.sha256, ignoreCase = true)) {
                if (!partial.renameTo(destination)) {
                    throw IOException("Verified model could not be moved into its installed location.")
                }
                return InstallResult(destination, offset, spec.expectedBytes)
            }
            if (!partial.delete()) throw IOException("Invalid completed partial model could not be cleared.")
            offset = 0L
        }
        if (offset > spec.expectedBytes) {
            if (!partial.delete()) throw IOException("Invalid partial model could not be cleared.")
            offset = 0L
        }
        val available = StatFs(modelRoot.absolutePath).availableBytes
        val remainingWithReserve = (spec.expectedBytes - offset).coerceAtLeast(0L) + 8L * 1024L * 1024L
        if (available < remainingWithReserve) {
            throw IOException("Not enough free storage to install this model safely.")
        }

        val requestBuilder = Request.Builder().url(spec.downloadUrl).get()
        if (offset > 0L) requestBuilder.header("Range", "bytes=$offset-")
        val call = http.newCall(requestBuilder.build())
        activeCall = call
        try {
            call.execute().use { response ->
                if (offset > 0L && response.code == 200) {
                    // Server ignored Range: restart cleanly rather than corrupting the file.
                    if (!partial.delete()) throw IOException("Could not restart the model download.")
                    offset = 0L
                } else if (offset > 0L && response.code != 206) {
                    throw IOException("The model server did not support a safe resume (HTTP ${response.code}).")
                } else if (offset == 0L && response.code != 200) {
                    throw IOException("Model download failed or returned an unexpected partial response (HTTP ${response.code}).")
                }

                if (offset > 0L) {
                    val rangeStart = Regex("^bytes (\\d+)-").find(response.header("Content-Range").orEmpty())
                        ?.groupValues?.getOrNull(1)?.toLongOrNull()
                    if (rangeStart != offset) {
                        throw IOException("The model server returned an invalid resume range.")
                    }
                }

                val body = response.body ?: throw IOException("The model server returned an empty response.")
                val modeAppend = offset > 0L && response.code == 206
                body.byteStream().use { input ->
                    FileOutputStream(partial, modeAppend).use { output ->
                        val buffer = ByteArray(DEFAULT_BUFFER_SIZE * 8)
                        var downloaded = offset
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            output.write(buffer, 0, count)
                            downloaded += count
                            progress?.onProgress(downloaded, spec.expectedBytes)
                            if (downloaded > spec.expectedBytes) {
                                throw IOException("Downloaded model is larger than its verified manifest.")
                            }
                        }
                        output.fd.sync()
                    }
                }
            }
        } finally {
            if (activeCall === call) activeCall = null
        }

        if (!partial.isFile || partial.length() != spec.expectedBytes) {
            throw IOException("Model download is incomplete. Retry to resume it.")
        }
        val actualHash = sha256(partial)
        if (!actualHash.equals(spec.sha256, ignoreCase = true)) {
            partial.delete()
            throw IOException("Model checksum verification failed. The incomplete or altered file was rejected.")
        }
        if (!partial.renameTo(destination)) {
            throw IOException("Verified model could not be moved into its installed location.")
        }
        return InstallResult(destination, offset, spec.expectedBytes)
    }

    /** Cancels the current transfer and preserves its partial file for a later retry. */
    fun pause() {
        activeCall?.cancel()
    }

    fun installedModel(spec: ModelSpec): File? {
        return try {
            validate(spec)
            File(modelRoot, spec.fileName).takeIf {
                it.isFile && it.length() == spec.expectedBytes &&
                    sha256(it).equals(spec.sha256, ignoreCase = true)
            }
        } catch (_: Exception) {
            null
        }
    }

    fun deleteModel(spec: ModelSpec): Boolean {
        validate(spec)
        val installed = File(modelRoot, spec.fileName)
        val partial = File(modelRoot, "${spec.fileName}.part")
        val installedDeleted = !installed.exists() || installed.delete()
        val partialDeleted = !partial.exists() || partial.delete()
        return installedDeleted && partialDeleted
    }

    private fun hasAllowedNetwork(allowMobileData: Boolean): Boolean {
        val manager = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false
        val network = manager.activeNetwork ?: return false
        val capabilities = manager.getNetworkCapabilities(network) ?: return false
        if (!capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) ||
            !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        ) return false
        val onWifi = capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
        val onEthernet = capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
        val onCellular = capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
        return onWifi || onEthernet || (allowMobileData && onCellular)
    }

    private fun validate(spec: ModelSpec) {
        require(spec.id.matches(Regex("[a-zA-Z0-9._-]{1,80}"))) { "Invalid model identifier." }
        require(spec.fileName.matches(Regex("[a-zA-Z0-9._-]{1,120}")) &&
            !spec.fileName.endsWith(".part")
        ) { "Invalid model filename." }
        require(spec.downloadUrl.startsWith("https://", ignoreCase = true)) {
            "Model downloads must use HTTPS."
        }
        require(spec.expectedBytes > 0L) { "Invalid model size." }
        require(spec.sha256.matches(Regex("[a-fA-F0-9]{64}"))) { "A SHA-256 checksum is required." }
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered().use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE * 8)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
