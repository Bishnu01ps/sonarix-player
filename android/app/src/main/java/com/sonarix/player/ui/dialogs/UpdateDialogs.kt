package com.sonarix.player.ui.dialogs

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.sonarix.core.model.PendingMusicUpdate
import com.sonarix.core.model.ReleaseInfo

@Composable
fun MusicUpdateDialog(
    update: PendingMusicUpdate,
    onDownloadNow: () -> Unit,
    onUpdateLater: () -> Unit
) {
    val sizeMb = "%.1f MB".format(update.totalDownloadBytes / (1024.0 * 1024.0))
    AlertDialog(
        onDismissRequest = onUpdateLater,
        title = { Text("SONARIX MUSIC UPDATE", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("${update.newSongCount} new songs • ${update.updatedSongCount} updated • ${update.newCategoryCount} new categories")
                Text("Download size $sizeMb")
            }
        },
        confirmButton = {
            Button(onClick = onDownloadNow) { Text("Download Now") }
        },
        dismissButton = {
            OutlinedButton(onClick = onUpdateLater) { Text("Update Later") }
        }
    )
}

@Composable
fun ApkUpdateDialog(
    currentVersion: String,
    release: ReleaseInfo,
    onUpdateNow: () -> Unit,
    onUpdateLater: () -> Unit
) {
    val sizeMb = "%.1f MB".format(release.size / (1024.0 * 1024.0))
    AlertDialog(
        onDismissRequest = onUpdateLater,
        title = { Text("SONARIX UPDATE AVAILABLE", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Current version $currentVersion")
                Text("Latest version ${release.versionName} ($sizeMb)")
                if (release.releaseNotes.isNotBlank()) Text(release.releaseNotes)
                Row(modifier = Modifier.fillMaxWidth()) {}
            }
        },
        confirmButton = {
            Button(onClick = onUpdateNow) { Text("Update Now") }
        },
        dismissButton = {
            OutlinedButton(onClick = onUpdateLater) { Text("Update Later") }
        }
    )
}
