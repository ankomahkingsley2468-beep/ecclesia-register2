package org.ecclesiaregister.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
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
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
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
        if (sessionToken.isBlank()) {
            return Result.failure(workDataOf("sync_message" to "Sync failed: please sign in again."))
        }
        if (activeChurchId.isBlank()) {
            return Result.failure(workDataOf("sync_message" to "Sync failed: no active church is selected."))
        }
        if (!ChurchMessagingService.isValidBackendUrl(baseUrl)) {
            return Result.failure(workDataOf("sync_message" to "Sync failed: the church server address is not configured."))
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
                    val responseText = resp.body?.string() ?: "{}"
                    if (resp.code == 401 || resp.code == 403) {
                        return Result.failure(workDataOf("sync_message" to "Sync failed: your session has expired. Sign in again."))
                    }
                    if (!resp.isSuccessful) {
                        throw IOException("The server rejected the upload (HTTP ${resp.code}).")
                    }
                    val pushJson = JSONObject(responseText)
                    val resultsArr = pushJson.optJSONArray("results")
                        ?: throw IOException("The server returned no upload results.")
                    if (resultsArr.length() != pending.size) {
                        throw IOException("The server did not confirm every queued change.")
                    }
                    for (i in 0 until resultsArr.length()) {
                        val r = resultsArr.getJSONObject(i)
                        if (r.optString("status") == "synced") {
                            dao.markSynced(r.optString("id"))
                        } else {
                            throw IOException(r.optString("message").ifBlank { "A queued change was not accepted by the server." })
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
            val completedAt = ChurchMessagingService.isoUtcTimestamp()
            prefs.edit()
                .putString(ChurchMessagingService.KEY_LAST_SYNC_AT, completedAt)
                .apply()
            Result.success(workDataOf("sync_message" to "Sync completed successfully at ${completedAt.take(19)} UTC."))
        } catch (ex: Exception) {
            // Preserve queued/offline data. Retry transient failures; surface a clear error after retries.
            val message = ex.message?.take(180)?.let { "Sync not completed: $it" }
                ?: "Sync not completed. Your offline data has been kept; try again when connected."
            if (runAttemptCount >= 4) {
                Result.failure(workDataOf("sync_message" to message))
            } else {
                Result.retry()
            }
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
    private val selectedAnnouncementId = mutableStateOf<String?>(null)
    private val syncStatus = mutableStateOf("No completed sync recorded yet.")

    private val requestPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleNotificationIntent(intent)
    }

    private fun handleNotificationIntent(intent: Intent?) {
        val prefs = applicationContext.getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
        val activeChurchId = prefs.getString(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID, "") ?: ""
        val intentChurchId = intent?.getStringExtra("churchId") ?: ""
        val annId = intent?.getStringExtra("announcementId")
        if (!annId.isNullOrBlank() && activeChurchId.isNotBlank() && (intentChurchId.isBlank() || intentChurchId == activeChurchId)) {
            selectedAnnouncementId.value = annId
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
        handleNotificationIntent(intent)

        WorkManager.getInstance(applicationContext)
            .getWorkInfosForUniqueWorkLiveData("ecclesia_sync_now")
            .observe(this) { infos ->
                val info = infos.firstOrNull() ?: return@observe
                syncStatus.value = when (info.state) {
                    WorkInfo.State.ENQUEUED -> "Sync waiting for a network connection..."
                    WorkInfo.State.RUNNING -> "Synchronizing with the church server..."
                    WorkInfo.State.SUCCEEDED -> info.outputData.getString("sync_message") ?: "Sync completed."
                    WorkInfo.State.FAILED -> info.outputData.getString("sync_message") ?: "Sync failed. Your local data has been kept."
                    WorkInfo.State.CANCELLED -> "Sync was cancelled."
                    WorkInfo.State.BLOCKED -> "Sync is waiting for another task."
                }
            }

        ChurchMessagingService.ensureChannel(applicationContext)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                requestPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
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

        val localDb = EcclesiaLocalDatabase.getInstance(applicationContext)

        setContent {
            val scope = rememberCoroutineScope()
            var session by remember { mutableStateOf(readAndroidSession(applicationContext)) }
            val firebaseReady = remember { FirebaseApp.getApps(applicationContext).isNotEmpty() }
            val syncStatusText by syncStatus

            var cachedAnnouncements by remember { mutableStateOf<List<AnnouncementEntity>>(emptyList()) }
            var cachedMembers by remember { mutableStateOf<List<MemberEntity>>(emptyList()) }
            var pendingQueueCount by remember { mutableStateOf(0) }
            var activeTab by remember { mutableStateOf(0) }
            var statusBanner by remember { mutableStateOf("") }
            val focusedAnnId by selectedAnnouncementId

            // Login form state
            var emailInput by remember { mutableStateOf("") }
            var passwordInput by remember { mutableStateOf("") }
            var loggingIn by remember { mutableStateOf(false) }

            // Announcement composer state (for leaders)
            var annTitle by remember { mutableStateOf("") }
            var annBody by remember { mutableStateOf("") }
            var annEmergency by remember { mutableStateOf(false) }

            suspend fun refreshLocalCache(churchId: String) {
                if (churchId.isBlank()) {
                    cachedAnnouncements = emptyList()
                    cachedMembers = emptyList()
                    pendingQueueCount = 0
                    return
                }
                val dao = localDb.churchDao()
                cachedAnnouncements = dao.getAnnouncements(churchId)
                cachedMembers = dao.getMembers(churchId)
                pendingQueueCount = dao.getPendingSync().count { it.churchId == churchId }
                session = readAndroidSession(applicationContext)
            }

            LaunchedEffect(session.activeChurchId) {
                refreshLocalCache(session.activeChurchId)
            }

            LaunchedEffect(syncStatusText) {
                if (syncStatusText.startsWith("Sync completed successfully")) {
                    session = readAndroidSession(applicationContext)
                    refreshLocalCache(session.activeChurchId)
                }
            }

            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    if (session.sessionToken.isBlank() || session.activeChurchId.isBlank()) {
                        // Sign-in Screen (connects session + churchId + FCM token + offline cache)
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Text("Ecclesia Register Mobile", style = MaterialTheme.typography.headlineSmall)
                            Text(
                                "Sign in to synchronize church announcements & members offline (${BuildConfig.APPLICATION_ID})",
                                style = MaterialTheme.typography.bodySmall
                            )
                            Text(
                                if (firebaseReady) "FCM Push: Linked (${BuildConfig.APPLICATION_ID})"
                                else "FCM Push: Standby (In-app offline sync mode active)",
                                style = MaterialTheme.typography.labelMedium
                            )

                            OutlinedTextField(
                                value = emailInput,
                                onValueChange = { emailInput = it },
                                label = { Text("Email Address") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = passwordInput,
                                onValueChange = { passwordInput = it },
                                label = { Text("Password") },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )

                            if (statusBanner.isNotBlank()) {
                                Text(statusBanner, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                            }

                            Button(
                                enabled = !loggingIn && emailInput.isNotBlank() && passwordInput.isNotBlank(),
                                modifier = Modifier.fillMaxWidth(),
                                onClick = {
                                    val cleanUrl = BuildConfig.API_BASE_URL.trim().trimEnd('/')
                                    if (!ChurchMessagingService.isValidBackendUrl(cleanUrl)) {
                                        statusBanner = "Church sign-in is being set up. Please try again later."
                                        return@Button
                                    }
                                    loggingIn = true
                                    statusBanner = ""
                                    scope.launch {
                                        val loginResult = withContext(Dispatchers.IO) {
                                            try {
                                                val body = JSONObject()
                                                    .put("email", emailInput.trim())
                                                    .put("password", passwordInput)
                                                    .toString()
                                                val req = Request.Builder()
                                                    .url("$cleanUrl/api/auth/login")
                                                    .post(body.toRequestBody("application/json".toMediaType()))
                                                    .build()
                                                OkHttpClient().newCall(req).execute().use { resp ->
                                                    val text = resp.body?.string() ?: "{}"
                                                    resp.isSuccessful to text
                                                }
                                            } catch (ex: Exception) {
                                                false to JSONObject().put("error", ex.message ?: "Network error").toString()
                                            }
                                        }
                                        loggingIn = false
                                        val (ok, raw) = loginResult
                                        val json = JSONObject(raw)
                                        if (!ok) {
                                            statusBanner = json.optString("error", "Sign in failed.")
                                            return@launch
                                        }
                                        val token = json.optString("token")
                                        val userObj = json.optJSONObject("user")
                                        val churchObj = json.optJSONObject("church")
                                        val churchId = userObj?.optString("churchId", "") ?: ""
                                        if (token.isBlank() || churchId.isBlank()) {
                                            statusBanner = "This account is not linked to a church workspace."
                                            return@launch
                                        }
                                        val prefs = applicationContext.getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
                                        prefs.edit()
                                            .putString(ChurchMessagingService.KEY_SESSION_TOKEN, token)
                                            .putString(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID, churchId)
                                            .putString(ChurchMessagingService.KEY_ACTIVE_CHURCH_NAME, churchObj?.optString("name", "Church Workspace") ?: "Church Workspace")
                                            .putString(ChurchMessagingService.KEY_USER_NAME, userObj?.optString("fullName", "") ?: "")
                                            .putString(ChurchMessagingService.KEY_USER_EMAIL, userObj?.optString("email", "") ?: "")
                                            .putString(ChurchMessagingService.KEY_USER_ROLE, userObj?.optString("role", "MEMBER") ?: "MEMBER")
                                            .putString(ChurchMessagingService.KEY_API_BASE_URL, cleanUrl)
                                            .apply()

                                        session = readAndroidSession(applicationContext)
                                        syncFcmTokenIfAvailable(applicationContext)
                                        enqueueImmediateSync(applicationContext)
                                        passwordInput = ""
                                    }
                                }
                            ) {
                                Text(if (loggingIn) "Signing In..." else "Sign In & Sync Offline Cache")
                            }
                        }
                    } else {
                        // Authenticated Church-Scoped Workspace Screen
                        val canPublish = session.userRole in setOf("CHURCH_ADMIN", "PASTOR", "SECRETARY", "DEPARTMENT_LEADER")

                        Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
                            Text(
                                session.churchName.ifBlank { "Church Workspace" },
                                style = MaterialTheme.typography.titleLarge
                            )
                            Text(
                                "${session.userName} (${session.userRole}) · Push notifications: ${if (firebaseReady) "Ready" else "Unavailable"} · Queue: $pendingQueueCount",
                                style = MaterialTheme.typography.bodySmall
                            )
                            if (session.lastSyncAt.isNotBlank()) {
                                Text("Last successful sync: ${session.lastSyncAt.take(19)} UTC", style = MaterialTheme.typography.labelSmall)
                            } else {
                                Text("Last successful sync: not recorded", style = MaterialTheme.typography.labelSmall)
                            }
                            Text(syncStatusText, style = MaterialTheme.typography.bodySmall)

                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = {
                                    syncStatus.value = "Sync requested. Waiting for the server result..."
                                    enqueueImmediateSync(applicationContext)
                                    scope.launch { refreshLocalCache(session.activeChurchId) }
                                }) {
                                    Text("Sync Now")
                                }
                                OutlinedButton(onClick = {
                                    scope.launch {
                                        val prefs = applicationContext.getSharedPreferences(ChurchMessagingService.PREFS_NAME, Context.MODE_PRIVATE)
                                        val tok = prefs.getString(ChurchMessagingService.KEY_SESSION_TOKEN, "") ?: ""
                                        val fcm = prefs.getString(ChurchMessagingService.KEY_FCM_TOKEN, "") ?: ""
                                        val url = ChurchMessagingService.resolveApiBaseUrl(applicationContext)
                                        withContext(Dispatchers.IO) {
                                            ChurchMessagingService.deactivateTokenWithServer(url, tok, fcm)
                                        }
                                        prefs.edit()
                                            .remove(ChurchMessagingService.KEY_SESSION_TOKEN)
                                            .remove(ChurchMessagingService.KEY_ACTIVE_CHURCH_ID)
                                            .remove(ChurchMessagingService.KEY_ACTIVE_CHURCH_NAME)
                                            .remove(ChurchMessagingService.KEY_USER_NAME)
                                            .remove(ChurchMessagingService.KEY_USER_ROLE)
                                            .apply()
                                        selectedAnnouncementId.value = null
                                        statusBanner = ""
                                        session = readAndroidSession(applicationContext)
                                    }
                                }) {
                                    Text("Sign Out")
                                }
                            }

                            if (statusBanner.isNotBlank()) {
                                Spacer(Modifier.height(6.dp))
                                Text(statusBanner, style = MaterialTheme.typography.bodySmall)
                            }

                            Spacer(Modifier.height(8.dp))
                            TabRow(selectedTabIndex = activeTab) {
                                Tab(
                                    selected = activeTab == 0,
                                    onClick = { activeTab = 0 },
                                    text = { Text("Announcements (${cachedAnnouncements.size})") }
                                )
                                Tab(
                                    selected = activeTab == 1,
                                    onClick = { activeTab = 1 },
                                    text = { Text("Members (${cachedMembers.size})") }
                                )
                            }
                            Spacer(Modifier.height(10.dp))

                            if (activeTab == 0) {
                                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    if (canPublish) {
                                        item(key = "composer") {
                                            Card(modifier = Modifier.fillMaxWidth()) {
                                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    Text("Publish Church Announcement (Works Offline)", style = MaterialTheme.typography.titleSmall)
                                                    OutlinedTextField(
                                                        value = annTitle,
                                                        onValueChange = { annTitle = it },
                                                        label = { Text("Headline") },
                                                        singleLine = true,
                                                        modifier = Modifier.fillMaxWidth()
                                                    )
                                                    OutlinedTextField(
                                                        value = annBody,
                                                        onValueChange = { annBody = it },
                                                        label = { Text("Message Body") },
                                                        modifier = Modifier.fillMaxWidth()
                                                    )
                                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                        TextButton(onClick = { annEmergency = !annEmergency }) {
                                                            Text(if (annEmergency) "Priority: Emergency" else "Priority: Normal")
                                                        }
                                                        Button(
                                                            enabled = annTitle.isNotBlank() && annBody.isNotBlank(),
                                                            onClick = {
                                                                val titleVal = annTitle.trim()
                                                                val bodyVal = annBody.trim()
                                                                val priorityVal = if (annEmergency) "emergency" else "normal"
                                                                annTitle = ""
                                                                annBody = ""
                                                                annEmergency = false
                                                                scope.launch {
                                                                    val nowIso = ChurchMessagingService.isoUtcTimestamp()
                                                                    val newId = "ann_${UUID.randomUUID()}"
                                                                    val dao = localDb.churchDao()
                                                                    dao.upsertAnnouncement(
                                                                        AnnouncementEntity(
                                                                            id = newId,
                                                                            churchId = session.activeChurchId,
                                                                            title = titleVal,
                                                                            body = bodyVal,
                                                                            priority = priorityVal,
                                                                            targetType = "all",
                                                                            deliveryStatus = "pending_delivery",
                                                                            readAt = "",
                                                                            publishedAt = nowIso,
                                                                            authorName = session.userName.ifBlank { "Church Leadership" },
                                                                            updatedAt = nowIso
                                                                        )
                                                                    )
                                                                    dao.enqueueSync(
                                                                        SyncQueueEntity(
                                                                            id = "sq_${UUID.randomUUID()}",
                                                                            churchId = session.activeChurchId,
                                                                            entityType = "announcement",
                                                                            entityId = newId,
                                                                            payloadJson = JSONObject()
                                                                                .put("id", newId)
                                                                                .put("churchId", session.activeChurchId)
                                                                                .put("title", titleVal)
                                                                                .put("body", bodyVal)
                                                                                .put("priority", priorityVal)
                                                                                .put("targetType", "all")
                                                                                .put("publishedAt", nowIso)
                                                                                .put("authorName", session.userName)
                                                                                .toString(),
                                                                            status = "pending",
                                                                            queuedAt = nowIso
                                                                        )
                                                                    )
                                                                    enqueueImmediateSync(applicationContext)
                                                                    statusBanner = "Saved locally and queued to distribute automatically."
                                                                    refreshLocalCache(session.activeChurchId)
                                                                }
                                                            }
                                                        ) {
                                                            Text("Send Notice")
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    if (cachedAnnouncements.isEmpty()) {
                                        item(key = "empty_ann") {
                                            Text(
                                                "No announcements cached yet for this church. Tap Sync Now when online.",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        }
                                    } else {
                                        items(cachedAnnouncements, key = { it.id }) { ann ->
                                            val isFocused = focusedAnnId == ann.id
                                            Card(
                                                modifier = Modifier.fillMaxWidth(),
                                                colors = CardDefaults.cardColors(
                                                    containerColor = if (isFocused) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
                                                )
                                            ) {
                                                Column(modifier = Modifier.padding(12.dp)) {
                                                    Text(ann.title, style = MaterialTheme.typography.titleSmall)
                                                    Spacer(Modifier.height(4.dp))
                                                    Text(ann.body, style = MaterialTheme.typography.bodySmall)
                                                    Spacer(Modifier.height(4.dp))
                                                    Text(
                                                        "${ann.publishedAt.take(10)} · ${ann.authorName} · ${ann.deliveryStatus}",
                                                        style = MaterialTheme.typography.labelSmall
                                                    )
                                                    if (ann.deliveryStatus != "read") {
                                                        Spacer(Modifier.height(6.dp))
                                                        TextButton(
                                                            onClick = {
                                                                scope.launch {
                                                                    val nowIso = ChurchMessagingService.isoUtcTimestamp()
                                                                    val dao = localDb.churchDao()
                                                                    dao.markAnnouncementRead(session.activeChurchId, ann.id, nowIso)
                                                                    dao.enqueueSync(
                                                                        SyncQueueEntity(
                                                                            id = "sq_${UUID.randomUUID()}",
                                                                            churchId = session.activeChurchId,
                                                                            entityType = "announcement_read",
                                                                            entityId = ann.id,
                                                                            payloadJson = JSONObject()
                                                                                .put("announcementId", ann.id)
                                                                                .put("readAt", nowIso)
                                                                                .toString(),
                                                                            status = "pending",
                                                                            queuedAt = nowIso
                                                                        )
                                                                    )
                                                                    enqueueImmediateSync(applicationContext)
                                                                    refreshLocalCache(session.activeChurchId)
                                                                }
                                                            }
                                                        ) {
                                                            Text("Mark as Read")
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            } else {
                                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    if (cachedMembers.isEmpty()) {
                                        item(key = "empty_mem") {
                                            Text(
                                                "No members cached offline yet. Tap Sync Now when connected.",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        }
                                    } else {
                                        items(cachedMembers, key = { it.id }) { m ->
                                            Card(modifier = Modifier.fillMaxWidth()) {
                                                Column(modifier = Modifier.padding(12.dp)) {
                                                    Text(m.fullName, style = MaterialTheme.typography.titleSmall)
                                                    Text(
                                                        "${m.membershipNumber} · ${m.departmentName.ifBlank { "General" }} · ${m.membershipStatus}",
                                                        style = MaterialTheme.typography.bodySmall
                                                    )
                                                    Text(
                                                        "${m.community} · ${m.phone}",
                                                        style = MaterialTheme.typography.labelSmall
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
