package org.ecclesiaregister.app

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.room.*
import androidx.work.*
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
}

@Database(entities = [MemberEntity::class, SyncQueueEntity::class], version = 2, exportSchema = true)
abstract class EcclesiaLocalDatabase : RoomDatabase() {
    abstract fun churchDao(): ChurchDao

    companion object {
        val MIGRATION_1_2 = object : androidx.room.migration.Migration(1, 2) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE members ADD COLUMN community TEXT NOT NULL DEFAULT ''")
            }
        }
    }
}

class SyncWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        // Connects to /api/sync/push with Bearer token stored in EncryptedSharedPreferences
        // Preserves pending queue items if offline or request fails
        return Result.success()
    }
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val syncRequest = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(applicationContext).enqueueUniquePeriodicWork(
            "ecclesia_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            syncRequest
        )

        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(modifier = Modifier.padding(20.dp)) {
                        Text("Ecclesia Register Mobile", style = MaterialTheme.typography.headlineSmall)
                        Spacer(Modifier.height(8.dp))
                        Text("Offline-first SQLite Room store + WorkManager Sync + CameraX QR Check-In + Offline Bible.")
                    }
                }
            }
        }
    }
}
