package org.ecclesiaregister.app

/** Pinned, checksum-verified Kokoro multilingual English/Chinese model bundle. */
object BibleKokoroModelCatalog {
    const val MODEL_ID = "kokoro-multi-lang-v1-0-five-voices"
    const val ARCHIVE_FILE = "kokoro-multi-lang-v1_0.tar.bz2"
    const val ARCHIVE_BYTES = 349_886_476L
    const val ARCHIVE_SHA256 = "60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4"
    const val ARCHIVE_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2"
    const val MODEL_DIR = "kokoro-multi-lang-v1_0"

    val spec = BibleNeuralModelManager.ModelSpec(
        id = MODEL_ID,
        fileName = ARCHIVE_FILE,
        downloadUrl = ARCHIVE_URL,
        expectedBytes = ARCHIVE_BYTES,
        sha256 = ARCHIVE_SHA256
    )

    data class Voice(val id: String, val label: String, val speakerId: Int, val presentation: String)
    val voices = listOf(
        Voice("af_heart", "Heart · Female", 3, "female"),
        Voice("af_bella", "Bella · Female", 2, "female"),
        Voice("af_nicole", "Nicole · Female", 6, "female"),
        Voice("am_fenrir", "Fenrir · Male", 14, "male"),
        Voice("bf_emma", "Emma · Female", 21, "female")
    )
}
