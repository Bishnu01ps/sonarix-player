package com.sonarix.core.updater

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.FileProvider
import com.sonarix.core.model.ReleaseInfo
import com.sonarix.core.storage.AtomicJsonStore
import java.io.File
import java.security.MessageDigest

/**
 * Verifies downloaded GitHub Release APK files before handing them off to Android's
 * official user-confirmed package installer. Rejects wrong package, wrong signer,
 * corrupted checksum, or downgraded versionCode.
 */
object ApkUpdateVerifier {
    const val EXPECTED_PACKAGE = "com.sonarix.player"

    sealed class VerificationResult {
        data object Valid : VerificationResult()
        data class Rejected(val reason: String) : VerificationResult()
    }

    fun verify(
        context: Context,
        apkFile: File,
        expectedRelease: ReleaseInfo,
        currentVersionCode: Long,
        expectedSignerSha256: String?
    ): VerificationResult {
        if (!apkFile.exists()) return VerificationResult.Rejected("APK file does not exist.")
        val sha = AtomicJsonStore.sha256Hex(apkFile)
        if (!sha.equals(expectedRelease.sha256, ignoreCase = true)) {
            return VerificationResult.Rejected("APK checksum mismatch.")
        }

        val pm = context.packageManager
        val flags = PackageManager.GET_SIGNING_CERTIFICATES
        val pkgInfo = pm.getPackageArchiveInfo(apkFile.absolutePath, flags)
            ?: return VerificationResult.Rejected("Unable to parse APK archive.")

        if (pkgInfo.packageName != EXPECTED_PACKAGE) {
            return VerificationResult.Rejected("Unexpected package name: ${pkgInfo.packageName}")
        }
        val incomingCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pkgInfo.longVersionCode else @Suppress("DEPRECATION") pkgInfo.versionCode.toLong()
        if (incomingCode <= currentVersionCode) {
            return VerificationResult.Rejected("Downgrade or duplicate version blocked (incoming=$incomingCode, current=$currentVersionCode).")
        }

        if (!expectedSignerSha256.isNullOrBlank()) {
            val sigBytes = pkgInfo.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
                ?: return VerificationResult.Rejected("APK signing certificate missing.")
            val certSha = MessageDigest.getInstance("SHA-256").digest(sigBytes)
                .joinToString(":") { "%02X".format(it) }
            if (!certSha.equals(expectedSignerSha256, ignoreCase = true)) {
                return VerificationResult.Rejected("Signing identity mismatch.")
            }
        }
        return VerificationResult.Valid
    }

    fun launchSystemInstaller(context: Context, apkFile: File) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apkFile)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }
}
