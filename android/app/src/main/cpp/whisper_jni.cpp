#include <jni.h>
#include <android/log.h>
#include "whisper.h"
#include <cstdint>
#include <fstream>
#include <string>
#include <vector>
#include <mutex>

#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "EcclesiaWhisper", __VA_ARGS__)

static std::mutex g_whisper_mutex;
static whisper_context *g_whisper_context = nullptr;
static std::string g_whisper_model_path;

static uint32_t read_u32(std::ifstream &f) {
    unsigned char b[4]{}; f.read(reinterpret_cast<char*>(b), 4);
    return static_cast<uint32_t>(b[0]) | (static_cast<uint32_t>(b[1]) << 8) |
           (static_cast<uint32_t>(b[2]) << 16) | (static_cast<uint32_t>(b[3]) << 24);
}
static uint16_t read_u16(std::ifstream &f) {
    unsigned char b[2]{}; f.read(reinterpret_cast<char*>(b), 2);
    return static_cast<uint16_t>(b[0] | (b[1] << 8));
}

extern "C" JNIEXPORT jstring JNICALL
Java_org_ecclesiaregister_app_SpeechNativeBridge_nativeTranscribe(
    JNIEnv *env, jobject, jstring model_path, jstring wav_path, jstring language, jint threads) {
    const char *model = env->GetStringUTFChars(model_path, nullptr);
    const char *wav = env->GetStringUTFChars(wav_path, nullptr);
    const char *lang = env->GetStringUTFChars(language, nullptr);
    std::ifstream in(wav, std::ios::binary);
    if (!in) {
        env->ReleaseStringUTFChars(model_path, model); env->ReleaseStringUTFChars(wav_path, wav);
        env->ReleaseStringUTFChars(language, lang); return env->NewStringUTF("ERROR: Cannot open recorded audio.");
    }
    char riff[4], wave[4]; in.read(riff, 4); (void)read_u32(in); in.read(wave, 4);
    if (std::string(riff, 4) != "RIFF" || std::string(wave, 4) != "WAVE") {
        in.close(); env->ReleaseStringUTFChars(model_path, model); env->ReleaseStringUTFChars(wav_path, wav);
        env->ReleaseStringUTFChars(language, lang); return env->NewStringUTF("ERROR: Audio must be WAV.");
    }
    uint16_t format=0, channels=0, bits=0; uint32_t rate=0, data_size=0; std::streampos data_pos=0;
    while (in && !in.eof()) {
        char id[4]; in.read(id, 4); if (!in) break;
        uint32_t size=read_u32(in);
        if (std::string(id,4)=="fmt ") {
            format=read_u16(in); channels=read_u16(in); rate=read_u32(in);
            (void)read_u32(in); (void)read_u16(in); bits=read_u16(in);
            if (size>16) in.seekg(size-16, std::ios::cur);
        } else if (std::string(id,4)=="data") { data_size=size; data_pos=in.tellg(); break; }
        else in.seekg(size, std::ios::cur);
    }
    if (format!=1 || channels!=1 || bits!=16 || rate!=16000 || data_size==0) {
        env->ReleaseStringUTFChars(model_path, model); env->ReleaseStringUTFChars(wav_path, wav);
        env->ReleaseStringUTFChars(language, lang); return env->NewStringUTF("ERROR: Audio conversion failed; expected 16 kHz mono PCM WAV.");
    }
    std::vector<int16_t> pcm(data_size/2); in.seekg(data_pos); in.read(reinterpret_cast<char*>(pcm.data()), data_size);
    std::vector<float> samples(pcm.size());
    for (size_t i=0;i<pcm.size();++i) samples[i]=pcm[i]/32768.0f;
    // Keep the loaded model context alive between partial windows. Re-loading a
    // 75–488 MB model every few seconds makes live dictation unnecessarily slow.
    std::lock_guard<std::mutex> context_lock(g_whisper_mutex);
    if (g_whisper_context == nullptr || g_whisper_model_path != model) {
        if (g_whisper_context != nullptr) {
            whisper_free(g_whisper_context);
            g_whisper_context = nullptr;
        }
        g_whisper_context = whisper_init_from_file(model);
        g_whisper_model_path = model;
    }
    whisper_context *ctx = g_whisper_context;
    if (!ctx) {
        env->ReleaseStringUTFChars(model_path, model); env->ReleaseStringUTFChars(wav_path, wav);
        env->ReleaseStringUTFChars(language, lang); return env->NewStringUTF("ERROR: Whisper model could not be loaded.");
    }
    auto params=whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    params.n_threads=threads>0?threads:2; params.print_progress=false; params.print_realtime=false;
    params.print_timestamps=false; params.translate=false; params.no_context=true;
    const std::string language_code = (std::string(lang)=="en-GH" || std::string(lang)=="en-US") ? "en" : "auto";
    params.language=language_code.c_str();
    const int status=whisper_full(ctx, params, samples.data(), static_cast<int>(samples.size()));
    std::string result;
    if (status==0) for (int i=0;i<whisper_full_n_segments(ctx);++i) result += whisper_full_get_segment_text(ctx,i);
    // Cached context is intentionally retained for the next partial/final window.
    env->ReleaseStringUTFChars(model_path, model); env->ReleaseStringUTFChars(wav_path, wav);
    env->ReleaseStringUTFChars(language, lang);
    if (status!=0) result="ERROR: Whisper transcription failed.";
    return env->NewStringUTF(result.c_str());
}
