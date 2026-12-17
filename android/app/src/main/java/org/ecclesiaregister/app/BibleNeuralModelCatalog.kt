package org.ecclesiaregister.app

/**
 * Immutable provenance for the optional tiny-voca English narrator.
 *
 * The model is downloaded separately from the APK. Keep the exact revision,
 * byte count and digest together; never replace these with a floating URL.
 * tiny-voca is English-only and does not replace the Twi/system-TTS fallback.
 */
object BibleNeuralModelCatalog {
    const val MODEL_ID = "tiny-voca-en-q8-js-v1"
    const val MODEL_FILE = "tiny-voca-js.gguf"
    const val MODEL_BYTES = 7_988_384L
    const val MODEL_SHA256 = "8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653"
    const val MODEL_URL =
        "https://huggingface.co/n4ze3m/tiny-voca/resolve/1e73262226dbf4ef02e9df277e81aaa1db5ce16c/gguf/tiny-voca-js.gguf"
    const val SOURCE_REVISION = "8ecb8f250ef9a7fea00a885662b80053e9de81ed"
    const val MODEL_REVISION = "1e73262226dbf4ef02e9df277e81aaa1db5ce16c"
    const val ATTRIBUTION = "tiny-voca by Muhammed Nazeem; Apache-2.0. CMU dictionary notice and Apache-2.0 homograph-data notice must be retained."

    val spec = BibleNeuralModelManager.ModelSpec(
        id = MODEL_ID,
        fileName = MODEL_FILE,
        downloadUrl = MODEL_URL,
        expectedBytes = MODEL_BYTES,
        sha256 = MODEL_SHA256
    )

    val voices = listOf("F2", "M2")
}
