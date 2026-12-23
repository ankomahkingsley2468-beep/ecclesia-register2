package org.ecclesiaregister.app

import android.Manifest
import android.content.Context
import android.content.ContentValues
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.widget.Toast
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.ConsoleMessage
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.room.*
import androidx.work.*
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

@Entity(tableName = "members")
data class MemberEntity(
    @PrimaryKey val id: String,
    val churchId: String,
    val membershipNumber: String,
    val fullName: String,
    val phone: String,
    val community: String,
    val departmentName: String,
    val membershipStatus: String,
    val qrPayload: String,
    val version: Int,
    val syncStatus: String,
    val updatedAt: String
)

@Entity(tableName = "sync_queue")
data class SyncQueueEntity(
    @PrimaryKey val id: String,
    val churchId: String,
    val entityType: String,
    val entityId: String,
    val payloadJson: String,
    val status: String,
    val queuedAt: String
)

@Entity(tableName = "announcements")
data class AnnouncementEntity(
    @PrimaryKey val id: String,
    val churchId: String,
    val title: String,
    val body: String,
    val priority: String,
    val targetType: String,
    val deliveryStatus: String,
    val readAt: String,
    val publishedAt: String,
    val authorName: String,
    val updatedAt: String
)

@Dao
interface ChurchDao {
    @Query("SELECT * FROM members WHERE churchId = :churchId ORDER BY fullName ASC")
    suspend fun getMembers(churchId: String): List<MemberEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMember(member: MemberEntity)

    @Query("SELECT * FROM sync_queue WHERE status = 'pending'")
    suspend fun getPendingSync(): List<SyncQueueEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueueSync(item: SyncQueueEntity)

    @Query("DELETE FROM sync_queue WHERE id = :id")
    suspend fun markSynced(id: String)

    @Query("SELECT * FROM announcements WHERE churchId = :churchId ORDER BY publishedAt DESC")
    suspend fun getAnnouncements(churchId: String): List<AnnouncementEntity>

    @Query("SELECT * FROM announcements WHERE id = :id AND churchId = :churchId LIMIT 1")
    suspend fun getAnnouncementById(churchId: String, id: String): AnnouncementEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAnnouncement(announcement: AnnouncementEntity)

    @Query("UPDATE announcements SET deliveryStatus = 'read', readAt = :readAt, updatedAt = :readAt WHERE id = :id AND churchId = :churchId")
    suspend fun markAnnouncementRead(churchId: String, id: String, readAt: String)
}

@Database(
    entities = [MemberEntity::class, SyncQueueEntity::class, AnnouncementEntity::class],
    version = 3,
    exportSchema = true
)
abstract class EcclesiaLocalDatabase : RoomDatabase() {
    abstract fun churchDao(): ChurchDao

    companion object {
        @Volatile
        private var INSTANCE: EcclesiaLocalDatabase? = null

        val MIGRATION_1_2 = object : androidx.room.migration.Migration(1, 2) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE members ADD COLUMN community TEXT NOT NULL DEFAULT ''")
            }
        }

        val MIGRATION_2_3 = object : androidx.room.migration.Migration(2, 3) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS announcements (
                        id TEXT NOT NULL PRIMARY KEY,
                        churchId TEXT NOT NULL,
                        title TEXT NOT NULL,
                        body TEXT NOT NULL,
                        priority TEXT NOT NULL,
                        targetType TEXT NOT NULL,
                        deliveryStatus TEXT NOT NULL,
                        readAt TEXT NOT NULL,
                        publishedAt TEXT NOT NULL,
                        authorName TEXT NOT NULL,
                        updatedAt TEXT NOT NULL
                    )
                    """.trimIndent()
                )
            }
        }

        fun getInstance(context: Context): EcclesiaLocalDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    EcclesiaLocalDatabase::class.java,
                    "ecclesia_local.db"
                )
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}

class SyncWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
        val sessionToken = prefs.getString(ChurchMessagingService.KEY_SESSION_TOKEN, "") ?: ""
        val activeChurchId = prefs.getString(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID, "") ?: ""
        val baseUrl = ChurchMessagingService.resolveApiBaseUrl(applicationContext)
        if (sessionToken.isBlank() || activeChurchId.isBlank() || !ChurchMessagingService.isValidBackendUrl(baseUrl)) {
            return Result.success()
        }

        val db = EcclesiaLocalDatabase.getInstance(applicationContext)
        val dao = db.churchDao()
        val client = OkHttpClient()

        return try {
            // 1. Register cached or active FCM token cleanly if available
            val cachedFcmToken = prefs.getString(ChurchMessagingService.KEY_FCM_TOKEN, "") ?: ""
            if (cachedFcmToken.isNotBlank()) {
                ChurchMessagingService.registerTokenWithServer(
                    apiBaseUrl = baseUrl,
                    sessionToken = sessionToken,
                    fcmToken = cachedFcmToken,
                    deviceLabel = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
                )
            }

            // 2. Push queued offline mutations (announcements, announcement reads, etc.)
            val pending = dao.getPendingSync().filter { it.churchId == activeChurchId }
            if (pending.isNotEmpty()) {
                val arr = JSONArray()
                for (item in pending) {
                    arr.put(JSONObject().apply {
                        put("id", item.id)
                        put("churchId", item.churchId)
                        put("entityType", item.entityType)
                        put("entityId", item.entityId)
                        put("operation", "upsert")
                        put("payload", JSONObject(item.payloadJson))
                        put("version", 1)
                    })
                }
                val pushBody = JSONObject().put("items", arr).toString()
                val pushReq = Request.Builder()
                    .url("$baseUrl/api/sync/push")
                    .addHeader("Authorization", "Bearer $sessionToken")
                    .post(pushBody.toRequestBody("application/json".toMediaType()))
                    .build()
                client.newCall(pushReq).execute().use { resp ->
                    if (resp.code == 401 || resp.code == 403) {
                        return Result.failure()
                    }
                    if (resp.isSuccessful) {
                        val pushJson = JSONObject(resp.body?.string() ?: "{}")
                        val resultsArr = pushJson.optJSONArray("results") ?: JSONArray()
                        for (i in 0 until resultsArr.length()) {
                            val r = resultsArr.getJSONObject(i)
                            if (r.optString("status") == "synced") {
                                dao.markSynced(r.optString("id"))
                            }
                        }
                    }
                }
            }

            // 3. Pull church-scoped workspace members + announcements and cache offline
            val wsReq = Request.Builder()
                .url("$baseUrl/api/workspace")
                .addHeader("Authorization", "Bearer $sessionToken")
                .get()
                .build()
            client.newCall(wsReq).execute().use { resp ->
                if (resp.code == 401 || resp.code == 403) return Result.failure()
                if (!resp.isSuccessful) return Result.retry()

                val json = JSONObject(resp.body?.string() ?: "{}")
                val churchObj = json.optJSONObject("church")
                val churchName = churchObj?.optString("name", "") ?: ""
                if (churchName.isNotBlank()) {
                    prefs.edit()
                        .putString(ChurchMessagingService.KEY_ACTIVE_CHURCH_NAME, churchName)
                        .putString(ChurchMessagingService.KEY_LAST_SYNC_AT, ChurchMessagingService.isoUtcTimestamp())
                        .apply()
                }

                val membersArr = json.optJSONArray("members") ?: JSONArray()
                for (i in 0 until membersArr.length()) {
                    val m = membersArr.getJSONObject(i)
                    if (m.optString("churchId") != activeChurchId) continue
                    dao.upsertMember(
                        MemberEntity(
                            id = m.optString("id"),
                            churchId = activeChurchId,
                            membershipNumber = m.optString("membershipNumber"),
                            fullName = m.optString("fullName"),
                            phone = m.optString("phone"),
                            community = m.optString("community"),
                            departmentName = m.optString("departmentName"),
                            membershipStatus = m.optString("membershipStatus", "Active"),
                            qrPayload = m.optString("qrPayload"),
                            version = m.optInt("version", 1),
                            syncStatus = "synced",
                            updatedAt = m.optString("updatedAt")
                        )
                    )
                }

                val anns = json.optJSONArray("announcements") ?: JSONArray()
                val deliveries = json.optJSONArray("announcementDeliveries") ?: JSONArray()
                val deliveryStatusByAnnId = mutableMapOf<String, Pair<String, String>>()
                for (i in 0 until deliveries.length()) {
                    val d = deliveries.getJSONObject(i)
                    if (d.optString("churchId") == activeChurchId) {
                        deliveryStatusByAnnId[d.optString("announcementId")] =
                            d.optString("deliveryStatus", "delivered_in_app") to d.optString("readAt", "")
                    }
                }

                for (i in 0 until anns.length()) {
                    val a = anns.getJSONObject(i)
                    if (a.optString("churchId") != activeChurchId) continue
                    val annId = a.optString("id")
                    val existing = dao.getAnnouncementById(activeChurchId, annId)
                    val pair = deliveryStatusByAnnId[annId]
                    val status = if (existing?.deliveryStatus == "read") {
                        "read"
                    } else {
                        pair?.first ?: "delivered_in_app"
                    }
                    val readAt = existing?.readAt?.takeIf { it.isNotBlank() } ?: (pair?.second ?: "")
                    val entity = AnnouncementEntity(
                        id = annId,
                        churchId = activeChurchId,
                        title = a.optString("title"),
                        body = a.optString("body"),
                        priority = a.optString("priority", "normal"),
                        targetType = a.optString("targetType", "all"),
                        deliveryStatus = status,
                        readAt = readAt,
                        publishedAt = a.optString("publishedAt"),
                        authorName = a.optString("authorName"),
                        updatedAt = a.optString("updatedAt")
                    )
                    dao.upsertAnnouncement(entity)

                    if (existing == null && status != "read") {
                        val notifTitle = if (churchName.isNotBlank()) "$churchName: ${entity.title}" else entity.title
                        ChurchMessagingService.notifyAnnouncement(
                            context = applicationContext,
                            activeChurchId = activeChurchId,
                            payloadChurchId = activeChurchId,
                            announcementId = entity.id,
                            title = notifTitle,
                            body = entity.body,
                            priority = entity.priority
                        )
                    }
                }
            }
            Result.success()
        } catch (_: Exception) {
            // Preserve offline state and retry automatically once network returns
            Result.retry()
        }
    }
}

private data class AndroidSessionState(
    val sessionToken: String = "",
    val activeChurchId: String = "",
    val churchName: String = "",
    val userName: String = "",
    val userEmail: String = "",
    val userRole: String = "",
    val apiBaseUrl: String = "",
    val lastSyncAt: String = ""
)

private fun readAndroidSession(context: Context): AndroidSessionState {
    val prefs = context.getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
    return AndroidSessionState(
        sessionToken = prefs.getString(ChurchMessagingService.KEY_SESSION_TOKEN, "") ?: "",
        activeChurchId = prefs.getString(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID, "") ?: "",
        churchName = prefs.getString(ChurchMessagingService.KEY_ACTIVE_CHURCH_NAME, "") ?: "",
        userName = prefs.getString(ChurchMessagingService.KEY_USER_NAME, "") ?: "",
        userEmail = prefs.getString(ChurchMessagingService.KEY_USER_EMAIL, "") ?: "",
        userRole = prefs.getString(ChurchMessagingService.KEY_USER_ROLE, "") ?: "",
        apiBaseUrl = ChurchMessagingService.resolveApiBaseUrl(context),
        lastSyncAt = prefs.getString(ChurchMessagingService.KEY_LAST_SYNC_AT, "") ?: ""
    )
}

class MainActivity : ComponentActivity() {
    private var webView: WebView? = null
    private val speechNativeBridge: SpeechNativeBridge by lazy(LazyThreadSafetyMode.NONE) {
        SpeechNativeBridge(this) { webView }
    }
    private val bibleTtsBridge: BibleTtsNativeBridge by lazy(LazyThreadSafetyMode.NONE) {
        BibleTtsNativeBridge(this) { webView }
    }
    private val bibleNeuralModelBridge: BibleNeuralModelBridge by lazy(LazyThreadSafetyMode.NONE) {
        BibleNeuralModelBridge(this) { webView }
    }
    private val bibleKokoroModelBridge: BibleKokoroModelBridge by lazy(LazyThreadSafetyMode.NONE) {
        BibleKokoroModelBridge(this) { webView }
    }
    private val bibleKokoroTtsBridge: BibleKokoroTtsBridge by lazy(LazyThreadSafetyMode.NONE) {
        BibleKokoroTtsBridge(this) { webView }
    }
    private var pendingAnnouncementOpen = false
    private var pendingRouteQuery: String? = null

    private val requestPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    // Handles both microphone dictation and camera capture requests from the trusted local app origin.
    private var pendingWebPermission: PermissionRequest? = null
    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null

    private val webMediaPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val request = pendingWebPermission
        pendingWebPermission = null
        if (request != null && request.origin.host == "appassets.androidplatform.net") {
            val allowed = request.resources.filter { resource ->
                when (resource) {
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                        grants[Manifest.permission.RECORD_AUDIO] == true ||
                            ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                        grants[Manifest.permission.CAMERA] == true ||
                            ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                    else -> false
                }
            }
            if (allowed.isNotEmpty()) request.grant(allowed.toTypedArray()) else request.deny()
        } else {
            request?.deny()
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri ->
        pendingFileChooser?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        pendingFileChooser = null
    }

    private val ecclesiaDocumentsBridge by lazy { EcclesiaDocumentsBridge() }

    private val localAppUrl = "https://appassets.androidplatform.net/assets/www/index.html"

    inner class EcclesiaJavascriptBridge {
        @JavascriptInterface
        fun request(requestId: String, path: String, method: String, headersJson: String, body: String) {
            if (!requestId.matches(Regex("[0-9]{1,12}"))) return
            if (!path.startsWith("/api/") || path.contains("..") || path.contains("\\") || path.contains("#") || path.contains('\n')) {
                deliverApiResponse(requestId.toLong(), 400, "{\"error\":\"Invalid API path.\"}")
                return
            }
            val verb = method.uppercase()
            if (verb !in setOf("GET", "POST", "PUT", "PATCH", "DELETE")) {
                deliverApiResponse(requestId.toLong(), 405, JSONObject().put("error", "Unsupported API method.").toString())
                return
            }
            if (body.length > 5_000_000) {
                deliverApiResponse(requestId.toLong(), 413, JSONObject().put("error", "Request body is too large.").toString())
                return
            }
            val apiUrl = BuildConfig.API_BASE_URL.trim().trimEnd('/')
            if (!ChurchMessagingService.isValidBackendUrl(apiUrl)) {
                deliverApiResponse(requestId.toLong(), 503, "{\"error\":\"Backend URL is unavailable.\"}")
                return
            }
            Thread {
                try {
                    val headerJson = JSONObject(headersJson.ifBlank { "{}" })
                    val builder = Request.Builder().url(apiUrl + path)
                    val keys = headerJson.keys()
                    val allowedHeaders = setOf("authorization", "content-type", "accept", "x-requested-with")
                    while (keys.hasNext()) {
                        val key = keys.next()
                        if (key.lowercase() in allowedHeaders) {
                            builder.header(key, headerJson.optString(key))
                        }
                    }
                    val requestBody = if (verb == "GET" || verb == "HEAD") null else {
                        val contentType = headerJson.optString("Content-Type", "application/json")
                        body.toRequestBody(contentType.toMediaType())
                    }
                    builder.method(verb, requestBody)
                    OkHttpClient().newCall(builder.build()).execute().use { response ->
                        val responseText = response.body?.string() ?: "{}"
                        deliverApiResponse(requestId.toLong(), response.code, responseText)
                    }
                } catch (error: Exception) {
                    val safeMessage = JSONObject.quote(error.message ?: "Network request failed")
                    deliverApiResponse(requestId.toLong(), 503, "{\"error\":$safeMessage}")
                }
            }.start()
        }

        @JavascriptInterface
        fun getSession(): String {
            val prefs = getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
            val token = prefs.getString(ChurchMessagingService.KEY_SESSION_TOKEN, "") ?: ""
            val userJson = prefs.getString(KEY_WEB_USER_JSON, "") ?: ""
            if (token.isBlank() || userJson.isBlank()) return "{}"
            return try {
                JSONObject().put("token", token).put("user", JSONObject(userJson)).toString()
            } catch (_: Exception) {
                "{}"
            }
        }

        @JavascriptInterface
        fun getCachedAnnouncements(churchId: String): String {
            if (churchId.isBlank()) return "[]"
            return try {
                val rows = runBlocking(Dispatchers.IO) {
                    EcclesiaLocalDatabase.getInstance(applicationContext).churchDao().getAnnouncements(churchId)
                }
                JSONArray().apply {
                    rows.forEach { item ->
                        put(JSONObject().apply {
                            put("id", item.id)
                            put("churchId", item.churchId)
                            put("title", item.title)
                            put("body", item.body)
                            put("priority", item.priority)
                            put("targetType", item.targetType)
                            put("deliveryStatus", item.deliveryStatus)
                            put("publishedAt", item.publishedAt)
                            put("authorName", item.authorName)
                            put("version", 1)
                            put("createdAt", item.publishedAt)
                            put("updatedAt", item.updatedAt)
                        })
                    }
                }.toString()
            } catch (_: Exception) {
                "[]"
            }
        }

        @JavascriptInterface
        fun saveSession(token: String, userJson: String, churchName: String) {
            if (token.isBlank()) return
            try {
                val user = JSONObject(userJson)
                val churchId = user.optString("churchId", "")
                val prefs = getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
                prefs.edit()
                    .putString(ChurchMessagingService.KEY_SESSION_TOKEN, token)
                    .putString(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID, churchId)
                    .putString(ChurchMessagingService.KEY_ACTIVE_CHURCH_NAME, churchName)
                    .putString(ChurchMessagingService.KEY_USER_NAME, user.optString("fullName", ""))
                    .putString(ChurchMessagingService.KEY_USER_EMAIL, user.optString("email", ""))
                    .putString(ChurchMessagingService.KEY_USER_ROLE, user.optString("role", "MEMBER"))
                    .putString(ChurchMessagingService.KEY_API_BASE_URL, BuildConfig.API_BASE_URL)
                    .putString(KEY_WEB_USER_JSON, user.toString())
                    .apply()
                syncFcmTokenIfAvailable(applicationContext)
                enqueueImmediateSync(applicationContext)
            } catch (_: Exception) {
                // Ignore malformed session data; the React UI will continue to report its own state.
            }
        }

        @JavascriptInterface
        fun clearSession() {
            val prefs = getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
            val token = prefs.getString(ChurchMessagingService.KEY_SESSION_TOKEN, "") ?: ""
            val fcmToken = prefs.getString(ChurchMessagingService.KEY_FCM_TOKEN, "") ?: ""
            val apiUrl = ChurchMessagingService.resolveApiBaseUrl(applicationContext)
            if (token.isNotBlank() && fcmToken.isNotBlank()) {
                Thread {
                    ChurchMessagingService.deactivateTokenWithServer(apiUrl, token, fcmToken)
                }.start()
            }
            prefs.edit()
                .remove(ChurchMessagingService.KEY_SESSION_TOKEN)
                .remove(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID)
                .remove(ChurchMessagingService.KEY_ACTIVE_CHURCH_NAME)
                .remove(ChurchMessagingService.KEY_USER_NAME)
                .remove(ChurchMessagingService.KEY_USER_EMAIL)
                .remove(ChurchMessagingService.KEY_USER_ROLE)
                .remove(KEY_WEB_USER_JSON)
                .apply()
        }
    }

    inner class EcclesiaDocumentsBridge {
        private var printWebView: WebView? = null

        @JavascriptInterface
        fun saveBase64(base64Data: String, mimeType: String, requestedName: String): String {
            return try {
                if (base64Data.length > 30_000_000) return "ERROR: Document is too large to save."
                val safeMime = when (mimeType) {
                    "application/pdf" -> "application/pdf"
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document" -> mimeType
                    else -> return "ERROR: Unsupported document type."
                }
                val extension = if (safeMime == "application/pdf") ".pdf" else ".docx"
                val safeName = requestedName.substringAfterLast('/').substringAfterLast('\\')
                    .replace(Regex("[^A-Za-z0-9._-]"), "_")
                    .removeSuffix(".pdf").removeSuffix(".docx").take(90) + extension
                val bytes = Base64.decode(base64Data, Base64.DEFAULT)
                if (bytes.isEmpty()) return "ERROR: The generated document is empty."

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                        put(MediaStore.MediaColumns.MIME_TYPE, safeMime)
                        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Ecclesia Register")
                        put(MediaStore.MediaColumns.IS_PENDING, 1)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return "ERROR: Android could not create the Downloads file."
                    try {
                        contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                            ?: throw IllegalStateException("Could not open the Downloads file.")
                        values.clear()
                        values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                        contentResolver.update(uri, values, null, null)
                    } catch (error: Exception) {
                        contentResolver.delete(uri, null, null)
                        throw error
                    }
                    runOnUiThread { Toast.makeText(this@MainActivity, "Saved to Downloads/Ecclesia Register/$safeName", Toast.LENGTH_LONG).show() }
                    "SAVED: Downloads/Ecclesia Register/$safeName"
                } else {
                    val directory = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                        ?: return "ERROR: Downloads storage is unavailable."
                    if (!directory.exists()) directory.mkdirs()
                    val file = java.io.File(directory, safeName)
                    file.writeBytes(bytes)
                    runOnUiThread { Toast.makeText(this@MainActivity, "Saved document: ${file.absolutePath}", Toast.LENGTH_LONG).show() }
                    "SAVED: ${file.absolutePath}"
                }
            } catch (error: Exception) {
                "ERROR: ${error.message ?: "Unable to save document."}"
            }
        }

        @JavascriptInterface
        fun printHtml(html: String, jobName: String): String {
            if (html.length > 2_000_000) return "ERROR: Print document is too large."
            runOnUiThread {
                try {
                    printWebView?.destroy()
                    val printView = WebView(this@MainActivity)
                    printWebView = printView
                    printView.webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView?, url: String?) {
                            try {
                                val manager = getSystemService(Context.PRINT_SERVICE) as PrintManager
                                val adapter = printView.createPrintDocumentAdapter(jobName.take(80).ifBlank { "Ecclesia Register Note" })
                                manager.print(
                                    jobName.take(80).ifBlank { "Ecclesia Register Note" },
                                    adapter,
                                    PrintAttributes.Builder()
                                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                        .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                                        .build()
                                )
                            } catch (error: Exception) {
                                Toast.makeText(this@MainActivity, "Could not open print service: ${error.message}", Toast.LENGTH_LONG).show()
                            }
                        }
                    }
                    printView.settings.javaScriptEnabled = false
                    printView.loadDataWithBaseURL("https://appassets.androidplatform.net/", html, "text/html", "UTF-8", null)
                } catch (error: Exception) {
                    Toast.makeText(this@MainActivity, "Could not prepare print document: ${error.message}", Toast.LENGTH_LONG).show()
                }
            }
            return "PRINT_REQUESTED"
        }

        fun shutdown() {
            printWebView?.stopLoading()
            printWebView?.destroy()
            printWebView = null
        }
    }

    private fun deliverApiResponse(requestId: Long, status: Int, responseBody: String) {
        val quotedBody = JSONObject.quote(responseBody)
        runOnUiThread {
            webView?.evaluateJavascript(
                "window.__ecclesiaNativeResolve && window.__ecclesiaNativeResolve($requestId, $status, $quotedBody)",
                null
            )
        }
    }

    private fun handleNotificationIntent(intent: Intent?) {
        val inviteToken = intent?.data?.pathSegments
            ?.takeIf { it.size >= 2 && it[0] == "invite" }
            ?.get(1)
        if (!inviteToken.isNullOrBlank()) {
            pendingRouteQuery = "?invite=${Uri.encode(inviteToken)}"
            webView?.post { webView?.loadUrl(localAppUrl + pendingRouteQuery) }
            return
        }

        val prefs = getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
        val activeChurchId = prefs.getString(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID, "") ?: ""
        val intentChurchId = intent?.getStringExtra("churchId") ?: ""
        val annId = intent?.getStringExtra("announcementId")
        if (!annId.isNullOrBlank() && activeChurchId.isNotBlank() &&
            (intentChurchId.isBlank() || intentChurchId == activeChurchId)
        ) {
            pendingAnnouncementOpen = true
            webView?.post { webView?.loadUrl("$localAppUrl?section=announcements") }
        }
    }

    private fun enqueueImmediateSync(context: Context) {
        val networkConstraint = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val immediateSync = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(networkConstraint)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
            "ecclesia_sync_now",
            ExistingWorkPolicy.REPLACE,
            immediateSync
        )
    }

    private fun syncFcmTokenIfAvailable(context: Context) {
        if (FirebaseApp.getApps(context).isEmpty()) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
            val prefs = context.getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().putString(ChurchMessagingService.KEY_FCM_TOKEN, token).apply()
            val sessionToken = prefs.getString(ChurchMessagingService.KEY_SESSION_TOKEN, "") ?: ""
            val apiBaseUrl = ChurchMessagingService.resolveApiBaseUrl(context)
            if (sessionToken.isNotBlank() && ChurchMessagingService.isValidBackendUrl(apiBaseUrl)) {
                Thread {
                    ChurchMessagingService.registerTokenWithServer(
                        apiBaseUrl = apiBaseUrl,
                        sessionToken = sessionToken,
                        fcmToken = token,
                        deviceLabel = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
                    )
                }.start()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        BibleNarrationMediaService.controlListener = { action ->
            val detail = JSONObject().put("action", action).toString()
            webView?.post {
                webView?.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('ecclesia-media-control',{detail:$detail}));",
                    null
                )
            }
        }
        handleNotificationIntent(intent)

        ChurchMessagingService.ensureChannel(applicationContext)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) requestPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        syncFcmTokenIfAvailable(applicationContext)
        val networkConstraint = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val syncRequest = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(networkConstraint)
            .build()
        WorkManager.getInstance(applicationContext).enqueueUniquePeriodicWork(
            "ecclesia_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            syncRequest
        )
        enqueueImmediateSync(applicationContext)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/models/", BibleNeuralModelPathHandler(this))
            .build()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            addJavascriptInterface(EcclesiaJavascriptBridge(), "EcclesiaNative")
            addJavascriptInterface(speechNativeBridge, "EcclesiaSpeech")
            addJavascriptInterface(bibleTtsBridge, "EcclesiaTts")
            addJavascriptInterface(bibleNeuralModelBridge, "EcclesiaNeuralModel")
            addJavascriptInterface(bibleKokoroModelBridge, "EcclesiaKokoroModel")
            addJavascriptInterface(bibleKokoroTtsBridge, "EcclesiaKokoroTts")
            addJavascriptInterface(ecclesiaDocumentsBridge, "EcclesiaDocuments")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    return request?.url?.let { assetLoader.shouldInterceptRequest(it) }
                }

                override fun onRenderProcessGone(
                    view: WebView,
                    detail: RenderProcessGoneDetail
                ): Boolean {
                    Log.e(
                        "EcclesiaWebView",
                        "Bible/app renderer exited; crashed=${detail.didCrash()}, priorityAtExit=${detail.rendererPriorityAtExit()}"
                    )
                    (view.parent as? android.view.ViewGroup)?.removeView(view)
                    view.destroy()
                    if (webView === view) {
                        webView = null
                        runOnUiThread { recreate() }
                    }
                    return true
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: android.webkit.WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        Log.e(
                            "EcclesiaWebView",
                            "Main-frame load failed: code=${error?.errorCode}, description=${error?.description}, url=${request.url}"
                        )
                    }
                    super.onReceivedError(view, request, error)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return true
                    if (uri.scheme == "https" && uri.host == "appassets.androidplatform.net") return false
                    if (uri.scheme == "https" || uri.scheme == "http") {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    }
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                    if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                        Log.e(
                            "EcclesiaWebView",
                            "JavaScript error: ${message.message()} at ${message.sourceId()}:${message.lineNumber()}"
                        )
                    }
                    return true
                }

                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        if (request.origin.host != "appassets.androidplatform.net") {
                            request.deny()
                            return@runOnUiThread
                        }

                        val requestedResources = request.resources.filter {
                            it == PermissionRequest.RESOURCE_AUDIO_CAPTURE ||
                                it == PermissionRequest.RESOURCE_VIDEO_CAPTURE
                        }
                        if (requestedResources.isEmpty()) {
                            request.deny()
                            return@runOnUiThread
                        }

                        val requiredPermissions = mutableListOf<String>()
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE in requestedResources &&
                            ContextCompat.checkSelfPermission(
                                this@MainActivity,
                                Manifest.permission.RECORD_AUDIO
                            ) != PackageManager.PERMISSION_GRANTED
                        ) {
                            requiredPermissions.add(Manifest.permission.RECORD_AUDIO)
                        }
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE in requestedResources &&
                            ContextCompat.checkSelfPermission(
                                this@MainActivity,
                                Manifest.permission.CAMERA
                            ) != PackageManager.PERMISSION_GRANTED
                        ) {
                            requiredPermissions.add(Manifest.permission.CAMERA)
                        }

                        if (requiredPermissions.isEmpty()) {
                            request.grant(requestedResources.toTypedArray())
                        } else {
                            pendingWebPermission?.deny()
                            pendingWebPermission = request
                            webMediaPermissionLauncher.launch(requiredPermissions.toTypedArray())
                        }
                    }
                }

                override fun onShowFileChooser(
                    view: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: WebChromeClient.FileChooserParams?
                ): Boolean {
                    pendingFileChooser?.onReceiveValue(null)
                    pendingFileChooser = filePathCallback
                    val mimeType = fileChooserParams?.acceptTypes
                        ?.firstOrNull { it.isNotBlank() } ?: "*/*"
                    fileChooserLauncher.launch(mimeType)
                    return true
                }
            }
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        setContentView(webView)

        val initialUrl = when {
            pendingAnnouncementOpen -> "$localAppUrl?section=announcements"
            pendingRouteQuery != null -> localAppUrl + pendingRouteQuery
            else -> localAppUrl
        }
        webView?.loadUrl(initialUrl)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleNotificationIntent(intent)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val current = webView
        if (current?.canGoBack() == true) current.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        BibleNarrationMediaService.controlListener = null
        speechNativeBridge?.stopActiveRecording()
        bibleTtsBridge?.shutdown()
        bibleNeuralModelBridge?.shutdown()
        bibleKokoroModelBridge?.shutdown()
        bibleKokoroTtsBridge?.shutdown()
        ecclesiaDocumentsBridge.shutdown()
        webView?.apply {
            stopLoading()
            removeJavascriptInterface("EcclesiaNative")
            removeJavascriptInterface("EcclesiaSpeech")
            removeJavascriptInterface("EcclesiaTts")
            removeJavascriptInterface("EcclesiaNeuralModel")
            removeJavascriptInterface("EcclesiaKokoroModel")
            removeJavascriptInterface("EcclesiaKokoroTts")
            removeJavascriptInterface("EcclesiaDocuments")
            destroy()
        }
        webView = null
        super.onDestroy()
    }

    companion object {
        private const val KEY_WEB_USER_JSON = "web_user_json"
    }
}
