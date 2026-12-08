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
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/**
 * Receives Firebase announcements. Church filtering is performed before a
 * notification is displayed so a device cannot show another church's message.
 *
 * The signed-in app must save these session values in "ecclesia_session":
 * - activeChurchId
 * - sessionToken
 */
class ChurchMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_FCM_TOKEN, token)
            .apply()
        registerTokenWithServer(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)

        val data = message.data
        val payloadChurchId = data["churchId"]?.trim().orEmpty()
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val activeChurchId = prefs.getString(KEY_ACTIVE_CHURCH_ID, "").orEmpty()

        // Do not display cross-church messages on a device.
        if (payloadChurchId.isBlank() || activeChurchId.isBlank() || payloadChurchId != activeChurchId) {
            return
        }

        val announcementId = data["announcementId"]?.takeIf { it.isNotBlank() }
            ?: "announcement_${System.currentTimeMillis()}"
        val title = message.notification?.title
            ?: data["title"]
            ?: "Church announcement"
        val body = message.notification?.body
            ?: data["body"]
            ?: ""

        showAnnouncementNotification(
            announcementId = announcementId,
            churchId = payloadChurchId,
            title = title,
            body = body
        )
    }

    private fun registerTokenWithServer(token: String) {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val sessionToken = prefs.getString(KEY_SESSION_TOKEN, "").orEmpty()
        val baseUrl = BuildConfig.API_BASE_URL.trimEnd('/')

        // Token is retained locally and registered after the app has a valid session.
        if (sessionToken.isBlank() || baseUrl.isBlank()) return

        val payload = JSONObject().apply {
            put("fcmToken", token)
            put("platform", "android")
            put("deviceLabel", Build.MODEL ?: "Android device")
        }.toString()

        val request = Request.Builder()
            .url("$baseUrl/api/notifications/fcm-token")
            .addHeader("Authorization", "Bearer $sessionToken")
            .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        try {
            OkHttpClient().newCall(request).execute().use { response ->
                // Leave the token saved locally; the next sign-in/token refresh can retry.
                if (!response.isSuccessful) {
                    android.util.Log.w(TAG, "FCM token registration returned HTTP ${response.code}")
                }
            }
        } catch (error: Exception) {
            android.util.Log.w(TAG, "FCM token registration deferred until connectivity is available", error)
        }
    }

    private fun showAnnouncementNotification(
        announcementId: String,
        churchId: String,
        title: String,
        body: String
    ) {
        ensureNotificationChannel()

        val openIntent = Intent(this, MainActivity::class.java).apply {
            action = ACTION_OPEN_ANNOUNCEMENT
            putExtra(EXTRA_ANNOUNCEMENT_ID, announcementId)
            putExtra(EXTRA_CHURCH_ID, churchId)
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            announcementId.hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        try {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.notify(announcementId.hashCode(), notification)
        } catch (error: SecurityException) {
            android.util.Log.w(TAG, "Notification permission has not been granted", error)
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Announcements from your registered church"
            }
            manager.createNotificationChannel(channel)
        }
    }

    companion object {
        const val ACTION_OPEN_ANNOUNCEMENT = "org.ecclesiaregister.app.OPEN_ANNOUNCEMENT"
        const val EXTRA_ANNOUNCEMENT_ID = "announcementId"
        const val EXTRA_CHURCH_ID = "churchId"

        private const val TAG = "EcclesiaFCM"
        private const val PREFS_NAME = "ecclesia_session"
        private const val KEY_ACTIVE_CHURCH_ID = "activeChurchId"
        private const val KEY_SESSION_TOKEN = "sessionToken"
        private const val KEY_FCM_TOKEN = "fcmToken"
        private const val CHANNEL_ID = "ecclesia_announcements"
        private const val CHANNEL_NAME = "Church Announcements"
    }
}
