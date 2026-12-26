package com.sonarix.core.model

import kotlinx.serialization.Serializable

@Serializable
data class FileRef(val path: String, val sha256: String, val size: Long)

@Serializable
data class ManifestSummary(
    val songCount: Int,
    val categoryCount: Int,
    val playlistCount: Int,
    val sampleBankCount: Int,
    val totalAudioBytes: Long
)

@Serializable
data class ManifestDocument(
    val schemaVersion: Int = 1,
    val libraryRevision: Int,
    val configRevision: Int,
    val publishedAt: String,
    val revisionPath: String,
    val files: Map<String, FileRef>,
    val summary: ManifestSummary
)

@Serializable
data class SongRecord(
    val id: String,
    val title: String,
    val artist: String,
    val album: String? = null,
    val categoryIds: List<String> = emptyList(),
    val bpm: Double? = null,
    val musicalKey: String? = null,
    val camelotKey: String? = null,
    val durationMs: Long = 0L,
    val format: String = "wav",
    val mimeType: String = "audio/wav",
    val contentVersion: Int = 1,
    val size: Long = 0L,
    val sha256: String,
    val downloadEndpoint: String,
    val status: String = "published",
    val featured: Boolean = false
)

@Serializable
data class CategoryRecord(
    val id: String,
    val name: String,
    val parentId: String? = null,
    val color: String = "#00D4FF",
    val order: Int = 0,
    val visible: Boolean = true,
    val archived: Boolean = false,
    val isDefaultSeed: Boolean = false
)

@Serializable
data class ReleaseInfo(
    val versionName: String,
    val versionCode: Int,
    val tagName: String,
    val releaseNotes: String,
    val assetName: String,
    val downloadUrl: String,
    val sha256: String,
    val size: Long,
    val signerSha256: String? = null,
    val channel: String = "stable",
    val publishedAt: String = ""
)

@Serializable
data class VersionDocument(
    val schemaVersion: Int = 1,
    val revision: Int = 0,
    val packageName: String = "com.sonarix.player",
    val minimumSupportedVersionCode: Int = 1,
    val expectedSignerSha256: String? = null,
    val channel: String = "stable",
    val latestRelease: ReleaseInfo? = null
)

@Serializable
data class HotCue(
    val index: Int,
    val framePosition: Long,
    val label: String,
    val colorHex: String
)

@Serializable
data class SavedLoop(
    val index: Int,
    val startFrame: Long,
    val endFrame: Long,
    val beats: Double,
    val label: String
)

@Serializable
data class TrackUserEdits(
    val songId: String,
    val manualBpm: Double? = null,
    val manualKey: String? = null,
    val firstBeatOffsetMs: Double = 0.0,
    val hotCues: List<HotCue> = emptyList(),
    val savedLoops: List<SavedLoop> = emptyList(),
    val favorite: Boolean = false,
    val playCount: Int = 0,
    val intentionallyRemoved: Boolean = false
)

@Serializable
data class PendingMusicUpdate(
    val newSongCount: Int,
    val updatedSongCount: Int,
    val newCategoryCount: Int,
    val totalDownloadBytes: Long,
    val targetRevision: Int
)

enum class AutomixPreset(val label: String, val crossfadeSeconds: Float) {
    SMOOTH("Smooth", 8.0f),
    PARTY("Party", 4.0f),
    CLUB("Club", 12.0f),
    FAST("Fast", 2.0f),
    RADIO("Radio", 3.0f),
    SIMPLE("Simple Crossfade", 6.0f)
}
