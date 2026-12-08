package org.ecclesiaregister.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Android Firebase Cloud Messaging service for Ecclesia Register (org.ecclesiaregister.app).
 * Receives targeted church announcements in foreground or background, enforces strict church_id
 * isolation, caches announcements in local Room SQLite storage for offline reading, and posts
 * high-priority notifications with tap-to-open PendingIntent.
 */
class ChurchMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val prefs = applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_FCM_TOKEN, token).apply()
        val sessionToken = prefs.getString(KEY_SESSION_TOKEN, "") ?: ""
        val apiBaseUrl = resolveApiBaseUrl(applicationContext)
        if (sessionToken.isNotBlank() && isValidBackendUrl(apiBaseUrl)) {
            CoroutineScope(Dispatchers.IO).launch {
                registerTokenWithServer(
                    apiBaseUrl = apiBaseUrl,
                    sessionToken = sessionToken,
                    fcmToken = token,
                    deviceLabel = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
                )
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val prefs = applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val activeChurchId = prefs.getString(KEY_ACTIVE_CHURCH_ID, "") ?: ""
        val payloadChurchId = message.data["churchId"] ?: ""
        val payloadChurchName = message.data["churchName"] ?: ""
        val announcementId = message.data["announcementId"] ?: System.currentTimeMillis().toString()
        val priority = message.data["priority"] ?: "normal"
        val rawTitle = message.data["title"]?.takeIf { it.isNotBlank() }
            ?: message.notification?.title
            ?: "Church Announcement"
        val body = message.data["body"]?.takeIf { it.isNotBlank() }
            ?: message.notification?.body
            ?: "Open Ecclesia Register to view details."
        val authorName = message.data["authorName"] ?: "Church Leadership"
        val targetType = message.data["targetType"] ?: "all"
        val nowIso = message.data["publishedAt"]?.takeIf { it.isNotBlank() }
            ?: isoUtcTimestamp(message.sentTime.takeIf { it > 0 } ?: System.currentTimeMillis())

        // Strict multi-church isolation: never store or display notices from other churches
        if (activeChurchId.isBlank() || payloadChurchId.isBlank() || activeChurchId != payloadChurchId) {
            return
        }

        // Persist offline immediately so announcement remains readable even if internet drops
        CoroutineScope(Dispatchers.IO).launch {
            val dao = EcclesiaLocalDatabase.getInstance(applicationContext).churchDao()
            dao.upsertAnnouncement(
                AnnouncementEntity(
                    id = announcementId,
                    churchId = payloadChurchId,
                    title = rawTitle,
                    body = body,
                    priority = priority,
                    targetType = targetType,
                    deliveryStatus = "push_sent",
                    readAt = "",
                    publishedAt = nowIso,
                    authorName = authorName,
                    updatedAt = nowIso
                )
            )
        }

        val notifTitle = if (payloadChurchName.isNotBlank() && !rawTitle.startsWith(payloadChurchName)) {
            if (priority == "emergency") "[URGENT] $payloadChurchName: $rawTitle" else "$payloadChurchName: $rawTitle"
        } else {
            rawTitle
        }

        notifyAnnouncement(
            context = applicationContext,
            activeChurchId = activeChurchId,
            payloadChurchId = payloadChurchId,
            announcementId = announcementId,
            title = notifTitle,
            body = body,
            priority = priority
        )
    }

    companion object {
        const val PREFS_NAME = "ecclesia_prefs"
        const val KEY_SESSION_TOKEN = "session_token"
        const val KEY_ACTIVE_CHURCH_ID = "active_church_id"
        const val KEY_ACTIVE_CHURCH_NAME = "active_church_name"
        const val KEY_USER_NAME = "user_name"
        const val KEY_USER_EMAIL = "user_email"
        const val KEY_USER_ROLE = "user_role"
        const val KEY_API_BASE_URL = "api_base_url"
        const val KEY_FCM_TOKEN = "fcm_token"
        const val KEY_LAST_SYNC_AT = "last_sync_at"

        const val CHANNEL_ID = "ecclesia_announcements"
        const val CHANNEL_NAME = "Church Announcements"

        fun isoUtcTimestamp(epochMillis: Long = System.currentTimeMillis()): String {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            return sdf.format(Date(epochMillis))
        }

        fun isValidBackendUrl(url: String): Boolean {
            return url.isNotBlank() &&
                (url.startsWith("https://") || url.startsWith("http://")) &&
                !url.contains("your-backend.example.com")
        }

        fun resolveApiBaseUrl(context: Context): String {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val saved = prefs.getString(KEY_API_BASE_URL, "")?.trim() ?: ""
            if (isValidBackendUrl(saved)) return saved.trimEnd('/')
            return BuildConfig.API_BASE_URL.trim().trimEnd('/')
        }

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Targeted announcements from your registered church"
                }
                manager.createNotificationChannel(channel)
            }
        }

        fun notifyAnnouncement(
            context: Context,
            activeChurchId: String,
            payloadChurchId: String,
            announcementId: String,
            title: String,
            body: String,
            priority: String = "normal"
        ) {
            // Strict church isolation guard before presenting any notification
            if (activeChurchId.isBlank() || payloadChurchId.isBlank() || activeChurchId != payloadChurchId) {
                return
            }
            ensureChannel(context)

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                action = "org.ecclesiaregister.app.OPEN_ANNOUNCEMENT"
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("announcementId", announcementId)
                putExtra("churchId", payloadChurchId)
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                announcementId.hashCode(),
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(if (priority == "emergency") NotificationCompat.PRIORITY_MAX else NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build()
            manager.notify(announcementId.hashCode(), notification)
        }

        fun registerTokenWithServer(
            apiBaseUrl: String,
            sessionToken: String,
            fcmToken: String,
            deviceLabel: String
        ): Boolean {
            if (sessionToken.isBlank() || fcmToken.isBlank() || !isValidBackendUrl(apiBaseUrl)) return false
            val payload = JSONObject().apply {
                put("fcmToken", fcmToken)
                put("platform", "android")
                put("deviceLabel", deviceLabel.take(120))
            }.toString()
            val req = Request.Builder()
                .url("${apiBaseUrl.trimEnd('/')}/api/notifications/fcm-token")
                .addHeader("Authorization", "Bearer $sessionToken")
                .post(payload.toRequestBody("application/json".toMediaType()))
                .build()
            return try {
                OkHttpClient().newCall(req).execute().use { it.isSuccessful }
            } catch (_: Exception) {
                false
            }
        }

        fun deactivateTokenWithServer(
            apiBaseUrl: String,
            sessionToken: String,
            fcmToken: String
        ): Boolean {
            if (sessionToken.isBlank() || fcmToken.isBlank() || !isValidBackendUrl(apiBaseUrl)) return false
            val payload = JSONObject().apply {
                put("fcmToken", fcmToken)
            }.toString()
            val req = Request.Builder()
                .url("${apiBaseUrl.trimEnd('/')}/api/notifications/fcm-token")
                .addHeader("Authorization", "Bearer $sessionToken")
                .delete(payload.toRequestBody("application/json".toMediaType()))
                .build()
            return try {
                OkHttpClient().newCall(req).execute().use { it.isSuccessful }
            } catch (_: Exception) {
                false
            }
        }
    }
}
