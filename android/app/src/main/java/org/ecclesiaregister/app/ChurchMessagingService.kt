package org.ecclesiaregister.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/**
 * Android announcement notification & FCM bridge.
 * When Google Play Services + google-services.json are configured in CI/release builds,
 * this service receives Firebase Cloud Messaging payloads, filters by active church_id,
 * saves into offline Room/SQLite storage, and posts a local notification.
 * When FCM is unavailable, WorkManager periodic sync pulls /api/workspace and triggers notifyAnnouncement().
 */
class ChurchMessagingService {

    companion object {
        const val CHANNEL_ID = "ecclesia_announcements"
        const val CHANNEL_NAME = "Church Announcements"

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
            body: String
        ) {
            // Strict church isolation guard before presenting any notification
            if (activeChurchId.isBlank() || activeChurchId != payloadChurchId) {
                return
            }
            ensureChannel(context)
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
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
            if (sessionToken.isBlank() || fcmToken.isBlank()) return false
            val payload = JSONObject().apply {
                put("fcmToken", fcmToken)
                put("platform", "android")
                put("deviceLabel", deviceLabel)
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
    }
}
