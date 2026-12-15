package org.ecclesiaregister.app

import android.app.Activity
import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import java.io.ByteArrayOutputStream
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * Offline Whisper model bridge. Model URLs are pinned to an immutable upstream
 * revision and every downloaded model is checked against its expected size and
 * SHA-256 before it can be used by the native recognizer.
 */
class SpeechNativeBridge(
    private val activity: Activity,
    private val webViewProvider: () -> WebView?
) {
    private data class ModelSpec(val url: String, val bytes: Long, val sha256: String)

    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(5, TimeUnit.MINUTES)
        .callTimeout(30, TimeUnit.MINUTES)
        .build()

    private val modelDir get() = File(activity.filesDir, "speech-models").apply { mkdirs() }

    // Pinned to whisper.cpp model revision 5359861c739e955e79d9a303bcbc70fb988958b1.
    private val models = mapOf(
        "whisper-tiny" to ModelSpec(
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny.bin",
            77691713L,
            "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21"
        ),
        "whisper-base" to ModelSpec(
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin",
            147951465L,
            "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe"
        ),
        "whisper-small" to ModelSpec(
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small.bin",
            487601967L,
            "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b"
        )
    )

    private data class RecordingSession(
        val requestId: String,
        val modelId: String,
        val language: String,
        val recorder: AudioRecord,
        @Volatile var stopRequested: Boolean = false,
        @Volatile var paused: Boolean = false,
        val pcm: ByteArrayOutputStream = ByteArrayOutputStream()
    )

    private val recordingLock = Any()
    private var activeRecording: RecordingSession? = null
    private val sampleRate = 16_000
    private val maxRecordingBytes = sampleRate * 2 * 300 // five minutes, mono PCM16

    @JavascriptInterface
    fun startRecording(requestId: String, modelId: String, language: String) {
        if (!requestId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) {
            notifyCaptureState(requestId, false, "Invalid recording request.")
            return
        }
        synchronized(recordingLock) {
            if (activeRecording != null) {
                notifyCaptureState(requestId, false, "A recording is already active.")
                return
            }
        }
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            notifyCaptureState(requestId, false, "Android microphone permission is not granted.")
            return
        }
        val spec = models[modelId]
        if (spec == null || !isVerifiedModel(File(modelDir, "$modelId.bin"), spec)) {
            notifyCaptureState(requestId, false, "The selected Whisper model is not downloaded and verified.")
            return
        }
        if (!nativeReady) {
            notifyCaptureState(requestId, false, "The native Whisper engine could not be loaded.")
            return
        }

        Thread {
            var audioRecord: AudioRecord? = null
            var captureStarted = false
            var limitReached = false
            try {
                val minBuffer = AudioRecord.getMinBufferSize(
                    sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
                )
                if (minBuffer <= 0) throw IllegalStateException("Android could not configure 16 kHz microphone audio (code $minBuffer).")
                val bufferSize = maxOf(minBuffer * 2, 4096)
                val sources = listOf(MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC)
                for (source in sources) {
                    val candidate = AudioRecord(
                        source, sampleRate, AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT, bufferSize
                    )
                    if (candidate.state == AudioRecord.STATE_INITIALIZED) {
                        audioRecord = candidate
                        break
                    }
                    candidate.release()
                }
                val recorder = audioRecord ?: throw IllegalStateException("Android AudioRecord could not initialize the microphone.")
                val session = RecordingSession(requestId, modelId, language, recorder)
                synchronized(recordingLock) {
                    if (activeRecording != null) throw IllegalStateException("Another recording started first.")
                    activeRecording = session
                }
                recorder.startRecording()
                if (recorder.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
                    throw IllegalStateException("Android microphone did not enter recording state.")
                }
                notifyCaptureState(requestId, true, null)
                captureStarted = true

                // Whisper is not a token-streaming recognizer. Process short microphone
                // windows while recording so the UI can show incremental local results.
                val partialWorker = Thread {
                    var processedBytes = 0
                    var partialFailureReported = false
                    while (true) {
                        if (session.paused) {
                            try { Thread.sleep(250) } catch (_: InterruptedException) { break }
                            continue
                        }
                        try { Thread.sleep(1000) } catch (_: InterruptedException) { break }
                        if (session.paused) continue
                        val snapshot = synchronized(session.pcm) { session.pcm.toByteArray() }
                        val newBytes = snapshot.size - processedBytes
                        val shouldFlush = session.stopRequested && newBytes >= sampleRate * 2 * 2
                        if (newBytes >= sampleRate * 2 * 4 || shouldFlush) {
                            val startByte = maxOf(0, processedBytes - sampleRate * 2) // one-second overlap
                            val chunk = snapshot.copyOfRange(startByte, snapshot.size)
                            if (chunk.size >= sampleRate * 2 * 2) {
                                val partialWav = File(activity.cacheDir, "native-partial-$requestId-$processedBytes.wav")
                                try {
                                    writePcmWav(partialWav, chunk)
                                    val partial = nativeTranscribe(
                                        File(modelDir, "$modelId.bin").absolutePath,
                                        partialWav.absolutePath,
                                        language,
                                        2
                                    )
                                    if (!partial.startsWith("ERROR:") && partial.isNotBlank()) {
                                        notifyPartial(requestId, partial.trim())
                                    } else if (partial.startsWith("ERROR:") && !partialFailureReported) {
                                        partialFailureReported = true
                                        notifyPartialError(requestId, partial.removePrefix("ERROR:").trim())
                                    }
                                } catch (error: Exception) {
                                    // A partial window must never interrupt the main recording,
                                    // but its failure should be visible to the secretary.
                                    if (!partialFailureReported) {
                                        partialFailureReported = true
                                        notifyPartialError(requestId, error.message ?: "Live transcription window failed.")
                                    }
                                } finally {
                                    partialWav.delete()
                                }
                            }
                            processedBytes = snapshot.size
                        }
                        if (session.stopRequested) break
                    }
                }
                partialWorker.start()

                val buffer = ByteArray(8192)
                while (!session.stopRequested) {
                    if (session.paused) {
                        try { Thread.sleep(100) } catch (_: InterruptedException) { break }
                        continue
                    }
                    val count = recorder.read(buffer, 0, buffer.size, AudioRecord.READ_BLOCKING)
                    // Preserve any final samples returned while a pause is being requested.
                    if (count > 0) {
                        var reachedLimit = false
                        synchronized(session.pcm) {
                            if (session.pcm.size() + count > maxRecordingBytes) {
                                // Stop cleanly and transcribe the audio already captured instead
                                // of throwing away the entire five-minute recording.
                                limitReached = true
                                session.stopRequested = true
                                reachedLimit = true
                            } else {
                                session.pcm.write(buffer, 0, count)
                            }
                        }
                        if (reachedLimit) {
                            try { recorder.stop() } catch (_: Exception) {}
                            break
                        }
                    } else if (count < 0 && count != AudioRecord.ERROR_INVALID_OPERATION && !session.paused) {
                        throw IllegalStateException("Android microphone read failed (code $count).")
                    }
                }
                try {
                    if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) recorder.stop()
                } catch (_: IllegalStateException) { /* stopRecording may already have stopped the recorder */ }
                partialWorker.join()
                val pcmBytes = synchronized(session.pcm) { session.pcm.toByteArray() }
                if (pcmBytes.isEmpty()) throw IllegalStateException("No audio samples were captured.")
                val wav = File(activity.cacheDir, "native-speech-$requestId.wav")
                try {
                    writePcmWav(wav, pcmBytes)
                    val transcript = nativeTranscribe(
                        File(modelDir, "$modelId.bin").absolutePath, wav.absolutePath, language, 2
                    )
                    if (transcript.startsWith("ERROR:")) throw IllegalStateException(transcript.removePrefix("ERROR:").trim())
                    notifyTranscript(requestId, true, transcript, if (limitReached) "Five-minute section limit reached. This section was transcribed; start a new section to continue." else null)
                } finally {
                    wav.delete()
                }
            } catch (error: Exception) {
                val message = error.message ?: "Native recording or transcription failed."
                if (captureStarted) notifyTranscript(requestId, false, null, message)
                else notifyCaptureState(requestId, false, message)
            } finally {
                try { audioRecord?.let { if (it.recordingState == AudioRecord.RECORDSTATE_RECORDING) it.stop(); it.release() } } catch (_: Exception) {}
                synchronized(recordingLock) { if (activeRecording?.requestId == requestId) activeRecording = null }
            }
        }.start()
    }

    @JavascriptInterface
    fun stopRecording(requestId: String) {
        val session = synchronized(recordingLock) { activeRecording }
        if (session == null || session.requestId != requestId) {
            notifyTranscript(requestId, false, null, "There is no active recording to stop.")
            return
        }
        session.stopRequested = true
        try { session.recorder.stop() } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun pauseRecording(requestId: String) {
        val session = synchronized(recordingLock) { activeRecording }
        if (session == null || session.requestId != requestId || session.stopRequested || session.paused) return
        session.paused = true
        try { session.recorder.stop() } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun resumeRecording(requestId: String) {
        val session = synchronized(recordingLock) { activeRecording }
        if (session == null || session.requestId != requestId || session.stopRequested || !session.paused) return
        try {
            session.recorder.startRecording()
            session.paused = false
        } catch (error: Exception) {
            session.paused = false
            notifyTranscript(requestId, false, null, error.message ?: "Could not resume microphone recording.")
        }
    }

    fun stopActiveRecording() {
        val session = synchronized(recordingLock) { activeRecording }
        if (session != null) {
            session.stopRequested = true
            try { session.recorder.stop() } catch (_: Exception) {}
        }
    }

    private fun writePcmWav(file: File, pcm: ByteArray) {
        val dataLength = pcm.size
        FileOutputStream(file).use { out ->
            val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
            header.put("RIFF".toByteArray(Charsets.US_ASCII))
            header.putInt(36 + dataLength)
            header.put("WAVE".toByteArray(Charsets.US_ASCII))
            header.put("fmt ".toByteArray(Charsets.US_ASCII))
            header.putInt(16)
            header.putShort(1)
            header.putShort(1)
            header.putInt(sampleRate)
            header.putInt(sampleRate * 2)
            header.putShort(2)
            header.putShort(16)
            header.put("data".toByteArray(Charsets.US_ASCII))
            header.putInt(dataLength)
            out.write(header.array())
            out.write(pcm)
        }
    }

    private fun notifyPartial(requestId: String, transcript: String) {
        val payload = JSONObject().put("requestId", requestId).put("transcript", transcript)
        notifyJs("window.__ecclesiaSpeechPartial", payload)
    }

    private fun notifyPartialError(requestId: String, error: String) {
        val payload = JSONObject().put("requestId", requestId).put("error", error)
        notifyJs("window.__ecclesiaSpeechPartialError", payload)
    }

    private fun notifyCaptureState(requestId: String, ok: Boolean, error: String?) {
        val payload = JSONObject().put("requestId", requestId).put("ok", ok)
        if (error != null) payload.put("error", error)
        notifyJs("window.__ecclesiaSpeechCaptureState", payload)
    }

    private val activeDownloads = ConcurrentHashMap.newKeySet<String>()
    private val nativeReady = try {
        System.loadLibrary("whisper_jni")
        true
    } catch (_: UnsatisfiedLinkError) {
        false
    }

    @JavascriptInterface
    fun getModelStatus(): String = JSONObject().apply {
        models.forEach { (id, spec) ->
            put(id, isVerifiedModel(File(modelDir, "$id.bin"), spec))
        }
        put("engineReady", nativeReady)
    }.toString()

    @JavascriptInterface
    fun downloadModel(modelId: String) {
        startModelDownload(modelId, force = false)
    }

    @JavascriptInterface
    fun redownloadModel(modelId: String) {
        startModelDownload(modelId, force = true)
    }

    private fun startModelDownload(modelId: String, force: Boolean) {
        val spec = models[modelId]
        if (spec == null) {
            notifyModel(modelId, false, "Unknown speech model.")
            return
        }
        if (!activeDownloads.add(modelId)) {
            notifyModel(modelId, false, "This model is already downloading.")
            return
        }

        Thread {
            val target = File(modelDir, "$modelId.bin")
            val temp = File(modelDir, "$modelId.download")
            try {
                if (!force && isVerifiedModel(target, spec)) {
                    notifyModel(modelId, true, null)
                    return@Thread
                }
                temp.delete()
                val request = Request.Builder().url(spec.url).get().build()
                client.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) {
                        throw IllegalStateException("Model download failed: HTTP ${response.code}")
                    }
                    val body = response.body ?: throw IllegalStateException("Empty model response")
                    if (body.contentLength() >= 0 && body.contentLength() != spec.bytes) {
                        throw IllegalStateException("Model size does not match the verified release.")
                    }

                    val digest = MessageDigest.getInstance("SHA-256")
                    var total = 0L
                    var lastProgress = -1
                    body.byteStream().use { input ->
                        temp.outputStream().buffered().use { output ->
                            val buffer = ByteArray(1024 * 1024)
                            while (true) {
                                val count = input.read(buffer)
                                if (count < 0) break
                                total += count
                                val percent = ((total * 100L) / spec.bytes).toInt().coerceIn(0, 100)
                                if (percent != lastProgress) {
                                    lastProgress = percent
                                    notifyModelProgress(modelId, percent)
                                }
                                if (total > spec.bytes) {
                                    throw IllegalStateException("Downloaded model is larger than expected.")
                                }
                                digest.update(buffer, 0, count)
                                output.write(buffer, 0, count)
                            }
                        }
                    }
                    val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
                    if (total != spec.bytes || !actualHash.equals(spec.sha256, ignoreCase = true)) {
                        throw IllegalStateException("Model integrity check failed; the incomplete download was rejected.")
                    }
                }

                if (target.exists() && !target.delete()) {
                    throw IllegalStateException("Could not replace the previous model file.")
                }
                if (!temp.renameTo(target)) {
                    throw IllegalStateException("Could not save the verified model.")
                }
                notifyModel(modelId, true, null)
            } catch (error: Exception) {
                temp.delete()
                notifyModel(modelId, false, error.message ?: "Model download failed.")
            } finally {
                activeDownloads.remove(modelId)
            }
        }.start()
    }

    @JavascriptInterface
    fun transcribeWav(audioBase64: String, modelId: String, language: String, requestId: String) {
        if (!requestId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) {
            notifyTranscript(requestId, false, null, "Invalid transcription request.")
            return
        }
        Thread {
            val wav = File(activity.cacheDir, "speech-$requestId.wav")
            try {
                val spec = models[modelId] ?: throw IllegalArgumentException("Unknown speech model.")
                if (audioBase64.length > 100_000_000) {
                    throw IllegalArgumentException("Recording is too long. Please dictate a shorter section.")
                }
                if (!nativeReady) throw IllegalStateException("Offline Whisper engine failed to load on this device.")
                val model = File(modelDir, "$modelId.bin")
                if (!isVerifiedModel(model, spec)) {
                    throw IllegalStateException("The selected speech model is missing or failed its integrity check. Download it again.")
                }
                wav.writeBytes(Base64.decode(audioBase64, Base64.DEFAULT))
                val transcript = nativeTranscribe(model.absolutePath, wav.absolutePath, language, 2)
                if (transcript.startsWith("ERROR:")) {
                    throw IllegalStateException(transcript.removePrefix("ERROR:").trim())
                }
                notifyTranscript(requestId, true, transcript, null)
            } catch (error: Exception) {
                notifyTranscript(requestId, false, null, error.message ?: "Transcription failed.")
            } finally {
                wav.delete()
            }
        }.start()
    }

    private fun isVerifiedModel(file: File, spec: ModelSpec): Boolean {
        if (!file.isFile || file.length() != spec.bytes) {
            if (file.exists()) file.delete()
            return false
        }
        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            FileInputStream(file).buffered().use { input ->
                val buffer = ByteArray(1024 * 1024)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    digest.update(buffer, 0, count)
                }
            }
            val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
            val valid = actualHash.equals(spec.sha256, ignoreCase = true)
            if (!valid) file.delete()
            valid
        } catch (_: Exception) {
            file.delete()
            false
        }
    }

    private fun notifyModelProgress(modelId: String, percent: Int) {
        val payload = JSONObject().put("modelId", modelId).put("percent", percent)
        notifyJs("window.__ecclesiaSpeechModelProgress", payload)
    }

    private fun notifyModel(modelId: String, ok: Boolean, error: String?) {
        val payload = JSONObject().put("modelId", modelId).put("ok", ok)
        if (error != null) payload.put("error", error)
        notifyJs("window.__ecclesiaSpeechModelResult", payload)
    }

    private fun notifyTranscript(requestId: String, ok: Boolean, transcript: String?, error: String?) {
        val payload = JSONObject().put("requestId", requestId).put("ok", ok)
        if (transcript != null) payload.put("transcript", transcript)
        if (error != null) payload.put("error", error)
        notifyJs("window.__ecclesiaSpeechResult", payload)
    }

    private fun notifyJs(function: String, payload: JSONObject) {
        val safe = JSONObject.quote(payload.toString())
        activity.runOnUiThread {
            webViewProvider()?.evaluateJavascript("$function && $function($safe)", null)
        }
    }

    private external fun nativeTranscribe(modelPath: String, wavPath: String, language: String, threads: Int): String
}
