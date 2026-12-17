package org.ecclesiaregister.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.media.app.NotificationCompat.MediaStyle
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat

/**
 * Foreground media-session host for Bible narration.
 *
 * The WebView owns synthesis/audio output; this service keeps the app process
 * eligible for background media playback and exposes play/pause/skip/stop
 * actions through Android's notification and lock-screen media controls.
 */
class BibleNarrationMediaService : Service() {
    companion object {
        private const val CHANNEL_ID = "ecclesia_bible_playback"
        private const val NOTIFICATION_ID = 4207
        private const val ACTION_START = "org.ecclesiaregister.app.bible.START"
        private const val ACTION_UPDATE = "org.ecclesiaregister.app.bible.UPDATE"
        private const val ACTION_PLAY = "org.ecclesiaregister.app.bible.PLAY"
        private const val ACTION_PAUSE = "org.ecclesiaregister.app.bible.PAUSE"
        private const val ACTION_NEXT = "org.ecclesiaregister.app.bible.NEXT"
        private const val ACTION_PREVIOUS = "org.ecclesiaregister.app.bible.PREVIOUS"
        private const val ACTION_STOP = "org.ecclesiaregister.app.bible.STOP"

        @Volatile
        var controlListener: ((String) -> Unit)? = null

        fun start(context: Context, title: String, totalVerses: Int) {
            val intent = Intent(context, BibleNarrationMediaService::class.java)
                .setAction(ACTION_START)
                .putExtra("title", title.take(160))
                .putExtra("totalVerses", totalVerses.coerceAtLeast(0))
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun update(context: Context, verseIndex: Int, playing: Boolean) {
            context.startService(
                Intent(context, BibleNarrationMediaService::class.java)
                    .setAction(ACTION_UPDATE)
                    .putExtra("verseIndex", verseIndex.coerceAtLeast(0))
                    .putExtra("playing", playing)
            )
        }

        fun stop(context: Context) {
            context.startService(Intent(context, BibleNarrationMediaService::class.java).setAction(ACTION_STOP))
        }
    }

    private var session: MediaSessionCompat? = null
    private var title = "Bible narration"
    private var totalVerses = 0
    private var verseIndex = 0
    private var playing = false
    private var playbackWakeLock: PowerManager.WakeLock? = null

    override fun onCreate() {
        super.onCreate()
        val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        playbackWakeLock = powerManager.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "$packageName: BibleNarration"
        ).apply { setReferenceCounted(false) }
        createNotificationChannel()
        session = MediaSessionCompat(this, "EcclesiaBibleNarration").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() = dispatchControl("play")
                override fun onPause() = dispatchControl("pause")
                override fun onStop() = dispatchControl("stop")
                override fun onSkipToNext() = dispatchControl("next")
                override fun onSkipToPrevious() = dispatchControl("previous")
            })
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                title = intent.getStringExtra("title")?.take(160) ?: "Bible narration"
                totalVerses = intent.getIntExtra("totalVerses", 0).coerceAtLeast(0)
                verseIndex = 0
                playing = true
                updateWakeLock()
                publishPlaybackState()
                startAsForeground()
            }
            ACTION_UPDATE -> {
                verseIndex = intent.getIntExtra("verseIndex", verseIndex).coerceAtLeast(0)
                playing = intent.getBooleanExtra("playing", playing)
                updateWakeLock()
                publishPlaybackState()
                updateNotification()
            }
            ACTION_PLAY -> dispatchControl("play")
            ACTION_PAUSE -> dispatchControl("pause")
            ACTION_NEXT -> dispatchControl("next")
            ACTION_PREVIOUS -> dispatchControl("previous")
            ACTION_STOP -> {
                dispatchControl("stop")
                playing = false
                session?.isActive = false
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_STICKY
    }

    private fun dispatchControl(action: String) {
        when (action) {
            "play" -> playing = true
            "pause" -> playing = false
            "stop" -> playing = false
        }
        updateWakeLock()
        publishPlaybackState()
        updateNotification()
        controlListener?.invoke(action)
    }

    @Suppress("WakelockTimeout")
    private fun updateWakeLock() {
        val lock = playbackWakeLock ?: return
        if (playing && !lock.isHeld) {
            lock.acquire()
        } else if (!playing && lock.isHeld) {
            lock.release()
        }
    }

    private fun publishPlaybackState() {
        val actions = PlaybackStateCompat.ACTION_PLAY or
            PlaybackStateCompat.ACTION_PAUSE or
            PlaybackStateCompat.ACTION_PLAY_PAUSE or
            PlaybackStateCompat.ACTION_STOP or
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
        session?.setMetadata(
            MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, "Ecclesia Register Bible")
                .build()
        )
        session?.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(
                    if (playing) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED,
                    verseIndex.toLong(),
                    1f
                )
                .build()
        )
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Bible narration",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Background Bible narration controls"
            setShowBadge(false)
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun actionIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, BibleNarrationMediaService::class.java).setAction(action)
        return PendingIntent.getService(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun buildNotification(): Notification {
        val contentIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val playbackText = if (totalVerses > 0) {
            "Verse ${(verseIndex + 1).coerceAtMost(totalVerses)} of $totalVerses"
        } else {
            "Offline Bible narration"
        }
        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(playbackText)
            .setContentIntent(contentIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setOngoing(playing)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setStyle(
                MediaStyle()
                    .setMediaSession(session?.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .addAction(
                android.R.drawable.ic_media_previous,
                "Previous verse",
                actionIntent(ACTION_PREVIOUS, 1)
            )
            .addAction(
                if (playing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                if (playing) "Pause" else "Play",
                actionIntent(if (playing) ACTION_PAUSE else ACTION_PLAY, 2)
            )
            .addAction(
                android.R.drawable.ic_media_next,
                "Next verse",
                actionIntent(ACTION_NEXT, 3)
            )
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                "Stop",
                actionIntent(ACTION_STOP, 4)
            )
        return builder.build()
    }

    private fun startAsForeground() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun updateNotification() {
        val manager = getSystemService(NotificationManager::class.java)
        manager.notify(NOTIFICATION_ID, buildNotification())
    }

    override fun onDestroy() {
        playing = false
        updateWakeLock()
        playbackWakeLock = null
        session?.isActive = false
        session?.release()
        session = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
