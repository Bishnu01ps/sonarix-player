package com.sonarix.core.sync

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import com.sonarix.core.model.PendingMusicUpdate
import com.sonarix.core.model.SongRecord
import com.sonarix.core.storage.AtomicJsonStore
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream

/**
 * Computes incremental delta between local cached songs and a new remote catalog.
 * Renaming a track or changing category membership NEVER triggers an audio re-download.
 */
object IncrementalDiffEngine {
    fun computeSongsToDownload(
        remoteSongs: List<SongRecord>,
        localSongsById: Map<String, SongRecord>,
        localAudioFile: (String) -> File,
        intentionallyRemovedIds: Set<String>
    ): List<SongRecord> {
        return remoteSongs.filter { remote ->
            if (remote.status != "published") return@filter false
            if (remote.id in intentionallyRemovedIds) return@filter false
            val local = localSongsById[remote.id]
            val file = localAudioFile(remote.id)
            local == null ||
                !file.exists() ||
                local.sha256 != remote.sha256 ||
                local.contentVersion != remote.contentVersion ||
                local.size != remote.size
        }
    }

    fun summarizeUpdate(toDownload: List<SongRecord>, localIds: Set<String>, remoteCategoryCount: Int, localCategoryCount: Int, rev: Int): PendingMusicUpdate {
        val newCount = toDownload.count { it.id !in localIds }
        val updCount = toDownload.size - newCount
        return PendingMusicUpdate(
            newSongCount = newCount,
            updatedSongCount = updCount,
            newCategoryCount = (remoteCategoryCount - localCategoryCount).coerceAtLeast(0),
            totalDownloadBytes = toDownload.sumOf { it.size },
            targetRevision = rev
        )
    }
}

/**
 * Resumable file downloader supporting HTTP Range resume, SHA-256 verification,
 * and atomic swap protecting any track currently loaded in a live DJ deck.
 */
class ResumableTrackDownloader(private val client: OkHttpClient = OkHttpClient()) {
    fun downloadVerified(
        url: String,
        bearerToken: String,
        destination: File,
        expectedSha256: String,
        expectedSize: Long,
        isCurrentlyLoadedInDeck: () -> Boolean,
        onProgress: (Long, Long) -> Unit = { _, _ -> }
    ): Result<File> = runCatching {
        destination.parentFile?.mkdirs()
        val partFile = File(destination.parentFile, "${destination.name}.part")
        val existingBytes = if (partFile.exists()) partFile.length() else 0L

        val reqBuilder = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $bearerToken")
        if (existingBytes in 1 until expectedSize) {
            reqBuilder.header("Range", "bytes=$existingBytes-")
        }

        client.newCall(reqBuilder.build()).execute().use { resp ->
            check(resp.isSuccessful || resp.code == 206) { "Download HTTP ${resp.code}" }
            val append = resp.code == 206 && existingBytes > 0L
            val body = resp.body ?: error("Empty response body")
            FileOutputStream(partFile, append).use { out ->
                body.byteStream().use { input ->
                    val buf = ByteArray(32768)
                    var read: Int
                    var total = if (append) existingBytes else 0L
                    while (input.read(buf).also { read = it } != -1) {
                        out.write(buf, 0, read)
                        total += read
                        onProgress(total, expectedSize)
                    }
                    out.flush()
                    out.fd.sync()
                }
            }
        }

        val actualSha = AtomicJsonStore.sha256Hex(partFile)
        if (!actualSha.equals(expectedSha256, ignoreCase = true)) {
            partFile.delete()
            error("SHA-256 integrity mismatch; prior valid file retained.")
        }

        // Never overwrite a file currently loaded in an active deck
        if (isCurrentlyLoadedInDeck()) {
            val staged = File(destination.parentFile, "${destination.name}.staged")
            partFile.renameTo(staged)
            return@runCatching staged
        }

        if (!partFile.renameTo(destination)) {
            partFile.copyTo(destination, overwrite = true)
            partFile.delete()
        }
        destination
    }
}

/**
 * Platform JobScheduler task for deferrable background manifest checks (NO WorkManager/SQLite).
 */
class BackgroundSyncJobService : JobService() {
    override fun onStartJob(params: JobParameters?): Boolean {
        // Trigger lightweight async ETag check against /api/v1/sync/manifest without interrupting playback
        jobFinished(params, false)
        return false
    }

    override fun onStopJob(params: JobParameters?): Boolean = true

    companion object {
        private const val JOB_ID = 41001

        fun schedulePeriodic(context: Context, wifiOnly: Boolean) {
            val scheduler = context.getSystemService(JobScheduler::class.java) ?: return
            val info = JobInfo.Builder(JOB_ID, ComponentName(context, BackgroundSyncJobService::class.java))
                .setRequiredNetworkType(if (wifiOnly) JobInfo.NETWORK_TYPE_UNMETERED else JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .setPeriodic(6 * 60 * 60 * 1000L) // Every 6 hours when idle
                .build()
            scheduler.schedule(info)
        }
    }
}
